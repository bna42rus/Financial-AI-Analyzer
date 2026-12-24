#!/usr/bin/python3 -I
"""Renew only existing verified staging synthetic seals. No reseeding or paid calls."""
import datetime
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
from zoneinfo import ZoneInfo

ACTIVE = "6379eb3df99b07702b2a54b5b4d9831c64974ebc"
STATUS = Path("/usr/local/lib/cashneuro-ssh-status-v1")
OPS = Path("/usr/local/lib/cashneuro-staging-operations-v1")
SEALS = Path("/etc/cashneuro-analyzer-acceptance")
SPECS = {
    "standard_ledger": ("standard-ledger","cashneuro-standard-acceptance-seal/1",20),
    "goal_history": ("goal-history","cashneuro-goal-history-acceptance-seal/1",9),
    "credit_ledger": ("credit-ledger","cashneuro-credit-ledger-acceptance-seal/1",2),
}
ENV = {"PATH":"/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin","LANG":"C.UTF-8"}

def fail(code):
    raise ValueError(code)

def trusted(path, directory=False):
    st=path.lstat()
    if (st.st_uid != 0 or st.st_mode & 0o022 or stat.S_ISLNK(st.st_mode)
            or not (stat.S_ISDIR(st.st_mode) if directory else stat.S_ISREG(st.st_mode))
            or not directory and st.st_nlink!=1):
        fail("UNTRUSTED_STAGING_PATH")
    return st

def load(name,path):
    trusted(path)
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def read_seal(path):
    try:
        st=trusted(path)
    except FileNotFoundError:
        return None
    if st.st_size > 16384:
        fail("SEAL_FILE_INVALID")
    with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW),"rb") as f:
        return json.load(f)

