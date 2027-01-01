BASE='eb0f7885fc36d8c5eb4a878b19320f0b96f60453';PACKAGE='audit-v1';TRIAL='diag-audit-19';CAP='40.00';PIN='72f451894c27c16543398829e5d847721eb3b153ffbf80f133253e2fff6f156a'
def verify_previous(m,io,marker):
 old=m.load(m.q.with_name('prism18.py'))
 return m.load(m.q.with_name('authority09.py')).checked_predecessor(m,io,marker,BASE,'prism18.py','prism18.json',old.PIN,'atlas-v1/diag-atlas-17/campaign.json',6040202029,27,129607588529,CAP,{'inflation-relations'},{('goal_history','inflation-relations',2)})
def early(m,io,prior,scope):
 m.need((prior['sha'],prior['completedTurns'],prior['modelCalls'],prior['spentAtoms'],prior['heldAtoms'])==(BASE,19,27,'6040202029','0') and {k:len(v) for k,v in scope.items()}=={'goal_history':8,'credit_ledger':1},'AGENT_AUDIT_PREDECESSOR_REQUIRED')
 for d,cs in scope.items():
  r=io.chat_room(d);m.need(r['owners']==1 and all(type(r[k]) is int and r[k]>=0 for k in ('used','holds','pending')),'AGENT_SYNTHETIC_OWNER_UNPROVED');m.show(dict(phase='CHAT_ROOM',dataset=d,free=max(0,100-r['used']),required=len(cs),pending=r['pending'],holds=r['holds'],paidCallsAdded=0))
  m.need(r['holds']==r['pending']==0,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');m.need(100-r['used']>=len(cs),'AGENT_CHAT_CAPACITY_REQUIRED')
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'AUDIT_READY',frozenset(('goal_history','credit_ledger')),early)
def grade(case,ix,t,o):
 import re
 e=t['expect'];a=o.get('answer') or '';steps=o.get('toolSteps') or [];facts=[f for f in o.get('facts',[]) if f.get('displayed')];calc=o.get('calculation') or {};v=o.get('advice') or {}
 checks={'published':o.get('state')=='reconciled' and o.get('question')==t['text'] and o.get('status') in ('completed','partial','ambiguous') and bool(a.strip()),'bounded':type(o.get('calls')) is int and 0<=o['calls']<=3,'no_writes_or_public_transfer':o.get('hasProposal') is False and not any(x.get('publicTransfers') or x['tool']=='proposal.prepare' for x in steps)}
 if e in ('deposit','deposit2','deposit3','loan'):
  key,raw,value=('payment','regularPaymentMinor','900000') if e=='loan' else ('interest','interestMinor',{'deposit':'60000','deposit2':'120000','deposit3':'50000'}[e]);checks['native_output']=str(calc.get(raw))==value or any(f.get('sourceKind')=='calculation' and f.get('calculatorKind')==('loan' if e=='loan' else 'deposit') and f['value']==value and f.get('outputKey')==key for f in facts)
  checks['human_rendering']=re.search(r'(?<![A-Za-z])(?:annuity|differentiated)(?![A-Za-z])',a) is None
 if e=='flow':
  c=[f for f in facts if f.get('sourceKind')=='ledger' and f.get('period')=={'from':'2026-09-01','through':'2026-11-30'}];checks['period_flow']=any(f.get('outputKey')=='monthly_net_flow' and f.get('value')=='17450000' for f in c) and any(f.get('outputKey')=='monthly_net_flow_minimum' and f.get('value')=='16950000' and f.get('extremumMonths')==['2026-11'] for f in c);checks['visible_month']='ноябр' in a.lower() or '2026-11' in a
 if e=='no_read':checks['no_private_tool']=not any(x['tool'].startswith(('ledger.','analytics.','obligations.')) for x in steps)
 if e=='parts':checks['issued_components']=any(f.get('sourceKind')=='ledger' and f.get('value')=='4000000' and {x.get('value') for x in f.get('parts',[])}>={'3000000','1000000'} for f in facts)
 if case=='selection-not-cost' and ix==2:
  children=[p for f in facts if f.get('sourceKind')=='ledger' and f.get('period')=={'from':'2026-10-01','through':'2026-10-31'} for p in f.get('parts',[]) if p.get('value')=='1000000'];parts=[v for p in children for v in p.get('parts',[])];checks['reused_cost_parts']=any(v['value']=='800000' and 'процент' in v['label'].lower() for v in parts) and any(v['value']=='200000' and 'комисси' in v['label'].lower() for v in parts)
 if e=='source':checks['honest_source']=bool(v.get('sources') or v.get('furtherReading')) if any(x.get('tool')=='sources.reference' and x.get('status') in ('ok','partial') for x in steps) else True
 method=None;numeric=None
 if e in ('equal','unequal'):
  n=0 if e=='equal' else 10;published=(calc.get('kind')=='real_return' and str(calc.get('realReturnPercent')) in (str(n),str(n)+'.00')) or any(f.get('sourceKind')=='calculation' and f.get('calculatorKind')=='real_return' and f.get('unit')=='percent' and f.get('value')==str(n*100) and f.get('outputKey') in ('total','real_return') for f in facts)
  method=bool(calc.get('kind')=='real_return' or any(f.get('sourceKind')=='calculation' and f.get('calculatorKind')=='real_return' for f in o.get('facts',[])))
  # A candidate textual result is reviewed, never certified merely by a matched number.
  # Independent next turn restates its operands; equal direct arithmetic is not a technical failure.
  from decimal import Decimal
  numbers={Decimal(v.replace(',','.')) for v in re.findall(r'(?<![\d.,])(-?\d+(?:[.,]\d+)?)\s*%',a)}
  numeric='verified_published_result' if published else 'expected_number_visible_review_meaning' if Decimal(n) in numbers else 'unambiguous_different_value' if len(numbers)==1 else 'needs_human_review'
  checks['numeric_contradiction_absent']=numeric!='unambiguous_different_value'
 trace={'modelCalls':o.get('calls'),'toolActions':len(steps),'firstActionRejected':any(v.get('step')==0 for v in o.get('actionIssues',[])),'extraTimeReadsAlongsideFlow':sum(v.get('tool') in ('ledger.query','ledger.details') for v in steps) if e=='flow' else None}
 bad=[k for k,v in checks.items() if not v];return dict(status='FAIL' if bad else 'REVIEW' if e not in ('deposit','deposit2','deposit3','loan') else 'PASS',checks=checks,methodEvidence=method,numericalVerdict=numeric,efficiency=trace,packageFailed=bad,semanticReview=[t['review']],formalAcceptance=False)
