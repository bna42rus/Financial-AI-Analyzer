import json, tempfile, uuid, runpy, hashlib, unittest
from pathlib import Path
from types import SimpleNamespace as N
src=Path(__file__).parent
ns=runpy.run_path(str(src/'retained_liability.py'))
core=N(**{k:v for k,v in runpy.run_path(str(src/'campaign.py')).items() if not k.startswith('_')})
class Successor(unittest.TestCase):
 def test_only_one_complete_reconciled_chain_activates_the_new_cap(self):
  self._run_case(False)
  self._run_case(True)
 def _run_case(self,broad):
  pred='00f11e74e926e08a2e28a57400e741f8b9461572' if broad else ns['DONE_SHA'];scost='5263185927' if broad else ns['DONE_COST']
  parentTrial='diag-smoke-10' if broad else 'diag-smoke-09';priorCap='79.33' if broad else '84.47';cap='74.06' if broad else '79.33'
  nextTrial='diag-advice-01' if broad else 'diag-smoke-10';pkg='advice-v1' if broad else 'smoke-v1'
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);state=root/'s';perm=root/'p';perm.mkdir();old=state/pred/'smoke-v1'/parentTrial;old.mkdir(parents=True)
   h=lambda b:hashlib.sha256(b).hexdigest()
   def write(f,v,exclusive=False,public=False):
    if exclusive and f.exists():self.assertEqual(json.loads(f.read_bytes()),v)
    else:f.write_text(json.dumps(v))
   m=N(need=core.need,core=core,STATE=state,PERMITS=perm,read=lambda f,*_:f.read_bytes(),sha=h,write=write,show=lambda v:None)
   cid=str(uuid.uuid4());cases={'empty_workspace':[{'id':'c'+str(i)} for i in range(10)]};jobs=[]
   for ix in range(2):
    run=str(uuid.uuid4());ids=[str(uuid.uuid4()) for _ in range(7)];ds='empty_workspace' if not ix else 'credit_ledger'
    p=dict(runId=run,dataset=ds,releaseSha=pred,userId=ds,campaignId=cid,campaignCapRub=priorCap,price='P',requests=[{'id':i} for i in ids])
    write(perm/('paused-'+run),1);write(perm/('agent-targeted-authorization-'+run+'.json'),p)
    jobs.append(dict(state='closed',ds=ds,run=run,turns={i:{} for i in ids},permit=p,spent=str(ix*int(scost))))
   st=dict(sha=pred,trial=parentTrial,package='smoke-v1',manifest='M',capRub=priorCap,price='P',campaignId=cid,closed={c['id']:'PASS' for c in cases['empty_workspace']},jobs=jobs)
   write(old/'campaign.json',st);prior=perm/('agent-retained-liability-'+cid+'.json')
   write(prior,dict(nextSha=pred,successor=cid));mk=state/'active-trial.json';mark=dict(closed=True,trialPath=str(old/'campaign.json'));write(mk,mark)
   def report(j):return dict(results=[dict(state='reconciled',id=i) for i in j['turns']],spentAtoms=j['spent'],heldAtoms='0',projectHeldAtoms='0',projectSpentAtoms=scost,modelCalls=(13 if broad else 15) if j['spent']!='0' else 0)
   a=N(trial=nextTrial,package=pkg,dataset='all',slots=3,max_rub=cap,reviewed_free_public_search=False,sha='c'*40)
   lib=root/'tools/financial-agent-native';lib.mkdir(parents=True);write(lib/'suites.json',dict(datasets=cases));io=N(a=a,home=root,file=state/'new'/'campaign.json',cases=cases,price='P',meta={'manifestSha256':'M'},resolve=lambda ds:ds,report=report)
   go=lambda create:ns['handover'](m,io,mk,create)
   a.max_rub='74.07' if broad else '79.34'
   with self.assertRaisesRegex(ValueError,'SCOPE_DENIED'):go(True)
   a.max_rub=cap;write(mk,{**mark,'closed':False})
   with self.assertRaisesRegex(ValueError,'NOT_CLOSED'):go(True)
   write(mk,mark);io.report=lambda j:{**report(j),'heldAtoms':'1'}
   with self.assertRaisesRegex(ValueError,'ACCOUNTING_CHANGED'):go(True)
   io.report=report;go(True);first=io.retainedCampaign;go(False);self.assertEqual(first,io.retainedCampaign)
   a.sha='d'*40
   with self.assertRaisesRegex(ValueError,'ALREADY_BOUND'):go(True)
   self.assertEqual(json.loads((old/'campaign.json').read_bytes()),st)
