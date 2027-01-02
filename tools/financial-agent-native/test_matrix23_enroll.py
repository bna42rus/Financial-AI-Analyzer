import importlib.util,json,os,pty,re,subprocess,sys,tempfile,termios,time,unittest
from pathlib import Path
from types import SimpleNamespace as N
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('e23',HERE/'matrix23-enroll.py');E=importlib.util.module_from_spec(spec);spec.loader.exec_module(E)
class Enrollment(unittest.TestCase):
 def harness(self,td):
  d=Path(td);prior=d/'prior';prior.write_text('unchanged');events=[]
  def priv(p):p.mkdir(mode=0o700,exist_ok=True);return p
  def safe(p):self.assertFalse(p.is_symlink());return p
  def write(p,v,exclusive=False):
   if p.exists() and exclusive:self.assertEqual(json.loads(p.read_bytes()),v);return
   p.write_text(json.dumps(v));p.chmod(0o600)
  m=N(STATE=d/'state',ALLOWED=('empty_workspace','standard_ledger','goal_history','credit_ledger'),q=HERE/'staging_owner.py',private=priv,safe=safe,read=lambda p,*x:p.read_bytes(),write=write,show=lambda v:events.append(v),load=lambda p:N(predecessor=lambda st:prior))
  m.STATE.mkdir();io=N(acquire=lambda:None,active=lambda:None,file=d/'campaign.json',resolve=lambda ds:'old-'+ds)
  owners={k:'new-'+k for k in E.PROFILE};seeded=set()
  def ask(k):return dict(email=k+'@example.test',password='private-fixture-only!',dataSet=k,chatSlots=1)
  def own(io,k,a):return owners[k]
  def login(io,a):events.append(('ordinary-session',a['dataSet']))
  def seed(m,sha,k,a,mode):
   events.append((mode,k));
   if mode=='--verify' and k not in seeded:raise ValueError('ACCEPTANCE_SEAL_NOT_READY')
   if mode=='--prepare':self.assertNotIn(k,seeded);seeded.add(k)
  return m,io,prior,owners,seeded,events,dict(ask_account=ask,get_owner=own,login=login,seed=seed)
 def test_idempotent_owner_scoped_setup_ordinary_sessions_no_global_slot(self):
  with tempfile.TemporaryDirectory() as td:
   m,io,p,owners,seeded,ev,opts=self.harness(td);sha='2a'*20
   E.enroll(m,sha,io,**opts);self.assertEqual(seeded,set(E.PROFILE));self.assertEqual(len([x for x in ev if isinstance(x,tuple) and x[0]=='--prepare']),2)
   for ds in E.PROFILE:
    f=E.scope(m,ds);self.assertEqual(f.stat().st_mode&0o777,0o600);self.assertEqual(E.read_profile(m,sha,ds)['userId'],owners[ds]);self.assertNotIn('private-fixture-only!',str(ev))
    with self.assertRaisesRegex(ValueError,'PROFILE_CHANGED'):E.read_profile(m,'ab'*20,ds)
   opts['ask_account']=lambda ds:self.fail('re-prompted instead of immutable binding');E.enroll(m,sha,io,**opts)
   self.assertEqual(len([x for x in ev if isinstance(x,tuple) and x[0]=='--prepare']),2);io.file.write_text('{}');n=len(ev);E.enroll(m,sha,io,**opts);self.assertEqual(len(ev),n+1);self.assertEqual(p.read_text(),'unchanged')
 def test_no_seed_on_collision_wrong_test_or_bad_second_login(self):
  for mode in ('same','old','auth','unverified'):
   with self.subTest(mode),tempfile.TemporaryDirectory() as td:
    m,io,p,owners,seeded,ev,opts=self.harness(td)
    if mode=='same':owners['credit_ledger']=owners['standard_ledger']
    if mode=='old':owners['standard_ledger']='old-standard_ledger'
    if mode=='auth':opts['login']=lambda io,a:E.need(a['dataSet']!='credit_ledger','MATRIX_NORMAL_TEST_SIGNIN_REQUIRED')
    if mode=='unverified':opts['get_owner']=lambda io,ds,a:E.need(False,'MATRIX_ACTIVE_VERIFIED_DEDICATED_TEST_INVITATION_REQUIRED')
    with self.assertRaises(ValueError):E.enroll(m,'12'*20,io,**opts)
    self.assertFalse(seeded);self.assertFalse(E.scope(m,'standard_ledger').exists());self.assertEqual(p.read_text(),'unchanged')
 def test_interruption_reuses_same_owner_after_seed_and_never_replaces_outsider(self):
  with tempfile.TemporaryDirectory() as td:
   m,io,p,owners,seeded,ev,opts=self.harness(td);real=opts['seed']
   def boom(m,sha,ds,a,mode):
    if ds=='credit_ledger':raise ValueError('INTERRUPTED')
    return real(m,sha,ds,a,mode)
   with self.assertRaisesRegex(ValueError,'INTERRUPTED'):E.enroll(m,'ab'*20,io,**{**opts,'seed':boom})
   self.assertEqual(seeded,{'standard_ledger'});before=E.scope(m,'credit_ledger').read_bytes();E.enroll(m,'ab'*20,io,**opts);self.assertEqual(E.scope(m,'credit_ledger').read_bytes(),before);self.assertEqual(seeded,set(E.PROFILE))
   E.scope(m,'credit_ledger').chmod(0o644)
   with self.assertRaisesRegex(ValueError,'PROFILE_FILE_DENIED'):E.read_profile(m,'ab'*20,'credit_ledger')
 def test_private_terminal_does_not_echo_password(self):
  import select
  master,slave=pty.openpty();script="""import fcntl,os,termios,runpy,sys
os.setsid();fcntl.ioctl(0,termios.TIOCSCTTY,0)
a=runpy.run_path(sys.argv[1])['ask']('credit_ledger')
print('CAPTURED' if a['password']=='test-secret-only' and a['email']=='qa@example.test' else 'WRONG')
"""
  proc=subprocess.Popen([sys.executable,'-IB','-c',script,str(HERE/'matrix23-enroll.py')],stdin=slave,stdout=slave,stderr=slave);os.close(slave);transcript=b''
  def until(b):
   nonlocal transcript
   deadline=time.monotonic()+5
   while b not in transcript:
    if not select.select([master],[],[],max(0,deadline-time.monotonic()))[0]:self.fail('TTY timeout')
    transcript+=os.read(master,2048)
  try:
   until(b'email: ');os.write(master,b'qa@example.test\n');until('скрыт'.encode());os.write(master,b'test-secret-only\n');until(b'CAPTURED');self.assertEqual(proc.wait(timeout=5),0);self.assertNotIn(b'test-secret-only',transcript)
  finally:os.close(master);proc.kill();proc.wait()
 def test_binding_requires_ordinary_authentication_and_active_session(self):
  for login,scope,allowed in [('unavailable','active',False),('authenticated','inactive',False),('authenticated','active',True)]:
   with self.subTest(login=login,scope=scope):
    called=[]
    def bridge(p,r,ids,a,cookies,rec):
     called.append(p['path']);self.assertFalse(ids);self.assertNotIn('/finance/analyzer-task',called)
     if p['path']=='/auth/sign-in/email':cookies['fixture']='private';return dict(status=200,body=json.dumps({'status':login}))
     return dict(status=200,body=json.dumps(dict(email=a['email'],scope=scope,capabilities=['finance'])))
    io=N(bridge=N(bridge_http=bridge));acc={'email':'approved@example.test'}
    if allowed:E.sign_in(io,acc)
    else:
     with self.assertRaises(ValueError):E.sign_in(io,acc)
    self.assertEqual(called[-1],'/auth/sign-out')

