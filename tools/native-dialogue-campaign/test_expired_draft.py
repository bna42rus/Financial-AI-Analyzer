"""Recreate an interrupted owner command on synthetic files. Real campaign code,
original fixture plans and native price arithmetic; no provider/deploy calls."""
import contextlib,copy,datetime as dt,json,os,tempfile,uuid
from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import Mock,patch
from test_operator import m

class Recovery(TestCase):
 def setUp(self):
    self.addCleanup(patch.stopall);self.temp=Path(self.enterContext(tempfile.TemporaryDirectory()))
    self.root=self.temp/'state';self.root.mkdir(mode=0o700)
    for k,v in [('STATE',self.root/m.SHA),('JOBS',self.temp/'jobs'),('PERMITS',self.temp/'permits')]:
        v.mkdir(mode=0o700);patch.object(m,k,v).start()
    self.real_safe=m.safe_file;patch.object(m,'safe_file',side_effect=lambda p,n=16_000_000,**k:self.real_safe(p,n,False)).start()
    ls=Path.lstat
    def ls_local(p):
        x=ls(p)
        if p not in (m.STATE,self.root):return x
        t=list(x);t[4]=0;return os.stat_result(t)
    patch.object(Path,'lstat',ls_local).start()
    cases=self.cases=m.load_catalog(Path(__file__).resolve().parents[2]);self.src='b'*64;self.ev=b'fixture evidence';self.e=m.digest(self.ev)
    self.ctl=Mock();self.pf=Mock();self.pf.active_sha.return_value=m.SHA;self.pf.dataset_account.side_effect=lambda s:s;self.db=Mock()
    self.private=Mock();self.private.lock=contextlib.nullcontext;self.private.atomic.side_effect=lambda p,b,mode:p.write_bytes(b)
    patch.object(m,'native',return_value=self.private).start()
    self.sys=patch.object(m,'command',side_effect=lambda a: b'ActiveState=inactive\nMainPID=0\nInvocationID=\n' if 'show' in a else b'').start()
    self.rows={};self.counters=[0,0,0,0];self.holds=0
    def sql(db,q):
        if 'json_build_array' in q:return json.dumps(self.counters)
        if 'ai_cost_reservation' in q:return str(self.holds)
        if 'analyzer_chat' in q:return '0'
        raise AssertionError(q)
    patch.object(m,'sql',side_effect=sql).start()
    patch.object(m,'bill_rows',side_effect=lambda db,run:self.rows.get(run,[])).start()
    self.owners={ds:ds for ds in ('empty_workspace','goal_history','standard_ledger')}
    st=self.st=dict(sha=m.SHA,manifest=m.MANIFEST,pack=m.PACK,cap=10**11,transfer='c'*64,previousSettledAtoms=m.CARRY_ATOMS,
        coveredOnPreviousRelease=sorted(m.PRIOR_OK),evidence=self.e,jobs=[])
    self.meta=m.STATE/'campaign.json';(m.STATE/'offline.json').write_bytes(self.ev)
    self.groups=[]
    for i in range(5):
        closed,spent,_=m.state_summary(st);group=m.next_job(cases,closed,st['cap']-spent);self.groups.append(group)
        j=self.make(group,True);st['jobs'].append(j)
        if i==4:self.j=j;continue
        run=j['run'];folder=m.JOBS/run;folder.mkdir();(folder/'http.log').write_bytes(b'original transcript')
        (m.PERMITS/('paused-'+run)).write_bytes(b'1\n')
        dp=json.loads((m.STATE/run/'draft.json').read_text());owner=group[0]['dataset'];s=0
        if i<2:
            ti,to=[(5001,600),(5002,642)][i];s=ti*15860+to*61000
            self.rows[run]=[dict(request=dp['requests'][0]['id'],owner=owner,step='assistant_0',state='settled',reported=m.MODEL,model=m.MODEL,version='cloud-261015-oss120',reserved=str(m.EACH),input=ti,output=to,spent=str(s))]
        j.update(phase='finished',result=dict(closed={c['id']:'PASS' for c in group},turns=[],calls=int(bool(s)),spentAtoms=s,nativeLogSha256=m.digest(b'original transcript')))
    assert len(m.state_summary(st)[0])==17 and m.state_summary(st)[1]==2239139200
    self.run=self.j['run'];self.folder=m.STATE/self.run;self.paper=self.folder/'expired-unissued.json';self.pause=m.PERMITS/('paused-'+self.run)
    self.dp=self.folder/'draft.json';self.original=self.dp.read_bytes();self.ids=[x['id'] for x in json.loads(self.original)['requests']];assert len(self.ids)==10
    m.atomic_json(self.meta,st);(m.STATE/'lock').touch()
    self.show=patch.object(m,'show').start()
 def make(self,group,expired):
    run=str(uuid.uuid4());fp=m.STATE/run;fp.mkdir();ds=group[0]['dataset'];ps=m.paired(group);fx=group[0]['fixture']
    end=dt.datetime.now(dt.timezone.utc)+(dt.timedelta(hours=-2) if expired else dt.timedelta(hours=1))
    d=dict(version='cashneuro-staging-acceptance-authorization/1',runId=run,sourceSha256=self.src,dataset=ds,userId=ds,startsAt=(end-dt.timedelta(hours=1)).isoformat(),expiresAt=end.isoformat(),
        quoteAtoms=str(len(ps)*m.PER_TURN),requests=[dict(id=str(uuid.uuid4()),questionSha256=m.digest_request(t['text'])) for _,_,t in ps])
    desc=dict(version='cashneuro-staging-acceptance-job/1',runId=run,sha=m.SHA,fixture=fx,scenarios=[s['id'] for s in group],evidenceSha256=self.e,corpus='public_dev',fixtureSha256=m.PINS[fx])
    m.atomic_json(fp/'draft.json',d);m.atomic_json(fp/('job-'+run+'.json'),desc)
    return dict(run=run,phase='draft',ids=desc['scenarios'],quote=int(d['quoteAtoms']),ownerCampaign=m.MANIFEST)
 def archive(self):
    m.archive_expired_draft(self.st,self.meta,self.cases,self.j,self.owners,self.src,self.e,self.db,self.pf)
 def test_no_dispatch_proof_and_reentry_at_each_durable_boundary(self):
    orig=m.atomic_json
    with patch.object(self.private,'atomic',side_effect=KeyboardInterrupt),self.assertRaises(KeyboardInterrupt):self.archive()
    self.assertTrue(self.paper.is_file());self.assertFalse(self.pause.exists());self.assertEqual(json.loads(self.meta.read_text())['jobs'][-1]['phase'],'draft')
    with patch.object(m,'atomic_json',side_effect=lambda path,v:(_ for _ in ()).throw(KeyboardInterrupt()) if path==self.meta else orig(path,v)),self.assertRaises(KeyboardInterrupt):self.archive()
    self.assertTrue(self.pause.exists());self.st=json.loads(self.meta.read_text());self.j=self.st['jobs'][-1];self.archive()
    self.assertEqual(self.j['phase'],'finished');self.assertEqual(self.j['result']['closed'],{});self.assertEqual(self.dp.read_bytes(),self.original)
    m.verify_known_finished(self.st,self.db,self.owners,self.cases)
    self.assertEqual(m.state_summary(self.st)[1],2239139200)
    self.counters[2]=1
    with self.assertRaisesRegex(ValueError,'NOT_EMPTY'):m.verify_known_finished(self.st,self.db,self.owners,self.cases)
 def test_any_admission_cost_or_new_hold_prevents_write(self):
    for i in range(4):
        self.counters[i]=1
        with self.assertRaisesRegex(ValueError,'NOT_EMPTY'):self.archive()
        self.counters[i]=0
    self.holds=1
    with self.assertRaisesRegex(ValueError,'UNRESOLVED_CHARGES'):self.archive()
    self.assertFalse(self.paper.exists());self.assertFalse(self.pause.exists())
 def test_native_artifacts_live_unit_and_unexplained_pause_block(self):
    for p in (m.PERMITS/('authorization-'+self.run+'.json'),m.JOBS/self.run,self.pause):
        p.symlink_to(self.temp/'missing')
        with self.assertRaises(ValueError):self.archive()
        p.unlink()
    self.sys.side_effect=lambda a:b'ActiveState=activating\nMainPID=0\nInvocationID=\n' if 'show' in a else b''
    with self.assertRaisesRegex(ValueError,'UNIT_NOT_UNUSED'):self.archive()
    self.sys.side_effect=lambda a:b'ActiveState=inactive\nMainPID=0\nInvocationID=\n' if 'show' in a else ('15 cashneuro-staging-paid@'+self.run+'.service start waiting\n').encode()
    with self.assertRaisesRegex(ValueError,'UNIT_NOT_UNUSED'):self.archive()
    self.assertFalse(self.paper.exists())
 def test_unknown_scope_budget_and_modified_proof_never_retired(self):
    d=json.loads(self.original)
    for k,v in [('sourceSha256','d'*64),('userId','other'),('expiresAt','2050-01-01T00:00:00Z'),('requests',d['requests'][::-1]),('quoteAtoms','0')]:
        m.atomic_json(self.dp,{**d,k:v})
        with self.assertRaises(ValueError):self.archive()
        self.assertFalse(self.paper.exists())
    self.dp.write_bytes(self.original);self.paper.write_bytes(b'{}')
    with self.assertRaisesRegex(ValueError,'ARCHIVE_CHANGED'):self.archive()
    self.assertFalse(self.pause.exists())
 def launch(self,report):
    args=SimpleNamespace(report=report,confirm=None if report else m.PACK,resume_campaign=not report,recover_timezone=False)
    return m.run_campaign(args,self.cases,self.ctl,self.pf,self.db,dict(sourceSha256=self.src),None if report else 10**11)
 def test_report_missing_vs_partial_without_asking_for_nonexistent_job(self):
    self.assertEqual(self.launch(True),0);self.ctl.root_request.assert_not_called()
    self.assertEqual(self.show.call_args_list[-2].args[0]['pendingNativeStatus'],
      dict(runId=self.run,phase='draft',expired=True,permitPresent=False,nativeJobPresent=False,dispatchVerified=False))
    (m.JOBS/self.run).mkdir();self.show.reset_mock();self.assertEqual(self.launch(True),0)
    self.assertEqual(self.show.call_args_list[-2].args[0]['pendingNativeStatus']['phase'],'authorization_incomplete')
    self.assertFalse(self.paper.exists());self.ctl.root_request.assert_not_called()
 def test_real_resume_loop_replaces_only_expired_group_then_reuses_new_ids(self):
    patch.object(m.sys,'stdin',Mock(isatty=lambda:True)).start()
    patch.object(m,'pick_evidence',return_value=self.ev).start();patch.object(m,'gate',return_value={'ok':True,'planned':2220}).start()
    patch.object(m,'owner_for',side_effect=lambda db,ds:ds).start();patch.object(m,'carried_budget',return_value=('c'*64,m.CARRY_ATOMS,set())).start()
    patch.object(m,'initialize_fixture_zone',return_value='Europe/Moscow').start();patch.object(m,'ensure_seal').start()
    patch.object(m,'announce_grant',side_effect=lambda st,owners,e,src:m.grant_record(st,owners,e,src,os.getpid(),int(m.time.time()))).start()
    patch.object(m,'wait_login_headroom').start()
    created=patch.object(m,'make_job',side_effect=lambda g,*_:self.make(g,False)).start()
    sent=patch.object(m,'authorization_result',side_effect=KeyboardInterrupt).start()
    with self.assertRaises(KeyboardInterrupt):self.launch(False)
    st=json.loads(self.meta.read_text());j=st['jobs'][-1];self.assertEqual(st['jobs'][-2]['result']['expiredUnissuedDraft']['requestCount'],10)
    self.assertEqual(j['ids'],self.j['ids']);self.assertNotEqual(j['run'],self.run)
    dp=json.loads((m.STATE/j['run']/'draft.json').read_text());new={r['id'] for r in dp['requests']}
    self.assertEqual(len(new),10);self.assertFalse(new.intersection(self.ids));self.assertEqual(len(m.state_summary(st)[0]),17);self.assertEqual(m.state_summary(st)[1],2239139200)
    with self.assertRaises(KeyboardInterrupt):self.launch(False)
    self.assertEqual(created.call_count,1);self.assertEqual(sent.call_count,2);self.assertEqual(sent.call_args_list[0],sent.call_args_list[1])
    self.assertEqual(json.loads(self.meta.read_text())['jobs'][-1],j);self.ctl.root_request.assert_not_called()

