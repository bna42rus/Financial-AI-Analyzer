import copy,json,os,subprocess,sys,tempfile,unittest
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import matrix23 as Z,recipe22 as X,format21 as F,choice20 as M,audit19 as A,prism18 as P,test_prism18 as prior,route08 as G,recovery05 as R
from test_recovery05 import H,write,unit
class MatrixTrial(unittest.TestCase):
 def test_exact_prior_one_credit_chat_replay_and_accounting(self):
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
     h.a=N(mode='run',dataset='all',package=M.PACKAGE,trial=M.TRIAL,sha=F.BASE,slots=3,max_rub=M.CAP,confirm='targeted-choice-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/M.PACKAGE/M.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True,exist_ok=True);h.cases=json.loads((HERE/'choice20.json').read_bytes())['datasets'];h.meta['questionCorpusSha256']=M.PIN;h.sent=[];h.net={};h.chat_room=lambda d:dict(owners=1,used=96 if d=='goal_history' else 99,holds=0,pending=0)
    h.m.load=lambda f:A if f.name=='audit19.py' else P if f.name=='prism18.py' else load(f);h.chat_room=lambda d:dict(owners=1,used=92 if d=='goal_history' else 99,holds=0,pending=0)

    choose();h.grade_response=lambda c,i,t,o:dict(grade(c,i,t,o),status='FAIL' if c=='payment-and-definition' else 'PASS')
    self.assertEqual(M.plan(h.m,h),3);st=h.state;left=1972651627;i=0
    for j in st['jobs']:
     r=h.report(j);pay=calls=0
     for obs in r['results']:
      i+=1;n=3 if i==6 else 1;v=left if i==6 else 200000000;left-=v;pay+=v;calls+=n;obs.update(spentAtoms=str(v),calls=n);j['turns'][obs['id']]['observed']=copy.deepcopy(obs)
     r.update(spentAtoms=str(pay),modelCalls=calls,projectSpentAtoms='1972651627');j.update(spent=str(pay),calls=calls);h.native[j['run']]=r
    self.assertEqual(i,6);write(h.file,st);load2=h.m.load;h.m.load=lambda f:M if f.name=='choice20.py' else load2(f);h.grade_response=grade
    h.a=N(mode='run',dataset='all',package=F.PACKAGE,trial=F.TRIAL,sha='df'*20,slots=3,max_rub=F.CAP,confirm='targeted-format-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/F.PACKAGE/F.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True,exist_ok=True);h.cases=json.loads((HERE/'format21.json').read_bytes())['datasets'];self.assertEqual(H((HERE/'format21.json').read_bytes()),F.PIN);h.meta['questionCorpusSha256']=F.PIN;h.sent=[];h.net={}
    h.chat_room=lambda d:dict(owners=1,used=100 if d=='credit_ledger' else 92,holds=0,pending=0)
    with self.assertRaisesRegex(ValueError,'CHAT_CAPACITY'):F.plan(h.m,h)
    self.assertEqual(h.sent,[]);h.chat_room=lambda d:dict(owners=1,used=99 if d=='credit_ledger' else 92,holds=0,pending=0)
    h.a.sha=X.BASE;h.file=h.m.STATE/X.BASE/F.PACKAGE/F.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True,exist_ok=True);h.grade_response=lambda c,i,t,o:dict(grade(c,i,t,o),status='FAIL' if (c,i)==('money-and-term',2) else 'PASS')
    self.assertEqual(F.plan(h.m,h),3);st=h.state;left=3035723357;i=0
    for j in st['jobs']:
     r=h.report(j);pay=calls=0
     for obs in r['results']:
      i+=1;n=1 if i==6 else 2;v=left if i==6 else 400000000;left-=v;pay+=v;calls+=n;obs.update(spentAtoms=str(v),calls=n);j['turns'][obs['id']]['observed']=copy.deepcopy(obs)
     r.update(spentAtoms=str(pay),modelCalls=calls,projectSpentAtoms='3035723357');j.update(spent=str(pay),calls=calls);h.native[j['run']]=r
    self.assertEqual(i,6);write(h.file,st);prev=h.m.load;h.m.load=lambda f:F if f.name=='format21.py' else prev(f);h.grade_response=grade
    h.a=N(mode='run',dataset='all',package=X.PACKAGE,trial=X.TRIAL,sha='ea'*20,slots=3,max_rub=X.CAP,confirm='targeted-recipe-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/X.PACKAGE/X.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True);h.cases=json.loads((HERE/'recipe22.json').read_bytes())['datasets'];h.meta['questionCorpusSha256']=X.PIN;h.sent=[];h.net={}
    self.assertEqual(H((HERE/'recipe22.json').read_bytes()),X.PIN)
    h.chat_room=lambda d:dict(owners=1,used=98,holds=0,pending=0)
    with self.assertRaisesRegex(ValueError,'CHAT_CAPACITY'):X.plan(h.m,h)
    self.assertEqual(h.sent,[])
    def rooms(d):
     self.assertEqual(d,'goal_history');return dict(owners=1,used=95,holds=0,pending=0)
    h.chat_room=rooms;h.a.sha=Z.BASE;h.file=h.m.STATE/Z.BASE/X.PACKAGE/X.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True,exist_ok=True);self.assertEqual(X.plan(h.m,h),0);st=h.state;left=3183932616;i=0
    for j in st['jobs']:
     r=h.report(j);pay=calls=0
     for obs in r['results']:
      i+=1;n=2;v=left if i==6 else 400000000;left-=v;pay+=v;calls+=n;obs.update(spentAtoms=str(v),calls=n);j['turns'][obs['id']]['observed']=copy.deepcopy(obs)
     r.update(spentAtoms=str(pay),modelCalls=calls,projectSpentAtoms='3183932616');j.update(spent=str(pay),calls=calls);h.native[j['run']]=r
    self.assertEqual(i,6);write(h.file,st);oldfile=h.file;orig=oldfile.read_bytes();old=h.m.load;h.m.load=lambda p:X if p.name=='recipe22.py' else old(p)
    h.a=N(mode='run',dataset='all',package=Z.PACKAGE,trial=Z.TRIAL,sha='ee'*20,slots=3,max_rub=Z.CAP,confirm='targeted-matrix-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/Z.PACKAGE/Z.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True);h.cases=json.loads((HERE/'matrix23.json').read_bytes())['datasets'];h.meta['questionCorpusSha256']=Z.PIN;h.sent=[];h.net={}
    self.assertEqual(H((HERE/'matrix23.json').read_bytes()),Z.PIN)
    h.chat_room=lambda d:dict(owners=1,used=99 if d=='goal_history' else 0,holds=0,pending=0)
    with self.assertRaisesRegex(ValueError,'CHAT_CAPACITY'):Z.plan(h.m,h)
    self.assertEqual(h.sent,[]);h.matrixProfiles=False
    def rooms23(d):
     self.assertTrue(h.matrixProfiles);self.assertNotEqual(d,'empty_workspace');return dict(owners=1,used=98 if d=='goal_history' else 0,holds=0,pending=0)
    h.chat_room=rooms23;h.capacity=lambda *_:6*unit;self.assertEqual(Z.plan(h.m,h),0);self.assertEqual(len(h.state['jobs']),18);self.assertEqual(len(set(h.sent)),36);self.assertEqual(len(h.state['closed']),18);self.assertEqual(h.state['previous']['spentAtoms'],'3183932616');self.assertEqual(Z.plan(h.m,h),4);self.assertEqual(len(h.sent),36);self.assertEqual(oldfile.read_bytes(),orig)
 def test_shell_invokes_paid_lane_then_observer(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else echo /srv/cashneuro/staging/backend-releases/'+Z.BASE+'/apps/api;fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/ops";case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td};cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-matrix',str(root),sha,tree,'--update-from',Z.BASE,'--package',Z.PACKAGE,'--trial',Z.TRIAL,'--slots','3','--max-rub',Z.CAP,'--confirm','targeted-matrix-v1']
   r=subprocess.run(cmd,cwd=t,env=env,text=True,capture_output=True);self.assertEqual(r.returncode,0,r.stderr);obs=(t/'ops').read_text();self.assertIn('staging_owner.py targeted-matrix '+sha,obs);self.assertIn('MATRIX_SERVICE=cashneuro-advice-matrix-',r.stdout);self.assertIn(' matrix\n',obs);self.assertLess(obs.index('matrix23-enroll.py'),obs.index('systemd-run'));self.assertIn('flock -n /var/lib/cashneuro-agent-native/campaign.lock',obs);self.assertNotIn('offline start',obs)

   wrap=['bash',str(HERE/'matrix23-update.sh'),str(root),sha,tree];r=subprocess.run(wrap,cwd=t,env=env,capture_output=True);self.assertEqual(r.returncode,0,r.stderr)
   sh=t/'systemctl';before=(t/'ops').read_bytes();sh.write_text(sh.read_text().replace(Z.BASE,M.BASE));self.assertNotEqual(subprocess.run(wrap,cwd=t,env=env,capture_output=True).returncode,0);self.assertEqual(before,(t/'ops').read_bytes())
 def test_predeploy_closed_marker(self):
  import runpy
  g=runpy.run_path(str(HERE/'matrix23-install.py'))
  with tempfile.TemporaryDirectory() as td:
   st=Path(td);p=st/Z.BASE/'recipe-v1/diag-recipe-22/campaign.json';p.parent.mkdir(parents=True);write(p,dict(blocked=False,jobs=[{'state':'closed'}],closed={str(i):'REVIEW' for i in range(3)}));write(st/'active-trial.json',dict(closed=False,trialPath=str(p)))
   with self.assertRaisesRegex(ValueError,'NOT_CLOSED'):g['predecessor'](st)
   write(st/'active-trial.json',dict(closed=True,trialPath=str(p)));self.assertEqual(g['predecessor'](st),p)
