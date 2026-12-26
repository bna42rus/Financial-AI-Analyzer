import copy,datetime as dt,importlib.util,json,unittest,uuid,tempfile,os
from pathlib import Path
from unittest.mock import patch,Mock
def load(name):
 p=Path(__file__).with_name(name+'.py');sp=importlib.util.spec_from_file_location('cn_'+name.replace('-','_'),p);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);return m
m=load('operator')
class Release(unittest.TestCase):
 def test_limit_cap_includes_verified_spend_once_across_across_reentry(self):
    st=dict(sha=m.SHA,cap=100*10**9,manifest=m.MANIFEST,pack=m.PACK,jobs=[],previousSettledAtoms=2004729620,transfer='f'*64)
    m.campaign_origins(st)
    self.assertEqual(m.state_summary(st)[1],2004729620);self.assertEqual(st['cap']-m.state_summary(st)[1],97995270380)
    for k,v in [('cap',101*10**9),('sha',m.PREVIOUS_SHA),('previousSettledAtoms',0),('transfer','x')]:
        with self.assertRaises(ValueError):m.campaign_origins({**st,k:v})
    st['jobs'].append(dict(phase='finished',result=dict(closed={'a':'PASS'},turns=[],spentAtoms=300000000,calls=1)))
    self.assertEqual(m.state_summary(st)[1],2304729620)
 def test_wait_uses_confirmed_owner_login_window_no_authentication(self):
    with patch.object(m,'sql',side_effect=['65','0']) as reads,patch.object(m.time,'sleep') as sleep,patch.object(m,'show'):
        m.wait_login_headroom(None,'test_owner',3)
        sleep.assert_called_once_with(66);self.assertEqual(reads.call_count,2);self.assertIn("action='password_login'",reads.call_args.args[1]);self.assertIn('OFFSET 2',reads.call_args.args[1])
    with patch.object(m,'sql',return_value='400'),self.assertRaisesRegex(ValueError,'LOGIN_CLOCK_INVALID'):m.wait_login_headroom(None,'test')
 def test_moscow_calendar_never_restarts_existing_gate(self):
    self.assertEqual(m.calendar_wait(dt.datetime.fromisoformat('2026-12-26T20:59:50+00:00')),12)
    self.assertEqual(m.calendar_wait(dt.datetime.fromisoformat('2026-12-26T21:00:10+00:00')),0)
    tool=Mock();phase=lambda p:dict(phase=p,sha=m.SHA,paidCalls=0);tool.root_request.side_effect=[phase('missing'),phase('passed')]
    with patch.object(m,'calendar_wait',return_value=12),patch.object(m.time,'sleep') as sleep,patch.object(m,'show'):
        self.assertEqual(m.free_gate(tool)['phase'],'passed');sleep.assert_called_once_with(12);self.assertEqual([x.args[0] for x in tool.root_request.call_args_list],['offline status '+m.SHA]*2)
 def test_fail_code_is_closed_not_external_text(self):
    with patch.object(m.subprocess,'run',return_value=Mock(returncode=1,stdout=b'PREFLIGHT_HTTP_SIGN_IN_RATE_LIMITED\n')),self.assertRaisesRegex(ValueError,'^PREFLIGHT_HTTP_SIGN_IN_RATE_LIMITED$'):m.authorization_result([])
    with patch.object(m.subprocess,'run',return_value=Mock(returncode=1,stdout=b'arbitrary internal details\n')),self.assertRaisesRegex(ValueError,'^NATIVE_AUTHORIZATION_FAILED$'):m.authorization_result([])
 def test_prior_receipt_rechecked_against_billing_worker_and_ids(self):
    self.addCleanup(patch.stopall);root=Path(self.enterContext(tempfile.TemporaryDirectory()));new=root/m.SHA;old=root/m.PREVIOUS_SHA;new.mkdir();old.mkdir()
    perms=root/'perms';jobs=root/'jobs';perms.mkdir();jobs.mkdir()
    for k,p in [('STATE',new),('JOBS',jobs),('PERMITS',perms)]:patch.object(m,k,p).start()
    patch.object(m,'safe_file',side_effect=lambda p,*a:p.read_bytes()).start()
    units=[str(uuid.uuid4()),str(uuid.uuid4())];owners={'empty_workspace':'a'}
    cases=[{'id':'one','dataset':'empty_workspace'},{'id':'two','dataset':'empty_workspace'}]
    evidence=b'evidence';(old/'offline.json').write_bytes(evidence)
    st={'sha':m.PREVIOUS_SHA,'cap':100*10**9,'evidence':m.digest(evidence),'jobs':[]}
    for i,run in enumerate(units):
        (old/run).mkdir();(jobs/run).mkdir();(perms/('paused-'+run)).write_bytes(b'1\n')
        dp=dict(runId=run,userId='a',requests=[dict(id=str(uuid.uuid4())) for _ in range(7)])
        (old/run/'draft.json').write_text(json.dumps(dp))
        if not i:(jobs/run/'http.log').write_bytes(b'prior')
        st['jobs'].append(dict(run=run,ids=[cases[i]['id']],phase='start_requested' if i else 'finished',result={'nativeLogSha256':m.digest(b'prior'),'spentAtoms':m.CARRY_ATOMS}))
    text=json.dumps(st);(old/'campaign.json').write_text(text)
    v={'version':'cashneuro-campaign-transfer/1','oldSha':m.PREVIOUS_SHA,'nextSha':m.SHA,'manifest':m.MANIFEST,'spentAtoms':m.CARRY_ATOMS,'heldAtoms':0,'pendingRun':units[1],'notDispatched':7,'campaignSha256':m.digest(text.encode()),'evidenceSha256':st['evidence']}
    f=old/('retired-for-'+m.SHA+'.json');f.write_text(json.dumps(v))
    rows=patch.object(m,'bill_rows',side_effect=lambda db,run:m.CARRY_ATOMS if run==units[0] else 0).start();patch.object(m,'safe_cost',side_effect=lambda rows,*a:rows).start();empty=patch.object(m,'empty_admission').start()
    self.assertEqual(m.initial_transfer(None,owners,cases,m.PREVIOUS_SHA,m.SHA,m.CARRY_ATOMS)[1],m.CARRY_ATOMS);empty.assert_called_once()
    (jobs/units[1]/'status.json').write_text('{}')
    with self.assertRaisesRegex(ValueError,'CHECKPOINT_ALREADY_EXISTS'):m.initial_transfer(None,owners,cases,m.PREVIOUS_SHA,m.SHA,m.CARRY_ATOMS)
    (jobs/units[1]/'status.json').unlink();rows.side_effect=lambda *a:m.CARRY_ATOMS+1
    with self.assertRaisesRegex(ValueError,'COST_CHANGED'):m.initial_transfer(None,owners,cases,m.PREVIOUS_SHA,m.SHA,m.CARRY_ATOMS)
