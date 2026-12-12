"""Install the staging preflight behind the existing sshd ForceCommand."""
import fcntl
import getpass
import grp
import json
import os
from pathlib import Path
import pwd
import re
import stat
import subprocess
import sys
import tempfile

ROOT = Path("/usr/local/lib/cashneuro-ssh-preflight-v2")
DIRECTORY = Path("/etc/cashneuro/ssh-preflight")
SETTINGS = DIRECTORY / "account.json"
DISPATCH = Path("/usr/local/sbin/cashneuro-codex-preflight")
BACKUP = DIRECTORY / "dispatcher.before-v2"
UNIT_DIRECTORY = Path("/etc/systemd/system")
KEYS = Path("/etc/ssh/authorized_keys/codex-staging")
RUNNER = ("/usr/bin/python3", "-I", str(ROOT / "scripts/staging-ssh-preflight.py"))
LAUNCHER = f'#!/bin/sh\nexec {RUNNER[0]} -I {RUNNER[2]}\n'.encode()
SOCKET_UNIT = "cashneuro-ssh-preflight.socket"
UNITS = (SOCKET_UNIT, "cashneuro-ssh-preflight@.service")
SYSTEMCTL = "/usr/bin/systemctl"
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8", "NODE_NO_WARNINGS": "1"}
CHECKED = re.compile(r"ACTIVE_SHA [a-f0-9]{40}\nANALYZER_PREFLIGHT_OK\nPREFLIGHT_OK\n")


def run(args, *, capture=False, timeout=30):
    return subprocess.run(args, check=True, text=True, capture_output=capture, env=ENV,
                          cwd="/", timeout=timeout).stdout


def trusted(path, kind=None):
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or (
        kind is not None and not kind(info.st_mode)
    ):
        raise SystemExit("Untrusted installation path: " + str(path))
    return info


def exists(path):
    return path.exists() or path.is_symlink()


