import {comparisonWindow,type WidgetResult} from '../../../finance-core/src/overview.ts';
import type {Query} from '../registry.ts';
import {canonicalFilter,canonicalFinancial} from './financial-equality.ts';
import type {CompositionSection,CompositionResult,ReportRead} from './tasks.ts';
import {validateMonthlyReportAnswer} from './monthly-financial-report.ts';
import {validateSavingsReviewResult,validateSavingsPlanSnapshot,savingsReviewSourceSteps,resolveFreshSavingsReviewSource} from './savings-followup.ts';
import {resolveEducationSection} from './education-composition.ts';
import {validRefundCohortResult} from './aggregate-read.ts';
import {validSpecializedResult} from './specialized-read.ts';
import {validContractTerms} from './composition-contract-terms.ts';
import {applyPublicBankScenario} from './public-bank-scenario.ts';

/** Explicit, audited input/domain failures only. Database, transport,
 * access, stale revisions, invariant failures and unknown errors stay atomic. */
const calculatorErrors={
 CUSTOM_FORMULA_DIMENSION_MISMATCH:'Единицы величин несовместимы с выбранной математической операцией или форматом результата.',
 CUSTOM_FORMULA_ZERO_DENOMINATOR:'Деление на ноль не определено.',
 DEPOSIT_CONTRACT_CONDITIONS_INVALID:'Проверьте даты, остаток, ставки, график движения средств и условия досрочного закрытия вклада.',
 CALCULATOR_INPUT_INVALID:'Условия расчёта несовместимы или выходят за допустимые пределы.',
 CALCULATOR_TAX_YEAR_UNVERIFIED:'Нет подтверждённой версии налоговых правил и необлагаемого минимума для указанного года. Налог не рассчитан.',
 CALCULATOR_TAX_BANDS_INVALID:'Налоговые ступени должны идти по возрастанию.',
 CALCULATOR_TAX_BANDS_INCOMPLETE:'Заданные налоговые ступени не покрывают расчётную базу.',
 CALCULATOR_SCHEDULE_INVALID:'Проверьте сроки и повторяющиеся события в графике.',
 CALCULATOR_POSITIVE_PAYMENT_REQUIRED:'Для расчёта нужны положительные сумма долга или платёж.',
 CALCULATOR_PAYMENT_TOO_SMALL:'Заданный платёж слишком мал для расчёта кредита.',
 CALCULATOR_PAYMENT_BELOW_INTEREST:'Платёж не покрывает начисляемые проценты.',
 CALCULATOR_TERM_EXCEEDS_600_MONTHS:'При заданных условиях погашение выходит за пределы 600 месяцев расчётной модели.',
 CALCULATOR_GOAL_NOT_REACHED:'При заданных условиях цель не достигается за 600 месяцев расчётной модели.',
 CALCULATOR_DEBT_BUDGET_INSUFFICIENT:'Бюджет не покрывает необходимые минимальные платежи или проценты по долгам.',
 CALCULATOR_DOWN_PAYMENT_MUST_BE_BELOW_PRICE:'Первоначальный взнос должен быть меньше цены покупки для расчёта кредита.',
 CALCULATOR_INCOME_DROP_OUT_OF_RANGE:'Снижение дохода должно быть от 0% до 100%.',
 CALCULATOR_EARLY_CLOSE_TERM:'Прошедший срок должен быть короче срока вклада.',
 CALCULATOR_PREPAY_COMPARISON_INPUT:'Проверьте срок кредита и сумму досрочного взноса.',
 CALCULATOR_RENT_INCREASE_INPUT:'Проверьте прежнюю и новую аренду и исходные расходы.',
 CALCULATOR_EVENT_OUTSIDE_PERIOD:'Одно или несколько событий выходят за пределы указанного периода.',
} as const;
type CalculatorErrorCode=keyof typeof calculatorErrors;
const savingsReviewError='TASK_SAVINGS_REVIEW_INPUT_REQUIRED' as const;
const savingsSelectionError='TASK_SAVINGS_PLAN_SELECTION_REQUIRED' as const;
const bindingErrors=['TASK_COMPOSITION_FACT_UNAVAILABLE','TASK_COMPOSITION_VALUE_INVALID','TASK_COMPOSITION_GOAL_UNAVAILABLE'] as const;
type BindingErrorCode=typeof bindingErrors[number];
const readComparisonError='TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE' as const;
const dependencyError='TASK_COMPOSITION_DEPENDENCY_FAILED' as const;
const recoveryError='TASK_COMPOSITION_RECOVERY_INPUT_REQUIRED' as const;
const publicBankError='TASK_COMPOSITION_PUBLIC_BANK_TERMS_REQUIRED' as const;
const specializedScopeError='TASK_COMPOSITION_SPECIALIZED_SCOPE_REQUIRED' as const;
export const unavailableSectionCodes={outside_finance:'TASK_COMPOSITION_OUTSIDE_FINANCE',capability_unavailable:'TASK_COMPOSITION_CAPABILITY_UNAVAILABLE'} as const;
export type UnavailableSectionCode=typeof unavailableSectionCodes[keyof typeof unavailableSectionCodes];
export type CompositionErrorCode=CalculatorErrorCode|BindingErrorCode|typeof readComparisonError|typeof dependencyError|typeof recoveryError|typeof savingsReviewError|typeof savingsSelectionError|typeof publicBankError|typeof specializedScopeError|UnavailableSectionCode;
export const compositionErrorCodes:readonly CompositionErrorCode[]=[
 ...bindingErrors,dependencyError,recoveryError,readComparisonError,savingsReviewError,savingsSelectionError,publicBankError,specializedScopeError,...Object.values(unavailableSectionCodes),...(Object.keys(calculatorErrors) as CalculatorErrorCode[]),
];
function isCalculatorError(code:string):code is CalculatorErrorCode{return Object.hasOwn(calculatorErrors,code);}
function isBindingError(code:string):code is BindingErrorCode{return (bindingErrors as readonly string[]).includes(code);}
export function compositionDomainError(error:unknown):CompositionErrorCode|null{
 return error instanceof TypeError&&(isCalculatorError(error.message)||isBindingError(error.message))?error.message:null;
}
/** Derive read availability from the deterministic result, not a localized
 * warning string or an arbitrary exception. A valid zero is still a result. */
