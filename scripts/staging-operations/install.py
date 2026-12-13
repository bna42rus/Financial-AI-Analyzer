"""Install the fixed staging controller alongside the existing SSH readiness."""
import fcntl
import getpass
import grp
import importlib.util
import json
import os
from pathlib import Path
import re
import pwd
import stat
import subprocess
import sys
import tempfile

ROOT = Path("/usr/local/lib/cashneuro-staging-operations-v1")
PREFLIGHT = Path("/usr/local/lib/cashneuro-ssh-status-v1")
SOCKET = "cashneuro-staging-operations.socket"
UNITS = (SOCKET, "cashneuro-staging-operations@.service", "cashneuro-staging-promotion@.service",
         "cashneuro-staging-offline@.service", "cashneuro-staging-paid@.service")
JOB_PATH = ROOT / "scripts/staging-operations"
SHA = re.compile(r"[a-f0-9]{40}")
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_]{20,250}")


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def root_bundle():
    for path in (*ROOT.parents, ROOT, *ROOT.rglob("*")):
        info = path.lstat()
        if info.st_uid != 0 or info.st_mode & 0o022 or not (
            stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode) and info.st_nlink == 1
        ):
            raise SystemExit("STAGING_OPERATIONS_BUNDLE_UNTRUSTED")


def launcher(path, option):
    return f"#!/bin/sh\nexec /usr/bin/python3 -I {path} {option}\n".encode()


def verify_dispatch(v2, probe, sha):
    base = ["/usr/sbin/runuser", "-u", "codex-staging", "--", "/usr/bin/env", "-i"]
    for command in ("", "bash", "preflight --live", "deploy HEAD", "deploy " + sha + " --force",
                    "offline start ../../etc/passwd"):
        result = subprocess.run([*base, "SSH_ORIGINAL_COMMAND=" + command, str(probe)],
                                capture_output=True, env=v2.ENV, cwd="/", timeout=10)
        if result.returncode != 1 or result.stdout != b"ACCESS_DENIED\n":
            raise SystemExit("STAGING_OPERATIONS_DISPATCH_TOO_PERMISSIVE")
    for command in ("status", "release status", "offline status " + sha):
        data = json.loads(v2.run([*base, "SSH_ORIGINAL_COMMAND=" + command, str(probe)], capture=True))
        if data.get("paidCalls") != 0:
            raise SystemExit("STAGING_OPERATIONS_DISPATCH_INVALID")
        if command == "status" and (data.get("activeSha"), data.get("state")) != (sha, "ready"):
            raise SystemExit("STAGING_OPERATIONS_ACTIVE_SHA_MISMATCH")
        if command == "release status" and data.get("phase") != "status":
            raise SystemExit("STAGING_OPERATIONS_SOCKET_INVALID")
    denied = subprocess.run([*base, "SSH_ORIGINAL_COMMAND=paid status 00000000-0000-0000-0000-000000000000",
                             str(probe)], capture_output=True, env=v2.ENV, cwd="/", timeout=10)
    if denied.returncode != 1 or json.loads(denied.stdout) != {
        "phase": "blocked", "code": "STAGING_PAID_OWNER_APPROVAL_REQUIRED", "paidCalls": 0
    }:
        raise SystemExit("STAGING_OPERATIONS_PAID_GATE_INVALID")


def git_token(v2, promotion, configure):
    if promotion.TOKEN.exists():
        promotion.private_file(promotion.TOKEN, 1024)
        return
    if not configure:
        return
    if not sys.stdin.isatty():
        raise SystemExit("STAGING_OPERATIONS_TOKEN_REQUIRES_TERMINAL")
    value = getpass.getpass("GitHub fine-grained read-only token for this repository: ")
    if not TOKEN_PATTERN.fullmatch(value):
        raise SystemExit("STAGING_OPERATIONS_GITHUB_TOKEN_INVALID")
    v2.atomic(promotion.TOKEN, (value + "\n").encode(), 0o600)


