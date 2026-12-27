"""Non-dispatching tests for campaign authority and the narrow pre-worker recovery."""
import copy,contextlib,hashlib,importlib.util,json,os,tempfile,unittest,uuid
from pathlib import Path
from unittest.mock import Mock,patch
P=Path(__file__).with_name('operator.py')
def mod(path,name):
 sp=importlib.util.spec_from_file_location(name,path);obj=importlib.util.module_from_spec(sp);sp.loader.exec_module(obj);return obj
m=mod(P,'cn_campaign');a=mod(P.resolve().parents[2]/'scripts/staging-operations/authorize-acceptance.py','cn_authorizer')
class Campaign(unittest.TestCase):
 def setUp(self):
    self.addCleanup(patch.stopall);patch.object(m,'PREVIOUS_SHA',m.SHA).start()
    self.cases=m.load_catalog(P.resolve().parents[2]);self.owners={'empty_workspace':'a','goal_history':'b','standard_ledger':'c'}
    ids=lambda:str(uuid.uuid4());first,second,run=ids(),ids(),ids()
    patch.object(m,'REJECT_RUN_HASH',m.digest(first.encode())).start();patch.object(m,'RESUME_RUN_HASH',m.digest(run.encode())).start()
    j1={'phase':'finished','run':first,'result':{'closed':{},'turns':[],'spentAtoms':0,'calls':0}}
    j2={'phase':'finished','run':second,'result':{'closed':{'deposit-free-edit-and-compare':'FAIL'},'turns':[],'spentAtoms':272973780,'calls':2}}
    self.st=dict(sha=m.SHA,cap=100*10**9,manifest=m.MANIFEST,pack=m.PACK,jobs=[j1,j2]);self.src='a'*64;self.ev=m.digest(b'evidence')
    self.base=Path(self.enterContext(tempfile.TemporaryDirectory()));self.work=self.base/'state';self.jobs=self.base/'jobs';self.perms=self.base/'perm'
    for k,p in [('STATE',self.work),('JOBS',self.jobs),('PERMITS',self.perms)]:p.mkdir();patch.object(m,k,p).start()
    self.gr=m.next_job(self.cases,{'deposit-free-edit-and-compare'},self.st['cap']-272973780);ds=self.gr[0]['dataset'];fx=self.gr[0]['fixture'];ids2=[s['id'] for s in self.gr]
    self.d=dict(version='cashneuro-staging-acceptance-authorization/1',userId=self.owners[ds],sourceSha256=self.src,dataset=ds,quoteAtoms=str(13*m.PER_TURN),runId=run,expiresAt='2040-01-01T00:00:00+00:00',requests=[dict(id=ids(),questionSha256=m.digest_request(t['text'])) for _,_,t in m.paired(self.gr)])
    self.des=dict(version='cashneuro-staging-acceptance-job/1',runId=run,sha=m.SHA,fixture=fx,scenarios=ids2,evidenceSha256=self.ev,corpus='public_dev',fixtureSha256=m.PINS[fx])
    self.j=dict(phase='start_requested',ids=ids2,quote=13*m.PER_TURN,run=run);self.st['jobs'].append(self.j)
    (self.work/run).mkdir();(self.jobs/run).mkdir()
    self.run=run;self.save()
    self.ctl=Mock();self.ctl.root_request.side_effect=self.control
    self.pf=Mock();self.pf.active_sha.return_value=m.SHA
    patch.object(m,'native',return_value=Mock(lock=contextlib.nullcontext)).start()
    patch.object(m,'safe_file',side_effect=lambda p,*a:p.read_bytes()).start()
    self.f=patch.object(m,'failed_before_worker',return_value='e'*32).start()
    self.dbcheck=patch.object(m,'sql',side_effect=lambda _,q:'[0,0,0,0]' if 'json_build_array' in q else '0').start()
 def control(self,cmd):
    if cmd.startswith('paid pause'):
        (self.perms/('paused-'+self.run)).write_bytes(b'1\n');return {'phase':'paused'}
    return {'phase':'approved'}
 def save(self):
    for p,v in [(self.work/self.run/'draft.json',self.d),(self.perms/('authorization-'+self.run+'.json'),self.d),(self.jobs/self.run/'job.json',self.des),(self.work/self.run/('job-'+self.run+'.json'),self.des)]:p.write_text(json.dumps(v))
    (self.jobs/self.run/'evidence.json').write_bytes(b'evidence')
 def resume(self):
    m.reconcile_unstarted(self.st,self.work/'campaign.json',self.ctl,None,self.pf,self.cases,self.j,self.d,self.owners,self.ev,self.src)
 def test_valid_existing_grant_can_start_once(self):
    self.resume();self.assertEqual(self.j['phase'],'approved');self.assertEqual(self.j['retriedPrestart'],'e'*32)
    self.j['phase']='start_requested'
    with self.assertRaisesRegex(ValueError,'REPEATED_START_FAILURE'):self.resume()
    self.assertFalse(any('start ' in c.args[0] for c in self.ctl.root_request.call_args_list))
 def test_expired_keeps_zero_archive_and_never_renews_ids(self):
    self.d['expiresAt']='2000-01-01T00:00:00+00:00';self.save();self.resume()
    self.assertEqual(self.j['phase'],'finished');self.assertTrue(self.j['result']['prestartNoDispatch']['paused']);self.assertEqual(self.j['result']['closed'],{})
    self.assertTrue((self.perms/('paused-'+self.run)).exists());self.assertEqual(m.state_summary(self.st)[1],272973780)
 def test_no_retry_if_any_checkpoint_or_billing(self):
    for name in ['http.log','status.json']:
        p=self.jobs/self.run/name;p.touch()
        with self.assertRaisesRegex(ValueError,'ALREADY_EXISTS'):self.resume()
        p.unlink()
    self.dbcheck.side_effect=lambda _,q:'[0,0,0,1]' if 'json_build_array' in q else '0'
    with self.assertRaisesRegex(ValueError,'NOT_EMPTY'):self.resume()
    self.dbcheck.side_effect=lambda _,q:'[0,0,0,0]' if 'json_build_array' in q else '1'
    with self.assertRaisesRegex(ValueError,'UNRESOLVED_CHARGES'):self.resume()
    self.assertEqual(self.j['phase'],'start_requested')
 def test_registered_originals_cap_and_scope_all_required(self):
    for name,value in [('userId','wrong'),('sourceSha256','wrong'),('quoteAtoms','1'),('requests',list(reversed(self.d['requests'])))]:
        dp=copy.deepcopy(self.d);dp[name]=value
        with self.assertRaises(ValueError):m.prove_group(self.st,self.cases,self.j,dp,self.des,self.owners,self.src,self.ev)
    for k,v in [('fixture','wrong'),('corpus','independent_holdout'),('scenarios',list(reversed(self.des['scenarios'])))]:
        with self.assertRaises(ValueError):m.prove_group(self.st,self.cases,self.j,self.d,{**self.des,k:v},self.owners,self.src,self.ev)
    self.st['cap']=10**9
    with self.assertRaises(ValueError):self.resume()
 def test_ephemeral_owner_grant_not_reusable_or_transferable(self):
    g=m.grant_record(self.st,self.owners,self.ev,self.src,101,1000);m.grant_check(g,self.st,self.owners,self.ev,self.src,101,1000)
    for condition in [({**g,'sha':'old'},101,1000),({**g,'manifest':'new'},101,1000),(g,102,1000),(g,101,1000+m.CAMPAIGN_TTL)]:
        with self.assertRaises(ValueError):m.grant_check(condition[0],self.st,self.owners,self.ev,self.src,*condition[1:])
 def test_distinct_native_role_still_validates_account_and_budget(self):
    path='/run/cashneuro-dialogue.a1234567/operator.py';permit={'sourceSha256':self.src,'dataset':'empty_workspace','quoteAtoms':self.d['quoteAtoms'],'userId':'synth','requests':self.d['requests'],'runId':self.run}
    ctrl=Mock();ctrl.lock=contextlib.nullcontext;ctrl.CONFIG=Path('/not-read-in-test');ctrl.bound_json.return_value={'realm':'staging/finance','sourceSha256':self.src};ctrl.private_file.return_value=P.read_bytes()
    pf=Mock();pf.active_sha.return_value=m.SHA;pf.dataset_account.return_value={'email':'test@example.invalid'}
    diag=Mock();diag.run.return_value='synth';admit=Mock()
    loader=lambda name,file:{'promotion':ctrl,'preflight':pf,'diagnostic':diag,'bounded_campaign':admit}[name]
    with patch.object(a,'load',side_effect=loader),patch.object(a,'root_user'),patch.object(a,'draft',return_value=permit),patch.object(a,'prepare_job') as prepare,patch.object(a,'DIRECTORY',self.perms),patch('builtins.input',side_effect=AssertionError('no typed confirmation')),patch.object(a.sys,'argv',['native','approve-campaign-child','/approved/draft.json','/verified/offline.json',path]),patch.object(m,'show'):
        with self.assertRaises(FileExistsError):a.main() # existing immutable permit must not be overwritten
        (self.perms/('authorization-'+self.run+'.json')).unlink()
        admit.validate_native_child.side_effect=ValueError('bad scope')
        with self.assertRaisesRegex(ValueError,'bad scope'):a.main()
        self.assertFalse((self.perms/('authorization-'+self.run+'.json')).exists())
        admit.validate_native_child.side_effect=None;a.main()
        self.assertEqual(json.loads((self.perms/('authorization-'+self.run+'.json')).read_text()),permit);self.assertEqual(pf.verify_account.call_count,3);self.assertEqual(prepare.call_count,2)
if __name__=='__main__':unittest.main()
