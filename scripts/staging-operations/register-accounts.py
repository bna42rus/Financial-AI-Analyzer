"""One-time owner registration of already invited dedicated test identities."""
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

ROOT = Path("/usr/local/lib/cashneuro-staging-operations-v1")
PREFLIGHT = Path("/usr/local/lib/cashneuro-ssh-status-v1")
BASELINE = "6fd082a62bfa70b32d5bafba9daee322e27fcef4"
DATASETS = ("goal_history", "credit_ledger", "empty_workspace")
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def register(selected):
    installer = load("installer", PREFLIGHT / "scripts/staging-ssh-preflight/install.py")
    preflight = load("preflight", PREFLIGHT / "scripts/staging-ssh-preflight.py")
    if preflight.active_sha() != BASELINE:
        raise SystemExit("ACCOUNT_BOOTSTRAP_REQUIRES_TRUSTED_BASELINE")
    # Use the known, earlier installed application release for seeding.
    # This bootstrap is never dispatched via SSH or run against a new candidate.
    for dataset in selected:
        target = preflight.ACCOUNT.with_name("account-" + dataset + ".json")
        if target.exists():
            preflight.verify_account(preflight.dataset_account(dataset))
            print("STAGING_DATASET_ACCOUNT_ALREADY_CONFIGURED", dataset)
            continue
        print("Dataset", dataset, flush=True)
        if input("Type DEDICATED after creating a staging Test invitation and verifying email: ") != "DEDICATED":
            raise SystemExit("DEDICATED_ACCOUNT_CONFIRMATION_REQUIRED")
        account = installer.account_configuration(dataset)
        address = json.loads(account)["email"].lower()
        for other in preflight.DATASETS:
            if other == dataset:
                continue
            try:
                existing = preflight.dataset_account(other)
            except ValueError as error:
                if str(error) != "PREFLIGHT_ACCOUNT_NOT_CONFIGURED":
                    raise
                continue
            if existing["email"].lower() == address:
                raise SystemExit("STAGING_DATASET_ACCOUNT_ALREADY_USED")
        if dataset != "empty_workspace":
            args = ["/usr/bin/python3", "-I", str(ROOT / "scripts/provision-analyzer-standard-staging.py"),
                    "--sha", BASELINE, "--account-stdin", "--dataset", dataset,
                    "--prepare", "--confirm-dedicated-empty-account"]
            result = subprocess.run(args, input=(address + "\n").encode(), capture_output=True,
                                    timeout=150, env=ENV, cwd="/")
            if result.returncode:
                error = result.stdout.decode("ascii", "replace").strip()
                raise SystemExit(error if re.fullmatch(r"ACCEPTANCE_[A-Z0-9_]{1,100}", error)
                                 else "STAGING_DATASET_SEED_FAILED")
        with tempfile.NamedTemporaryFile(dir=installer.DIRECTORY) as candidate:
            candidate.write(account)
            candidate.flush()
            installer.verify_result(["/usr/bin/python3", "-I", str(PREFLIGHT / "scripts/staging-ssh-preflight.py"),
                                     "--check-account", candidate.name])
        if preflight.active_sha() != BASELINE:
            raise SystemExit("STAGING_DATASET_RELEASE_CHANGED")
        installer.atomic(target, account, 0o600)
        print("STAGING_DATASET_ACCOUNT_CONFIGURED", dataset)


def main():
    if os.geteuid() != 0 or Path(__file__).absolute() != ROOT / "scripts/staging-operations/register-accounts.py":
        raise SystemExit("Run the fixed administrative account bootstrap")
    if not sys.stdin.isatty() or any(value not in DATASETS for value in sys.argv[1:]):
        raise SystemExit("Interactive staging dataset names required")
    sys.dont_write_bytecode = True
    installer = load("installer", PREFLIGHT / "scripts/staging-ssh-preflight/install.py")
    installer.trusted(installer.DIRECTORY, stat.S_ISDIR)
    with os.fdopen(os.open(installer.DIRECTORY / "install.lock", os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600), "rb") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        register(sys.argv[1:] or DATASETS)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("STAGING_DATASET_REGISTRATION_FAILED") from None
