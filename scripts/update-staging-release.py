"""Update the connected Staging UI/API and optionally activate the approved 150 RUB period."""
import argparse
from datetime import datetime, timezone
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import runpy
import shlex
import shutil
import stat
import sys
import tempfile
import urllib.request
import time
from urllib.parse import urlsplit

# Root inspection must not create root-owned cache files in the user's build.
sys.dont_write_bytecode = True

spec = importlib.util.spec_from_file_location('staging_install', Path(__file__).with_name('install-assistant-staging.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
def load_staging_gate():
    gate_spec = importlib.util.spec_from_file_location('staging_gate_config', Path(__file__).with_name('staging-gate-config.py'))
    gate = importlib.util.module_from_spec(gate_spec)
    gate_spec.loader.exec_module(gate)
    return gate

INSTALL_LOCK = Path('/run/lock/cashneuro-assistant-install.lock')
BUDGET_RESTART = Path('/var/lib/cashneuro/staging-ai-budget-restart-150.json')
OPERATOR_TOOL = Path('/usr/local/bin/cashneuro-ops')
WORKER = 'cashneuro-staging-import.service'
WORKER_UNIT = Path('/etc/systemd/system') / WORKER
WORKER_ENV = Path('/etc/cashneuro/staging/finance-import.env')
AUX_UNITS = ('cashneuro-staging-api@control.service', 'cashneuro-staging-mail@finance.service',
             'cashneuro-staging-mail@control.service')


def operator_maintenance(action):
    """Use the independently installed operator tool under the existing install lock."""
    executable = OPERATOR_TOOL
    if not executable.exists():
        return
    info = executable.stat()
    if info.st_uid != 0 or info.st_mode & 0o022 or not executable.is_file():
        raise m.InstallationError('OPERATOR_TOOL_NOT_TRUSTED')
    if action == 'backup':
        print('Внешняя зашифрованная копия Staging перед изменениями.', flush=True)
        diagnostics = runpy.run_path(str(Path(__file__).with_name('inspect-staging-predeploy.py')))
        failure = diagnostics['run_backup'](executable)
        if failure is not None:
            print('PREDEPLOY_BACKUP_FAILURE ' + json.dumps(failure), flush=True)
            print('PREDEPLOY_DIAGNOSTIC ' + json.dumps(diagnostics['report']()), flush=True)
            raise m.InstallationError('STAGING_PREDEPLOY_BACKUP_FAILED:' + failure['code'])
    elif action == 'prune':
        try:
            m.run([executable, 'prune', '--apply', '--deployment-lock-held'], timeout=1800)
        except Exception:
            # Cleanup cannot turn a successful deployment into a rollback.
            print('Релиз работает; очистка старых версий требует проверки cashneuro-ops status/prune.', flush=True)


def auxiliary_dropin(unit):
    return Path('/etc/systemd/system') / (unit + '.d') / '99-z-cashneuro-release.conf'


def control_settings():
    values = {}
    for line in Path('/etc/cashneuro/staging/control-api.env').read_text().splitlines():
        match = re.fullmatch(r'\s*([A-Z_]+)\s*=\s*(.*?)\s*', line)
        if match:
            values[match[1]] = match[2].strip('\"\'')
    origin = values.get('API_BASE_URL', '').rstrip('/')
    port = values.get('PORT', '')
    if origin not in ('https://admin.test.cashneuro.ru', 'https://admin.test.cashneuro.ru/api') or not port.isascii() or not port.isdigit() or not 1 <= int(port) <= 65535 or port == '3000':
        raise m.InstallationError('CONTROL_STAGING_SETTINGS_CHANGED')
    return origin, int(port)


def check_auxiliary(port, release=None):
    for _ in range(15):
        try:
            if all(m.run(['systemctl', 'show', unit, '--property=ActiveState', '--value']).strip() == b'active' for unit in AUX_UNITS):
                if release and any(Path(m.run(['systemctl', 'show', unit, '--property=WorkingDirectory', '--value']).decode().strip()).resolve() != release / 'apps/api' for unit in AUX_UNITS):
                    raise m.InstallationError('AUXILIARY_WORKING_DIRECTORY_CHANGED')
                with urllib.request.urlopen('http://127.0.0.1:' + str(port) + '/health', timeout=2) as response:
                    value = json.load(response)
                if value.get('status') == 'ok' and value.get('profile') == 'control':
                    return
        except (OSError, ValueError):
            pass
        time.sleep(1)
    raise m.InstallationError('CONTROL_OR_MAIL_NOT_HEALTHY')



def settings():
    values = {}
    for line in Path('/etc/cashneuro/staging/finance-api.env').read_text().splitlines():
        match = re.fullmatch(r'\s*([A-Z_]+)\s*=\s*(.*?)\s*', line)
        if match:
            values[match[1]] = match[2].strip('\"\'')
    if values.get('APP_ENV') != 'staging' or values.get('API_PROFILE') != 'finance':
        raise m.InstallationError('STAGING_SETTINGS_CHANGED')
    validate_origin(values.get('API_BASE_URL', ''))
    url = urlsplit(values.get('DATABASE_URL', ''))
    if url.scheme not in ('postgres', 'postgresql') or url.hostname not in ('127.0.0.1', 'localhost') or url.port != 5411 or url.username != 'finance_api' or url.path != '/finance_staging' or url.query or url.fragment:
        raise m.InstallationError('SCOPED_STAGING_DATABASE_REQUIRED')
    return values


WEBHOOK_PATH = '/api/payments/yookassa/webhook'
WEBHOOK_URL = 'https://test.cashneuro.ru' + WEBHOOK_PATH
WEBHOOK_START = b'# BEGIN CASHNEURO STAGING PAYMENT WEBHOOK'
WEBHOOK_END = b'# END CASHNEURO STAGING PAYMENT WEBHOOK'


def configure_payment_webhook(caddyfile, config):
    # A site address with an exact path is routed ahead of the host-only SPA
    # block. Its own POST handler never enters the SPA's Basic Auth or rewrites.
    blocks = caddyfile.count(WEBHOOK_START), caddyfile.count(WEBHOOK_END)
    if blocks == (1, 1) and caddyfile.index(WEBHOOK_START) < caddyfile.index(WEBHOOK_END):
        start = caddyfile.index(WEBHOOK_START)
        end = caddyfile.index(WEBHOOK_END) + len(WEBHOOK_END)
        caddyfile = caddyfile[:start] + caddyfile[end:].lstrip(b'\r\n')
    elif blocks != (0, 0):
        raise m.InstallationError('PAYMENT_WEBHOOK_CONFIG_CHANGED')
    if not any(config.get(flag) == '1' for flag in ('YOOKASSA_ACCESS_TEST_ENABLED', 'YOOKASSA_TEST_ENABLED')):
        return caddyfile, False
    port = config.get('PORT', '3000')
    if not port.isascii() or not port.isdecimal() or not 1 <= int(port) <= 65535:
        raise m.InstallationError('PAYMENT_WEBHOOK_PORT_INVALID')
    block = f"""test.cashneuro.ru{WEBHOOK_PATH} {{
    @notification method POST
    route {{
        reverse_proxy @notification 127.0.0.1:{port}
        respond 405
    }}
}}""".encode()
    return caddyfile.rstrip() + b'\n\n' + WEBHOOK_START + b'\n' + block + b'\n' + WEBHOOK_END + b'\n', True


def check_payment_webhook():
    payload = {'type': 'notification', 'event': 'payment.succeeded',
               'object': {'id': '00000000-0000-0000-0000-000000000000'}}
    # Check the public route locally with the real host and TLS certificate.
    result = m.run(['curl', '--fail', '--silent', '--show-error', '--max-time', '5',
                    '--noproxy', '*', '--resolve', 'test.cashneuro.ru:443:127.0.0.1',
                    '-H', 'Content-Type: application/json', '--data-binary', json.dumps(payload), WEBHOOK_URL])
    if json.loads(result) != {'status': 'ok'}:
        raise m.InstallationError('PAYMENT_WEBHOOK_ROUTE_NOT_HEALTHY')


def validate_origin(value):
    url = urlsplit(value)
    if url.scheme != 'https' or url.hostname != 'test.cashneuro.ru' or url.port or url.username or url.password or url.query or url.fragment or url.path not in ('', '/', '/api', '/api/'):
        raise m.InstallationError('STAGING_API_ORIGIN_INVALID')
    return value.rstrip('/')


def validate_manifest(value, sha, origin, profile="finance"):
    if value != {'schema': 'cashneuro-web-build/1', 'revision': sha, 'profile': profile, 'mode': 'connected', 'apiOrigin': origin}:
        raise m.InstallationError('CONNECTED_FRONTEND_REQUIRED')


def worker_unit(release):
    return ('[Unit]\nDescription=CashNeuro Staging import worker (Finance)\nAfter=network-online.target\nWants=network-online.target\n'
            '[Service]\nType=exec\nDynamicUser=yes\nSupplementaryGroups=cashneuro-staging-code\nWorkingDirectory=' + str(release / 'apps/api') + '\n'
            'EnvironmentFile=' + str(WORKER_ENV) + '\nExecStart=/usr/bin/node --import tsx src/import-main.ts\n'
            'Restart=on-failure\nRestartSec=5\nTimeoutStopSec=30\nNoNewPrivileges=yes\nPrivateTmp=yes\nProtectSystem=strict\nProtectHome=yes\n'
            'ProtectKernelTunables=yes\nProtectKernelModules=yes\nProtectControlGroups=yes\nRestrictSUIDSGID=yes\nRestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX\nLimitCORE=0\nUMask=0077\n'
            '[Install]\nWantedBy=multi-user.target\n')


def snapshot(backup, name, path):
    if not path.exists():
        return None
    info = path.stat()
    m.private_write(backup / name, path.read_bytes())
    return {'mode': stat.S_IMODE(info.st_mode), 'uid': info.st_uid, 'gid': info.st_gid}


def create_backup_directory(root, sha):
    return Path(tempfile.mkdtemp(prefix='connected-release-' + sha[:12] + '-', dir=root))


def rollback_files(backup, assistant_config=False, original_ai_config=False, old_dropin=None, paused_dropin=None):
    metadata = {name: snapshot(backup, name, path) for name, path in [('caddy', m.CADDY), ('dropin', m.DROPIN), ('workerUnit', WORKER_UNIT), ('workerEnv', WORKER_ENV)]}
    if assistant_config:
        metadata['assistantConfig'] = snapshot(backup, 'assistantConfig', m.CONFIG)
        if original_ai_config:
            m.private_write(backup / 'assistantConfig.original', m.CONFIG.read_bytes())
    if paused_dropin is not None:
        # Snapshot already created dropin. Replace it atomically; keep the exact original separately.
        m.private_write(backup / 'dropin.original', old_dropin)
        owner = backup.stat()
        m.atomic_replace(backup / 'dropin', paused_dropin, 0o600, owner.st_uid, owner.st_gid)
        metadata['expiredAiPaused'] = True
    return metadata


def rebind_classification_settings(previous, installed_sha, next_sha):
    if previous.get('sourceSha256') != installed_sha or not re.fullmatch('[a-f0-9]{64}', next_sha):
        raise m.InstallationError('INSTALLED_ASSISTANT_BINDING_CHANGED')
    rebound = json.loads(json.dumps(previous))
    rebound['sourceSha256'] = next_sha
    return rebound


def switched_analyzer_profile(previous, rebound, primary):
    """Pure staging overlay; no secret, accounting datum or old price gets rewritten."""
    if previous.get('realm')!='staging/finance' or previous.get('monthly',{}).get('version')!='cashneuro-staging-monthly/3' or 'analyzerPrimary' in previous:
        raise m.InstallationError('ANALYZER_FLASH_UNEXPECTED_BASE')
    if not isinstance(primary,dict) or set(primary)!={'version','model','price','modelMetadataSha256'} or (
          primary['version']!='cashneuro-staging-model/1' or primary['model']!='deepseek-ai/DeepSeek-V4.1-Flash-1214'
          or primary['price']!={'version':'cloud-internal-261229-flash1214','currency':'RUB','inputRubPerMillion':'24.4122','outputRubPerMillion':'122'}
          or not isinstance(primary['modelMetadataSha256'],str) or not re.fullmatch('[a-f0-9]{64}',primary['modelMetadataSha256'])):
        raise m.InstallationError('ANALYZER_FLASH_CATALOG_INVALID')
    if {k:v for k,v in rebound.items() if k!='sourceSha256'}!={k:v for k,v in previous.items() if k!='sourceSha256'}:
        raise m.InstallationError('ANALYZER_FLASH_LEGACY_AUTHORITY_CHANGED')
    return {**rebound,'analyzerPrimary':primary}


def admission_expired(previous, now=None):
    if previous.get('monthly', {}).get('version') == 'cashneuro-staging-monthly/1':
        return False
    try:
        expires = datetime.fromisoformat(previous['expiresAt'].replace('Z', '+00:00'))
        if expires.tzinfo is None:
            raise ValueError('timezone required')
    except (KeyError, TypeError, ValueError, AttributeError):
        raise m.InstallationError('EXPIRED_AI_ADMISSION_REQUIRED')
    return expires <= (now or datetime.now(timezone.utc))


def pause_expired_ai(previous, dropin, now=None):
    """UI/read-calculator releases cannot renew expired paid authority or dispatch a probe."""
    if not admission_expired(previous, now):
        raise m.InstallationError('EXPIRED_AI_ADMISSION_REQUIRED')
    commands = re.findall(rb'(?m)^ExecStart=(.+)$', dropin)
    if len(commands) != 1 or not re.search(rb'^/usr/bin/env CREDENTIALS_DIRECTORY=\S+ ASSISTANT_ENABLED=[01] AI_ENABLED=0 /usr/bin/node --import tsx src/main\.ts$', commands[0]):
        raise m.InstallationError('INSTALLED_API_AI_COMMAND_CHANGED')
    return dropin.replace(b'ASSISTANT_ENABLED=1', b'ASSISTANT_ENABLED=0') + b'\n[Service]\nEnvironment=ASSISTANT_ENABLED=0\nEnvironment=CLASSIFICATION_ENABLED=0\nEnvironment=AI_ENABLED=0\n'


def require_active_monthly_ai(previous, dropin):
    """Only existing, running monthly AI can use the preservation-only update."""
    monthly = previous.get('monthly') or {}
    if (monthly.get('version'), monthly.get('limitRub')) not in (
            ('cashneuro-staging-monthly/1', '100'), ('cashneuro-staging-monthly/2', '150'), ('cashneuro-staging-monthly/3', None)):
        raise m.InstallationError('ACTIVE_MONTHLY_AI_REQUIRED')
    commands = re.findall(rb'(?m)^ExecStart=(.+)$', dropin)
    expected = rb'/usr/bin/env CREDENTIALS_DIRECTORY=\S+ ASSISTANT_ENABLED=1 AI_ENABLED=0 /usr/bin/node --import tsx src/main\.ts'
    if len(commands) != 1 or not re.fullmatch(expected, commands[0]):
        raise m.InstallationError('ACTIVE_MONTHLY_AI_COMMAND_CHANGED')
    for key in (b'ASSISTANT_ENABLED', b'CLASSIFICATION_ENABLED'):
        if len(re.findall(rb'(?m)^Environment=' + key + rb'=1$', dropin)) != 1 or re.search(rb'(?m)^Environment=' + key + rb'=0$', dropin):
            raise m.InstallationError('ACTIVE_MONTHLY_AI_ENVIRONMENT_CHANGED')
    if not re.search(rb'(?m)^Environment=AI_ENABLED=0$', dropin):
        raise m.InstallationError('ACTIVE_MONTHLY_AI_ENVIRONMENT_CHANGED')


def restart_monthly_budget(settings, marker=None):
    """Use one durable cutover per project, including after a release rollback."""
    old = settings['monthly']
    if old['version'] in ('cashneuro-staging-monthly/2','cashneuro-staging-monthly/3'):
        return old
    marker = marker or BUDGET_RESTART
    project = settings['cost']['projectId']
    if settings.get('realm') != 'staging/finance' or not project.startswith('staging/') or (
            old.get('version'), old.get('limitRub')) != ('cashneuro-staging-monthly/1', '100'):
        raise m.InstallationError('ACTIVE_MONTHLY_AI_REQUIRED')
    try:
        info = marker.lstat()
    except FileNotFoundError:
        stamp = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        saved = {'projectId': project, 'activatedAt': old['activatedAt'], 'restartedAt': stamp}
        m.atomic_replace(marker, json.dumps(saved).encode(), 0o600)
    else:
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077 or info.st_nlink != 1 or info.st_size > 4096:
            raise m.InstallationError('MONTHLY_RESTART_MARKER_INVALID')
        saved = json.loads(marker.read_text())
        if saved.get('projectId') != project or saved.get('activatedAt') != old['activatedAt']:
            raise m.InstallationError('MONTHLY_RESTART_MARKER_INVALID')
    return {'version': 'cashneuro-staging-monthly/2', 'limitRub': '150',
            'activatedAt': old['activatedAt'], 'restartedAt': saved['restartedAt']}


def restore(backup):
    metadata = json.loads((backup / 'rollback.json').read_text())
    if metadata.get('assistantConfig'):
        previous = metadata['assistantConfig']
        m.atomic_replace(m.CONFIG, (backup / 'assistantConfig').read_bytes(), previous['mode'], previous['uid'], previous['gid'])
    if metadata.get('workerManaged'):
        if WORKER_UNIT.exists():
            m.run(['systemctl', 'daemon-reload'])
            m.run(['systemctl', 'stop', WORKER])
            if not metadata.get('workerWasEnabled'):
                m.run(['systemctl', 'disable', WORKER])
        for name, path in [('workerUnit', WORKER_UNIT), ('workerEnv', WORKER_ENV)]:
            previous = metadata[name]
            if previous is None:
                path.unlink(missing_ok=True)
            else:
                m.atomic_replace(path, (backup / name).read_bytes(), previous['mode'], previous['uid'], previous['gid'])
    if metadata.get('auxiliary'):
        for unit in AUX_UNITS:
            path = auxiliary_dropin(unit)
            previous = metadata['auxiliary'][unit]
            if previous is None:
                path.unlink(missing_ok=True)
            else:
                m.atomic_replace(path, (backup / unit).read_bytes(), previous['mode'], previous['uid'], previous['gid'])
    m.restore(backup)
    if metadata.get('auxiliary'):
        m.run(['systemctl', 'reset-failed', *AUX_UNITS])
        m.run(['systemctl', 'restart', *AUX_UNITS])
        check_auxiliary(control_settings()[1])
    if metadata.get('workerManaged') and metadata.get('workerWasActive'):
        m.run(['systemctl', 'start', WORKER])


def validate_admission_pair(previous, next_settings, fallback, installed_sha, tested_sha, monthly_budget=None):
    converting = monthly_budget == '100'
    if not converting and previous.get('monthly') != next_settings.get('monthly'):
        raise m.InstallationError('CLASSIFICATION_MONTHLY_AUTHORIZATION_REQUIRED')
    if converting:
        monthly = next_settings.get('monthly', {})
        if monthly.get('version') != 'cashneuro-staging-monthly/1' or monthly.get('limitRub') != '100' or set(monthly) != {'version', 'limitRub', 'activatedAt'} or fallback != previous:
            raise m.InstallationError('CLASSIFICATION_MONTHLY_AUTHORIZATION_CHANGED')
        expected = {**previous, 'sourceSha256': tested_sha, 'monthly': monthly}
        if next_settings != expected:
            raise m.InstallationError('CLASSIFICATION_MONTHLY_HISTORY_CHANGED')
    if next_settings.get('sourceSha256') != tested_sha or fallback.get('sourceSha256') != installed_sha or not converting and {**fallback, 'sourceSha256': tested_sha} != next_settings:
        raise m.InstallationError('CLASSIFICATION_ADMISSION_BINDING_CHANGED')
    for key in ['realm', 'apiKey', 'allowedEmails', 'modelMetadataSha256', 'tariffSource']:
        if previous.get(key) != next_settings.get(key):
            raise m.InstallationError('CLASSIFICATION_ADMISSION_AUTHORITY_CHANGED')
    old, new = previous['admission'], next_settings['admission']
    if any(old[key] != new[key] for key in ['stageCapAtoms', 'stageMaximumCalls']) or int(new['spentAtoms']) < int(old['spentAtoms']) or new['calls'] < old['calls'] or next_settings['maximumCalls'] > previous['maximumCalls']:
        raise m.InstallationError('CLASSIFICATION_ADMISSION_ACCOUNTING_CHANGED')
    if previous['cost']['projectId'] != next_settings['cost']['projectId'] or previous['cost']['price'] != next_settings['cost']['price']:
        raise m.InstallationError('CLASSIFICATION_ADMISSION_PROJECT_CHANGED')


def prepare_admission(args):
    # The helper prints only its closed public receipt. Keep stderr/private
    # exceptions out of the terminal while preserving a useful refusal code.
    with tempfile.TemporaryFile() as output:
        try:
            m.run(args, output=output, timeout=60)
        except m.InstallationError:
            output.seek(0)
            lines = output.read(32769)
            if len(lines) <= 32768:
                for line in reversed(lines.splitlines()):
                    try:
                        value = json.loads(line)
                    except (ValueError, UnicodeDecodeError):
                        continue
                    code = value.get('code') if isinstance(value, dict) else None
                    if isinstance(value, dict) and value.get('status') == 'STOP' and isinstance(code, str) and re.fullmatch(r'(CLASSIFICATION|ASSISTANT)_[A-Z0-9_]{1,75}', code):
                        raise m.InstallationError(code) from None
            raise
        output.seek(0)
        value = json.loads(output.read(32768))
        public = {key: value[key] for key in ['cases','evidenceSha256','paidCalls','sourceSha256','expiresAt','maximumCallsRemaining','operatingMode','monthlyLimitRub'] if key in value}
        print(json.dumps(public, ensure_ascii=False), flush=True)


def activate_ai(dropin):
    commands = re.findall(rb'(?m)^ExecStart=(.+)$', dropin)
    sections = re.findall(rb'(?m)^\[([^\]]+)\]$', dropin)
    if not sections or sections[-1] != b'Service' or len(commands) != 1 or not re.fullmatch(rb'/usr/bin/env CREDENTIALS_DIRECTORY=\S+ ASSISTANT_ENABLED=[01] AI_ENABLED=0 /usr/bin/node --import tsx src/main\.ts', commands[0]):
        raise m.InstallationError('AI_RESUME_DROPIN_CHANGED')
    value = re.sub(rb'(?m)^Environment=(?:ASSISTANT_ENABLED|CLASSIFICATION_ENABLED|AI_ENABLED)=[01]\n', b'', dropin)
    return value.replace(b'ASSISTANT_ENABLED=0', b'ASSISTANT_ENABLED=1').rstrip() + b'\nEnvironment=ASSISTANT_ENABLED=1\nEnvironment=CLASSIFICATION_ENABLED=1\nEnvironment=AI_ENABLED=0\n'


def reference_schema_ready(sql):
    if sql("SELECT to_regclass('public_reference.snapshot') IS NOT NULL") != 't':
        return False
    return sql("""SELECT to_regclass('public_reference.refresh') IS NOT NULL
              AND to_regclass('public_reference.backfill') IS NOT NULL
              AND (SELECT count(*)=3 FROM pg_attribute WHERE attrelid='public_reference.refresh'::regclass AND NOT attisdropped AND
               ((attname='program_blocked_urls' AND atttypid='text[]'::regtype) OR (attname IN ('program_usable_since','program_blocked_at') AND atttypid='timestamptz'::regtype)))
              AND EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public_reference.refresh'::regclass AND conname='program_guard_shape' AND convalidated)
              AND to_regprocedure('public_reference.request_history(text,date)') IS NOT NULL
              AND has_table_privilege('finance_api','public_reference.snapshot','SELECT')
              AND NOT has_table_privilege('finance_api','public_reference.snapshot','INSERT,UPDATE,DELETE')
              AND has_table_privilege('control_api','public_reference.snapshot','INSERT')
              AND has_table_privilege('control_api','public_reference.refresh','UPDATE')""") == 't'


def inspect_next_release(sha):
    """Read-only, complete check before skipping an already installed release."""
    if not re.fullmatch('[a-f0-9]{40}', sha):
        raise m.InstallationError('RELEASE_INVALID')
    config = settings()  # Validate the Staging realm before any action.
    release = m.BASE / 'backend-releases' / sha
    current = m.run(['systemctl', 'show', m.UNIT, '--property=WorkingDirectory', '--value']).decode().strip()
    if current != str(release / 'apps/api'):
        return False
    try:
        with urllib.request.urlopen('http://127.0.0.1:3000/health', timeout=5) as response:
            health = json.load(response)
        if health.get('status') != 'ok' or health.get('profile') != 'finance' or health.get('assistant') != 'cashneuro-assistant-workflow/7' or health.get('analyzerNext') != 'all-staging':
            return False
        caddy = json.loads(m.run(['caddy', 'adapt', '--config', m.CADDY, '--pretty']))
        if m.frontend_root(caddy) != str(release / 'apps/web/dist'):
            return False
        validate_manifest(json.loads((release / 'apps/web/dist/release.json').read_text()), sha, validate_origin(config['API_BASE_URL']))
        _, _, source_sql = m.docker_database()
        if not reference_schema_ready(source_sql):
            return False
        runpy.run_path(str(Path(__file__).with_name('statement-source-release.py')))['require_verified'](release, source_sql, m.InstallationError)
        return True
    except (OSError, ValueError, m.InstallationError):
        return False


def analyzer_all_dropin(value):
    """Only a server-side Staging selector; no key, allowlist or budget changes."""
    if re.search(rb'(?m)^ExecStart=.*CASHNEURO_ANALYZER_NEXT_ALL=', value):
        raise m.InstallationError('ANALYZER_NEXT_ENVIRONMENT_CHANGED')
    current = re.findall(rb'(?m)^Environment=CASHNEURO_ANALYZER_NEXT_ALL=([^\n]+)$', value)
    if any(v not in (b'0', b'1') for v in current):
        raise m.InstallationError('ANALYZER_NEXT_ENVIRONMENT_CHANGED')
    if current == [b'1']:
        return value
    value = re.sub(rb'(?m)^Environment=CASHNEURO_ANALYZER_NEXT_ALL=[01]\n?', b'', value)
    return value.rstrip() + b'\n[Service]\nEnvironment=CASHNEURO_ANALYZER_NEXT_ALL=1\n'


def verify_release_loader(release, expected_source_sha):
    """Check the installed copy with the same TypeScript loader as Finance API."""
    api = release / 'apps/api'
    resolve = '''
const {createRequire} = require('node:module');
const api = createRequire(process.argv[1]);
const tsx = createRequire(api.resolve('tsx/package.json'));
const esbuild = createRequire(tsx.resolve('esbuild/package.json'));
process.stdout.write(JSON.stringify([
  api.resolve('tsx'),
  esbuild.resolve('@esbuild/' + process.platform + '-' + process.arch + '/bin/esbuild')
]));
'''
    try:
        loader, binary = (Path(path).resolve(strict=True) for path in json.loads(
            m.run(['/usr/bin/node', '-e', resolve, api / 'package.json'])))
        if any(not path.is_relative_to(release) or not path.is_file() for path in (loader, binary)):
            raise ValueError('Runtime dependency outside release')
        # A pnpm store entry can be readable without its execute bits.
        # Repair only the native binary in the copied, root-owned release.
        binary.chmod(0o555)
        identity = json.loads(m.run(['/usr/bin/node', '--import', loader.as_uri(),
                                     api / 'src/assistant-staging-main.ts', '--prepare'], timeout=30))
        if identity['sourceSha256'] != expected_source_sha:
            raise ValueError('Runtime source identity changed')
    except (OSError, ValueError, TypeError, KeyError, m.InstallationError) as error:
        raise m.InstallationError('API_RUNTIME_PREFLIGHT_FAILED') from error


def ensure_native_execution_fence(source, sql):
    # Installed separately from activation. A partially changed cutoff cannot
    # be repinned, overwritten or guessed from a successful ADD COLUMN.
    checked = json.loads((source / 'packages/database/src/analyzer-semantic-outer-schema.json').read_text())
    if checked.get('version') != 'cashneuro-application-native-outer-schema/1' or checked.get('migration') != '0078_analyzer_semantic_outer_claim.sql':
        raise m.InstallationError('SEMANTIC_OUTER_SCHEMA_UNKNOWN')
    probe = '\n'.join(checked['ready'])
    if sql(probe) == 't':
        return
    if sql(checked['absent']) != 't':
        raise m.InstallationError('SEMANTIC_OUTER_SCHEMA_PARTIAL')
    ddl = (source / 'packages/database/migrations' / checked['migration']).read_text()
    sql('BEGIN;\n' + ddl + '\nCOMMIT;')
    if sql(probe) != 't':
        raise m.InstallationError('SEMANTIC_OUTER_SCHEMA_UNVERIFIED')


def ensure_structured_preview_retirement(source, sql):
    # Privacy retirement is required before this version may show a native
    # structured draft. Never complete a partial/unrecognized schema blindly.
    checked = json.loads((source / 'packages/database/src/recognition-structured-preview-schema.json').read_text())
    if checked.get('version') != 'cashneuro-recognition-structured-preview-retirement-schema/1' or checked.get('migration') != '0079_recognition_structured_preview_retirement.sql':
        raise m.InstallationError('STRUCTURED_PREVIEW_SCHEMA_UNKNOWN')
    probe = '\n'.join(checked['ready'])
    if sql(probe) == 't':
        return
    if sql(checked['absent']) != 't':
        raise m.InstallationError('STRUCTURED_PREVIEW_SCHEMA_PARTIAL')
    ddl = (source / 'packages/database/migrations' / checked['migration']).read_text()
    sql('BEGIN;\n' + ddl + '\nCOMMIT;')
    if sql(probe) != 't':
        raise m.InstallationError('STRUCTURED_PREVIEW_SCHEMA_UNVERIFIED')


def install(source, sha, enable_classification=False, evidence=None, tested_sha=None, keep_ai_paused=False, resume_ai=False, monthly_budget=None, preserve_active_ai=False, full_staging=False, restore_default_tariffs=False, analyzer_next_all=False, restart_monthly_ai_150=False, switch_analyzer_flash=False):
    if switch_analyzer_flash and (not full_staging or not preserve_active_ai or not analyzer_next_all or restart_monthly_ai_150):
        raise m.InstallationError("ANALYZER_FLASH_SWITCH_SCOPE_INVALID")
    if restart_monthly_ai_150 and not preserve_active_ai:
        raise m.InstallationError('ACTIVE_MONTHLY_AI_REQUIRED')
    if analyzer_next_all and not preserve_active_ai:
        raise m.InstallationError("ANALYZER_NEXT_REQUIRES_ACTIVE_AI")
    if restore_default_tariffs and not full_staging:
        raise m.InstallationError('TARIFF_RESTORE_REQUIRES_FULL_STAGING')
    if preserve_active_ai and (keep_ai_paused or resume_ai or enable_classification or evidence or tested_sha or monthly_budget is not None):
        raise m.InstallationError('ACTIVE_MONTHLY_AI_ARGUMENTS_CONFLICT')
    if monthly_budget is not None and (monthly_budget != '100' or not resume_ai):
        raise m.InstallationError('MONTHLY_AI_ARGUMENTS_INVALID')
    if resume_ai:
        if keep_ai_paused or enable_classification or not evidence or not tested_sha:
            raise m.InstallationError('AI_RESUME_ARGUMENTS_INVALID')
        enable_classification = True
    if keep_ai_paused and (enable_classification or evidence or tested_sha):
        raise m.InstallationError('PAUSED_AI_ARGUMENTS_CONFLICT')
    if bool(evidence) != bool(tested_sha) or evidence and (not enable_classification or not re.fullmatch('[a-f0-9]{64}', tested_sha)):
        raise m.InstallationError('CLASSIFICATION_EVIDENCE_ARGUMENTS_INVALID')
    print('Подготовка: проверяем релиз и резервную копию Staging.', flush=True)
    if not re.fullmatch('[a-f0-9]{40}', sha):
        raise m.InstallationError('RELEASE_INVALID')
    # Detect missing or changed migration/contract bytes before any backup,
    # prior migration or service operation. Repeat verification before DDL.
    schema = runpy.run_path(str(Path(__file__).with_name('statement-source-release.py')))
    schema['read_contract'](source, m.InstallationError)
    schema['auxiliary_probes'](source, m.InstallationError)
    config = settings()
    origin = validate_origin(config['API_BASE_URL'])
    validate_manifest(json.loads((source / 'apps/web/dist/release.json').read_text()), sha, origin)
    # The running API may be the previous workflow. Post-switch checks below
    # still require the candidate workflow; preflight checks liveness/profile.
    m.wait_health(False)
    current = Path(m.run(['systemctl', 'show', m.UNIT, '--property=WorkingDirectory', '--value']).decode().strip()).parents[1]
    if current.parent != m.BASE / 'backend-releases' or not re.fullmatch('[a-f0-9]{40}', current.name):
        raise m.InstallationError('INSTALLED_API_LAYOUT_CHANGED')
    private = m.CONFIG.lstat()
    if not stat.S_ISREG(private.st_mode) or private.st_uid != 0 or private.st_mode & 0o077:
        raise m.InstallationError('PRIVATE_CONFIGURATION_REQUIRED')
    original_settings = json.loads(m.CONFIG.read_text())
    binding = original_settings['sourceSha256']
    identity = json.loads(m.run(['/usr/bin/node', '--experimental-transform-types', source / 'apps/api/src/assistant-staging-main.ts', '--prepare']))
    if evidence and identity['sourceSha256'] != tested_sha:
        raise m.InstallationError('CLASSIFICATION_TESTED_RELEASE_CHANGED')
    if identity['sourceSha256'] != binding or preserve_active_ai:
        if not enable_classification and not keep_ai_paused and not preserve_active_ai:
            raise m.InstallationError('API_SOURCE_CHANGED_REQUIRES_SEPARATE_ADMISSION')
        installed = json.loads(m.run(['/usr/bin/node', '--experimental-transform-types', current / 'apps/api/src/assistant-staging-main.ts', '--prepare']))
        rebind_classification_settings(original_settings, installed['sourceSha256'], identity['sourceSha256'])
    rebound = rebind_classification_settings(original_settings, binding, identity['sourceSha256'])
    if switch_analyzer_flash:
        if current.name != '195272f64a1e59854dd3f1a74184a321dd8fd2a3' or 'analyzerPrimary' in original_settings or original_settings.get('monthly',{}).get('version') != 'cashneuro-staging-monthly/3':
            raise m.InstallationError('ANALYZER_FLASH_UNEXPECTED_BASE')
        # GET only. Never pass the key on argv, log the settings, or alter the
        # preceding authorization. Classifier continues to use its original cost and pin.
        js='import {inspectCloudTaskModel} from '+json.dumps((source/'apps/api/src/task-trial.ts').as_uri())+';import {flashModel,flashPrice} from '+json.dumps((source/'packages/analyzer/src/cloud-model-prices.ts').as_uri())+';import {readFileSync} from "node:fs";try{const key=JSON.parse(readFileSync(0,"utf8")).apiKey;const card=await inspectCloudTaskModel({apiKey:key},fetch,flashModel);console.log(JSON.stringify({version:"cashneuro-staging-model/1",model:flashModel,price:flashPrice,modelMetadataSha256:card.modelMetadataSha256}));}catch{console.error("ANALYZER_FLASH_CATALOG_DENIED_NO_DISPATCH");process.exitCode=2;}'
        primary=json.loads(m.run(['/usr/bin/node','--experimental-transform-types','--input-type=module','-e',js],data=json.dumps({'apiKey':original_settings['apiKey']}).encode(),timeout=30))
        rebound=switched_analyzer_profile(original_settings,rebound,primary)
        print(json.dumps({'preflight':'ANALYZER_MODEL_CARD_VERIFIED','analyzer':primary['model'],'classifier':'openai/gpt-oss-120b','price':primary['price'],'paidCalls':0}),flush=True)
    if (enable_classification and not evidence) or preserve_active_ai:
        # Explicit feature opt-in changes only source identity. No new key,
        # ceiling, accounting period, tariff or expiration is manufactured.
        validation = 'import {checkAssistantStagingSettings} from ' + json.dumps((source / 'apps/api/src/analyzer-assistant-settings.ts').as_uri()) + ';import {readFileSync} from "node:fs";checkAssistantStagingSettings(JSON.parse(readFileSync(0,"utf8")));'
        m.run(['/usr/bin/node', '--experimental-transform-types', '--input-type=module', '-e', validation], data=json.dumps(rebound).encode())
    original = m.CADDY.read_bytes()
    caddy_config = json.loads(m.run(['caddy', 'adapt', '--config', m.CADDY, '--pretty']))
    old_root = m.frontend_root(caddy_config)
    control_port, old_admin = None, None
    if full_staging:
        control_origin, control_port = control_settings()
        validate_manifest(json.loads((source / 'apps/admin/dist/release.json').read_text()), sha, control_origin, 'control')
        old_admin = m.frontend_root(caddy_config, 'admin.test.cashneuro.ru')
        if original.count(old_admin.encode()) != 1:
            raise m.InstallationError('ADMIN_FRONTEND_LAYOUT_CHANGED')
        check_auxiliary(control_port)
        for unit in AUX_UNITS:
            directory = Path(m.run(['systemctl', 'show', unit, '--property=WorkingDirectory', '--value']).decode().strip())
            if not directory.is_absolute() or not directory.is_relative_to(m.BASE) or not directory.resolve().is_relative_to(m.BASE):
                raise m.InstallationError('AUXILIARY_WORKING_DIRECTORY_CHANGED')

    if original.count(old_root.encode()) != 1:
        raise m.InstallationError('FRONTEND_LAYOUT_CHANGED')
    old_dropin = m.DROPIN.read_bytes()
    paused_dropin = pause_expired_ai(original_settings, old_dropin) if keep_ai_paused else None
    if preserve_active_ai:
        require_active_monthly_ai(original_settings, old_dropin)
        m.wait_health(True)
    if str(current).encode() not in old_dropin:
        raise m.InstallationError('INSTALLED_API_DROPIN_CHANGED')
    release = m.BASE / 'backend-releases' / sha
    if release.exists():
        raise m.InstallationError('RELEASE_ALREADY_EXISTS_REQUIRES_REVIEW')
    operator_maintenance('backup')
    backup = create_backup_directory(Path('/var/lib/cashneuro'), sha)
    # A failed renewal must not roll back to enabled but already expired keys.
    rollback_paused = pause_expired_ai(original_settings, old_dropin) if resume_ai and admission_expired(original_settings) else paused_dropin
    metadata = rollback_files(backup, enable_classification or keep_ai_paused or preserve_active_ai, bool(evidence), old_dropin, rollback_paused)
    services = m.run(['systemctl', 'list-units', '--all', '--plain', '--no-legend', '--type=service', 'cashneuro*import*']).decode().splitlines()
    existing = [line.split()[0] for line in services if len(line.split()) > 3 and line.split()[2] == 'active']
    metadata['workerManaged'] = not existing or existing == [WORKER]
    metadata['workerWasActive'] = WORKER in existing
    enabled = m.run(['systemctl', 'show', WORKER, '--property=UnitFileState', '--value']).decode().strip() if WORKER_UNIT.exists() else ''
    metadata['workerWasEnabled'] = enabled == 'enabled'
    if full_staging:
        metadata['auxiliary'] = {unit: snapshot(backup, unit, auxiliary_dropin(unit)) for unit in AUX_UNITS}
    m.private_write(backup / 'rollback.json', json.dumps(metadata).encode())
    container, owner, sql = m.docker_database()
    with os.fdopen(os.open(backup / 'database.dump', os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as stream:
        m.run(['docker', 'exec', container, 'pg_dump', '-U', owner, '-d', 'finance_staging', '-Fc'], output=stream, timeout=300)
        stream.flush()
        os.fsync(stream.fileno())
    if enable_classification:
        if sql("SELECT to_regclass('finance.classification_run') IS NOT NULL") == 'f':
            migration = (source / 'packages/database/migrations/0028_ai_classification.sql').read_text()
            sql('BEGIN;\n' + migration + '\nCOMMIT;')
        if sql("SELECT position('details' IN pg_get_constraintdef(oid))>0 FROM pg_constraint WHERE conrelid='finance.ingestion_row'::regclass AND conname='finite_source_evidence'") == 'f':
            sql('BEGIN;\n' + (source / 'packages/database/migrations/0029_bank_description.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='workspace' AND column_name='marketplace_catalog_initialized')") == 'f':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0030_marketplace_catalog.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT position('textEvidence' IN pg_get_constraintdef(oid))>0 FROM pg_constraint WHERE conrelid='finance.ingestion_row'::regclass AND conname='finite_source_evidence'") == 'f':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0031_merchant_source.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT to_regclass('finance.category_binding') IS NOT NULL") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0032_category_bindings.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='review_session' AND column_name='live_queue')") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0033_attention_queue.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT to_regclass('commerce.ai_pack') IS NOT NULL") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0034_commerce_catalog.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT to_regclass('identity.legal_event') IS NOT NULL") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0035_launch_legal.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT to_regclass('commerce.access_checkout') IS NOT NULL") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0036_access_checkout.sql').read_text() + '\nCOMMIT;')
    for probe, filename in (
        ("SELECT to_regprocedure('finance.record_budget_settings()') IS NOT NULL", '0037_budget_settings_history.sql'),
        ("SELECT coalesce(to_regprocedure('commerce.control_checkout_queue()'),to_regprocedure('commerce.control_checkout_queue(uuid)')) IS NOT NULL", '0038_admin_checkout_projection.sql'),
        ("SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='commerce.access_checkout'::regclass AND contype='c' AND position('application_id' IN pg_get_constraintdef(oid))>0 AND position('enroll' IN pg_get_constraintdef(oid))>0)", '0039_first_checkout_autorenewal.sql'),
        ("SELECT to_regclass('mail.request_cooldown') IS NOT NULL", '0040_mail_request_cooldown.sql'),
        ("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='assistant_profile' AND column_name='follows_device')", '0042_device_timezone.sql'),
        ("SELECT to_regprocedure('commerce.restore_legacy_analyzer_allowance(text)') IS NOT NULL", '0043_analyzer_allowance_restoration.sql'),
        ("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='counterparty' AND column_name='auto_rule_id')", '0044_counterparty_proposals.sql'),
        ("SELECT to_regclass('commerce.manual_allowance') IS NOT NULL", '0045_admin_operations.sql'),
        ("SELECT to_regclass('identity.account_deletion') IS NOT NULL", '0046_account_deletion.sql'),
        ("SELECT to_regclass('control.display_preferences') IS NOT NULL", '0047_admin_workspace.sql'),
        ("SELECT to_regclass('commerce.customer_allowance_override') IS NOT NULL", '0048_customer_allowance.sql'),
        ("SELECT to_regprocedure('commerce.extend_customer_allowance(text,timestamptz,timestamptz)') IS NOT NULL", '0049_manual_allowance_extension.sql'),
        ("SELECT to_regprocedure('commerce.yookassa_payment_target(uuid)') IS NOT NULL", '0050_yookassa_webhook.sql'),
        ("SELECT to_regclass('identity.signup_pending') IS NOT NULL", '0051_signup_trial.sql'),
        ("SELECT to_regprocedure('commerce.set_customer_purchased_units(text,bigint)') IS NOT NULL", '0052_allowance_lifecycle.sql'),
        ("SELECT to_regprocedure('commerce.interactive_checkouts_due()') IS NOT NULL", '0053_checkout_lifecycle.sql'),
        ("SELECT to_regclass('commerce.payment_card') IS NOT NULL", '0054_payment_cards.sql'),
        ("SELECT to_regclass('commerce.account_trial_activation') IS NOT NULL", '0055_periods_cards_trials.sql'),
        ("SELECT to_regclass('commerce.maintenance') IS NOT NULL", '0056_maintenance.sql'),
        ("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='workspace' AND column_name='bank_events_repaired')", '0057_bank_event_repair.sql'),
        ("SELECT to_regclass('finance.observation_peer_account') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='workspace' AND column_name='classifier_dictionary_initialized')", '0058_classifier_dictionary.sql'),
        ("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='category_binding' AND column_name='automatic')", '0059_category_continuity.sql'),
        ("SELECT to_regprocedure('control.analyzer_diagnostics(integer,boolean)') IS NOT NULL", '0060_analyzer_diagnostics.sql'),
        ("SELECT to_regprocedure('commerce.analyzer_project_admission(text,timestamp with time zone,timestamp with time zone)') IS NOT NULL", '0061_analyzer_dispatch_ownership.sql'),
        ("SELECT to_regprocedure('control.analyzer_diagnostic_dispatch_version()') IS NOT NULL", '0062_analyzer_diagnostic_dispatch_state.sql'),
        ("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='ingestion_file' AND column_name='statement_from')", '0063_import_statement_period.sql'),
        ("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='ingestion_file' AND column_name='statement_account_id')", '0064_import_statement_period_v2.sql'),
        ("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='finance' AND table_name='ingestion_file' AND column_name='statement_totals_status')", '0065_import_statement_totals.sql'),
        ("SELECT to_regclass('finance.obligation') IS NOT NULL", '0066_obligations.sql'),
        ("SELECT to_regclass('finance.obligation_settlement') IS NOT NULL", '0067_obligation_settlements.sql'),
        ("SELECT to_regprocedure('control.analyzer_diagnostic_summary_version()') IS NOT NULL", '0068_analyzer_diagnostic_summary.sql'),
        ("SELECT to_regclass('finance.analyzer_statement_dependency') IS NOT NULL", '0069_analyzer_statement_dependencies.sql'),
        ("""SELECT EXISTS (
             SELECT 1 FROM pg_attribute a WHERE a.attrelid='finance.analyzer_chat'::regclass
              AND a.attname='erasure_revision' AND NOT a.attisdropped AND a.attnotnull AND a.atttypid='bigint'::regtype
              AND NOT has_column_privilege('finance_api',a.attrelid,a.attnum,'UPDATE')
              AND NOT has_column_privilege('finance_api',a.attrelid,a.attnum,'INSERT'))
           AND EXISTS (
             SELECT 1 FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
              WHERE p.oid=to_regprocedure('finance.advance_analyzer_chat_erasure_revision()') AND p.prosecdef
               AND r.rolname='analyzer_erasure_writer' AND NOT (r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole
                OR r.rolinherit OR r.rolreplication OR r.rolbypassrls) AND NOT EXISTS (
                 SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
               AND NOT has_function_privilege('finance_api',p.oid,'EXECUTE'))
           AND 3=(SELECT count(*) FROM pg_trigger WHERE tgenabled IN ('O','A') AND NOT tgisinternal AND (
             (tgrelid='finance.analyzer_chat'::regclass AND tgname='fixed_erasure_revision' AND tgtype=23
               AND tgfoid=to_regprocedure('finance.guard_analyzer_chat_erasure_revision()')) OR
             (tgrelid='finance.analyzer_message'::regclass AND tgfoid=to_regprocedure('finance.advance_analyzer_chat_erasure_revision()')
               AND ((tgname='after_erased_messages' AND tgtype=8 AND tgoldtable='removed_analyzer_messages')
                OR (tgname='after_truncated_messages' AND tgtype=32)))))""", '0070_analyzer_chat_erasure.sql'),
        ("SELECT to_regprocedure('control.analyzer_recognition_diagnostics_version()') IS NOT NULL", '0071_analyzer_recognition_diagnostics.sql'),
        ("SELECT to_regprocedure('control.analyzer_cash_view_recorded(uuid,uuid,jsonb,jsonb,jsonb,jsonb)') IS NOT NULL", '0072_analyzer_recorded_cash_views.sql'),
        ("SELECT to_regclass('finance.analyzer_obligation_dependency') IS NOT NULL AND "
         "to_regprocedure('finance.assert_analyzer_planned_obligation_publication()') IS NOT NULL", '0073_analyzer_planned_obligation_dependencies.sql'),
        ("SELECT to_regclass('finance.payment_plan_series') IS NOT NULL AND "
         "to_regclass('finance.payment_plan_exception') IS NOT NULL", '0075_payment_plan.sql'),
        ("SELECT to_regclass('finance.payment_plan_family_segments') IS NOT NULL", '0076_payment_plan_lineage.sql'),
        ("""SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='finance.payment_plan_series'::regclass
            AND attname='split_day' AND atttypid='date'::regtype AND NOT attisdropped)""", '0077_payment_plan_split_floor.sql'),
    ):
        if sql(probe) != 't':
            sql('BEGIN;\n' + (source / 'packages/database/migrations' / filename).read_text() + '\nCOMMIT;')
    if sql("SELECT to_regclass('public_reference.snapshot') IS NOT NULL") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0081_public_reference_directory.sql').read_text() + '\nCOMMIT;')
    if sql("""SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public_reference.refresh'::regclass
              AND attname IN ('program_blocked_urls','program_blocked_at','program_usable_since') AND NOT attisdropped)""") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0082_public_program_withdrawal.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('finance.ingestion_file') AND conname='ingestion_named_bank_v1' AND convalidated)") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0083_named_statement_banks.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('finance.assistant_run') AND conname='assistant_versioned_calls_v1' AND convalidated)") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0084_financial_agent_runtime.sql').read_text() + '\nCOMMIT;')
    if sql("SELECT to_regprocedure('control.financial_agent_summary(integer)') IS NOT NULL") != 't':
        sql('BEGIN;\n' + (source / 'packages/database/migrations/0085_financial_agent_summary.sql').read_text() + '\nCOMMIT;')
    if not reference_schema_ready(sql):
        raise m.InstallationError('PUBLIC_REFERENCE_SCHEMA_UNVERIFIED')
    ensure_native_execution_fence(source, sql)
    ensure_structured_preview_retirement(source, sql)
    # No issuer, credential, signature or data enrollment is installed here.
    schema['ensure'](source, sql, m.InstallationError)
    # UPDATE_REQUIRED must not promote the same drift rejected by inspect_next_release.
    schema['require_verified'](source, sql, m.InstallationError)
    # 0041 is a data correction with an exact legacy-source predicate. Replaying
    # it is safe and also catches old snapshots written after a runtime rollback.
    allowance = (source / 'packages/database/migrations/0041_legacy_analyzer_allowance.sql').read_text()
    sql('BEGIN;\n' + allowance + '\nCOMMIT;')
    if restore_default_tariffs:
        sql('BEGIN;\n' + (source / 'infra/staging/restore-default-tariffs.sql').read_text() + '\nCOMMIT;')
    print('1/3: сохранены настройки отката и резервная копия тестовой БД; схема импорта проверена.', flush=True)
    shutil.copytree(source, release, symlinks=True)
    for directory, dirs, files in os.walk(release, followlinks=False):
        for name in ['.'] + dirs + files:
            path = Path(directory) / name
            if path.is_symlink():
                continue
            os.chown(path, 0, 0)
            os.chmod(path, stat.S_IMODE(path.stat().st_mode) & ~0o022 | (0o555 if path.is_dir() else 0o444))
    if sql("SELECT position('deepseek-ai/DeepSeek-V4.1-Flash-1214' IN pg_get_functiondef('control.analyzer_diagnostics(integer,boolean)'::regprocedure))>0")!='t':
        sql('BEGIN;\n'+(source/'packages/database/migrations/0086_analyzer_flash_diagnostic_label.sql').read_text()+'\nCOMMIT;')
    if sql("SELECT to_regprocedure('control.analyzer_review_detail(text,text,text,uuid)') IS NOT NULL")!='t':
        sql('BEGIN;\n'+(source/'packages/database/migrations/0087_analyzer_admin_review.sql').read_text()+'\nCOMMIT;')
    if sql("SELECT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='finance' AND table_name='analyzer_message' AND column_name='scenario_records')")!='t':
        sql('BEGIN;\n'+(source/'packages/database/migrations/0088_analyzer_scenario_records.sql').read_text()+'\nCOMMIT;')
    if sql("SELECT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='finance' AND table_name='analyzer_message' AND column_name='scenario_records' AND data_type='jsonb' AND is_nullable='YES' AND column_default IS NULL)")!='t':
        raise m.InstallationError('Неподдерживаемая схема записей расчётов. Остановка до переключения API.')
    if sql("SELECT to_regclass('finance.active_analyzer_chat') IS NOT NULL")!='t':
        sql('BEGIN;\n'+(source/'packages/database/migrations/0089_staging_diagnostic_chat_archive.sql').read_text()+'\nCOMMIT;')
    verify_release_loader(release, identity['sourceSha256'])
    print('Проверен запуск TypeScript в новом релизе.', flush=True)
    new_root = release / 'apps/web/dist'
    candidate = backup / 'Caddyfile.candidate'
    next_caddy = original.replace(old_root.encode(), str(new_root).encode())
    if old_admin:
        next_caddy = next_caddy.replace(old_admin.encode(), str(release / 'apps/admin/dist').encode())
    next_caddy, payment_webhook = configure_payment_webhook(next_caddy, config)
    gate = load_staging_gate()
    next_caddy = gate.configure(next_caddy)
    m.private_write(candidate, next_caddy)
    m.run(['caddy', 'validate', '--config', candidate, '--adapter', 'caddyfile'])
    rollback = 'sudo /usr/bin/python3 ' + shlex.quote(str(release / 'scripts/update-staging-release.py')) + ' --rollback ' + shlex.quote(str(backup))
    print('Откат: ' + rollback, flush=True)
    resume_blocker = None
    if evidence:
        print('Проверяем два сохранённых ответа и оплаченные квитанции; новых модельных запросов: 0.', flush=True)
        next_path, fallback_path = backup / 'assistantConfig.next', backup / 'assistantConfig.rollbackFresh'
        try:
            prepare_admission(['/usr/bin/node', '--experimental-transform-types', release / 'apps/api/src/classification-admit-main.ts', '--prepare-monthly-100' if monthly_budget else '--prepare', evidence, next_path, fallback_path, tested_sha, binding])
        except m.InstallationError as error:
            if not resume_ai or str(error) not in ('CLASSIFICATION_RECONCILIATION_REQUIRED', 'CLASSIFICATION_ORIGINAL_LIMIT_EXHAUSTED') or not rollback_paused:
                raise
            resume_blocker = str(error)
            keep_ai_paused, enable_classification, paused_dropin = True, False, rollback_paused
            print('ИИ пока не возобновлён: ' + resume_blocker + '. Интерфейс обновится отдельно; квитанции, резерв и лимит вызовов сохраняются.', flush=True)
        else:
            rebound = json.loads(next_path.read_text())
            fallback = json.loads(fallback_path.read_text())
            validate_admission_pair(original_settings, rebound, fallback, binding, tested_sha, monthly_budget)
            m.atomic_replace(backup / 'assistantConfig', fallback_path.read_bytes(), 0o600)
    print('2/3: подключение собранного интерфейса к API и проверка обработчика импорта.', flush=True)
    try:
        if switch_analyzer_flash:
            # Do not change model during an open/maybe-paid request. Stop staging
            # Finance before the final immutable reconciliation check, never settle
            # or delete incomplete records here. Existing restore() restarts old unit.
            marker=Path('/var/lib/cashneuro-agent-native/active-trial.json')
            if marker.exists() and json.loads(marker.read_text()).get('closed') is not True:
                raise m.InstallationError('ANALYZER_FLASH_ACTIVE_CAMPAIGN')
            m.run(['systemctl','stop',m.UNIT])
            if sql("SELECT current_database()='finance_staging' AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE state IN ('unknown','reserved')) AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_request WHERE state='pending')")!='t':
                raise m.InstallationError('ANALYZER_FLASH_RECONCILIATION_REQUIRED')
        new_dropin = (paused_dropin if keep_ai_paused else old_dropin).replace(str(current).encode(), str(release).encode())
        if keep_ai_paused or preserve_active_ai:
            if restart_monthly_ai_150:
                rebound = {**rebound, 'monthly': restart_monthly_budget(rebound)}
                m.run(['/usr/bin/node', '--experimental-transform-types', '--input-type=module', '-e', validation], data=json.dumps(rebound).encode())
            m.atomic_replace(m.CONFIG, json.dumps(rebound).encode(), 0o600)
            if keep_ai_paused:
                print('Срок допуска ИИ истёк. Обновляем интерфейс и расчёты с отключённой моделью; прежние квитанции, резерв и лимиты сохранены. Платных вызовов: 0.', flush=True)
            else:
                monthly = rebound['monthly']
                print('STAGING_AI_BUDGET ' + json.dumps({'limitRub': monthly['limitRub'],
                      'restartedAt': monthly.get('restartedAt'), 'paidCalls': 0}), flush=True)
        if enable_classification:
            new_dropin = activate_ai(new_dropin)
            m.atomic_replace(m.CONFIG, json.dumps(rebound).encode(), 0o600)
            if evidence:
                print('Категоризация: два сохранённых PASS приняты на проверенном runtime; повторных POST нет.', flush=True)
            else:
                print('Проверка категоризации: два платных запроса на синтетике в пределах прежнего лимита.', flush=True)
                m.run(['/usr/bin/node', '--experimental-transform-types', release / 'apps/api/src/classification-smoke-main.ts', '--live'], output=sys.stdout.buffer, timeout=180)
        if analyzer_next_all:
            new_dropin = analyzer_all_dropin(new_dropin)
        m.atomic_replace(m.DROPIN, new_dropin)
        if metadata['workerManaged']:
            # Copy only the scoped DB connection, never auth/KMS/AI credentials.
            worker_env = 'APP_ENV=staging\nAPI_PROFILE=finance\nDATABASE_URL=' + json.dumps(config['DATABASE_URL']) + '\n'
            m.atomic_replace(WORKER_ENV, worker_env.encode(), 0o600)
            m.atomic_replace(WORKER_UNIT, worker_unit(release).encode())
        if full_staging:
            for unit in AUX_UNITS:
                path = auxiliary_dropin(unit)
                path.parent.mkdir(parents=True, exist_ok=True)
                m.atomic_replace(path, ('[Service]\nSupplementaryGroups=cashneuro-staging-code\nWorkingDirectory=' + str(release / 'apps/api') + '\n').encode())
        m.run(['systemctl', 'daemon-reload'])
        m.run(['systemctl', 'restart', m.UNIT])
        wait_release_health(release, keep_ai_paused)
        if analyzer_next_all:
            with urllib.request.urlopen('http://127.0.0.1:3000/health', timeout=5) as response:
                health=json.load(response)
                if switch_analyzer_flash and (health.get('modelRoles')!={'analyzer':'deepseek-ai/DeepSeek-V4.1-Flash-1214','classifier':'openai/gpt-oss-120b'} or health.get('models',{}).get('weak')!='ready' or health.get('classifierReady') is not True):
                    raise m.InstallationError('ANALYZER_FLASH_HEALTH_DENIED')
                if health.get('analyzerNext') != 'all-staging':
                    raise m.InstallationError('ANALYZER_NEXT_HEALTH_CHANGED')
        if metadata['workerManaged']:
            m.run(['systemctl', 'enable', WORKER])
            m.run(['systemctl', 'restart', WORKER])
            time.sleep(2)
            if m.run(['systemctl', 'is-active', WORKER]).decode().strip() != 'active':
                raise m.InstallationError('IMPORT_WORKER_NOT_ACTIVE')
        if full_staging:
            m.run(['systemctl', 'restart', *AUX_UNITS])
            check_auxiliary(control_port, release)
        info = m.CADDY.stat()
        m.atomic_replace(m.CADDY, candidate.read_bytes(), stat.S_IMODE(info.st_mode), info.st_uid, info.st_gid)
        gate.install(release, m.private_write, m.run, m.atomic_replace)
        m.run(['systemctl', 'reload', 'caddy'])
        wait_release_health(release, keep_ai_paused)
        if analyzer_next_all:
            with urllib.request.urlopen('http://127.0.0.1:3000/health', timeout=5) as response:
                health=json.load(response)
                if switch_analyzer_flash and (health.get('modelRoles')!={'analyzer':'deepseek-ai/DeepSeek-V4.1-Flash-1214','classifier':'openai/gpt-oss-120b'} or health.get('models',{}).get('weak')!='ready' or health.get('classifierReady') is not True):
                    raise m.InstallationError('ANALYZER_FLASH_HEALTH_DENIED')
                if health.get('analyzerNext') != 'all-staging':
                    raise m.InstallationError('ANALYZER_NEXT_HEALTH_CHANGED')
        m.run(['/usr/bin/python3', str(release / 'scripts/sync-merchant-dictionary.py'), '--install', str(release)])
        if payment_webhook:
            check_payment_webhook()
        active_caddy = json.loads(m.run(['caddy', 'adapt', '--config', m.CADDY, '--pretty']))
        actual = m.frontend_root(active_caddy)
        if actual != str(new_root) or full_staging and m.frontend_root(active_caddy, 'admin.test.cashneuro.ru') != str(release / 'apps/admin/dist'):
            raise m.InstallationError('FRONTEND_SWITCH_FAILED')
    except Exception:
        print('Ошибка переключения. Возвращаем прежнюю конфигурацию.', flush=True)
        restore(backup)
        raise
    print('3/3: установлен подключённый интерфейс, API помощника и обработчик импорта.', flush=True)
    operator_maintenance('prune')
    print(json.dumps({'status': 'UPDATED', 'sha': sha, 'frontendMode': 'connected', 'apiOrigin': origin, 'assistantAdmission': 'blocked_reconciliation' if resume_blocker else 'paused_preserving_usage' if keep_ai_paused else 'monthly_active_preserved' if preserve_active_ai else 'monthly_100_rub' if rebound.get('monthly') else 'continued_with_prior_usage' if evidence else 'unchanged', **({'aiResumeBlocker':resume_blocker} if resume_blocker else {}), **({'paymentWebhook': WEBHOOK_URL} if payment_webhook else {}), 'paidCalls': 2 if enable_classification and not evidence else 0, **({'analyzerNextAudience':'all-staging'} if analyzer_next_all else {}), 'rollback': rollback}, ensure_ascii=False), flush=True)


def wait_release_health(release, keep_ai_paused):
    # /health deliberately omits `assistant` when no provider is loaded.
    # Requiring an enabled assistant here caused a healthy paused API to roll back.
    # Verify the selected release independently instead of weakening the enabled check.
    actual = m.run(['systemctl', 'show', m.UNIT, '--property=WorkingDirectory', '--value']).decode().strip()
    if actual != str(release / 'apps/api'):
        raise m.InstallationError('API_RELEASE_DIRECTORY_MISMATCH')
    m.wait_health(not keep_ai_paused, assistant_enabled=False if keep_ai_paused else None)



def acquire_install_lock(lock, timeout=60):
    deadline = time.monotonic() + timeout
    waited = False
    while True:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return waited
        except BlockingIOError as error:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise m.InstallationError('STAGING_INSTALL_LOCK_BUSY') from error
            if not waited:
                print(f'Блокировка занята другой операцией. Ждём до {timeout} секунд.', flush=True)
                waited = True
            time.sleep(min(2, remaining))

def main():
    if os.geteuid() != 0:
        raise m.InstallationError('ROOT_REQUIRED')
    parser = argparse.ArgumentParser()
    parser.add_argument('--inspect-next-release')
    parser.add_argument('--inspect-api-origin', action='store_true')
    parser.add_argument('--inspect-control-origin', action='store_true')
    parser.add_argument('--analyzer-next-all', action='store_true')
    parser.add_argument('--full-staging', action='store_true')
    parser.add_argument('--restore-default-tariffs', action='store_true')
    parser.add_argument('--source')
    parser.add_argument('--sha')
    parser.add_argument('--rollback')
    parser.add_argument('--enable-classification', action='store_true')
    parser.add_argument('--keep-ai-paused', action='store_true')
    parser.add_argument('--preserve-active-ai', action='store_true')
    parser.add_argument('--switch-analyzer-flash', action='store_true')
    parser.add_argument('--resume-ai', action='store_true')
    parser.add_argument('--monthly-ai-budget', choices=['100'])
    parser.add_argument('--restart-monthly-ai-150', action='store_true')
    parser.add_argument('--classification-evidence')
    parser.add_argument('--tested-runtime-sha')
    args = parser.parse_args()
    if args.inspect_next_release:
        ready = inspect_next_release(args.inspect_next_release)
        print(json.dumps({'status':'ALREADY_INSTALLED' if ready else 'UPDATE_REQUIRED','analyzerNext':'all-staging' if ready else 'unverified','paidCalls':0}))
        raise SystemExit(0 if ready else 3)
    if args.inspect_api_origin:
        print(validate_origin(settings()['API_BASE_URL']))
        return
    if args.inspect_control_origin:
        print(control_settings()[0])
        return
    lock = os.open(INSTALL_LOCK, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        waited = acquire_install_lock(lock)
        if args.rollback:
            restore(Path(args.rollback).resolve())
        elif args.source and args.sha:
            if (waited and args.analyzer_next_all and args.preserve_active_ai and not (
                    args.full_staging or args.restore_default_tariffs or args.enable_classification
                    or args.resume_ai or args.keep_ai_paused or args.monthly_ai_budget
                    or args.classification_evidence or args.tested_runtime_sha or args.restart_monthly_ai_150)
                    and inspect_next_release(args.sha)):
                print(json.dumps({'status':'ALREADY_INSTALLED','analyzerNext':'all-staging','paidCalls':0}))
                return
            install(Path(args.source).resolve(), args.sha, args.enable_classification, args.classification_evidence, args.tested_runtime_sha, args.keep_ai_paused, args.resume_ai, args.monthly_ai_budget, args.preserve_active_ai, args.full_staging, args.restore_default_tariffs, args.analyzer_next_all, args.restart_monthly_ai_150,args.switch_analyzer_flash)
        else:
            raise m.InstallationError('ARGUMENTS_REQUIRED')
    finally:
        os.close(lock)


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('Обновление остановлено: ' + (str(error) if isinstance(error, m.InstallationError) else type(error).__name__), file=sys.stderr)
        sys.exit(1)
