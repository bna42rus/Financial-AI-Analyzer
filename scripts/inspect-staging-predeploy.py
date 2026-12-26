"""Inspect staging predeploy and optionally recover proven orphaned restic locks."""
import argparse
from datetime import datetime, timezone
from itertools import islice
import json
import os
from pathlib import Path
import re
import socket
import stat
import subprocess
import sys


STATE = Path('/var/lib/cashneuro-ops')
OPERATOR = Path('/usr/local/bin/cashneuro-ops')
OPERATOR_LIB = Path('/usr/local/lib/cashneuro-ops')
FINANCE_UNIT = 'cashneuro-staging-api@finance.service'
BACKUP_STEPS = {'deletion-journal', 'repository-check', 'backup-dump', 'backup-upload',
                'local-staging-dump-retention', 'backup-complete', 'storage-capacity'}


def private_status(path):
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077 or info.st_nlink != 1 or info.st_size > 8192:
                return {}
            value = json.loads(stream.read(8193))
            return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def safe_code(value):
    return value if isinstance(value, str) and re.fullmatch(r'[A-Z][A-Z0-9_]{1,63}', value) else None


def timestamp(value):
    try:
        dt = datetime.fromisoformat(value)
        return dt.astimezone(timezone.utc).isoformat() if dt.tzinfo else None
    except (TypeError, ValueError, OverflowError):
        return None


