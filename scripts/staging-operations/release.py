"""Activate immutable, schema-compatible Finance Staging releases.

This trusted controller treats candidate files strictly as data. It never
imports a candidate module, applies candidate SQL, or executes a candidate
installer. The only candidate entrypoint is the sandboxed Finance service.
"""
import contextlib
import base64
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import pwd
import re
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import traceback
import zipfile

RELEASES = Path("/srv/cashneuro/staging/backend-releases")
STATE = Path("/var/lib/cashneuro-staging-promotion")
SEALS = Path("/etc/cashneuro-analyzer-acceptance")
APPROVALS = Path("/etc/cashneuro/staging/approved-releases")
BUNDLE = Path("/usr/local/lib/cashneuro-staging-operations-v1")
PREFLIGHT = Path("/usr/local/lib/cashneuro-ssh-status-v1")
DROPIN = Path("/etc/systemd/system/cashneuro-staging-api@finance.service.d/99-assistant.conf")
CONFIG = Path("/etc/cashneuro/ai/assistant-staging.json")
CADDY = Path("/etc/caddy/Caddyfile")
UNIT = "cashneuro-staging-api@finance.service"
BRANCH = "feature/analyzer-r11-independent-composition-20261205"
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}
SHA = re.compile(r"[a-f0-9]{40}")
JOB = re.compile(r"(deploy|rollback)-([a-f0-9]{40})")
DIGEST = re.compile(r"[a-f0-9]{64}")
SOURCE_ORIGIN = "https://github.com/bna42rus/Financial-AI-Analyzer"
MIGRATIONS = Path("packages/database/migrations")
WORKFLOW_IDS = ("analyzer-r11-offline.yml", "analyzer-r11-full-regression.yml")
CONFIG_FILES = {"api": DROPIN, "assistant": CONFIG, "caddy": CADDY}
SEAL_NAME = re.compile(r"(?:standard-ledger|goal-history|credit-ledger)(?:-[a-f0-9]{64})?\.json")
TOKEN = Path("/etc/cashneuro/staging/release-github-token")
INSTALL_LOCK = Path("/run/lock/cashneuro-assistant-install.lock")
MAX_ARCHIVE = 120_000_000
SOURCE_ROOTS = {".github", "apps", "docs", "packages", "infra", "scripts"}
SOURCE_FILES = {"package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", ".cashneuro-release.json"}
WORKSPACES = (".", "apps/api", "apps/admin", "apps/web", "packages/access",
              "packages/database", "packages/finance-core", "packages/imports")


class Blocked(Exception):
    pass


def fail(code):
    raise Blocked(code)


def run(*args, timeout=30):
    result = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True,
                            env=ENV, cwd="/", timeout=timeout)
    if result.returncode:
        fail("STAGING_PROMOTION_COMMAND_FAILED")
    return result.stdout


def bound_json(data, maximum=65536):
    if len(data) > maximum:
        fail("STAGING_PROMOTION_JSON_TOO_LARGE")
    return json.loads(data)


def trusted(path, private=False):
    mode = path.lstat()
    if mode.st_uid != 0 or mode.st_mode & (0o077 if private else 0o022) or not (
        stat.S_ISDIR(mode.st_mode) or stat.S_ISREG(mode.st_mode) and mode.st_nlink == 1
    ):
        fail("STAGING_PROMOTION_UNTRUSTED_PATH")
    return mode


def directory_chain(path):
    for part in reversed((path, *path.parents)):
        if not stat.S_ISDIR(trusted(part).st_mode):
            fail("STAGING_PROMOTION_UNTRUSTED_PATH")


def private_file(path, maximum, private=True):
    info = trusted(path, private)
    if not stat.S_ISREG(info.st_mode) or info.st_size > maximum or info.st_mode & 0o7000:
        fail("STAGING_PROMOTION_FILE_INVALID")
    return path.read_bytes()