/** Validate the adapter boundary for all reads. Time grouping may derive
 * bounds from the available book, but may never widen an explicit bound.
 * Non-temporal conditions and any explicit comparison period remain exact. */
export function assertReadResultScope(query:Query,result:WidgetResult){
 const {from,through,...scope}=query.filter,{from:actualFrom,through:actualThrough,...actualScope}=result.filter;
 const inferred=query.grouping==='time'||query.comparison!=='none'&&(!from||!through);
 const invalid=()=>{throw new TypeError('TASK_RESULT_KIND_MISMATCH');};
 if(canonicalFilter(scope)!==canonicalFilter(actualScope)||
    (!inferred&&(from!==actualFrom||through!==actualThrough))||
    inferred&&(!!from&&(!actualFrom||actualFrom<from)||!!through&&(!actualThrough||actualThrough>through))||
    !Number.isSafeInteger(result.operationCount)||result.operationCount<0||
    typeof result.totals[query.metric]!=='string'||! /^-?(?:0|[1-9]\d*)$/u.test(result.totals[query.metric]!))return invalid();
 if(result.selectedGroupTotalMinor!==undefined&&(!query.options?.groupFilter||result.undeterminedGroupCount||
    typeof result.selectedGroupTotalMinor!=='string'||! /^-?(?:0|[1-9]\d*)$/u.test(result.selectedGroupTotalMinor)))return invalid();
 if(result.comparisonFilter){
  const {from:f,through:t,...rest}=result.comparisonFilter;
  const period=query.comparison==='custom'?query.options?.comparisonPeriod:comparisonWindow({kind:query.comparison},result.filter);
  if(!period||canonicalFilter(rest)!==canonicalFilter(actualScope)||f!==period.from||t!==period.through)return invalid();
 }
}
export function compositionReadError(query:Query,result:WidgetResult):typeof readComparisonError|null{
 assertReadResultScope(query,result);
 if(query.comparison==='none'){
  if(result.comparisonFilter!==null)throw new TypeError('TASK_RESULT_KIND_MISMATCH');
  return null;
 }
 return result.comparisonFilter===null?readComparisonError:null;
}
export function compositionDependencyFailed(section:CompositionSection,previous:readonly CompositionResult[]):boolean{
 if(section.kind==='blocked')return section.after.some(key=>previous.some(result=>result.key===key&&compositionResultIssue(result)));
 if(section.kind==='explanation'&&section.subject.kind==='section'){
  const step=section.subject.step;return previous.some(result=>result.key===step&&compositionResultIssue(result));
 }
 if(section.kind==='savings_review')return previous.some(result=>savingsReviewSourceSteps(section).includes(result.key)&&result.kind==='error');
 const bindings=section.kind==='bound_calculation'||section.kind==='bound_loan'||section.kind==='read'||section.kind==='goal'?section.bindings:undefined;
 return !!bindings?.some(binding=>previous.some(result=>result.key===binding.step&&compositionResultIssue(result)));
}
export function compositionResultIssue(result:CompositionResult):CompositionErrorCode|null{
 if(result.kind==='error')return result.code;
 if(result.kind==='public_bank_scenario'&&result.application.kind==='missing')return publicBankError;
 if(result.kind==='specialized_read'&&result.result.unavailable)return specializedScopeError;
 return null;
}
/** Shared result contract for execution, checkpoint and presentation. A
 * dependent node cannot succeed after a failed prerequisite; error kinds
 * are only valid for a step that actually supports the respective failure. */
