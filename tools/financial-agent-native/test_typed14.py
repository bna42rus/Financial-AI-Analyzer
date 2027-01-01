import copy,json,tempfile,unittest,sys,subprocess,os
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace as N
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import campaign as core,typed14 as C,memory13 as I,context12 as K,independent11 as J,reason10 as E,authority09 as A,route08 as G,field07 as F,focused06,recovery05 as R
import test_memory13 as previous
from test_recovery05 import write,H
class Contract(unittest.TestCase):
 def make(self,td):
  h=previous.Contract.make(self,td);h.a.sha=C.BASE;h.file=h.m.STATE/C.BASE/I.PACKAGE/I.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  org=h.grade_response
  def grades(c,n,t,o):
   out=org(c,n,t,o)
   return {**out,'status':'FAIL'} if (c,n) in {('distant-deposit',7),('separate-scenarios',3)} else out
  h.grade_response=grades
  with patch.object(R,'dbcheck',lambda *a:None),patch.object(G,'PREV_JOURNAL',h.synthetic06):self.assertEqual(I.plan(h.m,h),3)
  h.grade_response=org
  left=3200178602;calls=16;rows=sum(sum(t.get('status')!='BLOCKED_DEPENDENCY' for t in j['turns'].values()) for j in h.state['jobs']);i=0
  for j in h.state['jobs']:
   rr=h.report(j);sv=cv=0
   for r in rr['results']:
    if r['state']=='unseen':continue
    i+=1;t=j['turns'][r['id']];n=left if i==rows else 3200178602//rows;c=calls if i==rows else (1 if calls else 0)
    calls-=c;left-=n;r.update(calls=c,spentAtoms=str(n));t['observed']=copy.deepcopy(r);cv+=c;sv+=n
   rr.update(spentAtoms=str(sv),modelCalls=cv,projectSpentAtoms='3200178602');j.update(spent=str(sv),calls=cv);h.native[j['run']]=rr
  assert {k for k,v in h.state['closed'].items() if v=='FAIL'}=={'distant-deposit','separate-scenarios'};write(h.file,h.state);h.a=N(mode='run',dataset='all',package=C.PACKAGE,trial=C.TRIAL,sha='66'*20,slots=3,max_rub=C.CAP,confirm='targeted-typed-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/C.PACKAGE/C.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  h.cases=json.loads((HERE/'typed14b.json').read_text())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'typed14b.json').read_bytes());h.sent=[];h.input=[];h.net={};h.chat_room=lambda d:dict(owners=1,used=98 if d=='standard_ledger' else 61,pending=0,holds=0);h.capacity=lambda d,remain:(7 if d=='standard_ledger' and 'distant-deposit' in remain else 4)*3*__import__('test_recovery05').unit
  h.m.load=lambda p:{'memory13.py':I,'context12.py':K,'independent11.py':J,'reason10.py':E,'authority09.py':A,'route08.py':G,'field07.py':F,'recovery05.py':R,'focused06.py':focused06}[p.name];return h
 def test_closed_predecessor_and_no_resend(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);pr=json.loads((h.m.STATE/'active-trial.json').read_bytes());before=Path(pr['trialPath']).read_bytes()
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    self.assertEqual(C.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(21,21,7))
    self.assertEqual(h.state['previous']['completedTurns'],19);self.assertEqual(h.state['previous']['spentAtoms'],'3200178602')
    self.assertEqual(C.plan(h.m,h),4);self.assertEqual(len(h.sent),21);self.assertEqual(Path(pr['trialPath']).read_bytes(),before)
 def test_open_or_unknown_previous_is_not_a_new_permit(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);r=h.native[h.state['jobs'][-1]['run']]
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    for k,v in [('projectHeldAtoms','1'),('spentAtoms',str(int(r['spentAtoms'])+1)),('modelCalls',r['modelCalls']+1)]:
     old=r[k];r[k]=v
     with self.assertRaisesRegex(ValueError,'PREDECESSOR'):C.plan(h.m,h)
     r[k]=old
    h.a.max_rub='90.01'
    with self.assertRaisesRegex(ValueError,'SCOPE'):C.plan(h.m,h)
    self.assertFalse(h.sent)
 def test_cli_shell_from_outside_checkout(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+C.INSTALLED+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-typed',str(root),sha,tree,'--update-from',C.INSTALLED,'--package',C.PACKAGE,'--trial',C.TRIAL,'--slots','3','--max-rub',C.CAP,'--confirm','targeted-typed-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   r=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(r.returncode,0,r.stderr);self.assertIn('TYPED_SERVICE=cashneuro-advice-typed-',r.stdout);obs=(t/'observed').read_text()
   if sha!=C.INSTALLED:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   self.assertIn('staging_owner.py targeted-typed '+sha,obs);self.assertEqual(obs.count('/watch-typed.py '+sha),1);self.assertNotIn('--wait',obs);self.assertNotIn('offline start',obs)
   cmd[-3]='90.01';self.assertNotEqual(subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode,0);self.assertEqual(obs,(t/'observed').read_text())

 def test_grading_does_not_pass_wrong_or_unpublished_calculation(self):
  t={'text':'q','expect':'half126','review':'human'};o={'state':'reconciled','status':'completed','calls':1,'question':'q','answer':'result','hasProposal':False}
  self.assertEqual(C.grade('old',2,t,o)['status'],'FAIL')
  o['calculation']={'kind':'deposit','endingMinor':'1260000','input':{'principalRubles':'12000','annualRatePercent':'10','months':6,'capitalization':False}}
  self.assertEqual(C.grade('old',2,t,o)['status'],'PASS');o['calculation']['input']['months']=3;self.assertEqual(C.grade('old',2,t,o)['status'],'FAIL')

 def test_only_assignment_changes_not_text_or_expectations(self):
  def rows(file):return {c['id']:(d,c['turns']) for d,cs in json.loads((HERE/file).read_bytes())['datasets'].items() for c in cs}
  old,new=rows('typed14.json'),rows('typed14b.json');self.assertEqual(set(old),set(new));self.assertEqual({k:t for k,(d,t) in old.items()},{k:t for k,(d,t) in new.items()})
  self.assertEqual({k for k in new if old[k][0]!=new[k][0]},{'separate-scenarios','personal-plan'})
  self.assertEqual([sum(d==v for d,t in new.values()) for v in ['standard_ledger','credit_ledger']],[2,5])
 def test_no_send_on_capacity_unknown_or_an_old_authorization(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *x:None):
   h=self.make(td);ran=[];h.evidence=lambda *a:ran.append('gate');h.chat_room=lambda d:dict(owners=1,pending=0,holds=0,used=99 if d=='standard_ledger' else 61)
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    with self.assertRaisesRegex(ValueError,'CHAT_CAPACITY'):C.plan(h.m,h)
    h.chat_room=lambda d:dict(owners=1,pending=0,holds=1,used=0)
    with self.assertRaisesRegex(ValueError,'ACCOUNT_RECONCILIATION'):C.plan(h.m,h)
    j=h.m.STATE/C.INSTALLED/'typed-v1/diag-typed-14/campaign.json';write(j,{'jobs':[]})
    with self.assertRaisesRegex(ValueError,'ORIGINAL_M14'):C.plan(h.m,h)
    j.unlink();write(h.m.PERMITS/'agent-targeted-authorization-old.json',{'releaseSha':C.INSTALLED})
    with self.assertRaisesRegex(ValueError,'ORIGINAL_M14'):C.plan(h.m,h)
   self.assertFalse(ran);self.assertFalse(h.sent);self.assertFalse(h.file.exists())
 def test_watch_streams_cases_reports_finish_and_never_starts_or_updates(self):
  import runpy
  w=runpy.run_path(str(HERE/'watch-typed.py'));seen=[];cmds=[];state=[True];reports=[]
  def call(cmd):
   cmds.append(cmd)
   if cmd[0].endswith('systemctl'):
    return N(returncode=0,stdout='ActiveState='+('active' if state[0] else 'inactive')+'\nInvocationID='+'d'*32)
   state[0]=False
   if any('--after-cursor' in v for v in cmd):return N(returncode=0,stdout='')
   events=[{'phase':'RUNNING_ISOLATED_TARGETED_TESTS','registeredTurns':21},{'phase':'TYPED_READY','turns':21,'scenarios':7,'capRub':'90.00'},{'case':'case','turn':1,'status':'PASS','calls':1,'spentRub':'0.15'},{'status':'FINISHED','completedTurns':21}]
   return N(returncode=0,stdout='\n'.join(json.dumps({'__CURSOR':'c'+str(i),'MESSAGE':json.dumps(d)}) for i,d in enumerate(events)))
  self.assertEqual(w['watch']('a'*40,10,call,lambda _:None,lambda:10,lambda sha:reports.append(sha) or 0,seen.append),0)
  self.assertEqual(reports,['a'*40]);self.assertTrue(any('case · 1 · PASS' in s for s in seen));self.assertEqual(sum('FINISHED' in s for s in seen),1)
  self.assertFalse(any(any(t in cmd for t in ['start','restart','stop','curl','run']) for cmd in cmds))
 def test_watch_unknown_or_interrupted_never_reports_success(self):
  import runpy
  w=runpy.run_path(str(HERE/'watch-typed.py'));seen=[];reports=[]
  call=lambda cmd:N(returncode=0,stdout='ActiveState=inactive\n' if cmd[0].endswith('systemctl') else json.dumps({'__CURSOR':'err','MESSAGE':'{"status":"STOP_NO_BLIND_RETRY"}'}))
  self.assertEqual(w['watch']('a'*40,10,call,lambda _:None,lambda:10,lambda _:reports.append(1),seen.append),2);self.assertFalse(reports);self.assertTrue(any('повторно' in s for s in seen))
 def test_skipped_predecessor_is_exactly_the_never_sent_child(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);j=next(j for j in h.state['jobs'] if any(t['status']=='BLOCKED_DEPENDENCY' for t in j['turns'].values()));rid=next(k for k,t in j['turns'].items() if t['status']=='BLOCKED_DEPENDENCY');r=next(x for x in h.native[j['run']]['results'] if x['id']==rid)
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    for key,value in [('state','unknown'),('calls',1),('spentAtoms','1')]:
     old=dict(r);r[key]=value
     with self.assertRaises((ValueError,KeyError)):C.plan(h.m,h)
     r.clear();r.update(old)
    self.assertFalse(h.sent)
