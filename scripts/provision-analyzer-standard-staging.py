"""Provision the exact standard synthetic ledger on an explicitly dedicated account.
No AI calls, deployment, resets, account creation, credential output or quota changes.
Run from the root-owned active Staging release, not an arbitrary checkout.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
from urllib.parse import urlsplit

UNIT = 'cashneuro-staging-api@finance.service'


def run(args, data=None):
    reply = subprocess.run(args, input=data, text=True, capture_output=True, timeout=60, check=False)
    if reply.returncode:
        raise RuntimeError('ACCEPTANCE_PREPARATION_COMMAND_FAILED')
    return reply.stdout


def private(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o077:
        raise RuntimeError('ACCEPTANCE_PRIVATE_CONFIG_REQUIRED')
    return path.read_text()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sha', required=True)
    identity = parser.add_mutually_exclusive_group(required=True)
    identity.add_argument('--account')
    identity.add_argument('--account-stdin', action='store_true')
    parser.add_argument('--dataset', choices=('standard_ledger','goal_history','credit_ledger'), default='standard_ledger')
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--prepare', action='store_true')
    mode.add_argument('--renew-existing', action='store_true')
    mode.add_argument('--verify', action='store_true')
    parser.add_argument('--confirm-dedicated-empty-account', action='store_true')
    args = parser.parse_args()
    if os.geteuid() != 0 or not re.fullmatch('[a-f0-9]{40}', args.sha):
        raise RuntimeError('ACCEPTANCE_LOCAL_ROOT_SHA_REQUIRED')
    if args.prepare and not args.confirm_dedicated_empty_account:
        raise RuntimeError('ACCEPTANCE_DEDICATED_ACCOUNT_CONFIRMATION_REQUIRED')
    email = (sys.stdin.readline(300).rstrip('\n') if args.account_stdin else args.account).lower()
    if len(email) > 250 or not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email):
        raise RuntimeError('ACCEPTANCE_ACCOUNT_INVALID')
    active = dict(line.split('=', 1) for line in run(['systemctl', 'show', UNIT,
                  '-p', 'ActiveState', '-p', 'SubState', '-p', 'WorkingDirectory', '-p', 'MainPID']).splitlines())
    api = Path('/srv/cashneuro/staging/backend-releases') / args.sha / 'apps/api'
    if active.get('ActiveState') != 'active' or active.get('SubState') != 'running' or active.get('WorkingDirectory') != str(api):
        raise RuntimeError('ACCEPTANCE_ACTIVE_RELEASE_REQUIRED')
    for part in (api, api.parent, api.parent.parent, api / 'src', api / 'src/analyzer-acceptance-provision-main.ts'):
        info = part.lstat()
        if info.st_uid != 0 or info.st_mode & 0o022 or stat.S_ISLNK(info.st_mode):
            raise RuntimeError('ACCEPTANCE_RELEASE_OWNERSHIP_DENIED')
    pid = active.get('MainPID', '')
    if not re.fullmatch('[1-9][0-9]*', pid):
        raise RuntimeError('ACCEPTANCE_ACTIVE_PROCESS_REQUIRED')
    # Read the active process configuration without printing it.
    env = dict(item.split(b'=', 1) for item in Path('/proc', pid, 'environ').read_bytes().split(b'\0') if b'=' in item)
    if env.get(b'APP_ENV') != b'staging' or env.get(b'API_PROFILE') != b'finance':
        raise RuntimeError('ACCEPTANCE_STAGING_PROFILE_REQUIRED')
    db_url = env.get(b'DATABASE_URL', b'').decode()
    url = urlsplit(db_url)
    if url.scheme not in ('postgres', 'postgresql') or url.hostname not in ('127.0.0.1', 'localhost') or url.port != 5411 or url.username != 'finance_api' or url.path != '/finance_staging' or url.query or url.fragment:
        raise RuntimeError('ACCEPTANCE_DATABASE_DENIED')
    settings = json.loads(private(Path('/etc/cashneuro/ai/assistant-staging.json')))
    monthly = settings.get('monthly', {})
    metered = (monthly.get('version') == 'cashneuro-staging-monthly/3' and 'limitRub' in monthly
               and monthly['limitRub'] is None and monthly.get('ledgerReferenceRub') in ('100', '150'))
    if settings.get('realm') != 'staging/finance' or (not metered and monthly.get('limitRub') not in ('100', '150')):
        raise RuntimeError('ACCEPTANCE_EXISTING_POLICY_REQUIRED')
    # Use the same read-only root lookup as the retained pilot.
    spec = importlib.util.spec_from_file_location('diagnostic', Path(__file__).with_name('diagnose-analyzer-account-staging.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    encoded = email.encode().hex()
    sql = "BEGIN TRANSACTION READ ONLY; SELECT user_id FROM commerce.account_directory WHERE status='active' AND lower(email)=convert_from(decode('" + encoded + "','hex'),'UTF8'); ROLLBACK;"
    owners = module.run(['docker', 'exec', '-i', module.database(), 'sh', '-c', 'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'], sql).splitlines()
    if len(owners) != 1 or not re.fullmatch('[A-Za-z0-9_-]{1,256}', owners[0]):
        raise RuntimeError('ACCEPTANCE_ACCOUNT_NOT_UNIQUE')
    payload = {'email': email, 'userId': owners[0], 'databaseUrl': db_url, 'sourceSha256': settings['sourceSha256'], 'dataSet': args.dataset}
    result = subprocess.run(['/usr/bin/node', '--import', 'tsx', 'src/analyzer-acceptance-provision-main.ts', '--prepare' if args.prepare else '--renew-existing' if args.renew_existing else '--verify'],
                            cwd=api, input=json.dumps(payload), text=True, capture_output=True, timeout=120,
                            env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'NODE_ENV': 'production'})
    if result.returncode:
        # Node may emit warnings alongside the structured error. Preserve only
        # a single unambiguous machine code; never forward raw stderr.
        codes = {line.strip() for line in result.stderr.splitlines()
                 if re.fullmatch('ACCEPTANCE_[A-Z0-9_]{1,100}', line.strip())}
        raise RuntimeError(next(iter(codes)) if len(codes) == 1 else 'ACCEPTANCE_PREPARATION_FAILED')
    evidence = json.loads(result.stdout)
    if evidence != {'status': 'PREPARED' if args.prepare or args.renew_existing else 'VERIFIED', 'dataSet': args.dataset, 'operations': {'goal_history': 9, 'credit_ledger': 2, 'standard_ledger': 20}[args.dataset], 'paidCalls': 0}:
        raise RuntimeError('ACCEPTANCE_PREPARATION_EVIDENCE_INVALID')
    print(json.dumps(evidence))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        code = str(error)
        print(code if re.fullmatch('ACCEPTANCE_[A-Z0-9_]+', code) else 'ACCEPTANCE_PREPARATION_FAILED')
        raise SystemExit(1)
