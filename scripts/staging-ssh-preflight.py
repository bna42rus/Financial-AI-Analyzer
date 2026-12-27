"""Fixed SSH-to-socket dispatcher and server-side staging preflight."""
import json
import os
from pathlib import Path
import pwd
import re
import socket
import stat
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
SOCKET = "/run/cashneuro-ssh-preflight.sock"
STATUS_SOCKET = "/run/cashneuro-ssh-status.sock"
UNIT = "cashneuro-staging-api@finance.service"
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}
FAIL = re.compile(rb"PREFLIGHT_WORKER_FAILED ([A-Z_]{2,90})")
SHA = re.compile(r"[a-f0-9]{40}")
CODE = re.compile(r"[A-Z_]{2,90}")
DATASETS = ("standard_ledger", "goal_history", "credit_ledger", "empty_workspace")
ACCOUNT = Path("/etc/cashneuro/ssh-preflight/account.json")
STATUS_COMMANDS = ("status", *("readiness " + dataset for dataset in DATASETS))


def run(args, *, data=None, user=None, timeout=16):
    roles = {} if user is None else dict(user=user.pw_uid, group=user.pw_gid, extra_groups=[])
    source = {"stdin": subprocess.DEVNULL} if data is None else {"input": data}
    return subprocess.run(args, capture_output=True, timeout=timeout, env=ENV, **source,
                          cwd="/", check=True, **roles).stdout


def active_sha():
    path = run(["/usr/bin/systemctl", "show", UNIT, "--property=WorkingDirectory", "--value"]).decode().strip()
    match = re.fullmatch(r"/srv/cashneuro/staging/backend-releases/([a-f0-9]{40})/apps/api", path)
    if not match:
        raise ValueError("STAGING_ACTIVE_RELEASE_INVALID")
    sha = match[1]
    try:
        run(["/usr/bin/python3", "-I", str(ROOT / "scripts/update-staging-release.py"), "--inspect-next-release", sha])
    except subprocess.SubprocessError:
        raise ValueError("STAGING_ACTIVE_RELEASE_UNVERIFIED") from None
    return sha


