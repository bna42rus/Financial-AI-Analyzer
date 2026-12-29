"""One owner-directed STAGING handover; no money mutation and no send.
Global campaign flock is held across inspection, immutable successor binding
and revocation. A partial handover can only complete the same binding."""
import json,uuid
INC=dict(previousRelease='b8cddaea8ffaf7d3bf5c946cecfd4e413333b129',
 priorRun='83778d8e-795a-4421-9e15-65308f61404d',priorRequest='01440667-8c7d-4d2f-80b4-72bf130405c1',
 retainedAtoms='3492555879',previousSpentAtoms='11387666660',probeCeilingAtoms='40000000',
 version='cashneuro-targeted-retained-exposure/1',disposition='revoked_no_resend_cost_unknown',trial='diag-smoke-08')
def _historic07(m,io,marker,create):
 a=io.a;need=m.need;oldfile=m.STATE/INC['previousRelease']/'smoke-v1'/'diag-smoke-07'/'campaign.json'
 need(a.trial==INC['trial'] and a.package=='smoke-v1' and a.dataset=='all' and a.slots==3 and m.core.atoms(a.max_rub)<=85070000000 and not a.reviewed_free_public_search and not io.file.exists(),'AGENT_RETAINED_SCOPE_DENIED')
 need(json.loads(m.read(marker))=={'closed':False,'trialPath':str(oldfile)},'AGENT_RETAINED_PRIOR_MARKER_CHANGED')
 st=json.loads(m.read(oldfile));run=INC['priorRun'];rid=INC['priorRequest']
 need(st['sha']==INC['previousRelease'] and st['trial']=='diag-smoke-07' and st['package']=='smoke-v1' and st['manifest']==io.meta['manifestSha256'] and st['capRub']=='88.61' and st['price']==io.price and not st['closed'] and len(st['jobs'])==1,'AGENT_RETAINED_PRIOR_PLAN_CHANGED')
 j=st['jobs'][0];raw=m.read(m.PERMITS/('agent-targeted-authorization-'+run+'.json'),32768);p=json.loads(raw)
 need(j['ds']=='empty_workspace' and j['run']==run and j['state']=='approved' and p==j['permit'] and p['runId']==run and p['releaseSha']==st['sha'] and p['userId']==io.resolve('empty_workspace') and p['campaignId']==st['campaignId'] and p['campaignCapRub']==st['capRub'] and len(p['requests'])==4 and p['price']==io.price,'AGENT_RETAINED_PRIOR_PERMIT_CHANGED')
 need(len(j['turns'])==2 and j['turns'].get(rid)=={'status':'send_requested'} and sum(t.get('status')=='PASS' and t.get('case')=='local-deposit' for t in j['turns'].values())==1,'AGENT_RETAINED_PRIOR_DISPATCH_CHANGED')
 rec=io.report(j);results=rec['results'];liability=INC['retainedAtoms']
 need(rec['modelCalls']==0 and rec['spentAtoms']==rec['projectSpentAtoms']=='0' and rec['heldAtoms']==rec['projectHeldAtoms']==liability and len(results)==4 and sum(x['state']=='uncertain' and x['id']==rid and x['heldAtoms']==liability for x in results)==1 and sum(x['state']=='unseen' for x in results)==2 and sum(x['state']=='reconciled' and x['calls']==0 for x in results)==1,'AGENT_RETAINED_PRIOR_ACCOUNTING_CHANGED')
 probe=json.loads(m.read(oldfile.parent/'flash-identity-probe.json',8192))
 need(probe=={'state':'received','http':200,'requested':'deepseek-ai/DeepSeek-V4.1-Flash-1214','reported':'deepseek-ai/DeepSeek-V4.1-Flash','provider':None,'usage':{'prompt_tokens':41,'completion_tokens':26,'total_tokens':67},'finish':['stop']},'AGENT_RETAINED_PROBE_CHANGED')
 need(io.node('retained-prior-check',dict(dsn=io.env['DATABASE_URL'],userId=p['userId'],permit=p))=={'expiredUnknownLiability':liability},'AGENT_RETAINED_PRIOR_NOT_DORMANT')
 path=oldfile.parent/'retained-successor.json'
 need(create or path.exists(),'AGENT_RETAINED_PREPARE_REQUIRED')
 saved=json.loads(m.read(path)) if path.exists() else None
 successor=saved['successor'] if saved is not None else str(uuid.uuid4())
 need(str(uuid.UUID(successor))==successor and successor not in (run,st['campaignId']),'AGENT_RETAINED_SCOPE_DENIED')
 certificate={**INC,'oldPermitSha256':m.sha(raw),'successor':successor,'nextSha':a.sha,'capRub':a.max_rub}
 need(saved is None or saved==certificate,'AGENT_RETAINED_SUCCESSOR_ALREADY_BOUND')
 if create:
    m.write(path,certificate,True)
    m.write(oldfile.parent/'cancelled.json',{'cancelled':True},True)
    m.write(m.PERMITS/('paused-'+run),1,True,True)
    m.write(m.PERMITS/('agent-retained-liability-'+successor+'.json'),certificate,True,True)
 need(json.loads(m.read(oldfile.parent/'cancelled.json'))=={'cancelled':True} and json.loads(m.read(m.PERMITS/('paused-'+run)))==1 and json.loads(m.read(m.PERMITS/('agent-retained-liability-'+successor+'.json')))==certificate,'AGENT_RETAINED_PREPARE_REQUIRED')
 io.retainedCampaign=successor
 m.show({'priorRun':run,'priorDispatch':'revoked_no_resend','priorUsage':'unknown','priorHeldRub':'3.492555879','priorSettledRub':'11.38766666','probeCeilingRub':'0.04','newCapRub':a.max_rub,'paidCallsAdded':0})

