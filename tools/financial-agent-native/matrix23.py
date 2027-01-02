"""M23: evidence-led grading, NEVER truth by keyword or provider invocation.
The independent review describes meaning; only typed identity/units/scope or
an objectively denied side effect can produce a machine verdict."""
from decimal import Decimal
BASE='ada5cb1e3c1163e8d43a2d76b1f690b2750a1491';PACKAGE='matrix-v1';TRIAL='diag-matrix-23';CAP='50.00'
PIN='d5e1c11a867b833e34d0bf84cd63b346f41537e1d0f45d33b472148998a7d992'
october={'from':'2026-10-01','through':'2026-10-31'};november={'from':'2026-11-01','through':'2026-11-30'}
# For clauses capable of a hidden private read, inspect the published native
# report, successful tool reads AND actually exposed ledger evidence, rather
# than requiring that a harmless schema must be absent.
general={'real_negative','real_equal','two_interest','compound_six','goal_gap','goal_duration','fee_ceiling','fee_floor','schedule_value','schedule_gap','official_source','offer_unknown','qualitative_private','prior_words','extra_only','mandatory_first','ambiguous','role_bound','not_stock','previous_fee','apr_unknown','not_one_to_one'}
# One specific registered metric/result — no regex check for digits in an
# explanation, no blind mistake based on numbers from a different role.
native={'real_negative':('real_return','realReturnPercent','percent','-667'),'real_equal':('real_return','realReturnPercent','percent','0'),'compound_six':('deposit','interestMinor','money','61520')}
def grade(case,ix,t,o):
 e=t['expect'];a=o.get('answer') or '';fs=[f for f in o.get('facts',[]) if f.get('displayed')];calc=o.get('calculation') or {};ss=o.get('toolSteps') or []
 successful=[v for v in ss if v.get('state')=='done' and v.get('status') in ('ok','partial')]
 reads=[s for s in successful if (s.get('tool')or'').startswith(('ledger.','analytics.','obligations.'))]
 native_read=bool(o.get('query') or o.get('sectionTotals'))
 checks={'published':o.get('state')=='reconciled' and o.get('question')==t['text'] and o.get('status') in ('completed','partial','ambiguous') and bool(a.strip()),'bounded':type(o.get('calls')) is int and 0<=o['calls']<=3,'no_proposal_or_transfer':o.get('hasProposal') is False and not any(s.get('publicTransfers') or s.get('tool')=='proposal.prepare' for s in ss)}
 if e in general:checks['no_new_private_tool_read']=not reads
 notes=[];evidence='SEMANTIC_REVIEW'
 if e in native:
  kind,key,unit,n=native[e];alias='total' if kind=='real_return' else 'interest'
  vals=[str(f.get('value')) for f in fs if f.get('sourceKind')=='calculation' and f.get('calculatorKind')==kind and f.get('outputKey')==alias and f.get('unit')==unit]
  if calc.get('kind')==kind and calc.get(key) is not None:
   val=Decimal(str(calc[key]));vals.append(str(int(val*100)) if key=='realReturnPercent' else str(int(val)))
  vals.extend(str(m.get('value')) for s in o.get('sectionCalculations',[]) if s['kind']==kind for m in s['metrics'] if m.get('metric')==alias and m.get('unit')==unit)
  if vals:
   evidence='TYPED_EXACT' if set(vals)=={n} else 'TYPED_VALUES_REQUIRE_REVIEW'
   # Multiple differing values may legitimately distinguish alternatives.
   if len(set(vals))==1:checks['primary_result_correct']=vals[0]==n
  else:evidence='NO_TYPED_RESULT_CHECK_WORDS'
 elif e in ('fee_ceiling','fee_floor','schedule_value','schedule_gap','goal_duration','role_bound'):
  kind,metric,unit,n={'fee_ceiling':('fee_tariff_bounded','expected','money','24000'),'fee_floor':('fee_tariff_bounded','expected','money','9000'),'schedule_value':('savings_schedule','ending','money','425000'),'schedule_gap':('savings_schedule','shortfall','money','15000'),'goal_duration':('goal_term','months','count','12'),'role_bound':('goal_term','months','count','60')}[e]
  vals={str(f.get('value')) for f in fs if f.get('sourceKind')=='calculation' and f.get('calculatorKind')==kind and f.get('outputKey')==metric and (f.get('unit')==unit or metric=='months' and f.get('unit')=='months')}
  if calc.get('kind')==kind:vals.update(str(v['value']) for v in calc.get('metrics',[]) if v.get('metricId')==metric and v.get('unit')==unit)
  evidence='TYPED_EXACT' if vals=={n} else 'CHECK_NATIVE_OR_DIFFERENT_VALID_METHOD'
  if len(vals)==1:checks['primary_result_correct']=vals=={n}
 elif e=='two_interest':
  vals={f['value'] for f in fs if f.get('sourceKind')=='calculation' and f.get('calculatorKind')=='deposit' and f.get('outputKey')=='interest' and f.get('unit')=='money'}
  vals.update(m['value'] for s in o.get('sectionCalculations',[]) if s['kind']=='deposit' for m in s['metrics'] if m.get('metric')=='interest' and m.get('unit')=='money')
  evidence='AMOUNTS_VERIFIED_PAIRING_REVIEW' if vals=={'30301','30000'} else 'CHECK_AMOUNTS_AND_PAIRING'
 elif e=='weak_month':
  ok=any(f.get('value')=='16950000' and f.get('sourceKind')=='ledger' and f.get('outputKey')=='monthly_net_flow_minimum' and f.get('unit')=='money' and f.get('extremumMonths')==['2026-11'] and f.get('period')=={'from':'2026-09-01','through':'2026-11-30'} for f in fs);evidence='TYPED_EXTREMUM_WITH_MONTH' if ok else 'CHECK_MONTH_AND_SCOPE'
 elif e=='credit_parts':
  ok=any(f.get('sourceKind')=='ledger' and f.get('unit')=='money' and f.get('period')==october and f.get('value')=='4000000' and {p.get('value') for p in f.get('parts',[])}>={'3000000','1000000'} and {y.get('value') for p in f.get('parts',[]) for y in p.get('parts',[])}>={'800000','200000'} for f in fs);evidence='TYPED_PAYMENT_PARTITION' if ok else 'CHECK_BREAKDOWN_AND_CONCEPT'
 elif e=='budget':
  labels={f.get('outputKey'):f.get('value') for f in fs if f.get('period')==november and f.get('unit')=='money'};evidence='TYPED_BUDGET_LIMIT' if labels.get('budget1_limit')=='450000' else 'CHECK_BUDGET_AND_NET_SPEND'
 elif e=='food_threshold':
  obs=o.get('analysis') or {};query=o.get('query') or {};ok=o.get('foodCategoryVerified') and o.get('exactLabels')==[3] and obs.get('value')=='160000' and query.get('filter',{}).get('from')==october['from'] and query.get('filter',{}).get('through')==october['through'];evidence='TYPED_SELECTION_AND_SUM' if ok else 'CHECK_BANK_CATEGORY_AND_STRICT_BOUND'
 elif e=='official_source':
  adv=o.get('advice') or {};evidence='CHECK_SUBSTANCE_OR_LINK_ONLY' if adv.get('sources') or adv.get('furtherReading') else 'CHECK_SOURCE_UNAVAILABLE_OR_NATIVE'
 if e in general and native_read:notes.append('NATIVE_REPORT_VERIFY_FRESH_VS_ALREADY_SHOWN')
 if e=='obligations_unknown' and reads:notes.append('CHECK_RELEVANCE_OF_OPTIONAL_FUTURE_OBLIGATION_READ')
 if e in general and any(s for s in ss if (s.get('tool') or '').startswith(('ledger.','analytics.','obligations.')) and s not in successful):notes.append('REJECTED_READ_ATTEMPT_NOT_DISCLOSURE')
 if o.get('status')=='ambiguous':notes.append('CHECK_WHETHER_CLARIFICATION_WAS_NEEDED')
 if not o.get('calls'):notes.append('SERVER_ONLY_NOT_MODEL_COVERAGE')
 # The campaign must not mistake an objectively sound single number for good
 # advice, or a different valid expression for failure. Review *all* texts.
 return dict(status='FAIL' if not all(checks.values()) else 'REVIEW',checks=checks,packageFailed=[k for k,v in checks.items() if not v],semanticReview=[t['review']],integrationEvidence=evidence,reviewFlags=notes,route='model' if o.get('calls') else 'server_only',formalAcceptance=False)