def sync_directory(path):
    fd = os.open(path, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def atomic(path, contents, mode=0o600, gid=0):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        try:
            os.fchown(file.fileno(), 0, gid)
            os.fchmod(file.fileno(), mode)
            file.write(contents)
            file.flush()
            os.fsync(file.fileno())
            os.replace(temporary, path)
            sync_directory(path.parent)
        finally:
            temporary.unlink(missing_ok=True)


def save(path, value):
    atomic(path, (json.dumps(value, sort_keys=True) + "\n").encode())


def hash_file(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def tree_digest(root, owner):
    """Hash the complete file/permission/link inventory with bounded traversal."""
    root = root.absolute()
    value = hashlib.sha256()
    count = size = 0

    def add(parts):
        value.update(json.dumps(parts, ensure_ascii=True, separators=(",", ":")).encode() + b"\n")

    def walk(directory):
        nonlocal count, size
        for path in sorted(directory.iterdir(), key=lambda p: p.name):
            name = path.relative_to(root).as_posix()
            if len(name) > 1024 or len(path.relative_to(root).parts) > 48 or any(ord(char) < 32 or ord(char) == 127 for char in name):
                fail("STAGING_PROMOTION_ARTIFACT_PATH_INVALID")
            info = path.lstat()
            count += 1
            if count > 150000 or info.st_uid != owner or info.st_mode & 0o7000:
                fail("STAGING_PROMOTION_ARTIFACT_LAYOUT_INVALID")
            if stat.S_ISLNK(info.st_mode):
                target = os.readlink(path)
                if Path(target).is_absolute() or not path.resolve(strict=True).is_relative_to(root):
                    fail("STAGING_PROMOTION_ARTIFACT_LINK_DENIED")
                add(["link", name, target])
                continue
            if info.st_mode & 0o022:
                fail("STAGING_PROMOTION_ARTIFACT_WRITABLE")
            if stat.S_ISDIR(info.st_mode):
                add(["dir", name])
                walk(path)
            elif stat.S_ISREG(info.st_mode):
                size += info.st_size
                if size > 1_500_000_000 or (owner == 0 and info.st_nlink != 1):
                    fail("STAGING_PROMOTION_ARTIFACT_LAYOUT_INVALID")
                add(["file", name, bool(info.st_mode & 0o111), hash_file(path)])
            else:
                fail("STAGING_PROMOTION_ARTIFACT_LAYOUT_INVALID")

    if root.is_symlink() or root.stat().st_uid != owner or root.stat().st_mode & 0o022:
        fail("STAGING_PROMOTION_ARTIFACT_LAYOUT_INVALID")
    walk(root)
    if not count:
        fail("STAGING_PROMOTION_ARTIFACT_LAYOUT_INVALID")
    return value.hexdigest()


def load_approval(sha):
    path = APPROVALS / (sha + ".json")
    value = bound_json(private_file(path, 8192))
    if type(value) is not dict or set(value) != {"version", "sha", "branch", "repository", "treeDigest",
                                                "runtimeSha256", "ci"} or (
        value["version"], value["sha"], value["branch"], value["repository"]
    ) != ("cashneuro-staging-release/1", sha, BRANCH, SOURCE_ORIGIN):
        fail("STAGING_PROMOTION_APPROVAL_INVALID")
    if not all(type(value[name]) is str and DIGEST.fullmatch(value[name])
               for name in ("treeDigest", "runtimeSha256")):
        fail("STAGING_PROMOTION_APPROVAL_INVALID")
    if type(value["ci"]) is not dict or set(value["ci"]) != set(WORKFLOW_IDS) or not all(
        type(run_id) is int and run_id > 0 for run_id in value["ci"].values()
    ):
        fail("STAGING_PROMOTION_APPROVAL_INVALID")
    return value


def load_preflight():
    directory_chain(PREFLIGHT / "scripts")
    for filename in ("install-assistant-staging.py", "update-staging-release.py"):
        trusted(PREFLIGHT / "scripts" / filename)
    path = PREFLIGHT / "scripts/update-staging-release.py"
    spec = importlib.util.spec_from_file_location("staging_inspect", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def show_systemd():
    fields = ("WorkingDirectory", "NoNewPrivileges", "DynamicUser", "ProtectSystem",
              "ExecCondition", "ExecStartPre", "ExecStart", "ExecStartPost", "ExecStop", "ExecStopPost",
              "ExecReload", "ExecStartEx", "DropInPaths")
    output = run("/usr/bin/systemctl", "show", "--all", UNIT, *["--property=" + field for field in fields]).decode()
    values = dict(line.split("=", 1) for line in output.splitlines())
    # systemctl 259 omits empty Exec arrays even with --all. Do not infer
    # their absence from omitted text: require a typed, empty D-Bus array.
    optional_hooks = ("ExecCondition", "ExecStartPost", "ExecStop", "ExecStopPost", "ExecReload")
    if not (set(fields) - set(optional_hooks)).issubset(values):
        fail("STAGING_PROMOTION_SERVICE_PROPERTIES_REQUIRED")
    for hook in optional_hooks:
        if hook not in values:
            unit_path = "/org/freedesktop/systemd1/unit/" + re.sub(
                r"[^A-Za-z0-9]", lambda match: "_%02x" % ord(match[0]), UNIT
            )
            reply = run("/usr/bin/busctl", "--system", "--no-pager", "get-property",
                        "org.freedesktop.systemd1", unit_path,
                        "org.freedesktop.systemd1.Service", hook)
            if reply.strip() != b"a(sasbttttuii) 0":
                fail("STAGING_PROMOTION_SERVICE_HOOK_DENIED")
            values[hook] = ""
        elif values[hook]:
            fail("STAGING_PROMOTION_SERVICE_HOOK_DENIED")
    for property_name, expected, code in (
        ("DynamicUser", "yes", "STAGING_PROMOTION_DYNAMIC_USER_REQUIRED"),
        ("NoNewPrivileges", "yes", "STAGING_PROMOTION_NO_NEW_PRIVILEGES_REQUIRED"),
        ("ProtectSystem", "strict", "STAGING_PROMOTION_PROTECT_SYSTEM_REQUIRED"),
    ):
        if values[property_name] != expected:
            fail(code)
    return values


def single_replace(data, pattern, replacement, code):
    result, count = re.subn(pattern, lambda _: replacement, data, flags=re.MULTILINE)
    if count != 1:
        fail(code)
    return result


def normalized_backend(old, previous, target):
    """Pin privileged credential preparation and preserve current admission flags."""
    original = str(previous / "apps/api").encode()
    candidate = str(target / "apps/api").encode()
    code = "STAGING_PROMOTION_DROPIN_UNSUPPORTED"
    changed = single_replace(old, rb"^WorkingDirectory=" + re.escape(original) + rb"$",
                             b"WorkingDirectory=" + candidate, code)
    old_hook = str(previous / "scripts/install-assistant-staging.py").encode()
    fixed_hook = str(PREFLIGHT / "scripts/install-assistant-staging.py").encode()
    changed = single_replace(changed, rb"^ExecStartPre=\+/usr/bin/python3 (?:-I )?(?:" + re.escape(old_hook) + b"|" +
                             re.escape(fixed_hook) + rb") --copy-credentials$",
                             b"ExecStartPre=+/usr/bin/python3 -I " + fixed_hook + b" --copy-credentials", code)
    starts = re.findall(rb"^ExecStart=(.+)$", changed, flags=re.MULTILINE)
    if len(starts) != 1 or not re.fullmatch(
        rb"/usr/bin/env CREDENTIALS_DIRECTORY=/run/cashneuro-assistant-finance "
        rb"(?:ASSISTANT_ENABLED=1 AI_ENABLED=[01]|AI_ENABLED=[01] ASSISTANT_ENABLED=1) "
        rb"/usr/bin/node --import tsx src/main\.ts", starts[0]
    ):
        fail(code)
    return changed


def prove_effective_backend(target):
    values = show_systemd()
    hook = str(PREFLIGHT / "scripts/install-assistant-staging.py")
    if values["WorkingDirectory"] != str(target / "apps/api") or Path(DROPIN) not in map(Path, values["DropInPaths"].split()):
        fail("STAGING_PROMOTION_SERVICE_LAYOUT_CHANGED")
    if any(values[field] for field in ("ExecCondition", "ExecStartPost", "ExecStop", "ExecStopPost", "ExecReload")):
        fail("STAGING_PROMOTION_SERVICE_HOOK_DENIED")
    before = values["ExecStartPre"]
    command = values["ExecStartEx"]
    if before.count("argv[]=") != 1 or f"argv[]=/usr/bin/python3 -I {hook} --copy-credentials ;" not in before:
        fail("STAGING_PROMOTION_SERVICE_HOOK_DENIED")
    if command.count("argv[]=") != 1 or not re.search(r"; flags=(?: ;|\s*\[\] ;)", command) or not re.search(
        r"argv\[\]=/usr/bin/env CREDENTIALS_DIRECTORY=/run/cashneuro-assistant-finance "
        r"(?:ASSISTANT_ENABLED=1 AI_ENABLED=[01]|AI_ENABLED=[01] ASSISTANT_ENABLED=1) "
        r"/usr/bin/node --import tsx src/main\.ts ;", command
    ):
        fail("STAGING_PROMOTION_SERVICE_HOOK_DENIED")


def equivalent_caddy_adaptation(configured, candidate, config_path, draft_path):
    """Compare the complete ordered config, except Caddy's own hidden input filename.

    The caller already normalizes the one expected frontend root change.
    Do not remove hide rules or ignore arbitrary paths, order, or other handlers.
    """
    if type(configured) is not type(candidate):
        return False
    if isinstance(configured, dict):
        if configured.keys() != candidate.keys():
            return False
        for key, value in configured.items():
            other = candidate[key]
            if (key == "hide" and configured.get("handler") == "file_server"
                    and candidate.get("handler") == "file_server"
                    and type(value) is list and type(other) is list):
                if len(value) != len(other) or any(
                    not (type(a) is str and type(b) is str and
                         (a == b or (a == str(config_path) and b == str(draft_path))))
                    for a, b in zip(value, other)
                ):
                    return False
            elif not equivalent_caddy_adaptation(value, other, config_path, draft_path):
                return False
        return True
    if isinstance(configured, list):
        return len(configured) == len(candidate) and all(
            equivalent_caddy_adaptation(a, b, config_path, draft_path)
            for a, b in zip(configured, candidate)
        )
    return configured == candidate


def rewritten_caddy(old, previous, target, helper):
    old_root = str(previous / "apps/web/dist")
    new_root = str(target / "apps/web/dist")
    configured = bound_json(run("/usr/bin/caddy", "adapt", "--config", str(CADDY), "--adapter", "caddyfile"),
                            4_000_000)
    if helper.m.frontend_root(configured) != old_root:
        fail("STAGING_PROMOTION_FRONTEND_CHANGED")
    updated = single_replace(old, rb"(?<=\s)" + re.escape(old_root.encode()) + rb"(?=\s|$)",
                             new_root.encode(), "STAGING_PROMOTION_FRONTEND_CHANGED")
    # Keep Caddy's relative imports rooted beside its existing config.
    with tempfile.NamedTemporaryFile(dir=CADDY.parent, prefix=".cashneuro-candidate-", delete=False) as draft:
        draft.write(updated)
        draft.flush()
        path = Path(draft.name)
    try:
        adapted = bound_json(run("/usr/bin/caddy", "adapt", "--config", str(path), "--adapter", "caddyfile"),
                             4_000_000)
        if helper.m.frontend_root(adapted) != new_root:
            fail("STAGING_PROMOTION_FRONTEND_CHANGED")
        same = json.loads(json.dumps(adapted).replace(json.dumps(new_root), json.dumps(old_root)))
        if not equivalent_caddy_adaptation(configured, same, CADDY, path):
            fail("STAGING_PROMOTION_NON_STAGING_CADDY_CHANGE")
        run("/usr/bin/caddy", "validate", "--config", str(path), "--adapter", "caddyfile")
    finally:
        path.unlink(missing_ok=True)
    return updated


def digest_directory(path):
    return {p.relative_to(path).as_posix(): hash_file(p) for p in path.rglob("*")
            if p.is_file() and not p.is_symlink()}


def compatible(previous, target):
    for rel in (MIGRATIONS, Path("infra")):
        if digest_directory(previous / rel) != digest_directory(target / rel):
            fail("STAGING_PROMOTION_MIGRATION_OR_INFRA_REVIEW_REQUIRED")
    for rel in ("pnpm-lock.yaml", "apps/api/src/import-main.ts", "apps/api/src/control-main.ts",
                "apps/api/src/mail-main.ts"):
        old, new = previous / rel, target / rel
        if old.exists() != new.exists() or old.exists() and hash_file(old) != hash_file(new):
            fail("STAGING_PROMOTION_COUPLED_RUNTIME_REVIEW_REQUIRED")


def extract_source(archive, output):
    seen = set()
    total = 0
    with tarfile.open(fileobj=archive, mode="r|gz") as source:
        for item in source:
            path = PurePosixPath(item.name)
            parts = path.parts
            if (not parts or path.is_absolute() or path.as_posix() != item.name or len(parts) > 24
                    or len(item.name) > 1024 or any(p in ("..", ".git", "node_modules") for p in parts)
                    or any(ord(char) < 32 or ord(char) == 127 for char in item.name)
                    or not (parts[0] in SOURCE_ROOTS or len(parts) == 1 and parts[0] in SOURCE_FILES)
                    or item.name in seen or len(seen) >= 30000 or not (item.isdir() or item.isfile())
                    or item.size > 60_000_000 or item.size < 0):
                fail("STAGING_PROMOTION_ARCHIVE_MEMBER_DENIED")
            seen.add(item.name)
            total += item.size
            if total > 350_000_000:
                fail("STAGING_PROMOTION_ARCHIVE_TOO_LARGE")
            destination = output.joinpath(*parts)
            if item.isdir():
                destination.mkdir(mode=0o755, parents=True, exist_ok=True)
            else:
                destination.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
                with destination.open("xb") as target, source.extractfile(item) as stream:
                    shutil.copyfileobj(stream, target, length=262144)
                    os.fchmod(target.fileno(), 0o555 if item.mode & 0o111 else 0o444)


def copy_dependencies(previous, candidate):
    for workspace in WORKSPACES:
        source = previous / workspace / "node_modules"
        if not source.exists():
            if workspace in (".", "apps/api", "packages/database"):
                fail("STAGING_PROMOTION_INSTALLED_DEPENDENCIES_REQUIRED")
            continue
        if source.is_symlink() or source.resolve() != source:
            fail("STAGING_PROMOTION_DEPENDENCY_LINK_DENIED")
        destination = candidate / workspace / "node_modules"
        destination.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
        shutil.copytree(source, destination, symlinks=True)
        for directory, dirs, files in os.walk(destination, followlinks=False):
            Path(directory).chmod(0o755)
            for name in files:
                path = Path(directory) / name
                if not path.is_symlink() and path.is_file():
                    path.chmod(0o555 if path.stat().st_mode & 0o111 else 0o444)


def fetch_release(sha, previous, target):
    try:
        token = private_file(TOKEN, 1024).decode("ascii").strip()
    except FileNotFoundError:
        fail("STAGING_PROMOTION_GITHUB_TOKEN_REQUIRED")
    if not re.fullmatch(r"[A-Za-z0-9_]{20,250}", token):
        fail("STAGING_PROMOTION_GITHUB_TOKEN_INVALID")
    fetcher = BUNDLE / "scripts/staging-operations/github-release.py"
    worker = pwd.getpwnam("cashneuro-preflight")
    if worker.pw_uid == 0 or worker.pw_gid == 0:
        fail("STAGING_PROMOTION_GITHUB_USER_INVALID")
    proof = {"token": token, "workflows": {
        name: hash_file(BUNDLE / ".github/workflows" / name) for name in WORKFLOW_IDS}}
    proof["workflows"]["pack.py"] = hash_file(BUNDLE / "scripts/staging-operations/pack.py")
    with tempfile.TemporaryFile(dir=STATE) as stream:
        result = subprocess.run(
            ["/usr/bin/python3", "-I", str(fetcher), sha],
            input=json.dumps(proof).encode(), stdout=stream, stderr=subprocess.PIPE, timeout=165,
            cwd="/", env=ENV, user=worker.pw_uid, group=worker.pw_gid, extra_groups=[],
        )
        if result.returncode:
            message = result.stderr.decode("ascii", "replace").strip()
            fail(message if re.fullmatch(r"GITHUB_[A-Z_]{1,60}", message) else "GITHUB_RELEASE_FETCH_FAILED")
        stream.seek(0)
        metadata = bound_json(stream.readline(8192), 8192)
        start = stream.tell()
        if set(metadata) != {"ci", "digest", "size"} or not DIGEST.fullmatch(metadata["digest"]) or (
            os.fstat(stream.fileno()).st_size - start != metadata["size"] or not 1 <= metadata["size"] <= MAX_ARCHIVE
        ):
            fail("STAGING_PROMOTION_ARCHIVE_INVALID")
        if hashlib.file_digest(stream, "sha256").hexdigest() != metadata["digest"]:
            fail("STAGING_PROMOTION_ARCHIVE_DIGEST_MISMATCH")
        stream.seek(start)
        # A ZIP may be read from a file beginning with the bounded provenance line.
        with zipfile.ZipFile(stream) as package, tempfile.TemporaryDirectory(prefix=".candidate-", dir=RELEASES) as tmp:
            entries = package.infolist()
            if len(entries) != 1 or entries[0].filename != "cashneuro-compatible.tar.gz" or (
                not 1 <= entries[0].file_size <= MAX_ARCHIVE
            ):
                fail("STAGING_PROMOTION_ARCHIVE_INVALID")
            candidate = Path(tmp) / sha
            candidate.mkdir(mode=0o755)
            with package.open(entries[0]) as source:
                extract_source(source, candidate)
            identity = bound_json(private_file(candidate / ".cashneuro-release.json", 8192, False))
            if set(identity) != {"sha", "runtimeSha256"} or identity["sha"] != sha or not DIGEST.fullmatch(identity["runtimeSha256"]):
                fail("STAGING_PROMOTION_ARCHIVE_IDENTITY_INVALID")
            compatible(previous, candidate)
            copy_dependencies(previous, candidate)
            digest = tree_digest(candidate, 0)
            if target.exists():
                directory_chain(target)
                if tree_digest(target, 0) != digest:
                    fail("STAGING_PROMOTION_ARTIFACT_DIGEST_MISMATCH")
            else:
                candidate.rename(target)
                sync_directory(RELEASES)
            save(APPROVALS / (sha + ".json"), {
                "version": "cashneuro-staging-release/1", "sha": sha, "branch": BRANCH,
                "repository": SOURCE_ORIGIN, "treeDigest": digest, "runtimeSha256": identity["runtimeSha256"],
                "ci": metadata["ci"],
            })


def wait_release(helper, sha):
    for _ in range(25):
        if helper.inspect_next_release(sha):
            if show_systemd()["WorkingDirectory"] != str(RELEASES / sha / "apps/api"):
                fail("STAGING_PROMOTION_RELEASE_CHANGED")
            return
        time.sleep(2)
    fail("STAGING_PROMOTION_HEALTH_FAILED")


def read_state():
    try:
        return bound_json(private_file(STATE / "current.json", 8192))
    except FileNotFoundError:
        return None


def file_info(path):
    info = trusted(path, path == CONFIG)
    return stat.S_IMODE(info.st_mode), info.st_gid


def apply_config(values):
    for name, file in CONFIG_FILES.items():
        mode, gid = file_info(file)
        atomic(file, values[name], mode, gid)


def current_bytes():
    return {name: private_file(path, 2_000_000, path == CONFIG) for name, path in CONFIG_FILES.items()}


def seal_edits(previous, candidate):
    """Rebind already issued synthetic snapshots, preserving their bytes on rollback."""
    directory_chain(SEALS)
    if previous == candidate:
        return {}
    edits = {}
    for path in SEALS.iterdir():
        if not SEAL_NAME.fullmatch(path.name):
            continue
        original = private_file(path, 16384, False)
        document = bound_json(original, 16384)
        if document.get("sourceSha256") != previous:
            continue
        if not DIGEST.fullmatch(document.get("snapshotSha256", "")):
            fail("STAGING_PROMOTION_SEAL_INVALID")
        # InspectAcceptanceSeal validates revision, fingerprint, dataset and
        # expiry again after activation. This does not renew or create a seal.
        updated = (json.dumps({**document, "sourceSha256": candidate}) + "\n").encode()
        edits[path.name] = [base64.b64encode(original).decode(), base64.b64encode(updated).decode()]
        if len(edits) > 100:
            fail("STAGING_PROMOTION_SEAL_COUNT_EXCEEDED")
    return edits


def apply_seals(edits, restore=False):
    directory_chain(SEALS)
    planned = []
    for name, snapshots in edits.items():
        if not SEAL_NAME.fullmatch(name) or type(snapshots) is not list or len(snapshots) != 2:
            fail("STAGING_PROMOTION_SEAL_INVALID")
        path = SEALS / name
        before, after = [base64.b64decode(value, validate=True) for value in snapshots]
        current = private_file(path, 16384, False)
        if current not in ((before, after) if restore else (before,)):
            fail("STAGING_PROMOTION_EXTERNAL_SEAL_CHANGE")
        mode, gid = file_info(path)
        planned.append((path, before if restore else after, mode, gid))
    for path, data, mode, gid in planned:
        atomic(path, data, mode, gid)


def restart_backend():
    run("/usr/bin/systemctl", "daemon-reload")
    run("/usr/bin/systemctl", "reset-failed", UNIT)
    run("/usr/bin/systemctl", "restart", UNIT, timeout=60)


def verify_no_open_reservations():
    path = PREFLIGHT / "scripts/diagnose-analyzer-account-staging.py"
    trusted(path)
    spec = importlib.util.spec_from_file_location("staging_accounts", path)
    diagnostic = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(diagnostic)
    sql = ("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; "
           "SELECT NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation "
           "WHERE state IN ('reserved','unknown')); ROLLBACK;")
    result = diagnostic.run(["/usr/bin/docker", "exec", "-i", diagnostic.database(), "sh", "-c",
        'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'], sql)
    if result.strip() != "t":
        fail("STAGING_PROMOTION_COST_RECONCILIATION_REQUIRED")


def restore(state, helper):
    directory = STATE / state["id"]
    directory_chain(directory)
    prior = {name: private_file(directory / (name + ".old"), 2_000_000) for name in CONFIG_FILES}
    candidate = {name: private_file(directory / (name + ".new"), 2_000_000) for name in CONFIG_FILES}
    # Stop on external edits instead of overwriting unrelated work.
    original = private_file(directory / "api.original", 2_000_000)
    if any(data not in (prior[name], candidate[name], original if name == "api" else prior[name])
           for name, data in current_bytes().items()):
        fail("STAGING_PROMOTION_EXTERNAL_CHANGE")
    seals = bound_json(private_file(directory / "seals.json", 4_000_000), 4_000_000)
    apply_seals(seals, restore=True)
    apply_config(prior)
    run("/usr/bin/systemctl", "daemon-reload")
    prove_effective_backend(RELEASES / state["previous"])
    restart_backend()
    run("/usr/bin/systemctl", "reload", "caddy")
    wait_release(helper, state["previous"])
    save(STATE / "current.json", {**state, "phase": "restored"})


def metered_settings(config):
    """Owner-approved conversion preserves the exact ledger cutover and credentials."""
    if config.get("realm") != "staging/finance":
        fail("STAGING_PROMOTION_WRONG_REALM")
    cost = config.get("cost", {})
    project = cost.get("projectId", "")
    if not isinstance(project, str) or not project.startswith("staging/") or project.startswith("staging/acceptance/"):
        fail("STAGING_PROMOTION_METERED_POLICY_INVALID")
    monthly = config.get("monthly")
    if type(monthly) is not dict:
        fail("STAGING_PROMOTION_METERED_POLICY_INVALID")
    version = monthly.get("version")
    if version == "cashneuro-staging-monthly/3":
        reference = monthly.get("ledgerReferenceRub")
        fields = {"version", "limitRub", "ledgerReferenceRub", "activatedAt"}
        if reference == "150":
            fields.add("restartedAt")
        if reference not in ("100", "150") or set(monthly) != fields or monthly.get("limitRub") is not None:
            fail("STAGING_PROMOTION_METERED_POLICY_INVALID")
        return config
    limit = monthly.get("limitRub")
    fields = {"version", "limitRub", "activatedAt"}
    if (version, limit) == ("cashneuro-staging-monthly/2", "150"):
        fields.add("restartedAt")
    elif (version, limit) != ("cashneuro-staging-monthly/1", "100"):
        fail("STAGING_PROMOTION_METERED_POLICY_INVALID")
    if set(monthly) != fields or any(not isinstance(monthly[field], str) for field in fields):
        fail("STAGING_PROMOTION_METERED_POLICY_INVALID")
    return {**config, "monthly": {**monthly, "version": "cashneuro-staging-monthly/3",
                                    "limitRub": None, "ledgerReferenceRub": limit}}


def promote(sha, helper, metered=False):
    state = read_state()
    if state and state["phase"] == "switching":
        restore(state, helper)
    working = show_systemd()["WorkingDirectory"]
    match = re.fullmatch(re.escape(str(RELEASES)) + r"/([a-f0-9]{40})/apps/api", working)
    if not match or not helper.inspect_next_release(match[1]):
        fail("STAGING_PROMOTION_BASELINE_UNAVAILABLE")
    base = match[1]
    if base == sha:
        if metered:
            active = bound_json(private_file(CONFIG, 65536))
            if metered_settings(active) != active:
                fail("STAGING_PROMOTION_METERED_REQUIRES_NEW_RELEASE")
        return {"sha": sha, "phase": "already_active", "paidCalls": 0}
    previous, target = RELEASES / base, RELEASES / sha
    directory_chain(previous)
    if not (APPROVALS / (sha + ".json")).exists():
        fetch_release(sha, previous, target)
    directory_chain(target)
    approval = load_approval(sha)
    if tree_digest(target, 0) != approval["treeDigest"]:
        fail("STAGING_PROMOTION_ARTIFACT_DIGEST_MISMATCH")
    compatible(previous, target)
    origin = helper.validate_origin(helper.settings()["API_BASE_URL"])
    helper.validate_manifest(bound_json(private_file(target / "apps/web/dist/release.json", 8192, False)), sha, origin)
    if not (target / "apps/web/dist/index.html").is_file():
        fail("STAGING_PROMOTION_FRONTEND_MISSING")
    old = current_bytes()
    config = bound_json(old["assistant"])
    if config.get("realm") != "staging/finance" or not DIGEST.fullmatch(config.get("sourceSha256", "")):
        fail("STAGING_PROMOTION_WRONG_REALM")
    seals = seal_edits(config["sourceSha256"], approval["runtimeSha256"])
    config["sourceSha256"] = approval["runtimeSha256"]
    if metered:
        # The owner command is not exposed by the SSH dispatcher. Require the
        # exact reviewed runtime policy included in the installed root bundle.
        policy = "apps/api/src/assistant-monthly.ts"
        if hash_file(BUNDLE / policy) != hash_file(target / policy):
            fail("STAGING_PROMOTION_METERED_POLICY_UNVERIFIED")
        config = metered_settings(config)
    original = old["api"]
    new = {"api": normalized_backend(original, previous, target),
           "assistant": (json.dumps(config) + "\n").encode(),
           "caddy": rewritten_caddy(old["caddy"], previous, target, helper)}
    verify_no_open_reservations()
    before = dict(old, api=normalized_backend(original, previous, previous))
    transaction = Path(tempfile.mkdtemp(prefix="release-", dir=STATE))
    atomic(transaction / "api.original", original)
    save(transaction / "seals.json", seals)
    for filename, values in (("old", before), ("new", new)):
        for name, data in values.items():
            atomic(transaction / (name + "." + filename), data)
    state = {"id": transaction.name, "previous": base, "sha": sha, "phase": "switching", "paidCalls": 0}
    save(STATE / "current.json", state)
    try:
        if current_bytes() != old:
            fail("STAGING_PROMOTION_EXTERNAL_CHANGE")
        apply_config(new)
        apply_seals(seals)
        run("/usr/bin/systemctl", "daemon-reload")
        prove_effective_backend(target)
        restart_backend()
        run("/usr/bin/systemctl", "reload", "caddy")
        wait_release(helper, sha)
        state["phase"] = "active"
        save(STATE / "current.json", state)
    except (Exception, KeyboardInterrupt):
        restore(state, helper)
        raise
    return state


@contextlib.contextmanager
def lock():
    STATE.mkdir(mode=0o700, exist_ok=True)
    directory_chain(STATE)
    if trusted(STATE, True).st_mode & 0o077:
        fail("STAGING_PROMOTION_STATE_UNTRUSTED")
    fd = os.open(INSTALL_LOCK, os.O_CREAT | os.O_NOFOLLOW | os.O_RDWR, 0o600)
    with os.fdopen(fd, "rb") as stream:
        try:
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            fail("STAGING_PROMOTION_LOCK_BUSY")
        yield


def execute(command, sha):
    directory_chain(APPROVALS)
    with lock():
        helper = load_preflight()
        if command in ("deploy", "deploy-metered"):
            return promote(sha, helper, metered=True) if command == "deploy-metered" else promote(sha, helper)
        state = read_state()
        if not state or state["sha"] != sha or state["phase"] not in ("switching", "active", "restored"):
            fail("STAGING_PROMOTION_ROLLBACK_MISMATCH")
        if state["phase"] != "restored":
            restore(state, helper)
        return read_state()


def job(instance, recover=False):
    match = JOB.fullmatch(instance)
    if not match:
        fail("STAGING_PROMOTION_COMMAND_INVALID")
    command, sha = match.groups()
    path = STATE / ("job-" + instance + ".json")
    directory_chain(STATE)
    if recover:
        with lock():
            saved = read_state()
            if not saved or saved["sha"] != sha or saved["phase"] != "switching":
                return {"phase": "recovery_not_required", "paidCalls": 0}
            restore(saved, load_preflight())
            output = {"phase": "restored_after_interruption", "sha": sha, "paidCalls": 0}
            save(path, output)
            return output
    details = {"operation": command, "sha": sha, "paidCalls": 0}
    save(path, {**details, "phase": "running"})
    try:
        output = execute(command, sha)
    except Exception as error:
        # Keep exception messages, command arguments, configuration and tokens
        # out of the journal and the SSH protocol. Fixed code plus code locations
        # is sufficient for operator diagnosis.
        if not isinstance(error, Blocked):
            diagnostic = {"type": type(error).__name__,
                          "errno": getattr(error, "errno", None),
                          "frames": [[Path(frame.filename).name, frame.name, frame.lineno]
                                     for frame in traceback.extract_tb(error.__traceback__)[-12:]]}
            print("STAGING_PROMOTION_DIAGNOSTIC " + json.dumps(diagnostic), file=sys.stderr, flush=True)
        save(path, {**details, "phase": "blocked", "code": str(error) if isinstance(error, Blocked)
                   else "STAGING_PROMOTION_FAILED"})
        raise
    save(path, {**details, **output})
    return output


def main():
    allowed = sys.argv[1:]
    if os.geteuid() != 0 or Path(__file__).absolute() != BUNDLE / "scripts/staging-operations/release.py":
        fail("STAGING_PROMOTION_FIXED_BUNDLE_REQUIRED")
    sys.dont_write_bytecode = True
    os.umask(0o022)
    if len(allowed) == 2 and allowed[0] in ("job", "recover"):
        return job(allowed[1], recover=allowed[0] == "recover")
    if len(allowed) != 2 or allowed[0] not in ("deploy", "deploy-metered", "rollback") or not SHA.fullmatch(allowed[1]):
        fail("STAGING_PROMOTION_COMMAND_INVALID")
    return execute(*allowed)


if __name__ == "__main__":
    try:
        print(json.dumps(main()))
    except (Exception, KeyboardInterrupt) as error:
        print(json.dumps({"phase":"blocked", "code":str(error) if isinstance(error, Blocked)
                          else "STAGING_PROMOTION_FAILED", "paidCalls":0}))
        sys.exit(1)
