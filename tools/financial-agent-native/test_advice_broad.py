import json,re,runpy,tempfile,unittest
from pathlib import Path
from types import SimpleNamespace
HERE=Path(__file__).resolve().parent
score=runpy.run_path(str(HERE/'advice_quality.py')); gate=runpy.run_path(str(HERE/'registered_target_gate.py'))
class Broad(unittest.TestCase):
 def test_registered_matrix_and_semantic_grade_require_source_and_units(self):
  sets=json.loads((HERE/'suites.json').read_text());v=score['EXPECT'];c=[c for ds in sets['broad'].values() for c in ds]
  self.assertEqual({k:len(rows) for k,rows in v.items()},{s['id']:len(s['turns']) for s in c})
  self.assertFalse({t['text'] for ds in sets['datasets'].values() for s in ds for t in s['turns']}&{t['text'] for s in c for t in s['turns']})
  o={'state':'reconciled','answer':'Сокращение составит 600 ₽.','facts':[{'value':'60000','unit':'money','sourceKind':'calculation','label':'Возможная экономия'}]};t={'observed':o,'status':'PASS'}
  self.assertEqual(score['broad_grade']('category-exclusions',2,t),[])
  o['facts'][0]['label']='Расходы до изменения';self.assertIn('reduction_600_not_remainder_or_base',score['broad_grade']('category-exclusions',2,t))
  o['advice']={'blocks':[{'kind':'recommendation','text':'Сверьте реальные условия снятия с договором.'}]};self.assertEqual(score['action_signal'](t),'action_in_body_review_relevance');o['advice']['blocks']=[];self.assertEqual(score['action_signal'](t),'human_review_no_identified_action')
 def test_exact_package_and_turns_in_tap(self):
  suites=json.loads((HERE/'suites.json').read_text());ds=gate['DS'];names,count,_=gate['spec']('advice-v1')
  self.assertEqual(count,28)
  expected=[[d,c['id'],i+1,gate['digest'](t['text'].encode())] for d in ds for c in suites['broad'][d] for i,t in enumerate(c['turns'])]
  log='\n'.join(['TAP version 13',*['ok '+str(i+1)+' - '+k for i,k in enumerate(names)],*['# AGENT_TARGETED_ROW '+json.dumps(v) for v in expected],f'1..{len(names)}',f'# tests {len(names)}',f'# pass {len(names)}','# fail 0','# cancelled 0','# skipped 0','# todo 0'])
  fixture=json.loads((HERE.parents[1]/'apps/api/test/fixtures/agent/advice01-synthetic-actions.json').read_bytes())
  log+='\n'+'\n'.join('# ADVICE_ORIGINAL_REPLAY '+json.dumps([r['case'],r['turn'],len(r['actions']),0]) for r in fixture)
  latest=json.loads((HERE.parents[1]/'apps/api/test/fixtures/agent/advice02-synthetic-actions.json').read_bytes())
  log+='\n'+'\n'.join('# ADVICE_CONTRACT_REPLAY '+json.dumps([r['case'],r['turn'],len(r['actions']),len(r['actions'])]) for r in latest)
  present=json.loads((HERE.parents[1]/'apps/api/test/fixtures/agent/advice03-synthetic-actions.json').read_bytes())
  log+='\n'+'\n'.join('# ADVICE_REVIEW_REPLAY '+json.dumps([r['case'],r['turn'],len(r['actions']),len(r['actions'])]) for r in present)
  self.assertEqual(gate['verify'](log.encode(),suites['broad'],'advice-v1'),expected)
  for raw,selected in [(log.replace(expected[1][3],expected[0][3]),'broad'),(log,'datasets'),(log.replace(f'# pass {len(names)}','# pass 18'),'broad')]:
   with self.assertRaises(ValueError):gate['verify'](raw.encode(),suites[selected],'advice-v1')

 def test_period_oracle_requires_the_actual_published_total_not_a_coincident_minimum(self):
  scope='Еда вне дома / Рестораны и кафе';period=dict(from_='2025-12-01',through='2026-11-30');period['from']=period.pop('from_')
  facts=[dict(scopeLabel=scope,method=k,period=period,value=v,unit='count' if k=='count' else 'money',sourceKind='ledger',displayed=displayed) for k,v,displayed in [('sum','220000',True),('minimum','100000',True),('count','2',True)]]
  o=dict(state='reconciled',facts=facts,windowBasis={'asOf':'2026-12-30','from':None,'through':None,'otherConstraints':False},answer=scope+': 2 200 ₽; выборка 2025-12-01 — 2026-11-30.');t=dict(status='PASS',observed=o)
  go=lambda:score['broad_grade']('overlap-scope',1,t,version=3)
  self.assertEqual(go(),[]);facts[0]['displayed']=False;self.assertIn('leaf_total_and_count_in_selected_period',go())
  facts[0]['displayed']=True;o['windowBasis']['from']='2026-10-01';o['windowBasis']['through']='2026-10-31';self.assertIn('leaf_total_and_count_in_selected_period',go())
 def test_alternative_advice_carrier_cannot_hide_other_financial_or_coverage_failures(self):
  action='Сверьте баланс на дату по выписке.';o={'state':'reconciled','answer':'Перевод не зарплата; остаток на дату не известен. '+action,'advice':{'nextSteps':[action]}};t={'status':'FAIL','checks':{'recommendation':False,'history_or_disclosed_gap':True},'observed':o}
  self.assertEqual(score['broad_grade']('year-vs-quarter',2,t,version=3),[])
  self.assertIn('registered_predicates',score['broad_grade']('year-vs-quarter',2,t,version=2))
  t['checks']['history_or_disclosed_gap']=False;self.assertIn('registered_predicates',score['broad_grade']('year-vs-quarter',2,t,version=3))

 def test_current_proof_requires_monetary_result_not_count_for_followup(self):
  o={'answer':'Октябрь: кафе, 1 операция.','state':'reconciled','advice':{'status':'complete'},'facts':[{'scopeLabel':'Рестораны и кафе','method':'sum','value':'100000','period':{'from':'2026-10-01','through':'2026-10-31'},'sourceKind':'ledger','displayed':False}]}
  t={'observed':o,'status':'PASS'};g=lambda:score['broad_grade']('typo-and-comparison',2,t,version=4)
  self.assertIn('scoped_amount_in_published_reply',g());o['facts'][0]['displayed']=True;o['answer']+=' Сумма 1 000,00 ₽.';self.assertEqual(g(),[])
 def test_missing_operand_is_a_valid_next_step_but_cannot_mask_a_wrong_sum_or_missing_answer(self):
  question='Сколько уже накоплено?';o={'pendingField':'initial_savings','state':'reconciled','answer':'Цель и срок заданы. '+question,'advice':{'status':'partial','blocks':[{'kind':'conclusion','text':'Цель и срок заданы.'}],'nextSteps':[question]}}
  t={'status':'FAIL','checks':{'recommendation':False,'conclusion':True},'observed':o}
  self.assertEqual(score['broad_grade']('deadline-gap',1,t,version=4),[])
  o['advice']['blocks']=[];self.assertIn('registered_predicates',score['broad_grade']('deadline-gap',1,t,version=4))

 def test_neutral_lookup_and_explicit_balance_boundary_are_not_technical_failures(self):
  o={'answer':'Кафе: 1 000,00 ₽.','state':'reconciled','advice':{'status':'partial','blocks':[{'kind':'conclusion','text':'Итог.'}]},'facts':[{'scopeLabel':'Рестораны и кафе','method':'sum','value':'100000','period':{'from':'2026-10-01','through':'2026-10-31'},'sourceKind':'ledger','displayed':True}]}
  t={'observed':o,'status':'FAIL','checks':{'result':True,'recommendation':False}};g=lambda version:score['broad_grade']('typo-and-comparison',2,t,version=version)
  self.assertEqual(g(5),[]);self.assertTrue(g(4));o['answer']='Кафе: 1 операция.';self.assertIn('scoped_amount_in_published_reply',g(5))
  o['answer']='Переводы между своими счетами не являются зарплатой. Точный остаток на счетах сейчас неизвестен. Для подтверждения нужна выписка на дату.';t['checks']={'history_or_disclosed_gap':False}
  go=lambda:score['broad_grade']('year-vs-quarter',2,t,version=5)
  self.assertEqual(go(),[]);o['answer']='Переводы между своими счетами не являются зарплатой. Остаток на счетах точно 999 рублей.';self.assertTrue(go())
 def test_compare_two_scenarios_needs_visible_values_with_conditional_provenance(self):
  o={'answer':'Если сократить расход: 174 500,00 → 179 500,00; экономия 5 000,00; не хватает 70 500,00. Рассмотрите также доход и цель накопления.','facts':[],'state':'reconciled'};t={'observed':o,'status':'PASS'}
  go=lambda:score['broad_grade']('deadline-gap',2,t,version=5)
  self.assertTrue(go());o['facts']=[{'outputKey':k,'unit':'money','value':str(n*100),'displayed':True,'sourceKind':'ledger' if i==0 else 'calculation','coverage':'partial' if i==0 else 'conditional'} for i,(k,n) in enumerate([('monthly_net_flow',174500),('conditional_monthly_saving',5000),('conditional_adjusted_surplus',179500),('conditional_monthly_shortfall',70500)])]
  self.assertEqual(go(),[]);o['facts'][-1]['coverage']='exact';self.assertIn('numerical_comparison_conditional_monthly_shortfall',go())
