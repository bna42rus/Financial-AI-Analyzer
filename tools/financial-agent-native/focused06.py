"""One fresh bounded diagnostic on six registered dialogues after the closed
split trial. Immutable old journals; no replay, model or HTTP implementation."""
import datetime as dt,json,time,uuid
from pathlib import Path
OLD='e3d19f7fd0522607adf72b2bf5c226577b367374'
PARENT='a94b1d9cf94ece6fb166e128178002da704f9d06'
TRIAL='diag-advice-06';CAP='23.30';PACKAGE='advice-v1'
SCOPE={'empty_workspace':('risk-horizon','six-million-no-history'),'standard_ledger':(),'goal_history':('deposit-capitalization','year-vs-quarter','deadline-gap'),'credit_ledger':('loan-principal-interest',)}
LATEST=('e812149a-59a0-4b93-9c32-c20b6b1e4036','9b0a5ce5-e58d-408b-a7fd-075b1c8b27ea','fd414a6a-2d1a-4c5d-a140-8d5d668e69f8','c259742f-4dd6-4be8-822f-f949bb5b162a','c99390f0-d9e3-4d06-988e-d57adbbd812e','883e74aa-bf47-4ba9-9259-f751e6d20fd2','1dc7bbbd-f382-48e7-b3f3-925801a88f43','1df57ab0-c733-4268-a024-ee192247da1b')
def subset(cases):
 return {d:[next(c for c in cases[d] if c['id']==i) for i in ids] for d,ids in SCOPE.items()}
def authorize(m,io,marker):
 check=lambda b:m.need(b,'AGENT_FOCUSED_PREDECESSOR_CHANGED')
 R=m.load(m.q.with_name('recovery05.py'))
 sources=[];allIds=set();owners={d:io.resolve(d) for d in SCOPE};check(len(set(owners.values()))==4)
 for sha,cost,calls,ids,nseen,nunseen,cap in [(OLD,'5262309285',17,R.RUNS,16,2,'33.05'),(PARENT,'4512850363',13,LATEST,11,0,'27.78')]:
  file=m.STATE/sha/PACKAGE/'diag-advice-05'/'campaign.json';raw=m.read(file);st=json.loads(raw)
  check((st['sha'],st['trial'],st['package'],st['capRub'],st['price'],st['bound'],st['manifest'])==(sha,'diag-advice-05',PACKAGE,cap,io.price,io.unit,io.meta['manifestSha256']) and not st['blocked'] and [j['run'] for j in st['jobs']]==list(ids))
  if sha==OLD:check(json.loads(m.read(file.parent/'cancelled.json'))=={'cancelled':True})
  else:
   check(marker=={'closed':True,'trialPath':str(file)} and set(st['closed'])=={c['id'] for cs in io.cases.values() for c in cs} and sum(v=='PASS' for v in st['closed'].values())==15)
   origin=sources[0];cert=json.loads(m.read(origin[0].parent/'interrupted-successor.json'));check(cert==st['recovery'] and cert['oldJournal']==m.sha(origin[1]) and cert['successor']==st['campaignId'] and cert['oldId']==origin[2]['campaignId'] and cert['oldSha']==OLD and cert['newSha']==PARENT)
  seen=set();paid=mc=got=miss=0
  for j in st['jobs']:
   p=j['permit'];run=j['run'];ds=j['ds']
   check(j['state']==('approved' if sha==OLD and run==ids[-1] else 'closed') and json.loads(m.read(m.PERMITS/('paused-'+run)))==1 and json.loads(m.read(m.PERMITS/('agent-targeted-authorization-'+run+'.json'),32768))==p)
   check(p['runId']==run and p['releaseSha']==sha and p['dataset']==ds and p['userId']==owners[ds] and p['campaignId']==st['campaignId'] and p['campaignCapRub']==cap and p['price']==io.price and p['sourceSha256']==st['source'] and p['bound']==io.unit and p['manifestSha256']==st['manifest'])
   rec=io.report(j);rr=rec['results'];ids2={item['id'] for item in p['requests']};check(ids2=={x['id'] for x in rr} and not ids2&(allIds|seen) and len(rr)==len(ids2));seen.update(ids2)
   check(rec['projectSpentAtoms']==cost and rec['projectHeldAtoms']==rec['heldAtoms']=='0' and all(r['state'] in ('reconciled','unseen') for r in rr))
   paid+=int(rec['spentAtoms']);mc+=rec['modelCalls'];got+=sum(r['state']=='reconciled' for r in rr);miss+=sum(r['state']=='unseen' for r in rr)
  check((paid,mc,got,miss)==(int(cost),calls,nseen,nunseen));sources.append((file,raw,st));allIds.update(seen)
 # Historical probe upper bound, unknown hold, and all preceding settled costs.
 check(sum((11387666660,40000000,607245326,5139613274,5263185927,9457697714,10452655539,9279564049,11803758176,5262309285,4512850363,3492555879,m.core.atoms(CAP)))<=100*m.core.ATOM)
 old=sources[0][2];prior=old['jobs'][0]['permit'];R.dbcheck(m,io,'chain',dict(permit=prior))
 oldraw=m.read(m.PERMITS/('agent-targeted-authorization-'+prior['runId']+'.json'),32768);chain=m.read(m.PERMITS/('agent-retained-liability-'+old['campaignId']+'.json'),32768)
 path=sources[1][0].parent/'completed-successor.json';saved=json.loads(m.read(path)) if path.exists() else None
 cid=saved['successor'] if saved else str(uuid.uuid4());check(str(uuid.UUID(cid))==cid and cid not in [s[2]['campaignId'] for s in sources])
 cert=dict(version='cashneuro-completed-successor/1',predecessor=OLD,priorRun=prior['runId'],spentAtoms='9775159648',oldPermitSha256=m.sha(oldraw),priorCertificateHash=m.sha(chain),successor=cid,nextSha=io.a.sha,capRub=CAP)
 check(saved is None or saved==cert);m.write(path,cert,True);m.write(m.PERMITS/('agent-retained-liability-'+cid+'.json'),cert,True,True)
 io.retainedCampaign=cid;return cid
