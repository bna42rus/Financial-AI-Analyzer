"""Run the registered public HTTP suite in a disposable, isolated PostgreSQL."""
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
from zoneinfo import ZoneInfo

ROOT = Path("/srv/cashneuro/staging/backend-releases")
PG = Path("/usr/lib/postgresql/18/bin")
NODE = ("/usr/bin/node", "--experimental-transform-types")
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}
SHA = re.compile(r"[a-f0-9]{40}")
LEGACY_SELECTOR_SHA = "6fd082a62bfa70b32d5bafba9daee322e27fcef4"
# This retained release validates the same registrations but predates --batches.
LEGACY_SELECTOR = r"""
import {readFile} from 'node:fs/promises';
import {loadPublicAcceptanceFixtures} from './scripts/analyzer-v2-coverage.mjs';
import {publicAcceptanceHttpTests} from './scripts/analyzer-offline-test-selection.mjs';
const source = await readFile('apps/api/test/analyzer-next-http.test.ts', 'utf8');
const registrations = publicAcceptanceHttpTests(await loadPublicAcceptanceFixtures(), source);
const patterns = [];
for (let offset = 0; offset < registrations.length; offset += 10) {
    const names = registrations.slice(offset, offset + 10)
        .map(row => row.name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'));
    patterns.push('^(?:' + names.join('|') + ')$');
}
console.log(JSON.stringify(patterns));
"""
UNKNOWN = {"phase": "blocked", "code": "STAGING_OFFLINE_FAILED"}


