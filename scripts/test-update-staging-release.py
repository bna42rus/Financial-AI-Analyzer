from contextlib import redirect_stdout
import importlib.util
from datetime import datetime, timedelta, timezone
import ast
import inspect
import io
import json
import os
import re
import runpy
from pathlib import Path
import shutil
import subprocess
import stat
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, Mock, patch

spec = importlib.util.spec_from_file_location('update', Path(__file__).with_name('update-staging-release.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
gate = m.load_staging_gate()


class UpdateTests(unittest.TestCase):
    def test_existing_release_shortcut_requires_all_four_exact_catalogs(self):
        realdb=Path(__file__).resolve().parent.parent/'packages/database'
        origin='https://test.cashneuro.ru'
        sha='a'*40
        with tempfile.TemporaryDirectory() as directory:
            base=Path(directory);release=base/'backend-releases'/sha
            dist=release/'apps/web/dist';dist.mkdir(parents=True)
            (dist/'release.json').write_text(json.dumps({'schema':'cashneuro-web-build/1','revision':sha,'profile':'finance','mode':'connected','apiOrigin':origin}))
            src=release/'packages/database/src';src.mkdir(parents=True)
            mig=release/'packages/database/migrations';mig.mkdir()
            path=src/'statement-source-schema.json'
            shutil.copyfile(realdb/'src'/path.name,path)
            rows=json.loads(path.read_text())['schemas']
            for row in rows:shutil.copyfile(realdb/'migrations'/row['migration'],mig/row['migration'])
            for name in ('analyzer-semantic-outer-schema.json','recognition-structured-preview-schema.json'):
                payload=realdb/'src'/name;shutil.copyfile(payload,src/name)
                migration=json.loads(payload.read_text())['migration'];shutil.copyfile(realdb/'migrations'/migration,mig/migration)
            healthy={'status':'ok','profile':'finance','assistant':'cashneuro-assistant-workflow/7','analyzerNext':'all-staging'}
            complete='\n'.join([r['expectedFingerprint'] for r in rows]+['t']*4)
            # Old health/build checks deliberately remain positive in each
            # branch. Only exact catalog readiness may admit the shortcut.
            for response,expected,count in [
                (['t',complete],True,2),
                (['t',complete[:-1]+'f'],False,2),
                (['t',rows[0]['expectedFingerprint']],False,2),
                (['t',rows[0]['expectedFingerprint']+'\n'+'f'*64],False,2),
                (['f'],False,1)
            ]:
                sql=Mock(side_effect=['t','t']+response)
                with patch.object(m.m,'BASE',base), patch.object(m,'settings',return_value={'API_BASE_URL':origin}), patch.object(m.m,'run',side_effect=[str(release/'apps/api').encode(),b'{}']), patch.object(m.urllib.request,'urlopen',return_value=io.StringIO(json.dumps(healthy))), patch.object(m.m,'frontend_root',return_value=str(dist)), patch.object(m.m,'docker_database',return_value=('synthetic','postgres',sql)):
                    self.assertEqual(m.inspect_next_release(sha),expected)
                self.assertEqual(sql.call_count,count+2)
                if count==2:
                    probe=sql.call_args_list[3].args[0]
                    self.assertTrue(probe.startswith('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;'))
                    self.assertTrue(probe.endswith('COMMIT;'))
                    for row in rows:self.assertIn('\n'.join(row['fingerprintSql']),probe)

    def test_public_reference_schema_requires_tables_and_read_only_finance(self):
        for answers,expected in [(['f'],False),(['t','f'],False),(['t','t'],True)]:
            probe=Mock(side_effect=answers)
            self.assertEqual(m.reference_schema_ready(probe),expected)
            if len(answers)==2:
                self.assertIn("NOT has_table_privilege('finance_api'",probe.call_args.args[0])

    def test_missing_source_contract_stops_before_installer_actions(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(m,'settings') as settings, patch.object(m.m,'run') as command:
            with self.assertRaisesRegex(m.m.InstallationError,'STATEMENT_SOURCE_CONTRACT_UNREADABLE'):
                m.install(Path(directory),'a'*40)
            settings.assert_not_called()
            command.assert_not_called()

    def test_native_fence_installs_only_absent_then_verifies_without_activating_any_route(self):
        root=Path(__file__).resolve().parent.parent
        check=json.loads((root/'packages/database/src/analyzer-semantic-outer-schema.json').read_text())
        ready='\n'.join(check['ready']);absent=check['absent'];ddl='BEGIN;\n'+(root/'packages/database/migrations'/check['migration']).read_text()+'\nCOMMIT;'
        for responses,expected,err in [(['t'],[ready],None),(['f','t','','t'],[ready,absent,ddl,ready],None),
              (['f','f'],[ready,absent],'SEMANTIC_OUTER_SCHEMA_PARTIAL'),(['f','t','','f'],[ready,absent,ddl,ready],'SEMANTIC_OUTER_SCHEMA_UNVERIFIED')]:
            sql=Mock(side_effect=responses)
            if err:
                with self.assertRaisesRegex(m.m.InstallationError,err):m.ensure_native_execution_fence(root,sql)
            else:m.ensure_native_execution_fence(root,sql)
            self.assertEqual([x.args[0] for x in sql.call_args_list],expected)

    def test_explicit_150_rub_restart_reuses_the_original_cutover_after_rollback(self):
        old = {'realm': 'staging/finance', 'cost': {'projectId': 'staging/fixture'},
               'monthly': {'version': 'cashneuro-staging-monthly/1', 'limitRub': '100', 'activatedAt': '2026-11-02T13:00:00Z'}}
        before = json.dumps(old, sort_keys=True)
        with tempfile.TemporaryDirectory() as directory:
            marker = Path(directory) / 'restart.json'
            def write_private(path, data, mode):
                path.write_bytes(data)
                path.chmod(mode)
            with patch.object(m.m, 'atomic_replace', side_effect=write_private) as write:
                monthly = m.restart_monthly_budget(old, marker)
                self.assertEqual(monthly['limitRub'], '150')
                self.assertEqual(monthly['activatedAt'], old['monthly']['activatedAt'])
                observed = marker.stat()
                root_info = Mock(st_mode=observed.st_mode, st_uid=0, st_nlink=1, st_size=observed.st_size)
                with patch.object(Path, 'lstat', return_value=root_info):
                    self.assertEqual(m.restart_monthly_budget(old, marker), monthly)
                    with self.assertRaisesRegex(m.m.InstallationError, 'MARKER_INVALID'):
                        m.restart_monthly_budget({**old, 'cost': {'projectId': 'staging/else'}}, marker)
                self.assertEqual(m.restart_monthly_budget({**old, 'monthly': monthly}, marker), monthly)
                write.assert_called_once()
        self.assertEqual(json.dumps(old, sort_keys=True), before)

    def test_predeploy_only_recovers_confirmed_local_orphaned_locks(self):
        module = runpy.run_path(str(Path(__file__).with_name('inspect-staging-predeploy.py')))
        status = module['lock_status']
        now = datetime.fromisoformat('2026-12-02T07:00:00+00:00')
        value = {'pid': 381, 'hostname': 'staging-test', 'uid': 0, 'exclusive': True, 'time': '2026-12-02T06:40:00Z'}
        with patch.object(os, 'kill', side_effect=ProcessLookupError):
            orphan = status(value, 'staging-test', now)
            self.assertEqual(orphan['state'], 'orphanedLocal')
            foreign = status({**value, 'hostname': 'other-agent'}, 'staging-test', now)
            self.assertEqual(foreign['state'], 'foreign')
            self.assertEqual(status({**value, 'time': '2026-12-02T06:59:58Z'}, 'staging-test', now)['state'], 'recentLocal')
        with patch.object(os, 'kill', return_value=None):
            self.assertEqual(status(value, 'staging-test', now)['state'], 'running')
            self.assertEqual(status({**value, 'hostname': 'staging-test.example', 'uid': 1000}, 'staging-test', now)['state'], 'running')
        check = module['check_staging_repositories']
        repositories = {'staging': {'test': 'database'}, 'staging-deletion-journal': {'test': 'journal'}}
        remove = Mock()
        with redirect_stdout(io.StringIO()), patch.dict(check.__globals__, {
            'inspect_locks': Mock(side_effect=[{}, {'a': orphan}, {'a': orphan}]), 'lock_ids': lambda _env: set(), 'restic': remove,
        }):
            check(repositories, True)
        remove.assert_called_once_with(repositories['staging-deletion-journal'], 'unlock')
        for responses in ([{'a': orphan}, {'b': foreign}], [{}, {'a': orphan}, {'b': orphan}]):
            remove.reset_mock()
            with redirect_stdout(io.StringIO()), patch.dict(check.__globals__, {
                'inspect_locks': Mock(side_effect=responses), 'restic': remove,
            }):
                with self.assertRaises(module['RepositoryGateError']):
                    check(repositories, True)
            remove.assert_not_called()

    def test_predeploy_expired_shared_cleanup_is_limited_to_staging_deletion_journal(self):
        module = runpy.run_path(str(Path(__file__).with_name('inspect-staging-predeploy.py')))
        check = module['check_staging_repositories']
        repositories = {'staging': {'test': 'database'}, 'staging-deletion-journal': {'test': 'journal'}}
        now = datetime.fromisoformat('2026-12-02T07:05:00+00:00')
        # Restic's authenticated JSON omits uid and gid when both are zero.
        root_locks = [{'time': (now - timedelta(seconds=age)).isoformat(), 'exclusive': False,
                       'hostname': 'previous-host', 'username': 'root', 'pid': 381 + i}
                      for i, age in enumerate((11866, 28711, 26783))]
        observed = {str(i): module['lock_status'](lock, 'staging-test', now) for i, lock in enumerate(root_locks)}
        self.assertEqual([lock['state'] for lock in observed.values()], ['foreign'] * 3)
        with patch.object(os, 'kill', return_value=None):
            self.assertEqual(module['lock_status'](root_locks[0], 'previous-host', now)['state'], 'running')
        with self.assertRaisesRegex(module['RepositoryGateError'], 'RESTIC_LOCK_UID_INVALID'):
            module['lock_status']({**root_locks[0], 'uid': None}, 'staging-test', now)
        remove = Mock()
        with redirect_stdout(io.StringIO()) as output, patch.dict(check.__globals__, {
            'inspect_locks': Mock(side_effect=[{}, observed, observed]), 'lock_ids': lambda _env: set(), 'restic': remove,
        }):
            check(repositories, True, expired_shared_journal=True)
        remove.assert_called_once_with(repositories['staging-deletion-journal'], 'unlock')
        self.assertIn('"expiredSharedLocksCleared": 3', output.getvalue())
        blocked_cases = [[observed, {}], [{}, observed, {'new': observed['0']}]]
        for change in ({'ageSeconds': 1800}, {'exclusive': True}, {'state': 'running'}):
            blocked_cases.append([{}, {'a': {**observed['0'], **change}}])
        for responses in blocked_cases:
            remove.reset_mock()
            with redirect_stdout(io.StringIO()), patch.dict(check.__globals__, {
                'inspect_locks': Mock(side_effect=responses), 'restic': remove,
            }):
                with self.assertRaises(module['RepositoryGateError']):
                    check(repositories, True, expired_shared_journal=True)
            remove.assert_not_called()

    def test_predeploy_failure_keeps_safe_operator_details_and_stops_before_release(self):
        path = Path(__file__).with_name('inspect-staging-predeploy.py')
        diagnostics = runpy.run_path(str(path))
        stdout = b'{"step":"backup-upload","archiveBytes":100,"private":"SECRET_STDOUT"}\n{"step":"STOP","code":"COMMAND_FAILED_1"}\n'
        result = subprocess.CompletedProcess([], 1, stdout, b'SECRET_STDERR')
        op = Mock(spec=Path)
        op.stat.return_value = os.stat_result((0o100755, 0, 0, 1, 0, 0, 0, 0, 0, 0))
        with patch.object(subprocess, 'run', return_value=result) as backup:
            data = diagnostics['run_backup'](Path('/usr/local/bin/cashneuro-ops'))
            backup.assert_called_once_with(['/usr/local/bin/cashneuro-ops', 'backup', 'staging', '--kind', 'predeploy', '--deployment-lock-held'],
                                          capture_output=True, timeout=3600)
        self.assertEqual(data, {'code': 'COMMAND_FAILED_1', 'exit': 1, 'lastStep': 'backup-upload', 'repositoryPurpose': None})
        output = io.StringIO()
        with patch.object(m, 'OPERATOR_TOOL', op), patch.object(m.runpy, 'run_path', return_value={
            'run_backup': lambda _op: data, 'report': lambda: {'paidCalls': 0}}), redirect_stdout(output):
            with self.assertRaisesRegex(m.m.InstallationError, 'STAGING_PREDEPLOY_BACKUP_FAILED:COMMAND_FAILED_1'):
                m.operator_maintenance('backup')
        self.assertIn('PREDEPLOY_BACKUP_FAILURE', output.getvalue())
        self.assertIn('PREDEPLOY_DIAGNOSTIC', output.getvalue())
        self.assertNotIn('SECRET_', output.getvalue())
        self.assertEqual(diagnostics['backup_failure'](None, b'error: unrecognized arguments: --deployment-lock-held', 2)['code'],
                         'OPERATOR_CLI_ARGUMENT_UNSUPPORTED')

    def test_release_loader_repairs_the_copied_binary_and_runs_before_switch(self):
        source_sha = 'd' * 64
        with tempfile.TemporaryDirectory() as directory:
            release = Path(directory) / 'release'
            release.mkdir()
            loader = release / 'loader.mjs'
            loader.touch()
            original = Path(directory) / 'store-esbuild'
            original.touch()
            original.chmod(0o644)
            binary = release / 'esbuild'
            shutil.copy2(original, binary)

            def run(args, **kwargs):
                if args[1] == '-e':
                    return json.dumps([str(loader), str(binary)]).encode()
                self.assertEqual(args[1:3], ['--import', loader.as_uri()])
                self.assertEqual(stat.S_IMODE(binary.stat().st_mode), 0o555)
                return json.dumps({'sourceSha256': source_sha}).encode()

            with patch.object(m.m, 'run', side_effect=run):
                m.verify_release_loader(release, source_sha)
                self.assertEqual(stat.S_IMODE(original.stat().st_mode), 0o644)
                with self.assertRaisesRegex(m.m.InstallationError, 'API_RUNTIME_PREFLIGHT_FAILED'):
                    m.verify_release_loader(release, 'e' * 64)
            with patch.object(m.m, 'run', return_value=json.dumps([str(loader), str(original)]).encode()):
                with self.assertRaisesRegex(m.m.InstallationError, 'API_RUNTIME_PREFLIGHT_FAILED'):
                    m.verify_release_loader(release, source_sha)
            self.assertEqual(stat.S_IMODE(original.stat().st_mode), 0o644)
        install = inspect.getsource(m.install)
        self.assertLess(install.index('verify_release_loader('), install.index('m.atomic_replace(m.DROPIN'))

    def test_update_waits_for_a_contended_install_lock_without_replacing_it(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'install.lock'
            with path.open('ab') as held, path.open('ab') as waiting:
                m.fcntl.flock(held, m.fcntl.LOCK_EX | m.fcntl.LOCK_NB)
                with self.assertRaisesRegex(m.m.InstallationError, 'STAGING_INSTALL_LOCK_BUSY'):
                    m.acquire_install_lock(waiting, timeout=0)
                output=io.StringIO()
                with patch.object(m.time,'sleep',side_effect=lambda _secs:m.fcntl.flock(held,m.fcntl.LOCK_UN)), redirect_stdout(output):
                    self.assertTrue(m.acquire_install_lock(waiting))
                self.assertIn('Ждём',output.getvalue())
                with self.assertRaises(BlockingIOError):
                    m.fcntl.flock(held, m.fcntl.LOCK_EX | m.fcntl.LOCK_NB)
                m.fcntl.flock(waiting, m.fcntl.LOCK_UN)
                self.assertFalse(m.acquire_install_lock(held))

    def test_identical_connected_release_completed_during_the_wait_is_not_installed_twice(self):
        sha='a'*40
        argv=['update','--source','/unused','--sha',sha,'--preserve-active-ai','--analyzer-next-all']
        with tempfile.TemporaryDirectory() as directory:
            lock=Path(directory)/'install.lock'
            with patch.object(m,'INSTALL_LOCK',lock), patch.object(m.os,'geteuid',return_value=0), patch.object(m.sys,'argv',argv), patch.object(m,'acquire_install_lock',return_value=True), patch.object(m,'inspect_next_release',return_value=True) as inspect_release, patch.object(m,'install') as install, redirect_stdout(io.StringIO()) as output:
                m.main()
            inspect_release.assert_called_once_with(sha)
            install.assert_not_called()
            self.assertEqual(json.loads(output.getvalue())['status'],'ALREADY_INSTALLED')

    def test_repeat_requires_matching_api_frontend_and_enabled_health(self):
        with tempfile.TemporaryDirectory() as directory:
            base=Path(directory);sha='b'*40;release=base/'backend-releases'/sha
            (release/'apps/web/dist').mkdir(parents=True)
            (release/'apps/web/dist/release.json').write_text(json.dumps({'schema':'cashneuro-web-build/1','revision':sha,'profile':'finance','mode':'connected','apiOrigin':'https://test.cashneuro.ru'}))
            def run(args,**kw):
                return str(release/'apps/api').encode() if args[0]=='systemctl' else b'{}'
            health={'status':'ok','profile':'finance','assistant':'cashneuro-assistant-workflow/7','analyzerNext':'all-staging'}
            with patch.object(m.m,'BASE',base),patch.object(m,'settings',return_value={'API_BASE_URL':'https://test.cashneuro.ru'}),patch.object(m.m,'run',side_effect=run),patch.object(m.m,'frontend_root',return_value=str(release/'apps/web/dist')),patch.object(m.urllib.request,'urlopen',side_effect=lambda *a,**kw:io.BytesIO(json.dumps(health).encode())):
                # Previous successful fixture explicitly models the now
                # mandatory source catalogs too; no actual Docker call.
                with patch.object(m.m,'docker_database',return_value=('synthetic','postgres',Mock(return_value='t'))), patch.object(m.runpy,'run_path',return_value={'require_verified':Mock()}):
                    self.assertTrue(m.inspect_next_release(sha))
                health['analyzerNext']='off';self.assertFalse(m.inspect_next_release(sha))
                health['analyzerNext']='all-staging'
                (release/'apps/web/dist/release.json').write_text('{}');self.assertFalse(m.inspect_next_release(sha))

    def test_all_staging_selector_is_explicit_idempotent_and_leaves_admission_untouched(self):
        value = b'[Service]\nExecStart=/usr/bin/node --import tsx src/main.ts\nEnvironment=ASSISTANT_ENABLED=1\n'
        configured = m.analyzer_all_dropin(value)
        self.assertIn(value.rstrip(), configured)
        self.assertEqual(configured.count(b'Environment=CASHNEURO_ANALYZER_NEXT_ALL=1'), 1)
        self.assertEqual(m.analyzer_all_dropin(configured), configured)
        with self.assertRaisesRegex(m.m.InstallationError, 'ANALYZER_NEXT_REQUIRES_ACTIVE_AI'):
            m.install(Path('/not-touched'), 'a'*40, analyzer_next_all=True)
        with self.assertRaises(m.m.InstallationError):
            m.analyzer_all_dropin(b'[Service]\nExecStart=/usr/bin/env CASHNEURO_ANALYZER_NEXT_ALL=0 node main.ts\n')

    def test_monthly_mode_requires_explicit_100_rub_authorization_and_cannot_reset_history(self):
        before = {'realm':'staging/finance','apiKey':'synthetic','allowedEmails':['owner@example.test'],
                  'sourceSha256':'a'*64,'modelMetadataSha256':'b'*64,'tariffSource':'fixed',
                  'admission':{'stageCapAtoms':'10000000000','stageMaximumCalls':70,'spentAtoms':'12000000','calls':58},
                  'maximumCalls':12,'expiresAt':'2026-11-02T13:34:00Z',
                  'cost':{'projectId':'staging/test','price':{'synthetic':True}}}
        monthly = {'version':'cashneuro-staging-monthly/1','limitRub':'100','activatedAt':'2026-11-01T14:00:00Z'}
        after = {**before,'sourceSha256':'d'*64,'monthly':monthly}
        m.validate_admission_pair(before,after,before,'a'*64,'d'*64,'100')
        with self.assertRaisesRegex(m.m.InstallationError,'MONTHLY_AUTHORIZATION_REQUIRED'):
            m.validate_admission_pair(before,after,{**after,'sourceSha256':'a'*64},'a'*64,'d'*64)
        for key in ['calls','spentAtoms']:
            changed = {**after,'admission':{**after['admission'],key:0 if key=='calls' else '0'}}
            with self.assertRaisesRegex(m.m.InstallationError,'MONTHLY_HISTORY_CHANGED'):
                m.validate_admission_pair(before,changed,before,'a'*64,'d'*64,'100')
        with self.assertRaisesRegex(m.m.InstallationError,'MONTHLY_AUTHORIZATION_CHANGED'):
            m.validate_admission_pair(before,{**after,'monthly':{**monthly,'limitRub':'101'}},before,'a'*64,'d'*64,'100')
        self.assertFalse(m.admission_expired(after,datetime(2028,1,1,tzinfo=timezone.utc)))

    def test_active_monthly_preservation_refuses_pause_or_unexpected_service_without_paid_calls(self):
        original = {'monthly': {'version':'cashneuro-staging-monthly/1', 'limitRub':'100', 'activatedAt':'2026-11-02T13:00:00Z'}}
        command = b'[Service]\nEnvironment=ASSISTANT_ENABLED=1\nExecStart=/usr/bin/env CREDENTIALS_DIRECTORY=/run/private ASSISTANT_ENABLED=1 AI_ENABLED=0 /usr/bin/node --import tsx src/main.ts\nEnvironment=CLASSIFICATION_ENABLED=1\nEnvironment=AI_ENABLED=0\n'
        m.require_active_monthly_ai(original, command)
        with self.assertRaisesRegex(m.m.InstallationError, 'ACTIVE_MONTHLY_AI_REQUIRED'):
            m.require_active_monthly_ai({'expiresAt':'2026-10-30T00:00:00Z'}, command)
        for bad in [command.replace(b'CLASSIFICATION_ENABLED=1',b'CLASSIFICATION_ENABLED=0'), command.replace(b'ASSISTANT_ENABLED=1 AI_ENABLED=0',b'ASSISTANT_ENABLED=0 AI_ENABLED=0')]:
            with self.assertRaises(m.m.InstallationError):
                m.require_active_monthly_ai(original, bad)
        for kw in [dict(keep_ai_paused=True),dict(enable_classification=True),dict(resume_ai=True),dict(monthly_budget='100')]:
            with self.assertRaisesRegex(m.m.InstallationError, 'ACTIVE_MONTHLY_AI_ARGUMENTS_CONFLICT'):
                m.install(Path('/not-touched'),'a'*40,preserve_active_ai=True,**kw)

    def test_paused_rollback_uses_real_snapshot_files_without_recreating_an_existing_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            paths = {name: root/name for name in ['caddy','dropin','workerUnit','workerEnv','assistantConfig']}
            original = b'[Service]\nExecStart=/usr/bin/env CREDENTIALS_DIRECTORY=/run/private ASSISTANT_ENABLED=1 AI_ENABLED=0 /usr/bin/node --import tsx src/main.ts\n'
            settings = {'expiresAt':'2000-01-01T00:00:00Z','sourceSha256':'a'*64,'admission':{'calls':69,'stageMaximumCalls':70},'cost':{'reservedAtoms':'2328657920'}}
            contents = {'caddy':b'synthetic caddy','dropin':original,'workerUnit':b'synthetic worker','workerEnv':b'synthetic env','assistantConfig':json.dumps(settings).encode()}
            for name,path in paths.items():
                path.write_bytes(contents[name])
            backup = m.create_backup_directory(root,'a'*40)
            paused = m.pause_expired_ai(settings,original)
            with patch.object(m.m,'CADDY',paths['caddy']), patch.object(m.m,'DROPIN',paths['dropin']), patch.object(m.m,'CONFIG',paths['assistantConfig']), patch.object(m,'WORKER_UNIT',paths['workerUnit']), patch.object(m,'WORKER_ENV',paths['workerEnv']), patch.object(m.m,'run',side_effect=AssertionError('No service or paid call in preparation')):
                metadata = m.rollback_files(backup,True,False,original,paused)
            self.assertTrue(metadata['expiredAiPaused'])
            self.assertEqual((backup/'dropin').read_bytes(),paused)
            self.assertEqual((backup/'dropin.original').read_bytes(),original)
            self.assertEqual((backup/'assistantConfig').read_bytes(),contents['assistantConfig'])
            for name,path in paths.items():
                self.assertEqual(path.read_bytes(),contents[name],name+' must stay unchanged')
            for path in backup.iterdir():
                self.assertEqual(stat.S_IMODE(path.stat().st_mode),0o600)
            self.assertEqual(stat.S_IMODE(backup.stat().st_mode),0o700)
            self.assertFalse(list(backup.glob('*.assistant-*')))

    def test_repeated_preparation_keeps_existing_backups_and_allocates_a_private_new_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            first = m.create_backup_directory(root,'b'*40)
            (first/'original').write_bytes(b'keep this backup')
            second = m.create_backup_directory(root,'b'*40)
            self.assertNotEqual(first,second)
            self.assertEqual((first/'original').read_bytes(),b'keep this backup')
            self.assertEqual(stat.S_IMODE(second.stat().st_mode),0o700)
            self.assertEqual(list(second.iterdir()),[])

    def test_expired_ai_pause_disables_explicit_exec_environment_without_renewing_the_private_settings(self):
        previous = {'expiresAt':'2026-10-30T15:25:53.579Z','sourceSha256':'a'*64,'admission':{'calls':69,'stageMaximumCalls':70},'cost':{'projectId':'staging/original'}}
        original = json.loads(json.dumps(previous))
        command = b'[Service]\nWorkingDirectory=/srv/test/apps/api\nEnvironment=ASSISTANT_ENABLED=1\nExecStart=\nExecStart=/usr/bin/env CREDENTIALS_DIRECTORY=/run/private ASSISTANT_ENABLED=1 AI_ENABLED=0 /usr/bin/node --import tsx src/main.ts\n'
        result = m.pause_expired_ai(previous,command,datetime(2026,10,31,tzinfo=timezone.utc))
        self.assertIn(b'CREDENTIALS_DIRECTORY=/run/private ASSISTANT_ENABLED=0 AI_ENABLED=0',result)
        self.assertIn(b'Environment=CLASSIFICATION_ENABLED=0',result)
        self.assertNotIn(b'ASSISTANT_ENABLED=1',result)
        self.assertEqual(previous,original)
        self.assertNotIn(b'ASSISTANT_ENABLED=1',m.pause_expired_ai(previous,result,datetime(2026,10,31,tzinfo=timezone.utc)))
        self.assertIn(b'WorkingDirectory=/srv/test/apps/api',result)
        with self.assertRaises(m.m.InstallationError):
            m.pause_expired_ai(previous,command,datetime(2026,10,29,tzinfo=timezone.utc))
        for settings in [{}, {'expiresAt':'not a timestamp'}, {'expiresAt':'2026-10-30T00:00:00'}]:
            with self.assertRaises(m.m.InstallationError):
                m.pause_expired_ai(settings,command,datetime(2026,10,31,tzinfo=timezone.utc))
        with self.assertRaises(m.m.InstallationError):
            m.pause_expired_ai(previous,b'ExecStart=unexpected',datetime(2026,10,31,tzinfo=timezone.utc))

    def test_paused_install_cannot_combine_with_a_paid_probe_or_evidence_renewal(self):
        for enable,evidence,tested in [(True,None,None),(False,'archive',None),(False,None,'a'*64)]:
            with self.assertRaisesRegex(m.m.InstallationError,'PAUSED_AI_ARGUMENTS_CONFLICT'):
                m.install(Path('/does-not-exist'),'a'*40,enable,evidence,tested,True)

    def test_upgrade_verifies_candidate_directory_and_health_for_the_selected_ai_mode(self):
        release=Path('/srv/cashneuro/staging/backend-releases')/('c'*40)
        for paused,payload in [(True,{'status':'ok','profile':'finance'}),(False,{'status':'ok','profile':'finance','assistant':'cashneuro-assistant-workflow/7'})]:
            with patch.object(m.m,'run',return_value=str(release/'apps/api').encode()), patch.object(m.m.urllib.request,'urlopen',side_effect=lambda *a,**k:io.BytesIO(json.dumps(payload).encode())), patch.object(m.m.time,'sleep',side_effect=AssertionError('Healthy API must pass immediately')):
                m.wait_release_health(release,paused)
        with patch.object(m.m,'run',return_value=b'/srv/previous/apps/api'), patch.object(m.m,'wait_health') as health:
            with self.assertRaisesRegex(m.m.InstallationError,'API_RELEASE_DIRECTORY_MISMATCH'):
                m.wait_release_health(release,True)
            health.assert_not_called()

    def test_paused_api_is_not_required_to_load_the_assistant_and_enabled_health_stays_strict(self):
        for payload,enabled,paused in [({'status':'ok','profile':'finance'},False,True),({'status':'ok','profile':'finance','assistant':'cashneuro-assistant-workflow/6'},False,False),({'status':'ok','profile':'finance','assistant':'cashneuro-assistant-workflow/7'},True,False),({'status':'ok','profile':'control'},False,False),({'status':'error','profile':'finance'},False,False)]:
            with patch.object(m.m.urllib.request,'urlopen',side_effect=lambda *a,**k:io.BytesIO(json.dumps(payload).encode())):
                self.assertEqual(m.m.health(True),enabled)
                self.assertEqual(m.m.health(False,assistant_enabled=False),paused)
        function=ast.parse(inspect.getsource(m.install)).body[0]
        checks=[n for n in ast.walk(function) if isinstance(n,ast.Call) and isinstance(n.func,ast.Name) and n.func.id=='wait_release_health']
        self.assertEqual(len(checks),2)
        self.assertTrue(all(isinstance(c.args[1],ast.Name) and c.args[1].id=='keep_ai_paused' for c in checks))

    def test_admission_refusal_keeps_its_public_code_without_printing_private_output(self):
        for code in ['CLASSIFICATION_RECONCILIATION_REQUIRED','CLASSIFICATION_ORIGINAL_LIMIT_EXHAUSTED']:
            def refuse(args,**kw):
                kw['output'].write(json.dumps({'status':'STOP','code':code}).encode())
                raise m.m.InstallationError('COMMAND_FAILED:node')
            with patch.object(m.m,'run',side_effect=refuse):
                with self.assertRaisesRegex(m.m.InstallationError,code):
                    m.prepare_admission(['synthetic-helper'])
        def private_failure(args,**kw):
            kw['output'].write(b'private non-JSON provider response')
            raise m.m.InstallationError('COMMAND_FAILED:node')
        with patch.object(m.m,'run',side_effect=private_failure):
            with self.assertRaisesRegex(m.m.InstallationError,'COMMAND_FAILED:node'):
                m.prepare_admission(['synthetic-helper'])

    def test_resume_removes_old_pause_flags_and_does_not_duplicate_conflicting_environment(self):
        old=b'[Service]\nWorkingDirectory=/srv/test/apps/api\nEnvironment=ASSISTANT_ENABLED=0\nExecStart=\nExecStart=/usr/bin/env CREDENTIALS_DIRECTORY=/run/private ASSISTANT_ENABLED=0 AI_ENABLED=0 /usr/bin/node --import tsx src/main.ts\nEnvironment=CLASSIFICATION_ENABLED=0\n'
        active=m.activate_ai(m.pause_expired_ai({'expiresAt':'2000-01-01T00:00:00Z'},old))
        self.assertNotIn(b'ASSISTANT_ENABLED=0',active)
        self.assertNotIn(b'CLASSIFICATION_ENABLED=0',active)
        self.assertIn(b'WorkingDirectory=/srv/test/apps/api',active)
        self.assertEqual(active.count(b'Environment=CLASSIFICATION_ENABLED=1'),1)
        self.assertEqual(m.activate_ai(active),active)
        with self.assertRaisesRegex(m.m.InstallationError,'AI_RESUME_DROPIN_CHANGED'):
            m.activate_ai(b'ExecStart=unexpected')

    def test_payment_webhook_config_is_exact_scoped_and_idempotent(self):
        existing = b'test.cashneuro.ru {\n    basic_auth {\n        owner synthetic\n    }\n}\n'
        config = {'YOOKASSA_ACCESS_TEST_ENABLED': '1', 'PORT': '3000'}
        candidate, enabled = m.configure_payment_webhook(existing, config)
        self.assertTrue(enabled)
        self.assertTrue(candidate.startswith(existing))
        self.assertIn(b'test.cashneuro.ru/api/payments/yookassa/webhook {', candidate)
        self.assertIn(b'@notification method POST', candidate)
        self.assertIn(b'reverse_proxy @notification 127.0.0.1:3000', candidate)
        self.assertEqual(m.configure_payment_webhook(candidate, config), (candidate, True))
        disabled, enabled = m.configure_payment_webhook(candidate, {})
        self.assertFalse(enabled)
        self.assertEqual(disabled.strip(), existing.strip())

    def test_full_install_with_real_backup_and_switch_files_handles_all_ai_modes(self):
        # Run the actual installer orchestration. Only external processes/HTTP
        # and the receipt helper are substituted; snapshots, config/dropin
        # replacements, Caddy selection and release copies use real files.
        from contextlib import ExitStack, redirect_stdout
        for mode in ['paused','blocked','renewed','preserved','all','restarted','schema_drift']:
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as directory, ExitStack() as stack:
                root=Path(directory);base=root/'staging';current=base/'backend-releases'/('a'*40);source=root/'build';release=base/'backend-releases'/('b'*40)
                current.mkdir(parents=True);(source/'apps/web/dist').mkdir(parents=True);(source/'apps/api').mkdir(parents=True);(root/'backups').mkdir()
                (source/'loader.mjs').touch()
                (source/'esbuild').touch()
                (source/'esbuild').chmod(0o644)
                migrations=source/'packages/database/migrations';migrations.mkdir(parents=True)
                realdb=Path(__file__).resolve().parent.parent/'packages/database'
                dbsrc=source/'packages/database/src';dbsrc.mkdir()
                for schema in (realdb/'src').glob('*-schema.json'):
                    shutil.copyfile(schema,dbsrc/schema.name)
                source_checks=json.loads((dbsrc/'statement-source-schema.json').read_text())['schemas']
                for entry in [*source_checks,*(json.loads((dbsrc/name).read_text()) for name in ['analyzer-semantic-outer-schema.json','recognition-structured-preview-schema.json'])]:
                    shutil.copyfile(realdb/'migrations'/entry['migration'],migrations/entry['migration'])
                allowance=(Path(__file__).resolve().parent.parent/'packages/database/migrations/0041_legacy_analyzer_allowance.sql').read_text()
                (migrations/'0041_legacy_analyzer_allowance.sql').write_text(allowance)
                origin='https://test.cashneuro.ru';(source/'apps/web/dist/release.json').write_text(json.dumps({'schema':'cashneuro-web-build/1','revision':'b'*40,'profile':'finance','mode':'connected','apiOrigin':origin}))
                cfg=root/'settings';dropin=root/'dropin';caddy=root/'Caddyfile';worker=root/'worker';worker_env=root/'worker-env'
                old={'realm':'staging/finance','apiKey':'synthetic-only','allowedEmails':['owner@example.test'],'modelMetadataSha256':'c'*64,'tariffSource':'fixed','sourceSha256':'a'*64,'expiresAt':'2000-01-01T00:00:00Z','maximumCalls':14,'admission':{'stageCapAtoms':'10000000000','stageMaximumCalls':70,'spentAtoms':'100','calls':56},'cost':{'projectId':'staging/synthetic','price':{'input':'15.86'}}}
                if mode in ('preserved','all','restarted'):old['monthly']={'version':'cashneuro-staging-monthly/1','limitRub':'100','activatedAt':'2026-11-02T13:00:00Z'}
                cfg.write_text(json.dumps(old));cfg.chmod(0o600)
                # The deployment is root-only; emulate ownership of this one
                # synthetic file when the test runner is unprivileged.
                real_lstat = Path.lstat
                def config_lstat(path, *args, **kwargs):
                    info = real_lstat(path, *args, **kwargs)
                    if path == cfg:
                        values = list(info); values[4] = 0
                        return os.stat_result(values)
                    return info
                stack.enter_context(patch.object(Path, 'lstat', config_lstat))
                stack.enter_context(patch.object(m.os, 'chown'))
                old_dropin=('[Service]\nWorkingDirectory='+str(current/'apps/api')+'\nExecStart=\nExecStart=/usr/bin/env CREDENTIALS_DIRECTORY=/run/private ASSISTANT_ENABLED=0 AI_ENABLED=0 /usr/bin/node --import tsx src/main.ts\nEnvironment=CLASSIFICATION_ENABLED=0\n').encode();dropin.write_bytes(old_dropin)
                if mode in ('preserved','all','restarted'):old_dropin=m.activate_ai(old_dropin);dropin.write_bytes(old_dropin)
                old_root=str(current/'web');old_caddy=old_root+'\ntest.cashneuro.ru {\n basic_auth {\n owner synthetic_hash\n }\n}\nadmin.test.cashneuro.ru {\n basic_auth {\n admin synthetic_admin_hash\n }\n}\n';caddy.write_text(old_caddy);worker.write_text('old worker');worker_env.write_text('old scoped env')
                calls=[];sql_calls=[]
                operator = MagicMock(spec=Path)
                operator.__str__.return_value = str(root / 'cashneuro-ops')
                operator.exists.return_value = True
                operator.is_file.return_value = True
                operator.stat.return_value = os.stat_result((0o100755, 0, 0, 1, 0, 0, 0, 0, 0, 0))
                backup_command = [str(operator), 'backup', 'staging', '--kind', 'predeploy', '--deployment-lock-held']

                def operator_subprocess(args, **kwargs):
                    self.assertEqual(args, backup_command)
                    self.assertEqual(kwargs, {'capture_output': True, 'timeout': 3600})
                    self.assertEqual(caddy.read_text(), old_caddy)
                    self.assertEqual(dropin.read_bytes(), old_dropin)
                    self.assertFalse(release.exists())
                    calls.append(args)
                    return subprocess.CompletedProcess(args, 0, b'{"step":"backup-complete"}\n', b'')

                stack.enter_context(patch.object(m, 'OPERATOR_TOOL', operator))
                stack.enter_context(patch.object(subprocess, 'run', side_effect=operator_subprocess))

                def run(args,**kw):
                    args=list(map(str,args));calls.append(args)
                    if args[0]=='/usr/bin/node':
                        if args[1]=='-e':
                            self.assertEqual(args[-1],str(release/'apps/api/package.json'))
                            return json.dumps([str(release/'loader.mjs'),str(release/'esbuild')]).encode()
                        if args[1]=='--import':
                            self.assertEqual(dropin.read_bytes(),old_dropin)
                            self.assertEqual(stat.S_IMODE((release/'esbuild').stat().st_mode),0o555)
                        if '--input-type=module' in args:return b'' # Local configuration validator; no provider POST.
                        self.assertEqual(args[-1],'--prepare','No live model command is allowed')
                        return json.dumps({'sourceSha256':'a'*64 if args[-2].startswith(str(current)) else 'b'*64}).encode()
                    if args[:2]==['caddy','adapt']:return json.dumps({'root':caddy.read_text().splitlines()[0]}).encode()
                    if args[0]=='curl':
                        self.assertIn(['systemctl','reload','caddy'],calls)
                        self.assertIn(m.WEBHOOK_START.decode(),caddy.read_text())
                        self.assertEqual(args[-1],m.WEBHOOK_URL)
                        return b'{"status":"ok"}'
                    if args[:2]==['systemctl','show']:
                        if '--property=WorkingDirectory' in args:return re.search(rb'(?m)^WorkingDirectory=(.+)$',dropin.read_bytes())[1]
                        return b'enabled'
                    if args[:2]==['systemctl','list-units']:return (m.WORKER+' loaded active running synthetic').encode()
                    if args[:2]==['systemctl','is-active']:return b'active'
                    if 'pg_dump' in args:kw['output'].write(b'synthetic backup')
                    return b''
                def sql(query):
                    sql_calls.append(query)
                    if query == 'BEGIN;\n' + allowance + '\nCOMMIT;':
                        self.assertTrue(any('pg_dump' in args for args in calls))
                        self.assertEqual(caddy.read_text(),old_caddy)
                        return ''
                    if query.startswith('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;'):
                        self.assertFalse(release.exists())
                        self.assertEqual(caddy.read_text(),old_caddy)
                        return '\n'.join([e['expectedFingerprint'] for e in source_checks]+['t','t','t','f' if mode=='schema_drift' else 't'])
                    for entry in source_checks:
                        if query.startswith('BEGIN READ ONLY;') and '\n'.join(entry['fingerprintSql']).rstrip(';') in query:
                            return entry['expectedFingerprint']
                    self.assertTrue(query.startswith('SELECT'))
                    return 't'
                def admit(args):
                    if mode=='blocked':raise m.m.InstallationError('CLASSIFICATION_RECONCILIATION_REQUIRED')
                    candidate=json.loads(json.dumps(old));candidate.update(sourceSha256='b'*64,maximumCalls=13,expiresAt='2099-01-01T00:00:00Z');candidate['admission'].update(calls=57,spentAtoms='200')
                    m.m.private_write(Path(args[-4]),json.dumps(candidate).encode());m.m.private_write(Path(args[-3]),json.dumps({**candidate,'sourceSha256':'a'*64}).encode())
                original_create=m.create_backup_directory
                for target,key,value in [(m.m,'BASE',base),(m.m,'CONFIG',cfg),(m.m,'DROPIN',dropin),(m.m,'CADDY',caddy),(m,'WORKER_UNIT',worker),(m,'WORKER_ENV',worker_env),(m,'BUDGET_RESTART',root/'restart.json')]:stack.enter_context(patch.object(target,key,value))
                config={'API_BASE_URL':origin,'DATABASE_URL':'synthetic scoped database'}
                if mode in ('preserved','all','restarted'):config['YOOKASSA_ACCESS_TEST_ENABLED']='1'
                stack.enter_context(patch.object(m,'load_staging_gate',return_value=gate));stack.enter_context(patch.object(gate,'install'));stack.enter_context(patch.object(m,'settings',return_value=config));stack.enter_context(patch.object(m.m,'run',side_effect=run));stack.enter_context(patch.object(m.m,'docker_database',return_value=('synthetic','owner',sql)));stack.enter_context(patch.object(m.m,'frontend_root',side_effect=lambda v:v['root']));stack.enter_context(patch.object(m,'create_backup_directory',side_effect=lambda parent,sha:original_create(root/'backups',sha)));stack.enter_context(patch.object(m,'prepare_admission',side_effect=admit));stack.enter_context(patch.object(m.time,'sleep'))
                def health_response(*a,**kw):
                    value={'status':'ok','profile':'finance'}
                    if b'ASSISTANT_ENABLED=1' in dropin.read_bytes():value['assistant']='cashneuro-assistant-workflow/7'
                    if b'CASHNEURO_ANALYZER_NEXT_ALL=1' in dropin.read_bytes():value['analyzerNext']='all-staging'
                    return io.BytesIO(json.dumps(value).encode())
                stack.enter_context(patch.object(m.m.urllib.request,'urlopen',side_effect=health_response))
                output=io.StringIO()
                if mode=='schema_drift':
                    with redirect_stdout(output),self.assertRaisesRegex(m.m.InstallationError,'STATEMENT_SOURCE_SCHEMA_UNVERIFIED'):
                        m.install(source,'b'*40,keep_ai_paused=True)
                    self.assertFalse(release.exists());self.assertEqual(caddy.read_text(),old_caddy)
                    self.assertEqual(json.loads(cfg.read_text()),old)
                    self.assertNotIn('BEGIN;\n'+allowance+'\nCOMMIT;',sql_calls)
                    continue
                with redirect_stdout(output):m.install(source,'b'*40,evidence='synthetic-archive' if mode in ('blocked','renewed') else None,tested_sha='b'*64 if mode in ('blocked','renewed') else None,keep_ai_paused=mode=='paused',resume_ai=mode in ('blocked','renewed'),preserve_active_ai=mode in ('preserved','all','restarted'),analyzer_next_all=mode in ('all','restarted'),restart_monthly_ai_150=mode=='restarted')
                result=json.loads(output.getvalue().splitlines()[-1]);self.assertEqual(result['status'],'UPDATED');self.assertEqual(result['paidCalls'],0)
                self.assertEqual(calls.count(backup_command), 1)
                if mode in ('all','restarted'):
                    self.assertEqual(result['analyzerNextAudience'],'all-staging')
                    self.assertEqual(dropin.read_bytes().count(b'Environment=CASHNEURO_ANALYZER_NEXT_ALL=1'),1)
                self.assertEqual(sql_calls.count('BEGIN;\n' + allowance + '\nCOMMIT;'),1)
                expected_caddy,webhook=m.configure_payment_webhook(old_caddy.replace(old_root,str(release/'apps/web/dist')).encode(),config)
                self.assertEqual(caddy.read_bytes(),gate.configure(expected_caddy))
                self.assertEqual(sum(args[0]=='curl' for args in calls),int(webhook))
                self.assertIn(str(release/'apps/api'),dropin.read_text());self.assertTrue((release/'apps/api').is_dir())
                settings=json.loads(cfg.read_text());self.assertEqual(settings['sourceSha256'],'b'*64)
                if mode=='renewed':
                    self.assertEqual(settings['admission']['calls'],57)
                    self.assertNotIn('ASSISTANT_ENABLED=0',dropin.read_text())
                elif mode in ('preserved','all','restarted'):
                    expected = {**old, 'sourceSha256': 'b'*64}
                    if mode == 'restarted':
                        marker = json.loads((root/'restart.json').read_text())
                        expected['monthly'] = {**old['monthly'], 'version': 'cashneuro-staging-monthly/2',
                                               'limitRub': '150', 'restartedAt': marker['restartedAt']}
                    self.assertEqual(settings, expected)
                    self.assertNotIn('ASSISTANT_ENABLED=0',dropin.read_text())
                    self.assertEqual(result['assistantAdmission'],'monthly_active_preserved')
                else:
                    self.assertEqual({**settings,'sourceSha256':'a'*64},old)
                    self.assertNotIn('ASSISTANT_ENABLED=1',dropin.read_text())
                backup=next((root/'backups').iterdir())
                if mode in ('blocked','renewed'):
                    self.assertEqual(json.loads((backup/'assistantConfig.original').read_text()),old)
                if mode in ('preserved','all','restarted'):
                    self.assertEqual(json.loads((backup/'assistantConfig').read_text()),old)
                    self.assertEqual((backup/'dropin').read_bytes(),old_dropin)
                self.assertFalse(any('classification-smoke-main.ts' in ' '.join(c) for c in calls))
                if mode=='blocked':self.assertEqual(result['assistantAdmission'],'blocked_reconciliation');self.assertEqual(result['aiResumeBlocker'],'CLASSIFICATION_RECONCILIATION_REQUIRED')

    def test_renewed_rollback_and_candidate_share_one_carried_budget_and_cannot_expand_authority(self):
        previous = {'realm':'staging/finance','apiKey':'synthetic-only','allowedEmails':['owner@example.test'],'modelMetadataSha256':'b'*64,'tariffSource':'fixed',
                    'maximumCalls':14,'admission':{'stageCapAtoms':'10000000000','stageMaximumCalls':60,'spentAtoms':'100','calls':46},'cost':{'projectId':'staging/test','price':{'input':'15.86'}}}
        candidate = json.loads(json.dumps(previous))
        candidate.update(sourceSha256='d'*64,maximumCalls=10)
        candidate['admission'].update(spentAtoms='200',calls=50)
        fallback = {**candidate,'sourceSha256':'a'*64}
        m.validate_admission_pair(previous,candidate,fallback,'a'*64,'d'*64)
        for field,value in [('apiKey','foreign-key'),('allowedEmails',['other@example.test']),('maximumCalls',15)]:
            bad={**candidate,field:value}
            with self.assertRaises(m.m.InstallationError):
                m.validate_admission_pair(previous,bad,{**bad,'sourceSha256':'a'*64},'a'*64,'d'*64)
        with self.assertRaises(m.m.InstallationError):
            m.validate_admission_pair(previous,candidate,{**fallback,'maximumCalls':14},'a'*64,'d'*64)

    def test_classification_rebind_preserves_key_call_ceiling_expiry_and_accounting(self):
        previous = {'sourceSha256': 'a'*64, 'apiKey': 'synthetic-only', 'maximumCalls': 14, 'admission': {'calls': 46}, 'expiresAt': '2026-10-17T16:35:30Z', 'cost': {'projectLimitRub': '5.5'}}
        changed = m.rebind_classification_settings(previous, 'a'*64, 'b'*64)
        self.assertEqual({**changed, 'sourceSha256': 'a'*64}, previous)
        changed['admission']['calls'] = 0
        self.assertEqual(previous['admission']['calls'], 46)
        with self.assertRaises(m.m.InstallationError):
            m.rebind_classification_settings(previous, 'c'*64, 'b'*64)

    def test_only_the_finance_staging_origin_is_admitted(self):
        self.assertEqual(m.validate_origin('https://test.cashneuro.ru/'), 'https://test.cashneuro.ru')
        self.assertEqual(m.validate_origin('https://test.cashneuro.ru/api'), 'https://test.cashneuro.ru/api')
        for value in ['https://cashneuro.ru', 'http://test.cashneuro.ru', 'https://secret@test.cashneuro.ru', 'https://test.cashneuro.ru/?token=private']:
            with self.assertRaises(m.m.InstallationError):
                m.validate_origin(value)

    def test_a_demo_artifact_or_different_revision_cannot_replace_connected_ui(self):
        sha = 'a' * 40
        manifest = {'schema':'cashneuro-web-build/1','revision':sha,'profile':'finance','mode':'connected','apiOrigin':'https://test.cashneuro.ru'}
        m.validate_manifest(manifest, sha, manifest['apiOrigin'])
        for change in [{'mode':'demo'}, {'revision':'b'*40}, {'apiOrigin':'https://foreign.example'}]:
            with self.assertRaises(m.m.InstallationError):
                m.validate_manifest({**manifest, **change}, sha, manifest['apiOrigin'])

    def test_import_worker_uses_scoped_environment_without_ai_or_kms_files(self):
        unit = m.worker_unit(Path('/srv/cashneuro/staging/backend-releases') / ('a' * 40))
        self.assertIn('src/import-main.ts', unit)
        self.assertIn('DynamicUser=yes', unit)
        self.assertIn('SupplementaryGroups=cashneuro-staging-code\n', unit)
        self.assertNotIn('LoadCredential', unit)
        self.assertNotIn('AUTH_SECRET', unit)
        self.assertNotIn('assistant-cloud', unit)

    def test_root_inspection_does_not_leave_bytecode_in_the_users_build(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in ['update-staging-release.py', 'install-assistant-staging.py']:
                shutil.copyfile(Path(__file__).with_name(name), root / name)
            result = subprocess.run([sys.executable, '-c', 'import runpy,sys; runpy.run_path(sys.argv[1],run_name="cache_inspection")', str(root / 'update-staging-release.py')], capture_output=True)
            self.assertEqual(result.returncode, 0)
            self.assertFalse((root / '__pycache__').exists())

    def test_rollback_after_early_failure_still_restores_api_when_worker_was_not_created(self):
        with tempfile.TemporaryDirectory() as directory:
            backup = Path(directory)
            (backup/'rollback.json').write_text(json.dumps({'workerManaged':True,'workerWasEnabled':False,'workerWasActive':False,'workerUnit':None,'workerEnv':None}))
            calls=[]
            with patch.object(m,'WORKER_UNIT',backup/'missing-unit'), patch.object(m,'WORKER_ENV',backup/'missing-env'), patch.object(m.m,'run',side_effect=lambda args,**kw:calls.append(args) or b''), patch.object(m.m,'restore') as restore:
                m.restore(backup)
                restore.assert_called_once_with(backup)
            self.assertEqual(calls,[])


class AnalyzerCutover(unittest.TestCase):
    def test_scoped_overlay_rejects_repricing_or_changing_the_classifier_and_account(self):
        old={'realm':'staging/finance','apiKey':'synthetic-only','sourceSha256':'a'*64,'monthly':{'version':'cashneuro-staging-monthly/3'},'cost':{'price':{'version':'original'}},'admission':{'calls':100},'allowedEmails':['test@example.test']}
        rebound=m.rebind_classification_settings(old,'a'*64,'b'*64)
        primary={'version':'cashneuro-staging-model/1','model':'deepseek-ai/DeepSeek-V4.1-Flash-1214','modelMetadataSha256':'c'*64,'price':{'version':'cloud-internal-261229-flash1214','currency':'RUB','inputRubPerMillion':'24.4122','outputRubPerMillion':'122'}}
        self.assertEqual(m.switched_analyzer_profile(old,rebound,primary),{**old,'sourceSha256':'b'*64,'analyzerPrimary':primary})
        for change in ({'cost':{'price':primary['price']}},{'admission':{}},{'apiKey':'other'},{'allowedEmails':[]},{'monthly':None}):
            with self.assertRaises(m.m.InstallationError):m.switched_analyzer_profile(old,{**rebound,**change},primary)
        for change in ({'price':old['cost']['price']},{'model':'openai/gpt-oss-120b'},{'endpoint':'other'},{'modelMetadataSha256':''}):
            with self.assertRaises(m.m.InstallationError):m.switched_analyzer_profile(old,rebound,{**primary,**change})
        with self.assertRaises(m.m.InstallationError):m.switched_analyzer_profile({**old,'realm':'production/finance'},rebound,primary)
    def test_restore_writes_exact_previous_role_profile_before_restoring_service(self):
        with tempfile.TemporaryDirectory() as td:
            backup=Path(td);prior=b'{"price":"old","apiKey":"synthetic-only","admission":{"calls":1}}';(backup/'assistantConfig').write_bytes(prior)
            metadata={'assistantConfig':{'mode':0o600,'uid':23,'gid':42}}
            (backup/'rollback.json').write_text(json.dumps(metadata));events=[]
            with patch.object(m.m,'atomic_replace',side_effect=lambda *v:events.append(v)),patch.object(m.m,'restore',side_effect=lambda b:events.append((b,))):
                m.restore(backup)
            self.assertEqual(events,[(m.m.CONFIG,prior,0o600,23,42),(backup,)])


if __name__=='__main__':
    unittest.main()
