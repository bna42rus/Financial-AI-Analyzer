import {bankLookupOutOfScopeCode,bankLookupOutOfScopeText} from '../../../packages/analyzer/src/next/market-only-scope.ts';
import {specializedFacts} from '../../../packages/analyzer/src/next/specialized-read.ts';
import {applyPublicBankScenario,publicBankApplicationText} from '../../../packages/analyzer/src/next/public-bank-scenario.ts';
import {contractTermsFact} from '../../../packages/analyzer/src/next/composition-contract-terms.ts';
import {specialReportFacts} from '../../../packages/analyzer/src/next/special-report-facts.ts';
import {cohortRefundFacts} from '../../../packages/analyzer/src/next/aggregate-read.ts';
import {savingsPlanSnapshot} from '../../../packages/analyzer/src/next/savings-followup.ts';
import {decisionMetadata} from '../../../packages/analyzer/src/next/decision-scenario-calculators.ts';
import {calculatorFieldLabel} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {isExtendedDecisionKind} from '../../../packages/analyzer/src/next/extended-financial-decisions.ts';
import {financialMetric} from '../../../packages/analyzer/src/financial-metrics.ts';
import {compareScenarioResults,compareScenarioObjectives} from '../../../packages/analyzer/src/next/scenario-comparability.ts';
import {ledgerReportDerivation,ledgerDebitReconciliation} from '../../../packages/analyzer/src/next/local-report.ts';
import {isDeepStrictEqual} from 'node:util';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {TurnResult} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Prepared} from '../../../packages/analyzer/src/next/tasks.ts';
import {exactExecutedOutcome} from '../../../packages/analyzer/src/next/tasks.ts';
import {deriveReportFact,factDisplay,sectionFacts} from '../../../packages/analyzer/src/report.ts';
import type {Fact,ReportSection} from '../../../packages/analyzer/src/report.ts';
import {resolveBoundCompositionInput,resolveBoundLoanInput,resolveBoundRead,resolveGoalCompositionInput} from '../../../packages/analyzer/src/next/composition-bindings.ts';
import {compositionResultsValid,compositionResultIssue,compositionErrorText,compositionErrorCodes,compositionReadError,partitionReadReportResults,readReportResultsValid} from '../../../packages/analyzer/src/next/composition-errors.ts';
import type {CompositionErrorCode} from '../../../packages/analyzer/src/next/composition-errors.ts';
import {weekdayLabel} from '../../../packages/analyzer/src/next/weekdays.ts';
import {asksForLoanOverpaymentDifference} from '../../../packages/analyzer/src/next/local-loan.ts';
import {calculatorText,uniformPrepaymentStrategy} from '../../../packages/analyzer/src/calculators.ts';
import {nextInformationText,reviewedLiquidityExplanation} from '../../../packages/analyzer/src/next/information.ts';
import {analyzerLexicon} from '../../../packages/analyzer/src/next/lexicon.ts';
import {goalResultText,disposableIncome} from '../../../packages/analyzer/src/next/goal-context.ts';
import {buildGoalBudget,goalBudgetText} from '../../../packages/analyzer/src/next/goal-budget.ts';
import {relatedText,relatedPlan} from '../../../packages/analyzer/src/next/goal-related.ts';
import {applyGoalMarket,goalMarketEvidenceText} from '../../../packages/analyzer/src/next/goal-market.ts';
import {nisEvidenceText,relatedLoanLabel} from '../../../packages/analyzer/src/next/goal-mortgage.ts';
import {expenseOptimizationText,categoryExpenseOptimizationText,goalRecurringText} from '../../../packages/analyzer/src/next/goal-optimization.ts';
import {interestTreatmentMessage} from '../../../packages/analyzer/src/next/loan-interest-treatment.ts';

const unavailable=(text:string,code:string,clarify=false):Answer=>({registryVersion,mode:clarify?'clarification':'unavailable',text,notice:{kind:clarify?'clarification':'error',code}});
const fields:Record<string,string>={principalRubles:'сумму кредита',annualRatePercent:'годовую ставку',months:'срок в месяцах',metric:'что посчитать: расходы, доходы или другой показатель',loan_conditions:'совместимые условия кредита',payment:'тип платежа',prepayments:'условия досрочных платежей',rateChanges:'изменения ставки'};
Object.assign(fields,{principalRubles:'начальную сумму',capitalization:'нужна ли капитализация процентов',monthlyAdditionRubles:'ежемесячное пополнение',targetRubles:'целевую сумму',initialRubles:'уже накопленную сумму',availableRubles:'доступную сумму',monthlyExpensesRubles:'ежемесячные расходы',monthlyIncomeRubles:'ежемесячные доходы',reserveMonths:'на сколько месяцев нужен резерв',monthlyPaymentRubles:'допустимый ежемесячный платёж',netReturnPercent:'чистую доходность за период',inflationPercent:'инфляцию за тот же период',currentRatePercent:'текущую ставку',newRatePercent:'новую ставку',currentMonths:'оставшийся срок',newMonths:'новый срок',upfrontFeesRubles:'разовые расходы',priceRubles:'стоимость покупки',reserveRubles:'сохраняемый резерв',baseRubles:'исходную сумму',percent:'процент',incomeRubles:'расчётный доход',exemptionRubles:'заданную необлагаемую сумму',rounding:'правило округления',bands:'заданные налоговые ступени',premiumRubles:'страховую премию',insuredLimitRubles:'страховой лимит',deductibleRubles:'размер франшизы',deductibleKind:'вид франшизы',lossRubles:'размер убытка',changePercent:'изменение стоимости в процентах',feesRubles:'комиссии',additions:'график пополнений',calculation_conditions:'совместимые условия расчёта'});
Object.assign(fields,{downPaymentRubles:'первоначальный взнос',monthlyInsuranceRubles:'ежемесячную страховку',statementRubles:'сумму к погашению по выписке',alreadyPaidRubles:'сумму уже зачтённых платежей',graceThrough:'дату окончания льготного периода',asOf:'дату, на которую считать',incomeDropPercent:'на сколько процентов снизился доход'});
Object.assign(fields,{monthlyCashExpensesRubles:'кассовые расходы за месяц, включая действующие обязательства',monthlyOtherCommitmentsRubles:'дополнительные обязательства в месяц, ещё не вошедшие в расходы (0 при отсутствии)',deliveryRubles:'стоимость одной доставки',replacementRubles:'стоимость замены одной доставки',weeklyCount:'сколько доставок заменяем за неделю',weeks:'сколько недель сравниваем',taxiRubles:'расходы на такси в месяц',transitRubles:'стоимость проездного в месяц',residualTaxiRubles:'оставшиеся расходы на такси в месяц',percentA:'первый процент сокращения',percentB:'второй процент сокращения',percentC:'третий процент сокращения',reserveTargetRubles:'желаемый ежемесячный взнос в резерв',goalTargetRubles:'желаемый ежемесячный взнос на цель',fixedFeeRubles:'фиксированную комиссию (0 при отсутствии)',actualFeeRubles:'фактическую комиссию',});
Object.assign(fields,{monthlyBudgetRubles:'общую сумму на погашение в месяц',debts:'остаток, ставку и минимальный платёж по каждому долгу',through:'дату конца плана',events:'даты, направления и суммы ожидаемых платежей'});
Object.assign(fields,{taxRubles:'сумму налога',elapsedMonths:'сколько полных месяцев прошло',earlyRatePercent:'годовую ставку пересчёта при закрытии',earlyCapitalization:'есть ли капитализация при пересчёте',
 daysBefore:'дни до смены ставки',daysAfter:'дни после смены ставки',yearDays:'базу начисления в днях',cashRubles:'сумму для взноса или вклада',depositRatePercent:'ставку вклада',
 currentRentRubles:'сумму прежней аренды',newRentRubles:'сумму новой аренды'});
Object.assign(fields,{scheduleAnchors:'для каждого связанного графика название, первую дату платежа (для вклада — дату выплаты) и правило дня месяца: фиксированный день или конец месяца',planCoverage:'полнота плана: «все события указаны» или «частичный»',entries:'названия, роли, уверенность, даты, суммы и периодичность событий; явно укажите, если событий нет'});
 Object.assign(fields,{quantity:'количество бумаг',nominalRubles:'номинал одной бумаги',purchaseDate:'дату покупки YYYY-MM-DD',exitDate:'дату продажи или погашения YYYY-MM-DD',purchasePricePercent:'чистую цену покупки в % от номинала',purchaseAccruedRubles:'НКД покупки на одну бумагу',exitKind:'выход: продажа или погашение',exitPricePercent:'цену выхода в % от оставшегося номинала',exitAccruedRubles:'НКД при выходе на бумагу (при погашении 0)',entryFeesRubles:'общую комиссию покупки',exitFeesRubles:'общую комиссию выхода',coupons:'даты и суммы купонов на бумагу, периодический купонный график или «нет»',couponSchedule:'первую и последнюю даты купона, периодичность в днях или месяцах, сумму на бумагу и правило дня месяца',redemptions:'даты и суммы амортизации на бумагу или «нет»',couponTaxPercent:'условную ставку налога с купонов или «не учитывать»',capitalTaxPercent:'условную ставку налога с результата или «не учитывать»',cashflow:'вид инструмента и явно заданные условия денежных потоков',annualFeePercent:'годовую комиссию в процентах',taxYear:'налоговый год (проверены версии за 2023, 2024 и 2025 годы; для других лет нужна отдельная версия правил и лимита)',residency:'налоговое резидентство РФ за указанный год',eligibleInterestRubles:'учитываемые проценты, полученные по всем российским банкам за год, в рублях',eligibleCarryoverRubles:'подтверждённый применимый остаток превышения прошлых лет по долгосрочным вкладам (0 при отсутствии)',appliedDeductionRubles:'подтверждённый применимый к процентам вычет для 2023–2024 годов',otherAggregateBaseRubles:'прочую уже определённую соответствующую налоговую базу по правилам указанного года (для 2025 года группа п. 6 ст. 210 НК РФ без зарплаты; 0 при отсутствии)'});