def atomic(path, value):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        try:
            stream.write((json.dumps(value) + "\n").encode())
            stream.flush()
            os.fsync(stream.fileno())
            os.replace(stream.name, path)
        finally:
            Path(stream.name).unlink(missing_ok=True)
    fd = os.open(path.parent, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def run(args, cwd, timeout, *, output=subprocess.PIPE, env=ENV, stderr=subprocess.STDOUT):
    return subprocess.run(args, timeout=timeout, check=True, stdout=output, stderr=stderr,
                          stdin=subprocess.DEVNULL, env=env, cwd=cwd).stdout


def run_json(args, cwd, timeout, destination, diagnostic):
    # Machine-readable stdout must never include Node warnings or stderr.
    # Retain separate local diagnostics; SSH exposes only fixed error codes.
    with destination.open("wb") as output, diagnostic.open("wb") as errors:
        run(args, cwd, timeout, output=output, stderr=errors)
    return json.loads(destination.read_bytes())


def run_tests(source, state, report_progress):
    if not (PG / "initdb").is_file() or not (source / "apps/api/node_modules/tsx").exists():
        return {"phase": "blocked", "code": "STAGING_OFFLINE_DEPENDENCIES_REQUIRED"}
    command = [*NODE, "scripts/analyzer-offline-test-selection.mjs", "--batches"]
    if source.name == LEGACY_SELECTOR_SHA:
        command = [*NODE, "--input-type=module", "--eval", LEGACY_SELECTOR]
    selector_failed = {"phase": "blocked", "code": "STAGING_OFFLINE_SELECTOR_FAILED"}
    try:
        selection = run_json(command, source, 30, state / "selector.stdout.json", state / "selector.stderr.log")
    except (OSError, ValueError, subprocess.SubprocessError):
        return selector_failed
    if not isinstance(selection, list) or not 1 <= len(selection) <= 30 or not all(
        type(pattern) is str and 1 <= len(pattern) <= 8000 for pattern in selection
    ):
        return selector_failed

    def calendar():
        return datetime.datetime.now(ZoneInfo("Europe/Moscow")).date().isoformat()

    day = calendar()
    plan = hashlib.sha256(json.dumps([source.name, day, selection]).encode()).hexdigest()
    checkpoint = state / plan
    checkpoint.mkdir(mode=0o700, exist_ok=True)
    tasks = [(pattern, checkpoint / (str(index) + ".log")) for index, pattern in enumerate(selection, 1)]
    pending = [(pattern, log) for pattern, log in tasks if not log.is_file()]

    def update():
        report_progress(len(tasks) - sum(not log.is_file() for _, log in tasks), len(tasks))

    update()
    if pending:
        try:
            run_pending(source, state, pending, update)
        except (OSError, ValueError, subprocess.SubprocessError):
            return {"phase": "blocked", "code": "STAGING_OFFLINE_BATCH_FAILED"}
    if calendar() != day:
        return {"phase": "blocked", "code": "STAGING_OFFLINE_CALENDAR_CHANGED"}
    progress = checkpoint / "http.log"
    with progress.open("wb") as stream:
        for _, log in tasks:
            with log.open("rb") as batch:
                shutil.copyfileobj(batch, stream)
            stream.write(b"\n")
    evidence = progress.with_suffix(".evidence.json")
    evidence_failed = {"phase": "blocked", "code": "STAGING_OFFLINE_EVIDENCE_FAILED"}
    try:
        report = run_json([*NODE, "scripts/analyzer-offline-evidence.mjs", str(progress), source.name],
                          source, 60, evidence, evidence.with_suffix(".stderr.log"))
    except (OSError, ValueError, subprocess.SubprocessError):
        return evidence_failed
    if type(report) is not dict or type(report.get("counts")) is not dict:
        return evidence_failed
    count = report["counts"].get("PASS")
    if ((report.get("status"), report.get("commit")) != ("PASS", source.name)
            or type(report.get("paidCalls")) is not int or report["paidCalls"] != 0
            or type(count) is not int or count <= 0
            or type(report.get("planned")) is not int or count != report["planned"]):
        return evidence_failed
    return {"phase": "passed", "checks": count, "completedBatches": len(tasks), "batches": len(tasks)}


def run_pending(source, state, pending, update):
    # Runtime roles are cluster-wide; each Node test process needs a fresh
    # disposable cluster even if the previous batch exited successfully.
    for selection, completed in pending:
        run_batch(source, state, selection, completed)
        update()


def run_batch(source, state, selection, completed):
    with tempfile.TemporaryDirectory(dir=state, prefix="pg-") as directory, (state / "db.log").open("w") as log:
        pg = Path(directory)
        password = secrets.token_hex(24)
        secret = pg / "password"
        secret.write_text(password + "\n")
        data = str(pg / "data")
        run([str(PG / "initdb"), "-D", data, "-U", "postgres", "--no-locale", "--encoding=UTF8",
             "--auth-local=trust", "--auth-host=scram-sha-256", "--pwfile=" + str(secret)], source, 60, output=log)
        secret.unlink()
        with socket.socket() as reserve:
            reserve.bind(("127.0.0.1", 0))
            port = reserve.getsockname()[1]
        run([str(PG / "pg_ctl"), "-D", data, "-l", str(pg / "postgres.log"), "-o",
             f"-h 127.0.0.1 -p {port} -k {pg}", "-w", "start"], source, 60, output=log)
        try:
            env = dict(ENV, SECURITY_TEST_DATABASE_URL=f"postgresql://postgres:{password}@127.0.0.1:{port}/postgres")
            partial = completed.with_suffix(".partial")
            with partial.open("w") as batch:
                run(["/usr/bin/node", "--import", "tsx", "--test", "--test-concurrency=1",
                     "--test-name-pattern=" + selection, "test/analyzer-next-http.test.ts"],
                    source / "apps/api", 480, output=batch, env=env)
                batch.flush()
                os.fsync(batch.fileno())
        finally:
            run([str(PG / "pg_ctl"), "-D", data, "-m", "fast", "-w", "stop"], source, 30, output=log)
        # A checkpoint is published only after both tests and cluster shutdown.
        partial.replace(completed)
        fd = os.open(completed.parent, os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


def main():
    if os.geteuid() == 0 or len(sys.argv) != 2 or not SHA.fullmatch(sys.argv[1]):
        raise SystemExit(1)
    sha = sys.argv[1]
    source = ROOT / sha
    for part in (source, *source.parents):
        mode = part.lstat()
        if mode.st_uid != 0 or mode.st_mode & 0o022 or not stat.S_ISDIR(mode.st_mode):
            raise SystemExit(1)
    state = Path("/var/lib/cashneuro-staging-tests-" + sha)
    path = state / "status.json"
    with (state / "lock").open("wb") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if path.exists() and json.loads(path.read_bytes()).get("phase") == "passed":
            return 0
        base = {"sha": sha, "paidCalls": 0}
        atomic(path, {**base, "phase": "running"})
        try:
            output = run_tests(source, state, lambda completed, total:
                               atomic(path, {**base, "phase": "running", "completedBatches": completed, "batches": total}))
        except (OSError, ValueError, subprocess.SubprocessError):
            output = UNKNOWN
        atomic(path, {**base, **output})
    return 0 if output["phase"] == "passed" else 1


if __name__ == "__main__":
    os.umask(0o077)
    sys.exit(main())
