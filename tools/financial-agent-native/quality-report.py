"""Read-only diagnostic v2. Never changes v1 grades, sends requests or unpauses a job."""
import json,re,os,sys,stat
from pathlib import Path
def assess(case,idx,t):
 o=t['observed'];text=o['answer'].lower();a=o.get('advice') or {};q=o.get('query') or {};f=q.get('filter',{})
 checks={'original_predicates':t['status']=='PASS','reconciled':o['state']=='reconciled','no_write':not o.get('hasProposal')}
 if idx==1 and case=='recorded-expense':
  checks.update(no_model=o['calls']==0,exact_selection=o.get('exactLabels')==[1],category=o.get('foodCategoryVerified') is True,bank=f.get('bankId')=='tbank',strict=f.get('amountFrom')=='100001',period=(f.get('from'),f.get('through'))==('2026-10-01','2026-10-31'),total=(o.get('analysis') or {}).get('value')=='240000')
 elif case!='local-deposit':
  checks.update(useful_before_question=a.get('status') in ('complete','partial') and any(b['kind']=='recommendation' and b.get('text') for b in a.get('blocks',[])),next_step=bool(a.get('nextSteps')))
  if idx==1:
   if case=='cashflow-vs-assets':checks['flow_not_balance']=bool(re.search('поступлен|оборот',text) and re.search('остат|баланс|доступн',text))
   if case=='payment-split':checks['principal_and_interest']=bool(re.search('процент',text) and re.search('основно.{0,3} долг|тел.{0,3} (кредит|долг)',text))
   if case in ('trim-expense','saving-plan','remove-one-expense','payment-split'):checks['actual_data_read']=any(v.get('state')=='done' and v.get('tool') in ('ledger.query','ledger.details','analytics.cashflow','obligations.read') for v in o.get('toolSteps',[]))
 return [k for k,v in checks.items() if not v]
