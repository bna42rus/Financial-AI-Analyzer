"""Simulated pre-existing paid receipts; does not open any network transport."""
import copy,json,os,subprocess,tempfile,unittest,sys
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import campaign as core,field07 as F,route08 as G,focused06,recovery05 as R
import test_field07 as harness
from test_recovery05 import write,H,unit,permit,U
class Router(unittest.TestCase):
 def make(self,td):
  h=harness.Field.make(self,td);h.a.sha=G.BASE;h.file=h.m.STATE/G.BASE/F.PACKAGE/F.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  h.grade_response=lambda c,i,t,o:dict(status='PASS' if c=='short-deposit-control' else 'REVIEW',checks={},semanticReview=[])
  with patch.object(R,'dbcheck',lambda *a:None):self.assertEqual(F.plan(h.m,h),0)
  costs={('two-deadlines',1):(605376591,1),('two-deadlines',2):(183770796,1),('volatile-side-income',1):(219224155,1),('transport-only',1):(183977855,1),('mixed-exposure',1):(163546869,1),('consumer-repayment-rule',1):(251874051,2),('cash-or-debt',1):(211126198,1),('short-deposit-control',1):(0,0)}
  for j in h.state['jobs']:
   rr=h.report(j);sv=cv=0
   for r in rr['results']:
    t=j['turns'][r['id']];n,c=costs[(t['case'],t['turn'])];r.update(calls=c,spentAtoms=str(n));t['observed']=copy.deepcopy(r);cv+=c;sv+=n
   rr.update(spentAtoms=str(sv),modelCalls=cv,projectSpentAtoms=str(G.PREV_SPENT));j.update(spent=str(sv),calls=cv);h.native[j['run']]=rr
  write(h.file,h.state);h.synthetic06=h.state['previous']['journalSha256'];h.a=N(mode='run',dataset='all',package=G.PACKAGE,trial=G.TRIAL,sha='a1'*20,slots=3,max_rub=G.CAP,confirm='targeted-route-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/G.PACKAGE/G.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  h.cases=json.loads((HERE/'route08.json').read_text())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'route08.json').read_bytes());h.sent=[];h.input=[];h.net={};h.capacity=lambda *a:9*unit
  h.m.load=lambda p:{'field07.py':F,'recovery05.py':R,'focused06.py':focused06}[p.name]
  def prep(j,picks):
   for c in j['chats']:c['epoch']=U()
   j['permit']=permit(h.state,j,picks,h.f[j['ds']])
  h.prepare=prep;return h
 def test_predecessors_cross_checked_and_state_not_replayed(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);prior=json.loads((h.m.STATE/'active-trial.json').read_bytes());before=Path(prior['trialPath']).read_bytes()
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    self.assertEqual(G.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(21,21,15));self.assertEqual(h.state['previous']['spentAtoms'],str(G.PREV_SPENT));self.assertEqual(h.state['capRub'],'60.00')
    self.assertEqual(G.plan(h.m,h),4);self.assertEqual(len(h.sent),21);self.assertEqual(before,Path(prior['trialPath']).read_bytes())
 def test_hold_and_tampered_prior_block_before_dispatch(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);r=h.native[h.state['jobs'][-1]['run']]
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    for k,v in [('projectHeldAtoms','1'),('spentAtoms','999999999'),('modelCalls',99)]:
     old=r[k];r[k]=v
     with self.assertRaisesRegex(ValueError,'PREDECESSOR'):G.plan(h.m,h)
     r[k]=old
    h.a.max_rub='60.01'
    with self.assertRaisesRegex(ValueError,'SCOPE'):G.plan(h.m,h)
    self.assertFalse(h.sent)
 def test_authenticated_scope_not_a_semantic_pass(self):
  t={'text':'q','expect':'changed_topic'};o={'state':'reconciled','status':'completed','question':'q','answer':'первый вариант','calls':1,'hasProposal':False}
  self.assertEqual(G.grade('a',2,t,o)['status'],'FAIL');o['inputBasis']={'topic':'candidate'};self.assertEqual(G.grade('a',2,t,o)['status'],'REVIEW')
  t['expect']='no_private';o['toolSteps']=[{'tool':'analytics.planbasis'}];self.assertEqual(G.grade('a',1,t,o)['status'],'FAIL')
  t['expect']='transport_600';o['answer']='600';self.assertEqual(G.grade('a',1,t,o)['status'],'FAIL')
 def test_cli_shell_from_outside_checkout(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+G.BASE+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-route',str(root),sha,tree,'--update-from',G.BASE,'--package',G.PACKAGE,'--trial',G.TRIAL,'--slots','3','--max-rub',G.CAP,'--confirm','targeted-route-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   r=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(r.returncode,0,r.stderr);self.assertIn('ROUTE_SERVICE=cashneuro-advice-route-',r.stdout);obs=(t/'observed').read_text()
   if sha!=G.BASE:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   self.assertIn('staging_owner.py targeted-route '+sha,obs);self.assertNotIn('--wait',obs);self.assertNotIn('offline start',obs)
   cmd[-3]='60.01';self.assertNotEqual(subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode,0);self.assertEqual(obs,(t/'observed').read_text())