def atomic(path, content, mode, group=None):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        if group is not None:
            os.fchown(file.fileno(), 0, group)
        os.fchmod(file.fileno(), mode)
        file.write(content)
        file.flush()
        os.fsync(file.fileno())
    try:
        temporary.replace(path)
        fd = os.open(path.parent, os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    finally:
        temporary.unlink(missing_ok=True)


def validate_ssh_config(config, keys):
    values = dict(line.split(" ", 1) for line in config.splitlines() if " " in line)
    required = {
        "forcecommand": str(DISPATCH), "disableforwarding": "yes", "permittty": "no",
        "permituserrc": "no", "authenticationmethods": "publickey",
        "passwordauthentication": "no", "kbdinteractiveauthentication": "no",
        "permituserenvironment": "no",
    }
    for option, expected in required.items():
        if values.get(option) != expected:
            raise SystemExit("Unexpected effective SSH option: " + option)
    paths = [path.replace("%u", "codex-staging") for path in values.get("authorizedkeysfile", "").split()]
    if paths != [str(KEYS)]:
        raise SystemExit("Unexpected AuthorizedKeysFile for codex-staging")
    active = [line.strip() for line in keys.splitlines() if line.strip() and not line.lstrip().startswith("#")]
    allowed = re.compile(r'(?:restrict,from="100\.64\.0\.0/10"|from="100\.64\.0\.0/10",restrict)\s+ssh-ed25519\s+[A-Za-z0-9+/=]{68}(?:\s+.*)?')
    if not active or not all(allowed.fullmatch(line) for line in active):
        raise SystemExit("Expected restricted, Tailnet-scoped staging SSH keys")


def verify_ssh():
    trusted(KEYS.parent, stat.S_ISDIR)
    trusted(KEYS, stat.S_ISREG)
    trusted(DISPATCH.parent, stat.S_ISDIR)
    trusted(DISPATCH, stat.S_ISREG)
    config = run(["/usr/sbin/sshd", "-T", "-C", "user=codex-staging,host=localhost,addr=100.64.0.1"], capture=True)
    validate_ssh_config(config, KEYS.read_text())
    group = grp.getgrnam("codex-staging")
    if group.gr_gid == 0 or pwd.getpwnam("codex-staging").pw_gid != group.gr_gid or set(group.gr_mem) - {"codex-staging"} or any(
        user.pw_gid == group.gr_gid and user.pw_name != "codex-staging" for user in pwd.getpwall()
    ):
        raise SystemExit("The socket requires a private codex-staging group")


def check_worker_user():
    if not any(user.pw_name == "cashneuro-preflight" for user in pwd.getpwall()):
        run(["/usr/sbin/useradd", "--system", "--user-group", "--no-create-home",
             "--shell", "/usr/sbin/nologin", "cashneuro-preflight"])
    worker = pwd.getpwnam("cashneuro-preflight")
    if worker.pw_uid == 0 or worker.pw_gid == 0 or worker.pw_shell != "/usr/sbin/nologin":
        raise SystemExit("Unexpected preflight worker account")


def account_configuration(required_dataset=None):
    email = input("Dedicated synthetic staging account email: ").strip()
    if not re.fullmatch(r"[^\s@\x00-\x1f]{1,250}@[^\s@\x00-\x1f]{1,65}", email):
        raise SystemExit("Invalid account email")
    dataset = required_dataset or input("Sealed dataset [standard_ledger]: ").strip() or "standard_ledger"
    if dataset not in ("standard_ledger", "goal_history", "credit_ledger", "empty_workspace"):
        raise SystemExit("Expected a sealed staging dataset")
    slots = int(input("Required free chat slots [1]: ").strip() or "1")
    if not 1 <= slots <= 100:
        raise SystemExit("Expected 1–100 chat slots")
    password = getpass.getpass("Staging account password (hidden): ")
    if not 1 <= len(password) <= 4096:
        raise SystemExit("Invalid password")
    return json.dumps(dict(email=email, password=password, dataSet=dataset, chatSlots=slots)).encode()


def verify_result(args):
    result = subprocess.run(args, capture_output=True, text=True, cwd="/", env=ENV, timeout=115)
    if result.returncode or not CHECKED.fullmatch(result.stdout):
        code = re.fullmatch(r"PREFLIGHT_FAILED ([A-Z_]{2,90})\n", result.stdout)
        raise SystemExit("Preflight check failed: " + (code[1] if code else "INVALID_RESPONSE"))


def verify_socket(launcher):
    base = ["/usr/sbin/runuser", "-u", "codex-staging", "--", "/usr/bin/env", "-i"]
    for command in ("", "bash", "preflight --live", "preflight; bash"):
        result = subprocess.run([*base, "SSH_ORIGINAL_COMMAND=" + command, str(launcher)],
                                capture_output=True, text=True, cwd="/", env=ENV, timeout=10)
        if result.returncode != 1 or result.stdout != "ACCESS_DENIED\n":
            raise SystemExit("The dispatcher did not reject a forbidden command")
    verify_result([*base, "SSH_ORIGINAL_COMMAND=preflight", str(launcher)])


def install():
    units = {UNIT_DIRECTORY / name: (ROOT / "scripts/staging-ssh-preflight" / name).read_bytes() for name in UNITS}
    for path, content in units.items():
        if exists(path):
            trusted(path, stat.S_ISREG)
            if path.read_bytes() != content:
                raise SystemExit("Unexpected existing unit: " + path.name)
    current = DISPATCH.read_bytes()
    current_info = trusted(DISPATCH, stat.S_ISREG)
    mode = stat.S_IMODE(current_info.st_mode)
    if exists(BACKUP):
        trusted(BACKUP, stat.S_ISREG)
        if current not in (BACKUP.read_bytes(), LAUNCHER):
            raise SystemExit("ForceCommand was changed by another operator")
    elif current == LAUNCHER:
        raise SystemExit("Original ForceCommand backup is missing")
    else:
        atomic(BACKUP, current, mode, current_info.st_gid)
    if exists(SETTINGS):
        trusted(SETTINGS, stat.S_ISREG)
        previous = SETTINGS.read_bytes()
        configuration = previous
    else:
        previous = None
        configuration = account_configuration()

    check_worker_user()
    with tempfile.NamedTemporaryFile(dir=DIRECTORY) as candidate:
        candidate.write(configuration)
        candidate.flush()
        verify_result([*RUNNER, "--check-account", candidate.name])
    try:
        if previous is None:
            atomic(SETTINGS, configuration, 0o600)
        for path, content in units.items():
            if not path.exists():
                atomic(path, content, 0o644)
        run([SYSTEMCTL, "daemon-reload"])
        run([SYSTEMCTL, "enable", "--now", SOCKET_UNIT])
        if current == LAUNCHER:
            verify_socket(DISPATCH)
        else:
            with tempfile.TemporaryDirectory(dir=DISPATCH.parent) as directory:
                Path(directory).chmod(0o755)
                candidate = Path(directory) / "preflight"
                atomic(candidate, LAUNCHER, mode, current_info.st_gid)
                verify_socket(candidate)
                if DISPATCH.read_bytes() != current:
                    raise SystemExit("ForceCommand changed during installation")
                candidate.replace(DISPATCH)
                fd = os.open(DISPATCH.parent, os.O_DIRECTORY)
                try:
                    os.fsync(fd)
                finally:
                    os.close(fd)
    except (Exception, KeyboardInterrupt, SystemExit):
        # If interrupted after the atomic switch, the candidate socket already passed.
        if previous is None and DISPATCH.read_bytes() != LAUNCHER:
            SETTINGS.unlink(missing_ok=True)
        raise
    print("PREFLIGHT_SSH_INSTALLED")


def rollback():
    trusted(BACKUP, stat.S_ISREG)
    original = BACKUP.read_bytes()
    current = DISPATCH.read_bytes()
    if current not in (LAUNCHER, original):
        raise SystemExit("ForceCommand was changed by another operator")
    if current != original:
        info = BACKUP.stat()
        atomic(DISPATCH, original, stat.S_IMODE(info.st_mode), info.st_gid)
    if (UNIT_DIRECTORY / SOCKET_UNIT).exists():
        run([SYSTEMCTL, "disable", "--now", SOCKET_UNIT])
    print("PREFLIGHT_SSH_ROLLED_BACK")


def main():
    if os.geteuid() != 0 or Path(__file__).resolve().parents[2] != ROOT:
        raise SystemExit("Run the installer from the fixed root-owned bundle")
    if sys.argv[1:] not in ([], ["--rollback"]):
        raise SystemExit("Expected no arguments or --rollback")
    for path in (ROOT.parent, ROOT, *ROOT.rglob("*")):
        trusted(path)
    DIRECTORY.mkdir(mode=0o700, exist_ok=True)
    if trusted(DIRECTORY, stat.S_ISDIR).st_mode & 0o077:
        raise SystemExit("Preflight configuration directory must be private to root")
    flags = os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW
    with os.fdopen(os.open(DIRECTORY / "install.lock", flags, 0o600), "r+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        verify_ssh()
        if sys.argv[1:]:
            rollback()
        else:
            install()


if __name__ == "__main__":
    main()
