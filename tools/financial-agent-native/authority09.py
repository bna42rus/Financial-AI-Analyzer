import datetime as dt,json,time,uuid
BASE='be4d98fa52e187d159c72778bdec88247bda3988';PACKAGE='authority-v1';TRIAL='diag-authority-09';CAP='60.00';PIN='505214ffeda86e7719239620586e9b9b845e2d1ae8af64de54dafae202e75e01';PREV_SPENT=6591788267
def grade(case,ix,t,o):
 e=t['expect'];a=o.get('answer')or'';facts=o.get('facts')or[];steps=o.get('toolSteps')or[]
 checks={'original':o.get('question')==t['text'],'reconciled':o.get('state')=='reconciled' and o.get('status') in ('completed','partial','ambiguous') and bool(a.strip()),'no_write_or_web':o.get('hasProposal') is False and not any(s.get('publicTransfers') for s in steps),'bounded':type(o.get('calls'))is int and 0<=o['calls']<=3}
 p=[s for s in steps if s.get('tool','').startswith(('analytics.','ledger.','obligations.','history.'))]
 raw=a.replace(' ','').replace(chr(160),'').replace(chr(8239),'')
 if e in ('general','denied'):
  checks['no_private_reads']=not p and not any(f.get('sourceKind')=='ledger' for f in facts)
  if e=='general':checks['no_compulsory_ledger_question']=o.get('pendingField')!='ledger_scope' and 'Какую категорию, карту или банк выбрать' not in a
 elif e in ('single','leaf'):
  n=60000 if e=='single' else 100000;key='транспорт' if e=='single' else 'кафе'
  checks['exact_owned_amount']=(o.get('analysis')or{}).get('value')==str(n) and bool(o.get('transportCategoryVerified') if e=='single' else o.get('cafeLeafVerified')) and (o.get('query')or{}).get('filter',{}).get('from')=='2026-10-01' and (o.get('query')or{}).get('filter',{}).get('through')=='2026-10-31' or any(f.get('displayed') and f.get('value')==str(n) and f.get('method')=='sum' and key in f.get('scopeLabel','').lower() and f.get('period')=={'from':'2026-10-01','through':'2026-10-31'} for f in facts)
  if e=='leaf':checks['no_parent_as_second_result']='еда вне дома:' not in a.lower()
 elif e=='groups':
  checks['visible_group_results']=all(w in raw for w in ('6100','4000','1000','600','500')) and all(w in a.lower() for w in ('продукт','транспорт'))
 elif e=='flow':checks['observed_flow']=any(f.get('outputKey')=='monthly_net_flow' and f.get('value')=='17450000' for f in facts)
 elif e=='deposit':checks['native_exact']=(o.get('calculation')or{}).get('endingMinor')=='3120000' and o.get('calls')==0
 else:raise ValueError('AGENT_AUTHORITY_CASE_UNKNOWN')
 bad=[k for k,v in checks.items() if not v];review=[] if e=='deposit' else ['read_visible_result_and_usefulness']
 return dict(status='FAIL' if bad else 'REVIEW' if review else 'PASS',checks=checks,packageFailed=bad,semanticReview=review,formalAcceptance=False)
def verify_previous(m,io,marker):
 return checked_predecessor(m,io,marker,BASE,'route08.py','route08.json','471d9340a18db352fe0f855dc865bf8ae62c4a1420ceb53607381ff8bdcadb86','field-v1/diag-field-07/campaign.json',PREV_SPENT,24,86521057024,CAP)

