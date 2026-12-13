"""Administrative staging-only provisioning of the three dedicated synthetic accounts."""
import fcntl
import grp
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import pwd
import re
import secrets
import stat
import subprocess
import sys
from urllib.parse import urlsplit

PACKAGE = Path("/usr/local/lib/cashneuro-staging-account-bootstrap-v1")
OPERATIONS = Path("/usr/local/lib/cashneuro-staging-operations-v1")
PREFLIGHT = Path("/usr/local/lib/cashneuro-ssh-status-v1")
BASELINE = "6fd082a62bfa70b32d5bafba9daee322e27fcef4"
API = Path("/srv/cashneuro/staging/backend-releases") / BASELINE / "apps/api"
DATASETS = ("goal_history", "credit_ledger", "empty_workspace")
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}
HEX = r"[a-f0-9]{64}"


def load(name, path):
    for parent in path.parents:
        info = parent.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise RuntimeError("STAGING_BOOTSTRAP_DEPENDENCY_UNTRUSTED")
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o022:
        raise RuntimeError("STAGING_BOOTSTRAP_DEPENDENCY_UNTRUSTED")
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run(args, failure, *, data=None, timeout=30, cwd="/", **options):
    source = {"stdin": subprocess.DEVNULL} if data is None else {"input": data}
    result = subprocess.run(args, text=True, capture_output=True, timeout=timeout, env=ENV,
                            cwd=cwd, **source, **options)
    if result.returncode:
        raise RuntimeError(failure)
    return result.stdout.strip()


def active_database(preflight, release):
    if preflight.active_sha() != BASELINE:
        raise RuntimeError("STAGING_BOOTSTRAP_BASELINE_REQUIRED")
    release.directory_chain(API / "src")
    release.trusted(API / "src/registration.ts")
    release.trusted(API / "src/crypto.ts")
    state = dict(line.split("=", 1) for line in run(
        ["/usr/bin/systemctl", "show", preflight.UNIT, "-p", "ActiveState", "-p", "SubState",
         "-p", "WorkingDirectory", "-p", "MainPID"], "STAGING_BOOTSTRAP_UNIT_UNAVAILABLE").splitlines())
    pid = state.get("MainPID", "")
    if (state.get("ActiveState") != "active" or state.get("SubState") != "running"
            or state.get("WorkingDirectory") != str(API) or not re.fullmatch(r"[1-9][0-9]*", pid)):
        raise RuntimeError("STAGING_BOOTSTRAP_BASELINE_REQUIRED")
    process = Path("/proc") / pid
    if process.stat().st_uid == 0:
        raise RuntimeError("STAGING_BOOTSTRAP_UNIT_ROOT_DENIED")
    env = dict(item.split(b"=", 1) for item in (process / "environ").read_bytes().split(b"\0") if b"=" in item)
    if env.get(b"APP_ENV") != b"staging" or env.get(b"API_PROFILE") != b"finance":
        raise RuntimeError("STAGING_BOOTSTRAP_SCOPE_DENIED")
    database = env.get(b"DATABASE_URL", b"").decode()
    url = urlsplit(database)
    if (url.scheme not in ("postgres", "postgresql") or url.hostname not in ("127.0.0.1", "localhost")
            or url.port != 5411 or url.username != "finance_api" or url.path != "/finance_staging"
            or url.query or url.fragment):
        raise RuntimeError("STAGING_BOOTSTRAP_DATABASE_DENIED")
    return database


def new_journal(dataset):
    return {"email": dataset.replace("_", "-") + "-" + secrets.token_hex(16) + "@cashneuro.invalid",
            "grant": "manual:bootstrap:" + secrets.token_hex(16), "invite": "bootstrap:" + secrets.token_hex(16),
            "password": "Aa1!" + secrets.token_hex(32), "invitationToken": secrets.token_hex(32),
            "proofToken": secrets.token_hex(32)}


