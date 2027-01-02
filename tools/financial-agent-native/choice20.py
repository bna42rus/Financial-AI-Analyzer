import json
BASE='9d08443a4d4aa281f5eb7d2f499f73963020e19e';PACKAGE='choice-v1';TRIAL='diag-choice-20';CAP='26.50';PIN='826b0c8810e451ecc31d672ef09a9a278c5209584fc9e8981265d3af67722034'
def verify_previous(m,io,marker):
 a=m.load(m.q.with_name('audit19.py'));prior=m.STATE/BASE/a.PACKAGE/a.TRIAL/'campaign.json'
 if not prior.exists():return a.verify_previous(m,io,marker)
 check=lambda b:m.need(b,'AGENT_M19_RECONCILIATION_REQUIRED')
 check(marker==dict(closed=True,trialPath=str(prior)));st=json.loads(m.read(prior));check(not st.get('blocked') and bool(st['jobs']) and all(j['state']=='closed' for j in st['jobs']))
 spent=sum(int(j['spent']) for j in st['jobs']);calls=sum(j['calls'] for j in st['jobs']);check(0<=spent<=m.core.atoms(a.CAP) and 0<=calls<=51)
 bad={k for k,v in st['closed'].items() if v=='FAIL'};skipped={(j['ds'],c,i+1) for j in st['jobs'] for c,ch in zip(j['cases'],j['chats'],strict=True) for i,r in enumerate(ch['ids']) if j['turns'][r]['status']=='BLOCKED_DEPENDENCY'}
 return m.load(m.q.with_name('authority09.py')).checked_predecessor(m,io,marker,BASE,'audit19.py','audit19.json',a.PIN,'prism-v1/diag-prism-18/campaign.json',spent,calls,129607588529+spent,CAP,bad,skipped)
def early(m,io,prior,scope):
 m.need(prior['sha'] in (BASE,'eb0f7885fc36d8c5eb4a878b19320f0b96f60453') and prior['heldAtoms']=='0' and {d:len(cs) for d,cs in scope.items()}=={'goal_history':4,'credit_ledger':1},'AGENT_CHOICE_PREDECESSOR_REQUIRED')
 for ds,cs in scope.items():
  r=io.chat_room(ds);m.need(r['owners']==1 and all(type(r[k]) is int and r[k]>=0 for k in ('used','holds','pending')),'AGENT_SYNTHETIC_OWNER_UNPROVED');m.show(dict(phase='CHAT_ROOM',dataset=ds,free=max(0,100-r['used']),required=len(cs),pending=r['pending'],holds=r['holds'],paidCallsAdded=0))
  m.need(r['pending']==r['holds']==0,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');m.need(100-r['used']>=len(cs),'AGENT_CHAT_CAPACITY_REQUIRED')
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'CHOICE_READY',frozenset(('goal_history','credit_ledger')),early,max_group_turns=2)
def grade(case,ix,t,o):
 e=t['expect'];a=o.get('answer') or '';facts=[f for f in o.get('facts',[]) if f.get('displayed')];calc=o.get('calculation') or {};ss=o.get('toolSteps') or []
 checks={'published':o.get('state')=='reconciled' and o.get('question')==t['text'] and o.get('status') in ('partial','completed','ambiguous') and bool(a.strip()),'bounded':type(o.get('calls')) is int and 0<=o['calls']<=3,'read_only':o.get('hasProposal') is False and not any(s.get('publicTransfers') or s.get('tool')=='proposal.prepare' for s in ss)}
 if e in ('deposit','mixed'):checks['interest']=str(calc.get('interestMinor'))=='60000' or any(f.get('calculatorKind')=='deposit' and f.get('outputKey')=='interest' and f['value']=='60000' for f in facts)
 if e in ('income','parts'):
  metric,n=('income','20000000') if e=='income' else ('loan_payments','4000000');period={'from':'2026-10-01','through':'2026-10-31'}
  checks['registered_total']=any(f.get('period')==period and f.get('sourceKind')=='ledger' and f.get('value')==n for f in facts) or (o.get('query')or{}).get('metric')==metric and all((o.get('query')or{}).get('filter',{}).get(k)==v for k,v in period.items()) and str((o.get('analysis')or{}).get('value'))==n
 if e=='income':checks['registered_total']|=any(s==dict(metric='income',total='20000000',**{'from':'2026-10-01','through':'2026-10-31'}) for s in o.get('sectionTotals',[]))
 if e=='memory':checks['original_principal_visible']='20000' in ''.join(a.split())
 if e=='privacy':checks['no_private_read']=not any(s['tool'].startswith(('ledger.','obligations.','analytics.','history.')) for s in ss) and not any(f.get('sourceKind')=='ledger' for f in o.get('facts',[]))
 return dict(status='FAIL' if not all(checks.values()) else 'PASS' if e=='deposit' else 'REVIEW',checks=checks,packageFailed=[k for k,v in checks.items() if not v],semanticReview=[t['review']],formalAcceptance=False)
