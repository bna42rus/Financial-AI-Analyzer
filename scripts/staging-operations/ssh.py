"""Closed SSH protocol for release jobs; credentials and job logs stay on Staging."""
import importlib.util
import json
import os
from pathlib import Path
import re
import socket
import stat
import subprocess
import sys

ROOT = Path("/usr/local/lib/cashneuro-staging-operations-v1")
STATUS = Path("/usr/local/lib/cashneuro-ssh-status-v1/scripts/staging-ssh-preflight.py")
SOCKET = "/run/cashneuro-staging-operations.sock"
JOB = re.compile(r"(deploy|rollback) ([a-f0-9]{40})")
JOB_STATUS = re.compile(r"release job ((?:deploy|rollback)-[a-f0-9]{40})")
OFFLINE = re.compile(r"offline (start|status) ([a-f0-9]{40})")
PAID = re.compile(r"paid (start|status|pause) ([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})")
COMMANDS = ("release status", "release sources")
PREFIX = "cashneuro-staging-promotion@"
MAX_RESPONSE = 8192
CODE = re.compile(r"[A-Z_]{1,90}")
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}


def permitted(command):
    return command in COMMANDS or any(pattern.fullmatch(command) for pattern in (JOB, JOB_STATUS, OFFLINE, PAID))


def release():
    spec = importlib.util.spec_from_file_location("promotion", ROOT / "scripts/staging-operations/release.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def root_request(command):
    if os.geteuid() != 0:
        raise ValueError("STAGING_OPERATIONS_ROOT_REQUIRED")
    module = release()
    if command == "release status":
        return {"phase": "status", "transaction": module.read_state(), "paidCalls": 0}
    if command == "release sources":
        return public_sources()
    offline = OFFLINE.fullmatch(command)
    if offline:
        return offline_request(*offline.groups(), module)
    paid = PAID.fullmatch(command)
    if paid:
        return paid_request(*paid.groups(), module)
    status = JOB_STATUS.fullmatch(command)
    if status:
        instance = status[1]
        try:
            return module.bound_json(module.private_file(module.STATE / ("job-" + instance + ".json"), 8192))
        except FileNotFoundError:
            return {"phase": "missing", "paidCalls": 0}
    match = JOB.fullmatch(command)
    if not match:
        raise ValueError("STAGING_OPERATIONS_COMMAND_DENIED")
    operation, sha = match.groups()
    job = operation + "-" + sha
    unit = PREFIX + job + ".service"
    start_unit(unit)
    return {"phase": "queued", "operation": operation, "sha": sha, "job": job, "paidCalls": 0}


def start_unit(unit):
    response = subprocess.run(
        ["/usr/bin/systemctl", "start", "--no-block", unit],
        stdin=subprocess.DEVNULL, capture_output=True, timeout=10, env=ENV, cwd="/",
    )
    if response.returncode:
        raise ValueError("STAGING_OPERATIONS_JOB_START_FAILED")


def offline_request(action, sha, module):
    unit = "cashneuro-staging-offline@" + sha + ".service"
    path = Path("/var/lib/private/cashneuro-staging-tests-" + sha) / "status.json"
    report = {"phase": "missing", "sha": sha, "paidCalls": 0}
    try:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW), "rb") as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 8192:
                raise ValueError("STAGING_OFFLINE_STATUS_INVALID")
            value = json.loads(stream.read(8193))
        if type(value) is not dict or value.get("sha") != sha or value.get("phase") not in ("passed", "blocked", "running"):
            raise ValueError("STAGING_OFFLINE_STATUS_INVALID")
        report["phase"] = value["phase"]
        if type(value.get("batches")) is int and type(value.get("completedBatches")) is int and (
            0 <= value["completedBatches"] <= value["batches"] <= 30
        ):
            report.update(batches=value["batches"], completedBatches=value["completedBatches"])
        if report["phase"] == "passed":
            if type(value.get("checks")) is not int or not 1 <= value["checks"] <= 100000:
                raise ValueError("STAGING_OFFLINE_STATUS_INVALID")
            report["checks"] = value["checks"]
        if report["phase"] == "blocked" and value.get("code") in (
            "STAGING_OFFLINE_FAILED", "STAGING_OFFLINE_DEPENDENCIES_REQUIRED", "STAGING_OFFLINE_CALENDAR_CHANGED",
            "STAGING_OFFLINE_SELECTOR_FAILED", "STAGING_OFFLINE_BATCH_FAILED", "STAGING_OFFLINE_EVIDENCE_FAILED",
        ):
            report["code"] = value["code"]
    except FileNotFoundError:
        pass
    if action == "status":
        if report["phase"] == "running":
            current = module.run("/usr/bin/systemctl", "show", unit, "--property=ActiveState", "--value").decode().strip()
            if current in ("inactive", "failed"):
                report["phase"] = "interrupted"
        return report
    if report["phase"] == "passed":
        return report
    module.directory_chain(module.RELEASES / sha)
    current = module.run("/usr/bin/systemctl", "list-units", "--type=service", "--state=activating,running",
                         "--no-legend", "--plain", "cashneuro-staging-offline@*.service").decode().splitlines()
    if any(line.split()[0] != unit for line in current if line.split()):
        raise ValueError("STAGING_OFFLINE_BUSY")
    start_unit(unit)
    return {"phase": "queued", "sha": sha, "paidCalls": 0}


