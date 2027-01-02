BASE='a4d472180c0c2dd1fb45919960e5a20de1727c27';PACKAGE='format-v1';TRIAL='diag-format-21';CAP='32.00';PIN='e3dcdeee3df9bcb90dafc19b571b6f64d3ee745c3ff7427b9a41e06cd5ba447f'
def verify_previous(m,io,marker):
 prev=m.load(m.q.with_name('choice20.py'))
 return m.load(m.q.with_name('authority09.py')).checked_predecessor(m,io,marker,BASE,'choice20.py','choice20.json',prev.PIN,'prism-v1/diag-prism-18/campaign.json',1972651627,8,131580240156,CAP,{'payment-and-definition'},parent_base='eb0f7885fc36d8c5eb4a878b19320f0b96f60453')
def early(m,io,prior,scope):
 m.need((prior['sha'],prior['completedTurns'],prior['spentAtoms'],prior['modelCalls'])==(BASE,6,'1972651627',8) and prior['heldAtoms']=='0' and {d:len(cs) for d,cs in scope.items()}=={'goal_history':3,'credit_ledger':1},'AGENT_FORMAT_PREDECESSOR_REQUIRED')
 for ds,cs in scope.items():
  r=io.chat_room(ds);m.need(r['owners']==1 and all(type(r[k]) is int and r[k]>=0 for k in ('used','holds','pending')),'AGENT_SYNTHETIC_OWNER_UNPROVED');m.show(dict(phase='CHAT_ROOM',dataset=ds,free=max(0,100-r['used']),required=len(cs),pending=r['pending'],holds=r['holds'],paidCallsAdded=0))
  m.need(r['pending']==r['holds']==0,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');m.need(100-r['used']>=len(cs),'AGENT_CHAT_CAPACITY_REQUIRED')
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'FORMAT_READY',frozenset(('goal_history','credit_ledger')),early,max_group_turns=2)
def grade(case,ix,t,o):
 e=t['expect'];a=o.get('answer') or '';facts=[f for f in o.get('facts',[]) if f.get('displayed')];calc=o.get('calculation') or {};ss=o.get('toolSteps') or []
 checks={'published':o.get('state')=='reconciled' and o.get('question')==t['text'] and o.get('status') in ('completed','partial','ambiguous') and bool(a.strip()),'bounded':0<=o.get('calls',99)<=3,'no_writes_or_public_transfer':o.get('hasProposal') is False and not any(s.get('publicTransfers') or s.get('tool')=='proposal.prepare' for s in ss)}
 if e in ('interest','edited'):
  n='49204' if e=='interest' else '73806';checks['earned_interest']=str(calc.get('interestMinor'))==n or any(f.get('sourceKind')=='calculation' and f.get('calculatorKind')=='deposit' and f.get('value')==n and f.get('outputKey')=='interest' for f in facts)
 if e=='real':checks['real_return']=(calc.get('kind')=='real_return' and str(calc.get('realReturnPercent')) in ('10','10.00')) or any(f.get('sourceKind')=='calculation' and f.get('calculatorKind')=='real_return' and f.get('unit')=='percent' and f.get('value')=='1000' for f in facts)
 if e=='parts':
  period={'from':'2026-10-01','through':'2026-10-31'};checks['paid_in_october']=any(f.get('sourceKind')=='ledger' and f.get('value')=='4000000' and f.get('period')==period and f.get('outputKey')=='total' and {p.get('value') for p in f.get('parts',[])}>={'3000000','1000000'} for f in facts) or any(x==dict(metric='loan_payments',**period,total='4000000') for x in o.get('sectionTotals',[]))
 if e in ('privacy','prior_fee'):checks['no_fresh_private_read']=not any(s['tool'].startswith(('analytics.','ledger.','obligations.')) for s in ss)
 if e=='prior_fee':
  parts=[p for f in facts if f.get('sourceKind')=='ledger' and f.get('period')=={'from':'2026-10-01','through':'2026-10-31'} for v in f.get('parts',[]) for p in v.get('parts',[])];checks['fee_when_presented_is_correct']=not parts or ('2000' in ''.join(a.split()) and any(p['value']=='200000' and 'комисс' in p['label'].lower() for p in parts))
  # No parts shown is not evidence the fee was zero. Original question asked for TOTAL only; joint inspection of both replies is mandatory here.
 return dict(status='FAIL' if not all(checks.values()) else 'PASS' if e in ('edited','real') else 'REVIEW',checks=checks,packageFailed=[k for k,v in checks.items() if not v],semanticReview=[t['review']],formalAcceptance=False)