def read_journal(release, path, dataset):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    if stat.S_IMODE(info.st_mode) != 0o600:
        raise RuntimeError("STAGING_BOOTSTRAP_JOURNAL_INVALID")
    value = json.loads(release.private_file(path, 4096))
    if isinstance(value, dict) and set(value) == {"registered"} and value["registered"] is True:
        return value
    patterns = {"email": dataset.replace("_", "-") + r"-[a-f0-9]{32}@cashneuro[.]invalid",
                "grant": r"manual:bootstrap:[a-f0-9]{32}", "invite": r"bootstrap:[a-f0-9]{32}",
                "password": r"Aa1!" + HEX, "invitationToken": HEX, "proofToken": HEX}
    if (not isinstance(value, dict) or set(value) != set(patterns)
            or any(not isinstance(value[k], str) or not re.fullmatch(pattern, value[k])
                   for k, pattern in patterns.items())):
        raise RuntimeError("STAGING_BOOTSTRAP_JOURNAL_INVALID")
    return value


def prepare_identity(container, dataset, journal, sql):
    options = {key: journal[key] for key in ("email", "grant", "invite")}
    options["dataset"] = dataset
    for secret in ("invitation", "proof"):
        options[secret + "Digest"] = hashlib.sha256(journal[secret + "Token"].encode()).hexdigest()
    encoded = json.dumps(options).encode().hex()
    transaction = (
        "BEGIN; SET LOCAL statement_timeout='15s'; SET LOCAL lock_timeout='5s';\n"
        "DO $$ BEGIN PERFORM set_config('cashneuro.bootstrap_input',convert_from(decode('"
        + encoded + "','hex'),'UTF8'),true); END $$;\n" + sql + "\nCOMMIT;\n"
    )
    return run(["/usr/bin/docker", "exec", "-i", container, "sh", "-c",
                'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],
               "STAGING_BOOTSTRAP_DATABASE_PREPARATION_FAILED", data=transaction)


def complete_identity(container, database, dataset, journal, sql):
    state = prepare_identity(container, dataset, journal, sql)
    if state == "registered":
        return
    if state != "pending":
        raise RuntimeError("STAGING_BOOTSTRAP_DATABASE_EVIDENCE_INVALID")
    worker = pwd.getpwnam("cashneuro-preflight")
    source_group = grp.getgrnam("cashneuro-staging-code").gr_gid
    if min(worker.pw_uid, worker.pw_gid, source_group) <= 0:
        raise RuntimeError("STAGING_BOOTSTRAP_WORKER_INVALID")
    payload = {key: journal[key] for key in ("email", "password", "invitationToken", "proofToken")}
    evidence = run(["/usr/bin/node", "--import", "tsx", str(PACKAGE / "register.cjs")],
                   "STAGING_BOOTSTRAP_IDENTITY_FAILED", data=json.dumps(dict(payload, dataset=dataset, databaseUrl=database)),
                   cwd=API, user=worker.pw_uid, group=worker.pw_gid, extra_groups=[source_group])
    if (evidence != "STAGING_BOOTSTRAP_IDENTITY_REGISTERED"
            or prepare_identity(container, dataset, journal, sql) != "registered"):
        raise RuntimeError("STAGING_BOOTSTRAP_IDENTITY_EVIDENCE_INVALID")


def publish_dataset(preflight, installer, release, dataset, ensure_identity):
    target = preflight.ACCOUNT.with_name("account-" + dataset + ".json")
    journal_path = target.with_name("bootstrap-" + dataset + ".json")
    journal = read_journal(release, journal_path, dataset)
    try:
        account = preflight.read_account(target)
    except FileNotFoundError:
        account = None
    if account is not None:
        if account["dataSet"] != dataset or (journal and "email" in journal and
                (account["email"], account["password"]) != (journal["email"], journal["password"])):
            raise RuntimeError("STAGING_BOOTSTRAP_CONFIG_CONFLICT")
    else:
        if journal == {"registered": True}:
            raise RuntimeError("STAGING_BOOTSTRAP_CONFIG_MISSING")
        if journal is None:
            journal = new_journal(dataset)
            installer.atomic(journal_path, json.dumps(journal).encode(), 0o600)
        # Compare with existing registrations without opening or rewriting the standard account.
        for other in DATASETS:
            if other == dataset:
                continue
            try:
                existing = preflight.read_account(target.with_name("account-" + other + ".json"))
            except FileNotFoundError:
                continue
            if existing["email"].lower() == journal["email"]:
                raise RuntimeError("STAGING_BOOTSTRAP_CONFIG_CONFLICT")
        ensure_identity(dataset, journal)
        if dataset != "empty_workspace":
            run(["/usr/bin/python3", "-I", str(OPERATIONS / "scripts/provision-analyzer-standard-staging.py"),
                 "--sha", BASELINE, "--account-stdin", "--dataset", dataset,
                 "--prepare", "--confirm-dedicated-empty-account"],
                "STAGING_BOOTSTRAP_SEED_FAILED", data=journal["email"] + "\n", timeout=150)
        account = dict(email=journal["email"], password=journal["password"], dataSet=dataset, chatSlots=1)
        preflight.verify_account(account)
        if preflight.active_sha() != BASELINE:
            raise RuntimeError("STAGING_BOOTSTRAP_BASELINE_CHANGED")
        installer.atomic(target, json.dumps(account).encode(), 0o600)
    result = preflight.status_report("readiness " + dataset)
    if result["state"] != "ready" or result["activeSha"] != BASELINE or result["paidCalls"] != 0:
        print(json.dumps(result), flush=True)
        raise RuntimeError("STAGING_BOOTSTRAP_READINESS_FAILED")
    if journal and "email" in journal:
        installer.atomic(journal_path, b'{"registered":true}', 0o600)
    print(json.dumps(result), flush=True)


def main():
    if os.geteuid() != 0 or sys.argv[1:] or Path(__file__).absolute() != PACKAGE / "bootstrap.py":
        raise RuntimeError("STAGING_BOOTSTRAP_FIXED_ADMIN_COMMAND_REQUIRED")
    sys.dont_write_bytecode = True
    os.umask(0o077)
    release = load("release", OPERATIONS / "scripts/staging-operations/release.py")
    release.directory_chain(PACKAGE)
    installer = load("installer", PREFLIGHT / "scripts/staging-ssh-preflight/install.py")
    preflight = load("preflight", PREFLIGHT / "scripts/staging-ssh-preflight.py")
    diagnostic = load("diagnostic", OPERATIONS / "scripts/diagnose-analyzer-account-staging.py")
    config = preflight.ACCOUNT.parent
    release.directory_chain(config)
    sql = release.private_file(PACKAGE / "prepare.sql", 16384, private=False).decode()
    release.private_file(PACKAGE / "register.cjs", 16384, private=False)
    with release.lock(), os.fdopen(os.open(config / "install.lock",
            os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600), "rb") as lock:
        info = os.fstat(lock.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o077:
            raise RuntimeError("STAGING_BOOTSTRAP_LOCK_INVALID")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        installer.verify_ssh()
        database = active_database(preflight, release)
        container = diagnostic.database()
        for dataset in DATASETS:
            publish_dataset(preflight, installer, release, dataset,
                            lambda profile, journal: complete_identity(container, database, profile, journal, sql))


if __name__ == "__main__":
    try:
        main()
    except (Exception, SystemExit) as error:
        code = str(error)
        print(code if re.fullmatch(r"(?:STAGING_BOOTSTRAP|PREFLIGHT)_[A-Z_]{1,100}", code)
              else "STAGING_BOOTSTRAP_FAILED", file=sys.stderr)
        raise SystemExit(1) from None
