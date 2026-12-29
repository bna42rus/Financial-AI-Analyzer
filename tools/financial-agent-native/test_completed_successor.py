import json, tempfile, uuid, runpy, hashlib, unittest
from pathlib import Path
from types import SimpleNamespace as N
src=Path(__file__).parent
ns=runpy.run_path(str(src/'retained_liability.py'))
core=N(**{k:v for k,v in runpy.run_path(str(src/'campaign.py')).items() if not k.startswith('_')})
class Successor(unittest.TestCase):
 def test_only_one_complete_reconciled_chain_activates_the_new_cap(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);state=root/'s';perm=root/'p';perm.mkdir();old=state/ns['DONE_SHA']/'smoke-v1'/'diag-smoke-09';old.mkdir(parents=True)
   h=lambda b:hashlib.sha256(b).hexdigest()
   def write(f,v,exclusive=False,public=False):
    if exclusive and f.exists():self.assertEqual(json.loads(f.read_bytes()),v)
    else:f.write_text(json.dumps(v))
   m=N(need=core.need,core=core,STATE=state,PERMITS=perm,read=lambda f,*_:f.read_bytes(),sha=h,write=write,show=lambda v:None)
   cid=str(uuid.uuid4());cases={'empty_workspace':[{'id':'c'+str(i)} for i in range(10)]};jobs=[]
   for ix in range(2):
    run=str(uuid.uuid4());ids=[str(uuid.uuid4()) for _ in range(7)];ds='empty_workspace' if not ix else 'credit_ledger'
    p=dict(runId=run,dataset=ds,releaseSha=ns['DONE_SHA'],userId=ds,campaignId=cid,campaignCapRub='84.47',price='P',requests=[{'id':i} for i in ids])
    write(perm/('paused-'+run),1);write(perm/('agent-targeted-authorization-'+run+'.json'),p)
    jobs.append(dict(state='closed',ds=ds,run=run,turns={i:{} for i in ids},permit=p,spent=str(ix*int(ns['DONE_COST']))))
   st=dict(sha=ns['DONE_SHA'],trial='diag-smoke-09',package='smoke-v1',manifest='M',capRub='84.47',price='P',campaignId=cid,closed={c['id']:'PASS' for c in cases['empty_workspace']},jobs=jobs)
   write(old/'campaign.json',st);prior=perm/('agent-retained-liability-'+cid+'.json')
   write(prior,dict(nextSha=ns['DONE_SHA'],successor=cid));mk=state/'active-trial.json';mark=dict(closed=True,trialPath=str(old/'campaign.json'));write(mk,mark)
   def report(j):return dict(results=[dict(state='reconciled',id=i) for i in j['turns']],spentAtoms=j['spent'],heldAtoms='0',projectHeldAtoms='0',projectSpentAtoms=ns['DONE_COST'],modelCalls=15 if j['spent']!='0' else 0)
   a=N(trial='diag-smoke-10',package='smoke-v1',dataset='all',slots=3,max_rub='79.33',reviewed_free_public_search=False,sha='c'*40)
   io=N(a=a,file=state/'new'/'campaign.json',cases=cases,price='P',meta={'manifestSha256':'M'},resolve=lambda ds:ds,report=report)
   go=lambda create:ns['handover'](m,io,mk,create)
   a.max_rub='79.34'
   with self.assertRaisesRegex(ValueError,'SCOPE_DENIED'):go(True)
   a.max_rub='79.33';write(mk,{**mark,'closed':False})
   with self.assertRaisesRegex(ValueError,'NOT_CLOSED'):go(True)
   write(mk,mark);io.report=lambda j:{**report(j),'heldAtoms':'1'}
   with self.assertRaisesRegex(ValueError,'ACCOUNTING_CHANGED'):go(True)
   io.report=report;go(True);first=io.retainedCampaign;go(False);self.assertEqual(first,io.retainedCampaign)
   a.sha='d'*40
   with self.assertRaisesRegex(ValueError,'ALREADY_BOUND'):go(True)
   self.assertEqual(json.loads((old/'campaign.json').read_bytes()),st)