def paid_request(action, run, module):
    directory = module.STATE / "paid" / run
    unit = "cashneuro-staging-paid@" + run + ".service"
    try:
        module.directory_chain(directory)
        planned = module.bound_json(module.private_file(directory / "job.json", 16384))
        permit_dir = Path("/etc/cashneuro-analyzer-acceptance")
        module.directory_chain(permit_dir)
        permit = module.bound_json(module.private_file(permit_dir / ("authorization-" + run + ".json"), 16384, False))
    except FileNotFoundError:
        raise ValueError("STAGING_PAID_OWNER_APPROVAL_REQUIRED") from None
    if planned.get("runId") != run or permit.get("runId") != run or not module.SHA.fullmatch(planned.get("sha", "")):
        raise ValueError("STAGING_PAID_OWNER_APPROVAL_REQUIRED")
    report = {"runId":run, "sha":planned["sha"], "paidCalls":0, "phase":"approved"}
    pause = permit_dir / ("paused-" + run)
    if action == "pause":
        module.atomic(pause, b"1\n", 0o644)
        return {**report, "phase":"paused"}
    try:
        data = module.bound_json(module.private_file(directory / "status.json", 8192))
        if data.get("runId") != run or data.get("phase") not in ("running", "runner_complete", "reconciliation_required"):
            raise ValueError("STAGING_PAID_STATUS_INVALID")
        report["phase"] = data["phase"]
        if type(data.get("requests")) is int and 1 <= data["requests"] <= 25:
            report["requests"] = data["requests"]
            if type(data.get("submitted")) is int and 0 <= data["submitted"] <= data["requests"]:
                report["submitted"] = data["submitted"]
        billing = data.get("billing")
        if type(billing) is dict:
            report["billing"] = {field:billing[field] for field in ("calls","inputTokens","outputTokens")
                                 if type(billing.get(field)) is int and 0 <= billing[field] <= 100_000_000}
            report["billing"].update({field:billing[field] for field in ("spentAtoms","heldAtoms")
                                      if type(billing.get(field)) is str and re.fullmatch(r"\d{1,40}", billing[field])})
    except FileNotFoundError:
        pass
    if report["phase"] == "running":
        current = module.run("/usr/bin/systemctl", "show", unit, "--property=ActiveState", "--value").decode().strip()
        if current in ("inactive", "failed"):
            report["phase"] = "reconciliation_required"
    if action == "status" or report["phase"] != "approved":
        return report
    if pause.exists():
        return {**report,"phase":"paused"}
    start_unit(unit)
    return {**report,"phase":"queued"}


def public_sources():
    # Fixed public URLs, a clean env, capped replies, no client-provided headers.
    import pwd
    user = pwd.getpwnam("cashneuro-preflight")
    if min(user.pw_uid, user.pw_gid) <= 0:
        raise ValueError("STAGING_OPERATIONS_FETCH_USER_INVALID")
    result = subprocess.run(
        ["/usr/bin/node", "--experimental-transform-types", str(ROOT / "scripts/check-analyzer-public-sources.ts")],
        stdin=subprocess.DEVNULL, capture_output=True, timeout=65, env=ENV, cwd="/",
        user=user.pw_uid, group=user.pw_gid, extra_groups=[],
    )
    if result.returncode not in (0, 2) or len(result.stdout) > MAX_RESPONSE:
        raise ValueError("STAGING_OPERATIONS_SOURCE_CHECK_FAILED")
    body = json.loads(result.stdout)
    if body.get("version") != "cashneuro-public-source-preflight/2" or body.get("paidCalls") != 0:
        raise ValueError("STAGING_OPERATIONS_SOURCE_CHECK_FAILED")
    return {"phase": "sources", "report": body, "paidCalls": 0}


def serve():
    with socket.socket(fileno=os.dup(0)) as connection:
        connection.settimeout(4)
        with connection.makefile("rb") as stream:
            wire = stream.read(80)
    if not wire.endswith(b"\n"):
        return 1
    command = wire[:-1].decode("ascii")
    if not permitted(command):
        return 1
    try:
        result = root_request(command)
    except Exception as error:
        code = str(error) if type(error) is ValueError else ""
        result = {"phase": "blocked", "code": code if CODE.fullmatch(code)
                  else "STAGING_OPERATIONS_FAILED", "paidCalls": 0}
    print(json.dumps(result, separators=(",", ":")))
    return 0


def dispatch():
    command = os.environ.get("SSH_ORIGINAL_COMMAND", "")
    if not permitted(command):
        os.execv("/usr/bin/python3", ["/usr/bin/python3", "-I", str(STATUS), "--dispatch-status"])
    with socket.socket(socket.AF_UNIX) as connection:
        connection.settimeout(110)
        connection.connect(SOCKET)
        connection.sendall(command.encode("ascii") + b"\n")
        connection.shutdown(socket.SHUT_WR)
        with connection.makefile("rb") as stream:
            raw = stream.read(MAX_RESPONSE + 1)
    if len(raw) > MAX_RESPONSE:
        return 1
    body = json.loads(raw)
    if type(body) is not dict or type(body.get("paidCalls")) is not int or body["paidCalls"] != 0:
        return 1
    print(json.dumps(body, separators=(",", ":")))
    return int(body.get("phase") == "blocked")


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    try:
        if sys.argv[1:] == ["--serve"]:
            sys.exit(serve())
        if sys.argv[1:] == ["--dispatch"]:
            sys.exit(dispatch())
    except (OSError, ValueError):
        print("STAGING_OPERATIONS_UNAVAILABLE")
    sys.exit(1)
