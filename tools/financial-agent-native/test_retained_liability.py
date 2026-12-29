"""Owner flow with fake disk/DB boundaries; every event is observable."""
import hashlib,json,runpy,tempfile,types,unittest,uuid
from pathlib import Path
src=Path(__file__).parent
ns=runpy.run_path(str(src/'retained_liability.py'));p=ns['INC'];handover=ns['_historic07']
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
 def test_length_handover_keeps_both_old_records_and_rejects_mismatches(self):
  f=ns['FIN'];fn=ns['_historic08']
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);state=root/'s';perm=root/'p';perm.mkdir();path=state/f['previousRelease']/'smoke-v1'/'diag-smoke-08';path.mkdir(parents=True)
   sha=lambda b:hashlib.sha256(b).hexdigest()
   def write(path,v,exclusive=False,public=False):
    if exclusive and path.exists():self.assertEqual(json.loads(path.read_bytes()),v)
    else:path.write_text(json.dumps(v))
   m=N(need=core.need,core=core,STATE=state,PERMITS=perm,read=lambda f,*_:f.read_bytes(),sha=sha,write=write,show=lambda v:None)
   owner='isolated';run=f['priorRun'];rid=f['priorRequest'];previous=str(uuid.uuid4());old07=dict(campaignId=str(uuid.uuid4()))
   auth07=perm/('agent-targeted-authorization-'+p['priorRun']+'.json');write(auth07,old07);write(perm/('paused-'+p['priorRun']),1)
   chain={**p,'oldPermitSha256':sha(auth07.read_bytes()),'successor':previous,'nextSha':f['previousRelease'],'capRub':'85.07'}
   write(perm/('agent-retained-liability-'+previous+'.json'),chain)
   permit=dict(userId=owner,runId=run,campaignId=previous,campaignCapRub='85.07',releaseSha=f['previousRelease'],requests=[{},{},{},{}],price='P')
   auth08=perm/('agent-targeted-authorization-'+run+'.json');write(auth08,permit)
   j=dict(run=run,ds='empty_workspace',state='approved',permit=permit,turns={rid:{'status':'send_requested'},'local':{'status':'PASS','case':'local-deposit'}})
   st=dict(sha=f['previousRelease'],trial='diag-smoke-08',package='smoke-v1',manifest='M',capRub='85.07',price='P',closed={},jobs=[j],campaignId=previous)
   campaign=path/'campaign.json';write(campaign,st);before=campaign.read_bytes();marker=state/'active-trial.json';write(marker,{'closed':False,'trialPath':str(campaign)})
   r=dict(modelCalls=2,spentAtoms=f['spentAtoms'],projectSpentAtoms=f['spentAtoms'],heldAtoms='0',projectHeldAtoms='0',results=[dict(id=rid,state='uncertain',calls=2,spentAtoms=f['spentAtoms'],heldAtoms='0'),dict(state='reconciled',calls=0),dict(state='unseen'),dict(state='unseen')])
   io=N(a=N(trial=f['trial'],sha='f'*40,slots=3,dataset='all',package='smoke-v1',max_rub='84.47',reviewed_free_public_search=False),meta={'manifestSha256':'M'},price='P',resolve=lambda d:owner,env={'DATABASE_URL':'fake'},file=state/'new'/'campaign.json',report=lambda _:r,node=lambda mode,body:{'held':p['retainedAtoms'],'settled':f['spentAtoms']} if mode=='settled-length-check' else None)
   r['projectHeldAtoms']='1'
   with self.assertRaisesRegex(ValueError,'ACCOUNTING_CHANGED'):fn(m,io,marker,True)
   self.assertFalse((path/'cancelled.json').exists());r['projectHeldAtoms']='0'
   fn(m,io,marker,True);successor=io.retainedCampaign;fn(m,io,marker,False);self.assertEqual(successor,io.retainedCampaign)
   self.assertEqual(campaign.read_bytes(),before);self.assertEqual(json.loads(auth08.read_bytes()),permit)
   self.assertEqual(json.loads((perm/('paused-'+run)).read_bytes()),1);self.assertEqual(json.loads((perm/('paused-'+p['priorRun'])).read_bytes()),1)
   io.a.max_rub='84.48'
   with self.assertRaisesRegex(ValueError,'SCOPE_DENIED'):fn(m,io,marker,True)
