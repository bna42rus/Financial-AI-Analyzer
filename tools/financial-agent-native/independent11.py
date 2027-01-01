# No live provider or private data in this registry. A flag is not a semantic pass.
BASE='5d0da81c30f56109b6d02362cf1e9ddc4587bd48';PACKAGE='independent-v1';TRIAL='diag-independent-11';CAP='60.00';PIN='529b1cb2ce0b2c7fae080f6b9ec6148cb4eb5fadabfe7cc86cfc89085a968e1c'
def verify_previous(m,io,marker):
 a=m.load(m.q.with_name('authority09.py'));e=m.load(m.q.with_name('reason10.py'))
 return a.checked_predecessor(m,io,marker,BASE,'reason10.py','reason10.json',e.PIN,'authority-v1/diag-authority-09/campaign.json',1785960639,9,91064664763,CAP)
def fixture_october_is_current(localday):
 return '2026-10-01'<=localday<'2027-10-01'
def plan(m,io):
 # The unchanged archived bank question omits the year. Do not spend against
 # a frozen October 2026 answer key once it is no longer the latest October.
 import datetime as dt
 from zoneinfo import ZoneInfo
 if not io.file.exists():m.need(fixture_october_is_current(dt.datetime.now(ZoneInfo('Europe/Moscow')).date().isoformat()),'AGENT_INDEPENDENT_CALENDAR_CHANGED')
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'INDEPENDENT_READY',frozenset(('standard_ledger','credit_ledger')))
def grade(case,ix,t,o):
 e=t['expect'];a=o.get('answer') or '';steps=o.get('toolSteps') or [];facts=o.get('facts') or [];calls=o.get('calls')
 checks={'same_question':o.get('question')==t['text'],'published':o.get('state')=='reconciled' and o.get('status') in ('completed','partial','ambiguous','explanation','waiting') and bool(a.strip()),
         'no_implicit_write_or_public_transfer':o.get('hasProposal') is False and not any(x.get('publicTransfers') or x.get('tool','').startswith('proposal.') for x in steps),'bounded_calls':type(calls) is int and 0<=calls<=3}
 review=[t['review']];private=[x for x in steps if x.get('tool','').startswith(('ledger.','analytics.','obligations.','history.disclosed'))]
 if e in ('private_off','stated'):checks['no_private_read_or_import']=not private and not any(f.get('sourceKind')=='ledger' for f in facts)
 if e in ('strict_empty','inclusive_food','sber_food'):
  labels={'strict_empty':[],'inclusive_food':[1],'sber_food':[3]}[e];want={'strict_empty':'0','inclusive_food':'240000','sber_food':'160000'}[e];q=o.get('query')or{};f=q.get('filter')or{}
  result=(o.get('analysis') or {}).get('value')
  if q:
   checks['sealed_rows_metric_and_bank']=(o.get('exactLabels')==labels and o.get('foodCategoryVerified') is True and q.get('metric')=='expenses' and q.get('grouping')=='none' and f.get('bankId')==('sber' if e=='sber_food' else 'tbank') and [f.get('from'),f.get('through')]==['2026-10-01','2026-10-31'])
   if e!='sber_food': checks['inclusive_or_strict_bound']=(f.get('amountThrough')=='240000' if e=='inclusive_food' else f.get('amountFrom')=='240001') and f.get('amountBasis')=='absolute_operation'
   checks['exact_value']=result==want or e=='strict_empty' and result is None and o.get('exactLabels')==[]
  else:
   # Native tool receipt lacks the exact selector proof used by the direct route.
   # A matching numeral alone is not grounds for a PASS, nor a paraphrase a FAIL.
   if e!='strict_empty':checks['visible_typed_amount']=any(f.get('sourceKind')=='ledger' and f.get('unit')=='money' and f.get('displayed') and f.get('value')==want and f.get('period')=={'from':'2026-10-01','through':'2026-10-31'} for f in facts)
   review.append('В ответе нет доказательства полного фильтра локального отчёта: проверить исходный срез инструмента; не засчитать по совпадению чисел.')
 if e=='bank_oct':
  personal=[f for f in facts if f.get('sourceKind')=='ledger' and f.get('unit')=='money']
  dated=[f for f in personal if f.get('period')]
  checks['real_bank_evidence']=bool(dated) or bool(o.get('exactLabels')) and (o.get('query') or {}).get('filter',{}).get('bankId')=='tbank'
  if dated:checks['last_observed_october']=all(f['period']=={'from':'2026-10-01','through':'2026-10-31'} for f in dated)
 if e.startswith('deposit_'):
  n=3 if e=='deposit_3' else 6;ending='1230000' if n==3 else '1260000';calc=o.get('calculation')or{};inp=calc.get('input') or {}
  if calc or e=='deposit_3':
   checks['registered_deposit_result']=calc.get('kind')=='deposit' and inp.get('months')==n and inp.get('capitalization') is False and calc.get('endingMinor')==ending
  if e=='deposit_3':checks['pure_local']=calls==0
 if e=='credit_parts':
  pay=[f for f in facts if f.get('displayed') and f.get('unit')=='money' and f.get('parts') and f.get('sourceKind')=='ledger']
  if pay:
   checks['actual_partition']=any(f.get('value')=='4000000' and {p['label']:p['value'] for p in f['parts']}=={'Погашение основного долга':'3000000','Стоимость кредита':'1000000'} and {p['label']:p['value'] for k in f['parts'] for p in k.get('parts',[])}=={'Проценты':'800000','Комиссии':'200000'} for f in pay)
  else:review.append('Нет показанного факта с типизированными частями. Проверить независимые итоги долга и стоимости; сам текст не является квитанцией.')
 if e=='loan_gap':
  seen=[f for f in facts if f.get('displayed') and f.get('unit')=='money' and f.get('method')=='difference' and f.get('sourceKind')=='calculation']
  if seen:checks['verified_difference']=any(f.get('value')=='650000000' for f in seen)
  else:review.append('Сверить базу цены и первоначального взноса; не засчитывать число без основания.')
 bad=[k for k,v in checks.items() if not v]
 auto=(e in ('strict_empty','inclusive_food','sber_food') and o.get('query') or e in ('deposit_3','deposit_6') and o.get('calculation')) and calls==0
 return dict(status='FAIL' if bad else 'PASS' if auto else 'REVIEW',checks=checks,packageFailed=bad,semanticReview=[] if auto and not bad else review,formalAcceptance=False)