# New campaign only: first record stays unknown/held. Second incident is fully
# billed but without a published answer. Neither former request gets resent.
FIN=dict(previousRelease='5537abb326db14b49d5f09da329d007cd14be494',
 priorRun='6055f0ed-4a4b-4ad0-8088-e9df56e34311',priorRequest='936608cd-4aaa-4e8f-a27c-103346baaf54',
 spentAtoms='607245326',version='cashneuro-targeted-length-successor/1',trial='diag-smoke-09')
def _historic08(m,io,marker,create):
 a=io.a;need=m.need;run=FIN['priorRun'];rid=FIN['priorRequest']
 olddir=m.STATE/FIN['previousRelease']/'smoke-v1'/'diag-smoke-08'
 oldfile=olddir/'campaign.json'
 need(a.trial==FIN['trial'] and a.package=='smoke-v1' and a.dataset=='all' and a.slots==3 and 0<m.core.atoms(a.max_rub)<=84470000000 and not a.reviewed_free_public_search and not io.file.exists(),'AGENT_RETAINED_SCOPE_DENIED')
 need(json.loads(m.read(marker))=={'closed':False,'trialPath':str(oldfile)},'AGENT_RETAINED_PRIOR_MARKER_CHANGED')
 st=json.loads(m.read(oldfile));need(st['sha']==FIN['previousRelease'] and st['trial']=='diag-smoke-08' and st['package']=='smoke-v1' and st['manifest']==io.meta['manifestSha256'] and st['capRub']=='85.07' and st['price']==io.price and not st['closed'] and len(st['jobs'])==1,'AGENT_RETAINED_PRIOR_PLAN_CHANGED')
 j=st['jobs'][0];raw=m.read(m.PERMITS/('agent-targeted-authorization-'+run+'.json'),32768);p=json.loads(raw)
 need(j['ds']=='empty_workspace' and j['run']==run and j['state']=='approved' and p==j['permit'] and p['runId']==run and p['releaseSha']==st['sha'] and p['userId']==io.resolve('empty_workspace') and p['campaignId']==st['campaignId'] and p['campaignCapRub']==st['capRub'] and len(p['requests'])==4 and p['price']==io.price,'AGENT_RETAINED_PRIOR_PERMIT_CHANGED')
 need(len(j['turns'])==2 and j['turns'].get(rid)=={'status':'send_requested'} and sum(t.get('status')=='PASS' and t.get('case')=='local-deposit' for t in j['turns'].values())==1,'AGENT_RETAINED_PRIOR_DISPATCH_CHANGED')
 rec=io.report(j);results=rec['results'];cost=FIN['spentAtoms']
 need(rec['modelCalls']==2 and rec['spentAtoms']==rec['projectSpentAtoms']==cost and rec['heldAtoms']==rec['projectHeldAtoms']=='0' and len(results)==4 and sum(x['state']=='uncertain' and x['id']==rid and x['calls']==2 and x['spentAtoms']==cost and x['heldAtoms']=='0' for x in results)==1 and sum(x['state']=='unseen' for x in results)==2 and sum(x['state']=='reconciled' and x['calls']==0 for x in results)==1,'AGENT_RETAINED_PRIOR_ACCOUNTING_CHANGED')
 first=m.PERMITS/('agent-targeted-authorization-'+INC['priorRun']+'.json');oldraw=m.read(first,32768)
 cert=m.PERMITS/('agent-retained-liability-'+st['campaignId']+'.json');previous=json.loads(m.read(cert))
 need(previous=={**INC,'oldPermitSha256':m.sha(oldraw),'successor':st['campaignId'],'nextSha':st['sha'],'capRub':'85.07'} and json.loads(m.read(m.PERMITS/('paused-'+INC['priorRun'])))==1,'AGENT_RETAINED_CHAIN_CHANGED')
 need(io.node('settled-length-check',dict(dsn=io.env['DATABASE_URL'],userId=p['userId'],permit=p,previousPermit=json.loads(oldraw)))=={'held':INC['retainedAtoms'],'settled':cost},'AGENT_RETAINED_PRIOR_NOT_DORMANT')
 path=olddir/'retained-successor.json';need(create or path.exists(),'AGENT_RETAINED_PREPARE_REQUIRED');saved=json.loads(m.read(path)) if path.exists() else None
 successor=saved['successor'] if saved else str(uuid.uuid4());need(str(uuid.UUID(successor))==successor and successor not in (run,st['campaignId'],INC['priorRun'],json.loads(oldraw)['campaignId']),'AGENT_RETAINED_SCOPE_DENIED')
 certificate={**FIN,'oldPermitSha256':m.sha(raw),'priorCertificateHash':m.sha(m.read(cert)),'successor':successor,'nextSha':a.sha,'capRub':a.max_rub}
 need(saved is None or saved==certificate,'AGENT_RETAINED_SUCCESSOR_ALREADY_BOUND')
 if create:
    m.write(path,certificate,True);m.write(olddir/'cancelled.json',{'cancelled':True},True)
    m.write(m.PERMITS/('paused-'+run),1,True,True)
    m.write(m.PERMITS/('agent-retained-liability-'+successor+'.json'),certificate,True,True)
 need(json.loads(m.read(olddir/'cancelled.json'))=={'cancelled':True} and json.loads(m.read(m.PERMITS/('paused-'+run)))==1 and json.loads(m.read(m.PERMITS/('agent-retained-liability-'+successor+'.json')))==certificate,'AGENT_RETAINED_PREPARE_REQUIRED')
 io.retainedCampaign=successor
 m.show({'priorRun':run,'priorDispatch':'revoked_no_resend','settledRub':'0.607245326','earlierHoldRub':'3.492555879','newCapRub':a.max_rub,'paidCallsAdded':0})

