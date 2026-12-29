"""Owner flow with fake disk/DB boundaries; every event is observable."""
import hashlib,json,runpy,tempfile,types,unittest,uuid
from pathlib import Path
src=Path(__file__).parent
ns=runpy.run_path(str(src/'retained_liability.py'));p=ns['INC'];handover=ns['handover']
core=types.SimpleNamespace(**{k:v for k,v in runpy.run_path(str(src/'campaign.py')).items() if not k.startswith('_')})
N=types.SimpleNamespace
class Retained(unittest.TestCase):
 def test_durable_no_resend_and_no_cost_mutation(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);state=root/'state';perm=root/'permit';perm.mkdir();old=state/p['previousRelease']/'smoke-v1'/'diag-smoke-07';old.mkdir(parents=True)
   def raw(f):return f.read_bytes()
   def write(f,v,exclusive=False,public=False):
    if exclusive and f.exists():self.assertEqual(json.loads(raw(f)),v)
    else:f.write_text(json.dumps(v))
   need=core.need; run=p['priorRun'];rid=p['priorRequest'];cap='85.07';owner='synth';sha='f'*40;price={'version':'synthetic'}
   permit=dict(runId=run,releaseSha=p['previousRelease'],userId=owner,campaignId=str(uuid.uuid4()),campaignCapRub='88.61',requests=list(range(4)),price=price)
   j=dict(ds='empty_workspace',run=run,state='approved',permit=permit,turns={rid:{'status':'send_requested'},'local':{'status':'PASS','case':'local-deposit'}})
   st=dict(sha=p['previousRelease'],trial='diag-smoke-07',package='smoke-v1',manifest='z',capRub='88.61',price=price,closed={},jobs=[j],campaignId=permit['campaignId'])
   marker=state/'active-trial.json';write(marker,{'trialPath':str(old/'campaign.json'),'closed':False})
   write(old/'campaign.json',st);auth=perm/('agent-targeted-authorization-'+run+'.json');write(auth,permit);orig=raw(auth);campaign=raw(old/'campaign.json')
   probe={'state':'received','http':200,'requested':'deepseek-ai/DeepSeek-V4.1-Flash-1214','reported':'deepseek-ai/DeepSeek-V4.1-Flash','provider':None,'usage':{'prompt_tokens':41,'completion_tokens':26,'total_tokens':67},'finish':['stop']}
   write(old/'flash-identity-probe.json',probe)
   report={'modelCalls':0,'spentAtoms':'0','projectSpentAtoms':'0','heldAtoms':p['retainedAtoms'],'projectHeldAtoms':p['retainedAtoms'],'results':[{'id':rid,'state':'uncertain','heldAtoms':p['retainedAtoms']},{'state':'reconciled','calls':0},{'state':'unseen'},{'state':'unseen'}]}
   io=N(a=N(trial=p['trial'],sha=sha,slots=3,dataset='all',package='smoke-v1',max_rub=cap,reviewed_free_public_search=False),meta={'manifestSha256':'z'},price=price,resolve=lambda d:owner,env={'DATABASE_URL':'fake'},file=state/'new'/'campaign.json',report=lambda _:report,node=lambda mode,body:{'expiredUnknownLiability':p['retainedAtoms']} if mode=='retained-prior-check' else None)
   m=N(need=need,STATE=state,PERMITS=perm,core=core,read=lambda f,*_:raw(f),write=write,sha=lambda b:hashlib.sha256(b).hexdigest(),show=lambda _:None)
   report['projectHeldAtoms']='0'
   with self.assertRaisesRegex(ValueError,'PRIOR_ACCOUNTING_CHANGED'):handover(m,io,marker,True)
   self.assertFalse((old/'cancelled.json').exists())
   report['projectHeldAtoms']=p['retainedAtoms'];handover(m,io,marker,True);campaign_id=io.retainedCampaign
   handover(m,io,marker,True);handover(m,io,marker,False);self.assertEqual(io.retainedCampaign,campaign_id)
   self.assertEqual(raw(auth),orig);self.assertEqual(raw(old/'campaign.json'),campaign)
   self.assertEqual(json.loads(raw(perm/('paused-'+run))),1)
   io.a.max_rub='85.06'
   with self.assertRaisesRegex(ValueError,'ALREADY_BOUND'):handover(m,io,marker,True)
   io.a.max_rub='85.08'
   with self.assertRaisesRegex(ValueError,'SCOPE_DENIED'):handover(m,io,marker,True)
   io.a.max_rub=cap;write(marker,{'trialPath':str(state/'unknown-job'),'closed':False})
   with self.assertRaisesRegex(ValueError,'PRIOR_MARKER_CHANGED'):handover(m,io,marker,True)