def checked_predecessor(m,io,marker,base,module,corpus,pin,parent,expected_spent,expected_calls,cumulative,cap,failed_cases=frozenset(),not_sent=frozenset(),parent_base=None):
 check=lambda b:m.need(b,'AGENT_ROUTE_PREDECESSOR_NOT_VERIFIED');F=m.load(m.q.with_name(module));f=m.STATE/base/F.PACKAGE/F.TRIAL/'campaign.json';st=json.loads(m.read(f))
 check(marker==dict(closed=True,trialPath=str(f)) and not st['blocked'] and st['sha']==base and (st['package'],st['trial'],st['slots'],st['capRub'])==(F.PACKAGE,F.TRIAL,3,F.CAP) and st['price']==io.price and st['manifest']==io.meta['manifestSha256'])
 raw=m.read(io.home/'tools/financial-agent-native'/corpus);check(m.sha(raw)==st['questionCorpusSha256']==pin)
 old=json.loads(raw)['datasets'];expected={(ds,c['id'],i+1):t['text'] for ds,cases in old.items() for c in cases for i,t in enumerate(c['turns'])}
 pf=m.STATE/(parent_base if parent_base is not None else F.BASE)/parent
 check(st['previous']['journalSha256']==m.sha(m.read(pf)))
 check(F.verify_previous(m,io,dict(closed=True,trialPath=str(pf)))==st['previous'])
 found=set();skipped=set();ids=set();spent=calls=0
 for j in st['jobs']:
  ds=j['ds'];p=j['permit'];rid=str(uuid.UUID(j['run']));check(j['state']=='closed' and p['runId']==rid and p['userId']==io.resolve(ds) and p['releaseSha']==base and p['campaignId']==st['campaignId'] and p['dataset']==ds and p['campaignCapRub']==F.CAP and p['policy']['maxModelCalls']==3 and p['price']==st['price'] and p['sourceSha256']==st['source'] and p['bound']==st['bound'] and p['manifestSha256']==st['manifest'])
  check(json.loads(m.read(m.PERMITS/('paused-'+rid)))==1 and json.loads(m.read(m.PERMITS/('agent-targeted-authorization-'+rid+'.json'),32768))==p)
  rec=io.report(j);grant={r['id']:r for r in p['requests']};rr=rec['results'];check(rec['projectSpentAtoms']==str(expected_spent) and rec['heldAtoms']==rec['projectHeldAtoms']=='0' and len(rr)==len(grant)==len(p['requests']) and {r['id'] for r in rr}==set(grant)==set(j['turns']) and not ids.intersection(grant))
  check(sum(int(r['spentAtoms']) for r in rr if r['state']!='unseen')==int(rec['spentAtoms']) and sum(r['calls'] for r in rr)==rec['modelCalls'])
  ids.update(grant);spent+=int(rec['spentAtoms']);calls+=rec['modelCalls']
  positions={rid:(ds,case,n+1,ch) for case,ch in zip(j['cases'],j['chats'],strict=True) for n,rid in enumerate(ch['ids'])}
  for r in rr:
   t=j['turns'][r['id']]
   check(r['state']=='reconciled' or not_sent and r['state']=='unseen')
   if not_sent and r['state']=='unseen':
    qid=r['id'];ds0,case,n,ch=positions[qid];k=(ds0,case,n)
    check(k in not_sent and k in expected and k not in found and n>1 and t=={'status':'BLOCKED_DEPENDENCY'} and r=={'id':qid,'state':'unseen','calls':0} and j['turns'][ch['ids'][n-2]]['status']=='FAIL' and grant[qid]['questionSha256']==m.sha(expected[k].encode()) and grant[qid]['chatId']==ch['id'] and grant[qid]['chatEpoch']==ch['epoch'])
    found.add(k);skipped.add(k);continue
   k=(ds,t['case'],t['turn']);check(k in expected and k not in found and r['state']=='reconciled' and r['question']==expected[k] and grant[r['id']]['questionSha256']==m.sha(r['question'].encode()) and r['spentAtoms']==t['observed']['spentAtoms'] and r['calls']==t['observed']['calls']);found.add(k)
 check(skipped==not_sent and set(st['closed'])=={k[1] for k in expected} and {k for k,v in st['closed'].items() if v=='FAIL'}==failed_cases and all(v in ('PASS','REVIEW','FAIL') for v in st['closed'].values()) and found==set(expected) and (spent,calls)==(expected_spent,expected_calls))
 check(cumulative+3492555879+40000000+m.core.atoms(cap)<=200*m.core.ATOM)
 return dict(sha=base,campaignId=st['campaignId'],journalSha256=m.sha(m.read(f)),completedTurns=len(found)-len(skipped),modelCalls=calls,spentAtoms=str(spent),heldAtoms='0')
