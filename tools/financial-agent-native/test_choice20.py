import copy,json,os,subprocess,sys,tempfile,unittest
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import choice20 as M,audit19 as A,prism18 as P,test_prism18 as prior,route08 as G,recovery05 as R
from test_recovery05 import H,write,unit
class ChoiceTrial(unittest.TestCase):
 def test_after_m18b(self):self.campaign(False)
 def test_after_m19(self):self.campaign(True)
 def campaign(self,has19):
  self.prior19=has19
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
    self.assertEqual(i,19);write(h.file,h.state);h.grade_response=grade;h.a=N(mode='run',dataset='all',package=A.PACKAGE,trial=A.TRIAL,sha=M.BASE,slots=3,max_rub=A.CAP,confirm='targeted-audit-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/A.PACKAGE/A.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
    h.cases=json.loads((HERE/'audit19.json').read_bytes())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'audit19.json').read_bytes());self.assertEqual(h.meta['questionCorpusSha256'],A.PIN)
    h.sent=[];h.input=[];h.net={};load=h.m.load;h.m.load=lambda f:P if f.name=='prism18.py' else load(f);h.capacity=lambda *_:9*unit;h.chat_room=lambda d:dict(owners=1,used=93 if d=='goal_history' else 99,holds=0,pending=0)

    def choose():
     h.a=N(mode='run',dataset='all',package=M.PACKAGE,trial=M.TRIAL,sha='bc'*20,slots=3,max_rub=M.CAP,confirm='targeted-choice-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/M.PACKAGE/M.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True,exist_ok=True);h.cases=json.loads((HERE/'choice20.json').read_bytes())['datasets'];h.meta['questionCorpusSha256']=M.PIN;h.sent=[];h.net={};h.chat_room=lambda d:dict(owners=1,used=96 if d=='goal_history' else 99,holds=0,pending=0)
    h.m.load=lambda f:A if f.name=='audit19.py' else P if f.name=='prism18.py' else load(f);h.chat_room=lambda d:dict(owners=1,used=92 if d=='goal_history' else 99,holds=0,pending=0)
    if getattr(self,'prior19',False):
     self.assertEqual(A.plan(h.m,h),0);old=h.state;oldfile=h.file
     for j in old['jobs']:
      r=h.report(j);r['projectSpentAtoms']=str(sum(int(jj['spent']) for jj in old['jobs']));h.native[j['run']]=r
    choose()
    if self.prior19:
     marker=h.m.STATE/'active-trial.json';saved=json.loads(marker.read_bytes());write(marker,{**saved,'closed':False})
     with self.assertRaisesRegex(ValueError,'RECONCILIATION'):M.plan(h.m,h)
     self.assertEqual(h.sent,[]);write(marker,saved)
    self.assertEqual(M.plan(h.m,h),0);self.assertEqual(len(h.sent),6);self.assertEqual(len(set(h.sent)),6);self.assertEqual(h.state['previous']['sha'],M.BASE if self.prior19 else A.BASE)
    self.assertEqual(M.plan(h.m,h),4);self.assertEqual(len(h.sent),6)
 def test_shell_invokes_paid_lane_then_observer(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else echo /srv/cashneuro/staging/backend-releases/'+M.BASE+'/apps/api;fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/ops";case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td};cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-choice',str(root),sha,tree,'--update-from',M.BASE,'--package',M.PACKAGE,'--trial',M.TRIAL,'--slots','3','--max-rub',M.CAP,'--confirm','targeted-choice-v1']
   r=subprocess.run(cmd,cwd=t,env=env,text=True,capture_output=True);self.assertEqual(r.returncode,0,r.stderr);obs=(t/'ops').read_text();self.assertIn('staging_owner.py targeted-choice '+sha,obs);self.assertIn('CHOICE_SERVICE=cashneuro-advice-choice-',r.stdout);self.assertIn(' choice\n',obs);self.assertIn('flock -n /var/lib/cashneuro-agent-native/campaign.lock',obs);self.assertNotIn('offline start',obs)
   prior=A.BASE;cmd[cmd.index('--update-from')+1]=prior;sh=t/'systemctl';sh.write_text(sh.read_text().replace(M.BASE,prior));r=subprocess.run(cmd,cwd=t,env=env,text=True,capture_output=True);self.assertEqual(r.returncode,0,r.stderr)
   wrapper=['bash',str(HERE/'choice20-update.sh'),str(root),sha,tree];self.assertEqual(subprocess.run(wrapper,cwd=t,env=env,capture_output=True).returncode,0)
   sh.write_text(sh.read_text().replace(prior,M.BASE));self.assertEqual(subprocess.run(wrapper,cwd=t,env=env,capture_output=True).returncode,0)
   before=(t/'ops').read_bytes();sh.write_text(sh.read_text().replace(M.BASE,'a'*40));self.assertNotEqual(subprocess.run(wrapper,cwd=t,env=env,capture_output=True).returncode,0);self.assertEqual(before,(t/'ops').read_bytes())
   cmd[-3]='26.51';self.assertNotEqual(subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode,0)

 def test_quiescent_gate_rejects_open_and_incomplete_before_update(self):
  import runpy
  guard=runpy.run_path(str(HERE/'choice20-install.py'))
  with tempfile.TemporaryDirectory() as td:
   st=Path(td);q=st/guard['M19']/'audit-v1/diag-audit-19/campaign.json';q.parent.mkdir(parents=True);write(q,dict(blocked=False,jobs=[{'state':'closed'}],closed={'a':'PASS'}));write(st/'active-trial.json',dict(closed=False,trialPath=str(q)))
   with self.assertRaisesRegex(ValueError,'NOT_CLOSED'):guard['predecessor'](st)
   write(st/'active-trial.json',dict(closed=True,trialPath=str(q)))
   with self.assertRaisesRegex(ValueError,'INCOMPLETE'):guard['predecessor'](st)
   write(q,dict(blocked=False,jobs=[{'state':'closed'}],closed={str(i):'REVIEW' for i in range(9)}));self.assertEqual(guard['predecessor'](st),q)
