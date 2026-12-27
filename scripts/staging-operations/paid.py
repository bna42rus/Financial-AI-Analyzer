"""Run one explicitly owner-approved synthetic batch through a closed local bridge."""
from contextlib import closing
import hashlib
import grp
import http.client
import importlib.util
import json
import os
from pathlib import Path
import pwd
import re
import socket
import subprocess
import sys
import time

# Only this root-owned sibling is added to the isolated interpreter's path.
sys.path.insert(0, str(Path(__file__).parent))
import release as controller
import campaign_session as scoped

ROOT = controller.BUNDLE
PREFLIGHT = controller.PREFLIGHT
JOBS = controller.STATE / "paid"
WORKERS = Path("/var/lib/cashneuro-staging-paid-workers")
PERMITS = Path("/etc/cashneuro-analyzer-acceptance")
UUID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
ID = re.compile(r"[a-z0-9][a-z0-9-]{0,59}")
ROUTES = {
    ("GET", "/health"), ("GET", "/session"),
    ("POST", "/auth/sign-in/email"), ("POST", "/auth/sign-out"),
    *(("POST", "/finance/" + name) for name in (
        "analyzer-state", "operations-page", "summary", "analyzer-context",
        "analyzer-chat", "analyzer-task", "operations-selection",
    )),
}
LIMIT = 1_000_000


def metadata(run):
    if not UUID.fullmatch(run):
        controller.fail("STAGING_PAID_RUN_INVALID")
    directory = JOBS / run
    controller.directory_chain(directory)
    descriptor = controller.bound_json(controller.private_file(directory / "job.json", 16384))
    if type(descriptor) is not dict or set(descriptor) != {"version", "runId", "sha", "fixture", "scenarios", "evidenceSha256",
                                                         "corpus", "fixtureSha256"} or (
        descriptor["version"] != "cashneuro-staging-acceptance-job/1" or descriptor["runId"] != run
        or not controller.SHA.fullmatch(descriptor["sha"]) or not ID.fullmatch(descriptor["fixture"])
        or not controller.DIGEST.fullmatch(descriptor["evidenceSha256"])
        or not controller.DIGEST.fullmatch(descriptor["fixtureSha256"])
        or descriptor["corpus"] not in ("public_dev", "independent_holdout")
        or type(descriptor["scenarios"]) is not list or not 1 <= len(descriptor["scenarios"]) <= 25
        or not all(type(name) is str and ID.fullmatch(name) for name in descriptor["scenarios"])
        or len(set(descriptor["scenarios"])) != len(descriptor["scenarios"])
    ):
        controller.fail("STAGING_PAID_DESCRIPTOR_INVALID")
    return directory, descriptor


def bridge_http(payload, run, ids, account, cookies, record):
    if set(payload) - {"op", "method", "path", "body", "cookie"} or (
        payload.get("method"), payload.get("path")
    ) not in ROUTES:
        controller.fail("STAGING_PAID_ROUTE_DENIED")
    method, path = payload["method"], payload["path"]
    body = payload.get("body")
    headers = {"Origin": "https://test.cashneuro.ru", "Cookie": "; ".join(cookies.values())}
    if path == "/auth/sign-in/email":
        body = {"email": account["email"], "password": account["password"]}
    if path == "/finance/analyzer-task":
        if type(body) is not dict or body.get("id") not in ids or (PERMITS / ("paused-" + run)).exists():
            controller.fail("STAGING_PAID_REQUEST_NOT_APPROVED")
        record(body["id"])
        headers["X-CashNeuro-Acceptance-Run"] = run
    if method == "POST":
        body = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    else:
        body = None
    with closing(http.client.HTTPConnection("127.0.0.1", 3000, timeout=180)) as connection:
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        data = response.read(LIMIT + 1)
        if len(data) > LIMIT or not 200 <= response.status <= 599 or 300 <= response.status <= 399:
            controller.fail("STAGING_PAID_PROTOCOL_INVALID")
        for key, value in response.getheaders():
            if key.lower() == "set-cookie":
                name, separator, secret = value.split(";", 1)[0].partition("=")
                if separator and re.fullmatch(r"[a-zA-Z0-9._-]{1,90}", name) and len(secret) <= 8192:
                    cookies[name] = name + "=" + secret
        if path == "/auth/sign-out":
            cookies.clear()
        text = data.decode()
        if response.status < 300 and path == "/auth/sign-in/email":
            text = json.dumps({"status":json.loads(text).get("status")})
        if response.status < 300 and path == "/session":
            session = json.loads(text)
            text = json.dumps({key:session.get(key) for key in ("email","scope","capabilities")})
        return {"status": response.status, "body": text, "cookies": []}


def bridge_cost(payload, run, ids, account):
    requested = payload.get("ids")
    if (set(payload) != {"op", "ids"} or type(requested) is not list or not all(type(i) is str for i in requested)
            or not set(requested) <= ids or len(requested) != len(set(requested))):
        controller.fail("STAGING_PAID_COST_SCOPE_DENIED")
    result = subprocess.run(
        ["/usr/bin/python3", "-I", str(ROOT / "scripts/diagnose-analyzer-cost-staging.py"),
         "--acceptance-request-ids-stdin"],
        input=json.dumps({"email":account["email"],"run":run,"ids":requested}).encode(),
        capture_output=True, timeout=30, cwd="/", env=controller.ENV,
    )
    return controller.bound_json(result.stdout, LIMIT)