def plan(m,io):
 return run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'AUTHORITY_READY')

def run_registered(m,io,package,trial,cap,pin,verify,phase,permitted_datasets=frozenset(('standard_ledger','goal_history','credit_ledger')),before_evidence=None,max_group_turns=3):
 a=io.a;check=lambda b:m.need(b,'AGENT_ROUTE_SCOPE_DENIED')
 check((a.mode,a.package,a.trial,a.slots,a.max_rub,a.dataset,a.confirm)==('run',package,trial,3,cap,'all','targeted-'+package) and not a.reviewed_free_public_search)
 io.acquire();io.active();check(not io.cancelled());marker=m.STATE/'active-trial.json'
 if io.file.exists():m.show({'status':'EXISTING_TRIAL_REPORT_ONLY_NO_RESEND','paidCallsAdded':0});return 4
 prior=verify(m,io,json.loads(m.read(marker)));cases=io.cases
 SCOPE={ds:[c["id"] for c in rows] for ds,rows in cases.items() if rows};check(cases["empty_workspace"]==[] and set(SCOPE)==permitted_datasets and io.meta["questionCorpusSha256"]==pin)
 if before_evidence:before_evidence(m,io,prior,SCOPE)
 h=io.evidence();unit=int(io.node('unit',dict(price=io.price))['quoteAtoms']);check(1<=max_group_turns<=3 and 0<unit*3*max_group_turns<=m.core.atoms(cap))
 for ds in SCOPE:
  for i in range(3):
   try:io.renew(ds);break
   except Exception as e:
    if i==2 or m.getcode(e)!='STAGING_PROMOTION_LOCK_BUSY':raise
    time.sleep(3)
  r=io.inventory(ds,remainingIds=SCOPE[ds]);check(r['fixtureVerified'] is True and r['capFits'] is True)
 st=m.core.new_state(a.sha,package,trial,cap,3,list(SCOPE),io.meta['manifestSha256'],h);now=dt.datetime.now(dt.timezone.utc)
 st.update(webDigest=None,campaignId=str(uuid.uuid4()),previous=prior,questionCorpusSha256=io.meta['questionCorpusSha256'],price=io.price,source=io.source,bound=io.unit,campaignStartsAt=m.stamp(now),campaignExpiresAt=m.stamp(now+dt.timedelta(hours=24)),fixtures={ds:[io.owners[ds],io.snap[ds]['generation'],io.snap[ds]['dataRevision'],io.snap[ds]['globalRevision'],io.snap[ds]['sealSha256'],io.snap[ds]['parentScope'],io.snap[ds]['budgetCohort']] for ds in SCOPE})
 io.save(st);m.write(marker,dict(closed=False,trialPath=str(io.file)))
 m.show(dict(phase=phase,scenarios=sum(map(len,cases.values())),turns=sum(len(c['turns']) for cs in cases.values() for c in cs),slots=3,capRub=cap,prior=prior,paidCallsAdded=0))
 r=m.core.execute(st,cases,unit,io)
 if r['status'] in ('FINISHED','OWNER_CAP_REACHED_NO_NEW_DISPATCH','ACCOUNT_CAPACITY_BLOCKED_NO_SEND'):m.write(marker,dict(closed=True,trialPath=str(io.file)))
 ts=[t for j in st['jobs'] for t in j['turns'].values()];obs=[t['observed'] for t in ts if 'observed' in t]
 m.show({**r,'completedTurns':len(obs),'objectivePassed':sum(t['status']=='PASS' for t in ts),'semanticReview':sum(t['status']=='REVIEW' for t in ts),'failedTurns':sum(t['status']=='FAIL' for t in ts),'dependentNotSent':sum(t['status']=='BLOCKED_DEPENDENCY' for t in ts),'modelCalls':sum(o['calls'] for o in obs),'spentRub':str(m.core.D(sum(int(o['spentAtoms']) for o in obs))/m.core.ATOM),'capRub':cap,'formalAcceptance':False})
 return 4 if r['status']!='FINISHED' else 3 if any(v=='FAIL' for v in st['closed'].values()) else 0
