#!/usr/bin/python3 -I
"""CashNeuro staging gateway: one finite command protocol, no general shell."""
import json
import os
from pathlib import Path
import pwd
import re
import socket
import subprocess
import sys
import tempfile

DATASETS = ("standard_ledger","goal_history","credit_ledger","empty_workspace")
SHA = r"[a-f0-9]{40}"
UUID = r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"
CODE = r"[A-Z_]{2,90}"
STATUS = "/run/cashneuro-ssh-status.sock"
PREFLIGHT = "/run/cashneuro-ssh-preflight.sock"
OPERATIONS = "/run/cashneuro-staging-operations.sock"
HOST = "100.99.125.41"
USER = "cashneuro-dot-staging"
FORCED = "/usr/local/sbin/cashneuro-dot-ssh-gate"
HELPER = "/usr/local/sbin/cashneuro-dot-agent"
SHELL = "cashneuro-dot-shell"
FIXED = ("status","preflight", *("readiness "+d for d in DATASETS),"release status","release sources")
SHA_OPS = ("deploy","rollback","offline start","offline status")
UUID_OPS = ("paid start","paid status","paid pause")
JOB_OPS = ("release job deploy","release job rollback")
OPS = FIXED+SHA_OPS+UUID_OPS+JOB_OPS
ENV = {"PATH":"/usr/bin:/bin","LANG":"C.UTF-8"}

def build(operation, identifier):
    if operation in FIXED and identifier == "":
        return operation
    if operation in SHA_OPS and re.fullmatch(SHA, identifier):
        return operation+" "+identifier
    if operation in UUID_OPS and re.fullmatch(UUID, identifier):
        return operation+" "+identifier
    if operation in JOB_OPS and re.fullmatch(SHA, identifier):
        return operation+"-"+identifier
    raise ValueError("DENIED")

def route(command):
    if command == "preflight":
        return PREFLIGHT, None, 1024
    if command == "status" or command in ("readiness "+d for d in DATASETS):
        return STATUS, (command+"\n").encode("ascii"), 1024
    if (command in ("release status","release sources") or
        any(re.fullmatch(re.escape(o)+r" "+SHA,command) for o in SHA_OPS) or
        any(re.fullmatch(re.escape(o)+r" "+UUID,command) for o in UUID_OPS) or
        any(re.fullmatch(re.escape(o)+r"-"+SHA,command) for o in JOB_OPS)):
        return OPERATIONS, (command+"\n").encode("ascii"), 8192
    raise ValueError("DENIED")

def shell_selection(argv, environ):
    if argv != ["-c",FORCED]:
        raise ValueError("DENIED")
    command = environ.get("SSH_ORIGINAL_COMMAND","")
    route(command)
    return command

def request(command):
    path, wire, limit = route(command)
    with socket.socket(socket.AF_UNIX) as conn:
        conn.settimeout(110)
        conn.connect(path)
        if wire is not None:
            conn.sendall(wire)
            conn.shutdown(socket.SHUT_WR)
        with conn.makefile("rb") as stream:
            raw = stream.read(limit+1)
    if len(raw)>limit or not raw:
        raise ValueError("RESPONSE")
    return raw

def bounded_fields(body):
    """Output strictly typed metadata only, never raw server logs or secrets."""
    result = {}
    for key in ("sha","previous","activeSha"):
        v=body.get(key)
        if isinstance(v,str) and re.fullmatch(SHA,v):
            result[key]=v
    for key,pattern in (("job",r"(?:deploy|rollback)-"+SHA),("runId",UUID),("code",CODE)):
        v=body.get(key)
        if isinstance(v,str) and re.fullmatch(pattern,v):
            result[key]=v
    for key in ("batches","completedBatches","checks","requests","submitted"):
        v=body.get(key)
        if type(v) is int and 0<=v<=100000:
            result[key]=v
    billing=body.get("billing")
    if type(billing) is dict:
        safe={}
        for key in ("calls","inputTokens","outputTokens"):
            v=billing.get(key)
            if type(v) is int and 0<=v<=100000000:
                safe[key]=v
        for key in ("spentAtoms","heldAtoms"):
            v=billing.get(key)
            if isinstance(v,str) and re.fullmatch(r"[0-9]{1,40}",v):
                safe[key]=v
        if safe:
            result["billing"]=safe
    return result

PHASES=frozenset(("status","sources","queued","running","active","already_active",
    "restored","restored_after_interruption","recovery_not_required","switching","passed",
    "blocked","missing","interrupted","approved","paused","runner_complete",
    "reconciliation_required","rollback_complete","completed","succeeded","failed"))