if __name__=='__main__':unittest.main()

class Retire(unittest.TestCase):
 def setUp(self):
    import contextlib,hashlib
    self.addCleanup(patch.stopall);self.r=load('retire-zero-dispatch');self.t=Path(self.enterContext(tempfile.TemporaryDirectory()));self.run=str(uuid.uuid4());self.m=Mock()
    self.m.MANIFEST=m.MANIFEST;self.m.STATE=self.t/'old';self.m.ROOT=self.t/'release';self.m.JOBS=self.t/'jobs';self.m.PERMITS=self.t/'perm';self.m.OPS=self.t;self.m.SHA=m.PREVIOUS_SHA
    self.m.STATE.mkdir();self.m.JOBS.mkdir();self.m.PERMITS.mkdir();self.m.digest=m.digest;self.m.rub=m.rub;self.m.safe_file=lambda p,*_:p.read_bytes()
    self.m.atomic_json=lambda p,v:p.write_text(json.dumps(v));patch.object(self.r,'PENDING',m.digest(self.run.encode())).start()
    j=dict(run=self.run,phase='start_requested',retriedPrestart='observed')
    ev=b'original evidence';st=dict(evidence=m.digest(ev),jobs=[j]);self.m.state_summary.return_value=({'1':'PASS',**{str(i):'FAIL' for i in range(2,6)}},self.r.EXPECTED,[{'status':'PASS' if i<10 else 'FAIL','calls':2 if i<5 else 0} for i in range(14)])
    d={'dataset':'empty_workspace','runId':self.run}
    self.wd=self.m.STATE/self.run;self.folder=self.m.JOBS/self.run;self.wd.mkdir();self.folder.mkdir()
    for path,b in [(self.m.STATE/'lock',b'x'),(self.m.STATE/'campaign.json',json.dumps(st).encode()),(self.m.STATE/'offline.json',ev),(self.wd/'draft.json',json.dumps(d).encode()),(self.m.PERMITS/('authorization-'+self.run+'.json'),json.dumps(d).encode()),(self.folder/'job.json',b'{}'),(self.wd/('job-'+self.run+'.json'),b'{}'),(self.folder/'evidence.json',ev)]:path.write_bytes(b)
    self.ctl=Mock();pf=Mock();pf.dataset_account.side_effect=lambda ds:ds;self.m.owner_for.side_effect=lambda db,ds:ds+'-owner'
    self.m.environment.return_value=(self.ctl,pf,Mock(),{'sourceSha256':'a'*64});self.m.prove_group.return_value=[str(uuid.uuid4()) for _ in range(7)];self.m.native.return_value.lock=contextlib.nullcontext;self.m.failed_before_worker.return_value='b'*32
    def control(cmd):
        if cmd.startswith('paid pause '):(self.m.PERMITS/('paused-'+self.run)).write_text('1\n');return {'phase':'paused'}
        return {'phase':'approved'}
    self.ctl.root_request.side_effect=control
 def test_no_start_and_reentry_preserves_prior(self):
    original=(self.m.STATE/'campaign.json').read_bytes();self.r.close(self.m);self.r.close(self.m);self.assertEqual(original,(self.m.STATE/'campaign.json').read_bytes())
    proof=json.loads((self.m.STATE/('retired-for-'+self.r.CANDIDATE+'.json')).read_text());self.assertEqual(proof['notDispatched'],7);self.assertEqual(proof['spentAtoms'],1064352400)
    self.assertEqual(self.ctl.root_request.call_args_list.count(unittest.mock.call('paid pause '+self.run)),1)
    self.assertFalse(any('start' in c.args[0] for c in self.ctl.root_request.call_args_list))
 def test_cost_or_unknown_delivery_cannot_retire(self):
    self.m.empty_admission.side_effect=ValueError('UNRESOLVED_CHARGE')
    with self.assertRaisesRegex(ValueError,'UNRESOLVED_CHARGE'):self.r.close(self.m)
    self.assertFalse((self.m.PERMITS/('paused-'+self.run)).exists());self.assertFalse(any(self.m.STATE.glob('retired-for-*')))
