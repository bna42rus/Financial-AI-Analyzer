"""Owner-only transition from the failed 14 Dec pilot to the reviewed weak-only release.

Uses the ALREADY installed controller to validate both CI runs and the candidate
artifact before importing any new release code as root. No paid job is started.
The old provider receipt is retained. All bundle backups are retained.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import shutil
import signal
import stat
import subprocess
import sys
import tempfile

BASE = "965f4f066bf5a60e0d9e2e89d55f199601fb1cbf"
CANDIDATE = "df9bfaacb829d17255a227b930fbd9bfde6e67a0"
CI = {"analyzer-r11-offline.yml": 49363565772,
      "analyzer-r11-full-regression.yml": 49363565719}
LIB = Path("/usr/local/lib")
RELEASES = Path("/srv/cashneuro/staging/backend-releases")
UNIT = "cashneuro-staging-api@finance.service"
OPERATIONS = LIB / "cashneuro-staging-operations-v1"
BUNDLES = (
    (LIB / "cashneuro-ssh-preflight-v2", ("scripts", "packages")),
    (LIB / "cashneuro-ssh-status-v1", ("scripts", "packages")),
    (OPERATIONS, ("scripts", "packages", "apps/api/src", ".github/workflows")),
)
SOCKETS = ("cashneuro-ssh-preflight.socket", "cashneuro-ssh-status.socket",
           "cashneuro-staging-operations.socket")
SERVICES = ("cashneuro-ssh-preflight@", "cashneuro-ssh-status@",
            "cashneuro-staging-operations@", "cashneuro-staging-promotion@",
            "cashneuro-staging-paid@", "cashneuro-staging-offline@")
SYSTEMD = Path("/etc/systemd/system")
DISPATCH = Path("/usr/local/sbin/cashneuro-codex-preflight")
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}


def require(condition, code):
    if not condition:
        raise RuntimeError(code)


def run(*args, timeout=60, capture=True, check=True):
    return subprocess.run(args, cwd="/", env=ENV, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE if capture else None,
                          stderr=subprocess.PIPE if capture else None,
                          check=check, timeout=timeout, text=True)


def log(phase, **data):
    print(json.dumps({"phase": phase, **data}, ensure_ascii=False), flush=True)


def trust(path, directory=False):
    for parent in path.parents:
        info = parent.lstat()
        require(stat.S_ISDIR(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022,
                "UNTRUSTED_PARENT")
    info = path.lstat()
    require(info.st_uid == 0 and not info.st_mode & 0o7022 and
            (stat.S_ISDIR(info.st_mode) if directory else
             stat.S_ISREG(info.st_mode) and info.st_nlink == 1), "UNTRUSTED_PATH")


def load_controller():
    path = OPERATIONS / "scripts/staging-operations/release.py"
    trust(path)
    spec = importlib.util.spec_from_file_location("reviewed_staging_promotion", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    require(module.RELEASES == RELEASES and module.BUNDLE == OPERATIONS and
            module.UNIT == UNIT, "CONTROLLER_SCOPE_CHANGED")
    return module


def active():
    working = run("/usr/bin/systemctl", "show", UNIT,
                  "--property=WorkingDirectory", "--value").stdout.strip()
    for sha in (BASE, CANDIDATE):
        if working == str(RELEASES / sha / "apps/api"):
            return sha
    raise RuntimeError("UNEXPECTED_ACTIVE_RELEASE")


def verify_candidate(controller):
    target = RELEASES / CANDIDATE
    controller.directory_chain(target)
    approval = controller.load_approval(CANDIDATE)
    require(approval["ci"] == CI, "EXACT_CI_APPROVAL_REQUIRED")
    require(controller.tree_digest(target, 0) == approval["treeDigest"], "CANDIDATE_DIGEST_CHANGED")
    controller.compatible(RELEASES / BASE, target)
    return target


def fetch_candidate(controller):
    target = RELEASES / CANDIDATE
    with controller.lock():
        before = active()
        require(controller.load_preflight().inspect_next_release(before), "BASELINE_UNVERIFIED")
        if not (controller.APPROVALS / (CANDIDATE + ".json")).exists():
            require(before == BASE, "BASELINE_REQUIRED_FOR_FETCH")
            # The trusted controller bounds the installed candidate to 1.5 GB.
            # Leave space for the archive, temporary copy and database logs.
            require(shutil.disk_usage(RELEASES).free >= 2 * 1024**3, "INSUFFICIENT_RELEASE_DISK")
            # Match the trusted controller's own entrypoint umask. The
            # Finance service and offline worker must be able to traverse the
            # immutable candidate; a private parent would make it unusable.
            previous_umask = os.umask(0o022)
            try:
                controller.fetch_release(CANDIDATE, RELEASES / BASE, target)
            finally:
                os.umask(previous_umask)
        verify_candidate(controller)
    log("artifact_verified", sha=CANDIDATE, ci=CI)


def verify_units(target):
    unit_paths = {
        "scripts/staging-ssh-preflight": (*SOCKETS[:2], "cashneuro-ssh-preflight@.service",
                                          "cashneuro-ssh-status@.service"),
        "scripts/staging-operations": (SOCKETS[2], "cashneuro-staging-operations@.service",
                                        "cashneuro-staging-promotion@.service",
                                        "cashneuro-staging-paid@.service",
                                        "cashneuro-staging-offline@.service"),
    }
    for source, units in unit_paths.items():
        for name in units:
            current, expected = SYSTEMD / name, target / source / name
            trust(current)
            trust(expected)
            require(current.read_bytes() == expected.read_bytes(), "SYSTEMD_UNIT_CHANGED")
    trust(DISPATCH)
    expected = ("#!/bin/sh\nexec /usr/bin/python3 -I " +
                str(OPERATIONS / "scripts/staging-operations/ssh.py") + " --dispatch\n").encode()
    require(DISPATCH.read_bytes() == expected, "SSH_DISPATCHER_CHANGED")


def inventory(root):
    """No root bundle may include node dependencies, symlinks or special files."""
    info = root.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o7022,
            "BUNDLE_ROOT_UNTRUSTED")
    for p in root.rglob("*"):
        i = p.lstat()
        require(i.st_uid == 0 and not i.st_mode & 0o7022 and
                (stat.S_ISDIR(i.st_mode) or stat.S_ISREG(i.st_mode) and i.st_nlink == 1),
                "BUNDLE_ENTRY_UNTRUSTED")
        require(p.name not in ("node_modules", ".git"), "BUNDLE_DEPENDENCY_DENIED")


def build_bundle(source, destination, scopes):
    destination.mkdir(mode=0o755)
    for rel in scopes:
        src, dst = source / rel, destination / rel
        trust(src, directory=True)
        dst.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
        shutil.copytree(src, dst, symlinks=True,
                        ignore=shutil.ignore_patterns("node_modules", "__pycache__", ".git"))
    inventory(destination)
    # The backup parent is 0700, but each bundle becomes a live root with
    # nonprivileged SSH and Node subprocesses. Do not inherit operator umask.
    for entry in (destination, *destination.rglob("*")):
        if entry.is_dir():
            entry.chmod(0o755)
        else:
            entry.chmod(0o755 if entry.stat().st_mode & 0o111 else 0o644)
    inventory(destination)


def systemctl(*args, **kwargs):
    return run("/usr/bin/systemctl", *args, **kwargs)


def assert_idle():
    services = systemctl("list-units", "--type=service",
                         "--state=active,activating,deactivating,reloading", "--plain", "--no-legend",
                         *(p + "*.service" for p in SERVICES)).stdout
    jobs = systemctl("list-jobs", "--no-legend").stdout
    require(not any(line.strip() for line in services.splitlines()) and
            not any(prefix in line for prefix in SERVICES for line in jobs.splitlines()),
            "STAGING_OPERATOR_JOB_ACTIVE")


def dispatch(command, allow_blocked=False):
    r = run("/usr/sbin/runuser", "-u", "codex-staging", "--", "/usr/bin/env", "-i",
            "SSH_ORIGINAL_COMMAND=" + command, str(DISPATCH), timeout=125, check=False)
    try:
        data = json.loads(r.stdout)
    except ValueError:
        raise RuntimeError("SSH_STATUS_INVALID") from None
    require(type(data) is dict and data.get("paidCalls") == 0 and
            (r.returncode == 0 or allow_blocked), "SSH_STATUS_INVALID")
    return data


def install_bundles(controller):
    with controller.lock():
        require(active() == BASE, "BASELINE_CHANGED")
        target = verify_candidate(controller)
        controller.verify_no_open_reservations()
        verify_units(target)
        for directory, _ in BUNDLES:
            trust(directory, directory=True)
            inventory(directory)
        for socket in SOCKETS:
            systemctl("is-active", "--quiet", socket)
        assert_idle()
        # Backup and new directories remain under a root-only parent. All
        # directories are on the same filesystem as their live destination.
        backup = Path(tempfile.mkdtemp(prefix=".cashneuro-weak-only-", dir=LIB))
        backup.chmod(0o700)
        swapped = []
        stopped = False
        try:
            for directory, scopes in BUNDLES:
                build_bundle(target, backup / ("new-" + directory.name), scopes)
            stopped = True
            systemctl("stop", *SOCKETS)
            assert_idle()
            for directory, _ in BUNDLES:
                old = backup / ("old-" + directory.name)
                new = backup / ("new-" + directory.name)
                directory.rename(old)
                swapped.append(directory)
                new.rename(directory)
                controller.sync_directory(backup)
                controller.sync_directory(LIB)
            systemctl("start", *SOCKETS)
            stopped = False
            status = dispatch("status")
            require(status.get("activeSha") == BASE and status.get("state") == "ready",
                    "UPDATED_BUNDLE_STATUS_FAILED")
        except BaseException:
            if swapped:
                if not stopped:
                    systemctl("stop", *SOCKETS)
                for directory in reversed(swapped):
                    if directory.exists():
                        directory.rename(backup / ("failed-" + directory.name))
                    (backup / ("old-" + directory.name)).rename(directory)
                controller.sync_directory(backup)
                controller.sync_directory(LIB)
                stopped = True
            if stopped:
                systemctl("start", *SOCKETS)
            raise
        log("operator_bundles_updated", backup=str(backup))


def verify_metered(controller):
    require(active() == CANDIDATE, "CANDIDATE_NOT_ACTIVE")
    cfg = controller.bound_json(controller.private_file(controller.CONFIG, 65536))
    monthly = cfg.get("monthly", {})
    require(cfg.get("realm") == "staging/finance" and
            monthly.get("version") == "cashneuro-staging-monthly/3" and
            "limitRub" in monthly and monthly["limitRub"] is None and
            monthly.get("ledgerReferenceRub") in ("100", "150"),
            "METERED_POLICY_NOT_ACTIVE")
    status = dispatch("status")
    require(status.get("activeSha") == CANDIDATE and status.get("state") == "ready",
            "CANDIDATE_STATUS_FAILED")
    log("metered_active", sha=CANDIDATE, projectLimitRub=None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--operator-confirms-unbilled", action="store_true")
    args = parser.parse_args()
    require(os.geteuid() == 0, "ROOT_OPERATOR_REQUIRED")
    sys.dont_write_bytecode = True
    os.umask(0o077)
    require(args.apply == args.operator_confirms_unbilled, "EXPLICIT_OPERATOR_CONFIRMATION_REQUIRED")
    controller = load_controller()
    if not args.apply:
        log("preview", activeSha=active(), targetSha=CANDIDATE, requiredCI=CI,
            reconciliationRun="dfec3cba-4817-44c0-a90e-5273f01c5648",
            confirmationRequired=True, paidJobStarted=False)
        return
    fetch_candidate(controller)
    if active() == BASE:
        target = RELEASES / CANDIDATE
        reconcile = target / "scripts/reconcile-acceptance-20261214-staging.py"
        trust(reconcile)
        # Exact preview first, then the operator-confirmed release. Never
        # delete an unknown receipt or retry the prior acceptance request.
        run("/usr/bin/python3", "-I", str(reconcile), timeout=60, capture=False)
        run("/usr/bin/python3", "-I", str(reconcile), "--apply",
            "--operator-confirms-unbilled", timeout=60, capture=False)
        install_bundles(controller)
        controller = load_controller()
        previous_umask = os.umask(0o022)
        try:
            result = controller.execute("deploy-metered", CANDIDATE)
        finally:
            os.umask(previous_umask)
        require(result.get("sha") == CANDIDATE and result.get("phase") in ("active", "already_active"),
                "METERED_DEPLOYMENT_FAILED")
    verify_metered(controller)
    # This unit runs isolated PostgreSQL with no network/provider access.
    # Do not stop or retry any paid unit and do not authorize a new batch.
    systemctl("start", "cashneuro-staging-offline@" + CANDIDATE + ".service",
              timeout=1410, capture=False)
    status = dispatch("offline status " + CANDIDATE)
    require(status.get("phase") == "passed" and status.get("sha") == CANDIDATE,
            "STAGING_OFFLINE_NOT_PASSED")
    log("offline_passed", evidence=status, paidJobStarted=False)
    blocked = []
    for dataset in ("standard_ledger", "goal_history", "credit_ledger", "empty_workspace"):
        report = dispatch("readiness " + dataset, allow_blocked=True)
        require(report.get("dataset") == dataset, "STAGING_READINESS_SCOPE_CHANGED")
        log("readiness", dataset=dataset, state=report.get("state"), code=report.get("code"))
        if report.get("state") != "ready" or report.get("activeSha") != CANDIDATE:
            blocked.append(dataset)
    if blocked:
        log("readiness_blocked", datasets=blocked, paidJobStarted=False)
        raise RuntimeError("STAGING_READINESS_BLOCKED")
    log("finished", sha=CANDIDATE, paidJobStarted=False)


def interrupted(_signum, _frame):
    raise KeyboardInterrupt


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGHUP, interrupted)
    try:
        main()
    except (OSError, RuntimeError, subprocess.SubprocessError, KeyError, ValueError, KeyboardInterrupt) as error:
        # Never print the credentials, a raw subprocess command, or server JSON.
        code = str(error) if isinstance(error, RuntimeError) and str(error).isupper() else type(error).__name__
        log("blocked", code=code, paidJobStarted=False)
        sys.exit(1)
