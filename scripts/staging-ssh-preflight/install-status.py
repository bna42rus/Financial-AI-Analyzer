"""Install/roll back the read-only status extension without replacing preflight v2."""
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

ROOT = Path("/usr/local/lib/cashneuro-ssh-status-v1")
UNITS = ("cashneuro-ssh-status.socket", "cashneuro-ssh-status@.service")
EXPECTED = re.compile(r"[a-f0-9]{40}")
DATASETS = ("standard_ledger", "goal_history", "credit_ledger", "empty_workspace")


def load_installer():
    path = ROOT / "scripts/staging-ssh-preflight/install.py"
    spec = importlib.util.spec_from_file_location("preflight_installer", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def root_bundle():
    # Validate before importing a sibling as root. The installer belongs to a
    # separately reviewed immutable bundle installed by the Timeweb admin.
    for path in (Path("/usr"), Path("/usr/local"), ROOT.parent, ROOT, *ROOT.rglob("*")):
        info = path.lstat()
        if info.st_uid != 0 or info.st_mode & 0o022 or not (
            stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)
        ):
            raise SystemExit("Untrusted readiness bundle")


def verify_dispatch(v2, launcher, expected):
    base = ["/usr/sbin/runuser", "-u", "codex-staging", "--", "/usr/bin/env", "-i"]
    for command in ("", "bash", "preflight --live", "status now", "readiness unknown", "deploy", "rollback"):
        result = subprocess.run([*base, "SSH_ORIGINAL_COMMAND=" + command, str(launcher)],
                                capture_output=True, env=v2.ENV, cwd="/", timeout=10)
        if result.returncode != 1 or result.stdout != b"ACCESS_DENIED\n":
            raise SystemExit("Readiness dispatcher accepted an unsupported command")
    for command in ("status", "preflight"):
        result = v2.run([*base, "SSH_ORIGINAL_COMMAND=" + command, str(launcher)], capture=True, timeout=115)
        if command == "preflight":
            if not v2.CHECKED.fullmatch(result) or not result.startswith("ACTIVE_SHA " + expected + "\n"):
                raise SystemExit("Legacy preflight failed after adding readiness")
        else:
            report = json.loads(result)
            if report != {"version": "cashneuro-staging-status/1", "activeSha": expected, "dataset": None,
                          "state": "ready", "code": None, "paidCalls": 0}:
                raise SystemExit("Readiness status did not verify the expected active SHA")


def add_account(v2, dataset):
    target = v2.DIRECTORY / ("account-" + dataset + ".json")
    if v2.exists(target):
        raise SystemExit("Dataset account already configured")
    configuration = v2.account_configuration(dataset)
    with tempfile.NamedTemporaryFile(dir=v2.DIRECTORY) as candidate:
        candidate.write(configuration)
        candidate.flush()
        runner = ROOT / "scripts/staging-ssh-preflight.py"
        v2.verify_result(["/usr/bin/python3", "-I", str(runner), "--check-account", candidate.name])
    v2.atomic(target, configuration, 0o600)
    print("STAGING_DATASET_ACCOUNT_CONFIGURED", dataset)


def configure(v2, expected, rollback):
    runner = ROOT / "scripts/staging-ssh-preflight.py"
    launcher = f"#!/bin/sh\nexec /usr/bin/python3 -I {runner} --dispatch-status\n".encode()
    info = v2.trusted(v2.DISPATCH, stat.S_ISREG)
    current = v2.DISPATCH.read_bytes()
    mode = stat.S_IMODE(info.st_mode)
    if current not in (v2.LAUNCHER, launcher):
        raise SystemExit("Expected the verified v2 or readiness ForceCommand launcher")
    v2.trusted(Path(v2.RUNNER[2]), stat.S_ISREG)
    if rollback:
        unit = v2.UNIT_DIRECTORY / UNITS[0]
        if v2.exists(unit):
            v2.trusted(unit, stat.S_ISREG)
            if unit.read_bytes() != (ROOT / "scripts/staging-ssh-preflight" / UNITS[0]).read_bytes():
                raise SystemExit("Readiness socket unit changed")
        if current == launcher:
            # The rollback must also work during an application outage.
            v2.run([v2.SYSTEMCTL, "is-active", "--quiet", v2.SOCKET_UNIT])
            v2.atomic(v2.DISPATCH, v2.LAUNCHER, mode, info.st_gid)
        if v2.exists(unit):
            v2.run([v2.SYSTEMCTL, "disable", "--now", UNITS[0]])
        print("STAGING_SSH_STATUS_ROLLED_BACK")
        return
    units = {v2.UNIT_DIRECTORY / name: (ROOT / "scripts/staging-ssh-preflight" / name).read_bytes() for name in UNITS}
    for path, content in units.items():
        if v2.exists(path):
            v2.trusted(path, stat.S_ISREG)
            if path.read_bytes() != content:
                raise SystemExit("Unexpected existing readiness unit")
    for path, content in units.items():
        if not path.exists():
            v2.atomic(path, content, 0o644)
    v2.run([v2.SYSTEMCTL, "daemon-reload"])
    try:
        v2.run([v2.SYSTEMCTL, "enable", "--now", UNITS[0]])
        with tempfile.TemporaryDirectory(dir=v2.DISPATCH.parent) as directory:
            Path(directory).chmod(0o755)
            candidate = Path(directory) / "readiness"
            v2.atomic(candidate, launcher, mode, info.st_gid)
            verify_dispatch(v2, candidate, expected)
            if v2.DISPATCH.read_bytes() != current:
                raise SystemExit("ForceCommand changed during installation")
            if current != launcher:
                v2.atomic(v2.DISPATCH, launcher, mode, info.st_gid)
    except (Exception, KeyboardInterrupt, SystemExit):
        if v2.DISPATCH.read_bytes() == v2.LAUNCHER:
            v2.run([v2.SYSTEMCTL, "disable", "--now", UNITS[0]])
        raise
    print("STAGING_SSH_STATUS_INSTALLED")


def main():
    if os.geteuid() != 0 or Path(__file__).absolute() != ROOT / "scripts/staging-ssh-preflight/install-status.py":
        raise SystemExit("Run the installer from the fixed root-owned bundle")
    root_bundle()
    sys.dont_write_bytecode = True
    args = sys.argv[1:]
    install = len(args) == 1 and EXPECTED.fullmatch(args[0])
    add = len(args) == 2 and args[0] == "--add-account" and args[1] in DATASETS
    rollback = args == ["--rollback"]
    if not (install or add or rollback):
        raise SystemExit("Expected an active SHA, --add-account DATASET, or --rollback")
    v2 = load_installer()
    v2.trusted(v2.DIRECTORY.parent, stat.S_ISDIR)
    if v2.trusted(v2.DIRECTORY, stat.S_ISDIR).st_mode & 0o077:
        raise SystemExit("Preflight configuration directory must be private")
    flags = os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW
    with os.fdopen(os.open(v2.DIRECTORY / "install.lock", flags, 0o600), "r+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        v2.verify_ssh()
        if add:
            add_account(v2, args[1])
        else:
            configure(v2, args[0], rollback)


if __name__ == "__main__":
    main()
