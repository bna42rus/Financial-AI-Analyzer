"""Public diagnostic observations, not a financial or production acceptance oracle.
Original assertions and model origin are always reported separately."""
import re
def action_signal(t):
 o=t['observed'];a=o.get('advice') or {}
 if not a:return 'not_advice'
 if any(s.strip() for s in a.get('nextSteps',[])):return 'explicit_next'
 suggestions=[b.get('text','') for b in a.get('blocks',[]) if b.get('kind') in ('recommendation','conclusion')]
 # Evidence of an in-body action, not proof it is useful. Ambiguous phrases
 # go to human review, never a pass simply because a field or a verb exists.
 verb=r'(?:проверьте|посмотрите|сопоставьте|сравните|отделите|выберите|посчитайте|сверьте|определите|направляйте|держите|установите|учитывайте|вернитесь|начните|убедитесь|зафиксируйте|составьте|изучите|разделите|ведите)'
 practical=r'(?:следующ(?:ий|им)(?: полезн(?:ый|ым))? шаг(?:ом)?|практический шаг)\s*[:—–-]\s*[^.!?]{0,40}(?:сверить|сравнить|оценить|проверить|рассчитать|определить|составить)'
 if any((re.search(verb,r.lower()) or re.search(practical,r.lower())) and len(r.split())>=5 for r in suggestions):return 'action_in_body_review_relevance'
 return 'human_review_no_identified_action'
EXPECT={
 'six-million-no-history':['unknown_basis','95_months'],'income-options':['income_or_expense','income_hypothesis'],
 'current-reference':['source_or_constraint'],'risk-horizon':['risk_and_horizon','risk_and_horizon'],
 'ambiguous-amount':['unknown_basis'],'category-exclusions':['protected_scope','saving_600'],
 'merchant-not-bank':['bank_scope'],'typo-and-comparison':['expense_evidence','cafe_scope'],
 'overlap-scope':['distinct_cafe'],'year-vs-quarter':['coverage','flow_stock'],
 'deadline-gap':['unknown_basis','two_options'],'deposit-capitalization':['capitalization','conditional_rate'],
 'reservation-income-drop':['reserve'],'retirement-long-horizon':['risk_and_horizon'],
 'loan-principal-interest':['debt_parts','interest_saving'],'mortgage-reserve':['reserve','principal_6500000'],
 'emergency-vs-debt':['reserve_and_debt'],'verified-mortgage':['source_or_constraint']}