export function compositionResultsValid(sections:readonly CompositionSection[],results:readonly CompositionResult[]):boolean{
 return sections.length===results.length&&results.some(result=>result.kind!=='error')&&results.every((result,index)=>{
  const section=sections[index]!;
  if(section.key!==result.key)return false;
  const blocked=compositionDependencyFailed(section,results.slice(0,index));
  if(blocked)return result.kind==='error'&&result.code===dependencyError;
  if(section.kind==='blocked')return result.kind==='error'&&result.code===recoveryError;
  if(section.kind==='unavailable')return result.kind==='error'&&result.code===section.code;
  if(section.kind==='refund_cohort')return result.kind==='refund_cohort'&&validRefundCohortResult(result.result);
  if(section.kind==='specialized_read')return result.kind==='specialized_read'&&validSpecializedResult(section.request.mode,result.result);
  if(section.kind==='public_bank_scenario')return result.kind==='public_bank_scenario'&&
   canonicalFinancial(applyPublicBankScenario(section.scenario,result.sources,section.date))===canonicalFinancial(result.application);
  if(section.kind==='contract_terms')return result.kind==='contract_terms'&&validContractTerms(result.terms)&&JSON.stringify(section.terms)===JSON.stringify(result.terms);
  if(section.kind==='explanation'){
   if(result.kind!=='explanation')return false;
   try{return result.text===resolveEducationSection(section,sections.slice(0,index),results.slice(0,index));}catch{return false;}
  }
  if(section.kind==='monthly_report')return result.kind==='monthly_report'&&validateMonthlyReportAnswer(result.answer,section.request,section.global);
  if(section.kind==='savings_review'){
   const keys=savingsReviewSourceSteps(section),prior=keys.length?resolveFreshSavingsReviewSource(keys,section.request,sections.slice(0,index),results.slice(0,index)):section.prior;
   if(keys.length&&section.prior!==null)return false;
   if(keys.length&&!prior)return result.kind==='error'&&result.code===savingsSelectionError;
   return result.kind==='error'?result.code===savingsReviewError:result.kind==='savings_review'&&!result.review.clarification&&(!keys.length||!result.review.legacyPlan)&&validateSavingsReviewResult(result.review,section.request,prior,section.date);
  }
  if(section.kind==='read'&&result.kind==='read'&&result.savingsPlan!==undefined&&!validateSavingsPlanSnapshot(result.savingsPlan,result.query??section.query,result.result))return false;
  if(result.kind!=='error')return section.kind===result.kind;
  if(result.code===dependencyError)return false;
  if(section.kind==='read')return result.code===readComparisonError?section.query.comparison!=='none':
   !!section.bindings?.length&&isBindingError(result.code);
  return isCalculatorError(result.code)||
   (section.kind==='bound_calculation'||section.kind==='bound_loan'||section.kind==='goal')&&isBindingError(result.code);
 });
}
export function compositionErrorText(code:CompositionErrorCode):string{
 if(code===recoveryError)return 'Источник восстановлен. Уточните, какой его показатель и для какого расчёта нужен этому разделу.';
 if(code==='TASK_COMPOSITION_GOAL_UNAVAILABLE')return 'При проверенных исходных значениях срок или бюджет цели требуют уточнения.';
 if(code===unavailableSectionCodes.outside_finance)return 'Запрошенное действие находится вне финансовых возможностей анализатора.';
 if(code===unavailableSectionCodes.capability_unavailable)return 'Для этого шага нет доступного финансового инструмента.';
 if(code===savingsSelectionError)return 'Не удалось однозначно выбрать новый план экономии. Укажите номер плана (в порядке их расчёта) и, если нужно, категорию. Ни один другой план не подставлен.';
 if(code===savingsReviewError)return 'Для проверки экономии нужен подтверждённый исходный план и одна сопоставимая статья за полный месяц.';
 if(code==='TASK_COMPOSITION_FACT_UNAVAILABLE')return 'Для расчёта не подтверждено необходимое значение из предыдущего раздела. Отсутствие данных не заменено нулём.';
 if(code===dependencyError)return 'Не рассчитано: необходимый предыдущий раздел не завершён.';
 if(code==='TASK_COMPOSITION_VALUE_INVALID')return 'Полученное значение не подходит для условий этого расчёта. Уточните исходные данные.';
 if(code===readComparisonError)return 'Не удалось определить период сравнения по заданным условиям и сохранённым операциям. Укажите даты сравнения.';
 if(code===publicBankError)return 'Нужны подтверждённые условия публичного тарифа для указанной суммы и срока.';
 if(code===specializedScopeError)return 'Уточните область специализированной выборки.';
 return calculatorErrors[code]+' Уточните параметры.';
}