def staging_space(path):
    try:
        info = os.statvfs(path)
        return {'freeMiB': info.f_bavail * info.f_frsize // (1024 * 1024), 'freeInodes': info.f_favail}
    except OSError:
        return None


def report():
    incident = private_status(STATE / 'last-failure.json')
    backup = private_status(STATE / 'backup-staging.json')
    operation = incident.get('operation')
    if not isinstance(operation, str) or not re.fullmatch(r'backup:staging:daily|(?:backup|restore-test):(staging|production)|scheduled:(?:production|journal|restore-production|restore-staging|watchdog)', operation):
        operation = None
    try:
        with os.scandir(STATE / 'work' / 'staging') as work:
            work_entries = sum(1 for _ in islice(work, 51))
    except FileNotFoundError:
        work_entries = 0
    except OSError:
        work_entries = None
    api = {'active': None, 'release': None}
    try:
        result = subprocess.run(['/usr/bin/systemctl', 'show', FINANCE_UNIT, '-p', 'ActiveState', '-p', 'WorkingDirectory'],
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5)
        if result.returncode == 0:
            for line in result.stdout[:4096].decode('utf-8', 'replace').splitlines():
                state = re.fullmatch(r'ActiveState=(active|inactive|failed|activating|deactivating|reloading|maintenance)', line)
                release = re.fullmatch(r'WorkingDirectory=/srv/cashneuro/staging/backend-releases/([a-f0-9]{40})/apps/api', line)
                if state:
                    api['active'] = state[1]
                if release:
                    api['release'] = release[1]
    except (OSError, subprocess.TimeoutExpired):
        pass
    return {'paidCalls': 0, 'api': api, 'operatorInstalled': OPERATOR.is_file(),
            'lastFailure': {'operation': operation, 'code': safe_code(incident.get('code')),
                            'atUtc': timestamp(incident.get('at')), 'resolved': incident.get('resolved') is True} if incident else None,
            'lastStagingBackupUtc': timestamp(backup.get('at')) if backup.get('ok') is True else None,
            'storage': {'backupState': staging_space(STATE), 'release': staging_space(Path('/srv/cashneuro/staging')),
                        'tmp': staging_space(Path('/tmp')), 'unfinishedStagingEntries': work_entries}}


def backup_failure(stdout, stderr, exit_code, fallback='OPERATOR_BACKUP_FAILED'):
    info = {'code': fallback, 'exit': exit_code, 'lastStep': None, 'repositoryPurpose': None}
    for line in (stdout or b'')[-65536:].splitlines():
        try:
            event = json.loads(line)
        except (ValueError, UnicodeError):
            continue
        if not isinstance(event, dict):
            continue
        step = event.get('step')
        if isinstance(step, str) and step in BACKUP_STEPS:
            info['lastStep'] = step
            purpose = event.get('purpose')
            info['repositoryPurpose'] = purpose if step == 'repository-check' and purpose in ('database', 'deletion-journal') else None
        if step == 'STOP' and safe_code(event.get('code')):
            info['code'] = event['code']
    if info['code'] == 'OPERATOR_BACKUP_FAILED':
        error = (stderr or b'')[-8192:]
        if b'unrecognized arguments:' in error and b'--deployment-lock-held' in error:
            info['code'] = 'OPERATOR_CLI_ARGUMENT_UNSUPPORTED'
        elif b'ModuleNotFoundError:' in error or b'ImportError:' in error:
            info['code'] = 'OPERATOR_RUNTIME_IMPORT_FAILED'
    return info


def run_backup(executable):
    args = [str(executable), 'backup', 'staging', '--kind', 'predeploy', '--deployment-lock-held']
    try:
        result = subprocess.run(args, capture_output=True, timeout=3600)
    except subprocess.TimeoutExpired as error:
        return backup_failure(error.stdout, error.stderr, None, 'OPERATOR_BACKUP_TIMEOUT')
    except OSError:
        return backup_failure(None, None, None, 'OPERATOR_BACKUP_START_FAILED')
    return backup_failure(result.stdout, result.stderr, result.returncode) if result.returncode else None


class RepositoryGateError(RuntimeError):
    pass


def restic(env, *args):
    try:
        result = subprocess.run(['/usr/bin/restic', '--quiet', '--no-cache', *args], env=env,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=40)
    except subprocess.TimeoutExpired:
        raise RepositoryGateError('RESTIC_TIMEOUT') from None
    except OSError:
        raise RepositoryGateError('RESTIC_START_FAILED') from None
    if result.returncode != 0:
        raise RepositoryGateError(f'RESTIC_EXIT_{result.returncode}')
    if len(result.stdout) > 32768:
        raise RepositoryGateError('RESTIC_RESPONSE_TOO_LARGE')
    return result.stdout


def lock_ids(env):
    ids = restic(env, '--no-lock', 'list', 'locks').decode('ascii', 'replace').split()
    if len(ids) > 16 or len(set(ids)) != len(ids) or any(not re.fullmatch('[a-f0-9]{64}', value) for value in ids):
        raise RepositoryGateError('RESTIC_LOCK_LIST_INVALID')
    return set(ids)


def lock_status(value, host, now):
    if not isinstance(value, dict):
        raise RepositoryGateError('RESTIC_LOCK_METADATA_INVALID')
    pid = value.get('pid')
    at = timestamp(value.get('time'))
    exclusive = value.get('exclusive')
    hostname = value.get('hostname')
    # Restic marshals UID with json:"uid,omitempty". Linux root's UID is 0.
    uid = value.get('uid', 0)
    if not at or type(pid) is not int or not 1 <= pid <= 2**31 - 1 or type(exclusive) is not bool:
        raise RepositoryGateError('RESTIC_LOCK_TIME_PID_OR_MODE_INVALID')
    if not isinstance(hostname, str) or not hostname:
        raise RepositoryGateError('RESTIC_LOCK_HOSTNAME_INVALID')
    if type(uid) is not int or not 0 <= uid < 2**32:
        raise RepositoryGateError('RESTIC_LOCK_UID_INVALID')
    seconds = (now - datetime.fromisoformat(at)).total_seconds()
    if hostname.lower().split('.')[0] != host.lower().split('.')[0]:
        state = 'foreign'
    else:
        try:
            os.kill(pid, 0)
            state = 'running'
        except ProcessLookupError:
            state = ('orphanedLocal' if hostname == host and uid == 0 else 'orphanedLocalOtherIdentity') if seconds >= 60 else 'recentLocal'
        except OSError:
            state = 'unverified'
    return {'state': state, 'exclusive': exclusive, 'ageSeconds': round(seconds)}


def inspect_locks(env):
    host = socket.gethostname()
    now = datetime.now(timezone.utc)
    result = {}
    for lock_id in sorted(lock_ids(env)):
        try:
            value = json.loads(restic(env, '--no-lock', 'cat', 'lock', lock_id))
        except (ValueError, UnicodeError):
            raise RepositoryGateError('RESTIC_LOCK_METADATA_INVALID') from None
        result[lock_id] = lock_status(value, host, now)
    return result


def check_staging_repositories(repositories, repair, expired_shared_journal=False):
    def recoverable(name, lock):
        if expired_shared_journal:
            # Use Restic's normal expiry only for shared locks in the Staging
            # deletion journal. A visible live process still blocks recovery.
            return (name == 'staging-deletion-journal' and not lock['exclusive'] and lock['ageSeconds'] > 1800 and
                    lock['state'] in ('foreign', 'orphanedLocal', 'orphanedLocalOtherIdentity'))
        return lock['state'] == 'orphanedLocal'

    inspected = {}
    for name, env in repositories.items():
        try:
            locks = inspect_locks(env)
        except RepositoryGateError as error:
            print('PREDEPLOY_REPOSITORY ' + json.dumps({'repository': name, 'error': str(error)}), flush=True)
            raise
        inspected[name] = locks
        print('PREDEPLOY_REPOSITORY ' + json.dumps({'repository': name, 'locks': list(locks.values())}), flush=True)
    if not any(inspected.values()):
        return
    if not repair or any(not recoverable(name, lock) for name, locks in inspected.items() for lock in locks.values()):
        raise RepositoryGateError('RESTIC_STAGING_LOCK_REQUIRES_REVIEW')
    for name, locks in inspected.items():
        if not locks:
            continue
        env = repositories[name]
        current = inspect_locks(env)
        if current.keys() != locks.keys() or any(not recoverable(name, lock) for lock in current.values()):
            raise RepositoryGateError('RESTIC_STAGING_LOCKS_CHANGED')
        restic(env, 'unlock')
        if lock_ids(env):
            raise RepositoryGateError('RESTIC_STAGING_LOCK_REMAINS')
        field = 'expiredSharedLocksCleared' if expired_shared_journal else 'localOrphansCleared'
        print('PREDEPLOY_REPOSITORY ' + json.dumps({'repository': name, field: len(locks)}), flush=True)


def verify_staging_repositories(repair, expired_shared_journal=False):
    try:
        lib = OPERATOR_LIB.resolve(strict=True)
        if lib.parent != OPERATOR_LIB.with_name('cashneuro-ops-releases') or not re.fullmatch('[a-f0-9]{40}', lib.name):
            raise RepositoryGateError('OPERATOR_BUNDLE_LAYOUT_INVALID')
        package = lib / 'cashneuro_ops'
        for path in (lib.parent, lib, package, *(package / name for name in ('__init__.py', 'backups.py', 'common.py'))):
            info = path.lstat()
            if (not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)) or
                    info.st_uid != 0 or info.st_mode & 0o022):
                raise RepositoryGateError('OPERATOR_BUNDLE_UNTRUSTED')
        sys.path.insert(0, str(lib))
        from cashneuro_ops import backups, common
    except ImportError:
        raise RepositoryGateError('OPERATOR_RUNTIME_IMPORT_FAILED') from None
    except OSError:
        raise RepositoryGateError('OPERATOR_BUNDLE_UNAVAILABLE') from None
    try:
        with common.locked(wait_seconds=45), common.locked(backups.BACKUP_LOCK, wait_seconds=15):
            config = backups.validate_config(common.settings())
            repositories = {name: backups.restic_env(config, 'staging', journal) for name, journal in
                            (('staging', False), ('staging-deletion-journal', True))}
            check_staging_repositories(repositories, repair, expired_shared_journal)
    except common.OpsError as error:
        raise RepositoryGateError(safe_code(str(error)) or 'OPERATOR_REPOSITORY_GATE_FAILED') from None
    except (OSError, ValueError, TypeError, KeyError):
        raise RepositoryGateError('OPERATOR_REPOSITORY_GATE_FAILED') from None


def main():
    if os.geteuid() != 0:
        raise SystemExit('ROOT_REQUIRED')
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check-repositories', action='store_true')
    mode.add_argument('--repair-staging-locks', action='store_true')
    mode.add_argument('--repair-expired-shared-journal-locks', action='store_true')
    args = parser.parse_args()
    print('PREDEPLOY_DIAGNOSTIC ' + json.dumps(report()), flush=True)
    if args.check_repositories or args.repair_staging_locks or args.repair_expired_shared_journal_locks:
        try:
            verify_staging_repositories(args.repair_staging_locks or args.repair_expired_shared_journal_locks,
                                        args.repair_expired_shared_journal_locks)
        except RepositoryGateError as error:
            print('PREDEPLOY_REPOSITORY_STOP ' + json.dumps({'code': str(error), 'paidCalls': 0}), flush=True)
            return 1
        print('PREDEPLOY_REPOSITORIES_READY', flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
