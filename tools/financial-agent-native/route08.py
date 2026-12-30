"""Owner-authorized diagnostic campaign after the verified closed field-07.
No live customer, writes to financial data, network search or receipt replay."""
import datetime as dt,json,time,uuid
BASE='ffae3e4561639afa5f696a852504436ef14556d8';PACKAGE='route-v1';TRIAL='diag-route-08';CAP='60.00';PIN='471d9340a18db352fe0f855dc865bf8ae62c4a1420ceb53607381ff8bdcadb86'
PREV_SPENT=1818896515;PREV_JOURNAL='348d9ee29fdd4273652571ec993c5b8640e85d51569f4f26dd1b606d8489bd3b'
def grade(case,ix,t,o):
 e=t['expect'];facts=o.get('facts',[]);steps=o.get('toolSteps',[]);basis=o.get('inputBasis')or{}
 monetary=lambda k,n:any(f.get('sourceKind')=='ledger' and f.get('unit')=='money' and f.get('outputKey')==k and f.get('value')==str(n) and f.get('period') for f in facts)
 checks={'published':o.get('state')=='reconciled' and o.get('status') in ('completed','partial','ambiguous') and bool((o.get('answer')or'').strip()),'original_question':o.get('question')==t['text'],'no_implicit_write':o.get('hasProposal') is False,'no_public_transfer':all(not s.get('publicTransfers') for s in steps),'bounded_calls':type(o.get('calls'))is int and 0<=o['calls']<=3}
 review=['meaning_and_usefulness'];private=[v for v in steps if v.get('tool','').startswith(('analytics.','ledger.','obligations.','history.','budgets.'))]
 if e in ('flow_both','personal_flow'):
  checks['owned_mean_and_minimum']=monetary('monthly_net_flow',17450000) and monetary('monthly_net_flow_minimum',16950000)
  if e=='personal_flow':checks['purpose_scoped_read']=any(x.get('tool')in('analytics.cashflow','analytics.planbasis') for x in private)
 elif e in ('changed_topic','continued_constraints'):checks['same_chat_context_offered']=basis.get('topic') in ('bound','candidate');review=['changed_priority_and_preserved_user_constraints']
 elif e in ('no_private','fresh_general'):
  checks['no_private_reads']=not private and not any(f.get('sourceKind')=='ledger' for f in facts)
  if e=='fresh_general':checks['no_inherited_topic']=basis.get('topic','none')=='none'
 elif e in ('cafe_1000','transport_600'):
  n=60000 if e=='transport_600' else 100000;label='транспорт' if e=='transport_600' else 'кафе'
  direct=(o.get('analysis')or{}).get('value')==str(n) and (o.get('transportCategoryVerified') if e=='transport_600' else o.get('cafeLeafVerified')) and all((o.get('query')or{}).get('filter',{}).get(k)==v for k,v in [('from','2026-10-01'),('through','2026-10-31')])
  checks['owned_exact_slice']=bool(direct) or any(f.get('displayed') and f.get('method')=='sum' and f.get('sourceKind')=='ledger' and f.get('value')==str(n) and label in f.get('scopeLabel','').lower() and f.get('period')=={'from':'2026-10-01','through':'2026-10-31'} for f in facts)
  if direct and o.get('calls')==0:review=[]
 elif e=='deposit_31200':checks['native_exact_no_provider']=(o.get('calculation')or{}).get('endingMinor')=='3120000' and o.get('calls')==0;review=[]
 elif e=='debt_parts':
  checks['owned_debt_breakdown']=any(f.get('sourceKind')=='ledger' and f.get('unit')=='money' and f.get('value')=='4000000' and {(p.get('label'),p.get('value')) for p in f.get('parts',[])}=={('Погашение основного долга','3000000'),('Стоимость кредита','1000000')} and {(p.get('label'),p.get('value')) for row in f.get('parts',[]) for p in row.get('parts',[])}=={('Проценты','800000'),('Комиссии','200000')} for f in facts)
 elif e not in ('debt_choice','choice','position_reason'):raise ValueError('AGENT_ROUTE_CASE_UNKNOWN')
 failed=[k for k,b in checks.items() if not b]
 return dict(status='FAIL' if failed else 'REVIEW' if review else 'PASS',checks=checks,packageFailed=failed,semanticReview=review,formalAcceptance=False)
