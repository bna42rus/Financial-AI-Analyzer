"""Print bounded deployment diagnostics without reading credentials or running a backup."""
from datetime import datetime, timezone
from itertools import islice
import json
import os
from pathlib import Path
import re
import stat
import subprocess


STATE = Path('/var/lib/cashneuro-ops')
OPERATOR = Path('/usr/local/bin/cashneuro-ops')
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
    if not isinstance(operation, str) or not re.fullmatch(r'(?:backup|restore-test):(staging|production)|scheduled:(?:production|journal|restore-production|restore-staging|watchdog)', operation):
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


if __name__ == '__main__':
    if os.geteuid() != 0:
        raise SystemExit('ROOT_REQUIRED')
    print('PREDEPLOY_DIAGNOSTIC ' + json.dumps(report()))