def configure(v2, promotion, sha, rollback=False, token=False):
    past = launcher(PREFLIGHT / "scripts/staging-ssh-preflight.py", "--dispatch-status")
    next_launcher = launcher(JOB_PATH / "ssh.py", "--dispatch")
    info = v2.trusted(v2.DISPATCH, stat.S_ISREG)
    previous = v2.DISPATCH.read_bytes()
    if previous not in (past, next_launcher):
        raise SystemExit("STAGING_OPERATIONS_PREVIOUS_DISPATCHER_CHANGED")
    units = {v2.UNIT_DIRECTORY / name: (JOB_PATH / name).read_bytes() for name in UNITS}
    for path, content in units.items():
        if v2.exists(path) and (not v2.trusted(path, stat.S_ISREG) or path.read_bytes() != content):
            raise SystemExit("STAGING_OPERATIONS_EXISTING_UNIT_CHANGED")
    mode = stat.S_IMODE(info.st_mode)
    if rollback:
        v2.run([v2.SYSTEMCTL, "is-active", "--quiet", "cashneuro-ssh-status.socket"])
        if previous != past:
            v2.atomic(v2.DISPATCH, past, mode, info.st_gid)
        if (v2.UNIT_DIRECTORY / SOCKET).exists():
            v2.run([v2.SYSTEMCTL, "disable", "--now", SOCKET])
        print("STAGING_OPERATIONS_DISPATCHER_ROLLED_BACK")
        return
    for directory in (promotion.STATE, promotion.APPROVALS):
        directory.mkdir(mode=0o700, exist_ok=True)
        promotion.directory_chain(directory)
        promotion.trusted(directory, True)
    jobs = promotion.STATE / "paid"
    jobs.mkdir(mode=0o700, exist_ok=True)
    promotion.trusted(jobs, True)
    workers = Path("/var/lib/cashneuro-staging-paid-workers")
    workers.mkdir(mode=0o711, exist_ok=True)
    promotion.directory_chain(workers)
    workers.chmod(0o711)
    try:
        worker = pwd.getpwnam("cashneuro-acceptance-runner")
    except KeyError:
        v2.run(["/usr/sbin/useradd","--system","--user-group","--no-create-home","--shell","/usr/sbin/nologin",
                "cashneuro-acceptance-runner"])
        worker = pwd.getpwnam("cashneuro-acceptance-runner")
    if min(worker.pw_uid,worker.pw_gid) <= 0 or worker.pw_shell != "/usr/sbin/nologin":
        raise SystemExit("STAGING_OPERATIONS_ACCEPTANCE_WORKER_INVALID")
    if grp.getgrnam("cashneuro-staging-code").gr_gid == 0:
        raise SystemExit("STAGING_OPERATIONS_CODE_GROUP_INVALID")
    git_token(v2, promotion, token)
    for path, content in units.items():
        if not v2.exists(path):
            v2.atomic(path, content, 0o644)
    v2.run([v2.SYSTEMCTL, "daemon-reload"])
    try:
        v2.run([v2.SYSTEMCTL, "enable", "--now", SOCKET])
        with tempfile.TemporaryDirectory(dir=v2.DISPATCH.parent) as temp:
            Path(temp).chmod(0o755)
            probe = Path(temp) / "operations"
            v2.atomic(probe, next_launcher, mode, info.st_gid)
            verify_dispatch(v2, probe, sha)
            if v2.DISPATCH.read_bytes() != previous:
                raise SystemExit("STAGING_OPERATIONS_DISPATCHER_CHANGED")
            if previous != next_launcher:
                v2.atomic(v2.DISPATCH, next_launcher, mode, info.st_gid)
    except (Exception, KeyboardInterrupt, SystemExit):
        if v2.DISPATCH.read_bytes() == past:
            v2.run([v2.SYSTEMCTL, "disable", "--now", SOCKET])
        raise
    print("STAGING_OPERATIONS_INSTALLED")


def main():
    if os.geteuid() != 0 or Path(__file__).absolute() != JOB_PATH / "install.py":
        raise SystemExit("STAGING_OPERATIONS_ROOT_BUNDLE_REQUIRED")
    sys.dont_write_bytecode = True
    args = sys.argv[1:]
    rollback = args == ["--rollback"]
    if not rollback and not (len(args) in (1, 2) and SHA.fullmatch(args[0]) and
                             args[1:] in ([], ["--configure-github-token"])):
        raise SystemExit("Expected ACTIVE_SHA [--configure-github-token] or --rollback")
    root_bundle()
    v2 = load("installer", PREFLIGHT / "scripts/staging-ssh-preflight/install.py")
    promotion = load("release", JOB_PATH / "release.py")
    v2.trusted(v2.DIRECTORY, stat.S_ISDIR)
    with os.fdopen(os.open(v2.DIRECTORY / "install.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600), "rb") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        v2.verify_ssh()
        configure(v2, promotion, args[0], rollback=rollback, token=len(args) == 2)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(str(error) if type(error) is SystemExit else "STAGING_OPERATIONS_INSTALL_FAILED", file=sys.stderr)
        sys.exit(1)
