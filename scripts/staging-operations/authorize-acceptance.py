"""Owner-only activation or pause of one bounded, release-bound paid plan."""
import datetime
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile

ROOT = Path("/usr/local/lib/cashneuro-staging-operations-v1")
PREFLIGHT = Path("/usr/local/lib/cashneuro-ssh-status-v1")
DIRECTORY = Path("/etc/cashneuro-analyzer-acceptance")
UUID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
DIGEST = re.compile(r"[a-f0-9]{64}")


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def root_user():
    if os.geteuid() != 0 or Path(__file__).absolute() != ROOT / "scripts/staging-operations/authorize-acceptance.py":
        raise SystemExit("STAGING_ACCEPTANCE_ROOT_BUNDLE_REQUIRED")
    sys.dont_write_bytecode = True


def draft(path):
    if not path.is_absolute():
        raise SystemExit("STAGING_ACCEPTANCE_PRIVATE_DRAFT_REQUIRED")
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_mode & 0o077 or info.st_size > 16384:
            raise SystemExit("STAGING_ACCEPTANCE_PRIVATE_DRAFT_REQUIRED")
        value = json.loads(stream.read(16385))
    if type(value) is not dict or set(value) != {"version", "runId", "userId", "sourceSha256", "dataset",
                                                  "startsAt", "expiresAt", "quoteAtoms", "requests"} or (
        value["version"] != "cashneuro-staging-acceptance-authorization/1"
        or not UUID.fullmatch(value["runId"]) or not DIGEST.fullmatch(value["sourceSha256"])
        or value["dataset"] not in ("standard_ledger", "goal_history", "credit_ledger")
        or not re.fullmatch(r"[A-Za-z0-9_-]{1,256}", value["userId"])
        or not re.fullmatch(r"[1-9]\d{0,11}", value["quoteAtoms"])
    ):
        raise SystemExit("STAGING_ACCEPTANCE_DRAFT_INVALID")
    requests = value["requests"]
    if (type(requests) is not list or not 1 <= len(requests) <= 25
            or any(set(row) != {"id", "questionSha256"} or not UUID.fullmatch(row["id"])
                   or not DIGEST.fullmatch(row["questionSha256"]) for row in requests)
            or len({row["id"] for row in requests}) != len(requests)):
        raise SystemExit("STAGING_ACCEPTANCE_DRAFT_INVALID")
    start, end = [datetime.datetime.fromisoformat(value[k]) for k in ("startsAt", "expiresAt")]
    now = datetime.datetime.now(datetime.timezone.utc)
    if not start <= now < end or not datetime.timedelta(0) < end-start <= datetime.timedelta(hours=24):
        raise SystemExit("STAGING_ACCEPTANCE_WINDOW_INVALID")
    return value


def main():
    root_user()
    if len(sys.argv) != 3 or sys.argv[1] not in ("approve", "pause"):
        raise SystemExit("Expected approve PRIVATE_DRAFT or pause RUN_ID")
    controller = load("promotion", ROOT / "scripts/staging-operations/release.py")
    controller.directory_chain(DIRECTORY)
    action, parameter = sys.argv[1:]
    if action == "pause":
        if not UUID.fullmatch(parameter):
            raise SystemExit("STAGING_ACCEPTANCE_RUN_ID_INVALID")
        controller.private_file(DIRECTORY / ("authorization-" + parameter + ".json"), 16384, False)
        controller.atomic(DIRECTORY / ("paused-" + parameter), b"1\n", 0o644)
        print("STAGING_ACCEPTANCE_PAUSED")
        return
    permit = draft(Path(parameter))
    settings = controller.bound_json(controller.private_file(controller.CONFIG, 65536))
    if settings.get("realm") != "staging/finance" or settings.get("sourceSha256") != permit["sourceSha256"]:
        raise SystemExit("STAGING_ACCEPTANCE_RUNTIME_CHANGED")
    preflight = load("preflight", PREFLIGHT / "scripts/staging-ssh-preflight.py")
    staging = preflight.active_sha()
    private_account = preflight.dataset_account(permit["dataset"])
    # The same fixed read-only lookup used in the existing staging tools.
    diagnostic = load("diagnostic", ROOT / "scripts/diagnose-analyzer-account-staging.py")
    email_hex = private_account["email"].lower().encode().hex()
    sql = ("BEGIN READ ONLY; SELECT user_id FROM commerce.account_directory WHERE status='active' "
           "AND lower(email)=convert_from(decode('" + email_hex + "','hex'),'UTF8'); ROLLBACK;")
    owners = diagnostic.run(["/usr/bin/docker", "exec", "-i", diagnostic.database(), "sh", "-c",
        'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'], sql).splitlines()
    if owners != [permit["userId"]]:
        raise SystemExit("STAGING_ACCEPTANCE_ACCOUNT_CHANGED")
    preflight.verify_account(private_account)
    run = permit["runId"]
    print(json.dumps({"runId":run, "sha":staging, "dataset":permit["dataset"],
                      "requestCount":len(permit["requests"]), "maximumQuotedAtoms":permit["quoteAtoms"],
                      "paidCalls":0}))
    if not sys.stdin.isatty() or input("Type APPROVE PAID BATCH to authorize this specific plan: ") != "APPROVE PAID BATCH":
        raise SystemExit("STAGING_ACCEPTANCE_OWNER_CONFIRMATION_REQUIRED")
    if preflight.active_sha() != staging:
        raise SystemExit("STAGING_ACCEPTANCE_RUNTIME_CHANGED")
    path = DIRECTORY / ("authorization-" + run + ".json")
    # Exclusive publication cannot reactivate a previously approved ID.
    with tempfile.NamedTemporaryFile(dir=DIRECTORY) as stream:
        os.fchmod(stream.fileno(), 0o644)
        stream.write((json.dumps(permit, sort_keys=True) + "\n").encode())
        stream.flush()
        os.fsync(stream.fileno())
        os.link(stream.name, path, follow_symlinks=False)
    controller.sync_directory(DIRECTORY)
    print("STAGING_ACCEPTANCE_BATCH_APPROVED")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("STAGING_ACCEPTANCE_OWNER_OPERATION_FAILED") from None
