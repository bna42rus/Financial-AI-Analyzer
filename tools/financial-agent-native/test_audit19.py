import copy,json,os,subprocess,sys,tempfile,unittest
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import audit19 as A,prism18 as P,test_prism18 as prior,route08 as G,recovery05 as R
from test_recovery05 import H,write,unit
class AuditTrial(unittest.TestCase):
 def test_chain_capacity_and_replay(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=prior.Prism.fixture(self,td);h.a.sha=A.BASE;h.file=h.m.STATE/A.BASE/P.PACKAGE/P.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True);grade=h.grade_response
   h.grade_response=lambda c,i,t,o:dict(grade(c,i,t,o),status='FAIL' if (c,i)==('inflation-relations',1) else 'PASS')
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    self.assertEqual(P.plan(h.m,h),3);left=6040202029;i=0
    for j in h.state['jobs']:
     r=h.report(j);cost=calls=0
     for obs in r['results']:
      if obs['state']=='unseen':continue
      i+=1;pay=left if i==19 else 250000000;left-=pay;n=2 if i<=8 else 1;cost+=pay;calls+=n;obs.update(spentAtoms=str(pay),calls=n);j['turns'][obs['id']]['observed']=copy.deepcopy(obs)
     r.update(spentAtoms=str(cost),modelCalls=calls,projectSpentAtoms='6040202029');j.update(spent=str(cost),calls=calls);h.native[j['run']]=r
    self.assertEqual(i,19);write(h.file,h.state);h.grade_response=grade;h.a=N(mode='run',dataset='all',package=A.PACKAGE,trial=A.TRIAL,sha='ba'*20,slots=3,max_rub=A.CAP,confirm='targeted-audit-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/A.PACKAGE/A.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
    h.cases=json.loads((HERE/'audit19.json').read_bytes())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'audit19.json').read_bytes());self.assertEqual(h.meta['questionCorpusSha256'],A.PIN)
    h.sent=[];h.input=[];h.net={};load=h.m.load;h.m.load=lambda f:P if f.name=='prism18.py' else load(f);h.capacity=lambda *_:9*unit;h.chat_room=lambda d:dict(owners=1,used=93 if d=='goal_history' else 99,holds=0,pending=0)
    with self.assertRaisesRegex(ValueError,'CHAT_CAPACITY'):A.plan(h.m,h)
    self.assertFalse(h.sent);h.chat_room=lambda d:dict(owners=1,used=92 if d=='goal_history' else 99,holds=1,pending=0)
    with self.assertRaisesRegex(ValueError,'ACCOUNT_RECONCILIATION'):A.plan(h.m,h)
    self.assertFalse(h.sent);h.chat_room=lambda d:dict(owners=1,used=92 if d=='goal_history' else 99,holds=0,pending=0);self.assertEqual(A.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(17,17,9));self.assertEqual(h.state['previous']['spentAtoms'],'6040202029');self.assertEqual(A.plan(h.m,h),4);self.assertEqual(len(h.sent),17)
 def test_shell_invokes_paid_lane_then_observer(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else echo /srv/cashneuro/staging/backend-releases/'+A.BASE+'/apps/api;fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/ops";case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td};cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-audit',str(root),sha,tree,'--update-from',A.BASE,'--package',A.PACKAGE,'--trial',A.TRIAL,'--slots','3','--max-rub',A.CAP,'--confirm','targeted-audit-v1']
   r=subprocess.run(cmd,cwd=t,env=env,text=True,capture_output=True);self.assertEqual(r.returncode,0,r.stderr);obs=(t/'ops').read_text();self.assertIn('staging_owner.py targeted-audit '+sha,obs);self.assertIn('AUDIT_SERVICE=cashneuro-advice-audit-',r.stdout);self.assertIn(' audit\n',obs);self.assertNotIn('offline start',obs)
   cmd[-3]='40.01';self.assertNotEqual(subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode,0)
 def test_independent_math_grades(self):
  t={'expect':'equal','text':'q','review':'read'};o={'question':'q','answer':'Реальный прирост — 0%.','state':'reconciled','status':'completed','hasProposal':False,'calls':1}
  r=A.grade('equal-and-unequal',1,t,o);self.assertEqual(r['status'],'REVIEW');self.assertFalse(r['methodEvidence'])
  self.assertEqual(A.grade('equal-and-unequal',1,t,{**o,'answer':'Реальная доходность 11%.'})['status'],'FAIL')
 def test_actual_observer_cli_for_new_lane_and_reconnect(self):
  import runpy
  watch=runpy.run_path(str(HERE/'watch-typed.py'));head='a'*40;unitname='cashneuro-advice-audit-'+head[:12]+'.service';cmd=['/usr/bin/python3','-IB',str(HERE/'watch-typed.py'),'--unit',head,'audit'];self.assertEqual(subprocess.check_output(cmd,text=True).strip(),unitname)
  for started in (100,0):
   seen=[];calls=[];last={'n':0}
   def op(argv):
    calls.append(argv)
    if argv[0].endswith('systemctl'):return N(returncode=0,stdout='ActiveState=inactive\nInvocationID=\n')
    last['n']+=1;rows=[{'phase':'CHAT_ROOM','dataset':'goal_history','free':12,'required':8},{'phase':'AUDIT_READY','scenarios':9,'turns':17,'capRub':'40.00'},{'case':'proof-of-operands','turn':1,'status':'PASS','calls':2,'spentRub':'0.41'},{'status':'FINISHED'}] if last['n']==1 else []
    return N(returncode=0,stdout='\n'.join(json.dumps({'__CURSOR':str(i+1),'MESSAGE':json.dumps(row)}) for i,row in enumerate(rows)))
   self.assertEqual(watch['watch'](head,started,op,lambda *a:None,lambda:100,lambda s:0,seen.append,8,'audit'),0)
   self.assertTrue(any('1/17' in s for s in seen));self.assertTrue(all(cmd[0] in ('/usr/bin/systemctl','/usr/bin/journalctl') for cmd in calls))