def plan(m,io):
 a=io.a;check=lambda b:m.need(b,'AGENT_FOCUSED_SCOPE_DENIED')
 check((a.mode,a.package,a.trial,a.slots,a.max_rub,a.dataset,a.confirm)==('run',PACKAGE,TRIAL,2,CAP,'all','targeted-advice-v1') and not a.reviewed_free_public_search)
 io.acquire();io.active();check(not io.cancelled());marker=m.STATE/'active-trial.json'
 if io.file.exists():m.show({'status':'EXISTING_TRIAL_REPORT_ONLY_NO_RESEND','paidCallsAdded':0});return 4
 cid=authorize(m,io,json.loads(m.read(marker)));h=io.evidence();cases=subset(io.cases);datasets=[ds for ds,rows in cases.items() if rows]
 unit=int(io.node('unit',dict(price=io.price))['quoteAtoms']);check(0<unit*4<=m.core.atoms(CAP))
 for ds in datasets:
  if ds!='empty_workspace':
   # Retry only a known metadata lock, before state, grants or dispatch.
   for attempt in range(3):
    try:io.renew(ds);break
    except Exception as e:
     if attempt==2 or m.getcode(e)!='STAGING_PROMOTION_LOCK_BUSY':raise
     m.show({'phase':'WAITING_FOR_FIXTURE_LOCK','dataset':ds,'paidCallsAdded':0});time.sleep(3)
  readiness=io.inventory(ds,remainingIds=[c['id'] for c in cases[ds]]);check(readiness['fixtureVerified'] is True and readiness['capFits'] is True)
 st=m.core.new_state(a.sha,PACKAGE,TRIAL,CAP,2,datasets,io.meta['manifestSha256'],h);now=dt.datetime.now(dt.timezone.utc)
 st.update(webDigest=None,campaignId=cid,price=io.price,source=io.source,bound=io.unit,campaignStartsAt=m.stamp(now),campaignExpiresAt=m.stamp(now+dt.timedelta(hours=24)),fixtures={ds:[io.owners[ds],io.snap[ds]['generation'],io.snap[ds]['dataRevision'],io.snap[ds]['globalRevision'],io.snap[ds]['sealSha256'],io.snap[ds]['parentScope'],io.snap[ds]['budgetCohort']] for ds in datasets})
 io.save(st);m.write(marker,{'closed':False,'trialPath':str(io.file)})
 m.show({'phase':'FOCUSED_READY','scenarios':6,'turns':12,'slots':2,'capRub':CAP,'largestGroupReserveRub':str(m.core.D(unit*4)/m.core.ATOM),'paidCallsAdded':0})
 r=m.core.execute(st,cases,unit,io)
 if r['status'] in ('FINISHED','OWNER_CAP_REACHED_NO_NEW_DISPATCH','ACCOUNT_CAPACITY_BLOCKED_NO_SEND'):m.write(marker,{'closed':True,'trialPath':str(io.file)})
 turns=[t for j in st['jobs'] for t in j['turns'].values()];obs=[t['observed'] for t in turns if 'observed' in t]
 m.show({**r,'completedTurns':len(obs),'objectivePassed':sum(t['status']=='PASS' for t in turns),'semanticReview':sum(t['status']=='REVIEW' for t in turns),'failedTurns':sum(t['status']=='FAIL' for t in turns),'dependentNotSent':sum(t['status']=='BLOCKED_DEPENDENCY' for t in turns),'modelCalls':sum(o['calls'] for o in obs),'spentRub':str(m.core.D(sum(int(o['spentAtoms']) for o in obs))/m.core.ATOM),'capRub':CAP,'formalAcceptance':False})
 return 4 if r['status']!='FINISHED' else 3 if any(v=='FAIL' for v in st['closed'].values()) else 0
