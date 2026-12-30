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
 a=io.a;need=m.need;broad=(a.trial,a.package)==('diag-advice-01','advice-v1')
 parent_sha,parent_trial,parent_cap,settled,model_calls,new_cap=(('00f11e74e926e08a2e28a57400e741f8b9461572','diag-smoke-10','79.33','5263185927',13,74060000000) if broad else (DONE_SHA,'diag-smoke-09','84.47',DONE_COST,15,79330000000))
 again=(a.trial,a.package)==('diag-advice-02','advice-v1')
 if again:parent_sha,parent_trial,parent_cap,settled,model_calls,new_cap='664ec89440368aefd6c69d5a6bd90b7b86393687','diag-advice-01','74.06','9457697714',34,64600000000
 third=(a.trial,a.package)==('diag-advice-03','advice-v1')
 if third:parent_sha,parent_trial,parent_cap,settled,model_calls,new_cap='172d14d4be84d32994ee8ea7e094db6a9ddfbf5d','diag-advice-02','64.60','10452655539',34,54140000000
 fourth=(a.trial,a.package)==('diag-advice-04','advice-v1')
 if fourth:parent_sha,parent_trial,parent_cap,settled,model_calls,new_cap='d9cc3ffa957e1065ceaa86bcffd26d14e9591247','diag-advice-03','54.14','9279564049',27,44860000000
 fifth=(a.trial,a.package)==('diag-advice-05','advice-v1')
 if fifth:parent_sha,parent_trial,parent_cap,settled,model_calls,new_cap='bddb4bc192f4ebc962803fcb7aee5886d4478530','diag-advice-04','44.86','11803758176',31,33050000000
 prior_advice=again or third or fourth or fifth
 pp='advice-v1' if prior_advice else 'smoke-v1';old=m.STATE/parent_sha/pp/parent_trial;path=old/'campaign.json'
 need((prior_advice or broad or (a.trial,a.package)==('diag-smoke-10','smoke-v1')) and a.dataset=='all' and a.slots==3 and 0<m.core.atoms(a.max_rub)<=new_cap and not a.reviewed_free_public_search and not io.file.exists(),'AGENT_RETAINED_SCOPE_DENIED')
 need(json.loads(m.read(marker))=={'closed':True,'trialPath':str(path)},'AGENT_PREDECESSOR_NOT_CLOSED')
 st=json.loads(m.read(path));parent_cases=json.loads(m.read(io.home/'tools/financial-agent-native/suites.json'))['datasets'] if broad else io.cases;cases={c['id'] for ds in parent_cases.values() for c in ds}
 need(st['sha']==parent_sha and st['trial']==parent_trial and st['package']==pp and st['manifest']==io.meta['manifestSha256'] and st['capRub']==parent_cap and st['price']==io.price and set(st['closed'])==cases and len(cases)==(18 if prior_advice else 10) and (list(st['closed'].values()).count('PASS')==(15 if fifth else 14 if fourth else 15 if third else 7) and list(st['closed'].values()).count('FAIL')==(3 if fifth else 4 if fourth else 3 if third else 11) if prior_advice else all(v=='PASS' for v in st['closed'].values())),'AGENT_PREDECESSOR_CHANGED')
 paid=n=calls=skipped=failed=0;empty=[];seen=set()
 for j in st['jobs']:
    p=j['permit'];need(j['state']=='closed' and p['runId']==j['run'] and p['releaseSha']==parent_sha and p['userId']==io.resolve(j['ds']) and p['campaignId']==st['campaignId'] and p['campaignCapRub']==parent_cap and p['price']==io.price and json.loads(m.read(m.PERMITS/('paused-'+j['run'])))==1,'AGENT_PREDECESSOR_CHANGED')
    raw=m.read(m.PERMITS/('agent-targeted-authorization-'+j['run']+'.json'),32768);need(json.loads(raw)==p,'AGENT_PREDECESSOR_CHANGED')
    if j['ds']=='empty_workspace':empty.append((p,raw))
    r=io.report(j);ids={v['id'] for v in p['requests']};need(set(j['turns'])==ids and not seen.intersection(ids) and {v['id'] for v in r['results']}==ids and all(v['state']=='reconciled' and (not prior_advice or j['turns'][v['id']].get('status') in ('PASS','FAIL')) or prior_advice and v['state']=='unseen' and j['turns'][v['id']]=={'status':'BLOCKED_DEPENDENCY'} and v=={'state':'unseen','calls':0,'id':v['id']} for v in r['results']) and r['heldAtoms']==r['projectHeldAtoms']=='0' and r['projectSpentAtoms']==settled and r['spentAtoms']==j['spent'],'AGENT_PREDECESSOR_ACCOUNTING_CHANGED')
    skipped+=sum(v['state']=='unseen' for v in r['results']);failed+=sum(t.get('status')=='FAIL' for t in j['turns'].values());paid+=int(r['spentAtoms']);n+=len(ids);calls+=r['modelCalls'];seen.update(ids)
 need(paid==int(settled) and n==(28 if prior_advice else 14) and skipped==(0 if fifth else 3 if fourth else 1 if third else 4 if again else 0) and failed==(3 if fifth else 4 if fourth else 3 if third else 11 if again else 0) and calls==model_calls and empty,'AGENT_PREDECESSOR_ACCOUNTING_CHANGED')
 cap=m.core.atoms(a.max_rub);need(paid+(9279564049 if fifth else 0)+(10452655539 if fifth or fourth else 0)+(9457697714 if fifth or third or fourth else 0)+(5263185927 if prior_advice else 0)+(int(DONE_COST) if broad or prior_advice else 0)+int(FIN['spentAtoms'])+int(INC['retainedAtoms'])+int(INC['previousSpentAtoms'])+int(INC['probeCeilingAtoms'])+cap<=100000000000,'AGENT_OWNER_CAP')
 oldPermit,oldRaw=empty[0];prior=m.read(m.PERMITS/('agent-retained-liability-'+st['campaignId']+'.json'),32768)
 need(json.loads(prior).get('nextSha')==parent_sha and json.loads(prior).get('successor')==st['campaignId'],'AGENT_RETAINED_CHAIN_CHANGED')
 out=old/'completed-successor.json';need(create or out.exists(),'AGENT_RETAINED_PREPARE_REQUIRED');saved=json.loads(m.read(out)) if out.exists() else None
 successor=saved['successor'] if saved else str(uuid.uuid4());need(str(uuid.UUID(successor))==successor and successor not in (st['campaignId'],INC['priorRun'],FIN['priorRun']),'AGENT_RETAINED_SCOPE_DENIED')
 cert={'version':'cashneuro-completed-successor/1','predecessor':parent_sha,'priorRun':oldPermit['runId'],'spentAtoms':settled,'oldPermitSha256':m.sha(oldRaw),'priorCertificateHash':m.sha(prior),'successor':successor,'nextSha':a.sha,'capRub':a.max_rub}
 need(saved is None or saved==cert,'AGENT_RETAINED_SUCCESSOR_ALREADY_BOUND')
 if create:m.write(out,cert,True);m.write(m.PERMITS/('agent-retained-liability-'+successor+'.json'),cert,True,True)
 need(json.loads(m.read(m.PERMITS/('agent-retained-liability-'+successor+'.json')))==cert,'AGENT_RETAINED_PREPARE_REQUIRED')
 io.retainedCampaign=successor;m.show({'previousTurnsReconciled':n-skipped,'previousDependentUnsent':skipped,'previousSettledRub':str(m.core.D(paid)/m.core.ATOM),'earlierHoldRub':'3.492555879','newCapRub':a.max_rub,'paidCallsAdded':0})
