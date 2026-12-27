"""Synthetic transport boundaries. No real credentials or model; actual Node TS
preflight and existing Python worker bridge participate in the integration test."""
import contextlib,datetime as dt,hashlib,importlib.util,json,os,shutil,socket,subprocess,sys,tempfile,threading,unittest,uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock,patch
from test_operator import m
ROOT=Path(__file__).resolve().parents[2]
def load(name,p):
 spec=importlib.util.spec_from_file_location(name,p);z=importlib.util.module_from_spec(spec);spec.loader.exec_module(z);return z
sc=load('sc_test',ROOT/'scripts/staging-operations/campaign_session.py')
paid=load('paid_test',ROOT/'scripts/staging-operations/paid.py')
class Sessions(unittest.TestCase):
 def setUp(self):
    self.addCleanup(patch.stopall);self.tmp=Path(self.enterContext(tempfile.TemporaryDirectory()));patch.object(sc,'PERMITS',self.tmp).start()
    self.sha='a'*40;self.owners=dict(empty_workspace='first',goal_history='second');self.accounts={d:dict(email=o+'@example.test',password='SYNTHETIC_ONLY',dataSet=d,chatSlots=1) for d,o in self.owners.items()}
    self.http_calls=[];self.wrong=False;self.reject=0;self.held=False;self.records=0;self.now=50;self.fail_send=False;self.calls=0
    self.h=sc.Host(self.sha,self.owners,self.accounts.__getitem__,self.http,clock=lambda:self.now)
    self.rc=patch.object(sc,'blob',side_effect=lambda p:json.loads(p.read_text())).start()
    self.bind()
 def bind(self,ds='empty_workspace'):
    self.run=str(uuid.uuid4());self.rid=str(uuid.uuid4());self.text='Покажи расходы';self.title='Автопроверка: fixture / case'
    self.dp=dict(runId=self.run,dataset=ds,userId=self.owners[ds],expiresAt=(dt.datetime.now(dt.timezone.utc)+dt.timedelta(seconds=90)).isoformat(),requests=[dict(id=self.rid,questionSha256=m.digest_request(self.text))])
    self.h.bind(self.dp,['case'],[self.title],[self.title]);(sc.PERMITS/('authorization-'+self.run+'.json')).write_text(json.dumps(self.dp))
 def http(self,p,run,allowed,a,cookies,rec):
    path=p['path'];self.http_calls.append((a['email'],path));code=200
    if path=='/auth/sign-in/email':
        code=self.reject or 200
        if code==200:cookies['opaque']='fixture:'+a['email']
        data={'status':'authenticated' if code==200 else 'denied'}
    elif path=='/auth/sign-out':cookies.clear();data={}
    elif path=='/session':data={'scope':'active','capabilities':['finance'],'email':'wrong@example.test' if self.wrong else cookies['opaque'].removeprefix('fixture:')}
    elif path=='/health':data={'status':'ok','profile':'finance','analyzerNext':'all-staging','models':{'weak':'ready'}}
    elif path=='/finance/analyzer-state':data=dict(syntheticStrongEligible=True,assistantProtocol='x',taskProtocol='y',providerAvailable=True,customerBudget={'remaining':10000,'extra':0},chats=[])
    elif path=='/finance/operations-page':data=dict(generation='generation',revision='revision',workspaceTotal=0)
    elif path=='/finance/summary':data=dict(generation='generation',revision='revision',categories=[{'role':'expense','name':'Продукты','hidden':False}])
    elif path=='/finance/analyzer-context':data={'filter':{}}
    elif path=='/finance/analyzer-task':
        rec(p['body']['id']);self.calls+=1
        if self.fail_send:raise TimeoutError()
        data={'ok':True}
    else:data={}
    return {'status':code,'body':json.dumps(data),'cookies':[]}
 def ask(self,path,stage='worker',body=None,**override):
    op=dict(op='http',method='GET' if body is None else 'POST',path=path,body=body)
    return self.h.handle({**dict(version=sc.VERSION,sha=self.sha,run=self.run,stage=stage,request=op),**override})
 def test_three_stages_two_groups_one_login_no_http_login_responses_faked(self):
    for _ in range(2):
        self.bind()
        for stage in ['before_grant','before_worker','worker']:
            r=self.ask('/session',stage);self.assertEqual(json.loads(r['body'])['email'],'first@example.test');self.assertEqual(r['cookies'],[])
            with self.assertRaises(ValueError):self.ask('/auth/sign-in/email',stage,{})
    self.assertEqual(sum(p.endswith('/sign-in/email') for _,p in self.http_calls),1)
    self.h.stop();self.assertEqual(sum(p.endswith('/sign-out') for _,p in self.http_calls),1)
 def test_identity_revocation_ttl_and_rate_limit_each_stop_without_retry(self):
    self.reject=429
    with self.assertRaisesRegex(ValueError,'RATE_LIMITED'):self.ask('/session')
    self.reject=0
    with self.assertRaisesRegex(ValueError,'EXPIRED'):self.ask('/session')
    self.bind('goal_history');self.ask('/session');self.wrong=True
    with self.assertRaisesRegex(ValueError,'ACCOUNT_MISMATCH'):self.ask('/session')
    self.wrong=False
    with self.assertRaisesRegex(ValueError,'EXPIRED'):self.ask('/session')
    self.assertEqual(sum(p.endswith('/sign-in/email') for _,p in self.http_calls),2)
    self.h=sc.Host(self.sha,self.owners,self.accounts.__getitem__,self.http,clock=lambda:self.now);self.bind();self.ask('/session');self.now+=sc.LIMIT
    with self.assertRaisesRegex(ValueError,'EXPIRED'):self.ask('/session')
 def test_no_cross_run_write_role_or_mutation_or_question_replay(self):
    before=list(self.http_calls)
    with self.assertRaises(ValueError):self.ask('/session',run=str(uuid.uuid4()))
    with self.assertRaises(ValueError):self.ask('/session',sha='b'*40)
    with self.assertRaises(ValueError):self.ask('/finance/analyzer-context',body={'generation':'x','filter':{}})
    with self.assertRaises(ValueError):self.ask('/finance/analyzer-chat','before_grant',{'create':True,'id':str(uuid.uuid4())})
    with self.assertRaises(ValueError):self.ask('/finance/commit',body={})
    self.assertEqual(before,self.http_calls)
    cid=str(uuid.uuid4());self.ask('/finance/analyzer-chat',body={'id':cid,'create':True});self.ask('/finance/analyzer-chat',body={'id':cid,'title':self.title})
    body=dict(id=self.rid,chatId=cid,chatEpoch='y',text=self.text,generation='g',globalRevision='r')
    for bad in [{**body,'text':'Не тот запрос'},{**body,'proposal':True},{**body,'id':str(uuid.uuid4())}]:
        with self.assertRaises(ValueError):self.ask('/finance/analyzer-task',body=bad)
    self.fail_send=True
    with self.assertRaises(TimeoutError):self.ask('/finance/analyzer-task',body=body)
    with self.assertRaises(ValueError):self.ask('/finance/analyzer-task',body=body)
    self.assertEqual(self.calls,1)
 def test_changed_grant_or_paused_whole_session_cannot_spend(self):
    (sc.PERMITS/('authorization-'+self.run+'.json')).write_text(json.dumps({**self.dp,'userId':'other'}))
    with self.assertRaisesRegex(ValueError,'NOT_APPROVED'):self.ask('/session','worker')
    self.assertFalse(self.http_calls);self.ask('/session','before_grant')
    (sc.PERMITS/('paused-'+self.run)).touch()
    with self.assertRaisesRegex(ValueError,'NOT_APPROVED'):self.ask('/session','before_grant')
 def test_real_ts_preflight_on_private_fd_and_same_session_worker(self):
    # Local nonroot CI executes the exact JS with its own uid; deployed shape is
    # checked here and passes no password, token or cookie through JS stdin/env.
    proc=subprocess.Popen;streams=[]
    def run(args,**opt):
        self.assertEqual(args[0],'/usr/bin/node');args=[shutil.which('node'),*args[1:]]
        self.assertGreaterEqual(int(opt['env']['CASHNEURO_PREFLIGHT_SESSION_FD']),3)
        for k in ['user','group','extra_groups']:del opt[k]
        return proc(args,**opt)
    with patch('subprocess.Popen',side_effect=run):
        for group in range(2):
            self.bind()
            for stage in ('before_grant','before_worker'):
                def req(op):
                    self.assertNotIn(op['path'],('/auth/sign-in/email','/auth/sign-out'))
                    return self.h.handle(dict(version=sc.VERSION,sha=self.sha,run=self.run,stage=stage,request=op))
                accounting=dict(price={'version':'cloud-261015-oss120','currency':'RUB','inputRubPerMillion':'15.86','outputRubPerMillion':'61'},spentAtoms='0',heldAtoms='0',limitAtoms=str(m.PER_TURN),acceptanceRequests=1)
                def pf():return sc.run_preflight(ROOT,self.accounts['empty_workspace'],accounting,SimpleNamespace(pw_uid=123,pw_gid=123),{'PATH':os.environ['PATH'],'LANG':'C.UTF-8'},req)
                self.assertTrue(pf().endswith(b'PREFLIGHT_WORKER_OK\n'));accounting['heldAtoms']='1'
                with self.assertRaises(subprocess.CalledProcessError) as err:pf()
                self.assertIn(b'AI_COST_RECONCILIATION_REQUIRED',err.exception.output)
            traces=[]
            def rpc(sha,run,stage,op):return self.h.handle(dict(version=sc.VERSION,sha=sha,run=run,stage=stage,request=op))
            with patch.object(paid.scoped,'rpc',side_effect=rpc):
                left,right=socket.socketpair()
                try:
                    t=threading.Thread(target=paid.serve,args=(left,self.run,{self.rid},self.accounts['empty_workspace'],lambda *_:traces.append(True),self.sha));t.start()
                    sc.frame(right,dict(op='http',method='GET',path='/session',cookie=''));res=sc.read(right,16384)
                    self.assertEqual(res['cookies'],[]);self.assertEqual(json.loads(res['body'])['email'],'first@example.test');self.assertFalse(traces)
                finally:right.close();t.join(2);left.close()
    self.assertEqual(sum(p.endswith('/sign-in/email') for _,p in self.http_calls),1);self.h.stop()
 def test_current_release_cannot_install_new_client(self):
    with self.assertRaises(ValueError):sc.endpoint(sc.FROZEN)
    with contextlib.ExitStack() as stack:self.assertIsNone(m.future_session_host(stack,None,None,None))
 def test_native_peer_role_not_a_generic_root_rpc(self):
    req=dict(run=self.run,sha=self.sha,stage='before_grant')
    real=Path.resolve
    with patch.object(Path,'resolve',lambda p:real(Path(sys.executable)) if str(p) in ('/proc/999/exe','/usr/bin/python3') else real(p)):
        def path(argv):return patch.object(Path,'read_bytes',return_value=b'\0'.join(os.fsencode(str(a)) for a in argv)+b'\0')
        grant=['/usr/bin/python3','-IB',sc.ROOT/'scripts/staging-operations/authorize-acceptance.py','approve-campaign-child',sc.STATE/self.sha/self.run/'draft.json',sc.STATE/self.sha/'offline.json','/run/cashneuro-dialogue.a1234567/operator.py']
        worker=['/usr/bin/python3','-I',sc.ROOT/'scripts/staging-operations/paid.py',self.run]
        with path(grant):
            sc.expected_peer(999,req)
            with self.assertRaises(ValueError):sc.expected_peer(999,{**req,'stage':'worker'})
        with path(worker):
            sc.expected_peer(999,{**req,'stage':'worker'})
            with self.assertRaises(ValueError):sc.expected_peer(999,req)
        with path(['/usr/bin/python3','-I','/other/paid.py',self.run]):
            with self.assertRaises(ValueError):sc.expected_peer(999,{**req,'stage':'worker'})
 def test_new_owner_does_not_rebind_inflight_worker_before_reconciliation(self):
    group=[dict(id='case',fixture='fixture',turns=[{}])];mark=self.tmp/'session-mode.json'
    with patch.object(m,'STATE',self.tmp.parent):
        r=self.dp['runId'];(self.tmp.parent/r).mkdir();self.addCleanup(__import__('shutil').rmtree,self.tmp.parent/r)
        mk=self.tmp.parent/r/'session-mode.json';mk.write_text(json.dumps(dict(version=sc.VERSION,sha=m.SHA,run=r)))
        with patch.object(m,'safe_file',side_effect=lambda p,*_:p.read_bytes()):
            self.h.scope=None;m.register_session_scope(self.h,dict(phase='start_requested',run=r),group,self.dp)
            self.assertIsNone(self.h.scope)
            m.register_session_scope(self.h,dict(phase='approved',run=r),group,self.dp)
            self.assertEqual(self.h.scope['draft'],self.dp)
 def test_candidate_refuses_current_owner_command_before_sudo(self):
    with tempfile.TemporaryDirectory() as td:
        t=Path(td)
        (t/'git').write_text('#!/bin/sh\ncase "$3" in rev-parse) echo '+self.sha+';; merge-base) :;; show) cat '+str(ROOT/'tools/native-dialogue-campaign/operator.py')+';; *) exit 7;; esac\n')
        (t/'sudo').write_text('#!/bin/sh\necho UNEXPECTED_SUDO; exit 70\n')
        (t/'git').chmod(0o700);(t/'sudo').chmod(0o700)
        r=subprocess.run(['/bin/bash',str(ROOT/'tools/native-dialogue-campaign/staging.sh'),str(ROOT),self.sha,'--resume-campaign','--max-rub','100','--confirm','public-model-dialogues-v1'],cwd=t,env={'PATH':str(t)+':/usr/bin:/bin'},capture_output=True)
        self.assertEqual(r.returncode,2);self.assertIn(b'NEW_EXACT_STAGING_RELEASE_REQUIRED',r.stdout);self.assertNotIn(b'UNEXPECTED_SUDO',r.stdout)

