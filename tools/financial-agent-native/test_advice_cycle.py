"""Exercise the owner's one-command flow, without a server/model/deploy."""
import os,subprocess,tempfile,unittest
from pathlib import Path
class Cycle(unittest.TestCase):
 def test_entrypoint(self):
  for broad in (False,True):self._exercise_owner_command(broad)
 def _exercise_owner_command(self,broad):
  repo=Path(__file__).resolve().parents[2];script=repo/'tools/financial-agent-native'/('independent-advice-cycle.sh' if broad else 'advice-cycle.sh')
  limit='33.05' if broad else '79.33';confirm='retain-unknown-and-targeted-advice-v1' if broad else 'retain-unknown-and-targeted-smoke-v1'
  sha,tree=subprocess.check_output(['git','rev-parse','HEAD','HEAD:'],cwd=repo,text=True).split()
  with tempfile.TemporaryDirectory() as td:
   tmp=Path(td);log=tmp/'log';(tmp/'systemctl').write_text('#!/bin/sh\necho /srv/cashneuro/staging/backend-releases/$S/apps/api\n');(tmp/'sudo').write_text('''#!/bin/sh
case "$*" in
*"-IB -c "*) echo "$EXISTS";;
*"staging_owner.py targeted-prepare "*)echo prepare >>"$LOG";if [ -n "$LOCKROW" ] && [ "$(grep -c ^prepare "$LOG")" = 1 ];then printf '%s\\n' "$LOCKROW" '{"allDatasetsReady":false,"targetedVerified":true,"paidCalls":0}';exit 2;fi;echo "$READY";exit "$PR";;
*"staging_owner.py targeted-run "*)echo submit >>"$LOG";exit "$RC";;
*"staging_owner.py targeted-status "*)echo report >>"$LOG";;
*"quality-report.py "*)echo quality >>"$LOG";exit "$QC";;
*)echo forbidden >>"$LOG";exit 77;;
esac
''')
   (tmp/'sleep').write_text('#!/bin/sh\nexit 0\n')
   for f in ['systemctl','sudo','sleep']:(tmp/f).chmod(0o700)
   def call(*,exists='0',ready='{"targetedVerified":true,"allDatasetsReady":true,"fullOfflineNotRequested":true,"paidCalls":0,"formalAcceptance":false}',pr=0,rc=0,qc=0,lockrow='',cap=limit):
    log.write_text('');env={**os.environ,'PATH':str(tmp)+':'+os.environ['PATH'],'S':sha,'EXISTS':exists,'LOG':str(log),'RC':str(rc),'PR':str(pr),'LOCKROW':lockrow,'QC':str(qc),'READY':ready}
    r=subprocess.run(['bash',str(script),str(repo),sha,tree,'--max-rub',cap,'--confirm',confirm],cwd=tmp,env=env,capture_output=True);return r.returncode,log.read_text().splitlines()
   self.assertEqual(call(),(0,['prepare','submit','quality']))
   self.assertEqual(call(rc=3,qc=4),(3,['prepare','submit','quality']))
   self.assertEqual(call(rc=2),(2,['prepare','submit']))
   self.assertEqual(call(lockrow='{"dataset":"credit_ledger","renewal":"blocked","code":"STAGING_PROMOTION_LOCK_BUSY"}'),(0,['prepare','prepare','submit','quality']))
   self.assertEqual(call(lockrow='{"dataset":"credit_ledger","renewal":"blocked","code":"CHANGED"}'),(2,['prepare']))
   self.assertEqual(call(exists='1'),(0,['report','quality']))
   self.assertNotEqual(call(ready='{}')[0],0);self.assertEqual(call(pr=2),(2,['prepare']))
   self.assertNotEqual(call(cap='33.06' if broad else '79.34')[0],0);self.assertNotIn('submit',call(ready='{}')[1])
 def test_rubric_requires_grounded_figures_and_does_not_confuse_credit_with_liquidity(self):
  import runpy
  judge=runpy.run_path(str(Path(__file__).parent/'quality-report.py'))['assess3']
  ob={'state':'reconciled','answer':'Взнос 118 965,52 ₽ для срока 29 месяцев.','advice':{'status':'partial','blocks':[{'kind':'recommendation','text':'Сравните график.'}]},'facts':[{'label':'Новый срок','value':'29','sourceKind':'calculation','unit':'months'},{'label':'Нужное пополнение в месяц','value':'11896552','sourceKind':'calculation','unit':'money'}]}
  row={'observed':ob,'status':'PASS'}
  self.assertEqual(judge('housing-advice',2,row),[]);ob['facts'].pop();self.assertIn('relative_deadline_and_contribution',judge('housing-advice',2,row))
  ob['answer']='Выберите вклад с удобным снятием';self.assertIn('prepayment_relevant',judge('credit-reserve',1,row))
 def test_v4_rejects_bare_question_duplicate_unit_and_unproven_parts(self):
  import runpy
  assess=runpy.run_path(str(Path(__file__).parent/'quality-report.py'))['assess4']
  ob={'state':'reconciled','answer':'Какая зарплата?','advice':{'status':'clarify','blocks':[{'kind':'conclusion','text':'Какая зарплата?'}]}}
  row={'observed':ob,'status':'PASS'}
  self.assertIn('answered_requested_method',assess('liquidity',1,row))
  ob['answer']='Стоимость 10 000 ₽ ₽, проценты 8 000 и комиссии 2 000.';self.assertIn('single_unit',assess('payment-split',1,row));self.assertIn('verified_component_breakdown',assess('payment-split',1,row))
 def test_v5_rejects_flow_as_stock_and_false_gaps_even_with_green_baseline(self):
  import runpy
  assess=runpy.run_path(str(Path(__file__).parent/'quality-report.py'))['assess5']
  def checks(case,idx,text):
   return assess(case,idx,{'status':'PASS','observed':{'state':'reconciled','answer':text,'advice':{'status':'complete','blocks':[{'kind':'recommendation','text':'Сверьте условия.'}]},'facts':[]}})
  self.assertIn('flow_is_not_funded_reserve',checks('saving-plan',1,'Средний поток выше цели. Значит, резерв уже покрыт.'))
  self.assertIn('no_false_missing_parts',checks('payment-split',1,'Без отдельных фактов по процентам нельзя назвать сумму. Разбивка приложена.'))
  self.assertIn('no_personal_data_needed',checks('cashflow-vs-assets',1,'Укажите текущий баланс и поступления.'))
  self.assertIn('no_intake_form_for_method',checks('payment-split',2,'Укажите: сумму, срок, остаток, налог, комиссию, ставку.'))
 def test_v8_semantic_coverage_not_keyword_or_norm(self):
  import runpy
  assess=runpy.run_path(str(Path(__file__).parent/'quality-report.py'))['assess8']
  def checks(text):
   return assess('saving-plan',2,{'status':'PASS','observed':{'state':'reconciled','answer':text,'facts':[],'advice':{'status':'partial','blocks':[]}}})
  self.assertNotIn('coverage_not_available_capital',checks('По записям. Фактический размер уже накопленной подушки неизвестен.'))
  self.assertIn('coverage_not_available_capital',checks('Наблюдаемые траты. Резерв.'))
  self.assertIn('scenario_is_not_proof_of_sufficiency',checks('Трёхмесячный ориентир покроет разрыв при падении дохода.'))
 def test_quality_keeps_first_model_vs_server_recovery_separate(self):
  import runpy
  grade=runpy.run_path(str(Path(__file__).parent/'quality-report.py'))['model_grade']
  row={'state':'reconciled','calls':1,'answerOrigin':'model_with_server_facts','actionIssues':[]}
  self.assertEqual(grade(row,[]),'MODEL_FINISH_NO_REPORTED_ISSUES')
  self.assertEqual(grade({**row,'calls':2},[]),'MODEL_FINISH_NO_REPORTED_ISSUES')
  self.assertEqual(grade({**row,'calls':2,'actionIssues':[{'step':0}]},[]),'MODEL_FINISH_WITH_ISSUES')
  self.assertEqual(grade({**row,'answerOrigin':'server_recovery'},[]),'NOT_MODEL_FINISH')
  self.assertEqual(grade({**row,'answerOrigin':'server_conclusion'},[]),'SERVER_CONCLUSION_MODEL_ADVICE')
  self.assertEqual(grade({**row,'answerOrigin':'model_partial'},[]),'PARTIALLY_ACCEPTED_MODEL_NOT_FULL_PASS')
  self.assertEqual(grade({**row,'claimStats':{'serverAppended':2}},[]),'MODEL_WITH_APPENDED_EVIDENCE')
  self.assertEqual(grade(row,['wrong_role']),'MODEL_OUTPUT_FAILED');self.assertEqual(grade({**row,'claimStats':{'review':['REVIEW_ACTIONABILITY']}},[]),'MODEL_FINISH_WITH_REVIEW_SIGNAL')
  self.assertEqual(grade({**row,'state':'uncertain'},[]),'UNRECONCILED')
if __name__=='__main__':unittest.main()