def normalize(command, raw):
    path, _, limit=route(command)
    if len(raw)>limit: raise ValueError("RESPONSE")
    if path == PREFLIGHT:
        match=re.fullmatch(rb"ACTIVE_SHA ([a-f0-9]{40})\nANALYZER_PREFLIGHT_OK\nPREFLIGHT_OK\n",raw)
        if match:
            return {"state":"ready","activeSha":match[1].decode(),"paidCalls":0},0
        match=re.fullmatch(rb"PREFLIGHT_FAILED ([A-Z_]{2,90})\n",raw)
        if match: return {"state":"blocked","code":match[1].decode(),"paidCalls":0},1
        raise ValueError("RESPONSE")
    body=json.loads(raw)
    if type(body) is not dict or type(body.get("paidCalls")) is not int or body["paidCalls"]!=0:
        raise ValueError("RESPONSE")
    if path == STATUS:
        dataset=None if command=="status" else command.removeprefix("readiness ")
        if (set(body)!={"version","activeSha","dataset","state","code","paidCalls"} or
            body["version"]!="cashneuro-staging-status/1" or body["dataset"]!=dataset):
            raise ValueError("RESPONSE")
        if body["state"]=="ready" and isinstance(body["activeSha"],str) and re.fullmatch(SHA,body["activeSha"]) and body["code"] is None:
            return body,0
        if body["state"]=="blocked" and body["activeSha"] is None and isinstance(body["code"],str) and re.fullmatch(CODE,body["code"]):
            return body,1
        raise ValueError("RESPONSE")
    phase=body.get("phase")
    if phase not in PHASES:
        raise ValueError("RESPONSE")
    result={"phase":phase,"paidCalls":0,**bounded_fields(body)}
    # Reject mismatched operation receipts rather than treating a generic answer as proof.
    if command in ("release status","release sources"):
        if phase not in (("status","blocked") if command=="release status" else ("sources","blocked")):
            raise ValueError("RESPONSE")
        if command=="release status" and type(body.get("transaction")) is dict:
            t=body["transaction"]
            if t.get("phase") not in PHASES: raise ValueError("RESPONSE")
            result["transaction"]={"phase":t["phase"],**bounded_fields(t)}
        if command=="release sources" and phase=="sources":
            report=body.get("report")
            if type(report) is not dict or report.get("version")!="cashneuro-public-source-preflight/2" or type(report.get("paidCalls")) is not int or report["paidCalls"]!=0:
                raise ValueError("RESPONSE")
            if report.get("status") not in ("VERIFIED","PARTIAL","BLOCKED","UNAVAILABLE","FAILED"):
                raise ValueError("RESPONSE")
            result["sourceStatus"]=report["status"]
    elif command.startswith("paid "):
        if phase not in {"approved","queued","running","paused","runner_complete","reconciliation_required","blocked"}:
            raise ValueError("RESPONSE")
        if body.get("runId") != command.split()[-1] and phase!="blocked": raise ValueError("RESPONSE")
    elif command.startswith("release job "):
        job=command.split()[-1]
        if phase not in {"missing","running","active","already_active","restored","restored_after_interruption","blocked","recovery_not_required"}:
            raise ValueError("RESPONSE")
        if phase not in ("blocked","missing") and body.get("sha")!=job.split("-",1)[1]:
            raise ValueError("RESPONSE")
        if body.get("job",job)!=job: raise ValueError("RESPONSE")
        result["job"]=job
    elif command.startswith(("deploy ","rollback ")):
        operation,sha=command.split()
        if phase not in {"queued","blocked"}: raise ValueError("RESPONSE")
        if phase=="queued" and (body.get("sha")!=sha or body.get("operation")!=operation or body.get("job")!=operation+"-"+sha):
            raise ValueError("RESPONSE")
    elif command.startswith("offline "):
        if phase not in {"queued","running","passed","blocked","missing","interrupted"}:
            raise ValueError("RESPONSE")
        if phase!="blocked" and body.get("sha")!=command.split()[-1]:
            raise ValueError("RESPONSE")
    else:
        raise ValueError("RESPONSE")
    return result,int(phase in ("blocked","missing","interrupted","reconciliation_required","failed") or result.get("sourceStatus") in ("BLOCKED","PARTIAL","UNAVAILABLE","FAILED"))

def shell_main():
    command=shell_selection(sys.argv[1:],os.environ)
    return subprocess.run(["/usr/bin/sudo","-n","-u","codex-staging","--",HELPER],
                          input=(command+"\n").encode("ascii"),env=ENV,timeout=125).returncode

