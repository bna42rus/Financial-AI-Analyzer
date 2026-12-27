"""Owner-only activation or pause of one bounded, release-bound paid plan."""
import datetime
import hashlib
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


def private_draft(path, limit):
    if not path.is_absolute():
        raise SystemExit("STAGING_ACCEPTANCE_PRIVATE_DRAFT_REQUIRED")
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_mode & 0o077 or not 1 <= info.st_size <= limit:
            raise SystemExit("STAGING_ACCEPTANCE_PRIVATE_DRAFT_REQUIRED")
        value = stream.read(limit+1)
        if len(value) != info.st_size:
            raise SystemExit("STAGING_ACCEPTANCE_PRIVATE_DRAFT_REQUIRED")
    return value


def draft(path):
    value = json.loads(private_draft(path, 16384))
    if type(value) is not dict or set(value) != {"version", "runId", "userId", "sourceSha256", "dataset",
                                                  "startsAt", "expiresAt", "quoteAtoms", "requests"} or (
        value["version"] != "cashneuro-staging-acceptance-authorization/1"
        or not UUID.fullmatch(value["runId"]) or not DIGEST.fullmatch(value["sourceSha256"])
        or value["dataset"] not in ("standard_ledger", "goal_history", "credit_ledger", "empty_workspace")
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
    child = len(sys.argv) == 5 and sys.argv[1] == "approve-campaign-child"
    if not (child or len(sys.argv) in (3, 4) and sys.argv[1] == "approve" or len(sys.argv) == 3 and sys.argv[1] == "pause"):
        raise SystemExit("Expected approve PRIVATE_DRAFT [OFFLINE_EVIDENCE] or pause RUN_ID")
    controller = load("promotion", ROOT / "scripts/staging-operations/release.py")
    controller.directory_chain(DIRECTORY)
    action, parameter, *extra = sys.argv[1:]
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
    preflight = load("preflight", ROOT / "scripts/staging-ssh-preflight.py")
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
    shared=False
    if child and os.path.lexists(Path('/var/lib/cashneuro-native-model-dialogues')/staging/permit['runId']/'session-mode.json'):
        scoped=load('campaign_session',ROOT/'scripts/staging-operations/campaign_session.py')
        shared=scoped.marker(staging,permit['runId'])
    preflight.verify_account(private_account, isolated_quote=permit["quoteAtoms"], request_count=len(permit["requests"]),
      **({'campaign_session':(staging,permit['runId'],'before_grant')} if shared else {}))
    run = permit["runId"]
    print(json.dumps({"runId":run, "sha":staging, "dataset":permit["dataset"],
                      "requestCount":len(permit["requests"]), "maximumQuotedAtoms":permit["quoteAtoms"],
                      "paidCalls":0}))
    if child:
        # Distinct bounded owner-authority protocol. No synthesized terminal input.
        candidate=Path(extra.pop())
        if not re.fullmatch(r"/run/cashneuro-dialogue\.[A-Za-z0-9]{8}/operator\.py",str(candidate)):
            raise SystemExit("STAGING_CAMPAIGN_OPERATOR_INVALID")
        controller.directory_chain(candidate.parent)
        raw=controller.private_file(candidate,120000)
        if hashlib.sha256(raw).hexdigest() != "adad2c96f3b25ce1218c45451b5830fb4337279ffbf801eaf4988d4c6b15f6de":
            raise SystemExit("STAGING_CAMPAIGN_OPERATOR_CHANGED")
        operator=load("bounded_campaign",candidate)
        operator.validate_native_child(Path(parameter),Path(extra[0]),permit,settings["sourceSha256"],staging)
    elif not sys.stdin.isatty() or input("Type APPROVE PAID BATCH to authorize this specific plan: ") != "APPROVE PAID BATCH":
        raise SystemExit("STAGING_ACCEPTANCE_OWNER_CONFIRMATION_REQUIRED")
    with controller.lock():
        if draft(Path(parameter)) != permit or os.path.lexists(DIRECTORY / ("paused-" + run)):
            raise SystemExit("STAGING_ACCEPTANCE_WINDOW_OR_PAUSE_CHANGED")
        if preflight.active_sha() != staging:
            raise SystemExit("STAGING_ACCEPTANCE_RUNTIME_CHANGED")
        if extra:
            prepare_job(controller, Path(parameter), Path(extra[0]), run, staging)
            if shared:
                controller.atomic(controller.STATE/'paid'/run/'session-mode.json',json.dumps({'version':scoped.VERSION,'run':run,'sha':staging}).encode())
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


def prepare_job(controller, draft_path, evidence_path, run, staging):
    import hashlib
    descriptor = json.loads(private_draft(draft_path.with_name("job-" + run + ".json"), 16384))
    evidence = private_draft(evidence_path, 16_000_000)
    if (descriptor.get("sha"), descriptor.get("runId"), descriptor.get("evidenceSha256")) != (
        staging, run, hashlib.sha256(evidence).hexdigest(),
    ):
        raise SystemExit("STAGING_ACCEPTANCE_JOB_EVIDENCE_MISMATCH")
    state = controller.STATE / "paid"
    controller.directory_chain(state)
    controller.trusted(state, True)
    directory = state / run
    directory.mkdir(mode=0o700, exist_ok=True)
    controller.trusted(directory, True)
    files = {"job.json": (json.dumps(descriptor) + "\n").encode(), "evidence.json": evidence}
    if descriptor.get("corpus") == "independent_holdout":
        fixture = private_draft(draft_path.with_name("fixture-" + run + ".json"), 2_000_000)
        if hashlib.sha256(fixture).hexdigest() != descriptor.get("fixtureSha256"):
            raise SystemExit("STAGING_ACCEPTANCE_JOB_FIXTURE_CHANGED")
        files["fixture.json"] = fixture
    elif descriptor.get("corpus") != "public_dev":
        raise SystemExit("STAGING_ACCEPTANCE_JOB_CORPUS_INVALID")
    for name, data in files.items():
        path = directory / name
        if path.exists():
            if controller.private_file(path, 16_000_000) != data:
                raise SystemExit("STAGING_ACCEPTANCE_JOB_CHANGED")
        else:
            controller.atomic(path, data)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        code=str(error)
        raise SystemExit(code if re.fullmatch(r"(?:PREFLIGHT|ROUTING|STAGING|AI_COST)_[A-Z_0-9]{2,90}",code) else "STAGING_ACCEPTANCE_OWNER_OPERATION_FAILED") from None
