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
UNIT = "cashneuro-staging-api@finance.service"
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}
FAIL = re.compile(rb"PREFLIGHT_WORKER_FAILED ([A-Z_]{2,90})")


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
            or value["dataSet"] not in ("standard_ledger", "goal_history", "credit_ledger")
            or type(value["chatSlots"]) is not int or not 1 <= value["chatSlots"] <= 100):
        raise ValueError("PREFLIGHT_ACCOUNT_FILE_INVALID")
    return value


def preflight(account_path="/etc/cashneuro/ssh-preflight/account.json"):
    if os.geteuid() != 0:
        raise ValueError("PREFLIGHT_SERVICE_REQUIRED")
    sha = active_sha()
    account = read_account(account_path)
    diagnostic = json.loads(run(["/usr/bin/python3", "-I",
                                 str(ROOT / "scripts/diagnose-analyzer-cost-staging.py"), "--request-ids-stdin"],
                                data=json.dumps({"email": account["email"], "ids": []}).encode()))
    accounting = {key: diagnostic[key] for key in ("limitAtoms", "spentAtoms", "heldAtoms", "price")}
    if diagnostic["accountFound"] is not True:
        raise ValueError("PREFLIGHT_ACCOUNT_NOT_FOUND")
    worker = pwd.getpwnam("cashneuro-preflight")
    if worker.pw_uid == 0 or worker.pw_gid == 0:
        raise ValueError("PREFLIGHT_WORKER_USER_INVALID")
    try:
        result = run(["/usr/bin/node", "--experimental-transform-types", str(ROOT / "scripts/staging-ssh-preflight-worker.ts")],
                     data=json.dumps({"account": account, "accounting": accounting}).encode(), user=worker, timeout=65)
    except subprocess.CalledProcessError as error:
        match = next((match for line in (error.stdout or b"").splitlines() if (match := FAIL.fullmatch(line))), None)
        raise ValueError(match[1].decode() if match else "PREFLIGHT_WORKER_ERROR") from None
    if not result.splitlines() or result.splitlines()[-1] != b"PREFLIGHT_WORKER_OK":
        raise ValueError("PREFLIGHT_WORKER_ERROR")
    if active_sha() != sha:
        raise ValueError("STAGING_ACTIVE_RELEASE_CHANGED")
    print("ACTIVE_SHA", sha)
    print("ANALYZER_PREFLIGHT_OK")
    print("PREFLIGHT_OK")


def dispatch():
    if os.environ.get("SSH_ORIGINAL_COMMAND") != "preflight":
        print("ACCESS_DENIED")
        return 1
    try:
        with socket.socket(socket.AF_UNIX) as connection:
            connection.settimeout(110)
            connection.connect(SOCKET)
            with connection.makefile("rb") as response:
                data = response.read(1025)
            if len(data) > 1024:
                raise ValueError()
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
            code = str(error) if type(error) is ValueError else ""
            print("PREFLIGHT_FAILED", code if re.fullmatch(r"[A-Z_]{2,90}", code) else "PREREQUISITE_FAILED")
            sys.exit(1)
    else:
        sys.exit(dispatch())
