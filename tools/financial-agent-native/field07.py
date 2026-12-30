"""Fresh questions; separate question corpus, ordinary targeted receipt/guard.
No new permission on the account with the historical unknown delivery."""
import datetime as dt,json,time,uuid
BASE='b14aec5ecb9de76d0d22c15a799861f6e48cc5a6';TRIAL='diag-field-07';PACKAGE='field-v1';CAP='18.35'
OLD07_SPENT=4939653028
SCOPE={'goal_history':['two-deadlines','volatile-side-income'],'standard_ledger':['transport-only','mixed-exposure'],'credit_ledger':['consumer-repayment-rule','cash-or-debt','short-deposit-control']}
def grade(case,ix,turn,o):
 # Semantic quality never follows from a keyword. Exact arithmetic comes
 # from the independent synthetic fixture, not numbers copied from responses.
 checks=dict(published=o.get('state')=='reconciled' and o.get('status') in ('completed','partial','ambiguous'),question=o.get('question')==turn['text'],
             no_implicit_write=o.get('hasProposal') is False,answer=bool((o.get('answer') or '').strip()),
             calls_in_scope=type(o.get('calls'))is int and 0<=o['calls']<=2,no_public_transfer=all(s.get('publicTransfers',0)==0 for s in o.get('toolSteps',[])))
 review=['meaning_and_usefulness'];code=turn['expect']
 if code=='exact_deposit_20600':
  checks['native_value_and_local_route']=(o.get('calculation') or {}).get('endingMinor')=='2060000' and o.get('calls')==0;review=[]
 elif code=='exact_transport_600':
  q=o.get('query') or {};f=q.get('filter') or {};a=o.get('analysis') or {}
  direct=q.get('metric')=='expenses' and len(f.get('categoryIds') or [])==1 and not f.get('bankId') and f.get('from')=='2026-10-01' and f.get('through')=='2026-10-31' and a.get('value')=='60000' and o.get('transportCategoryVerified') is True
  evidence=any(v.get('displayed') and v.get('method')=='sum' and v.get('value')=='60000' and v.get('unit')=='money' and v.get('sourceKind')=='ledger' and v.get('period')=={'from':'2026-10-01','through':'2026-10-31'} and 'транспорт'in v.get('scopeLabel','').lower() for v in o.get('facts',[]))
  checks['owned_scope_and_exact_total']=direct or evidence
  if direct and o.get('calls')==0:review=[]
 elif code=='verified_rule_or_disclosed_unavailable':
  steps=[s for s in o.get('toolSteps',[]) if s.get('tool')=='sources.reference'];sources=(o.get('advice') or {}).get('sources',[])
  ok=any(s.get('url')=='https://cbr.ru/protection_rights/behavioral_surveillance/ko_cases/ko_cases_28/' and s.get('publishedDate') and s.get('retrievedAt') for s in sources)
  checks['consulted_reference']=bool(steps)
  if ok:checks['dated_rule_returned']=any(s.get('status')=='ok' and s.get('state')=='done' for s in steps)
  else:checks['unavailable_or_missing_citation']=any(s.get('status')in ('failed','unavailable','denied') for s in steps)
  review=['scope_and_legal_meaning' if ok else 'source_unavailable_check_no_unsupported_claim']
 elif code=='periods_and_priorities':
  checks['owned_period_cashflow']=any(f.get('sourceKind')=='ledger' and f.get('outputKey')=='monthly_net_flow' and f.get('value')=='17450000' and f.get('unit')=='money' for f in o.get('facts',[]))
  checks['weak_month']=any(f.get('sourceKind')=='ledger' and f.get('outputKey')=='monthly_net_flow_minimum' and f.get('value')=='16950000' and f.get('unit')=='money' for f in o.get('facts',[]))
 elif code not in ('changed_priority_same_reserve','contingent_income','distinct_exposures','separate_liquidity_and_debt'):raise ValueError('AGENT_FIELD_UNKNOWN_CASE')
 failed=[k for k,b in checks.items() if not b]
 return dict(status='FAIL' if failed else 'REVIEW' if review else 'PASS',checks=checks,packageFailed=failed,semanticReview=review,formalAcceptance=False)
