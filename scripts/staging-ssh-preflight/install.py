"""One-time operator installation from the root-owned, reviewed bundle."""
import getpass
import grp
import json
import os
from pathlib import Path
import pwd
import re
import shlex
import stat
import subprocess
import tempfile

ROOT = Path("/usr/local/lib/cashneuro-ssh-preflight")
SETTINGS = Path("/etc/cashneuro/ssh-preflight/account.json")
KEYS = Path("/etc/ssh/authorized_keys/codex-staging")
DISPATCH = f"/usr/bin/python3 -I {ROOT}/scripts/staging-ssh-preflight.py"
UNITS = ("cashneuro-ssh-preflight.socket", "cashneuro-ssh-preflight@.service")
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}


def run(args, *, capture=False, timeout=30):
    return subprocess.run(args, check=True, text=True, capture_output=capture, env=ENV, timeout=timeout).stdout


def trusted(path):
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
        raise SystemExit("Untrusted installation path: " + str(path))


def atomic(path, content, mode):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        os.fchmod(file.fileno(), mode)
        file.write(content)
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def check_worker_user():
    if not any(user.pw_name == "cashneuro-preflight" for user in pwd.getpwall()):
        run(["/usr/sbin/useradd", "--system", "--user-group", "--no-create-home",
             "--shell", "/usr/sbin/nologin", "cashneuro-preflight"])
    worker = pwd.getpwnam("cashneuro-preflight")
    if worker.pw_uid == 0 or worker.pw_gid == 0 or worker.pw_shell != "/usr/sbin/nologin":
        raise SystemExit("Unexpected preflight worker account")


def replace_key():
    trusted(KEYS.parent)
    trusted(KEYS)
    public = shlex.split(input("Registered public SSH key (public line only): "))
    if len(public) < 2 or public[0] != "ssh-ed25519" or not re.fullmatch(r"[A-Za-z0-9+/=]{68}", public[1]):
        raise SystemExit("Expected the existing Ed25519 public key")
    original = KEYS.read_bytes()
    lines = original.decode().splitlines(keepends=True)
    matches = []
    for index, line in enumerate(lines):
        if line.lstrip().startswith("#"):
            continue
        match = re.fullmatch(r'(.*?)\bssh-ed25519\s+' + re.escape(public[1]) + r'(?:[ \t].*)?\s*', line)
        if match:
            matches.append((index, match[1].strip()))
    if len(matches) != 1:
        raise SystemExit("The registered staging key must appear exactly once")
    index, options = matches[0]
    commands = list(re.finditer(r'(?:^|,)command="[^"\\]*"(?=,|$)', options))
    if len(commands) != 1:
        raise SystemExit("Existing forced-key command is missing or ambiguous")
    if re.search(r'(?:^|,)(?:agent-forwarding|port-forwarding|pty|user-rc|X11-forwarding)(?:,|$)', options, re.I):
        raise SystemExit("Existing key explicitly enables a restricted SSH feature")
    command = commands[0]
    separator = "," if command.group()[0] == "," else ""
    options = options[:command.start()] + separator + f'command="{DISPATCH}"' + options[command.end():]
    if not re.search(r'(?:^|,)restrict(?:,|$)', options):
        options = "restrict," + options
    lines[index] = f'{options} ssh-ed25519 {public[1]} cashneuro-preflight\n'
    return original, "".join(lines).encode()


def main():
    if os.geteuid() != 0 or Path(__file__).resolve().parents[2] != ROOT:
        raise SystemExit("Run the installer from the fixed root-owned bundle")
    for path in (ROOT, *ROOT.rglob("*")):
        trusted(path)
    ssh_config = run(["/usr/sbin/sshd", "-T", "-C", "user=codex-staging,host=localhost,addr=100.64.0.1"], capture=True)
    if "forcecommand none" not in ssh_config.splitlines():
        raise SystemExit("An sshd ForceCommand overrides the key command. Stop and review that configuration.")
    key_paths = next((line.split()[1:] for line in ssh_config.splitlines() if line.startswith("authorizedkeysfile ")), [])
    if str(KEYS) not in [path.replace("%u", "codex-staging") for path in key_paths]:
        raise SystemExit("Unexpected AuthorizedKeysFile for codex-staging")
    group = grp.getgrnam("codex-staging")
    if group.gr_gid == 0 or pwd.getpwnam("codex-staging").pw_gid != group.gr_gid or set(group.gr_mem) - {"codex-staging"} or any(
        user.pw_gid == group.gr_gid and user.pw_name != "codex-staging" for user in pwd.getpwall()
    ):
        raise SystemExit("The socket requires a private codex-staging group")
    original, updated = replace_key()
    email = input("Dedicated synthetic staging account email: ").strip()
    if not re.fullmatch(r"[^\s@\x00-\x1f]{1,250}@[^\s@\x00-\x1f]{1,65}", email):
        raise SystemExit("Invalid account email")
    dataset = input("Sealed dataset [standard_ledger]: ").strip() or "standard_ledger"
    if dataset not in ("standard_ledger", "goal_history", "credit_ledger"):
        raise SystemExit("Expected a sealed staging dataset")
    slots = int(input("Required free chat slots [1]: ").strip() or "1")
    if not 1 <= slots <= 100:
        raise SystemExit("Expected 1–100 chat slots")
    password = getpass.getpass("Staging account password (hidden): ")
    if not 1 <= len(password) <= 4096:
        raise SystemExit("Invalid password")
    SETTINGS.parent.mkdir(mode=0o700, exist_ok=True)
    trusted(SETTINGS.parent)
    check_worker_user()
    previous = None
    if SETTINGS.exists() or SETTINGS.is_symlink():
        trusted(SETTINGS)
        previous = SETTINGS.read_bytes()
    atomic(SETTINGS, json.dumps(dict(email=email, password=password, dataSet=dataset, chatSlots=slots)).encode(), 0o600)
    # Check release and account before switching the registered key.
    try:
        run(["/usr/bin/python3", "-I", str(ROOT / "scripts/staging-ssh-preflight.py"), "--serve"], timeout=105)
    except (subprocess.SubprocessError, KeyboardInterrupt):
        if previous is None:
            SETTINGS.unlink()
        else:
            atomic(SETTINGS, previous, 0o600)
        raise
    for name in UNITS:
        unit = ROOT / "scripts/staging-ssh-preflight" / name
        atomic(Path("/etc/systemd/system") / name, unit.read_bytes(), 0o644)
    run(["/usr/bin/systemctl", "daemon-reload"])
    run(["/usr/bin/systemctl", "enable", "--now", UNITS[0]])
    if KEYS.read_bytes() != original:
        raise SystemExit("Authorized keys changed during installation")
    backup = SETTINGS.parent / "authorized_keys.before-preflight"
    if not backup.exists() and not backup.is_symlink():
        with backup.open("xb") as file:
            os.fchmod(file.fileno(), 0o600)
            file.write(original)
    atomic(KEYS, updated, stat.S_IMODE(KEYS.stat().st_mode))
    print("PREFLIGHT_SSH_INSTALLED")


if __name__ == "__main__":
    main()
