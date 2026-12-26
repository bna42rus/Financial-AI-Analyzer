"""Run against the pinned upstream operator checkout. No network, actual backup or DB."""
import contextlib, hashlib, importlib, importlib.util, io, json, os, sys, tempfile, unittest
from unittest.mock import patch
from pathlib import Path
from datetime import datetime, timedelta, timezone
here=Path(__file__).parent
base=Path(sys.argv.pop(1));spec=json.loads((here/'bundle.json').read_text())
for name,h in spec['old'].items():
    f=base/name.removeprefix('source/') if name.startswith('source/') else base/'scripts'/name
    assert hashlib.sha256(f.read_bytes()).hexdigest()==h
sys.path.insert(0,str(base/'scripts'))
from cashneuro_ops import common
def mod(name):
    sp=importlib.util.spec_from_file_location('cashneuro_ops.'+name,here/(name+'.py'));m=importlib.util.module_from_spec(sp);sys.modules[sp.name]=m;sp.loader.exec_module(m);setattr(sys.modules['cashneuro_ops'],name,m);return m
b=mod('backups');cli=mod('cli')
class Tests(unittest.TestCase):
 def run_backup(self,env,kind,fault=None):
    with tempfile.TemporaryDirectory() as d:
        path=Path(d);log=[];manifest={};out={}
        def run(args,**kw):
            if kw.get('output') is not None:kw['output'].write(b'standard synthetic archive')
            return b''
        def restic(cfg,environment,args,**kw):
            self.assertEqual(environment,env);log.append(args)
            if args[0]=='backup':
                manifest.update(json.loads((kw['cwd']/'manifest.json').read_text()))
                if fault=='upload':raise b.OpsError('UPLOAD_REJECTED')
                return b'{"message_type":"summary","snapshot_id":"abcdef12"}'
            if args[0]=='dump':return json.dumps({} if fault=='manifest' else manifest).encode()
            if args[0]=='check' and fault=='check':raise b.OpsError('CHECK_REJECTED')
            return b''
        with contextlib.ExitStack() as st:
            def wr(p,v):
                p.write_text(v);out[p.name]=json.loads(v)
            def ensure(p):p.mkdir(parents=True,exist_ok=True);return p
            for n,v in [('STATE',path),('private_dir',ensure),('private_write',wr),('locked',lambda *a,**kw:contextlib.nullcontext()),('database',lambda x:{'owner':'synthetic','database':'finance_'+env,'container':'synthetic'}),('journal',lambda *a:{'currentWorkspaces':[]}),('sql',lambda db,q:'1024' if 'pg_database_size' in q else '[]'),('run',run),('copy_configuration',lambda *a:None),('restic',restic),('prune_local_deploy_dumps',lambda:log.append(['local-prune']))]:st.enter_context(patch.object(b,n,v))
            st.enter_context(contextlib.redirect_stdout(io.StringIO()))
            if fault:
                with self.assertRaises(b.OpsError):b.backup({},env,kind)
            else:b.backup({},env,kind)
        return log,out
 def test_retention_and_separate_records(self):
    for env in ['staging','production']:
        for kind,n in [('daily','7'),('predeploy','2')]:
            log,out=self.run_backup(env,kind);tags=['forget','--tag',kind,'--host',b.HOST,'--group-by','','--keep-last',n,'--prune']
            self.assertIn(tags,log);self.assertLess(next(i for i,v in enumerate(log) if v[0]=='dump'),log.index(tags));self.assertLess(log.index(['check']),log.index(tags))
            name='backup-staging-daily.json' if (env,kind)==('staging','daily') else 'backup-'+env+'.json'
            self.assertTrue(out[name]['ok']);self.assertEqual(out[name]['kind'],kind);self.assertEqual(['local-prune'] in log,(env,kind)==('staging','predeploy'))
 def test_failure_retains_all(self):
    for fault in ('upload','manifest','check'):
        log,out=self.run_backup('staging','daily',fault);self.assertFalse(any(x[0]=='forget' for x in log));self.assertNotIn('backup-staging-daily.json',out)
 def test_unsupported(self):
    for k in ('hourly','','daily '):
        with self.assertRaisesRegex(b.OpsError,'BACKUP_KIND_INVALID'):b.backup({},'staging',k)
 def test_watchdog_daily_separate_from_predeploy(self):
    now=datetime.now(timezone.utc);good={'ok':True,'at':now.isoformat()};daily={**good,'environment':'staging','kind':'daily'}
    r={'backups':{'staging':good,'production':good},'restoreTests':{'staging':good,'production':good},'stagingDaily':daily}
    with patch.object(Path,'is_file',return_value=True):
        cli.check_freshness(r,now)
        for bad in [None,{**daily,'kind':'predeploy'},{**daily,'at':(now-timedelta(hours=37)).isoformat()},{**daily,'environment':'production'}]:
            with self.assertRaisesRegex(cli.OpsError,'STAGING_DAILY_BACKUP_STALE'):cli.check_freshness({**r,'stagingDaily':bad},now)
 def test_incident_not_masked_by_predeploy(self):
    with tempfile.TemporaryDirectory() as d,patch.object(cli,'STATE',Path(d)),patch.object(cli,'private_read',lambda p:p.read_bytes()),patch.object(cli,'private_write',lambda p,v:p.write_text(v)):
        p=Path(d)/'last-failure.json';p.write_text(json.dumps({'operation':'backup:staging','code':'BACKUP_KIND_INVALID','resolved':False}))
        cli._success('backup:staging');self.assertFalse(json.loads(p.read_bytes())['resolved'])
        cli._success('backup:staging:daily');self.assertTrue(json.loads(p.read_bytes())['resolved'])
if __name__=='__main__':unittest.main()