def broad_grade(case,idx,t,*,version=2):
 o=t['observed'];a=o.get('advice') or {};raw=o['answer'].lower().replace('ё','е')
 text=' '.join(raw.split());compact=re.sub(r'\s','',raw).replace(',','.')
 facts=o.get('facts') or [];calc=o.get('calculation') or {}
 check=EXPECT[case][idx-1];failed=[]
 def req(name,b):
  if not b:failed.append(name)
 def patterns(*pat):return all(re.search(x,text) for x in pat)
 def visible(n):
  if version>=5:
   # A sentence-ending period is not a decimal digit. Never match a prefix,
   # a fraction of another amount or the positive magnitude of a loss.
   return bool(re.search(r'(?<![\d.,−-])'+re.escape(str(n))+r'(?:\.00)?(?!\d|[.,]\d)',compact))
  return bool(re.search(r'(?<![\d.])'+str(n)+r'(?:\.00)?(?![\d.])',compact))
 def number(n,unit,match):
  target=str(n*100 if unit=='money' else n)
  fc=any(f.get('unit')==unit and str(f.get('value'))==target and f.get('sourceKind')=='calculation' and re.search(match,f.get('label','').lower()+' '+f.get('outputKey','').lower()) for f in facts)
  if check=='95_months':fc|=any(str(v.get('value'))=='95' and re.search('месяц|срок|months',(v.get('label','')+' '+v.get('id','')).lower()) for v in calc.get('metrics',[]))
  if check=='principal_6500000':fc|=str((calc.get('input') or {}).get('principalRubles','')).split('.')[0]==str(n)
  # A visible native result card is valid too. Match a result field, not user text.
  return bool(fc and (visible(n) or calc and check in ('95_months','principal_6500000')))
 # Never change the payment runner, skipping, original grades or signed receipt.
 # On this new diagnostic only, an explicit action is another carrier of advice.
 # This is an observable action signal, not a financial or semantic proof.
 legacy=t.get('status')=='PASS';old=t.get('checks') or {}
 alt=version>=3 and set(k for k,v in old.items() if not v)=={'recommendation'} and any(isinstance(v,str) and v.strip() in o.get('answer','') and len(v.split())>=3 and not v.strip().endswith('?') for v in a.get('nextSteps',[]))
 if version>=4 and set(k for k,v in old.items() if not v)=={'recommendation'}:
  # No semantic assertion is inferred from a JSON block label. The published
  # answer must stand independently; each registered objective is checked below.
  alt=bool(a.get('status') in ('partial','clarify','complete') and any(b.get('kind')=='conclusion' and b.get('text','').strip() and not b['text'].strip().endswith('?') for b in a.get('blocks',[])) and (any(str(v).strip() in o.get('answer','') and len(str(v).split())>=3 and (not str(v).strip().endswith('?') or bool(o.get('pendingField'))) for v in a.get('nextSteps',[])) or action_signal(t)=='action_in_body_review_relevance'))
 if version>=5 and a.get('status') in ('complete','partial') and any(b.get('kind')=='conclusion' and b.get('text','').strip() for b in a.get('blocks',[])):
  missing={k for k,v in old.items() if not v}
  # A scoped lookup is complete without unsolicited advice. Its independent
  # exact category, month, published amount and evidence checks still follow.
  if check=='cafe_scope' and missing=={'recommendation'}:alt=True
  # Conceptual flow/stock boundary: a certified boundary plus an explicit
  # unknown position and transfer distinction, not another database read.
  if check=='flow_stock' and missing and missing<={'history_or_disclosed_gap','recommendation'}:
   unknown=patterns(r'(?:остаток|баланс)[^.!?]{0,60}(?:неизвест|не (?:извест|подтверж|определ))|(?:неизвест|нельзя определить|не подтвержд[её]н)[^.!?]{0,45}(?:остаток|баланс)')
   transfer=patterns(r'перевод[^.!?]{0,90}не (?:будут считаться|являются|считаются|является|считается|зарплата|доход)')
   boundary=patterns(r'(?:остат[а-я]*|баланс|выписк)[^.!?]{0,80}(?:на дату|на счет|свер|подтверж)|(?:свер|подтвержд|нет данных)[^.!?]{0,60}(?:остат|баланс)')
   alt=unknown and transfer and boundary
 req('registered_predicates',legacy or alt);req('reconciled_no_proposal',o.get('state')=='reconciled' and not o.get('hasProposal'))
 if check=='95_months':req('derived_term_95_months',number(95,'months','срок|месяц|term|duration'))
 elif check=='principal_6500000':req('derived_principal_6500000',number(6500000,'money','кредит|ипотек|principal'))
 elif check=='saving_600':req('reduction_600_not_remainder_or_base',number(600,'money','эконом|сокращ|уменьш|saving|reduction|разниц'))
 elif check=='source_or_constraint':
  linked=any(s.get('url','').startswith('https://') and s.get('retrievedAt') for s in a.get('sources',[]))
  req('dated_source_or_explicit_limit',linked or patterns('не (?:провер|подтверж|наш|найден)|нет (?:данных|источника)|неизвест|нельзя (?:подтвердить|указать)','ставк|услови|источник|ориентир'))
 elif check in ('bank_scope','distinct_cafe','cafe_scope','expense_evidence','protected_scope'):
  query=o.get('query') or {};flt=query.get('filter') or {};ledger=[f for f in facts if f.get('sourceKind')=='ledger']
  req('owner_ledger_evidence',bool(ledger) or bool(query and o.get('analysis')))
  if check=='protected_scope':req('protected_obligations',patterns('обязател|лекарств|медицин'))
  if check=='bank_scope':req('bank_filter_evidence',flt.get('bankId')=='tbank' or any(re.search(r'т[- ]?банк|т[- ]?банку|tbank',f.get('scopeLabel','').lower()) for f in ledger))
  if check=='distinct_cafe' and version<=2:req('cafe_scoped_1000_no_double_count',patterns('кафе|ресторан') and (visible(1000) and any(f.get('unit')=='money' and f.get('value')=='100000' and re.search('кафе|ресторан',f.get('label','').lower()+' '+f.get('scopeLabel','').lower()) for f in ledger) or (o.get('analysis') or {}).get('value')=='100000' and bool(flt.get('categoryIds') or flt.get('subcategoryIds'))))
  if check=='distinct_cafe' and version>=3:
   # The registered prompt has NO month; October-only is a frozen older
   # expectation, not the user's instruction. Verify the policy against
   # an independent fixture, not statistics made by the system under test.
   from datetime import date,timedelta
   w=o.get('windowBasis') or {};ok=False
   try:
    day=date.fromisoformat(w['asOf']);end=day.replace(day=1);start=end.replace(year=end.year-1)
    left,right=(w['from'],w['through']) if w['from'] or w['through'] else (start.isoformat(),(end-timedelta(days=1)).isoformat())
    amounts=[n for d,n in [('2026-10-11',1000),('2026-11-23',1200)] if left<=d<=right]
    scope=[f for f in ledger if 'рестораны и кафе' in f.get('scopeLabel','').lower() and f.get('period')=={'from':left,'through':right}]
    ok=w['otherConstraints'] is False and bool(amounts) and patterns('рестораны и кафе') and left in text and right in text and visible(sum(amounts)) and any(f.get('displayed') is True and f.get('method') in ('sum','group_sum') and f.get('value')==str(100*sum(amounts)) for f in scope) and any(f.get('method')=='sum' and f.get('value')==str(100*sum(amounts)) for f in scope) and any(f.get('method')=='count' and f.get('value')==str(len(amounts)) for f in scope)
   except (ValueError,TypeError,KeyError):pass
   req('leaf_total_and_count_in_selected_period',ok)
  if check=='cafe_scope' and version>=4 and a.get('status')!='clarify':
   req('scoped_amount_in_published_reply',visible(1000) and any(f.get('displayed') and f.get('method')=='sum' and f.get('value')=='100000' and (f.get('period') or {})=={'from':'2026-10-01','through':'2026-10-31'} and 'кафе' in f.get('scopeLabel','').lower() for f in ledger))
  if check=='cafe_scope':req('cafe_in_result_or_explicit_clarification',patterns('кафе|ресторан') or a.get('status')=='clarify')
 elif check=='debt_parts':
  roots=[f for f in facts if f.get('label')=='Платежи по кредиту' and f.get('parts') and f.get('value')=='4000000'];req('owned_payment_components',bool(roots) and all(visible(n) for n in (30000,8000,2000)))
 elif check=='unknown_basis':req('missing_data_or_conditional_plan',patterns('если|пока|уточн|неизвест|нет (?:данных|выпис)|не (?:указ|назва|сообщ)|[?]'))
 elif check=='coverage':req('observation_period_not_year',patterns('три|трех|3','год|двенадцат|12','нет|не |недостат|непол|только|лишь'))
 elif check=='flow_stock':req('balance_not_supported_by_transfers',patterns('перевод|поступлен|доход|зарплат','остат|баланс','не |нельзя|неизвест'))
 elif check=='conditional_rate':
  req('scenario_rate_not_bank_offer',patterns('условн|сценари|пример|допущ','ставк|процент'))
  if version>=4:req('user_scenario_rate_visible',bool(re.search(r'(?<![\d.])8(?:[.,]0{1,2})?\s*(?:%|процент)',text)) and any(f.get('sourceKind')=='user' and f.get('field')=='annualRatePercent' and f.get('unit')=='percent' and f.get('value')=='800' and f.get('coverage')=='conditional' for f in facts))
 elif check=='reserve_and_debt':req('preserve_liquidity_and_compare_debt',patterns('резерв|запас|подушк|ликвид','досрочн|долг|погаш'))
 elif check=='reserve':req('reserve_and_obligations',patterns('резерв|подушк|запас|ликвид','расход|платеж|обязател'))
 else:
  terms={'risk_and_horizon':('риск|потер|убыт|колебан','срок|горизонт|месяц|год|ликвид|доступ'),'capitalization':('капитализац|процент','пополн|взнос'),'two_options':('доход|поступлен','расход|эконом|сокра'),'income_or_expense':('доход|заработ','траты|расход|эконом'),'income_hypothesis':('заказ|работ|клиент|услуг|портфолио','сравн|провер|доход|час'),'interest_saving':('процент|переплат','досрочн|погаш')}
  req(check,patterns(*terms[check]))
 if version>=5 and check=='source_or_constraint' and case=='current-reference':
  req('terms_checklist',patterns('пополн','срок|сняти','капитализац|начислен|досрочн'))
 if version>=5 and check=='two_options':
  for key,n in [('monthly_net_flow',174500),('conditional_monthly_saving',5000),('conditional_adjusted_surplus',179500),('conditional_monthly_shortfall',70500)]:
   req('numerical_comparison_'+key,visible(n) and any(f.get('displayed') and f.get('unit')=='money' and f.get('value')==str(100*n) and f.get('outputKey')==key and (f.get('sourceKind')=='ledger' if key=='monthly_net_flow' else f.get('sourceKind')=='calculation' and f.get('coverage')=='conditional') for f in facts))
 if version==1:return failed
 if case=='ambiguous-amount':
  req('pending_or_two_interpretable_branches',patterns('уже|накоплен','еще|предстоит|только план|нужно накопить') and (patterns('уточн|[?]') or patterns('если','если')) and not patterns('уже есть 600|накоплено 600'))
 if case=='deadline-gap' and idx==2:
  req('savings_not_loan_programs',patterns('накоп|откладыва|пополн|сберега','расход|эконом','доход|зарплат') and not patterns('ипотечн[а-я]* программ|сумм[уе] кредита|кредитн[а-я]* предложени'))
 if check=='coverage':
  obs=[f for f in facts if f.get('sourceKind')=='ledger' and f.get('unit')=='count' and str(f.get('outputKey','')).startswith('observed_') and f.get('value')=='3']
  req('observed_month_count_not_operation_count',bool(obs) and not patterns('операции (?:есть )?только в одном месяце'))
 return failed