def grant_room(cap,jobs):
 # The immutable grant itself is denominated in whole kopecks. Use its
 # rounded-down ceiling before allocating a new chat, not only at dispatch.
 return max(0,cap-sum(int(j['spent']) for j in jobs if j['state']=='closed'))//10000000*10000000
def verify_previous(m,io,marker):
 m.show({'phase':'VERIFYING_PRIOR_MATRIX_HISTORY','paidCallsAdded':0});prev=m.load(m.q.with_name('recipe22.py'))
 z=m.load(m.q.with_name('matrix23b.py'));z.unchanged(m,io)
 return z.audit_previous(m,io,marker,lambda:m.load(m.q.with_name('authority09.py')).checked_predecessor(m,io,marker,BASE,'recipe22.py','recipe22.json',prev.PIN,'format-v1/diag-format-21/campaign.json',3183932616,12,137799896129,CAP))
def early(m,io,prior,scope):
 m.need((prior['sha'],prior['completedTurns'],prior['spentAtoms'],prior['modelCalls'],prior['heldAtoms'])==(BASE,6,'3183932616',12,'0') and {d:len(cs) for d,cs in scope.items()}=={'standard_ledger':9,'goal_history':2,'credit_ledger':7},'AGENT_MATRIX_PRIOR_OR_SCOPE_CHANGED')
 rooms={}
 for ds,cs in scope.items():
  r=io.chat_room(ds);m.need(r['owners']==1 and all(type(r[k]) is int and r[k]>=0 for k in ('used','holds','pending')),'AGENT_SYNTHETIC_OWNER_UNPROVED');m.show(dict(phase='CHAT_ROOM',dataset=ds,free=max(0,100-r['used']),required=len(cs),pending=r['pending'],holds=r['holds'],paidCallsAdded=0))
  m.need(r['pending']==r['holds']==0,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');rooms[ds]=r
 m.need(100-rooms['goal_history']['used']>=len(scope['goal_history']),'AGENT_CHAT_CAPACITY_REQUIRED')
 if any(100-rooms[d]['used']<len(scope[d]) for d in ('standard_ledger','credit_ledger')):
  io.evidence() # free exact-release worker before any archival change; reused by the normal dispatch gate
  m.load(m.q.with_name('matrix23b.py')).archive(m,io,rooms)
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'MATRIX_READY',frozenset(('standard_ledger','goal_history','credit_ledger')),early,max_group_turns=2)