def read_account(path):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as file:
        info = os.fstat(file.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077 or info.st_size > 32768:
            raise ValueError("PREFLIGHT_ACCOUNT_FILE_INVALID")
        value = json.loads(file.read(32769))
    if (set(value) != {"email", "password", "dataSet", "chatSlots"}
            or not isinstance(value["email"], str) or not re.fullmatch(r"[^\s@\x00-\x1f]{1,250}@[^\s@\x00-\x1f]{1,65}", value["email"])
            or not isinstance(value["password"], str) or not 1 <= len(value["password"]) <= 4096
            or value["dataSet"] not in DATASETS
            or type(value["chatSlots"]) is not int or not 1 <= value["chatSlots"] <= 100):
        raise ValueError("PREFLIGHT_ACCOUNT_FILE_INVALID")
    return value


def verify_account(account, isolated_quote=None, request_count=None, *, campaign_session=None):
    if os.geteuid() != 0:
        raise ValueError("PREFLIGHT_SERVICE_REQUIRED")
    diagnostic = json.loads(run(["/usr/bin/python3", "-I",
                                 str(ROOT / "scripts/diagnose-analyzer-cost-staging.py"), "--request-ids-stdin"],
                                data=json.dumps({"email": account["email"], "ids": []}).encode()))
    accounting = {key: diagnostic[key] for key in ("limitAtoms", "spentAtoms", "heldAtoms", "price")}
    if diagnostic["accountFound"] is not True:
        raise ValueError("PREFLIGHT_ACCOUNT_NOT_FOUND")
    if isolated_quote is not None:
        if not isinstance(isolated_quote, str) or not re.fullmatch(r"[1-9]\d{0,11}", isolated_quote):
            raise ValueError("PREFLIGHT_ACCEPTANCE_QUOTE_INVALID")
        # A new owner-approved accounting project starts empty. Existing
        # unresolved holds still block the readiness check.
        if type(request_count) is not int or not 1 <= request_count <= 25:
            raise ValueError("PREFLIGHT_ACCEPTANCE_QUOTE_INVALID")
        accounting.update(limitAtoms=isolated_quote, spentAtoms="0", acceptanceRequests=request_count)
    elif request_count is not None:
        raise ValueError("PREFLIGHT_ACCEPTANCE_QUOTE_INVALID")
    worker = pwd.getpwnam("cashneuro-preflight")
    if worker.pw_uid == 0 or worker.pw_gid == 0:
        raise ValueError("PREFLIGHT_WORKER_USER_INVALID")
    try:
        if campaign_session is not None:
            import importlib.util
            sha,run_id,stage=campaign_session
            if isolated_quote is None or sha!=active_sha():raise ValueError("STAGING_CAMPAIGN_SCOPE_CHANGED")
            path=ROOT/"scripts/staging-operations/campaign_session.py"
            spec=importlib.util.spec_from_file_location("campaign_session",path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
            result=m.relay_preflight(ROOT,sha,run_id,stage,account,accounting,worker,ENV)
        else:result = run(["/usr/bin/node", "--experimental-transform-types", str(ROOT / "scripts/staging-ssh-preflight-worker.ts")],
                     data=json.dumps({"account": account, "accounting": accounting}).encode(), user=worker, timeout=65)
    except subprocess.CalledProcessError as error:
        match = next((match for line in (error.stdout or b"").splitlines() if (match := FAIL.fullmatch(line))), None)
        raise ValueError(match[1].decode() if match else "PREFLIGHT_WORKER_ERROR") from None
    if not result.splitlines() or result.splitlines()[-1] != b"PREFLIGHT_WORKER_OK":
        raise ValueError("PREFLIGHT_WORKER_ERROR")


def preflight(account_path=ACCOUNT):
    sha = active_sha()
    verify_account(read_account(account_path))
    if active_sha() != sha:
        raise ValueError("STAGING_ACTIVE_RELEASE_CHANGED")
    print("ACTIVE_SHA", sha)
    print("ANALYZER_PREFLIGHT_OK")
    print("PREFLIGHT_OK")


def error_code(error):
    code = str(error) if type(error) is ValueError else ""
    return code if CODE.fullmatch(code) else "PREREQUISITE_FAILED"


def dataset_account(dataset):
    try:
        account = read_account(ACCOUNT.with_name("account-" + dataset + ".json"))
    except FileNotFoundError:
        try:
            account = read_account(ACCOUNT)
        except FileNotFoundError:
            raise ValueError("PREFLIGHT_ACCOUNT_NOT_CONFIGURED") from None
        if account["dataSet"] != dataset:
            raise ValueError("PREFLIGHT_ACCOUNT_NOT_CONFIGURED") from None
    if account["dataSet"] != dataset:
        raise ValueError("PREFLIGHT_ACCOUNT_DATASET_MISMATCH")
    return account


def status_report(command):
    dataset = command.removeprefix("readiness ") if command != "status" else None
    report = {"version": "cashneuro-staging-status/1", "activeSha": None, "dataset": dataset,
              "state": "blocked", "code": None, "paidCalls": 0}
    try:
        if os.geteuid() != 0 or command not in STATUS_COMMANDS:
            raise ValueError("ACCESS_DENIED")
        sha = active_sha()
        if dataset:
            verify_account(dataset_account(dataset))
            if active_sha() != sha:
                raise ValueError("STAGING_ACTIVE_RELEASE_CHANGED")
        report.update(activeSha=sha, state="ready")
    except Exception as error:
        report["code"] = error_code(error)
    return report


def validate_status(data, command):
    report = json.loads(data)
    if (type(report) is not dict or set(report) != {"version", "activeSha", "dataset", "state", "code", "paidCalls"}
            or report["version"] != "cashneuro-staging-status/1"
            or report["dataset"] != (None if command == "status" else command.removeprefix("readiness "))
            or type(report["paidCalls"]) is not int or report["paidCalls"] != 0):
        raise ValueError("STAGING_STATUS_INVALID")
    sha, code = report["activeSha"], report["code"]
    if report["state"] == "ready" and type(sha) is str and SHA.fullmatch(sha) and code is None:
        return report
    if report["state"] == "blocked" and sha is None and type(code) is str and CODE.fullmatch(code):
        return report
    raise ValueError("STAGING_STATUS_INVALID")


def serve_status():
    # systemd passes the accepted socket as stdin. Reject partial/oversized requests.
    with socket.socket(fileno=os.dup(0)) as connection:
        connection.settimeout(3)
        with connection.makefile("rb") as request:
            data = request.read(65).decode("ascii")
            if not data.endswith("\n"):
                return 1
            command = data[:-1]
    if command not in STATUS_COMMANDS:
        return 1
    print(json.dumps(status_report(command), separators=(",", ":")))
    return 0


def socket_request(path, command=None):
    with socket.socket(socket.AF_UNIX) as connection:
        connection.settimeout(110)
        connection.connect(path)
        if command is not None:
            connection.sendall(command.encode("ascii") + b"\n")
            connection.shutdown(socket.SHUT_WR)
        with connection.makefile("rb") as response:
            data = response.read(1025)
        if len(data) > 1024:
            raise ValueError()
        return data


def dispatch(status_enabled=False):
    command = os.environ.get("SSH_ORIGINAL_COMMAND")
    if status_enabled and command in STATUS_COMMANDS:
        try:
            report = validate_status(socket_request(STATUS_SOCKET, command), command)
            print(json.dumps(report, separators=(",", ":")))
            return 0 if report["state"] == "ready" else 1
        except (OSError, ValueError):
            print("STAGING_STATUS_UNAVAILABLE")
            return 1
    if command != "preflight":
        print("ACCESS_DENIED")
        return 1
    try:
        data = socket_request(SOCKET)
        lines = data.decode("ascii").splitlines()
        if (len(lines) == 3 and re.fullmatch(r"ACTIVE_SHA [a-f0-9]{40}", lines[0])
                and lines[1:] == ["ANALYZER_PREFLIGHT_OK", "PREFLIGHT_OK"]):
            print(data.decode("ascii"), end="")
            return 0
        if len(lines) == 1 and re.fullmatch(r"PREFLIGHT_FAILED [A-Z_]{2,90}", lines[0]):
            print(lines[0])
            return 1
    except (OSError, ValueError):
        pass
    print("PREFLIGHT_FAILED SERVICE_UNAVAILABLE")
    return 1


if __name__ == "__main__":
    args = sys.argv[1:]
    if args == ["--serve"] or len(args) == 2 and args[0] == "--check-account":
        try:
            if len(args) == 2:
                preflight(args[1])
            else:
                preflight()
        except Exception as error:
            print("PREFLIGHT_FAILED", error_code(error))
            sys.exit(1)
    elif args == ["--serve-status"]:
        try:
            sys.exit(serve_status())
        except (OSError, ValueError):
            sys.exit(1)
    elif args == ["--dispatch-status"]:
        sys.exit(dispatch(status_enabled=True))
    else:
        sys.exit(dispatch() if not args else 1)