def verify_previous(m,io,marker):
 check=lambda b:m.need(b,'AGENT_ROUTE_PREDECESSOR_NOT_VERIFIED');F=m.load(m.q.with_name('field07.py'));f=m.STATE/BASE/F.PACKAGE/F.TRIAL/'campaign.json';st=json.loads(m.read(f))
 check(marker==dict(closed=True,trialPath=str(f)) and not st['blocked'] and st['sha']==BASE and (st['package'],st['trial'],st['slots'],st['capRub'])==(F.PACKAGE,F.TRIAL,2,F.CAP) and st['price']==io.price and st['manifest']==io.meta['manifestSha256'])
 raw=m.read(io.home/'tools/financial-agent-native/field07.json');check(m.sha(raw)==st['questionCorpusSha256']=='9ad9a2e0e29e0c11dba647db499803bf269cbf73ced590239f30330747faf3a5')
 old=json.loads(raw)['datasets'];expected={(ds,c['id'],i+1):t['text'] for ds,cases in old.items() for c in cases for i,t in enumerate(c['turns'])}
 pf=m.STATE/F.BASE/'advice-v1/diag-advice-06/campaign.json'
 check(st['previous']['journalSha256']==m.sha(m.read(pf))==PREV_JOURNAL)
 check(F.verify_previous(m,io,dict(closed=True,trialPath=str(pf)))==st['previous'])
 found=set();ids=set();spent=calls=0
 for j in st['jobs']:
  ds=j['ds'];p=j['permit'];rid=str(uuid.UUID(j['run']));check(j['state']=='closed' and p['runId']==rid and p['userId']==io.resolve(ds) and p['releaseSha']==BASE and p['campaignId']==st['campaignId'] and p['dataset']==ds and p['campaignCapRub']==F.CAP and p['policy']['maxModelCalls']==2 and p['price']==st['price'] and p['sourceSha256']==st['source'] and p['bound']==st['bound'] and p['manifestSha256']==st['manifest'])
  check(json.loads(m.read(m.PERMITS/('paused-'+rid)))==1 and json.loads(m.read(m.PERMITS/('agent-targeted-authorization-'+rid+'.json'),32768))==p)
  rec=io.report(j);grant={r['id']:r for r in p['requests']};rr=rec['results'];check(rec['projectSpentAtoms']==str(PREV_SPENT) and rec['heldAtoms']==rec['projectHeldAtoms']=='0' and len(rr)==len(grant)==len(p['requests']) and {r['id'] for r in rr}==set(grant)==set(j['turns']) and not ids.intersection(grant))
  check(sum(int(r['spentAtoms']) for r in rr)==int(rec['spentAtoms']) and sum(r['calls'] for r in rr)==rec['modelCalls'])
  ids.update(grant);spent+=int(rec['spentAtoms']);calls+=rec['modelCalls']
  for r in rr:
   t=j['turns'][r['id']];k=(ds,t['case'],t['turn']);check(k in expected and k not in found and r['state']=='reconciled' and r['question']==expected[k] and grant[r['id']]['questionSha256']==m.sha(r['question'].encode()) and r['spentAtoms']==t['observed']['spentAtoms'] and r['calls']==t['observed']['calls']);found.add(k)
 check(set(st['closed'])=={k[1] for k in expected} and all(v in ('PASS','REVIEW') for v in st['closed'].values()) and found==set(expected) and (spent,calls)==(PREV_SPENT,8))
 check(sum((11387666660,40000000,607245326,5139613274,5263185927,9457697714,10452655539,9279564049,11803758176,5262309285,4512850363,3492555879,F.OLD07_SPENT,spent,m.core.atoms(CAP)))<=200*m.core.ATOM)
 return dict(sha=BASE,campaignId=st['campaignId'],journalSha256=m.sha(m.read(f)),completedTurns=len(found),modelCalls=calls,spentAtoms=str(spent),heldAtoms='0')