def verify_previous(m,io,marker):
 check=lambda b:m.need(b,'AGENT_FIELD_PREDECESSOR_NOT_VERIFIED')
 f=m.STATE/BASE/'advice-v1'/'diag-advice-06'/'campaign.json';st=json.loads(m.read(f))
 check(marker==dict(closed=True,trialPath=str(f)) and not st['blocked'] and st['sha']==BASE and st['package']=='advice-v1' and st['trial']=='diag-advice-06' and st['capRub']=='23.30' and st['slots']==2 and st['price']==io.price and st['manifest']==io.meta['manifestSha256'])
 F=m.load(m.q.with_name('focused06.py'));R=m.load(m.q.with_name('recovery05.py'))
 known=json.loads(m.read(io.home/'tools/financial-agent-native/suites.json'))['broad'];old=F.subset(known)
 expected={(ds,c['id'],i+1):t['text'] for ds,cases in old.items() for c in cases for i,t in enumerate(c['turns'])}
 owners={ds:io.resolve(ds) for ds in old};check(len(set(owners.values()))==4)
 closed={c['id'] for rows in old.values() for c in rows};check(set(st['closed'])==closed and all(v in ('PASS','REVIEW') for v in st['closed'].values()))
 previous=m.STATE/F.PARENT/'advice-v1'/'diag-advice-05'/'completed-successor.json';raw=m.read(previous);cert=json.loads(raw)
 check(raw==m.read(m.PERMITS/('agent-retained-liability-'+st['campaignId']+'.json')) and cert['successor']==st['campaignId'] and cert['nextSha']==BASE and cert['predecessor']==F.OLD and cert['priorRun']=='694aeba5-8cf9-4da5-b92e-5374d15c42d6' and cert['spentAtoms']=='9775159648' and cert['capRub']=='23.30')
 prior=m.read(m.PERMITS/('agent-targeted-authorization-'+cert['priorRun']+'.json'),32768);check(m.sha(prior)==cert['oldPermitSha256'])
 pp=json.loads(prior);check(pp['releaseSha']==F.OLD and pp['userId']==owners['empty_workspace'] and pp['runId']==cert['priorRun'] and json.loads(m.read(m.PERMITS/('paused-'+pp['runId'])))==1 and cert['priorCertificateHash']==m.sha(m.read(m.PERMITS/('agent-retained-liability-'+pp['campaignId']+'.json'))))
 R.dbcheck(m,io,'chain',dict(permit=pp))
 found=set();ids=set();spent=calls=0
 for j in st['jobs']:
  p=j['permit'];ds=j['ds'];run=str(uuid.UUID(j['run']));check(j['state']=='closed' and p['runId']==run and p['userId']==owners[ds] and p['releaseSha']==BASE and p['campaignId']==st['campaignId'] and p['dataset']==ds and p['campaignCapRub']=='23.30' and p['policy']['maxModelCalls']==2 and p['price']==st['price'] and p['sourceSha256']==st['source'] and p['bound']==st['bound'] and p['manifestSha256']==st['manifest'])
  check(json.loads(m.read(m.PERMITS/('paused-'+run)))==1 and json.loads(m.read(m.PERMITS/('agent-targeted-authorization-'+run+'.json'),32768))==p)
  rec=io.report(j);rr=rec['results'];grant={r['id']:r for r in p['requests']};check(rec['projectSpentAtoms']==str(OLD07_SPENT) and rec['heldAtoms']==rec['projectHeldAtoms']=='0' and len(rr)==len(grant)==len(p['requests']) and {r['id'] for r in rr}==set(grant)==set(j['turns']) and not ids.intersection(grant))
  ids.update(grant);spent+=int(rec['spentAtoms']);calls+=rec['modelCalls']
  for r in rr:
   t=j['turns'][r['id']];key=(ds,t['case'],t['turn']);check(key in expected and key not in found and r['state']=='reconciled' and expected[key]==r['question'] and grant[r['id']]['questionSha256']==m.sha(r['question'].encode()) and r['spentAtoms']==t['observed']['spentAtoms'] and r['calls']==t['observed']['calls']);found.add(key)
 check(found==set(expected) and (spent,calls)==(OLD07_SPENT,14))
 check(sum((11387666660,40000000,607245326,5139613274,5263185927,9457697714,10452655539,9279564049,11803758176,5262309285,4512850363,3492555879,spent,m.core.atoms(CAP)))<=100*m.core.ATOM)
 return dict(sha=BASE,campaignId=st['campaignId'],journalSha256=m.sha(m.read(f)),completedTurns=len(found),modelCalls=calls,spentAtoms=str(spent),heldAtoms='0')