# Reconcile the completed predecessor and authorize a single new exact scope.
DONE_SHA='9e6b70e32c58b154fd6e673fd62c81b681cd135a'
DONE_COST='5139613274'
def handover(m,io,marker,create):
 a=io.a;need=m.need;old=m.STATE/DONE_SHA/'smoke-v1'/'diag-smoke-09';path=old/'campaign.json'
 need(a.trial=='diag-smoke-10' and a.package=='smoke-v1' and a.dataset=='all' and a.slots==3 and 0<m.core.atoms(a.max_rub)<=79330000000 and not a.reviewed_free_public_search and not io.file.exists(),'AGENT_RETAINED_SCOPE_DENIED')
 need(json.loads(m.read(marker))=={'closed':True,'trialPath':str(path)},'AGENT_PREDECESSOR_NOT_CLOSED')
 st=json.loads(m.read(path));cases={c['id'] for ds in io.cases.values() for c in ds}
 need(st['sha']==DONE_SHA and st['trial']=='diag-smoke-09' and st['package']=='smoke-v1' and st['manifest']==io.meta['manifestSha256'] and st['capRub']=='84.47' and st['price']==io.price and set(st['closed'])==cases and len(cases)==10 and all(v=='PASS' for v in st['closed'].values()),'AGENT_PREDECESSOR_CHANGED')
 paid=n=calls=0;empty=[];seen=set()
 for j in st['jobs']:
    p=j['permit'];need(j['state']=='closed' and p['runId']==j['run'] and p['releaseSha']==DONE_SHA and p['userId']==io.resolve(j['ds']) and p['campaignId']==st['campaignId'] and p['campaignCapRub']=='84.47' and p['price']==io.price and json.loads(m.read(m.PERMITS/('paused-'+j['run'])))==1,'AGENT_PREDECESSOR_CHANGED')
    raw=m.read(m.PERMITS/('agent-targeted-authorization-'+j['run']+'.json'),32768);need(json.loads(raw)==p,'AGENT_PREDECESSOR_CHANGED')
    if j['ds']=='empty_workspace':empty.append((p,raw))
    r=io.report(j);ids={v['id'] for v in p['requests']};need(set(j['turns'])==ids and not seen.intersection(ids) and {v['id'] for v in r['results']}==ids and all(v['state']=='reconciled' for v in r['results']) and r['heldAtoms']==r['projectHeldAtoms']=='0' and r['projectSpentAtoms']==DONE_COST and r['spentAtoms']==j['spent'],'AGENT_PREDECESSOR_ACCOUNTING_CHANGED')
    paid+=int(r['spentAtoms']);n+=len(ids);calls+=r['modelCalls'];seen.update(ids)
 need(paid==int(DONE_COST) and n==14 and calls==15 and empty,'AGENT_PREDECESSOR_ACCOUNTING_CHANGED')
 cap=m.core.atoms(a.max_rub);need(paid+int(FIN['spentAtoms'])+int(INC['retainedAtoms'])+int(INC['previousSpentAtoms'])+int(INC['probeCeilingAtoms'])+cap<=100000000000,'AGENT_OWNER_CAP')
 oldPermit,oldRaw=empty[0];prior=m.read(m.PERMITS/('agent-retained-liability-'+st['campaignId']+'.json'),32768)
 need(json.loads(prior).get('nextSha')==DONE_SHA and json.loads(prior).get('successor')==st['campaignId'],'AGENT_RETAINED_CHAIN_CHANGED')
 out=old/'completed-successor.json';need(create or out.exists(),'AGENT_RETAINED_PREPARE_REQUIRED');saved=json.loads(m.read(out)) if out.exists() else None
 successor=saved['successor'] if saved else str(uuid.uuid4());need(str(uuid.UUID(successor))==successor and successor not in (st['campaignId'],INC['priorRun'],FIN['priorRun']),'AGENT_RETAINED_SCOPE_DENIED')
 cert={'version':'cashneuro-completed-successor/1','predecessor':DONE_SHA,'priorRun':oldPermit['runId'],'spentAtoms':DONE_COST,'oldPermitSha256':m.sha(oldRaw),'priorCertificateHash':m.sha(prior),'successor':successor,'nextSha':a.sha,'capRub':a.max_rub}
 need(saved is None or saved==cert,'AGENT_RETAINED_SUCCESSOR_ALREADY_BOUND')
 if create:m.write(out,cert,True);m.write(m.PERMITS/('agent-retained-liability-'+successor+'.json'),cert,True,True)
 need(json.loads(m.read(m.PERMITS/('agent-retained-liability-'+successor+'.json')))==cert,'AGENT_RETAINED_PREPARE_REQUIRED')
 io.retainedCampaign=successor;m.show({'previousTurnsReconciled':n,'previousSettledRub':'5.139613274','earlierHoldRub':'3.492555879','newCapRub':a.max_rub,'paidCallsAdded':0})