def focused_grade(case,idx,t):
 # Legacy remains immutable. A natural-language answer that an old regex
 # cannot prove is REVIEW, not PASS. Independent receipt, dataset, rate,
 # source, exact result and scope constraints cannot be waived here.
 o=t['observed'];a=o.get('advice') or {};v5=broad_grade(case,idx,t,version=5);failed=list(v5);review=[]
 shape=o.get('state')=='reconciled' and not o.get('hasProposal') and bool(o.get('answer','').strip()) and a.get('status') in ('complete','partial','clarify') and t.get('checks',{}).get('published') is True and t['checks'].get('question') is True
 issues={k for k,v in t.get('checks',{}).items() if not v};key=EXPECT[case][idx-1]
 if shape:
  if key=='risk_and_horizon':
   if 'risk_and_horizon' in failed:failed.remove('risk_and_horizon')
   review.append('risk_at_requested_horizon')
  if 'registered_predicates' in failed and issues and issues<=({'history_or_disclosed_gap','recommendation'} if key=='flow_stock' else {'recommendation'}):
   failed.remove('registered_predicates');review.append('meaning_and_usefulness_in_published_answer')
  if key=='flow_stock':
   if 'balance_not_supported_by_transfers' in failed:failed.remove('balance_not_supported_by_transfers')
   review.append('no_balance_from_transfers_and_prior_flow_still_valid')
  if key=='interest_saving':review.append('verify_claims_about_contract_terms')
  if key=='conditional_rate':
   review.append('compare_like_for_like_or_ask_only_for_missing_input')
   # A mere restatement of the rate followed by another request to choose
   # a known base is not a comparison. A numerical scenario starts from a
   # verifiable, explicitly hypothetical recurring amount, never a stock.
   amounts=[x for x in o.get('facts',[]) if x.get('outputKey')=='conditional_monthly_contribution' and x.get('unit')=='money' and x.get('coverage')=='conditional' and x.get('sourceKind')=='calculation' and x.get('displayed') is True and str(x.get('value')) in ('17450000','16950000')]
   published=''.join(o.get('answer','').split()).replace(',','.')
   if not any(re.search(r'(?<![0-9.,−-])'+str(int(x['value'])//100)+r'(?:\.00)?(?![0-9]|[.,][0-9])',published) for x in amounts):review.append('verify_selected_monthly_basis_or_comparison_in_context')
   if not amounts and (o.get('pendingField') or o.get('answer','').strip().endswith('?')):review.append('check_whether_question_was_necessary')
 return failed,review