def existing_for(dataset,owner,now):
    prefix,version,total=SPECS[dataset]
    scoped=SEALS/(prefix+"-"+hashlib.sha256(owner.encode()).hexdigest()+".json")
    legacy=SEALS/(prefix+".json")
    matches=[]
    for path in (scoped,legacy):
        x=read_seal(path)
        if x is None: continue
        if type(x) is not dict or x.get("version")!=version:
            fail("SEAL_FILE_INVALID")
        if x.get("userId")==owner:
            if type(x.get("labels")) is not list or len(x["labels"])!=total:
                fail("SEAL_FILE_INVALID")
            matches.append((path,x))
        elif path==scoped:
            fail("SEAL_OWNER_MISMATCH")
    if len(matches)!=1:
        fail("EXISTING_SEAL_NOT_UNIQUE")
    path,seal=matches[0]
    for pending in (Path(str(scoped)+".pending"),SEALS/(".pending-"+prefix+".json")):
        if pending.exists() or pending.is_symlink(): fail("PENDING_SEAL_REVIEW_REQUIRED")
    expires=seal.get("expiresAt")
    if not isinstance(expires,str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z",expires):
        fail("SEAL_EXPIRY_INVALID")
    end=datetime.datetime.fromisoformat(expires.replace("Z","+00:00"))
    if dataset=="goal_history" and seal.get("anchorMonth")!=now.astimezone(ZoneInfo("Europe/Moscow")).strftime("%Y-%m"):
        fail("GOAL_HISTORY_MONTH_CHANGED")
    return path, seal, end<=now

def account_owner(diag,container,email):
    if not isinstance(email,str) or len(email)>250 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+",email):
        fail("STAGING_ACCOUNT_INVALID")
    encoded=email.lower().encode().hex()
    sql="BEGIN TRANSACTION READ ONLY; SELECT user_id FROM commerce.account_directory WHERE status='active' AND lower(email)=convert_from(decode('"+encoded+"','hex'),'UTF8'); ROLLBACK;"
    owners=diag.run(["/usr/bin/docker","exec","-i",container,"sh","-c",'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],sql).splitlines()
    if len(owners)!=1 or not re.fullmatch(r"[A-Za-z0-9_-]{1,256}",owners[0]):
        fail("STAGING_OWNER_NOT_UNIQUE")
    return owners[0]

def provision(path,dataset,email,mode):
    args=["/usr/bin/python3","-I",str(path),"--sha",ACTIVE,"--account-stdin","--dataset",dataset,mode]
    if mode=="--prepare": args.append("--confirm-dedicated-empty-account")
    r=subprocess.run(args,input=email+"\n",text=True,capture_output=True,timeout=140,cwd="/",env=ENV)
    if r.returncode:
        code=r.stdout.strip()
        return code if re.fullmatch(r"ACCEPTANCE_[A-Z0-9_]{1,100}",code) else "PROVISION_FAILED"
    expected={"status":"PREPARED" if mode=="--prepare" else "VERIFIED","dataSet":dataset,
              "operations":SPECS[dataset][2],"paidCalls":0}
    try:
        if json.loads(r.stdout)!=expected: fail("PROVISION_EVIDENCE_INVALID")
    except json.JSONDecodeError: fail("PROVISION_EVIDENCE_INVALID")
    return expected["status"]

def main():
    if os.geteuid()!=0 or sys.argv[1:]: fail("ROOT_ADMIN_SESSION_REQUIRED")
    sys.dont_write_bytecode=True
    for p in (STATUS,STATUS/"scripts",OPS,OPS/"scripts",SEALS):
        trusted(p,True)
    preflight=load("preflight",STATUS/"scripts/staging-ssh-preflight.py")
    release=load("release",OPS/"scripts/staging-operations/release.py")
    diag=load("diagnostic",OPS/"scripts/diagnose-analyzer-account-staging.py")
    provisioner=OPS/"scripts/provision-analyzer-standard-staging.py"
    trusted(provisioner)
    trusted(preflight.ACCOUNT.parent,True)
    lock=preflight.ACCOUNT.with_name("install.lock")
    with release.lock(),os.fdopen(os.open(lock,os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600),"rb") as gate:
        st=os.fstat(gate.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_uid!=0 or st.st_nlink!=1 or st.st_mode&0o077:
            fail("STAGING_LOCK_INVALID")
        fcntl.flock(gate,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if preflight.active_sha()!=ACTIVE: fail("ACTIVE_STAGING_SHA_CHANGED")
        container=diag.database()
        now=datetime.datetime.now(datetime.timezone.utc)
        checked={}
        # Check all scopes before any renewal. No missing or changed account is seeded.
        for dataset in SPECS:
            email=preflight.dataset_account(dataset)["email"].lower()
            owner=account_owner(diag,container,email)
            if owner in [v[1] for v in checked.values()]: fail("DUPLICATE_SYNTHETIC_OWNER")
            path,seal,expired=existing_for(dataset,owner,now)
            result=provision(provisioner,dataset,email,"--verify")
            if result not in ("VERIFIED","ACCEPTANCE_SEAL_NOT_READY"):
                fail(result)
            checked[dataset]=(email,owner,path,seal,result,expired)
            print(json.dumps({"dataset":dataset,"existingSeal":True,"expired":expired,"verification":result,"paidCalls":0}),flush=True)
        for dataset,(email,owner,path,seal,result,expired) in checked.items():
            if result=="VERIFIED": continue
            if preflight.active_sha()!=ACTIVE: fail("ACTIVE_STAGING_SHA_CHANGED")
            again,current,_=existing_for(dataset,owner,datetime.datetime.now(datetime.timezone.utc))
            if again!=path or current!=seal: fail("SEAL_CHANGED_DURING_CHECK")
            # Existing active provisioning validates the full original snapshot
            # before renewing, refuses drift, and never resets an existing book.
            renewed=provision(provisioner,dataset,email,"--prepare")
            if renewed!="PREPARED": fail(renewed)
            print(json.dumps({"dataset":dataset,"renewal":"PREPARED","paidCalls":0}),flush=True)
        all_ready=True
        for dataset in SPECS:
            state=preflight.status_report("readiness "+dataset)
            print(json.dumps({"dataset":dataset,"state":state["state"],"code":state["code"],"paidCalls":0}),flush=True)
            if state["state"]!="ready" or state["activeSha"]!=ACTIVE: all_ready=False
        if not all_ready: fail("STAGING_READINESS_STILL_BLOCKED")
        print("DOT_EXISTING_SEALS_READY")

if __name__=="__main__":
    try: main()
    except Exception as e:
        code=str(e)
        print("DOT_SEAL_REFRESH_BLOCKED: "+(code if re.fullmatch(r"[A-Z_0-9]{2,100}",code) else "UNCLASSIFIED_ERROR"))
        sys.exit(1)