def billing_totals(value):
    observed = value.get("requests")
    if not isinstance(observed, list) or not observed:
        return None
    counts = {}
    for field in ("calls", "inputTokens", "outputTokens"):
        counts[field] = sum(int(row[field]) for row in observed)
    if any(not 0 <= number <= 100_000_000 for number in counts.values()):
        controller.fail("STAGING_PAID_COST_RESPONSE_INVALID")
    for field in ("spentAtoms", "heldAtoms"):
        if not all(re.fullmatch(r"\d{1,40}", row[field]) for row in observed):
            controller.fail("STAGING_PAID_COST_RESPONSE_INVALID")
        counts[field] = str(sum(int(row[field]) for row in observed))
    return counts


def serve(pipe, run, ids, account, checkpoint, shared_sha=None):
    pipe.settimeout(195)
    cookies = {}
    attempted = set()
    totals = None

    def record(request_id):
        if request_id in attempted:
            controller.fail("STAGING_PAID_DUPLICATE_BRIDGE_REQUEST")
        attempted.add(request_id)
        checkpoint(len(attempted), totals)

    with pipe.makefile("rb") as stream:
        while wire := stream.readline(32001):
            if len(wire) > 32000 or not wire.endswith(b"\n"):
                controller.fail("STAGING_PAID_BRIDGE_FRAME_INVALID")
            payload = json.loads(wire)
            if type(payload) is not dict:
                controller.fail("STAGING_PAID_BRIDGE_FRAME_INVALID")
            if payload.get("op") == "http":
                if shared_sha:
                    if payload.get('path')=='/finance/analyzer-task':
                        body=payload.get('body')
                        if type(body) is not dict or body.get('id') not in ids or (PERMITS/('paused-'+run)).exists():controller.fail('STAGING_PAID_REQUEST_NOT_APPROVED')
                        record(body['id']) # durable checkpoint BEFORE communicating with the scoped client
                    result=scoped.rpc(shared_sha,run,'worker',payload)
                else:result = bridge_http(payload, run, ids, account, cookies, record)
            elif payload.get("op") == "cost":
                result = bridge_cost(payload, run, ids, account)
                measured = billing_totals(result)
                if measured is not None:
                    totals = measured
                    checkpoint(len(attempted), totals)
            else:
                controller.fail("STAGING_PAID_BRIDGE_FRAME_INVALID")
            wire_out = json.dumps(result, ensure_ascii=False).encode() + b"\n"
            if len(wire_out) > LIMIT:
                controller.fail("STAGING_PAID_BRIDGE_RESPONSE_TOO_LARGE")
            pipe.sendall(wire_out)


def launch(run, directory, descriptor, permit, account, checkpoint, shared=False):
    sha = descriptor["sha"]
    source = controller.RELEASES / sha
    controller.directory_chain(source)
    builtin = descriptor["corpus"] == "public_dev"
    fixture = source / "docs/architecture/analyzer-v2/fixtures" / (descriptor["fixture"] + ".json") if builtin else directory / "fixture.json"
    fixture_bytes = controller.private_file(fixture, 2_000_000, not builtin)
    if hashlib.sha256(fixture_bytes).hexdigest() != descriptor["fixtureSha256"]:
        controller.fail("STAGING_PAID_FIXTURE_CHANGED")
    evidence = directory / "evidence.json"
    evidence_bytes = controller.private_file(evidence, 16_000_000)
    if controller.hash_file(evidence) != descriptor["evidenceSha256"]:
        controller.fail("STAGING_PAID_OFFLINE_EVIDENCE_CHANGED")
    user = pwd.getpwnam("cashneuro-acceptance-runner")
    code_group = grp.getgrnam("cashneuro-staging-code").gr_gid
    if min(user.pw_uid, user.pw_gid, code_group) <= 0:
        controller.fail("STAGING_PAID_WORKER_INVALID")
    # The worker can traverse to its own private subtree. Root's input
    # documents remain mode 0600, and the worker cannot change the job plan.
    controller.directory_chain(WORKERS)
    worker = WORKERS / run
    worker.mkdir(mode=0o700)
    files = {"permit.json":json.dumps(permit).encode(),"evidence.json":evidence_bytes}
    if not builtin:
        files["fixture.json"] = fixture_bytes
        fixture = worker / "fixture.json"
    for name, value in files.items():
        path = worker / name
        controller.atomic(path, value)
        os.chown(path, user.pw_uid, user.pw_gid, follow_symlinks=False)
    os.chown(worker, user.pw_uid, user.pw_gid, follow_symlinks=False)
    ids = {row["id"] for row in permit["requests"]}
    left, right = socket.socketpair()
    with left, right, (directory / "http.log").open("xb") as output:
        env = dict(controller.ENV, CASHNEURO_ACCEPTANCE_BRIDGE_FD=str(right.fileno()),
                   CASHNEURO_ROUTING_ACCOUNT=account["email"], CASHNEURO_ACCEPTANCE_RUNNER_SHA=sha,
                   CASHNEURO_ACCEPTANCE_ACTIVE_SHA=sha, CASHNEURO_ACCEPTANCE_SOURCE_ROOT=str(source))
        if shared:env['CASHNEURO_NATIVE_CAMPAIGN_SESSION']=scoped.VERSION
        args = ["/usr/bin/unshare", "--net", "--", "/usr/bin/setpriv",
                "--reuid=" + str(user.pw_uid), "--regid=" + str(user.pw_gid), "--groups=" + str(code_group), "--no-new-privs",
                "/usr/bin/node", "--experimental-transform-types", str(source / "scripts/check-analyzer-live.ts"),
                "--live", "--within-approved-batch", "--routing-canary", "--credentials-stdin",
                "--acceptance-fixture=" + str(fixture), "--acceptance-scenarios=" + ",".join(descriptor["scenarios"]),
                "--acceptance-offline-evidence=" + str(worker / "evidence.json"),
                "--acceptance-authorization=" + str(worker / "permit.json"),
                "--acceptance-journal-dir=" + str(worker)]
        child = subprocess.Popen(args, pass_fds=(right.fileno(),), cwd=source, env=env, stdin=subprocess.PIPE,
                                 stdout=output, stderr=output)
        try:
            right.close()
            child.stdin.write((account["email"] + "\0bridge-managed\0").encode())
            child.stdin.close()
            serve(left, run, ids, account, checkpoint,sha if shared else None)
            return child.wait(timeout=20)
        finally:
            left.close()
            if child.poll() is None:
                child.kill()
                child.wait()


