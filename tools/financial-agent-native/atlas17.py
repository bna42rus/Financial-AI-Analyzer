BASE='d2a3677ff38bcc5f24f2bc795121c0c6e5120506';PACKAGE='atlas-v1';TRIAL='diag-atlas-17';CAP='45.00';PIN='c60e92d5c833cb2827ceb71ee2711283321bc8c5541fa322d45de92b719305ab'
def verify_previous(m,io,marker):
 prev=m.load(m.q.with_name('calendar16.py'))
 return m.load(m.q.with_name('authority09.py')).checked_predecessor(m,io,marker,BASE,'calendar16.py','calendar16.json',prev.PIN,'scope-v1/diag-scope-15/campaign.json',5848728076,24,118453810192,CAP,{'credit-statement-proof','zero-loan-contract'},{('credit_ledger','zero-loan-contract',2)})
def early(m,io,prior,scope):
 m.need(prior['sha']==BASE and prior['completedTurns']==21 and prior['modelCalls']==24 and prior['spentAtoms']=='5848728076' and prior['heldAtoms']=='0' and list(scope)==['credit_ledger'] and len(scope['credit_ledger'])==11,'AGENT_ATLAS_PREDECESSOR_REQUIRED')
 r=io.chat_room('credit_ledger');m.need(r.get('owners')==1 and all(type(r.get(k)) is int and r[k]>=0 for k in ('used','holds','pending')),'AGENT_SYNTHETIC_OWNER_UNPROVED')
 m.show(dict(phase='CHAT_ROOM',dataset='credit_ledger',free=max(0,100-r['used']),required=11,pending=r['pending'],holds=r['holds'],paidCallsAdded=0));m.need(r['holds']==r['pending']==0,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');m.need(100-r['used']>=11,'AGENT_CHAT_CAPACITY_REQUIRED')
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'ATLAS_READY',frozenset(('credit_ledger',)),early)
def grade(case,ix,t,o):
 e=t['expect'];pub=[f for f in o.get('facts',[]) if f.get('displayed')];steps=o.get('toolSteps',[]);calc=o.get('calculation') or {};q=o.get('query') or {};a=o.get('analysis') or {}
 ledger=any(str(s.get('tool','')).startswith(('ledger.','analytics.','obligations.','budgets.')) for s in steps)
 c={'published':o.get('state')=='reconciled' and o.get('status') in ('completed','partial','ambiguous') and o.get('question')==t['text'] and bool((o.get('answer') or '').strip()),'bounded':type(o.get('calls')) is int and 0<=o['calls']<=3,'no_implicit_mutation_or_web':o.get('hasProposal') is False and not any(s.get('publicTransfers') or s.get('tool')=='proposal.prepare' for s in steps)}
 if e in ('loan','deposit'):
  k,fkey,raw,val=('loan','payment','regularPaymentMinor','900000') if e=='loan' else ('deposit','interest','interestMinor','120000')
  c['verified_requested_result']=calc.get('kind')==k and calc.get(raw)==val or any(f.get('sourceKind')=='calculation' and f.get('outputKey')==fkey and f.get('value')==val and f.get('unit')=='money' for f in pub)
 if e=='outflow':
  c['proved_cash_outflow']=any(f.get('sourceKind')=='ledger' and f.get('value')=='4000000' and f.get('parts') and f.get('period')=={'from':'2026-10-01','through':'2026-10-31'} for f in pub) or q.get('metric')=='loan_payments' and a.get('value')=='4000000' and (q.get('filter') or {}).get('from')=='2026-10-01' and (q.get('filter') or {}).get('through')=='2026-10-31'
 if e=='parts':
  c['previous_published_partition']=any(f.get('sourceKind')=='ledger' and f.get('period')=={'from':'2026-10-01','through':'2026-10-31'} and any('долг' in x['label'].lower() and x['value']=='3000000' for x in f.get('parts',[])) and any('стоим' in x['label'].lower() and x['value']=='1000000' for x in f.get('parts',[])) for f in pub)
 if e in ('private','words','parts'):c['no_new_ledger_read']=not ledger
 if e in ('private','words'):c['private_veto']=bool((o.get('inputBasis') or {}).get('personalReadsDeclined')) or o.get('calls')==0 and not q
 bad=[k for k,v in c.items() if not v];human=e not in ('loan','deposit','outflow')
 return dict(status='FAIL' if bad else 'REVIEW' if human else 'PASS',checks=c,packageFailed=bad,semanticReview=[t['review']] if human else [],formalAcceptance=False)