class Grading(unittest.TestCase):
 def test_positive_negative_uncertain_and_no_tool_are_distinct(self):
  import matrix23 as z
  t={'text':'Тестовый вопрос','expect':'real_negative','review':'причина и число'}
  o={'state':'reconciled','status':'completed','question':t['text'],'answer':'Ответ','calls':1,'hasProposal':False}
  g=z.grade('r',1,t,o);self.assertEqual(g['status'],'REVIEW');self.assertEqual(g['integrationEvidence'],'NO_TYPED_RESULT_CHECK_WORDS')
  calc=lambda v:{**o,'calculation':{'kind':'real_return','realReturnPercent':v}}
  self.assertEqual(z.grade('r',1,t,calc('-6.67'))['integrationEvidence'],'TYPED_EXACT');self.assertEqual(z.grade('r',1,t,calc('-8'))['status'],'FAIL')
  self.assertEqual(z.grade('r',1,t,{**o,'toolSteps':[{'tool':'ledger.select','state':'done','status':'denied'}]})['status'],'REVIEW')
  self.assertEqual(z.grade('r',1,t,{**o,'toolSteps':[{'tool':'ledger.read','state':'done','status':'partial'}]})['status'],'FAIL')
 def test_kopeck_rounding_without_creating_an_unpayable_chat(self):
  import campaign as c
  from test_recovery05 import unit
  sha='f'*40;st=c.new_state(sha,'matrix-v1','diag-matrix-23','50.00',3,['goal_history'],'a','b')
  spent=50*c.ATOM-6*unit
  st['jobs']=[dict(state='closed',spent=str(spent))];case={'id':'fresh','turns':[{},{}]}
  import matrix23 as z
  room=z.grant_room(50*c.ATOM,st['jobs']);self.assertLess(room,6*unit);io=N(cancelled=lambda:False,capacity=lambda d,r:room,prepare=lambda *_:self.fail('unquotable chat'))
  self.assertEqual(c.execute(st,{'goal_history':[case]},unit,io)['status'],'ACCOUNT_CAPACITY_BLOCKED_NO_SEND')
