"""New post-06 corpus: detached update, prior settlement, bounded batches, no resend."""
import copy,json,os,subprocess,tempfile,unittest,sys
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace as N
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import campaign as core,field07 as F,focused06 as old,recovery05 as R
import test_focused06 as harness
from test_recovery05 import write,H,unit
class Field(unittest.TestCase):
 def make(self,td):
  h=harness.Focused.synthetic(self,td);h.a.sha=F.BASE;h.file=h.m.STATE/F.BASE/old.PACKAGE/old.TRIAL/'campaign.json'
  h.file.parent.mkdir(parents=True,exist_ok=True)
  with patch.object(R,'dbcheck',lambda *x:None):self.assertEqual(old.plan(h.m,h),0)
  costs=iter([291121085,258636011,261197889,0,937321475,415501012,531809005,119477406,392926621,938106606,578241631,215314287])
  calls=iter([1,1,1,0,2,1,1,1,2,2,1,1])
  for j in h.state['jobs']:
   rr=h.report(j);sv=0;cv=0
   for r in rr['results']:
    n=next(costs);c=next(calls);r.update(calls=c,spentAtoms=str(n));j['turns'][r['id']]['observed']=copy.deepcopy(r);sv+=n;cv+=c
   rr.update(spentAtoms=str(sv),modelCalls=cv,projectSpentAtoms=str(F.OLD07_SPENT));j.update(spent=str(sv),calls=cv);h.native[j['run']]=rr
  write(h.file,h.state);h.home=HERE.parents[1];h.cases=json.loads((HERE/'field07.json').read_text())['datasets']
  h.m.load=lambda p:R if p.name=='recovery05.py' else old;h.meta['questionCorpusSha256']=H((HERE/'field07.json').read_bytes())
  h.a=N(mode='run',dataset='all',package=F.PACKAGE,trial=F.TRIAL,sha='f'*40,slots=2,max_rub=F.CAP,confirm='targeted-field-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/F.PACKAGE/F.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  h.sent=[];h.input=[];h.net={};h.capacity=lambda *args:unit*4
  h.grade_response=lambda c,i,t,o:F.grade(c,i,t,{**o,'status':'completed','hasProposal':False,'facts':[dict(value=v,outputKey=k,unit='money',sourceKind='ledger') for k,v in [('monthly_net_flow','17450000'),('monthly_net_flow_minimum','16950000')]]})
  def publish(j):
   picks=[next(c for c in h.cases[j['ds']] if c['id']==i) for i in j['cases']]
   core.validate_root_plan(j['permit'],j,h.state,h.price,h.unit,picks,h.f[j['ds']],h.resolve(j['ds']),R.now(),targeted=True)
   write(h.m.PERMITS/('agent-targeted-authorization-'+j['run']+'.json'),j['permit'])
  h.publish=publish;return h
 def test_fresh_mixed_cases_and_complete_report_only_on_rerun(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);prior=json.loads((h.m.STATE/'active-trial.json').read_text());before=Path(prior['trialPath']).read_bytes()
   self.assertEqual(F.plan(h.m,h),3) # Missing exact model/calc/citation in the mock is NOT a free pass
   self.assertEqual(len(h.sent),8);self.assertEqual(len(set(h.sent)),8);self.assertEqual(len(h.state['closed']),7)
   self.assertEqual(h.input[0][0],h.input[1][0]);self.assertEqual(h.state['closed']['two-deadlines'],'REVIEW')
   self.assertEqual(h.state['previous']['spentAtoms'],str(F.OLD07_SPENT));self.assertEqual(Path(prior['trialPath']).read_bytes(),before)
   self.assertEqual(F.plan(h.m,h),4);self.assertEqual(len(h.sent),8)
 def test_open_or_changed_prior_blocks_without_sending(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);j=h.state['jobs'][-1];rec=h.native[j['run']]
   for field,val in [('heldAtoms','1'),('projectSpentAtoms','0'),('modelCalls',50)]:
    orig=rec[field];rec[field]=val
    with self.assertRaisesRegex(ValueError,'PREDECESSOR'):F.plan(h.m,h)
    rec[field]=orig
   h.a.max_rub='18.36'
   with self.assertRaisesRegex(ValueError,'SCOPE'):F.plan(h.m,h)
   self.assertEqual(h.sent,[])
 def test_shell_actual_from_home_updates_only_requested_trial(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+F.BASE+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-field',str(root),sha,tree,'--update-from',F.BASE,'--package',F.PACKAGE,'--trial',F.TRIAL,'--slots','2','--max-rub',F.CAP,'--confirm','targeted-field-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   r=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(r.returncode,0,r.stderr);self.assertIn('FIELD_SERVICE=cashneuro-advice-field-',r.stdout);seen=(t/'observed').read_text();self.assertIn('staging_owner.py targeted-field '+sha,seen);self.assertNotIn('offline start',seen);self.assertNotIn('--wait',seen)
   if sha!=F.BASE:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',seen)
   cmd[-3]='18.36';self.assertNotEqual(subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode,0);self.assertEqual((t/'observed').read_text(),seen)
 def test_no_assumption_or_keyword_can_pass_exact_evidence(self):
  t={'text':'q','expect':'exact_transport_600'};o={'state':'reconciled','status':'completed','hasProposal':False,'question':'q','answer':'600 ₽','calls':1}
  self.assertEqual(F.grade('transport-only',1,t,o)['status'],'FAIL')
  t['expect']='distinct_exposures';self.assertEqual(F.grade('mixed-exposure',1,t,o)['status'],'REVIEW')
  o['toolSteps']=[{'tool':'sources.reference','status':'ok','state':'done'}];t['expect']='verified_rule_or_disclosed_unavailable';self.assertEqual(F.grade('consumer-repayment-rule',1,t,o)['status'],'FAIL')
