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

 def test_reconciled_failed_predecessor_and_unsent_dependents_only(self):
  for level in (2,3,4,5):self.check_history(level)
 def check_history(self,level):
  third=level==3;fourth=level==4;fifth=level==5
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);state=root/'state';perm=root/'permit';perm.mkdir()
   pred='664ec89440368aefd6c69d5a6bd90b7b86393687';cost='9457697714';cap='64.60';cid=str(uuid.uuid4())
   if third:pred='172d14d4be84d32994ee8ea7e094db6a9ddfbf5d';cost='10452655539';cap='54.14'
   if fourth:pred='d9cc3ffa957e1065ceaa86bcffd26d14e9591247';cost='9279564049';cap='44.86'
   if fifth:pred='bddb4bc192f4ebc962803fcb7aee5886d4478530';cost='11803758176';cap='33.05'
   priorCap='44.86' if fifth else '54.14' if fourth else '64.60' if third else '74.06';trial='diag-advice-04' if fifth else 'diag-advice-03' if fourth else 'diag-advice-02' if third else 'diag-advice-01';sent=28 if fifth else 25 if fourth else 27 if third else 24;bad=3 if fifth else 4 if fourth else 3 if third else 11
   old=state/pred/'advice-v1'/trial;old.mkdir(parents=True)
   h=lambda b:hashlib.sha256(b).hexdigest()
   def write(f,v,exclusive=False,public=False):
    if exclusive and f.exists():self.assertEqual(json.loads(f.read_bytes()),v)
    else:f.write_text(json.dumps(v))
   m=N(need=core.need,core=core,STATE=state,PERMITS=perm,read=lambda f,*_:f.read_bytes(),sha=h,write=write,show=lambda v:None)
   suites=json.loads((src/'suites.json').read_bytes())['broad'];cases=[c for ds in suites.values() for c in ds];ids=[str(uuid.uuid4()) for _ in range(28)];run=str(uuid.uuid4())
   p=dict(runId=run,dataset='empty_workspace',releaseSha=pred,userId='owner',campaignId=cid,campaignCapRub=priorCap,price='P',requests=[{'id':i} for i in ids])
   write(perm/('paused-'+run),1);write(perm/('agent-targeted-authorization-'+run+'.json'),p);write(perm/('agent-retained-liability-'+cid+'.json'),dict(nextSha=pred,successor=cid))
   j=dict(state='closed',ds='empty_workspace',run=run,turns={i:{'status':'BLOCKED_DEPENDENCY' if n>=sent else 'FAIL' if n<bad else 'PASS'} for n,i in enumerate(ids)},permit=p,spent=cost)
   st=dict(sha=pred,trial=trial,package='advice-v1',manifest='M',capRub=priorCap,price='P',campaignId=cid,closed={c['id']:'PASS' if n<(15 if fifth else 14 if fourth else 15 if third else 7) else 'FAIL' for n,c in enumerate(cases)},jobs=[j]);write(old/'campaign.json',st)
   marker=state/'active-trial.json';write(marker,dict(closed=True,trialPath=str(old/'campaign.json')))
   rows=[dict(id=i,state='reconciled',calls=1) if n<sent else dict(id=i,state='unseen',calls=0) for n,i in enumerate(ids)]
   def report(j):return dict(results=rows,modelCalls=31 if fifth else 27 if fourth else 34,spentAtoms=cost,projectSpentAtoms=cost,heldAtoms='0',projectHeldAtoms='0')
   a=N(trial='diag-advice-05' if fifth else 'diag-advice-04' if fourth else 'diag-advice-03' if third else 'diag-advice-02',package='advice-v1',dataset='all',slots=3,max_rub=cap,reviewed_free_public_search=False,sha='c'*40)
   io=N(a=a,home=root,file=state/'new'/'campaign.json',cases=suites,price='P',meta={'manifestSha256':'M'},resolve=lambda _: 'owner',report=report)
   go=lambda:ns['handover'](m,io,marker,True)
   a.max_rub='33.06' if fifth else '44.87' if fourth else '54.15' if third else '64.61'
   with self.assertRaises(ValueError):go()
   a.max_rub=cap;rows[-1]['state']='uncertain'
   with self.assertRaises(ValueError):go()
   rows[-1]['state']='unseen';rows[-1]['calls']=1
   with self.assertRaises(ValueError):go()
   rows[-1]['calls']=0
   if fifth:rows[-1].update(state='reconciled',calls=1)
   go();bound=io.retainedCampaign;go();self.assertEqual(bound,io.retainedCampaign)
   self.assertEqual(json.loads((old/'campaign.json').read_bytes()),st)
