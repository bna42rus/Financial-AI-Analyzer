"""Bounded paid operator: synthetic receipts only, no live calls."""
import copy,json,tempfile,unittest,sys,subprocess,os
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace as N
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import campaign as core,authority09 as A,route08 as G,field07 as F,focused06,recovery05 as R
import test_route08 as previous
from test_recovery05 import write,H,unit
class Authority(unittest.TestCase):
 def make(self,td):
  h=previous.Router.make(self,td);h.a.sha=A.BASE;h.file=h.m.STATE/A.BASE/G.PACKAGE/G.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  with patch.object(R,'dbcheck',lambda *a:None),patch.object(G,'PREV_JOURNAL',h.synthetic06):self.assertEqual(G.plan(h.m,h),0)
  first=True;left=A.PREV_SPENT;calls=24
  rows=sum(len(j['turns']) for j in h.state['jobs']);i=0
  for j in h.state['jobs']:
   rr=h.report(j);sv=cv=0
   for r in rr['results']:
    i+=1;t=j['turns'][r['id']];n=left if i==rows else A.PREV_SPENT//rows;c=calls if i==rows else 2 if i<=3 else 1
    calls-=c;left-=n;r.update(calls=c,spentAtoms=str(n));t['observed']=copy.deepcopy(r);cv+=c;sv+=n
   rr.update(spentAtoms=str(sv),modelCalls=cv,projectSpentAtoms=str(A.PREV_SPENT));j.update(spent=str(sv),calls=cv);h.native[j['run']]=rr
  write(h.file,h.state);h.a=N(mode='run',dataset='all',package=A.PACKAGE,trial=A.TRIAL,sha='cc'*20,slots=3,max_rub=A.CAP,confirm='targeted-authority-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/A.PACKAGE/A.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  h.cases=json.loads((HERE/'authority09.json').read_text())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'authority09.json').read_bytes());h.sent=[];h.input=[];h.net={}
  h.m.load=lambda p:{'route08.py':G,'field07.py':F,'recovery05.py':R,'focused06.py':focused06}[p.name];return h
 def test_closed_predecessors_only_immutable_and_idempotent(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);pr=json.loads((h.m.STATE/'active-trial.json').read_bytes());before=Path(pr['trialPath']).read_bytes()
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    self.assertEqual(A.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(11,11,10))
    self.assertEqual(A.plan(h.m,h),4);self.assertEqual(len(h.sent),11);self.assertEqual(Path(pr['trialPath']).read_bytes(),before)
 def test_held_or_mismatched_budget_stops_before_new_requests(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);r=h.native[h.state['jobs'][-1]['run']]
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    for k,v in [('projectHeldAtoms','1'),('spentAtoms','0'),('modelCalls',0)]:
     old=r[k];r[k]=v
     with self.assertRaisesRegex(ValueError,'PREDECESSOR'):A.plan(h.m,h)
     r[k]=old
    h.a.max_rub='60.01'
    with self.assertRaisesRegex(ValueError,'SCOPE'):A.plan(h.m,h)
    self.assertFalse(h.sent)
 def test_cli_shell_from_outside_checkout(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+A.BASE+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-authority',str(root),sha,tree,'--update-from',A.BASE,'--package',A.PACKAGE,'--trial',A.TRIAL,'--slots','3','--max-rub',A.CAP,'--confirm','targeted-authority-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   r=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(r.returncode,0,r.stderr);self.assertIn('AUTHORITY_SERVICE=cashneuro-advice-authority-',r.stdout);obs=(t/'observed').read_text()
   if sha!=A.BASE:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   self.assertIn('staging_owner.py targeted-authority '+sha,obs);self.assertNotIn('--wait',obs);self.assertNotIn('offline start',obs)
   cmd[-3]='60.01';self.assertNotEqual(subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode,0);self.assertEqual(obs,(t/'observed').read_text())