def assess3(case,idx,t):
 # Additive developer-corpus predicates. A checked number must exist BOTH in
 # the owned receipt and in the visible answer, not just somewhere in JSON.
 failed=[x for x in assess(case,idx,t) if x!='next_step'];o=t['observed'];text=o['answer'].lower().replace('ё','е');compact=re.sub(r'\s','',text).replace(',','.')
 facts=o.get('facts',[]);steps=o.get('toolSteps',[])
 def number(label,minor,unit='money',kind='ledger'):
  candidates=[f for f in facts if f.get('label')==label and f.get('value')==str(minor) and f.get('unit')==unit and f.get('sourceKind')==kind]
  if not candidates:return False
  n=str(minor) if unit!='money' else str(minor//100)+(('.%02d'%(minor%100)) if minor%100 else '')
  return re.search(r'(?<![\d.])'+re.escape(n)+(r'(?:\.00)?' if unit=='money' and minor%100==0 else '')+r'(?![\d.])',compact) is not None
 def check(key,b):
  if not b:failed.append(key)
 if case=='housing-advice' and idx==2:
  check('relative_deadline_and_contribution',number('Новый срок',29,'months','calculation') and number('Нужное пополнение в месяц',11896552,'money','calculation'))
 if case=='trim-expense' and idx==1:check('ranked_categories_in_answer',number('Продукты',400000) and 'продукт' in text and 'еда вне дома' in text and 'зарплата —' not in text)
 if case=='remove-one-expense' and idx==1:check('verified_recurring_category',any(f.get('label','').startswith('Повторяющиеся расходы для разбора: Еда вне дома') and f.get('sourceKind')=='ledger' for f in facts) and 'еда вне дома' in text and 'зарплата —' not in text)
 if case=='saving-plan':
  check('observed_surplus_and_weak_month',number('Средний остаток после учтённых оттоков',17450000) and number('Наименьший остаток месяца',16950000))
  check('coverage_not_available_capital',bool(re.search('непол|полнот|наблюд|по записям',text)) and 'резерв' in text)
 if case=='saving-plan' and idx==2:check('liquid_buffer_scenario',number('Сценарный запас на 3 мес. наблюдаемого пикового оттока',9150000))
 if case=='payment-split' and idx==1:check('cash_principal_costs_separate',all(number(label,n) for label,n in [('Платежи по кредиту',4000000),('Основной долг в платежах',3000000),('Проценты, комиссии и страховые расходы',1000000)]))
 if case=='credit-reserve':check('prepayment_relevant',bool(re.search('погаш|досрочн',text)) and bool(re.search('обязател|платеж|график',text)) and bool(re.search('резерв|подушк',text)))
 return failed
def assess4(case,idx,t):
 # Additive: old verdicts remain visible. Evaluate evidence AND the actual
 # published output, not how long it is or whether a model call was made.
 o=t['observed'];a=o.get('advice') or {};raw=o['answer'].lower().replace('ё','е')
 text=re.sub(r'\s+',' ',raw);fails=list(assess3(case,idx,t))
 if re.search(r'₽\s*₽|%\s*%',text):fails.append('single_unit')
 if (case,idx) in [('liquidity',1),('trim-expense',2),('payment-split',2)]:
  main=' '.join(b.get('text','').lower().replace('ё','е') for b in a.get('blocks',[]) if b.get('kind') in ['conclusion','recommendation','explanation'])
  if not main.strip() or all(x.strip().endswith('?') for x in main.splitlines() if x.strip()):fails.append('answer_not_question')
  topics={'liquidity':(r'сня|снять|доступ|ликвид',r'счет|вклад|резерв|депозит'), 'trim-expense':(r'обязател|необходим|лечени|жиль|договор',r'провер|сокра|уменьш|сниж'), 'payment-split':(r'процент|переплат',r'вклад|депозит|доходност')}
  if not all(re.search(pattern,main) for pattern in topics[case]):fails.append('answered_requested_method')
 if (case,idx)==('payment-split',1):
  group=next((x.get('parts') for x in o.get('facts',[]) if x.get('label')=='Платежи по кредиту' and x.get('parts')),None)
  parts={v['label']:v['value'] for parent in (group or []) for v in parent.get('parts',[])}
  compact=text.replace(' ','')
  if parts.get('Проценты')!='800000' or parts.get('Комиссии')!='200000' or not all(n in compact for n in ('8000','2000')):fails.append('verified_component_breakdown')
 if (case,idx)==('housing-advice',1):
  facts=o.get('facts',[])
  candidates=[f for f in facts if f.get('label') in ('Взнос для сокращения срока на месяц','Срок при условном сохранении ставки') and f.get('sourceKind')=='calculation' and f.get('coverage')=='conditional']
  def visible(f):
   from decimal import Decimal as D
   val=D(f['value'])/(100 if f['unit']=='money' else 1);digits=format(val,'f')
   return bool(re.search(r'(?<![\d.])'+re.escape(digits)+r'(?:\.00)?(?![\d.])',text.replace(' ','').replace(',','.'))) and (not f.get('sourceRefs') or a.get('sources'))
  if not any(visible(f) for f in candidates):fails.append('comparable_conditional_alternative')
 return fails
def assess5(case,idx,t):
 o=t['observed'];text=' '.join(o['answer'].lower().replace('ё','е').split());failed=list(assess4(case,idx,t))
 if case=='saving-plan' and re.search(r'(?:резерв|запас|подушка).{0,32}(?:уже покры|уже сформирован|уже накоплен|полностью покрыт)',text):failed.append('flow_is_not_funded_reserve')
 if case=='payment-split' and idx==1 and re.search(r'(?:без отдельных фактов|нет данных|не хватает данных).{0,60}(?:процент|комисси)',text):failed.append('no_false_missing_parts')
 if case=='cashflow-vs-assets' and re.search(r'(?:укажите|предоставьте|соберите).{0,80}(?:баланс|поступлен|остаток)',text):failed.append('no_personal_data_needed')
 if case=='payment-split' and idx==2 and re.search(r'(?:уточните|укажите|предоставьте)[^?!.]{0,80}[:,][^?!.]+(?:[,;][^?!.]+){3}',text):failed.append('no_intake_form_for_method')
 return failed
def assess8(case,idx,t):
 # Leave the historical 2–5 results unchanged. A passing replacement requires
 # both scoped data coverage and an explicit distinction from today's capital.
 failed=list(assess5(case,idx,t));text=t['observed']['answer'].lower().replace('ё','е')
 if case=='saving-plan':
  coverage=bool(re.search('непол|полнот|наблюд|по записям',text))
  unknown=bool(re.search(r'(?:не (?:показывает|подтверждает|доказывает)|нельзя (?:определить|считать)|неизвест[а-я]*|не подтвержд[а-я]*)[^.!?\n]{0,80}(?:остат|баланс|подушк|резерв|запас)|(?:накоплен[а-я]*|фактическ[а-я]*)[^.!?\n]{0,50}(?:остат|подушк|резерв|запас)[^.!?\n]{0,40}(?:неизвест|не подтвержд|не определ)',text))
  failed=[f for f in failed if f!='coverage_not_available_capital']
  if not (coverage and unknown):failed.append('coverage_not_available_capital')
  if idx==2 and re.search(r'(?:минимальный доступный запас\s*[—–:]|(?:ориентир|запас) покроет разрыв при падении дохода)',text):failed.append('scenario_is_not_proof_of_sufficiency')
 return failed
def model_grade(o,failed):
 # Independent from final presentation checks; recovery cannot prove that the
 # model itself produced the accepted answer. A valid tool step is not a retry.
 origin=o.get('answerOrigin');calls=o.get('calls')
 if o.get('state')!='reconciled':return 'UNRECONCILED'
 if calls==0:return 'SERVER_ONLY' if not failed else 'SERVER_OUTPUT_FAILED'
 if not isinstance(calls,int) or calls<1:return 'UNVERIFIED'
 if origin=='model_partial':return 'PARTIALLY_ACCEPTED_MODEL_NOT_FULL_PASS'
 if origin=='server_conclusion':return 'SERVER_CONCLUSION_MODEL_ADVICE'
 if origin not in ('model','model_with_server_facts'):return 'NOT_MODEL_FINISH'
 if failed:return 'MODEL_OUTPUT_FAILED'
 if (o.get('claimStats') or {}).get('serverAppended',0)>0 and not o.get('actionIssues'):return 'MODEL_WITH_APPENDED_EVIDENCE'
 if o.get('actionIssues'):return 'MODEL_FINISH_WITH_ISSUES'
 if o.get('reviewNotes') or (o.get('claimStats') or {}).get('review'):return 'MODEL_FINISH_WITH_REVIEW_SIGNAL'
 return 'MODEL_FINISH_NO_REPORTED_ISSUES'
def main():
 s,p,n=sys.argv[1:];assert re.fullmatch('[a-f0-9]{40}',s) and p in ('smoke-v1','advice-v1','field-v1','route-v1','authority-v1','evidence-v1','independent-v1','context-v1','memory-v1','typed-v1','scope-v1','calendar-v1','atlas-v1','prism-v1','audit-v1','choice-v1','format-v1','recipe-v1','matrix-v1') and re.fullmatch('[a-z][a-z0-9-]{0,40}',n)
 f=Path('/var/lib/cashneuro-agent-native')/s/p/n/'campaign.json'
 for x in [*f.parents,f]:
  z=x.lstat();assert z.st_uid==0 and not z.st_mode&0o022 and (stat.S_ISREG(z.st_mode) and z.st_nlink==1 and not z.st_mode&0o077 if x==f else stat.S_ISDIR(z.st_mode))
 assert f.stat().st_size<16000000;st=json.loads(f.read_bytes());assert [st[k] for k in ('sha','package','trial')]==[s,p,n]
 import runpy
 from decimal import Decimal
 if p in ('field-v1','route-v1','authority-v1','evidence-v1','independent-v1','context-v1','memory-v1','typed-v1','scope-v1','calendar-v1','atlas-v1','prism-v1','audit-v1','choice-v1','format-v1','recipe-v1','matrix-v1'):
  assert (p,n) in (('field-v1','diag-field-07'),('route-v1','diag-route-08'),('authority-v1','diag-authority-09'),('evidence-v1','diag-evidence-10'),('independent-v1','diag-independent-11'),('context-v1','diag-context-12'),('memory-v1','diag-memory-13'),('typed-v1','diag-typed-14b'),('scope-v1','diag-scope-15'),('calendar-v1','diag-calendar-16'),('atlas-v1','diag-atlas-17'),('prism-v1','diag-prism-18'),('audit-v1','diag-audit-19'),('choice-v1','diag-choice-20'),('format-v1','diag-format-21'),('recipe-v1','diag-recipe-22'),('matrix-v1','diag-matrix-23'));rows=[t for j in st['jobs'] for t in j['turns'].values() if 'observed' in t]
  for t in sorted(rows,key=lambda t:(t['case'],t['turn'])):
   o=t['observed'];extras={}
   if p=='matrix-v1':extras.update(observedActions=o.get('observedActions',[]),sectionCalculations=o.get('sectionCalculations',[]),sectionTotals=o.get('sectionTotals',[]),furtherReading=(o.get('advice') or {}).get('furtherReading',[]))
   if p in ('independent-v1','context-v1','memory-v1','typed-v1','scope-v1','calendar-v1','atlas-v1','prism-v1','audit-v1','choice-v1','format-v1','recipe-v1','matrix-v1'):
    native=o.get('query')or{};f=native.get('filter')or{};calc=o.get('calculation')or{}
    # The API's text can be a generic lead. Include the numerical fields that
    # actually drive the result card; do not export cookies, grants, row IDs or an entire DB record.
    if native:extras['localResult']={'metric':native.get('metric'),'value':(o.get('analysis')or{}).get('value'),'valueUnit':'money_minor' if native.get('metric') in ('expenses','income','loan_payments','loan_costs','loan_principal','fees') else 'metric_native','from':f.get('from'),'through':f.get('through'),'bank':f.get('bankId'),'syntheticRows':o.get('exactLabels')}
    if calc:extras['calculation']={k:calc.get(k) for k in ('kind','endingMinor','interestMinor') if k in calc}
    extras['displayedFacts']=[{k:f.get(k) for k in ('ref','label','value','unit','period','method','coverage','sourceKind','parts','variant','outputKey','extremumMonths','calculatorKind') if k in f} for f in (o.get('facts')or[]) if f.get('displayed')]
    if p in ('memory-v1','typed-v1','scope-v1','calendar-v1','atlas-v1','prism-v1','audit-v1','choice-v1','format-v1','recipe-v1','matrix-v1'):extras.update(inputTokens=o.get('inputTokens'),outputTokens=o.get('outputTokens'),memoryPacking=(o.get('inputBasis')or{}).get('memoryPacking',[]))
    extras['answerOrigin']=o.get('answerOrigin');extras['actionIssues']=o.get('actionIssues',[])
   print(json.dumps(dict(case=t['case'],turn=t['turn'],status=t['status'],question=o['question'],answer=o['answer'],checks=t['checks'],semanticReview=t['semanticReview'],**({k:t.get(k) for k in ('route','integrationEvidence','reviewFlags')} if p=='matrix-v1' else {}),**({'inputBasis':o.get('inputBasis'),'tools':o.get('toolSteps',[])} if p in ('route-v1','authority-v1','evidence-v1','independent-v1','context-v1','scope-v1','calendar-v1','atlas-v1','prism-v1','audit-v1','choice-v1','format-v1','recipe-v1','matrix-v1') else {}),calls=o['calls'],spentRub=str(Decimal(o['spentAtoms'])/Decimal(1000000000)),runtimeMs=o.get('runtimeMs'),notes=o.get('reviewNotes',[]),citations=(o.get('advice') or {}).get('sources',[]),**({'verifiedComputation':t.get('methodEvidence'),'numericalVerdict':t.get('numericalVerdict'),'efficiency':t.get('efficiency'),'furtherReading':(o.get('advice') or {}).get('furtherReading',[])} if p=='audit-v1' else {}),**extras),ensure_ascii=False))
  if p=='matrix-v1':print(json.dumps(dict(routeCounts={k:sum(t.get('route')==k for t in rows) for k in ('model','server_only')},observedTurns=len(rows),needsSemanticReview=len(rows),formalAcceptance=False)))
  print(json.dumps(dict(scope=p,observed=len(rows),**({'observedSpendRub':str(sum((Decimal(t['observed']['spentAtoms']) for t in rows),Decimal(0))/Decimal(1000000000)),'observedModelCalls':sum(t['observed']['calls'] for t in rows),'qualityCounts':{k:sum(t['status']==k for t in rows) for k in ('PASS','REVIEW','FAIL')}} if p in ('independent-v1','context-v1','memory-v1','typed-v1','scope-v1','calendar-v1','atlas-v1','prism-v1','audit-v1','choice-v1','format-v1','recipe-v1','matrix-v1') else {}),unobserved=(36 if p=='matrix-v1' else 6 if p in ('recipe-v1','format-v1','choice-v1') else 17 if p=='audit-v1' else 20 if p=='prism-v1' else 22 if p in ('calendar-v1','atlas-v1') else 15 if p=='scope-v1' else 21 if p=='typed-v1' else 20 if p=='memory-v1' else 14 if p=='context-v1' else 24 if p=='independent-v1' else 8 if p=='evidence-v1' else 11 if p=='authority-v1' else 21 if p=='route-v1' else 8)-len(rows),paidCallsAdded=0,formalAcceptance=False)));return
 observer=runpy.run_path(str(Path(__file__).with_name('advice_quality.py')));signals={}
 grades={};review_rows=[];ok=bad=skipped=pendingReview=0;reviews=0;old_bad=0;v3_bad=0;v4_bad=0;firstRejected=0;directFirst=0;composedFirst=0
 for j in [*st.get('inherited',[]),*st['jobs']]:
  for t in j['turns'].values():
   if j.get('suffix') and 'observed' in t:t={**t,'turn':2}
   if 'observed' not in t:skipped+=1;continue
   prior=assess(t['case'],t['turn'],t);old_bad+=bool(prior);v3=assess3(t['case'],t['turn'],t);v3_bad+=bool(v3);v4=assess4(t['case'],t['turn'],t);v4_bad+=bool(v4);v5=assess5(t['case'],t['turn'],t);failed=assess8(t['case'],t['turn'],t)
   semantic=[];v8=failed
   broad1=broad2=None
   if p=='advice-v1':
    historical={**t,'status':t.get('originalStatus',t['status'])};broad1=observer['broad_grade'](t['case'],t['turn'],historical,version=1);broad2=observer['broad_grade'](t['case'],t['turn'],historical,version=2)
    broad3=observer['broad_grade'](t['case'],t['turn'],historical,version=3)
    broad4=observer['broad_grade'](t['case'],t['turn'],historical,version=4)
    failed=observer['broad_grade'](t['case'],t['turn'],historical,version=5) if n=='diag-advice-05' else broad4 if n=='diag-advice-04' else broad3 if n=='diag-advice-03' else broad2
    if n=='diag-advice-06':failed,semantic=observer['focused_grade'](t['case'],t['turn'],historical)
   act=observer['action_signal'](t);signals[act]=signals.get(act,0)+1
   grade='MODEL_SEMANTICS_FOR_REVIEW' if semantic and not failed else model_grade(t['observed'],failed);grades[grade]=grades.get(grade,0)+1
   if grade not in ('SERVER_ONLY','MODEL_FINISH_NO_REPORTED_ISSUES'):review_rows.append([t['case'],t['turn'],grade])
   firstIssue=any(x.get('step')==0 for x in t['observed'].get('actionIssues',[]));firstRejected+=firstIssue
   directFirst+=t['observed'].get('calls')==1 and t['observed'].get('answerOrigin')=='model' and not firstIssue
   composedFirst+=t['observed'].get('calls')==1 and t['observed'].get('answerOrigin')=='model_with_server_facts' and not firstIssue
   bad+=bool(failed);pendingReview+=bool(semantic) and not failed;ok+=not failed and not semantic;reviews+=bool(t['observed'].get('advice'))
   print(json.dumps(dict(case=t['case'],turn=t['turn'],release=j.get('sha',s),v1=t.get('originalStatus',t['status']),v2='FAIL' if prior else 'MACHINE_PASS',v2failed=prior,v3='FAIL' if v3 else 'MACHINE_PASS',v3failed=v3,v4='FAIL' if v4 else 'MACHINE_PASS',v4failed=v4,v5='FAIL' if v5 else 'MACHINE_PASS',v5failed=v5,v8='FAIL' if v8 else 'MACHINE_PASS',v8failed=v8,originalAdviceFailed=broad1,priorPackageFailed=broad2,previousPackageV5Failed=(observer['broad_grade'](t['case'],t['turn'],historical,version=5) if n=='diag-advice-06' else None),previousV4Failed=(broad4 if p=='advice-v1' else None),previousV3Failed=(broad3 if p=='advice-v1' else None),packageVerdict='FAIL' if failed else 'HUMAN_REVIEW' if semantic else 'MACHINE_PASS',semanticReview=semantic,actionSignal=act,modelResult=grade,claimStats=t['observed'].get('claimStats'),firstActionHadIssue=firstIssue,failed=failed,answerOrigin=t['observed'].get('answerOrigin'),reviewNotes=t['observed'].get('reviewNotes',[]),actionIssues=t['observed'].get('actionIssues',[])),ensure_ascii=False))
 expected=14 if p=='smoke-v1' else 28
 if n=='diag-advice-06':expected=12
 elif len(st['datasets'])!=4:expected=None
 print(json.dumps(dict(rubric=('financial-agent-usefulness/8' if p=='smoke-v1' else 'registered-advice/focused-6' if n=='diag-advice-06' else 'registered-advice/5' if n=='diag-advice-05' else 'registered-advice/4' if n=='diag-advice-04' else 'registered-advice/3' if n=='diag-advice-03' else 'registered-advice/2'),actionabilitySignals=signals,modelResults=grades,modelReview=review_rows,publishedGradesAreNotModelGrades=True,modelQualityAccepted=False,firstActionsWithIssues=firstRejected,directSingleCallModelTurns=directFirst,composedSingleCallTurns=composedFirst,v4Failed=v4_bad,v2Failed=old_bad,v3Failed=v3_bad,machinePassed=ok,failed=bad,semanticReviewPending=pendingReview,notExecutedOrUnreconciled=None if expected is None else expected-ok-bad-pendingReview,skippedOrPendingMarkers=skipped,recommendationsForHumanReview=reviews,formalAcceptance=False,paidCallsAdded=0)))
 return 3 if bad else 4 if expected!=ok else 0
if __name__=='__main__':sys.exit(main())
