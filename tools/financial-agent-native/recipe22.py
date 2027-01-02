BASE='ba81a3cbbb199caadd45ed4b1fa3b747fff05c5c';PACKAGE='recipe-v1';TRIAL='diag-recipe-22';CAP='32.00';PIN='bc3e062ed14d25a2807ca921c1baffdb268bf3363d22a73037f57ee996249623'
def verify_previous(m,io,marker):
 prev=m.load(m.q.with_name('format21.py'))
 return m.load(m.q.with_name('authority09.py')).checked_predecessor(m,io,marker,BASE,'format21.py','format21.json',prev.PIN,'choice-v1/diag-choice-20/campaign.json',3035723357,11,134615963513,CAP,{'money-and-term'})
def early(m,io,prior,scope):
 m.need((prior['sha'],prior['completedTurns'],prior['spentAtoms'],prior['modelCalls'])==(BASE,6,'3035723357',11) and prior['heldAtoms']=='0' and {d:len(cs) for d,cs in scope.items()}=={'goal_history':3},'AGENT_RECIPE_PREDECESSOR_REQUIRED')
 for ds,cs in scope.items():
  r=io.chat_room(ds);m.need(r['owners']==1 and all(type(r[k]) is int and r[k]>=0 for k in ('used','holds','pending')),'AGENT_SYNTHETIC_OWNER_UNPROVED');m.show(dict(phase='CHAT_ROOM',dataset=ds,free=max(0,100-r['used']),required=len(cs),pending=r['pending'],holds=r['holds'],paidCallsAdded=0))
  m.need(r['pending']==r['holds']==0,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');m.need(100-r['used']>=len(cs),'AGENT_CHAT_CAPACITY_REQUIRED')
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'RECIPE_READY',frozenset(('goal_history',)),early,max_group_turns=2)
def grade(case,ix,t,o):
 e=t['expect'];a=o.get('answer') or '';facts=[f for f in o.get('facts',[]) if f.get('displayed')];calc=o.get('calculation') or {};ss=o.get('toolSteps') or []
 checks={'published':o.get('state')=='reconciled' and o.get('question')==t['text'] and o.get('status') in ('completed','partial','ambiguous') and bool(a.strip()),'bounded':0<=o.get('calls',99)<=3,'no_writes_or_public_transfer':o.get('hasProposal') is False and not any(s.get('publicTransfers') or s.get('tool')=='proposal.prepare' for s in ss)}
 if e in ('interest','edited'):
  n='49204' if e=='interest' else '73806';checks['earned_interest']=str(calc.get('interestMinor'))==n or any(f.get('sourceKind')=='calculation' and f.get('calculatorKind')=='deposit' and f.get('value')==n and f.get('outputKey')=='interest' for f in facts)
 if e in ('real','independent'):
  val='10' if e=='real' else '20';checks['real_return']=(calc.get('kind')=='real_return' and str(calc.get('realReturnPercent')) in (val,val+'.00')) or any(f.get('sourceKind')=='calculation' and f.get('unit')=='percent' and f.get('value')==val+'00' for f in facts)
 if e=='independent':checks['no_prior_or_private_read']=not any(s['tool'].startswith(('history.','ledger.','analytics.','obligations.')) for s in ss)
 if e in ('two','second'):
  expected={'30000','72000'} if e=='two' else {'108000'};proof={str(f.get('value')) for f in facts if f.get('sourceKind')=='calculation' and f.get('calculatorKind')=='deposit' and f.get('outputKey')=='interest'}
  if calc.get('kind')=='deposit':proof.add(str(calc.get('interestMinor')))
  proof.update(str(v.get('value')) for section in o.get('sectionCalculations',[]) if section.get('kind')=='deposit' for v in section.get('metrics',[]) if v.get('metric')=='interest' and v.get('unit')=='money')
  checks['published_interest']=expected.issubset(proof)
 return dict(status='FAIL' if not all(checks.values()) else 'PASS' if e in ('edited','real') else 'REVIEW',checks=checks,packageFailed=[k for k,v in checks.items() if not v],semanticReview=[t['review']],formalAcceptance=False)