class Issuance(TestCase):
 def test_final_publication_rechecks_expiry_and_revocation_under_worker_lock(self):
    import sys
    from test_campaign_resume import a
    with tempfile.TemporaryDirectory() as t:
        root=Path(t);run=str(uuid.uuid4());path=root/'draft.json';mark=root/('paused-'+run)
        now=dt.datetime.now(dt.timezone.utc);dp=dict(version='cashneuro-staging-acceptance-authorization/1',runId=run,userId='synthetic',sourceSha256='d'*64,
          startsAt=(now-dt.timedelta(seconds=1)).isoformat(),expiresAt=(now+dt.timedelta(hours=1)).isoformat(),dataset='goal_history',quoteAtoms=str(m.PER_TURN),
          requests=[dict(id=str(uuid.uuid4()),questionSha256='c'*64)])
        path.write_text(json.dumps(dp));path.chmod(0o600)
        ctl=Mock();ctl.CONFIG=root/'stub';ctl.bound_json.return_value={'realm':'staging/finance','sourceSha256':dp['sourceSha256']}
        pf=Mock();pf.active_sha.return_value=m.SHA;pf.dataset_account.return_value={'email':'synthetic@example.invalid'}
        d=Mock();d.run.return_value='synthetic';conf=Mock()
        @contextlib.contextmanager
        def lock():
            conf()
            yield
        ctl.lock=lock
        with patch.object(a,'DIRECTORY',root),patch.object(a,'root_user'),patch.object(a,'load',side_effect=lambda n,p:{'promotion':ctl,'diagnostic':d,'preflight':pf}[n]),patch.object(a,'prepare_job') as prep,patch.object(sys,'argv',['native','approve',str(path),str(root/'offline.json')]),patch.object(sys,'stdin',Mock(isatty=lambda:True)),patch('builtins.input',return_value='APPROVE PAID BATCH'):
            conf.side_effect=lambda:mark.write_bytes(b'1\n')
            with self.assertRaisesRegex(SystemExit,'PAUSE_CHANGED'):a.main()
            mark.unlink()
            def expire():
                v={**dp,'startsAt':(now-dt.timedelta(hours=2)).isoformat(),'expiresAt':(now-dt.timedelta(hours=1)).isoformat()};path.write_text(json.dumps(v))
            conf.side_effect=expire
            with self.assertRaisesRegex(SystemExit,'WINDOW_INVALID'):a.main()
            prep.assert_not_called();self.assertFalse((root/('authorization-'+run+'.json')).exists())