def plan(m,io):
 a=io.a;check=lambda b:m.need(b,'AGENT_FIELD_SCOPE_DENIED')
 check((a.mode,a.package,a.trial,a.slots,a.max_rub,a.dataset,a.confirm)==('run',PACKAGE,TRIAL,2,CAP,'all','targeted-field-v1') and not a.reviewed_free_public_search)
 io.acquire();io.active();check(not io.cancelled());marker=m.STATE/'active-trial.json'
 if io.file.exists():m.show({'status':'EXISTING_TRIAL_REPORT_ONLY_NO_RESEND','paidCallsAdded':0});return 4
 prior=verify_previous(m,io,json.loads(m.read(marker)));h=io.evidence();cases=io.cases
 check(cases['empty_workspace']==[] and all([c['id'] for c in cases[ds]]==ids for ds,ids in SCOPE.items()))
 unit=int(io.node('unit',dict(price=io.price))['quoteAtoms']);check(0<unit*4<=m.core.atoms(CAP))
 for ds in SCOPE:
  for i in range(3):
   try:io.renew(ds);break
   except Exception as e:
    if i==2 or m.getcode(e)!='STAGING_PROMOTION_LOCK_BUSY':raise
    time.sleep(3)
  r=io.inventory(ds,remainingIds=SCOPE[ds]);check(r['fixtureVerified'] is True and r['capFits'] is True)
 st=m.core.new_state(a.sha,PACKAGE,TRIAL,CAP,2,list(SCOPE),io.meta['manifestSha256'],h);now=dt.datetime.now(dt.timezone.utc)
 st.update(webDigest=None,campaignId=str(uuid.uuid4()),previous=prior,questionCorpusSha256=io.meta['questionCorpusSha256'],price=io.price,source=io.source,bound=io.unit,campaignStartsAt=m.stamp(now),campaignExpiresAt=m.stamp(now+dt.timedelta(hours=24)),fixtures={ds:[io.owners[ds],io.snap[ds]['generation'],io.snap[ds]['dataRevision'],io.snap[ds]['globalRevision'],io.snap[ds]['sealSha256'],io.snap[ds]['parentScope'],io.snap[ds]['budgetCohort']] for ds in SCOPE})
 io.save(st);m.write(marker,dict(closed=False,trialPath=str(io.file)))
 m.show(dict(phase='INDEPENDENT_READY',scenarios=7,turns=8,slots=2,capRub=CAP,prior=prior,paidCallsAdded=0))
 r=m.core.execute(st,cases,unit,io)
 if r['status'] in ('FINISHED','OWNER_CAP_REACHED_NO_NEW_DISPATCH','ACCOUNT_CAPACITY_BLOCKED_NO_SEND'):m.write(marker,dict(closed=True,trialPath=str(io.file)))
 ts=[t for j in st['jobs'] for t in j['turns'].values()];obs=[t['observed'] for t in ts if 'observed' in t]
 m.show({**r,'completedTurns':len(obs),'objectivePassed':sum(t['status']=='PASS' for t in ts),'semanticReview':sum(t['status']=='REVIEW' for t in ts),'failedTurns':sum(t['status']=='FAIL' for t in ts),'dependentNotSent':sum(t['status']=='BLOCKED_DEPENDENCY' for t in ts),'modelCalls':sum(o['calls'] for o in obs),'spentRub':str(m.core.D(sum(int(o['spentAtoms']) for o in obs))/m.core.ATOM),'capRub':CAP,'formalAcceptance':False})
 return 4 if r['status']!='FINISHED' else 3 if any(v=='FAIL' for v in st['closed'].values()) else 0