class OwnerLoop(unittest.TestCase):
 def test_actual_owner_loop_completes_two_fresh_groups_no_login_wait_and_no_repeated_scenarios(self):
    from test_expired_draft import Recovery
    t=Recovery();t.setUp();self.addCleanup(t.doCleanups)
    patch.object(m.sys,'stdin',Mock(isatty=lambda:True)).start();patch.object(m,'pick_evidence',return_value=t.ev).start();patch.object(m,'gate',return_value={'ok':True,'planned':2220}).start()
    patch.object(m,'owner_for',side_effect=lambda db,ds:ds).start();patch.object(m,'carried_budget',return_value=('c'*64,m.CARRY_ATOMS,set())).start()
    patch.object(m,'initialize_fixture_zone',return_value='Europe/Moscow').start();patch.object(m,'ensure_seal').start()
    patch.object(m,'announce_grant',side_effect=lambda st,owners,e,src:m.grant_record(st,owners,e,src,os.getpid(),int(m.time.time()))).start()
    host=Mock();host.scope=None;patch.object(m,'future_session_host',return_value=host).start()
    wait=patch.object(m,'wait_login_headroom',side_effect=AssertionError('unnecessary password headroom wait')).start();sleeps=patch.object(m.time,'sleep').start()
    phase={};groups=[];captured=[]
    class EndOfTest(Exception):pass
    def make(g,*_):
        if len(groups)==2:raise EndOfTest
        j=t.make(g,False);groups.append(j);return j
    patch.object(m,'make_job',side_effect=make).start()
    def authorize(cmd):
        dp=Path(cmd[4]);d=json.loads(dp.read_text());r=d['runId'];(m.JOBS/r).mkdir()
        (m.PERMITS/('authorization-'+r+'.json')).write_bytes(dp.read_bytes());(m.JOBS/r/'evidence.json').write_bytes(t.ev)
        (m.JOBS/r/'job.json').write_bytes((dp.parent/('job-'+r+'.json')).read_bytes());phase[r]=('approved',len(d['requests']))
    patch.object(m,'authorization_result',side_effect=authorize).start()
    def control(q):
        prefix,op,r=q.split();self.assertEqual(prefix,'paid');p,n=phase[r]
        if op=='status':return dict(phase=p,submitted=n if p=='runner_complete' else 0)
        if op=='start':self.assertEqual(p,'approved');phase[r]=('runner_complete',n);return {'phase':'queued'}
        if op=='pause':(m.PERMITS/('paused-'+r)).write_bytes(b'1\n');return {'phase':'paused'}
        self.fail(q)
    t.ctl.root_request.side_effect=control
    def capture(db,group,j,draft,*args):
        captured.append(j['run']);cases=[s['id'] for s in group];self.assertEqual(cases,j['ids'])
        records=[dict(status='PASS',calls=0,expectedRoute='server',ms=1,inputTokens=0,outputTokens=0) for _ in draft['requests']]
        return dict(closed={k:'PASS' for k in cases},turns=records,calls=0,spentAtoms=0,nativeLogSha256='a'*64)
    patch.object(m,'capture',side_effect=capture).start()
    with self.assertRaises(EndOfTest):t.launch(False)
    wait.assert_not_called();self.assertLessEqual(sum(c.args[0] for c in sleeps.call_args_list),0)
    self.assertEqual([j['run'] for j in groups],captured);self.assertFalse(set(groups[0]['ids']).intersection(groups[1]['ids']))
    self.assertEqual(len(set(captured)),2);self.assertEqual(m.state_summary(json.loads(t.meta.read_text()))[1],2239139200)
