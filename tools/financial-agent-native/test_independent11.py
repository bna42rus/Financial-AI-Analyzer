import copy,json,tempfile,unittest,sys,subprocess,os
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace as N
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import campaign as core,independent11 as I,reason10 as E,authority09 as A,route08 as G,field07 as F,focused06,recovery05 as R
import test_evidence10 as previous
from test_recovery05 import write,H
class Independent(unittest.TestCase):
 def make(self,td):
  h=previous.Evidence.make(self,td);h.a.sha=I.BASE;h.file=h.m.STATE/I.BASE/E.PACKAGE/E.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  with patch.object(R,'dbcheck',lambda *a:None),patch.object(G,'PREV_JOURNAL',h.synthetic06):self.assertEqual(E.plan(h.m,h),0)
  left=1785960639;calls=9;rows=sum(len(j['turns']) for j in h.state['jobs']);i=0
  for j in h.state['jobs']:
   rr=h.report(j);sv=cv=0
   for r in rr['results']:
    i+=1;t=j['turns'][r['id']];n=left if i==rows else 1785960639//rows;c=calls if i==rows else 2 if i<=1 else 1
    calls-=c;left-=n;r.update(calls=c,spentAtoms=str(n));t['observed']=copy.deepcopy(r);cv+=c;sv+=n
   rr.update(spentAtoms=str(sv),modelCalls=cv,projectSpentAtoms='1785960639');j.update(spent=str(sv),calls=cv);h.native[j['run']]=rr
  write(h.file,h.state);h.a=N(mode='run',dataset='all',package=I.PACKAGE,trial=I.TRIAL,sha='33'*20,slots=3,max_rub=I.CAP,confirm='targeted-independent-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/I.PACKAGE/I.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  h.cases=json.loads((HERE/'independent11.json').read_text())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'independent11.json').read_bytes());h.sent=[];h.input=[];h.net={}
  h.m.load=lambda p:{'reason10.py':E,'authority09.py':A,'route08.py':G,'field07.py':F,'recovery05.py':R,'focused06.py':focused06}[p.name];return h
 def test_closed_predecessor_and_no_resend(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);pr=json.loads((h.m.STATE/'active-trial.json').read_bytes());before=Path(pr['trialPath']).read_bytes()
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    self.assertEqual(I.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(24,24,12))
    self.assertEqual(h.state['previous']['completedTurns'],8);self.assertEqual(h.state['previous']['spentAtoms'],'1785960639')
    self.assertEqual(I.plan(h.m,h),4);self.assertEqual(len(h.sent),24);self.assertEqual(Path(pr['trialPath']).read_bytes(),before)
 def test_open_or_unknown_previous_is_not_a_new_permit(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);r=h.native[h.state['jobs'][-1]['run']]
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    for k,v in [('projectHeldAtoms','1'),('spentAtoms','0'),('modelCalls',0)]:
     old=r[k];r[k]=v
     with self.assertRaisesRegex(ValueError,'PREDECESSOR'):I.plan(h.m,h)
     r[k]=old
    h.a.max_rub='60.01'
    with self.assertRaisesRegex(ValueError,'SCOPE'):I.plan(h.m,h)
    self.assertFalse(h.sent)
 def test_cli_shell_from_outside_checkout(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+I.BASE+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-independent',str(root),sha,tree,'--update-from',I.BASE,'--package',I.PACKAGE,'--trial',I.TRIAL,'--slots','3','--max-rub',I.CAP,'--confirm','targeted-independent-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   r=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(r.returncode,0,r.stderr);self.assertIn('INDEPENDENT_SERVICE=cashneuro-advice-independent-',r.stdout);obs=(t/'observed').read_text()
   if sha!=I.BASE:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   self.assertIn('staging_owner.py targeted-independent '+sha,obs);self.assertNotIn('--wait',obs);self.assertNotIn('offline start',obs)
   cmd[-3]='60.01';self.assertNotEqual(subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode,0);self.assertEqual(obs,(t/'observed').read_text())

 def test_clock_guard_uses_actual_observed_month(self):
  for d in ('2026-10-01','2026-12-31','2027-01-01','2027-09-30'):self.assertTrue(I.fixture_october_is_current(d))
  for d in ('2026-09-30','2027-10-01','2028-01-01'):self.assertFalse(I.fixture_october_is_current(d))
 def test_corpus_independent_of_answers_and_no_rolling_or_empty_fixture(self):
  import hashlib,uuid
  raw=(HERE/'independent11.json').read_bytes();v=json.loads(raw)['datasets'];self.assertEqual(H(raw),I.PIN)
  self.assertEqual(v['empty_workspace'],[]);self.assertEqual(v['goal_history'],[])
  texts=[t['text'] for cs in v.values() for c in cs for t in c['turns']]
  self.assertEqual(len(texts),len(set(texts)));self.assertEqual(len(texts),24)
  self.assertEqual(max(len(c['turns']) for cs in v.values() for c in cs),3)
  for f in ('authority09.json','reason10.json'):
   prior=[t['text'] for cs in json.loads((HERE/f).read_bytes())['datasets'].values() for c in cs for t in c['turns']];self.assertFalse(set(texts)&set(prior))
 def test_grading_uses_sealed_selector_and_refuses_foreign_evidence(self):
  def check(e,o):return I.grade('x',1,{'text':'x','expect':e,'review':'Проверить смысл.'},{'state':'reconciled','question':'x','answer':'Разбор','status':'completed','hasProposal':False,'calls':0,**o})
  sel={'exactLabels':[1],'query':{'filter':{'bankId':'tbank','from':'2026-10-01','through':'2026-10-31','amountBasis':'absolute_operation','amountThrough':'240000'},'metric':'expenses','grouping':'none'},'analysis':{'value':'240000'},'foodCategoryVerified':True}
  self.assertEqual(check('inclusive_food',sel)['status'],'PASS')
  self.assertEqual(check('inclusive_food',{**sel,'exactLabels':[3]})['status'],'FAIL')
  self.assertEqual(check('private_off',{'toolSteps':[{'tool':'ledger.query'}]})['status'],'FAIL')
  self.assertEqual(check('read_advice',{'calls':1})['status'],'REVIEW')
  self.assertEqual(check('read_advice',{'calls':1,'answer':'Любые другие слова.'})['status'],'REVIEW')
 def test_failed_dialogue_never_stops_independent_dialogues(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td)
   h.grade_response=lambda c,i,t,o:{'status':'FAIL' if c=='edge-of-filter' and i==1 else 'REVIEW','checks':{},'semanticReview':[]}
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    self.assertEqual(I.plan(h.m,h),3);self.assertEqual(len(set(h.sent)),23);self.assertEqual(len(h.state['closed']),12)
    self.assertNotIn('goal_history',[j['ds'] for j in h.state['jobs']])
    self.assertTrue(all(0<len(j['permit']['requests'])<=3 and int(j['permit']['quoteAtoms'])<=core.atoms(j['permit']['capRub'])<=core.atoms(I.CAP) for j in h.state['jobs']))
