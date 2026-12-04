"""Root-only isolated synthetic pilot. No deployment, key output or budget reset."""
import argparse
import fcntl
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import runpy
import stat
import subprocess
import tarfile
from urllib.parse import urlsplit

BASE = Path('/var/lib/cashneuro/analyzer-next-pilot')
SERVICE = 'cashneuro-staging-api@finance.service'

def run(args, **kwargs):
    result = subprocess.run(args, capture_output=True, check=False, **kwargs)
    if result.returncode:
        raise RuntimeError('PILOT_COMMAND_FAILED')
    return result.stdout

def private(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077 or info.st_nlink != 1:
        raise RuntimeError('PILOT_PRIVATE_CONFIGURATION_REQUIRED')
    return path.read_text()

def directory(path):
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or stat.S_IMODE(info.st_mode) != 0o700:
        raise RuntimeError('PILOT_DIRECTORY_DENIED')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True)
    parser.add_argument('--sha', required=True)
    parser.add_argument('--resume', help='Reuse an existing private run and its receipts by source SHA')
    parser.add_argument('--suite', choices=['basic', 'additional', 'review', 'acceptance', 'connected', 'savings', 'loans', 'delivery', 'catalogue', 'stress', 'gaps', 'strong-connect', 'strong-screen'], default='basic')
    parser.add_argument('--retry-first-rejected', action='store_true', help='One explicit review retry; preserve prior receipt and cumulative cost')
    parser.add_argument('--refresh-changed-review', '--refresh-rejected-review', dest='refresh_rejected_review', action='store_true', help='Re-review changed server interpretation once, retaining the original verdict, received understanding and cumulative budget')
    parser.add_argument('--stress-repair', action='store_true', help='Reuse the original stress journal and refresh the known V2 review failures once')
    parser.add_argument('--gap-recheck', action='store_true', help='Verify first-party corrections in a distinct journal')
    parser.add_argument('--gap-probe', action='store_true', help='Run representative ledger cases using the same receipts as the first party recheck')
    parser.add_argument('--gap-batch', type=int, choices=range(1, 10), help='Run one of the nine coverage-gap batches')
    parser.add_argument('--screen-batch', type=int, choices=range(1, 11), help='1–2 compare models; 3 probes strong follow-ups; 4 probes baseline challenges; 5–6 retest baseline failures; 7–9 check raw report references and period evidence; 10 checks comparison scope')
    parser.add_argument('--attest-unbilled-screen-boundary', action='store_true', help='Release the confirmed unbilled baseline boundary call from batch 1')
    parser.add_argument('--stress-wave', choices=['amounts', 'remaining', 'final'], help='Review only the selected stress repair wave')
    parser.add_argument('--attest-unbilled-bank-review', action='store_true', help='Release the confirmed unbilled 500 and resume its review once')
    connected_mode = parser.add_mutually_exclusive_group()
    connected_mode.add_argument('--retest-connected', action='store_true', help='Recheck four received failures once, with a 7 RUB cumulative ceiling including original spend')
    connected_mode.add_argument('--complete-connected', action='store_true', help='Replay confirmed replies and finish missing connected calls with an 8 RUB cumulative ceiling')
    connected_mode.add_argument('--repair-connected', action='store_true', help='Complete the three outstanding deposit turns within the existing 8 RUB cumulative ceiling')
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--live', action='store_true')
    mode.add_argument('--replay-only', action='store_true', help='Never dispatch a model request; require all saved replies')
    args = parser.parse_args()
    if (args.screen_batch is not None) != (args.suite == 'strong-screen'):
        parser.error('--suite strong-screen requires --screen-batch 1–10')
    if args.attest_unbilled_screen_boundary and (args.suite != 'strong-screen' or args.screen_batch != 3 or not args.live):
        parser.error('--attest-unbilled-screen-boundary requires --suite strong-screen --screen-batch 3 --live')
    if (args.gap_batch is not None) != (args.suite == 'gaps') or args.suite == 'gaps' and args.resume:
        parser.error('--suite gaps requires --gap-batch (1–9); it reuses its own journal')
    if args.gap_recheck and (args.suite != 'gaps' or args.gap_batch not in (1, 2)):
        parser.error('--gap-recheck requires --suite gaps --gap-batch 1 or 2')
    if args.gap_probe and not args.gap_recheck:
        parser.error('--gap-probe requires --gap-recheck')
    if args.stress_repair and (args.suite != 'stress' or args.replay_only and args.stress_wave != 'final'):
        parser.error('--stress-repair requires --suite stress and either --live or --replay-only --stress-wave final')
    if args.stress_wave and not args.stress_repair:
        parser.error('--stress-wave requires --stress-repair')
    if args.attest_unbilled_bank_review and args.stress_wave != 'remaining':
        parser.error('--attest-unbilled-bank-review requires --stress-wave remaining')
    if args.retry_first_rejected and (args.suite != 'review' or not args.resume):
        parser.error('--retry-first-rejected requires --suite review and --resume')
    if args.refresh_rejected_review and (args.suite not in ('review', 'acceptance', 'connected') or not args.resume):
        parser.error('--refresh-rejected-review requires --suite review/acceptance/connected and --resume')
    for flag, selected in (('--retest-connected', args.retest_connected), ('--complete-connected', args.complete_connected), ('--repair-connected', args.repair_connected)):
        if selected and (args.suite != 'connected' or (not args.live and flag != '--repair-connected') or args.refresh_rejected_review or args.resume != 'b90a896b41061f2ddf0526f9588a37107874c1d6'):
            parser.error(f'{flag} requires --suite connected and the original --resume SHA (with --live for retest or completion)')
    if args.suite in ('catalogue', 'stress') and args.resume:
        parser.error('this suite resumes its own fixed manifest automatically')
    if args.replay_only and not args.resume and args.suite not in ('delivery', 'catalogue', 'stress', 'gaps', 'strong-connect', 'strong-screen'):
        parser.error('--replay-only requires --resume')
    if args.suite in ('strong-connect', 'strong-screen') and (args.resume or args.retry_first_rejected or args.refresh_rejected_review
            or args.stress_repair or args.stress_wave or args.attest_unbilled_bank_review
            or args.retest_connected or args.complete_connected or args.repair_connected):
        parser.error('each strong suite uses its own fixed journal')
    if os.geteuid() != 0 or not re.fullmatch('[a-f0-9]{40}', args.sha):
        raise RuntimeError('PILOT_ROOT_SHA_REQUIRED')
    if args.resume is not None and not re.fullmatch('[a-f0-9]{40}', args.resume):
        raise RuntimeError('PILOT_RESUME_SHA_INVALID')
    repo = Path(args.source).resolve()
    if run(['git', '-c', 'safe.directory='+str(repo), '-C', str(repo), 'rev-parse', args.sha+'^{commit}'], text=True).strip() != args.sha:
        raise RuntimeError('PILOT_COMMIT_INVALID')
    active = dict(line.split('=', 1) for line in run(['systemctl', 'show', SERVICE, '-p', 'ActiveState', '-p', 'SubState', '-p', 'WorkingDirectory'], text=True).splitlines())
    api = active.get('WorkingDirectory', '')
    if active.get('ActiveState') != 'active' or active.get('SubState') != 'running' or not re.fullmatch('/srv/cashneuro/staging/backend-releases/[a-f0-9]{40}/apps/api', api):
        raise RuntimeError('PILOT_ACTIVE_RELEASE_REQUIRED')
    if args.suite in ('strong-connect', 'strong-screen'):
        # Isolated fixture runner, allowed from a descendant of the running
        # release with the identical dependency lock checked below.
        installed_sha = Path(api).parents[1].name
        run(['git', '-c', 'safe.directory='+str(repo), '-C', str(repo),
             'merge-base', '--is-ancestor', installed_sha, args.sha])
    if args.suite in ('acceptance', 'connected', 'savings', 'loans', 'delivery', 'catalogue', 'stress', 'gaps'):
        installed_sha = Path(api).parents[1].name
        if installed_sha != args.sha:
            # This mode can run without rebuilding when the only differences
            # are its own harness, tests and documentation.
            if args.suite == 'gaps':
                if installed_sha != 'c79e55a4a004b6df82b393c40c97637fa2ce4b63':
                    raise RuntimeError('GAP_STAGING_BASELINE_CHANGED')
                allowed_changes = {
                    'apps/api/src/analyzer-next-pilot-main.ts',
                    'apps/api/src/analyzer-next-pilot-suite.ts',
                    'apps/api/src/analyzer-next-gap-pilot.ts',
                    'apps/api/src/analyzer-next-delivery-pilot.ts',
                    'apps/api/test/analyzer-next-gap-pilot.test.ts',
                    'docs/architecture/analyzer-v2/gap-cases-20261202.json',
                    'scripts/run-analyzer-next-pilot.py',
                    'scripts/check-analyzer-gaps-staging.sh',
                }
            elif args.complete_connected:
                allowed_changes = {
                    'apps/api/src/analyzer-next-connected-pilot.ts',
                    'apps/api/src/analyzer-next-pilot-main.ts',
                    'apps/api/test/analyzer-next-calculators.test.ts',
                    'docs/architecture/analyzer-v2/connected-calculators-v1.md',
                    'scripts/check-analyzer-connected-staging.sh',
                    'scripts/run-analyzer-next-pilot.py',
                }
            elif args.attest_unbilled_bank_review and installed_sha == '01ea3d6c9f9f22578561edf4314133583be86aa3':
                allowed_changes = {
                    'apps/api/src/analyzer-next-pilot-main.ts',
                    'scripts/reconcile-stress-bank-review-staging.py',
                    'scripts/run-analyzer-next-pilot.py',
                }
            else:
                raise RuntimeError('ACCEPTANCE_INSTALLED_RELEASE_REQUIRED')
            changed = run(['git', '-c', 'safe.directory='+str(repo), '-C', str(repo),
                           'diff', '--no-renames', '--name-only', '-z', installed_sha, args.sha, '--'], text=True)
            if set(changed.split('\x00')) - allowed_changes - {''}:
                raise RuntimeError('ACCEPTANCE_INSTALLED_RELEASE_REQUIRED')
        import urllib.request
        with urllib.request.urlopen('http://127.0.0.1:3000/health', timeout=5) as response:
            if json.load(response).get('analyzerNext') != 'all-staging':
                raise RuntimeError('ACCEPTANCE_ALL_STAGING_REQUIRED')
    values = {}
    for line in private(Path('/etc/cashneuro/staging/finance-api.env')).splitlines():
        match = re.fullmatch(r'\s*([A-Z_]+)\s*=\s*(.*?)\s*', line)
        if match:
            values[match[1]] = match[2].strip('\"\'')
    url = urlsplit(values.get('DATABASE_URL', ''))
    if values.get('APP_ENV') != 'staging' or values.get('API_PROFILE') != 'finance' or url.scheme not in ('postgres', 'postgresql') or url.hostname not in ('127.0.0.1', 'localhost') or url.port != 5411 or url.username != 'finance_api' or url.path != '/finance_staging' or url.query or url.fragment:
        raise RuntimeError('PILOT_SCOPED_DATABASE_REQUIRED')
    settings = json.loads(private(Path('/etc/cashneuro/ai/assistant-staging.json')))
    emails = settings.get('allowedEmails', [])
    if settings.get('realm') != 'staging/finance' or settings.get('monthly', {}).get('limitRub') not in ('100', '150') or len(emails) != 1:
        raise RuntimeError('PILOT_EXISTING_MONTHLY_CAP_REQUIRED')
    directory(BASE)
    with open(BASE / 'pilot.lock', 'a', opener=lambda path, flags: os.open(path, flags | os.O_NOFOLLOW, 0o600)) as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        target = BASE / args.sha
        directory(target)
        source = target / 'source'
        if not source.exists():
            archive = run(['git', '-c', 'safe.directory='+str(repo), '-C', str(repo), 'archive', '--format=tar', args.sha])
            source.mkdir(mode=0o700)
            with tarfile.open(fileobj=io.BytesIO(archive), mode='r:') as contents:
                contents.extractall(source, filter='data')
            (source / 'apps/api/node_modules').symlink_to(Path(api) / 'node_modules', target_is_directory=True)
            (target / 'source-ready.json').write_text(json.dumps({'sha': args.sha}))
            (target / 'source-ready.json').chmod(0o600)
        if (source / 'pnpm-lock.yaml').read_bytes() != (Path(api).parents[1] / 'pnpm-lock.yaml').read_bytes():
            raise RuntimeError('PILOT_DEPENDENCY_LOCK_CHANGED')
        modules = source / 'apps/api/node_modules'
        if not modules.is_symlink():
            raise RuntimeError('PILOT_MODULE_LINK_INVALID')
        if modules.readlink() != Path(api) / 'node_modules':
            modules.unlink()
            modules.symlink_to(Path(api) / 'node_modules', target_is_directory=True)
        if json.loads(private(target / 'source-ready.json')) != {'sha': args.sha}:
            raise RuntimeError('PILOT_SOURCE_INCOMPLETE')
        print('PRECHECK: offline contracts and dialogs; scripted model replies, paid calls: 0.', flush=True)
        print('MODEL_RUN: only missing calls may dispatch.' if args.live else 'REPLAY_ONLY: model dispatch disabled.', flush=True)
        checks = ['next-lexicon', 'next-contract', 'next-period', 'next-read-evidence', 'next-read-binding', 'next-tasks', 'next-workflow', 'next-regression', 'next-additional-pilot', 'next-calculation']
        checked = subprocess.run(['/usr/bin/node', '--test', *[str(source / 'packages/analyzer/test' / (name+'.test.ts')) for name in checks]], cwd=source / 'apps/api', env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'NODE_ENV': 'test'})
        if checked.returncode:
            raise RuntimeError('PILOT_OFFLINE_PRECHECK_FAILED')
        if args.suite in ('review', 'acceptance', 'connected', 'savings', 'loans', 'delivery', 'catalogue', 'stress'):
            checked = subprocess.run(['/usr/bin/node', '--import', 'tsx', '--test', 'test/analyzer-next-calculators.test.ts', 'test/analyzer-next-review.test.ts', 'test/analyzer-next-review-pilot.test.ts', 'test/analyzer-next-review-retry.test.ts', 'test/analyzer-next-review-refresh.test.ts', 'test/analyzer-next-acceptance.test.ts'], cwd=source / 'apps/api', env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'NODE_ENV': 'test'})
            if checked.returncode:
                raise RuntimeError('PILOT_REVIEW_PRECHECK_FAILED')
        if args.suite == 'gaps':
            checked = subprocess.run(['/usr/bin/node', '--import', 'tsx', '--test', 'test/analyzer-next-gap-pilot.test.ts'], cwd=source / 'apps/api', env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'NODE_ENV': 'test'})
            if checked.returncode:
                raise RuntimeError('PILOT_GAP_PRECHECK_FAILED')
        if args.suite in ('strong-connect', 'strong-screen'):
            checked = subprocess.run(['/usr/bin/node', '--import', 'tsx', '--test', 'test/analyzer-next-strong-pilot.test.ts'],
                                     cwd=source / 'apps/api', env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'NODE_ENV': 'test'})
            if checked.returncode:
                raise RuntimeError('STRONG_CONNECT_PRECHECK_FAILED')
        if args.suite == 'stress':
            checked = subprocess.run(['/usr/bin/node', '--import', 'tsx', '--test', 'test/analyzer-next-stress.test.ts'], cwd=source / 'apps/api', env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'NODE_ENV': 'test'})
            if checked.returncode:
                raise RuntimeError('PILOT_STRESS_PRECHECK_FAILED')
        spec = importlib.util.spec_from_file_location('pilot_account', source / 'scripts/diagnose-analyzer-account-staging.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        email = emails[0]
        if not isinstance(email, str) or len(email) > 320:
            raise RuntimeError('PILOT_ACCOUNT_INVALID')
        encoded = email.lower().encode().hex()
        sql = "BEGIN TRANSACTION READ ONLY; SET LOCAL statement_timeout='10s'; SELECT user_id FROM commerce.account_directory WHERE status='active' AND lower(email)=convert_from(decode('" + encoded + "','hex'),'UTF8'); ROLLBACK;"
        owner = module.run(['docker', 'exec', '-i', module.database(), 'sh', '-c', 'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'], sql).splitlines()
        if len(owner) != 1 or not re.fullmatch('[A-Za-z0-9_-]{1,256}', owner[0]):
            raise RuntimeError('PILOT_ACCOUNT_NOT_UNIQUE')
        journal_target = target
        if args.suite in ('strong-connect', 'strong-screen'):
            from hashlib import sha256
            journal_key = ('cashneuro-strong-connect/1:deepseek-v4-pro' if args.suite == 'strong-connect'
                           else f'cashneuro-strong-screen/1:{args.screen_batch}')
            journal_target = BASE / sha256(journal_key.encode()).hexdigest()[:40]
            directory(journal_target)
            if args.replay_only:
                private(journal_target / 'run.json')
            if args.attest_unbilled_screen_boundary:
                original = BASE / sha256(b'cashneuro-strong-screen/1:1').hexdigest()[:40]
                recovery = runpy.run_path(str(source / 'scripts/reconcile-stress-bank-review-staging.py'))
                recovery['reconcile_screen'](module, private, directory, original, owner[0], settings['cost']['projectId'])
        if args.suite == 'gaps':
            from hashlib import sha256
            revision = '/grounded-ledger/1' if args.gap_recheck else ''
            key = f'cashneuro-analyzer-gaps-20261202/1{revision}:{args.gap_batch}'
            journal_target = BASE / sha256(key.encode()).hexdigest()[:40]
            directory(journal_target)
            if args.replay_only and not args.gap_recheck:
                private(journal_target / 'run.json')
        if args.suite == 'catalogue':
            from hashlib import sha256
            journal_target = BASE / sha256(b'cashneuro-catalogue-a05-a13/1').hexdigest()[:40]
            directory(journal_target)
            if args.replay_only:
                private(journal_target / 'run.json')
        if args.suite == 'delivery':
            from hashlib import sha256
            journal_target = BASE / sha256(('cashneuro-delivery/1:' + (args.resume or args.sha)).encode()).hexdigest()[:40]
            if not args.resume:
                directory(journal_target)
        if args.suite == 'stress':
            from hashlib import sha256
            journal_target = BASE / sha256(b'cashneuro-analyzer-stress/2').hexdigest()[:40]
            directory(journal_target)
            if args.replay_only or args.stress_repair:
                private(journal_target / 'run.json')
            if args.attest_unbilled_bank_review:
                recovery = runpy.run_path(str(source / 'scripts/reconcile-stress-bank-review-staging.py'))
                recovery['reconcile'](module, private, directory, journal_target, owner[0], settings['cost']['projectId'])
        if args.resume:
            if args.suite != 'delivery':
                journal_target = BASE / args.resume
            if not journal_target.is_dir():
                raise RuntimeError('PILOT_RESUME_NOT_FOUND')
            directory(journal_target)
            private(journal_target / 'run.json')
            print('Reusing the existing pilot receipts; '+('model dispatch disabled.' if args.replay_only else 'only missing replies may dispatch.'), flush=True)
        payload = {'activeApi': api, 'directory': str(journal_target), 'databaseUrl': values['DATABASE_URL'], 'settings': settings, 'email': email, 'userId': owner[0], 'suite': args.suite, 'resume': bool(args.resume), 'retryFirstRejected': args.retry_first_rejected, 'refreshRejectedReview': args.refresh_rejected_review, 'retestConnected': args.retest_connected, 'completeConnected': args.complete_connected, 'repairConnected': args.repair_connected, 'stressRepair': args.stress_repair, 'stressWave': args.stress_wave, 'gapBatch': args.gap_batch, 'gapRecheck': args.gap_recheck, 'gapProbe': args.gap_probe, 'screenBatch': args.screen_batch, 'resumeUnbilledBankReview': args.attest_unbilled_bank_review}
        result = subprocess.run(['/usr/bin/node', '--import', 'tsx', 'src/analyzer-next-pilot-main.ts', '--replay-only' if args.replay_only else '--live'], cwd=source / 'apps/api', input=json.dumps(payload), text=True, env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'NODE_ENV': 'production'})
        return result.returncode

if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except Exception as error:
        code = str(error) if re.fullmatch('[A-Z][A-Z0-9_]{1,80}', str(error)) else 'PILOT_WRAPPER_STOPPED'
        print(code)
        raise SystemExit(1)
