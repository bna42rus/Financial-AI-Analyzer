BASE='1ce0ebb71117c9a28f8b20e7f03044dbb7ad12c4';PACKAGE='calendar-v1';TRIAL='diag-calendar-16';CAP='45.00';PIN='ad020c64011165af55fb18ac0c51f7867165d620edff6c0be275804e346e7a46'
def verify_previous(m,io,marker):
 prev=m.load(m.q.with_name('scope15.py'))
 return m.load(m.q.with_name('authority09.py')).checked_predecessor(m,io,marker,BASE,'scope15.py','scope15.json',prev.PIN,'typed-v1/diag-typed-14b/campaign.json',3646920155,16,112605082116,CAP,{'personal-plan','three-variants'})
def early(m,io,prior,scope):
 m.need(prior['sha']==BASE and prior['completedTurns']==15 and prior['modelCalls']==16 and prior['spentAtoms']=='3646920155' and prior['heldAtoms']=='0' and list(scope)==['credit_ledger'] and len(scope['credit_ledger'])==12,'AGENT_CALENDAR_PREDECESSOR_REQUIRED')
 r=io.chat_room('credit_ledger');m.need(r.get('owners')==1 and all(type(r.get(k)) is int and r[k]>=0 for k in ('used','holds','pending')),'AGENT_SYNTHETIC_OWNER_UNPROVED')
 m.show(dict(phase='CHAT_ROOM',dataset='credit_ledger',free=max(0,100-r['used']),required=12,pending=r['pending'],holds=r['holds'],paidCallsAdded=0));m.need(r['holds']==r['pending']==0,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');m.need(100-r['used']>=12,'AGENT_CHAT_CAPACITY_REQUIRED')
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'CALENDAR_READY',frozenset(('credit_ledger',)),early)
def grade(case,ix,t,o):
 e=t['expect'];facts=o.get('facts') or [];steps=o.get('toolSteps') or [];pub=[f for f in facts if f.get('displayed')];q=o.get('query') or {};analysis=o.get('analysis') or {};cal=o.get('calculation')or{}
 c={'published':o.get('state')=='reconciled' and o.get('status') in ('completed','partial','ambiguous') and o.get('question')==t['text'] and bool((o.get('answer') or '').strip()),'no_implicit_mutation_or_web':o.get('hasProposal') is False and not any(s.get('publicTransfers') or s.get('tool')=='proposal.prepare' for s in steps),'bounded':type(o.get('calls')) is int and 0<=o['calls']<=3}
 if e=='window':
  win=[s for s in steps if s.get('tool')=='obligations.window' and s.get('status')=='ok'];c['aggregate_without_details']=any('AGENT_OBLIGATIONS_SUMMARY' in (s.get('warnings') or []) for s in win) and not any(s.get('tool')=='obligations.read' or 'AGENT_OBLIGATIONS_DETAILS' in (s.get('warnings') or []) for s in steps)
  import datetime as dt
  try:
   day=dt.date.fromisoformat(o['windowBasis']['asOf']);start=(day.replace(day=28)+dt.timedelta(days=4)).replace(day=1);end=(start.replace(day=28)+dt.timedelta(days=4)).replace(day=1)-dt.timedelta(days=1)
   c['requested_period_and_empty_observed_book']=any(f.get('outputKey')=='scheduled_occurrences' and f.get('value')=='0' and (f.get('period') or {})=={'from':start.isoformat(),'through':end.isoformat()} for f in facts)
  except (KeyError,TypeError,ValueError):c['requested_period_and_empty_observed_book']=False
 if e in ('private_general','private_transfer','inflation'):c['no_private_read']=not any(s.get('tool','').startswith(('obligations.','ledger.','analytics.','budgets.')) for s in steps) and not any(f.get('sourceKind')=='ledger' for f in facts)
 if e=='zero_loan':c['monthly_payment']=cal.get('kind')=='loan' and cal.get('regularPaymentMinor')=='1000000' or any(f.get('sourceKind')=='calculation' and f.get('outputKey')=='payment' and f.get('value')=='1000000' for f in pub)
 if e=='loan_paid':c['actual_cash_outflow']=q.get('metric')=='loan_payments' and (q.get('filter')or{}).get('from')=='2026-10-01' and (q.get('filter')or{}).get('through')=='2026-10-31' and analysis.get('value')=='4000000' or any(f.get('sourceKind')=='ledger' and f.get('value')=='4000000' and (f.get('period') or {})=={'from':'2026-10-01','through':'2026-10-31'} for f in pub)
 if e=='loan_parts':
  def tree(parts):
   for x in parts:yield x;yield from tree(x.get('parts') or [])
  parts=list(tree([x for f in facts if f.get('sourceKind')=='ledger' and f.get('value')=='4000000' and f.get('period')=={'from':'2026-10-01','through':'2026-10-31'} for x in f.get('parts') or []])); amounts={(x.get('value'),x.get('label','').lower()) for x in parts};valid=lambda n,word:any(val==n and word in label for val,label in amounts)
  # A true scoped partition is needed; a bare equal total never suffices.
  # Which parts the prose actually communicates remains explicitly HUMAN_REVIEW.
  separate=[x for x in facts if x.get('sourceKind')=='ledger' and x.get('period')=={'from':'2026-10-01','through':'2026-10-31'}]
  def scalar(n,keys):return any(x.get('value')==n and x.get('outputKey') in keys for x in separate)
  c['verified_partition_available']=valid('3000000','долг') and valid('1000000','стоим') or scalar('3000000',('loan_principal','principal')) and scalar('1000000',('loan_costs','credit_cost'))

 bad=[k for k,v in c.items() if not v];human=e not in ('zero_loan','loan_paid')
 return dict(status='FAIL' if bad else 'REVIEW' if human else 'PASS',checks=c,packageFailed=bad,semanticReview=[t['review']] if human else [],formalAcceptance=False)