def helper_main():
    if len(sys.argv)!=1: raise ValueError("DENIED")
    account=pwd.getpwnam("codex-staging")
    if account.pw_uid==0 or os.geteuid()!=account.pw_uid:
        raise ValueError("DENIED")
    wire=sys.stdin.buffer.read(81)
    if not wire.endswith(b"\n") or len(wire)>80:
        raise ValueError("DENIED")
    command=wire[:-1].decode("ascii")
    raw=request(command)
    _,code=normalize(command,raw)
    # The runner separately checks the original protocol and emits only typed metadata.
    sys.stdout.buffer.write(raw)
    return code

def resolve_runner_command(operation, identifier, approved_paid_id):
    # A paid run ID is never a public workflow input; owner supplies it in the
    # environment secret only after approval. Server independently verifies permit.
    if operation in UUID_OPS:
        if identifier: raise ValueError("DENIED")
        return build(operation,approved_paid_id)
    return build(operation,identifier)

def public_summary(report):
    """No UUID, billing, source detail, host, command, or failure detail in public logs."""
    out={}
    if report.get("state") in ("ready","blocked"): out["state"]=report["state"]
    if report.get("phase") in PHASES: out["phase"]=report["phase"]
    if report.get("sourceStatus") in ("VERIFIED","PARTIAL","BLOCKED","UNAVAILABLE","FAILED"):
        out["sourceStatus"]=report["sourceStatus"]
    if isinstance(report.get("activeSha"),str) and re.fullmatch(SHA,report["activeSha"]):
        out["activeSha"]=report["activeSha"]
    for field in ("batches","completedBatches","checks"):
        value=report.get(field)
        if type(value) is int and 0<=value<=100000: out[field]=value
    if type(report.get("transaction")) is dict and report["transaction"].get("phase") in PHASES:
        out["transactionPhase"]=report["transaction"]["phase"]
    if not out: raise ValueError("RESPONSE")
    return out

def client_main():
    command=resolve_runner_command(os.environ.get("DOT_OPERATION",""),os.environ.get("DOT_IDENTIFIER",""),os.environ.pop("DOT_APPROVED_PAID_RUN_ID",""))
    key=os.environ.pop("DOT_SSH_KEY","")
    known=os.environ.pop("DOT_KNOWN_HOSTS","")
    if not key or not known: raise ValueError("CONFIG")
    with tempfile.TemporaryDirectory(prefix="cashneuro-dot-") as directory:
        d=Path(directory)
        for name,value in (("id",key),("known_hosts",known)):
            f=d/name; f.write_text(value.rstrip("\n")+"\n"); f.chmod(0o600)
        args=["/usr/bin/ssh","-F","/dev/null","-T","-o","BatchMode=yes","-o","IdentitiesOnly=yes",
              "-o","IdentityAgent=none","-o","PasswordAuthentication=no","-o","KbdInteractiveAuthentication=no",
              "-o","StrictHostKeyChecking=yes","-o","HostKeyAlgorithms=ssh-ed25519","-o","GlobalKnownHostsFile=/dev/null",
              "-o","UserKnownHostsFile="+str(d/"known_hosts"),"-o","ClearAllForwardings=yes","-o","ForwardAgent=no",
              "-o","ForwardX11=no","-o","PermitLocalCommand=no","-o","ConnectTimeout=12",
              "-o","ServerAliveInterval=15","-o","ServerAliveCountMax=2","-i",str(d/"id"),USER+"@"+HOST,command]
        # File size and execution bounds; no remote stderr or raw output in Actions logs.
        with (d/"response").open("wb") as fd:
            p=subprocess.run(["/usr/bin/bash","-c",'ulimit -f 18; exec "$@"',"restricted-ssh",*args],
                 stdin=subprocess.DEVNULL,stdout=fd,stderr=subprocess.DEVNULL,timeout=125,env=ENV)
        report,code=normalize(command,(d/"response").read_bytes())
        if p.returncode!=code: raise ValueError("RESPONSE")
        print(json.dumps(public_summary(report),separators=(",",":")))
        return code

def main():
    name=Path(sys.argv[0]).name
    if name==SHELL: return shell_main()
    if name==Path(HELPER).name: return helper_main()
    if sys.argv[1:]==["client"]: return client_main()
    raise ValueError("DENIED")

if __name__=="__main__":
    try: sys.exit(main())
    except (OSError,ValueError,KeyError,UnicodeError,TypeError,subprocess.SubprocessError):
        print("DOT_GATEWAY_NOT_VERIFIED")
        sys.exit(1)