/** Preserve original one-based section numbers. Only successful results cross
 * the public outcome boundary; unavailable reads retain their reason. */
export type ReadReportFailure={index:number;code:typeof readComparisonError};
export function partitionReadReportResults(queries:readonly ReportRead[],raw:readonly WidgetResult[]):{results:WidgetResult[];unavailable?:ReadReportFailure[]}{
 if(queries.length!==raw.length)throw new TypeError('TASK_RESULT_KIND_MISMATCH');
 const results:WidgetResult[]=[],unavailable:ReadReportFailure[]=[];
 for(const [i,query] of queries.entries()){
  const result=raw[i]!,code=compositionReadError(query.query,result);
  if(code)unavailable.push({index:i+1,code});else results.push(result);
 }
 return unavailable.length?{results,unavailable}:{results};
}
export function readReportResultsValid(queries:readonly ReportRead[],results:readonly WidgetResult[],unavailable?:readonly ReadReportFailure[]):boolean{
 const failed=unavailable??[];
 if(!results.length||results.length+failed.length!==queries.length||unavailable&&!failed.length)return false;
 if(failed.some((entry,i)=>!Number.isInteger(entry.index)||entry.index<1||entry.index>queries.length||
  entry.code!==readComparisonError||queries[entry.index-1]?.query.comparison==='none'||i>0&&entry.index<=failed[i-1]!.index))return false;
 const indexes=new Set(failed.map(entry=>entry.index));
 let next=0;
 return queries.every((query,i)=>indexes.has(i+1)||compositionReadError(query.query,results[next++]!)===null);
}
