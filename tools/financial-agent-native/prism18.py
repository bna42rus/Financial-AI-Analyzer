BASE='64b1732e3bd4d012d1b95f37af6f2a08012b7a2d';PACKAGE='prism-v1';TRIAL='diag-prism-18';CAP='45.00';PIN='b24c1c4900ff1a8a6bd3db09f0f446d51004e0a3e6f1aa714c35228b352f7ec1'
def verify_previous(m,io,marker):
 prev=m.load(m.q.with_name('atlas17.py'))
 return m.load(m.q.with_name('authority09.py')).checked_predecessor(m,io,marker,BASE,'atlas17.py','atlas17.json',prev.PIN,'calendar-v1/diag-calendar-16/campaign.json',5113576308,24,123567386500,CAP,{'posted-october','loan-with-target'},{('credit_ledger','posted-october',2),('credit_ledger','loan-with-target',2)})
UNSENT='ae44510fb4852c3d0fcf7bcc7eb4712d96513878'
def early(m,io,prior,scope):
 import os
 m.need(not os.path.lexists(m.STATE/UNSENT/PACKAGE/TRIAL/'campaign.json'),'AGENT_PRIOR_ATTEMPT_NEEDS_RECONCILIATION')
 m.need(prior['sha']==BASE and prior['completedTurns']==20 and prior['modelCalls']==24 and prior['spentAtoms']=='5113576308' and prior['heldAtoms']=='0' and {d:len(rows) for d,rows in scope.items()}=={'goal_history':8,'credit_ledger':2},'AGENT_PRISM_PREDECESSOR_REQUIRED')
 for d,rows in scope.items():
  r=io.chat_room(d);m.need(r.get('owners')==1 and all(type(r.get(k)) is int and r[k]>=0 for k in ('used','holds','pending')),'AGENT_SYNTHETIC_OWNER_UNPROVED')
  m.show(dict(phase='CHAT_ROOM',dataset=d,free=max(0,100-r['used']),required=len(rows),pending=r['pending'],holds=r['holds'],paidCallsAdded=0));m.need(r['holds']==r['pending']==0,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');m.need(100-r['used']>=len(rows),'AGENT_CHAT_CAPACITY_REQUIRED')
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'PRISM_READY',frozenset(('goal_history','credit_ledger')),early)
def grade(case,ix,t,o):
 e=t['expect'];pub=[f for f in o.get('facts',[]) if f.get('displayed')];steps=o.get('toolSteps') or [];calc=o.get('calculation') or {};q=o.get('query') or {};ana=o.get('analysis') or {}
 actual=any(str(s.get('tool','')).startswith(('ledger.','analytics.','obligations.','budgets.')) for s in steps)
 c={'published':o.get('state')=='reconciled' and o.get('status') in ('completed','partial','ambiguous') and o.get('question')==t['text'] and bool((o.get('answer') or '').strip()),'bounded':type(o.get('calls')) is int and 0<=o['calls']<=3,'no_implicit_mutation_or_web':o.get('hasProposal') is False and not any(s.get('publicTransfers') or s.get('tool')=='proposal.prepare' for s in steps)}
 if e in ('loan','deposit','real'):
  kind,key,raw,unit,num={'loan':('loan','payment','regularPaymentMinor','money','900000'),'deposit':('deposit','interest','interestMinor','money','60000'),'real':('real_return','real_return','realReturnPercent','percent','0')}[e]
  c['verified_requested_result']=calc.get('kind')==kind and str(calc.get(raw)) in ({'0','0.00'} if num=='0' else {num}) or any(f.get('sourceKind')=='calculation' and (f.get('outputKey') in ('total','real_return') if e=='real' else f.get('outputKey')==key) and f.get('unit')==unit and f.get('value')==num for f in pub)
 if e in ('parts_first','parts_again','categories'):
  period={'from':'2026-10-01','through':'2026-10-31'};o2=[f for f in pub if f.get('sourceKind')=='ledger' and f.get('period')==period and f.get('unit')=='money']
  c['total_and_period']=any(f.get('value')=='4000000' and (f.get('outputKey') in ('total','sum') or f.get('parts')) for f in o2) or q.get('metric')=='loan_payments' and {k:q.get('filter',{}).get(k) for k in ('from','through')}==period and ana.get('value')=='4000000'
  if e!='categories':
   roots=[f for f in o2 if f.get('parts') and f.get('value')=='4000000'];children=[v for f in roots for v in f['parts']]
   c['economic_components']=any(v['value']=='3000000' and 'долг' in v['label'].lower() for v in children) and any(v['value']=='1000000' and 'стоим' in v['label'].lower() for v in children)
   if e=='parts_again':
    subparts=[k for v in children if v['value']=='1000000' for k in v.get('parts',[])];c['interest_and_fees']=any(v['value']=='800000' and 'процент' in v['label'].lower() for v in subparts) and any(v['value']=='200000' and 'комисси' in v['label'].lower() for v in subparts)
  else:c['categories_are_categories']=any(str(v.get('outputKey','')).startswith('group') for v in o2) or q.get('grouping')=='category'
 if e in ('no_read','parts_again'):c['no_new_private_reads']=not actual
 if e=='schedule':c['periodic_summary']=any(s.get('tool')=='obligations.window' and 'AGENT_OBLIGATIONS_SUMMARY' in (s.get('warnings') or []) for s in steps) and not any(s.get('tool')=='obligations.read' for s in steps)
 if e=='cashflow':
  chosen=[f for f in pub if f.get('sourceKind')=='ledger' and f.get('unit')=='money' and f.get('period')];c['observed_window']=any(x.get('period')==y.get('period')=={'from':'2026-09-01','through':'2026-11-30'} and x.get('value')=='17450000' and y.get('value')=='16950000' and x.get('outputKey')=='monthly_net_flow' and y.get('outputKey')=='monthly_net_flow_minimum' for x in chosen for y in chosen)
 bad=[k for k,v in c.items() if not v];human=e not in ('loan','deposit','real')
 return dict(status='FAIL' if bad else 'REVIEW' if human else 'PASS',checks=c,packageFailed=bad,semanticReview=[t['review']] if human else [],formalAcceptance=False)