def plan(m,io):
 a=io.a;check=lambda b:m.need(b,'AGENT_ROUTE_SCOPE_DENIED')
 check((a.mode,a.package,a.trial,a.slots,a.max_rub,a.dataset,a.confirm)==('run',PACKAGE,TRIAL,3,CAP,'all','targeted-route-v1') and not a.reviewed_free_public_search)
 io.acquire();io.active();check(not io.cancelled());marker=m.STATE/'active-trial.json'
 if io.file.exists():m.show({'status':'EXISTING_TRIAL_REPORT_ONLY_NO_RESEND','paidCallsAdded':0});return 4
 prior=verify_previous(m,io,json.loads(m.read(marker)));h=io.evidence();cases=io.cases
 SCOPE={ds:[c["id"] for c in rows] for ds,rows in cases.items() if rows};check(cases["empty_workspace"]==[] and set(SCOPE)=={"standard_ledger","goal_history","credit_ledger"} and io.meta["questionCorpusSha256"]==PIN)
 unit=int(io.node('unit',dict(price=io.price))['quoteAtoms']);check(0<unit*9<=m.core.atoms(CAP))
 for ds in SCOPE:
  for i in range(3):
   try:io.renew(ds);break
   except Exception as e:
    if i==2 or m.getcode(e)!='STAGING_PROMOTION_LOCK_BUSY':raise
    time.sleep(3)
  r=io.inventory(ds,remainingIds=SCOPE[ds]);check(r['fixtureVerified'] is True and r['capFits'] is True)
 st=m.core.new_state(a.sha,PACKAGE,TRIAL,CAP,3,list(SCOPE),io.meta['manifestSha256'],h);now=dt.datetime.now(dt.timezone.utc)
 st.update(webDigest=None,campaignId=str(uuid.uuid4()),previous=prior,questionCorpusSha256=io.meta['questionCorpusSha256'],price=io.price,source=io.source,bound=io.unit,campaignStartsAt=m.stamp(now),campaignExpiresAt=m.stamp(now+dt.timedelta(hours=24)),fixtures={ds:[io.owners[ds],io.snap[ds]['generation'],io.snap[ds]['dataRevision'],io.snap[ds]['globalRevision'],io.snap[ds]['sealSha256'],io.snap[ds]['parentScope'],io.snap[ds]['budgetCohort']] for ds in SCOPE})
 io.save(st);m.write(marker,dict(closed=False,trialPath=str(io.file)))
 m.show(dict(phase='ROUTING_READY',scenarios=15,turns=21,slots=3,capRub=CAP,prior=prior,paidCallsAdded=0))
 r=m.core.execute(st,cases,unit,io)
 if r['status'] in ('FINISHED','OWNER_CAP_REACHED_NO_NEW_DISPATCH','ACCOUNT_CAPACITY_BLOCKED_NO_SEND'):m.write(marker,dict(closed=True,trialPath=str(io.file)))
 ts=[t for j in st['jobs'] for t in j['turns'].values()];obs=[t['observed'] for t in ts if 'observed' in t]
 m.show({**r,'completedTurns':len(obs),'objectivePassed':sum(t['status']=='PASS' for t in ts),'semanticReview':sum(t['status']=='REVIEW' for t in ts),'failedTurns':sum(t['status']=='FAIL' for t in ts),'dependentNotSent':sum(t['status']=='BLOCKED_DEPENDENCY' for t in ts),'modelCalls':sum(o['calls'] for o in obs),'spentRub':str(m.core.D(sum(int(o['spentAtoms']) for o in obs))/m.core.ATOM),'capRub':CAP,'formalAcceptance':False})
 return 4 if r['status']!='FINISHED' else 3 if any(v=='FAIL' for v in st['closed'].values()) else 0