Object.assign(fields,{securitiesTaxBase:'подтверждённую налоговую базу ценных бумаг или документированные доходы, допустимые расходы, переносимый убыток и вычет одной совместимой категории',withheldRubles:'сумму удержанного налога по этой базе',referencePricePercent:'базовую чистую цену в процентах оставшегося номинала',priceDropPercent:'размер падения цены в стресс-сценарии',recoveryPercent:'условное возмещение в процентах оставшегося номинала',quoteSnapshot:'снимок котировок и объёмов с датой',rating:'агентство, рейтинг и дату'});
function readReportSection(answer:Answer,index:number):ReportSection{
 const metric=answer.query!.metric;
 const statistic=answer.analysis?.statistic;
 const title=(answer.query!.filter.weekdays&&weekdayLabel(answer.query!.filter.weekdays))||
  (answer.query!.filter.kind==='purchase'?(metric==='operation_count'?'Количество покупок':'Покупки'):analyzerLexicon.find(entry=>entry.family==='metric'&&entry.key===metric)?.label??'Операции');
 const scope=(answer.query!.grouping==='account'||answer.query!.grouping==='category')&&answer.result!.points.length===1?answer.result!.points[0]!.label:null;
 const label=answer.analysis?.analysisMode==='calendar_daily_mean'?title+' · среднее за календарный день':statistic&&statistic!=='sum'?title+' · '+({mean:'среднее',median:'медиана',min:'минимум',max:'максимум'}[statistic]):title;
 const {from,through}=answer.query!.filter;
 const period=from&&through?(from===through?from:from+' — '+through):'';
 const scoped=scope?label+' · '+scope:label;
 return {index,label:period?scoped+' · '+period:scoped,answer:structuredClone(answer)};
}
export function presentNextResult(result:TurnResult,prepared:Prepared|undefined,readAnswer?:Answer,reportAnswers?:Answer[],sourceQuestion?:string,pendingCalculator?:string):Answer{
 if(result.status==='completed'){
  const out=result.outcome;
  if(out.kind==='monthly_report')return structuredClone(out.answer);
  if(out.kind==='savings_review')return {registryVersion,mode:'deterministic',text:out.review.text};
  if(out.kind==='read'){
   if(!readAnswer||!isDeepStrictEqual(readAnswer.result,out.result)||out.savingsPlan&&!isDeepStrictEqual(out.savingsPlan,savingsPlanSnapshot(readAnswer.analysis?.savings)))throw new TypeError('NEXT_RESULT_INVALID');
   return structuredClone(readAnswer);
  }
  if(out.kind==='read_report'){
   if(prepared?.kind!=='read_report'||!reportAnswers||reportAnswers.length!==prepared.queries.length||
     reportAnswers.some((part,i)=>!part.result||!isDeepStrictEqual(part.query,prepared.queries[i]?.query)))
    throw new TypeError('NEXT_RESULT_INVALID');
   const raw=reportAnswers.map(part=>part.result!);
   if(prepared.goalBudget){
    if(!prepared.recovery||out.unavailable||!isDeepStrictEqual(raw,out.results))throw new TypeError('NEXT_RESULT_INVALID');
    const env={date:prepared.recovery.date,dataRevision:prepared.dataRevision,accessRevision:prepared.accessRevision,global:{revision:prepared.recovery.globalRevision},timezone:prepared.recovery.timezone??undefined};
    const evidence=buildGoalBudget(prepared.queries,out.results,env);
    const draft=prepared.goalBudget;
    return {registryVersion,mode:'ai',text:[goalBudgetText(evidence,draft.values.incomeBasis==='gross'&&!draft.netIncome?undefined:disposableIncome(draft),draft.values.monthlyLivingRubles),draft.optimizationSelection?categoryExpenseOptimizationText(draft,evidence):expenseOptimizationText(draft,evidence),evidence.grossExpensesMinor!==undefined?goalRecurringText(reportAnswers[0]?.analysis,reportAnswers.at(-1)?.analysis):''].filter(Boolean).join('\n\n')};
   }
   const partition=partitionReadReportResults(prepared.queries,raw);
   if(!readReportResultsValid(prepared.queries,out.results,out.unavailable)||
     !isDeepStrictEqual(partition.results,out.results)||!isDeepStrictEqual(partition.unavailable,out.unavailable))throw new TypeError('NEXT_RESULT_INVALID');
   const failures=new Map(out.unavailable?.map(entry=>[entry.index,entry.code]));
   const sections:ReportSection[]=reportAnswers.map((answer,i)=>{
    const code=failures.get(i+1);
    return code?{index:i+1,label:'Раздел '+(i+1)+' · не рассчитан',error:{code,text:compositionErrorText(code)}}:readReportSection(answer,i+1);
   });
   const operation=sourceQuestion&&ledgerReportDerivation(sourceQuestion),facts=sections.flatMap(sectionFacts);
   if(failures.size)return {registryVersion,mode:'ai',text:'Выполнена часть задачи: '+out.results.length+' из '+prepared.queries.length+' разделов. Недоступные результаты не подставлены в производные расчёты; ниже указаны причины.',
    report:{version:'cashneuro-report/1',sections,facts,narrative:operation?[{kind:'limitation',text:'Связанный показатель по неполному набору выборок не рассчитан.'}]:[]}};
   const debitBridge=sourceQuestion&&ledgerDebitReconciliation(sourceQuestion);
   if(debitBridge){
    const metrics=debitBridge.kind==='without_own'?['turnover','own_transfers']:['turnover','gross_expenses','expenses','own_transfers','unresolved','turnover'];
    const normalized=reportAnswers.map(a=>{
     if(!a.query)return null;
     const f={...a.query.filter};delete f.inclusion;delete f.includeExcluded;delete f.amountFrom;delete f.amountThrough;delete f.amountBasis;
     return f;
    });
    const good=reportAnswers.length===metrics.length&&reportAnswers.every((a,i)=>{
     const q=a.query;if(!q||!a.analysis)return false;
     const f=q.filter,all=debitBridge.kind==='without_own'||i===0,net=debitBridge.kind==='expense_bridge'&&i===2;
     return q.metric===metrics[i]&&q.grouping==='none'&&q.comparison==='none'&&a.analysis?.statistic==='sum'&&
      f?.inclusion===(all?'any':'included')&&(all?f.includeExcluded===true:!f.includeExcluded)&&
      (net?f.amountFrom===undefined&&f.amountThrough===undefined&&f.amountBasis===undefined:f.amountFrom===undefined&&f.amountThrough==='-1'&&f.amountBasis==='signed_operation')&&
      a.analysis.value!==null&&isDeepStrictEqual(normalized[i],normalized[0]);
    });
    if(good){
     const values=reportAnswers.map(a=>BigInt(a.analysis!.value!)),d=values[0]!,g=values[1]!;
     const safe=debitBridge.kind==='without_own'?d>=g&&g>=0n:d>=values[5]!&&values[5]!>=g+values[3]!+values[4]!&&g>=0n&&values[3]!>=0n&&values[4]!>=0n&&g>=values[2]!;
     if(safe){
      const label=debitBridge.kind==='without_own'?'Списания без собственных переводов':'Списания, не входящие в валовые расходы';
      const left='s1.total',right='s2.total',index=sections.length+1;
      const derived=deriveReportFact({kind:'derive',label,operation:'difference',left,right:{ref:right}},index,facts);
      const money=(n:bigint)=>factDisplay(n.toString(),'money');
      const detail=debitBridge.kind==='without_own'?'Вычтены только подтверждённые собственные части переводов. Исключённые из аналитики записи включены в физический оборот.':
       'Из нерасходных списаний: собственные переводы '+money(values[3]!)+', неразобранные части '+money(values[4]!)+', исключено из аналитики '+money(d-values[5]!)+', прочие нерасходные части '+money(values[5]!-g-values[3]!-values[4]!)+'. Валовые расходы '+money(g)+', уменьшения расходов '+money(g-values[2]!)+', чистые расходы '+money(values[2]!)+'. Возвраты и компенсации уменьшают чистые расходы, а не физические списания. Прочие части могут включать погашение тела кредита и другие нейтральные движения.';
      return {registryVersion,mode:'ai',text:label+' — '+derived.display+'. '+detail+' Полнота выписок не подтверждена; это сверка сохранённых операций, а не банковского остатка.',report:{version:'cashneuro-report/1',sections:[...sections,{index,label,derived,derivation:{operation:'difference',left,right}}],facts:[...facts,derived],narrative:[]}};
     }
    }
    return {registryVersion,mode:'ai',text:'Не удалось доказать одинаковую область и непересекающиеся вклады для сверки списаний. Разницу не рассчитываю.',report:{version:'cashneuro-report/1',sections,facts,narrative:[{kind:'limitation',text:'Нужны сопоставимые подтверждённые суммы.'}]}};
   }
   function commonScope(key:'categoryIds'|'accountIds'){
    const [left,right]=reportAnswers!.map(a=>{const filter={...a.query!.filter};delete filter[key];if(key==='categoryIds')delete filter.subcategoryIds;return filter;});
    return isDeepStrictEqual(left,right);
   }
   if(operation&&sections.length===2&&reportAnswers.every(a=>a.query?.metric==='expenses'&&a.query.comparison==='none'&&a.analysis?.statistic==='sum')&&
      (operation==='ratio'&&!!reportAnswers[0]?.query?.filter.categoryIds&&!reportAnswers[1]?.query?.filter.categoryIds&&!reportAnswers[1]?.query?.filter.subcategoryIds&&!reportAnswers[1]?.query?.filter.excludedCategoryIds&&reportAnswers[1]?.query?.filter.uncategorized===undefined&&reportAnswers[1]?.query?.filter.noSubcategory===undefined&&commonScope('categoryIds')||
       operation==='difference'&&reportAnswers.every(a=>a.query?.filter.accountIds?.length===1)&&reportAnswers[0]?.query?.filter.accountIds?.[0]!==reportAnswers[1]?.query?.filter.accountIds?.[0]&&commonScope('accountIds'))){
    const left='s1.total',right='s2.total',label=operation==='ratio'?'Доля в общих расходах':'Разница между счётами';
    const denominator=facts.find(fact=>fact.ref===right)?.value;
    if(operation==='ratio'&&denominator!==undefined&&BigInt(denominator)<=0n)
     return {registryVersion,mode:'ai',text:denominator==='0'?'Доля не определяется, когда общие расходы равны нулю.':'Доля обычной структуры расходов не определяется при отрицательном чистом итоге. Проверьте возвраты и компенсации.',report:{version:'cashneuro-report/1',sections,facts,narrative:[]}};
    const derived=deriveReportFact({kind:'derive',label,operation,left,right:{ref:right}},3,facts);
    return {registryVersion,mode:'ai',text:'Расчёты по запросу.',report:{version:'cashneuro-report/1',facts:[...facts,derived],narrative:[],
     sections:[...sections,{index:3,label,derived,derivation:{operation,left,right}}]}};
   }
   return {registryVersion,mode:'ai',text:'Расчёты по запросу.',report:{version:'cashneuro-report/1',sections,facts,narrative:[]}};
  }
  if(out.kind==='composed_report'){
   if(prepared?.kind!=='composed_report'||!compositionResultsValid(prepared.sections,out.sections))
    throw new TypeError('NEXT_RESULT_INVALID');
   const verifiedExecution=exactExecutedOutcome(prepared,out);
   const expectedReads=out.sections.filter(section=>section.kind==='read').length;
   if((reportAnswers?.length??0)!==expectedReads)throw new TypeError('NEXT_RESULT_INVALID');
   const sections:ReportSection[]=[],boundFacts:Fact[]=[],specialFacts:Fact[]=[],narrative:NonNullable<Answer['report']>['narrative']=[];
   let readIndex=0;
   const displayIndexes:number[]=[];
   for(const [i,result] of out.sections.entries()){
    const expected=prepared.sections[i]!;
    if(result.key!==expected.key)throw new TypeError('NEXT_RESULT_INVALID');
    displayIndexes.push(sections.length+1);
    if(result.kind==='error'){
     sections.push({index:sections.length+1,label:(prepared.alternatives?'Вариант ':'Раздел ')+(i+1)+' · не рассчитан',error:{code:result.code,text:compositionErrorText(result.code)}});continue;
    }
    if(result.kind!==expected.kind)throw new TypeError('NEXT_RESULT_INVALID');
    if(result.kind==='explanation'){
     sections.push({index:sections.length+1,label:'Раздел '+(i+1)+' · Пояснение'});
     narrative.push({kind:'explanation',text:'Раздел '+displayIndexes[i]+'. '+result.text});
    }else if(result.kind==='refund_cohort'){
     specialFacts.push(...cohortRefundFacts(result.result,sections.length+1));
     sections.push({index:sections.length+1,label:'Раздел '+(i+1)+' · Возвраты по когорте покупок'});
     narrative.push({kind:'explanation',text:'Раздел '+displayIndexes[i]+'. '+result.result.text});
     if(result.result.cohort&&prepared.sections.some(section=>section.kind==='bound_calculation'&&section.bindings.some(binding=>binding.step===result.key&&binding.fact==='cohort_refund_share')))
      narrative.push({kind:'limitation',text:'Доля возвратов, переданная в расчёт, округлена до 0,01 процентного пункта.'});
    }else if(result.kind==='specialized_read'){
     if(expected.kind!=='specialized_read')throw new TypeError('NEXT_RESULT_INVALID');
     specialFacts.push(...specializedFacts(expected.request.mode,result.result,sections.length+1));
     sections.push({index:sections.length+1,label:'Раздел '+(i+1)+' · Аналитика'});
     narrative.push({kind:'explanation',text:'Раздел '+displayIndexes[i]+'. '+result.result.text});
    }else if(result.kind==='public_bank_scenario'){
     sections.push({index:sections.length+1,label:'Раздел '+(i+1)+' · Расчёт по публичному тарифу',...(result.sources?{sources:structuredClone(result.sources)}:{}),
      ...(result.application.kind==='calculation'?{calculation:structuredClone(result.application.result)}:{})});
     narrative.push({kind:result.application.kind==='calculation'?'explanation':'limitation',text:'Раздел '+displayIndexes[i]+'. '+publicBankApplicationText(result.application)});
    }else if(result.kind==='contract_terms'){
     specialFacts.push(contractTermsFact(sections.length+1));
     sections.push({index:sections.length+1,label:'Раздел '+(i+1)+' · Условия договора'});
     const used=prepared.sections.some(section=>(section.kind==='bound_calculation'||section.kind==='bound_loan')&&section.bindings.some(binding=>binding.step===result.key&&binding.field==='contract'));
     narrative.push({kind:'explanation',text:'Раздел '+displayIndexes[i]+'. Условия проверены по фрагментам запроса.'+(used?' Они использованы в зависимом расчёте.':'')});
    }else if(result.kind==='goal'){
     if(expected.kind!=='goal'||!('metrics'in result.result))throw new TypeError('NEXT_RESULT_INVALID');
     const resolved=resolveGoalCompositionInput(expected,prepared.sections.slice(0,i),out.sections.slice(0,i));
     if(!isDeepStrictEqual(resolved.execution,result.execution)||!isDeepStrictEqual(resolved.draft,result.draft)||!isDeepStrictEqual(resolved.facts,result.facts)||
      !isDeepStrictEqual(result.result.input,resolved.execution.input))throw new TypeError('NEXT_RESULT_INVALID');
     const value=result.execution.monthlyAvailableMinor,ref='s'+displayIndexes[i]+'.goal_monthly_capacity';
     if(value!==null)specialFacts.push({ref,label:'Расчётная сумма для накоплений в месяц',value,unit:'money',display:factDisplay(value,'money'),flow:true,flowRole:'monthly_rate',periodMonths:1});
     for(const fact of result.facts){
      const sourceIndex=Number(/^s(\d+)\./u.exec(fact.ref)?.[1])-1;
      if(!displayIndexes[sourceIndex])throw new TypeError('NEXT_RESULT_INVALID');
      boundFacts.push({...fact,ref:fact.ref.replace(/^s\d+\./u,'s'+displayIndexes[sourceIndex]+'.')});
     }
     sections.push({index:sections.length+1,label:'Раздел '+(i+1)+' · Финансовая цель',calculation:structuredClone(result.result)});
     narrative.push({kind:'explanation',text:'Раздел '+displayIndexes[i]+'. '+goalResultText(result.draft,result.execution,result.result)});
    }else if(result.kind==='monthly_report'){
     specialFacts.push(...specialReportFacts(result,sections.length+1));
     if(!result.answer.report)throw new TypeError('NEXT_RESULT_INVALID');
     for(const part of result.answer.report.sections)sections.push({...structuredClone(part),index:sections.length+1,label:'Раздел '+(i+1)+' · '+part.label});
     narrative.push({kind:'explanation',text:'Раздел '+(i+1)+'. '+result.answer.text});
    }else if(result.kind==='savings_review'){
     specialFacts.push(...specialReportFacts(result,sections.length+1));
     sections.push({index:sections.length+1,label:'Раздел '+(i+1)+' · Проверка экономии'});
     narrative.push({kind:'explanation',text:'Раздел '+(i+1)+'. '+result.review.text});
    }else if(result.kind==='read'){
     const answer=reportAnswers?.[readIndex++];
     if(expected.kind!=='read'||!answer?.query||!isDeepStrictEqual(answer.result,result.result)||result.savingsPlan!==undefined&&!isDeepStrictEqual(result.savingsPlan,savingsPlanSnapshot(answer.analysis?.savings))||compositionReadError(answer.query,result.result))throw new TypeError('NEXT_RESULT_INVALID');
     const resolved=expected.bindings?.length?resolveBoundRead(expected,prepared.sections.slice(0,i),out.sections.slice(0,i)):undefined;
     if(!isDeepStrictEqual(answer.query,resolved?.query??expected.query)||!isDeepStrictEqual(result.query,resolved?.query)||!isDeepStrictEqual(result.facts,resolved?.facts))throw new TypeError('NEXT_RESULT_INVALID');
     if(resolved)for(const [j,fact] of resolved.facts.entries()){
      const binding=expected.bindings![j]!,sourceIndex=prepared.sections.findIndex(section=>section.key===binding.step),displayIndex=displayIndexes[sourceIndex]!;
      boundFacts.push({...fact,ref:fact.ref.replace(/^s\d+\./u,'s'+displayIndex+'.')});
      const operator=binding.field==='amountAtLeast'?'≥':binding.field==='amountAtMost'?'≤':binding.field==='amountAbove'?'>':'<';
      narrative.push({kind:'explanation',text:'Раздел '+displayIndexes[i]+' использует абсолютную сумму операции '+operator+' '+fact.display+' из раздела '+displayIndex+'.'});
     }
     const displayed=readReportSection(answer,sections.length+1);sections.push({...displayed,label:'Раздел '+(i+1)+' · '+displayed.label});
    }else if(result.kind==='calculation'){
     sections.push({index:sections.length+1,label:(prepared.alternatives?'Вариант ':'Раздел ')+(i+1)+' · Расчёт',calculation:structuredClone(result.result)});
    }else if(result.kind==='bound_calculation'||result.kind==='bound_loan'){
     if(expected.kind!=='bound_calculation'&&expected.kind!=='bound_loan')throw new TypeError('NEXT_RESULT_INVALID');
     if(!verifiedExecution){
      const resolved=expected.kind==='bound_loan'?resolveBoundLoanInput(expected,prepared.sections.slice(0,i),out.sections.slice(0,i)):
       resolveBoundCompositionInput(expected,prepared.sections.slice(0,i),out.sections.slice(0,i));
      if(!isDeepStrictEqual(resolved.input,result.result.input)||!isDeepStrictEqual(resolved.facts,result.facts))throw new TypeError('NEXT_RESULT_INVALID');
     }
     for(const [j,fact]of result.facts.entries()){
      const binding=expected.bindings[j]!;
      const sourceIndex=prepared.sections.findIndex(section=>section.key===binding.step)+1;
      const displayIndex=displayIndexes[sourceIndex-1]!;
      boundFacts.push({...fact,ref:fact.ref.replace(/^s\d+\./u,'s'+displayIndex+'.')});
      const interval=fact.flowRole==='daily_rate'?' в день':fact.flowRole==='monthly_rate'||fact.flowRole===undefined&&fact.periodMonths===1?' в месяц':'';
      narrative.push({kind:'explanation',text:'Расчёт '+displayIndexes[i]+' использует раздел '+displayIndex+': '+fact.label+' — '+fact.display+interval+'.'});
     }
     if(expected.bindings.some(b=>b.fact==='deposit_maturity'&&!expected.bindings.some(o=>o.step===b.step&&o.fact==='deposit_opening')))narrative.push({kind:'limitation',text:'Выплата вклада предполагает, что первоначальный капитал уже находится вне начальных ликвидных средств. Если вклад открывается в периоде плана, необходимо учесть отдельный отток первоначального взноса.'});
     sections.push({index:sections.length+1,label:'Раздел '+(i+1)+' · Расчёт по предыдущим результатам',calculation:structuredClone(result.result)});
    }else{
     if(expected.kind!=='loan'||result.results.length!==expected.inputs.length)throw new TypeError('NEXT_RESULT_INVALID');
     for(const calculation of result.results)sections.push({index:sections.length+1,
      label:(prepared.alternatives?'Вариант ':'Раздел ')+(i+1)+' · Кредит · '+(calculation.input.payment==='annuity'?'Аннуитет':'Дифференцированный платёж'),calculation:structuredClone(calculation)});
    }
   }
   const facts=[...sections.flatMap(sectionFacts),...specialFacts];
   for(const fact of boundFacts){
    const existing=facts.find(entry=>entry.ref===fact.ref);
    if(existing&&(existing.unit!==fact.unit||existing.value!==fact.value))throw new TypeError('NEXT_RESULT_INVALID');
    if(!existing)facts.push(structuredClone(fact));
    else if(fact.flowRole){existing.flowRole=fact.flowRole;if(fact.flow)existing.flow=true;if(fact.periodMonths!==undefined)existing.periodMonths=fact.periodMonths;if(fact.monthlyFlowEvidence)existing.monthlyFlowEvidence=structuredClone(fact.monthlyFlowEvidence);}
   }
   const flowEvidence=[...new Map(boundFacts.flatMap(f=>f.monthlyFlowEvidence??[]).map(e=>[JSON.stringify(e),e])).values()];
   for(const e of flowEvidence)narrative.push({kind:'limitation',text:'Среднемесячная сумма по сохранённым операциям за '+e.from+' — '+e.through+': '+e.observedMonths+' из '+e.months+' месяцев с наблюдениями. '+(e.status==='reconciled'?'Заявленные интервалы известных счетов сверены. Месяцы без операций учтены как ноль только при сверенном покрытии.':'Покрытие выписками '+(e.status==='partial'?'частичное':'не подтверждено')+'; расчёт и все зависящие от него суммы — условный сценарий, а не подтверждённый бюджет.')+' Не подтверждаются неучтённые счета, наличные и будущие обязательства.'});
   const failed=out.sections.filter(compositionResultIssue).length;
   if(prepared.alternatives&&prepared.scenarioCriterion){
    const results=out.sections.map(s=>s.kind==='calculation'?s.result:s.kind==='loan'&&s.results.length===1?s.results[0]!:null);
    const selection=prepared.scenarioCriterion;
    const multi=Array.isArray(selection)?compareScenarioObjectives(results,selection):null;
    const comparisons=multi?multi.criteria.map(c=>c.comparison):[compareScenarioResults(results,selection as import('../../../packages/analyzer/src/next/fresh-scenarios.ts').ScenarioCriterion)];
    for(const comparison of comparisons){
     if(comparison.kind==='incomparable')narrative.push({kind:'limitation',text:comparison.reason});
     else {
      const display=(v:string)=>comparison.unit==='money'?factDisplay(v,'money'):v+' мес.';
      narrative.push({kind:'conclusion',text:'Критерий: '+comparison.label+'. '+comparison.values.map((v,i)=>'Вариант '+(i+1)+' — '+display(v)).join('; ')+'. '+(comparison.winners.length===comparison.values.length?'Все варианты равны.':'Лучшее значение по этому критерию: '+comparison.winners.map(i=>'вариант '+i).join(', ')+'. Разница между крайними значениями — '+display(comparison.spread)+'.')});
      narrative.push({kind:'limitation',text:comparison.limitation});
     }
    }
    if(multi){
     if(multi.frontier)narrative.push({kind:'conclusion',text:'Варианты, не уступающие другим по совокупности выбранных критериев: '+multi.frontier.join(', ')+'. '+(multi.dominated.length?multi.dominated.map(d=>'Вариант '+d.variant+' уступает вариантам '+d.by.join(', ')).join('; ')+'.':'Ни один вариант не доказанно хуже другого по совокупности критериев.')});
     narrative.push({kind:'limitation',text:multi.limitation});
    }
   }
   return {registryVersion,mode:'ai',text:prepared.alternatives?(prepared.scenarioCollection?.kind==='append'?'Добавлен новый вариант. ':prepared.scenarioCollection?.kind==='remove'?'Исключены варианты исходного сравнения: '+prepared.scenarioCollection.removed?.join(', ')+'. Оставшиеся варианты пронумерованы заново. ':prepared.scenarioCollection?.kind==='restore'?'Восстановлено сохранённое сравнение с повторным расчётом. ':'')+(failed?'Рассчитано вариантов: '+(out.sections.length-failed)+' из '+out.sections.length+'. Недоступные варианты не заменены нулём.':'Все варианты рассчитаны по своим условиям.')+(prepared.scenarioCriterion?' Сопоставимость и результат по выбранному критерию указаны ниже.':' Общий победитель не определяется автоматически: сравните одинаковые показатели с учётом суммы, срока и условий.')+' Для продолжения укажите номер варианта.':failed?'Выполнена часть задачи: '+(out.sections.length-failed)+' из '+out.sections.length+' разделов. Недоступные результаты не подставлены в зависимые расчёты; ниже указаны причины.':boundFacts.length?'Расчёты выполнены с использованием проверенных результатов предыдущих разделов.':out.sections.some(section=>section.kind==='explanation')?'Расчёты и пояснения по запросу.':'Независимые части задачи рассчитаны отдельно.',report:{version:'cashneuro-report/1',sections,facts,narrative}};
  }
  if(out.kind==='source'){
   if(out.publicBank){
    const bank=prepared?.kind==='source'?prepared.publicBank:undefined;
    if(!bank||!isDeepStrictEqual(applyPublicBankScenario(bank.scenario,out.result,bank.date),out.publicBank))throw new TypeError('NEXT_RESULT_INVALID');
    return {registryVersion,mode:out.publicBank.kind==='missing'?'clarification':'ai',text:publicBankApplicationText(out.publicBank),sources:structuredClone(out.result),
     ...(out.publicBank.kind==='calculation'?{calculation:structuredClone(out.publicBank.result)}:{})};
   }
   if(out.application){
    const gm=prepared?.kind==='source'?prepared.goalMarket:undefined;
    const draft=gm&&prepared?.kind==='source'&&prepared.request.kind==='market_reference'?applyGoalMarket(gm.draft,prepared.request,out.result,gm.selection,gm.date):null;
    if(!draft||!draft.related||(!draft.related.rateSource&&!draft.related.nisSource))throw new TypeError('NEXT_RESULT_INVALID');
    const plan=relatedPlan(draft,gm!.date);
    if(out.application.kind==='missing'&&'missing' in plan)return {registryVersion,mode:'ai',text:(gm?.selection==='nis'&&draft.related.nisSource?nisEvidenceText(draft.related.nisSource):draft.related.rateSource?goalMarketEvidenceText(draft.related.rateSource):'')+' '+plan.message,sources:structuredClone(out.result)};
    if('missing' in plan||out.application.kind==='missing'||plan.kind!==out.application.kind||out.application.results.length!==plan.inputs.length||out.application.results.some((r,i)=>!isDeepStrictEqual(r.input,plan.inputs[i])))throw new TypeError('NEXT_RESULT_INVALID');
    const sections=out.application.results.map((calculation,i)=>({index:i+1,label:plan.kind==='loan'?relatedLoanLabel(i,plan.inputs.length,plan.inputs[i]!.payment):plan.scenarios[i]!,calculation:structuredClone(calculation)}));
    return {registryVersion,mode:'ai',text:relatedText({kind:draft.related.kind,draft},out.application.results),sources:structuredClone(out.result),report:{version:'cashneuro-report/1',sections,facts:sections.flatMap(sectionFacts),narrative:[]}};
   }
   if(out.result.request.kind==='bank_offers'){
    const all=out.result.sources,confirmed=all.filter(s=>s.facts.some(f=>f.label==='Проверенный заголовок продукта')).length;
    return {registryVersion,mode:'ai',text:'Публичные страницы выбранных банков: подтверждено '+confirmed+' из '+all.length+'. '+(confirmed===0?'Не удалось получить подтверждённые условия; ниже официальные ссылки для самостоятельной проверки.':'Ниже — извлечённые числа только там, где их удалось однозначно подтвердить, и ссылки на полные условия.')+' Рекламный максимум вклада, номинальная ставка и ПСК не являются персональным предложением; без общего срока, суммы и остальных условий рейтинг и расчёт выгоды не строю. Для сценарного расчёта задайте конкретные согласованные параметры.',sources:structuredClone(out.result)};
   }
   const product=out.result.request.kind==='market_reference'?out.result.request.product:null;
   const text=product==='mortgage_family'?'Средневзвешенная ставка по программе не подтверждена. Ниже — датированная шкала условий для приобретения жилья, а не средняя ставка. Для выбора условной ставки уточните число детей, возраст младшего на дату договора, регион, вид жилья и срок. Право на льготу и текущие банковские условия нужно подтвердить отдельно. При сроке свыше 15 лет отдельно задайте ставку после льготного периода.':product==='nis_contribution'?'Опубликованный ежегодный взнос НИС и его условный месячный эквивалент. Это не остаток вашего счёта и не подтверждение размера платежа по кредиту.':product==='mortgage_military'||product==='mortgage_military_family'?'Официальная справка о программе. Сопоставимая средневзвешенная ставка не подтверждена. Укажите ставку выбранного вами договора для условного расчёта; размер взноса НИС сам по себе не определяет ставку кредита.':product==='deposit'?'Исторические средневзвешенные ставки из официальной статистики. Для условного расчёта напишите «возьми среднюю ставку до года» или «возьми среднюю ставку свыше года», в зависимости от срока размещения. Это не персональные условия банка.':product==='mortgage_market'||product==='retail_credit'?'Исторические рыночные ориентиры из официальной статистики. Это не персональные условия банка. Для условного расчёта укажите выбранную ставку; ранее заданные условия сохранены.':product?'Средневзвешенная ставка по выбранной программе не подтверждена. Рыночную ставку вместо неё не подставляю. Указана проверенная страница источника, не индивидуальные условия кредита.':'Данные и справка из официального источника.';
   return {registryVersion,mode:'ai',text,sources:structuredClone(out.result)};
  }
  if(out.kind==='proposal'){
   if(prepared?.kind!=='proposal')throw new TypeError('NEXT_RESULT_INVALID');
   return {registryVersion,mode:'ai',text:'Проверьте последствия и подтвердите изменение.',proposal:structuredClone(out.proposal)};
  }
  if(out.kind==='budgets'){
   if(prepared?.kind!=='budgets')throw new TypeError('NEXT_RESULT_INVALID');
   const view=prepared.request.view,label={actual:'Бюджеты',exceeded:'Превышенные бюджеты',forecast:'Оценка расходов до конца периода',weekly:'Недельный ориентир'}[view];
   const section={index:1,label,budgets:structuredClone(out.result)};
   const risk=out.result.items.filter(item=>BigInt(item.projection?.overMinor??'0')>0n);
   const estimated=out.result.items.some(item=>item.projection);
   const text=view==='forecast'&&risk.length?'При текущем темпе превышение возможно по бюджетам: '+risk.map(b=>b.name).join(', ')+'.':
    view==='forecast'&&estimated?'При сохранении наблюдаемого темпа расчёт не показывает превышения; это не подтверждает, что лимита точно хватит.':
    view==='forecast'?'Для оценки нужны активный лимит и операции за прошедшие дни периода.':
    view==='exceeded'&&!out.result.items.length?'По этим условиям превышенных бюджетов нет.':'Расчёт по сохранённым бюджетам.';
   const quality=out.result.items.filter(i=>i.scenarioQuality),uncertain=quality.filter(i=>i.scenarioQuality!.status!=='reconciled'),historical=quality.filter(i=>i.scenarioQuality!.historical),seasonal=quality.filter(i=>i.scenarioQuality!.seasonal);
   const actualFacts=view==='actual'&&out.result.items.length===1?out.result.items.flatMap(item=>{
    const i=item.indicator;if(!i)return ['Для выбранного бюджета нет подтверждённого лимита или его настройка требует уточнения.'];
    const facts='По бюджету «'+item.name+'» за '+item.period.from+' — '+item.period.through+': учтено '+factDisplay(i.usedMinor,'money')+', лимит '+factDisplay(i.limitMinor,'money')+'.';
    const balance=i.exceeded?'Превышение лимита — '+factDisplay(i.overMinor,'money')+'.':'Остаток лимита — '+factDisplay(i.remainingMinor,'money')+'.';
    return [facts+' '+balance+' Это факт по сохранённым операциям, не остаток денег на счёте.'];
   }):[];
   const extra=[...actualFacts,uncertain.length?'Неполное или неизвестное покрытие: '+uncertain.map(i=>i.name).slice(0,12).join(', ')+'. Ориентиры не являются подтверждённым свободным остатком.':'',
    ...historical.slice(0,8).map(i=>{const h=i.scenarioQuality!.historical!;const money=(v:string)=>{const n=BigInt(v);return (n/100n).toLocaleString('ru-RU')+','+(n%100n).toString().padStart(2,'0')+' ₽';};return i.name+': исторический стресс-сценарий '+money(h.stressMinor)+(BigInt(h.overMinor)>0n?', превышение '+money(h.overMinor):', в пределах заданного лимита')+'.';}),
    ...seasonal.slice(0,8).map(i=>{const s=i.scenarioQuality!.seasonal!;return i.name+': сезонный ориентир по трём аналогичным периодам прошлых лет '+factDisplay(s.typicalScenarioMinor,'money')+', стресс '+factDisplay(s.stressMinor,'money')+(BigInt(s.overMinor)>0n?', превышение '+factDisplay(s.overMinor,'money'):', в пределах заданного лимита')+'. Это условный сценарий, не гарантия будущих расходов.';})].filter(Boolean).join('\n\n');
   return {registryVersion,mode:'ai',text:[text,extra].filter(Boolean).join('\n\n'),report:{version:'cashneuro-report/1',sections:[section],facts:sectionFacts(section),narrative:[]}};
  }
  if(out.kind==='deposit_comparison'){
   if(prepared?.kind!=='deposit_comparison')throw new TypeError('NEXT_RESULT_INVALID');
   const metric=prepared.criterion==='value'?'сумма к концу срока':'проценты за срок';
   const text=prepared.capitalizationVariants?'Сравнение процентов по одному вкладу. Сумма, ставка, срок и пополнения одинаковые.':
    'Сравнение вкладов по показателю «'+metric+'». '+(prepared.differentTerms?'Итоги рассчитаны к окончанию каждого срока. Сроки разные, поэтому общая сумма процентов сама по себе не показывает, какой вариант лучше.':out.winnerIndexes.length===out.results.length?
    'У вариантов одинаковый результат.':(prepared.objective==='max'?'Наибольшее':'Наименьшее')+' значение — '+out.winnerIndexes.map(i=>'вариант '+(i+1)).join(', ')+'.');
   const sections=out.results.map((calculation,i)=>({index:i+1,label:prepared.capitalizationVariants?
    (calculation.input.capitalization?'С капитализацией':'Без капитализации'):
    'Вклад '+(i+1)+(prepared.differentTerms?' · '+calculation.input.months+' мес.':''),calculation:structuredClone(calculation)}));
   const delta=out.valuesMinor.reduce((n,v)=>BigInt(v)>n?BigInt(v):n,BigInt(out.valuesMinor[0]!))-
    out.valuesMinor.reduce((n,v)=>BigInt(v)<n?BigInt(v):n,BigInt(out.valuesMinor[0]!));
   return {registryVersion,mode:'ai',text:text+' Разница: '+factDisplay(delta.toString(),'money')+'.',report:{version:'cashneuro-report/1',sections,facts:sections.flatMap(sectionFacts),
    narrative:[{kind:'conclusion',text:'Разница между максимальным и минимальным результатом — '+factDisplay(delta.toString(),'money')+'.'}]}};
  }
  if(out.kind==='calculation_comparison'){
   if(prepared?.kind==='calculation_comparison'&&prepared.goalRelated){
    if(out.results.length!==prepared.inputs.length||out.results.some((r,i)=>!isDeepStrictEqual(r.input,prepared.inputs[i])))throw new TypeError('NEXT_RESULT_INVALID');
    const sections=out.results.map((calculation,i)=>({index:i+1,label:prepared.scenarios[i]!,calculation:structuredClone(calculation)}));
    return {registryVersion,mode:'ai',text:relatedText(prepared.goalRelated,out.results),report:{version:'cashneuro-report/1',sections,facts:sections.flatMap(sectionFacts),narrative:[]}};
   }
   const sections=out.results.map((calculation,i)=>({index:i+1,label:'Вариант '+(i+1),calculation:structuredClone(calculation)}));
   const [first,second]=out.results;
   const totals=out.results.length===2&&first?.kind==='secured_loan'&&second?.kind==='secured_loan'&&first.input.kind==='secured_loan'&&second.input.kind==='secured_loan'&&first.input.priceRubles===second.input.priceRubles&&first.input.months===second.input.months?
    [financialMetric(first,'total_cost')??undefined,financialMetric(second,'total_cost')??undefined]:[];
   const difference=totals[0]!==undefined&&totals[1]!==undefined?BigInt(totals[1])-BigInt(totals[0]):null;
   const narrative=difference===null?[]:[{kind:'conclusion' as const,text:difference===0n?'Полная стоимость обоих вариантов одинакова.':
    'Вариант '+(difference>0n?'1':'2')+' дешевле по полной сумме выплат на '+factDisplay((difference>0n?difference:-difference).toString(),'money')+'.'}];
   return {registryVersion,mode:'ai',text:'Показатели рассчитаны отдельно для условий каждого варианта. Разные суммы, сроки и ограничения не дают автоматически выбрать лучший вариант. Укажите номер варианта, чтобы продолжить расчёт.',report:{version:'cashneuro-report/1',sections,facts:sections.flatMap(sectionFacts),narrative}};
  }
  if(out.kind==='calculation')return {registryVersion,mode:'ai',text:prepared?.kind==='calculation'&&prepared.goal&&'metrics' in out.result?goalResultText(prepared.goal.draft,prepared.goal.execution,out.result):calculatorText(out.result),calculation:structuredClone(out.result)};
  if(!prepared||prepared.kind==='read'||!out.results.length)throw new TypeError('NEXT_RESULT_INVALID');
  const text=out.kind==='loan'?(prepared.kind==='loan'&&prepared.goalRelated?relatedText(prepared.goalRelated,out.results):'Расчёт кредита по указанным условиям.'):
   (out.winnerIndexes.length===out.results.length?'По выбранному показателю варианты равны.':
    (prepared.kind==='loan_comparison'&&prepared.objective==='max'?'Наибольшее':'Наименьшее')+' значение показателя «'+
    (prepared.kind==='loan_comparison'?{interest:'проценты за весь срок',total_paid:'всего выплат',payment:'первый платёж'}[prepared.criterion]:'проценты')+'» — '+out.winnerIndexes.map(i=>'вариант '+(i+1)).join(', ')+'.')+
    ' Сравниваются только выбранные варианты; точные суммы приведены ниже.'+
    (prepared.kind==='loan_comparison'&&prepared.presentation.detail==='detailed'?' Для сравнения полной стоимости по договорам дополнительно нужны комиссии, страховка и другие обязательные платежи.':'');
  if(out.results.length===1)return {registryVersion,mode:'ai',text,calculation:structuredClone(out.results[0]!)};
  const sections=out.results.map((calculation,i)=>{
   const payment=calculation.input.payment==='annuity'?'аннуитетный':'дифференцированный';
   const strategy=uniformPrepaymentStrategy(calculation.input);
   const strategyLabel=strategy==='reduce_term'?' · уменьшение срока':strategy==='reduce_payment'?' · уменьшение платежа':'';
   return {index:i+1,label:prepared.kind==='loan'&&prepared.goalRelated&&out.results.length===4?relatedLoanLabel(i,out.results.length,calculation.input.payment):'Вариант '+(i+1)+' · '+payment+strategyLabel,calculation:structuredClone(calculation)};
  });
  if(out.kind==='loan'&&sections.length===2&&sourceQuestion&&asksForLoanOverpaymentDifference(sourceQuestion)){
   const operation='difference',left='s1.interest',right='s2.interest',label='Разница в переплате';
   const facts=sections.flatMap(sectionFacts);
   const derived=deriveReportFact({kind:'derive',label,operation,left,right:{ref:right}},3,facts);
   return {registryVersion,mode:'ai',text,report:{version:'cashneuro-report/1',facts:[...facts,derived],narrative:[],
    sections:[...sections,{index:3,label,derived,derivation:{operation,left,right}}]}};
  }
  const values=out.kind==='loan_comparison'?out.valuesMinor.map(BigInt):[];
  const spread=values.length>=2?values.reduce((a,b)=>a>b?a:b)-values.reduce((a,b)=>a<b?a:b):null;
  return {registryVersion,mode:'ai',text:spread===null?text:text+' Разница: '+factDisplay(spread.toString(),'money')+'.',report:{version:'cashneuro-report/1',facts:[],narrative:[],sections}};
 }
 if(result.status==='waiting'&&result.preparation.status==='waiting'){
  const {composition,missing,code,goalMessage}=result.preparation;
  if(goalMessage)return unavailable(goalMessage,code,true);
  if(composition&&'action'in composition&&composition.action==='goal'){
   const goalFields:Record<string,string>={targetRubles:'сколько всего нужно накопить',initialRubles:'сколько уже накоплено',monthlyIncomeRubles:'доход в месяц',monthlyLivingRubles:'сумма на жизнь в месяц',goal_net_income:'доход на руки',goal_budget_choice:'какое условие бюджета или срока можно изменить',goal_terms_role:'к чему относятся ставка и срок',goal_terms_amount:'что означает указанная сумма'};
   return unavailable('Для финансовой цели в разделе '+composition.step+' уточните, '+missing.map(field=>goalFields[field]??'какое условие нужно применить').join(', ')+'. Остальные условия и связи сохранены.',code,true);
  }
  if(code==='TASK_LOAN_INTEREST_TREATMENT_REQUIRED')return unavailable(interestTreatmentMessage+' Остальные условия сохранены.',code,true);
  const calculator=composition&&'calculator' in composition?composition.calculator:pendingCalculator;
  if(calculator==='salary_allocation'&&missing.length===5)return unavailable('Укажите чистый ежемесячный доход, обязательные расходы, желаемые взносы в резерв и на цель, а также сумму на отдых. Без сумм не назначаю произвольные доли. Условия сохраняются в расчётном черновике.',code,true);
  if(calculator==='financial_expression'&&missing.includes('calculation_conditions'))return unavailable('Проверьте формулу, значения, совместимость единиц и знаменатель. Безразмерный процент не заменяет денежную величину или срок. Исходные условия сохранены.',code,true);
  if(calculator==='financial_expression'&&missing.includes('formulaExpression'))return unavailable('Определение вашего показателя не задано. Укажите смысл и формулу, например отношение накоплений к обязательным месячным расходам, или формула A / B; переменные A (накопления, рубли) | B (расходы, рублей в месяц). Не назначаю произвольное определение.',code,true);
  if(calculator==='custom_formula_duration'&&missing.includes('calculation_conditions'))return unavailable('Нужны положительные обязательные расходы в месяц: деление на ноль не определено. Результат имеет размерность месяцев, не процентов.',code,true);
  if(calculator==='fee_tariff_bounded'&&missing.includes('calculation_conditions'))return unavailable('Проверьте условия тарифа: максимум не может быть меньше минимума, а сумма и комиссии должны быть неотрицательными. Остальные условия сохранены.',code,true);
  if((calculator==='custom_formula_money'||calculator==='custom_formula_count')&&missing.includes('calculation_conditions'))return unavailable('Проверьте определение и значения A и B. Деление на ноль: результат не определён; ноль или бесконечность не подставляю. Укажите исправленное условие. Остальные параметры сохранены.',code,true);
  const metadata=calculator?decisionMetadata(calculator):undefined;
  // Preserve domain-specific clarification constraints (notably supported tax years).
  // New typed decisions have calculator-specific roles; the historical
  // generic label for baseRubles must not hide a missing operation amount.
  const domainFirst=isExtendedDecisionKind(calculator)||calculator==='financial_expression';
  const label=missing.map(f=>metadata?.fields[f]?.[0]??(domainFirst&&calculator?calculatorFieldLabel(calculator,f):undefined)??fields[f]??(calculator?calculatorFieldLabel(calculator,f):undefined)??'условие расчёта').join(', ');
  return unavailable(composition?'Для раздела '+composition.step+' из '+composition.count+' уточните: '+label+'. Остальные условия и связи сохранены. Расчёт начнётся после заполнения недостающих данных.':'Для расчёта уточните: '+label+'.',code,true);
 }
 if(result.status==='explanation'&&result.preparation.status==='explanation'){
  const p=result.preparation;
  if(p.subject.kind==='concept'){const local=nextInformationText(p.subject.question)??reviewedLiquidityExplanation(sourceQuestion??p.subject.question);if(local)return {registryVersion,mode:'ai',text:local};}
  if(p.subject.kind==='result'&&p.detail==='detailed'){
   const h=p.historical;
   if(h?.kind==='loan'){
    const sections=h.results.map((calculation,i)=>({index:i+1,label:calculation.input.payment==='annuity'?'Аннуитет':'Дифференцированный платёж',calculation}));
    const input=h.results.map(r=>'Сумма '+factDisplay(r.principalMinor,'money')+', начальная ставка '+r.input.annualRatePercent.replace('.',',')+'% годовых, срок '+r.input.months+' мес.').join(' ');
    return {registryVersion,mode:'ai',text:input+' За месяц проценты равны остатку долга × годовая ставка / 12. Для аннуитета без изменения условий платёж равен сумме долга × r / (1 − (1 + r)⁻ⁿ), где r — месячная ставка долей, n — число платежей. При нулевой ставке платёж равен сумме долга / n. Для дифференцированного графика платёж равен части основного долга плюс проценты. Досрочные взносы и изменения ставки видны в сохранённом графике.',report:{version:'cashneuro-report/1',sections,facts:[],narrative:[]}};
   }
   if(h?.kind==='calculation'&&h.result.kind==='deposit'){
    const {input,result}=h;
    return {registryVersion,mode:'ai',text:'Начальная сумма '+String(input.principalRubles)+' ₽, ставка '+String(input.annualRatePercent)+'% годовых, срок '+String(input.months)+' мес. Проценты за месяц равны базе × годовая ставка / 12. Пополнение учитывается после начисления. База при капитализации включает уже начисленные проценты.',calculation:structuredClone(result)};
   }
   if(h?.kind==='read'){
    const {metric,filter}=h.node.query;
    const label=analyzerLexicon.find(entry=>entry.family==='metric'&&entry.key===metric)?.label??metric;
    const period=filter.from&&filter.through?' Период '+filter.from+' — '+filter.through+'.':'';
    return {registryVersion,mode:'ai',text:label+'. '+h.result.analysis+period+' В расчёт вошло '+h.result.operationCount+' операций по сохранённому фильтру.'};
   }
  }
  if(p.subject.kind==='result'&&p.historical?.kind==='calculation'){
   const calculation=structuredClone(p.historical.result);
   const text=calculation.input.kind==='card_grace'?'По сохранённым условиям льготный период заканчивается '+calculation.input.graceThrough+'. '+calculatorText(calculation):
    'Это сохранённый расчёт по указанным тогда условиям. '+calculatorText(calculation);
   return {registryVersion,mode:'ai',text,calculation};
  }
  if(p.subject.kind==='result'&&p.historical?.kind==='loan')return {registryVersion,mode:'ai',text:'Это сохранённый расчёт по условиям того вопроса. '+p.historical.results.map((r,i)=>'Вариант '+(i+1)+': срок '+r.months+' мес., проценты за весь срок '+factDisplay(r.interestMinor,'money')+', всего выплат '+factDisplay(r.totalPaidMinor,'money')+'.').join(' ')};
  if(p.subject.kind==='result'&&p.historical?.kind==='read')return {registryVersion,mode:'ai',text:'Это сохранённый результат по выбранным тогда условиям. '+p.historical.result.analysis+' При новом расчёте используются актуальные операции.'};
  if(p.subject.kind==='result'&&p.historical?.kind==='composed_report')return {registryVersion,mode:'ai',text:'В сохранённом отчёте '+p.historical.count+' самостоятельных частей. Для продолжения расчёта укажите, какую именно часть нужно изменить.'};
  if(p.subject.kind==='result'&&p.historical?.kind==='read_report'&&p.historical.monthly){const r=p.historical.monthly.request;return {registryVersion,mode:'ai',text:'Месячный отчёт за '+r.from+' — '+r.observedThrough+': расходы, бюджеты и наблюдаемые кредитные платежи. Эти показатели пересекаются, поэтому их нельзя складывать. Для актуальных данных запросите обновление отчёта. '+(r.observedThrough!==r.through?'Факт показан не за полный месяц.':'Полнота выписок не подтверждена.')};}
   if(p.subject.kind==='result'&&p.historical?.kind==='read_report')return {registryVersion,mode:'ai',text:p.historical.partial?'В отчёте запрошено '+p.historical.count+' выборок, но рассчитаны не все. В каждом доступном разделе можно открыть условия; для повторного расчёта уточните недоступные условия.':'В отчёте '+p.historical.count+' выборок. Каждая рассчитана по своему показателю и фильтрам на одном наборе операций. Условия можно открыть в «Как рассчитано» внутри нужного раздела.'};
  if(p.subject.kind==='concept'&&/аннуитет|дифференц|тип.{0,15}плат[её]ж/iu.test(p.subject.question))return {registryVersion,mode:'ai',text:'При аннуитетном кредите регулярный платёж обычно одинаковый: сначала больше процентов, затем больше погашение долга. При дифференцированном основной долг гасится равными частями, а проценты и общий платёж уменьшаются. Тип платежа указан в кредитном договоре и графике банка. Для сравнения нужны одинаковые сумма, ставка, срок и дополнительные условия.'};
  return unavailable('Не удалось подготовить объяснение именно этого понятия. Уточните термин или контекст вопроса. Для расчёта по вашим данным укажите нужный показатель и условия.','NEXT_EXPLANATION_UNSUPPORTED',true);
 }
 if(result.status==='unrelated')return {registryVersion,mode:'redirect',text:'Я помогаю разбираться в финансах. Спросите о расходах, доходах или кредитном расчёте.'};
 if('code'in result&&result.code==='TASK_ANNUAL_RATE_BASIS_REQUIRED')
  return unavailable('В этом расчёте используется номинальная годовая ставка. Месячную ставку нельзя подставить вместо годовой. Укажите годовую ставку по условиям договора. Предыдущий расчёт сохранён.',result.code,true);
 if(result.status==='ambiguous'){
  if(result.code==='TASK_COMPARISON_SCOPE_MISMATCH')return unavailable('У этих отчётов разные условия выборки или не указан полный период. Уточните, какие общие фильтры, показатель и периоды использовать для сравнения.',result.code,true);
  return unavailable('Уточните, что нужно посчитать или сравнить и за какой период.','MEANING_UNCLEAR',true);
 }
 const code='code'in result?result.code:result.preparation.status==='unsupported'?result.preparation.code:'NEXT_RESULT_INVALID';
 if(code===bankLookupOutOfScopeCode||code==='FINANCIAL_SOURCE_BANK_PRODUCT_OUT_OF_SCOPE')return {registryVersion,mode:'clarification',text:bankLookupOutOfScopeText};
 if(code==='TASK_MONTHLY_REPORT_SCOPE_CHANGED')return unavailable('Область данных изменилась. Для сохранённого отчёта верните прежние фильтры или запросите новый отчёт.',code,true);
 if(code==='TASK_MONTHLY_REPORT_PERIOD_REQUIRED')return unavailable('Укажите один календарный месяц, который уже начался, и используйте даты операций. Будущий факт и даты проводки не подменяю.',code,true);
 if(code==='TASK_COMPOSITION_DEPENDENCY_REQUIRED'||code==='TASK_COMPOSITION_BINDING_UNSUPPORTED'||code==='TASK_COMPOSITION_BINDING_CONFLICT')
  return unavailable('Не удалось безопасно связать исходный показатель и следующий расчёт. Уточните, какой результат использовать и в каком качестве.',code,true);
 if(code==='TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE')return unavailable(compositionErrorText(code),code,true);
 if(code==='TASK_GROUP_FILTER_CONTEXT_REQUIRED')return unavailable('В выбранном отчёте нет сохранённого отбора групп.',code,true);
 if(code==='TASK_REPORT_EXCLUSION_STALE'||code==='TASK_REPORT_EXCLUSION_SCOPE')return unavailable('Сначала покажите исходный отчёт чистых расходов на актуальных данных с точным периодом. Для пересчёта укажите одну целую покупку.',code,true);
 if(code==='TASK_ROW_SELECTION_CONTEXT_REQUIRED')return unavailable('В выбранном отчёте нет сохранённых логических условий на операции.',code,true);
 if(code==='TASK_GROUP_SCOPE_CONFLICT')return unavailable('Для отбора по агрегатам укажите показатель и разрез групп, например магазины или категории.',code,true);
 if(code==='TASK_GROUP_THRESHOLD_LITERAL_REQUIRED'||code==='TASK_GROUP_COMPARATOR_CONFLICT'||code==='TASK_GROUP_THRESHOLD_UNIT_CONFLICT')
  return unavailable('Уточните условие на группу, направление сравнения и порог с единицей измерения.',code,true);
 if(code==='TASK_COMPOSITION_FACT_UNAVAILABLE'||code==='TASK_COMPOSITION_VALUE_INVALID')
  return unavailable('Не удалось получить подходящее подтверждённое значение для следующего расчёта. Уточните исходные данные или период; связанный расчёт не выполнен.',code,true);
 if(code==='TASK_OBLIGATION_SELECTION_UNRESOLVED')return unavailable('Не удалось однозначно выбрать сохранённые обязательства. Уточните названия, область и учёт фактических платежей. Проверьте записи в панели «Обязательства».',code,true);
 if(code==='TASK_READ_REFRESH_CONTEXT_REQUIRED')return unavailable('Нужен сохранённый однозначный отчёт по этому показателю. Сначала покажите исходный отчёт или завершите ожидающее уточнение. Ничего не пересчитано.',code,true);
 if(code==='TASK_READ_REFRESH_SCOPE_CHANGED')return unavailable('Изменились общие фильтры или выборка. Для сопоставления верните исходные условия либо задайте новый отчёт; прежний итог не перезаписан.',code,true);
 if(code==='TASK_READ_REFRESH_REFERENCE_CHANGED')return unavailable('Одна из записей исходной выборки удалена или объединена. Уточните актуальную категорию, счёт или операции; выборка автоматически не расширена.',code,true);
 if(code==='TASK_RESULT_STALE')return unavailable('Исходные финансовые данные изменились. Выполните новый расчёт по актуальным условиям; ранее сохранённый сценарий не обновляется автоматически.',code,true);
 if(code==='TASK_COMPOSITION_REVISION_UNAVAILABLE')return unavailable('Не найден сохранённый план составного отчёта для продолжения. Выполните исходный расчёт заново, затем укажите номер раздела.',code,true);
 if(code==='TASK_COMPOSITION_REVISION_TARGET')return unavailable('Укажите номер раздела составного отчёта и его новое условие, например: «В разделе 2: ставка 12%». Исходный отчёт не изменён.',code,true);
 if(code==='TASK_COMPOSITION_REVISION_CONFLICT')return unavailable('Изменение не согласуется с исходными условиями или связями разделов. Уточните конкретный параметр; связанное значение меняется в исходном разделе. Предыдущий отчёт сохранён.',code,true);
 if(code==='TASK_PUBLIC_BANK_AMOUNT_AND_TERM_REQUIRED')return unavailable('Для проверки публичного тарифа укажите сумму в рублях и срок в месяцах.',code,true);
 if(code==='TASK_PUBLIC_BANK_AMOUNT_REQUIRED')return unavailable('Для проверки публичного тарифа укажите сумму в рублях.',code,true);
 if(code==='TASK_PUBLIC_BANK_TERM_REQUIRED')return unavailable('Для проверки публичного тарифа укажите срок в месяцах.',code,true);
 if(code==='TASK_PUBLIC_BANK_RATE_REQUIRED')return unavailable('Для договорного расчёта укажите точную номинальную годовую ставку. Верхняя или нижняя граница ставки не задаёт условия договора.',code,true);
 if(code==='TASK_COMPOSITION_SCOPE_UNRESOLVED')return unavailable('Не удалось однозначно разделить условия между частями задачи. Укажите каждую самостоятельную просьбу отдельно. Ничего из этого отчёта не выполнено.',code,true);
 if(code==='TASK_COMPOSITION_CONTEXT_CHANGED')return unavailable('С момента уточнения изменились данные, доступ, дата или фильтры. Для безопасного пересчёта начните новую задачу с актуальными условиями (например, «Новый расчёт: …»).',code,true);
 if(code==='TASK_COMPOSITION_CLARIFICATION_REQUIRED'||code==='TASK_COMPOSITION_CLARIFICATION_INVALID')
  return unavailable('Составной расчёт ожидает недостающие параметры указанного ранее раздела. Укажите их с единицами измерения. Для другой задачи начните с «Новый вопрос:». Сохранённые условия не изменены.',code,true);
 if(code==='TASK_GOAL_RUBLES_REQUIRED')return unavailable('План накоплений считается в рублях. Какую сумму в рублях использовать вместо указанной иностранной валюты? Остальные условия не изменены.',code,true);
 if(code==='TASK_GOAL_FIELD_CONFLICT'||code==='TASK_GOAL_ROLE_EVIDENCE'||code==='TASK_GOAL_CLARIFICATION_REQUIRED'||code==='TASK_GOAL_SCOPE_UNRESOLVED')return unavailable('Не удалось однозначно связать число с вашей целью или условиями. Назовите параметр явно, например «уже накоплено …», «на жизнь … в месяц». Уже подтверждённые условия не изменены.',code,true);
 if(code==='TASK_LOAN_INTEREST_TREATMENT_REQUIRED')return unavailable(interestTreatmentMessage,code,true);
 if(code==='TASK_GOAL_BUDGET_SCOPE_REQUIRED')return unavailable('Для оценки всего бюджета снимите дополнительные фильтры по счетам, категориям и другим условиям. Исходная цель сохранена.',code,true);
 if(code==='TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED')return unavailable('Нельзя применить этот сценарий экономии: расчёт отсутствует, устарел, уже использован или условия цели изменились. Заново проанализируйте расходы либо укажите подтверждённый бюджет на жизнь.',code,true);
 if(code==='TASK_GOAL_BUDGET_CONFIRMATION_REQUIRED')return unavailable('Рассчитанный бюджет нельзя применить без актуальных и достаточных данных либо он противоречит уже заданному бюджету. Укажите сумму на жизнь или заново попросите проанализировать расходы.',code,true);
 if(prepared?.kind==='composed_report'&&prepared.alternatives&&compositionErrorCodes.includes(code as CompositionErrorCode))return unavailable('Ни один вариант не рассчитан по заданным условиям. '+compositionErrorText(code as CompositionErrorCode)+' Условия вариантов сохранены для исправления; успешного результата пока нет.',code,true);
 if(code==='TASK_SCENARIO_ALTERNATIVE_CONFLICT')return unavailable('Не удалось однозначно определить варианты или их новые условия. Для сравнения без исходного расчёта задайте «Сравни новые варианты: вариант 1: …; вариант 2: …». Для изменения существующего расчёта задайте «Сравни варианты: ставка 12%, срок 12 месяцев; ставка 15%, срок 24 месяца». Для сохранённого набора укажите «Пересчитай вариант 2: …», «Пересчитай все варианты: …» или «Выбери вариант 2». Прежние условия и результаты сохранены.',code,true);
 if(code==='TASK_CALCULATOR_SWITCH_CONFLICT')return unavailable('Нельзя однозначно перенести общие условия в выбранный расчёт. Совместимы взнос и срок одной цели, полный и чистый доход вклада, срок и доступная сумма кредита с фиксированным платежом. Досрочное закрытие вклада можно связать с полным сроком, если нет пополнений и изменений ставки; нужны отдельные условия закрытия. Прежние условия сохранены. Для несовместимого инструмента или другого набора условий начните отдельный расчёт.',code,true);
 if(code==='TASK_CLARIFICATION_FIELD_CONFLICT')return unavailable('Не удалось однозначно определить параметры: значения противоречат друг другу, не совпадают с прежним условием или относятся к разным полям. Укажите название параметра и новое значение, например «Исправь срок на 24 месяца». Прежние условия сохранены. Для отдельного расчёта начните с «Новый расчёт:».',code,true);
 if(code==='TASK_COMPOSITION_INPUT_REQUIRED')return unavailable('Для одной или нескольких частей задачи не хватает исходных данных. Уточните условия каждой части отдельно. Ничего из этого отчёта не выполнено.',code,true);
 if(code==='TASK_COMPOSITION_PRESENTATION_UNSUPPORTED'||code==='TASK_COMPOSITION_LIMIT')return unavailable('В таком составном отчёте запрошенный формат или количество разделов пока не поддерживается. Разделите задачу на несколько запросов.',code);
 if(code==='TASK_NO_AI_UNSUPPORTED')return unavailable('Для этой формулировки нужен разбор модели. Можно задать один показатель и период, например «Мои расходы за октябрь 2025».',code);
 if(code==='FINANCIAL_SOURCE_FUTURE_DATE')return unavailable('Официальное значение на будущую дату ещё не опубликовано.',code,true);
 if(code==='FINANCIAL_SOURCE_STALE')return unavailable('Последняя найденная статистика слишком старая для актуального ориентира. Можно задать условную ставку вручную; исходные условия сохранены.',code,true);
 if(code.startsWith('FINANCIAL_SOURCE_'))return unavailable('Сейчас не удалось получить подтверждение из официального источника.',code);
 if(code==='TASK_DEPOSIT_COMPARISON_BASIS_MISMATCH')return unavailable('Для сопоставимого сравнения выберите вклады с одинаковой начальной суммой, сроком и пополнениями.',code,true);
 if(code==='TASK_CHANGE_SCOPE_REQUIRED'||code==='ASSISTANT_CHANGE_SCOPE_REQUIRED')return unavailable('Уточните выборку: сначала выведите нужные операции по актуальным данным.','TASK_CHANGE_SCOPE_REQUIRED',true);
 if(code==='ASSISTANT_RULE_NO_MATCH')return unavailable('В выбранном наборе нет операций, соответствующих условиям этого правила. История не изменена.',code,true);
 if(code==='ASSISTANT_RULE_UNAVAILABLE')return unavailable('Правило выключено или требует настройки. Проверьте его условия и состояние.',code,true);
 if(code==='ASSISTANT_CHANGE_NEEDS_CHOICE')return unavailable('Уточните название или условия изменения.','ASSISTANT_CHANGE_NEEDS_CHOICE',true);
 if(code==='TASK_READ_SCOPE_CONFLICT')return unavailable('Не смог подтвердить все условия запроса. Уточните тип или название записи; расчёт по неполной выборке не выполнен.',code,true);
 if(code==='TASK_ENTITY_AMBIGUOUS')return unavailable('Подходит несколько записей. Уточните полное название, а для подкатегории — путь через родительскую категорию.',code,true);
 if(code==='TASK_ENTITY_MISSING')return unavailable('Не удалось найти запись с таким названием. Укажите точное название из сохранённых данных.',code,true);
 if(code==='TASK_TRANSFER_SCOPE_CONFLICT')return unavailable('Уточните, чьи переводы нужно посчитать: укажите одного контрагента и направление перевода.',code,true);
 if(code==='ASSISTANT_CHAT_UNDO_UNAVAILABLE')return unavailable('В этом чате нет последнего подтверждённого изменения, которое можно отменить.',code,true);
 if(code==='ASSISTANT_COUNTERPARTY_SPLIT_REQUIRED')return unavailable('Откройте карточку в разделе «Контрагенты» и выберите «Разделить контрагента». Укажите, кому относятся операции и банковские привязки, затем проверьте предпросмотр.',code,true);
 if(code==='ASSISTANT_PURCHASE_REQUIRED')return unavailable('Выберите целую расходную покупку. Операцию с частями или связями можно открыть в редакторе операций.',code,true);
 if(code==='ASSISTANT_SPLIT_SUM_MISMATCH')return unavailable('Сумма частей должна точно совпадать с суммой покупки. Уточните суммы.',code,true);
 if(code==='ASSISTANT_REFUND_PAIR_REQUIRED')return unavailable('Выберите одну покупку и один подходящий возврат. Проверьте доступную сумму связи.',code,true);
 if(code==='ASSISTANT_RECURRING_SCOPE_REQUIRED')return unavailable('Сначала попросите показать регулярные платежи, затем назовите нужные сервисы.',code,true);
 if(code==='CALCULATOR_DEBT_BUDGET_INSUFFICIENT')return unavailable('Проверьте, что бюджет покрывает все минимальные платежи, а платёж по каждому долгу превышает его месячные проценты.',code,true);
 if(code==='CALCULATOR_DOWN_PAYMENT_MUST_BE_BELOW_PRICE')return unavailable('Сумма первоначального взноса должна быть меньше цены покупки для расчёта кредита.',code,true);
 if(code==='CALCULATOR_EVENT_OUTSIDE_PERIOD')return unavailable('Есть событие за пределами указанного периода. Уточните даты плана или события.',code,true);
 if(code==='CALCULATOR_INCOME_DROP_OUT_OF_RANGE')return unavailable('Укажите снижение дохода от 0% до 100%.',code,true);
 if(code==='CALCULATOR_EARLY_CLOSE_TERM')return unavailable('Прошедший срок должен быть короче срока вклада. Уточните оба срока в полных месяцах.',code,true);
 if(code==='CALCULATOR_PREPAY_COMPARISON_INPUT')return unavailable('Укажите кредит минимум на два месяца и сумму досрочного взноса от одной копейки до остатка после первого платежа.',code,true);
 if(code==='CALCULATOR_RENT_INCREASE_INPUT')return unavailable('Проверьте, что прежняя аренда входит в исходные расходы, а новая сумма аренды не меньше прежней.',code,true);
 if(code==='ASSISTANT_DISPATCH_BUSY')return unavailable('Не освободилось место для модельного запроса. Попробуйте позже.',code);
 if(code==='ASSISTANT_COST_RESERVED'||code==='AI_COST_RESERVED')return unavailable('Сохраняется резерв по другому обращению к ИИ. Новая отправка пока недоступна.',code);
 if(code==='ASSISTANT_MODEL_UNAVAILABLE')return unavailable('Модель временно недоступна. Доступные серверные расчёты продолжают работать.',code);
 if(code==='ASSISTANT_TURN_DEADLINE')return unavailable('Время обработки запроса истекло.',code);
 if(/DELIVERY_UNKNOWN|RECONCILIATION_REQUIRED/.test(code))return unavailable('Не удалось подтвердить расход по обращению к ИИ. Сохранённый резерв требует сверки; новая отправка заблокирована.',code);
 if(/COST_EXHAUSTED|BUDGET_EXHAUSTED/.test(code))return unavailable('Доступный лимит расходов исчерпан. Проверьте лимит Анализатора.',code);
 return unavailable(result.status==='unsupported'?'Эта просьба пока не поддерживается целиком. Уточните задачу.':'Не удалось подтвердить полный и корректный результат. Уточните условия вопроса.',code);
}
