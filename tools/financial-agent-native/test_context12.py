import copy,json,tempfile,unittest,sys,subprocess,os
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace as N
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import campaign as core,context12 as C,independent11 as I,reason10 as E,authority09 as A,route08 as G,field07 as F,focused06,recovery05 as R
import test_independent11 as previous
from test_recovery05 import write,H
class Contract(unittest.TestCase):
 def make(self,td):
  h=previous.Independent.make(self,td);h.a.sha=C.BASE;h.file=h.m.STATE/C.BASE/I.PACKAGE/I.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  with patch.object(R,'dbcheck',lambda *a:None),patch.object(G,'PREV_JOURNAL',h.synthetic06):self.assertEqual(I.plan(h.m,h),0)
  left=7318638465;calls=29;rows=sum(len(j['turns']) for j in h.state['jobs']);i=0
  for j in h.state['jobs']:
   rr=h.report(j);sv=cv=0
   for r in rr['results']:
    i+=1;t=j['turns'][r['id']];n=left if i==rows else 7318638465//rows;c=calls if i==rows else 2 if i<=5 else 1
    calls-=c;left-=n;r.update(calls=c,spentAtoms=str(n));t['observed']=copy.deepcopy(r);cv+=c;sv+=n
   rr.update(spentAtoms=str(sv),modelCalls=cv,projectSpentAtoms='7318638465');j.update(spent=str(sv),calls=cv);h.native[j['run']]=rr
  h.state['closed'].update({'edge-of-filter':'FAIL','bank-then-other':'FAIL'});write(h.file,h.state);h.a=N(mode='run',dataset='all',package=C.PACKAGE,trial=C.TRIAL,sha='44'*20,slots=3,max_rub=C.CAP,confirm='targeted-context-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/C.PACKAGE/C.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  h.cases=json.loads((HERE/'context12.json').read_text())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'context12.json').read_bytes());h.sent=[];h.input=[];h.net={}
  h.m.load=lambda p:{'independent11.py':I,'reason10.py':E,'authority09.py':A,'route08.py':G,'field07.py':F,'recovery05.py':R,'focused06.py':focused06}[p.name];return h
 def test_closed_predecessor_and_no_resend(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);pr=json.loads((h.m.STATE/'active-trial.json').read_bytes());before=Path(pr['trialPath']).read_bytes()
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    self.assertEqual(C.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(14,14,7))
    self.assertEqual(h.state['previous']['completedTurns'],24);self.assertEqual(h.state['previous']['spentAtoms'],'7318638465')
    self.assertEqual(C.plan(h.m,h),4);self.assertEqual(len(h.sent),14);self.assertEqual(Path(pr['trialPath']).read_bytes(),before)
 def test_open_or_unknown_previous_is_not_a_new_permit(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);r=h.native[h.state['jobs'][-1]['run']]
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    for k,v in [('projectHeldAtoms','1'),('spentAtoms','0'),('modelCalls',0)]:
     old=r[k];r[k]=v
     with self.assertRaisesRegex(ValueError,'PREDECESSOR'):C.plan(h.m,h)
     r[k]=old
    h.a.max_rub='45.01'
    with self.assertRaisesRegex(ValueError,'SCOPE'):C.plan(h.m,h)
    self.assertFalse(h.sent)
 def test_cli_shell_from_outside_checkout(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+C.BASE+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-context',str(root),sha,tree,'--update-from',C.BASE,'--package',C.PACKAGE,'--trial',C.TRIAL,'--slots','3','--max-rub',C.CAP,'--confirm','targeted-context-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   r=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(r.returncode,0,r.stderr);self.assertIn('CONTEXT_SERVICE=cashneuro-advice-context-',r.stdout);obs=(t/'observed').read_text()
   if sha!=C.BASE:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   self.assertIn('staging_owner.py targeted-context '+sha,obs);self.assertNotIn('--wait',obs);self.assertNotIn('offline start',obs)
   cmd[-3]='45.01';self.assertNotEqual(subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode,0);self.assertEqual(obs,(t/'observed').read_text())

 def test_missing_visible_maturity_not_a_pass(self):
  o={'question':'q','answer':'Роль неизвестна','state':'reconciled','status':'completed','hasProposal':False,'calls':3,'actionIssues':[{'code':'AGENT_BINDING_ROLE'}]}
  self.assertEqual(C.grade('deposit-change',2,{'text':'q','expect':'deposit_6','review':'смысл'},o)['status'],'FAIL')
 def test_different_registered_maturity_uses_own_oracle(self):
  o={'question':'q','answer':'Итого 15300','state':'reconciled','status':'completed','hasProposal':False,'calls':0,'calculation':{'kind':'deposit','endingMinor':'1530000','input':{'months':3,'principalRubles':'15000','annualRatePercent':'8','capitalization':False}}}
  r=C.grade('changed-calc-control',1,{'text':'q','expect':'deposit_alt','review':'смысл'},o)
  self.assertNotEqual(r['status'],'FAIL',r)
  o['calculation']['input']['months']=6
  self.assertEqual(C.grade('changed-calc-control',1,{'text':'q','expect':'deposit_alt','review':'смысл'},o)['status'],'FAIL')