def main():
    if os.geteuid() != 0 or Path(__file__).absolute() != ROOT / "scripts/staging-operations/paid.py" or len(sys.argv) != 2:
        controller.fail("STAGING_PAID_FIXED_ROOT_REQUIRED")
    run = sys.argv[1]
    directory, descriptor = metadata(run)
    status = directory / "status.json"
    with controller.lock():
        if status.exists():
            return
        sha = descriptor["sha"]
        helper = controller.load_preflight()
        if not helper.inspect_next_release(sha):
            controller.fail("STAGING_PAID_DEPLOYMENT_UNVERIFIED")
        permit = controller.bound_json(controller.private_file(PERMITS / ("authorization-" + run + ".json"), 16384, False))
        if (permit.get("runId") != run or not 1 <= len(permit["requests"]) <= 25 or
                (PERMITS / ("paused-" + run)).exists()):
            controller.fail("STAGING_PAID_REQUEST_NOT_APPROVED")
        spec = importlib.util.spec_from_file_location("preflight", ROOT / "scripts/staging-ssh-preflight.py")
        preflight = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(preflight)
        account = preflight.dataset_account(permit["dataset"])
        shared=scoped.marker(sha,run)
        if shared!=os.path.lexists(directory/'session-mode.json'):controller.fail('STAGING_CAMPAIGN_MODE_CHANGED')
        if shared and scoped.blob(directory/'session-mode.json')!={'version':scoped.VERSION,'run':run,'sha':sha}:controller.fail('STAGING_CAMPAIGN_MODE_CHANGED')
        preflight.verify_account(account, isolated_quote=permit["quoteAtoms"], request_count=len(permit["requests"]),**({'campaign_session':(sha,run,'before_worker')} if shared else {}))
        base = {"runId":run, "sha":sha, "startedAt":int(time.time()), "requests":len(permit["requests"]), "submitted":0}
        def checkpoint(submitted, totals):
            base["submitted"] = submitted
            if totals is not None:
                base["billing"] = totals
            controller.save(status, {**base, "phase":"running"})
        controller.save(status, {**base, "phase":"running"})
        try:
            result = launch(run, directory, descriptor, permit, account, checkpoint, shared)
            postcheck = helper.inspect_next_release(sha)
        except Exception:
            controller.save(status, {**base, "phase":"reconciliation_required"})
            raise
        with (directory / "http.log").open("ab") as output:
            if postcheck:
                output.write(("ACCEPTANCE_RELEASE_POSTCHECK " + sha + "\n").encode())
            output.write(("ACCEPTANCE_RUNNER_EXIT " + str(result) + "\n").encode())
            output.flush()
            os.fsync(output.fileno())
        controller.save(status, {**base, "phase":"runner_complete" if result == 0 and postcheck else "reconciliation_required"})


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    os.umask(0o077)
    try:
        main()
    except Exception as error:
        # Keep operational origins distinct without leaking URLs, secret fields,
        # provider responses or traceback text. An unknown exception is opaque.
        code=str(error)
        sys.exit(code if re.fullmatch(r"(?:PREFLIGHT|ROUTING|STAGING|AI_COST)_[A-Z_0-9]{2,90}",code) else "STAGING_PAID_JOB_BLOCKED")
