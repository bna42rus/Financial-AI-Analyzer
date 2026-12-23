import { roundSignedRatio as rounded } from './calculator-math-core.ts';
import {groupFilterSchema,parseGroupFilter,selectedGroupTotalLabel} from './group-filter.ts';
import {factDisplay} from './fact-display.ts';
import type {GroupFilter} from './group-filter.ts';
import {assertClosedSchema} from './closed-schema.ts';
import {dateFact,operationDay} from '../../finance-core/src/model.ts';
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../finance-core/src/operations.ts';
import type {OperationRow,OperationsCatalog,OperationSelector} from '../../finance-core/src/operations.ts';
import {metricAmount,metricMatches} from '../../finance-core/src/metrics.ts';
import type {Metric} from '../../finance-core/src/metrics.ts';
import type {Query} from './registry.ts';
import {percentageChange} from '../../finance-core/src/overview.ts';
import {fullCalendarMonths} from '../../finance-core/src/monthly-flow-evidence.ts';
import type {WidgetResult} from '../../finance-core/src/overview.ts';
import {detectRecurringFlows} from './recurring-flows.ts';
import type {FlowKind,FlowObservation,RecurringFlowEvidence} from './recurring-flows.ts';
const closed=(properties:Record<string,unknown>,required:string[]=[])=>({type:'object',additionalProperties:false,properties,required});
const enumeration=(values:readonly string[])=>({type:'string',enum:values});
export const analysisOptionsSchema=closed({
 weekdays:{type:'array',maxItems:7,uniqueItems:true,items:{type:'integer',minimum:0,maximum:6}},clock:{anyOf:[closed({from:{type:'string',pattern:'^(?:[01]\\d|2[0-3]):[0-5]\\d$'},through:{type:'string',pattern:'^(?:[01]\\d|2[0-3]):[0-5]\\d$'}}),{type:'null'}]},dateBasis:enumeration(['operation','posted']),
 statistic:enumeration(['sum','mean','median','min','max']),purpose:enumeration(['summary','savings','recurring','cashflow']),
 topN:{type:'integer',minimum:1,maximum:50},direction:enumeration(['asc','desc']),granularity:enumeration(['auto','day','week','month','quarter','year']),chart:enumeration(['table','bar','line']),
 reductionPercent:{type:'integer',minimum:1,maximum:100},
 comparisonPeriod:closed({from:{type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'},through:{type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'}},['from','through']),
});
export type AnalysisMode='calendar_daily_mean'|'category_declines'|'expense_month_ranking'|'top_category_share';
export type AnalysisOptions={groupFilter?:GroupFilter;analysisMode?:AnalysisMode;weekdays?:number[];clock?:{from?:string;through?:string}|null;dateBasis?:'operation'|'posted';statistic?:'sum'|'mean'|'median'|'min'|'max';purpose?:'summary'|'savings'|'recurring'|'cashflow';regularOnly?:boolean;savingsProtectedCategoryIds?:string[];savingsProjection?:'month_year';topN?:number;direction?:'asc'|'desc';granularity?:'auto'|'day'|'week'|'month'|'quarter'|'year';chart?:'table'|'bar'|'line';reductionPercent?:number;comparisonPeriod?:{from:string;through:string}};
const resolvedAnalysisOptionsSchema=closed({...analysisOptionsSchema.properties,groupFilter:groupFilterSchema,analysisMode:enumeration(['calendar_daily_mean','category_declines','expense_month_ranking','top_category_share']),regularOnly:{type:'boolean'},savingsProjection:enumeration(['month_year']),savingsProtectedCategoryIds:{type:'array',maxItems:100,uniqueItems:true,items:{type:'string',pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'}}});
export function parseAnalysisOptions(raw:unknown):AnalysisOptions{
 assertClosedSchema(raw,resolvedAnalysisOptionsSchema);const r=structuredClone(raw) as AnalysisOptions;
 if(r.groupFilter!==undefined){
  r.groupFilter=parseGroupFilter(r.groupFilter);
  if(r.analysisMode||r.purpose&&r.purpose!=='summary'||r.statistic&&r.statistic!=='sum')throw new TypeError('ANALYSIS_GROUP_SCOPE_CONFLICT');
 }
 if(r.regularOnly!==undefined&&r.purpose!=='recurring')throw new TypeError('ANALYSIS_RECURRING_REQUIRED');
 if(r.analysisMode!==undefined&&(r.analysisMode==='calendar_daily_mean'?r.statistic!=='mean':r.statistic!==undefined&&r.statistic!=='sum'))throw new TypeError('ANALYSIS_MODE_STATISTIC_CONFLICT');
 if((r.savingsProtectedCategoryIds!==undefined||r.savingsProjection!==undefined)&&r.purpose!=='savings')throw new TypeError('ANALYSIS_SAVINGS_REQUIRED');
 if(r.comparisonPeriod){for(const date of Object.values(r.comparisonPeriod))dateFact({precision:'day',date});if(r.comparisonPeriod.from>r.comparisonPeriod.through)throw new TypeError('ANALYSIS_PERIOD_INVALID');}
 return r;
}
export type GroupChange={label:string;difference:string;filter:Query['filter']};
type RecurringEstimate={monthlyMinor:string;yearlyMinor:string};
type RecurringPayment={merchant:string;count:number;totalMinor:string;typicalMinor:string;firstDate:string;lastDate:string;intervalDays:number|null;regular:boolean;filter:Query['filter'];estimate?:RecurringEstimate;nextDate?:string;increase?:{previousMinor:string;lastMinor:string};sameAmountCloseDates?:[string,string];category?:'utilities'|'subscriptions'};
export type AnalysisResult={analysisMode?:AnalysisMode;categoryShare?:{topMinor:string;totalMinor:string;percentageBps:string|null;count:number};calendarDays?:number;previousCalendarDays?:number;version:'cashneuro-analysis/1';statistic:NonNullable<AnalysisOptions['statistic']>;unit:'money'|'count';value:string|null;sum:string;count:number;mean:string|null;median:string|null;minimum:string|null;maximum:string|null;notes:string[];comparison?:{previousValue:string;difference:string;percentageChange?:string|null;largestIncrease?:GroupChange;largestDecrease?:GroupChange};missingTemporalCount?:number;previousValue?:string|null;savings?:{label:string;baseMinor:string;reductionPercent:number;savingMinor:string;filter:Query['filter'];operationCount?:number;strictSavingMinor?:string}[];recurring?:RecurringPayment[];recurringEstimate?:RecurringEstimate&{count:number};recurringFlows?:RecurringFlowEvidence};
const median=(a:bigint[])=>a.length%2?a[(a.length-1)/2]!:rounded(a[a.length/2-1]!+a[a.length/2]!,2n);
const calendarMonthIndex=(date:string)=>Number(date.slice(0,4))*12+Number(date.slice(5,7));
const dayMillis=86400000;
const utcDay=(date:string)=>new Date(date+'T00:00:00Z');
function nextRecurringDate(dates:string[],monthly:boolean,interval:number,asOf:string):string|undefined{
 const last=dates.at(-1)!;
 if(last>asOf)return;
 const next=utcDay(last);
 if(monthly){
  const sameDay=dates.every(date=>date.slice(8)===last.slice(8));
  const monthEnd=dates.every(date=>new Date(utcDay(date).valueOf()+dayMillis).getUTCDate()===1);
  if(!sameDay&&!monthEnd)return;
  next.setUTCMonth(next.getUTCMonth()+2,0);
  if(!monthEnd)next.setUTCDate(Math.min(next.getUTCDate(),Number(last.slice(8))));
 }else next.setUTCDate(next.getUTCDate()+interval);
 if(next.getUTCFullYear()>9999)return;
 const date=next.toISOString().slice(0,10);
 return date>=asOf?date:undefined;
}
export const countMetric=(m:Metric)=>m==='attention'||m==='operation_count';
/** Exactly the same effective parts and metric predicates as Overview. Never
 * read parent amounts in addition to allocated components. No raw text to AI. */
/** Review candidates, not a declaration that all purchases are optional. */
const reviewableExpenseCategories=new Set(['еда вне дома','кафе и рестораны','рестораны и кафе','развлечения и хобби','развлечения']);
export function reviewableExpenseCategory(label:string){return reviewableExpenseCategories.has(label.normalize('NFKC').trim().toLocaleLowerCase('ru-RU'));}
/** Private observer of the same selected terminal-part scan, not a row
 * selection capability. Callers must bind its output to the real result. */
export type ObserveMetricContributors=(value:Readonly<{
 metric:Metric; from:string;through:string; statistic:'sum'|'mean'; sum:string;
 operationIds:readonly string[];
}>)=>void;
/** Private rows from the same existing sum pass. No whole bank amount, names or extra filter. */
export type LedgerOperationMetricRow=Readonly<{operationId:string;day:string;contributionMinor:string}>;
export type ObserveLedgerOperationList=(value:Parameters<ObserveMetricContributors>[0],rows:readonly LedgerOperationMetricRow[])=>void;
export const ledgerOperationListCap=50;
/** Request-private list witness, not a cursor or a user-visible drill handle. */
export type PurchaseMetricRow=Readonly<{operationId:string;day:string;wholeMinor:string;contributionMinor:string}>;
export type ObservePurchaseContributors=(value:Parameters<ObserveMetricContributors>[0],rows?:readonly PurchaseMetricRow[])=>void;
/** This witness is distinct from the period-only observer and carries the selected bank. */
export type ObserveBankContributors=(value:Readonly<Parameters<ObserveMetricContributors>[0]&{statistic:'sum';bankId:string}>)=>void;
/** Closed witness for one source-proved statistic. Count units differ from
 * money; operation identities, never sorted median values, preserve lineage. */
export type ObservePurchaseStatistic=(v:Readonly<{metric:'operation_count'|'gross_expenses';statistic:'sum'|'mean'|'median'|'min'|'max';
 from:string;through:string;value:string|null;sum:string;operationIds:readonly string[];extrema?:readonly Readonly<{id:string;day:string;label:string;merchant:string;amountMinor:string}>[]}>)=>void;
/** Only a terminal operand of the same metric pass can seed category lineage. */
export type ExpenseCategoryTerminal=Readonly<{operationId:string;componentId:string|null;allocationId:string|null}>;
/** Dedicated private selection witness; never widens the period-only port. */
export type ObserveExpenseCategoryContributors=(value:Readonly<Parameters<ObserveMetricContributors>[0]&
 {metric:'expenses';statistic:'sum';categoryId:string;subcategoryId?:string;grouping?:'subcategory';terminals:readonly ExpenseCategoryTerminal[]}>)=>void;
export function analyzeFinancialRows(query:Query,rows:OperationRow[],catalog:OperationsCatalog,result:WidgetResult,asOf?:string,select:OperationSelector=createOperationSelector(rows,catalog),observeContributors?:ObserveMetricContributors,observePurchaseContributors?:ObservePurchaseContributors,includePurchaseRows=false,observeExpenseCategoryContributors?:ObserveExpenseCategoryContributors,observeBankContributors?:ObserveBankContributors,observePurchaseStatistic?:ObservePurchaseStatistic,observeLedgerOperationList?:ObserveLedgerOperationList,observeScopedLedgerOperationList?:ObserveLedgerOperationList):AnalysisResult{
 const options=query.options??{},metric=query.metric,filter=result.filter,statistic=options.statistic??'sum';
 const selected=select(filter);
 const values:bigint[]=[],qualifying:OperationRow[]=[];
 const categoryTerminals:ExpenseCategoryTerminal[]|undefined=observeExpenseCategoryContributors?[]:undefined;
 for(const o of selected){
  const parts=o.parts.filter(p=>operationPartMatches(p,o,filter)&&(p.included||filter.includeExcluded||countMetric(metric))&&metricMatches(metric,p,o));
  if(!parts.length)continue;
  values.push(countMetric(metric)?1n:parts.reduce((n,p)=>n+metricAmount(metric,p,o),0n));qualifying.push(o);
  // Retain a bounded private witness, only for the explicit observer.
  if(categoryTerminals)for(const p of parts){
   if(categoryTerminals.length>4000)break;
   categoryTerminals.push(Object.freeze({operationId:o.id,componentId:p.componentId,allocationId:p.allocationId}));
  }
 }
 const sum=values.reduce((a,b)=>a+b,0n),n=values.length;
 if(statistic==='median')values.sort((a,b)=>a<b?-1:a>b?1:0);
 const minimum=n?values.reduce((a,b)=>a<b?a:b).toString():null,maximum=n?values.reduce((a,b)=>a>b?a:b).toString():null;
 const stats={sum:sum.toString(),count:n,mean:n?rounded(sum,BigInt(n)).toString():null,median:n&&statistic==='median'?median(values).toString():null,minimum,maximum};
 if(sum!==BigInt(result.totals[metric]??'0'))throw new TypeError('ANALYSIS_TOTAL_MISMATCH');
 const value=statistic==='sum'?stats.sum:statistic==='min'?stats.minimum:statistic==='max'?stats.maximum:stats[statistic];
 const answer:AnalysisResult={version:'cashneuro-analysis/1',statistic,unit:countMetric(metric)?'count':'money',value,...stats,notes:[],...(options.analysisMode?{analysisMode:options.analysisMode}:{})};
 if(options.analysisMode==='calendar_daily_mean'){
  if(metric!=='expenses'||query.grouping==='operation'||statistic!=='mean'||!filter.from||!filter.through||options.dateBasis==='posted')throw new TypeError('ANALYSIS_DAILY_SCOPE_REQUIRED');
  const first=Date.parse(filter.from+'T00:00:00Z'),span=(Date.parse(filter.through+'T00:00:00Z')-first)/dayMillis+1;
  if(!Number.isSafeInteger(span)||span<1)throw new TypeError('ANALYSIS_DAILY_SCOPE_REQUIRED');
  const weekdays=filter.weekdays?.length?new Set(filter.weekdays):null;
  let days=span;
  if(weekdays){
   days=Math.floor(span/7)*weekdays.size;
   const start=new Date(first).getUTCDay();
   for(let i=0;i<span%7;i++)if(weekdays.has((start+i)%7))days++;
  }
  answer.calendarDays=days;answer.value=days?rounded(sum,BigInt(days)).toString():null;
  const dayScope=weekdays?' выбранных дней недели':' календарных дней';
  answer.notes.push((days?'Средние расходы за календарный день = чистые расходы по выбранным операциям / '+days+dayScope:'В выбранном интервале нет подходящих календарных дней; среднее не определено')+' ('+filter.from+' — '+filter.through+'), включая дни без покупок. Будущие дни не включаются в исторический расчёт. Средний чек — другой показатель. Округление до копейки. Полнота выписок не подтверждена; отсутствие записей не доказывает отсутствие расходов.');
 }
 if(result.comparisonFilter&&statistic!=='sum'){
  const previous=analyzeFinancialRows({...query,comparison:'none',options:{statistic,...(options.analysisMode==='calendar_daily_mean'?{analysisMode:'calendar_daily_mean' as const}:{})}},rows,catalog,{...result,filter:result.comparisonFilter,comparisonFilter:null,totals:result.previousTotals},undefined,select);
  answer.previousValue=previous.value;
  if(previous.calendarDays!==undefined){answer.previousCalendarDays=previous.calendarDays;answer.notes.push('Среднее за базовый период рассчитано отдельно по '+previous.calendarDays+' календарным дням.');}
 }
 if(filter.weekdays?.length||filter.timeFrom||filter.timeThrough){const relaxed={...filter,metric:query.metric};delete relaxed.weekdays;delete relaxed.timeFrom;delete relaxed.timeThrough;answer.missingTemporalCount=select(relaxed).filter(o=>!temporalInformationKnown(o,filter)).length;if(answer.missingTemporalCount)answer.notes.push('У '+answer.missingTemporalCount+' подходящих операций нет достаточных данных о времени/часовом поясе: они не назначены произвольно времени суток или дню недели. Использовано время, указанное банком.');}
 if(statistic!=='sum'&&options.analysisMode!=='calendar_daily_mean')answer.notes.push('Статистика считается по значениям выбранного показателя на операцию, после распределения частей. Среднее = сумма / число подходящих операций; чётная медиана — среднее двух центральных значений. Округление до ближайшей копейки.');
 if(metric==='turnover')answer.notes.push('Оборот — сумма абсолютных значений движений. Каждая сторона перевода между своими счетами учитывается как отдельная операция, без повторного учёта её частей. Оборот не является доходом.');
 if(filter.refundRemainder)answer.notes.push('Показаны возвраты с положительной суммой, которая ещё не распределена подтверждённой связью. Для частично связанных возвратов учитывается только непривязанный остаток. Это не дополнительный подтверждённый доход или расход.');
 if(metric==='other_transfers_out')answer.notes.push('Показаны исходящие переводы без подтверждённых собственных частей. Если контрагент не установлен, это кандидаты для проверки, а не доказательство личности или назначения платежа.');
 if(metric==='unresolved')answer.notes.push('Показаны только части, финансовый смысл которых не определён. Они не входят ни в расходы, ни в доходы.');
 if(filter.inclusion==='excluded')answer.notes.push('В этой выборке показаны исключённые операции. Обычная сводка их не учитывает.');
 if(metric==='difference'||options.purpose==='cashflow')answer.notes.push('Разница доходов и расходов не является остатком на счёте. Для доступных денег нужны начальный остаток, полная история движений и будущие обязательства.');
 const uncertain=selected.filter(o=>o.parts.some(p=>p.role==='unresolved'&&operationPartMatches(p,o,filter)));
 if(uncertain.length)answer.notes.push('Есть операции с неопределённым финансовым смыслом: '+uncertain.length+'. Они не назначены доходами или расходами; итог может измениться после проверки.');
 if(options.purpose==='savings'){
  if(metric!=='expenses'||query.grouping!=='category'||statistic!=='sum')throw new TypeError('SAVINGS_CATEGORY_EXPENSES_REQUIRED');
  const percent=options.reductionPercent??10;
  const points=result.tablePoints??result.points;
  // Default suggestions use categories that can be reviewed, not assumptions
  // about a specific purchase. An explicitly chosen category may be simulated.
  const explicit=options.reductionPercent!==undefined&&!!(filter.categoryIds?.length||filter.subcategoryIds?.length);
  // User protection changes recommendations only, never the ledger scope.
  const protectedKeys=new Set(options.savingsProtectedCategoryIds??[]);
  for(const o of selected)for(const p of o.parts){
   if(operationPartMatches(p,o,filter)&&(p.included||filter.includeExcluded)&&metricMatches('loan_payments',p,o))protectedKeys.add(p.categoryId??'uncategorized');
  }
  answer.savings=points.filter(p=>BigInt(p.values.expenses??'0')>0n&&!protectedKeys.has(p.key)&&
   (explicit||reviewableExpenseCategory(p.label)))
   .sort((a,b)=>BigInt(a.values.expenses!)===BigInt(b.values.expenses!)?a.key.localeCompare(b.key):BigInt(a.values.expenses!)>BigInt(b.values.expenses!)?-1:1)
   .slice(0,5).map(p=>{
    const baseMinor=p.values.expenses!,amount=BigInt(baseMinor);
    const operationCount=select({...p.filter,metric:'expenses'}).length;
    return {label:p.label,baseMinor,reductionPercent:percent,savingMinor:rounded(amount*BigInt(percent),100n).toString(),filter:p.filter,
     operationCount,...(options.reductionPercent===undefined?{strictSavingMinor:rounded(amount*20n,100n).toString()}:{})};
   });
  answer.notes.push('База расчёта'+(filter.from||filter.through?' — '+[filter.from,filter.through].filter(Boolean).join(' — '):' — выбранные операции')+'. Использованы загруженные операции с учётом возвратов. Наличие записей за период не подтверждает полноту выписки.');
  answer.notes.push('Суммы показывают, сколько высвободится при заданном сокращении за такой же период. Какие привычки для вас важны, неизвестно; сокращения условны. Проверьте состав категории: отдельные платежи могут быть обязательными. Сценарии и пересекающиеся меры нельзя складывать.');
  if(options.savingsProjection==='month_year'){
   const month=filter.from&&filter.through&&asOf&&filter.through<asOf&&fullCalendarMonths({from:filter.from,through:filter.through})===1;
   if(month)for(const s of answer.savings)answer.notes.push(s.label+': '+factDisplay(s.savingMinor,'money')+' в месяц. При повторении такой же экономии все 12 месяцев — '+factDisplay((BigInt(s.savingMinor)*12n).toString(),'money')+' в год.');
   else answer.notes.push('Для месячного и годового сценария выберите один завершённый календарный месяц.');
  }
  if(protectedKeys.size)answer.notes.push('Защищённые категории не участвуют в предложениях экономии, но сохраняются в фактических расходах в рамках выбранной выборки. Кредитные платежи не сокращаются.');
  if(points.length<result.groupCount)answer.notes.push('Разбивка категорий неполная; не все варианты экономии проверены.');
 }
 if(options.purpose==='recurring'){
  const categoryTypes=recurringCategoryTypes(catalog);
  // Distinct classified streams, not a single bucket for all purchases at
  // a merchant. Keep legacy recurring list for old clients/drill-downs.
  if(asOf&&(metric==='income'||metric==='gross_expenses')){
   const {observations,diagnostics}=recurringObservations(qualifying,catalog,filter,metric,options);
   answer.recurringFlows=detectRecurringFlows(observations,asOf,diagnostics);
   answer.notes.push('Отдельные повторяющиеся потоки учитывают счёт, контрагента/получателя и категорию. Зарплата, подписки и коммунальные платежи — наблюдаемые кандидаты, а не подтверждённые будущие обязательства. Просроченный ожидаемый платёж не переносится автоматически. Двух годовых наблюдений недостаточно для прогноза сезонности.');
  }
  const groups=new Map<string,OperationRow[]>();for(const o of qualifying){const key=o.classification.merchant.value.trim();if(!key)continue;const a=groups.get(key)??[];a.push(o);groups.set(key,a);}
  answer.recurring=[...groups].filter(([,a])=>a.length>=2).map(([merchant,a]):RecurringPayment=>{
   const charges=a.map(o=>{
    const parts=o.parts.filter(p=>operationPartMatches(p,o,filter)&&(p.included||filter.includeExcluded)&&metricMatches(metric,p,o));
    return {date:operationDay(o.date),amount:parts.reduce((n,p)=>n+metricAmount(metric,p,o),0n),
     categories:parts.map(part=>categoryTypes.get(part.subcategoryId??'')??categoryTypes.get(part.categoryId??''))};
   }).sort((left,right)=>left.date.localeCompare(right.date));
   const dates=charges.map(charge=>charge.date),unique=[...new Set(dates)];
   const gaps=unique.slice(1).map((d,i)=>(utcDay(d).valueOf()-utcDay(unique[i]!).valueOf())/dayMillis).sort((a,b)=>a-b);
   const amounts=charges.map(charge=>charge.amount).sort((a,b)=>a<b?-1:a>b?1:0);
   const intervalDays=gaps.length?gaps[Math.floor(gaps.length/2)]!:null;
   const regular=gaps.length>=2&&intervalDays!==null&&gaps.every(g=>Math.abs(g-intervalDays)<=Math.max(3,intervalDays*.15));
   const typical=median(amounts);
   const payment:RecurringPayment={merchant,count:a.length,totalMinor:amounts.reduce((n,v)=>n+v,0n).toString(),typicalMinor:String(typical),firstDate:dates[0]!,lastDate:dates.at(-1)!,intervalDays,regular,filter:{...query.filter,merchant,merchantExact:true}};
   const categories=new Set(charges.flatMap(charge=>charge.categories));
   const [category]=categories;
   if(categories.size===1&&category)payment.category=category;
   const lastByAmount=new Map<bigint,string>();
   for(const charge of charges){
    const previous=lastByAmount.get(charge.amount);
    if(charge.amount>0n&&previous&&(utcDay(charge.date).valueOf()-utcDay(previous).valueOf())/dayMillis<=2)payment.sameAmountCloseDates=[previous,charge.date];
    lastByAmount.set(charge.amount,charge.date);
   }
   if(metric==='gross_expenses'&&regular&&intervalDays!==null&&intervalDays>=7&&unique.length===a.length&&amounts[0]!>0n){
    const monthly=gaps.every(gap=>gap>=28&&gap<=31)&&unique.slice(1).every((date,i)=>calendarMonthIndex(date)-calendarMonthIndex(unique[i]!)===1);
    const fixedInterval=gaps.every(gap=>gap===intervalDays);
    if(asOf&&(monthly||fixedInterval)){
     const nextDate=nextRecurringDate(dates,monthly,intervalDays,asOf);
     if(nextDate)payment.nextDate=nextDate;
    }
    if(amounts[0]===amounts.at(-1)){
     if(monthly)payment.estimate={monthlyMinor:String(typical),yearlyMinor:String(typical*12n)};
     else if(fixedInterval){
      const year=typical*365n,interval=BigInt(intervalDays);
      payment.estimate={monthlyMinor:String(rounded(year,interval*12n)),yearlyMinor:String(rounded(year,interval))};
     }
    }else if(monthly||fixedInterval){
     const last=charges.at(-1)!.amount,previous=charges.at(-2)!.amount;
     if(previous===charges.at(-3)!.amount&&last>previous)payment.increase={previousMinor:String(previous),lastMinor:String(last)};
    }
   }
   return payment;
  }).filter(payment=>!options.regularOnly||payment.regular)
   .sort((a,b)=>BigInt(a.totalMinor)>BigInt(b.totalMinor)?-1:BigInt(a.totalMinor)<BigInt(b.totalMinor)?1:a.merchant.localeCompare(b.merchant,'ru')).slice(0,50);
  const estimates=answer.recurring.flatMap(entry=>entry.estimate?[entry.estimate]:[]);
  if(estimates.length){
   const sumEstimate=(field:keyof RecurringEstimate)=>String(estimates.reduce((total,entry)=>total+BigInt(entry[field]),0n));
   answer.recurringEstimate={monthlyMinor:sumEstimate('monthlyMinor'),yearlyMinor:sumEstimate('yearlyMinor'),count:estimates.length};
   answer.notes.push('Оценка по показанным получателям с одинаковыми суммами и устойчивым интервалом. Для ежемесячных списаний взято 12 платежей в год, для остальных использован год из 365 дней.');
  }
  answer.notes.push('Повторные платежи — кандидаты для проверки, а не подтверждённые активные подписки. Одно списание не доказывает регулярность; повторные покупки также могут не быть подпиской.');
  if(answer.recurring.some(p=>p.sameAmountCloseDates))answer.notes.push('Близкие списания — одинаковые суммы одному получателю с разницей не более двух дней. Проверьте их перед выводом о дубле.');
 }
 // Separate private port: same exact terminal pass + query scope; never
 // reinterpret a calendar mean, general ledger total, or purchase threshold.
 if(observePurchaseStatistic&&qualifying.length<=1000&&(query.grouping==='none'||operationExtremum(query))&&query.comparison==='none'&&
   filter.from&&filter.through&&filter.kind==='purchase'&&Object.keys(filter).length===3&&
   Object.keys(query.filter).length===3&&query.filter.from===filter.from&&query.filter.through===filter.through&&query.filter.kind===filter.kind&&
   (metric==='operation_count'&&statistic==='sum'&&!Object.keys(options).length||
    metric==='gross_expenses'&&statistic==='sum'&&query.grouping==='none'&&!Object.keys(options).length||
    metric==='gross_expenses'&&(statistic==='mean'||statistic==='median')&&Object.keys(options).length===1&&options.statistic===statistic||
    metric==='gross_expenses'&&operationExtremum(query)&&Object.keys(options).length===2)){
   const operationIds=qualifying.map(o=>o.id).sort();
   const extrema=operationExtremum(query)&&value!==null?qualifying.flatMap((o,i)=>values[i]?.toString()===value?
     [{id:o.id,day:operationDay(o.date),label:o.displayName?.compositeLabel||o.classification.merchant.value||'Операция',merchant:o.classification.merchant.value,amountMinor:value}]:[]):null;
   if(new Set(operationIds).size===operationIds.length)
    observePurchaseStatistic(Object.freeze({metric,statistic,from:filter.from,through:filter.through,sum:answer.sum,value:answer.value,operationIds:Object.freeze(operationIds),...(extrema?{extrema:Object.freeze(extrema.map(r=>Object.freeze(r)))}:{})}));
 }
 // The operation identities come from the same terminal-part scan, not
 // preview points or the wider invalidation closure. Distinct observer ports
 // keep the pre-existing period-only witness from accepting new semantics.
 if((observeContributors||observePurchaseContributors||observeExpenseCategoryContributors||observeBankContributors||observeLedgerOperationList||observeScopedLedgerOperationList)&&qualifying.length<=1000&&query.comparison==='none'&&
  !countMetric(metric)&&filter.from&&filter.through&&
  filter.from===query.filter.from&&filter.through===query.filter.through){
  const calendar=observeContributors&&query.grouping==='none'&&Object.keys(filter).length===2&&
   (Object.keys(options).length===0&&statistic==='sum'||
    Object.keys(options).length===2&&statistic==='mean'&&options.analysisMode==='calendar_daily_mean');
  const samePurchaseFilter=observePurchaseContributors&&metric==='expenses'&&statistic==='sum'&&
   (query.grouping==='none'||query.grouping==='operation')&&Object.keys(options).length===0&&
   filter.kind==='purchase'&&filter.amountBasis==='absolute_operation'&&
   (filter.amountFrom!==undefined||filter.amountThrough!==undefined)&&
   Object.keys(filter).every(k=>['from','through','kind','amountBasis','amountFrom','amountThrough'].includes(k))&&
   Object.keys(filter).length===Object.keys(query.filter).length&&
   (Object.keys(filter) as (keyof typeof filter)[]).every(k=>filter[k]===query.filter[k]);
  const groupedSubcategories=query.grouping==='subcategory'&&Object.keys(options).length===1&&Number.isInteger(options.topN)&&
   options.topN!>=1&&options.topN!<=50;
  const exactCategory=observeExpenseCategoryContributors&&metric==='expenses'&&statistic==='sum'&&
   (query.grouping==='none'&&Object.keys(options).length===0||groupedSubcategories)&&filter.categoryIds?.length===1&&query.filter.categoryIds?.length===1&&
   filter.categoryIds[0]===query.filter.categoryIds[0];
  const keys=(n:number)=>Object.keys(query.filter).length===n&&Object.keys(filter).length===n;
  const subcategoryId=exactCategory&&!groupedSubcategories&&keys(4)&&filter.subcategoryIds?.length===1&&query.filter.subcategoryIds?.length===1&&
   filter.subcategoryIds[0]===query.filter.subcategoryIds[0]&&filter.subcategoryIds[0]!==filter.categoryIds![0]?filter.subcategoryIds[0]:undefined;
  const categoryId=exactCategory&&(keys(3)&&!Object.hasOwn(filter,'subcategoryIds')&&!Object.hasOwn(query.filter,'subcategoryIds')||subcategoryId)?
   filter.categoryIds![0]:undefined;
  const bankId=observeBankContributors&&statistic==='sum'&&query.grouping==='none'&&Object.keys(options).length===0&&
   Object.keys(query.filter).length===3&&Object.keys(filter).length===3&&filter.bankId===query.filter.bankId?filter.bankId:undefined;
  const list=observeLedgerOperationList&&query.grouping==='none'&&statistic==='sum'&&(metric==='expenses'||metric==='income')&&
   Object.keys(options).length===0&&keys(2)&&qualifying.length<=ledgerOperationListCap;
  // Distinct observer, never an expansion of the period-only /1 witness.
  const scopedList=observeScopedLedgerOperationList&&!observeLedgerOperationList&&query.grouping==='none'&&statistic==='sum'&&
   (metric==='expenses'||metric==='income')&&Object.keys(options).length===0&&qualifying.length<=ledgerOperationListCap&&(
   keys(3)&&((typeof filter.bankId==='string'&&filter.bankId===query.filter.bankId)||
    (filter.categoryIds?.length===1&&query.filter.categoryIds?.length===1&&filter.categoryIds[0]===query.filter.categoryIds[0]))||
   keys(4)&&typeof filter.merchant==='string'&&filter.merchant===query.filter.merchant&&filter.merchantExact===true&&query.filter.merchantExact===true);
  const receive=calendar?observeContributors:samePurchaseFilter?observePurchaseContributors:undefined;
  if((receive||categoryId||bankId||list||scopedList)&&(statistic==='sum'||statistic==='mean')){
   const ids=qualifying.map(op=>op.id).sort();
   if(new Set(ids).size===ids.length){
    const value=Object.freeze({metric,from:filter.from,through:filter.through,statistic,sum:stats.sum,operationIds:Object.freeze(ids)});
    const listObserver=list?observeLedgerOperationList:scopedList?observeScopedLedgerOperationList:undefined;
    if(listObserver){
     listObserver(value,Object.freeze(qualifying.map((o,i)=>Object.freeze({operationId:o.id,day:operationDay(o.date),contributionMinor:values[i]!.toString()}))));
    }
    if(samePurchaseFilter&&includePurchaseRows&&observePurchaseContributors&&qualifying.length<=50){
     // No second aggregation: values[i] is precisely the terminal-parts
     // contribution already counted in this SUM (never median-sorted here).
     const rows=qualifying.map((o,i)=>Object.freeze({operationId:o.id,day:operationDay(o.date),
      wholeMinor:o.amountMinor,contributionMinor:values[i]!.toString()})).sort((a,b)=>a.operationId.localeCompare(b.operationId));
     observePurchaseContributors(value,Object.freeze(rows));
    }else if(bankId&&observeBankContributors){
     observeBankContributors(Object.freeze({...value,statistic:'sum',bankId}));
    }else if(categoryId&&observeExpenseCategoryContributors&&categoryTerminals&&categoryTerminals.length<=4000){
     observeExpenseCategoryContributors(Object.freeze({...value,metric:'expenses',statistic:'sum',categoryId,...(subcategoryId?{subcategoryId}:{}),
      ...(groupedSubcategories?{grouping:'subcategory' as const}:{}),terminals:Object.freeze(categoryTerminals)}));
    }else receive?.(value);
   }
  }
 }
 return answer;
}

/** Shared classified stream evidence, with original account and category boundaries. */
export function recurringCategoryTypes(catalog:OperationsCatalog){
  const categoryTypes=new Map<string,'utilities'|'subscriptions'>();
  for(const category of catalog.categories){
   const name=category.name.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').trim();
   if(['коммунальные услуги','коммунальные платежи','жкх','жку'].includes(name))categoryTypes.set(category.id,'utilities');
   if(['подписки и цифровые сервисы','прочие подписки','подписки'].includes(name))categoryTypes.set(category.id,'subscriptions');
  }
 return categoryTypes;
}
export function recurringObservations(qualifying:readonly OperationRow[],catalog:OperationsCatalog,filter:Query['filter'],metric:'income'|'gross_expenses',options:{dateBasis?:'operation'|'posted';accountLabels?:boolean;strictReview?:boolean}={}){
 const categoryTypes=recurringCategoryTypes(catalog);
   const names=new Map(catalog.categories.map(c=>[c.id,c.name]));
   const parties=new Map(catalog.counterparties.map(c=>[c.id,c.name]));
   const fold=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').trim();
   const observations:FlowObservation[]=[];
   let unidentifiedCount=0,ambiguousCount=0,unusableDateCount=0;
   for(const o of qualifying){
    const d=options.dateBasis==='posted'?o.postedDate:o.date;
    if(!d||d.precision==='instant'&&typeof d.sourceOffsetMinutes!=='number'){unusableDateCount++;continue;}
    const counterparty=o.classification.counterparty.value,merchant=o.classification.merchant.value.trim();
    const label=counterparty&&parties.get(counterparty)||merchant;
    const identity=counterparty?'party:'+counterparty:merchant?'merchant:'+fold(merchant):null;
    if(!identity||!label){unidentifiedCount++;continue;}
    if(o.reviewReasons.includes('possible_duplicate')||(options.strictReview&&o.reviewReasons.length>0)){ambiguousCount++;continue;}
    const parts=o.parts.filter(p=>operationPartMatches(p,o,filter)&&(p.included||filter.includeExcluded)&&metricMatches(metric,p,o));
    const groups=new Map<string,{categoryId:string|null;categoryLabel:string;kind:FlowKind;amount:bigint}>();
    for(const p of parts){
     const n=metricAmount(metric,p,o);
     // A refund/reversal or negative income cannot prove a positive repeating
     // stream. An income reversal makes the operation ambiguous instead.
     if(n<=0n)continue;
     const id=p.subcategoryId??p.categoryId,categoryLabel=id?names.get(id)??'Без категории':'Без категории';
     const parent=p.categoryId?fold(names.get(p.categoryId)??''):'',category=fold(categoryLabel);
     const type=categoryTypes.get(id??'')??categoryTypes.get(p.categoryId??'');
     const kind:FlowKind=metric==='income'?([parent,category].includes('зарплата')?'salary_candidate':'income_candidate'):
      type==='subscriptions'?'subscription_candidate':type==='utilities'?'utility_candidate':
      o.classification.kind.value==='loan_payment'||o.classification.kind.value==='insurance'?'debt_candidate':'expense_candidate';
     const key=JSON.stringify([id,kind]),current=groups.get(key)??{categoryId:id,categoryLabel,kind,amount:0n};
     current.amount+=n;groups.set(key,current);
    }
    if(parts.some(p=>metricAmount(metric,p,o)<=0n)){ambiguousCount++;continue;}
    for(const g of groups.values())observations.push({accountId:o.accountId,identity,label:options.accountLabels?label+' ('+(catalog.accounts.find(x=>x.id===o.accountId)?.name??'Счёт')+')':label,categoryId:g.categoryId,categoryLabel:g.categoryLabel,kind:g.kind,date:operationDay(d),amountMinor:String(g.amount),operationId:o.id});
   }
 return {observations,diagnostics:{unidentifiedCount,ambiguousCount,unusableDateCount}};
}

export function operationExtremum(query:Query){
 const statistic=query.options?.statistic;
 return (statistic==='min'||statistic==='max')&&query.grouping==='operation'&&query.comparison==='none'&&
  query.metric==='gross_expenses'&&query.filter.kind==='purchase'&&query.options?.topN===1;
}

/** Group-level statistics use the exact drill-down filter, including comparison-only buckets. */
export function decorateAnalysis(query:Query,rows:OperationRow[],catalog:OperationsCatalog,result:WidgetResult,asOf?:string,select:OperationSelector=createOperationSelector(rows,catalog),observeContributors?:ObserveMetricContributors,observePurchaseContributors?:ObservePurchaseContributors,includePurchaseRows=false,observeExpenseCategoryContributors?:ObserveExpenseCategoryContributors,observeBankContributors?:ObserveBankContributors,observePurchaseStatistic?:ObservePurchaseStatistic,observeLedgerOperationList?:ObserveLedgerOperationList,observeScopedLedgerOperationList?:ObserveLedgerOperationList){
 const analysis=analyzeFinancialRows(query,rows,catalog,result,asOf,select,observeContributors,observePurchaseContributors,includePurchaseRows,observeExpenseCategoryContributors,observeBankContributors,observePurchaseStatistic,observeLedgerOperationList,observeScopedLedgerOperationList),stat=query.options?.statistic;
 if(operationExtremum(query)&&result.tablePoints){
  const extrema=analysis.value===null?[]:result.tablePoints.filter(point=>point.values[query.metric]===analysis.value);
  const previewSize=50;
  result.points=extrema.slice(0,previewSize);
  result.tablePoints=extrema;
  result.groupCount=extrema.length;
  result.analysis='Покупок с этим значением: '+extrema.length+'.'+
    (extrema.length>previewSize?' Первые '+previewSize+' показаны в ответе.':'');
  return analysis;
 }
 if(stat&&stat!=='sum')for(const p of new Set([...(result.points??[]),...(result.tablePoints??[])])){
  const options={statistic:stat,...(query.options?.analysisMode==='calendar_daily_mean'?{analysisMode:'calendar_daily_mean' as const}:{})};
  const current=analyzeFinancialRows({...query,comparison:'none',options},rows,catalog,{...result,filter:p.filter,comparisonFilter:null,totals:p.values},undefined,select);
  p.values={...p.values,[query.metric]:current.value??'0'};
  if(p.previousFilter){const previous=analyzeFinancialRows({...query,comparison:'none',options},rows,catalog,{...result,filter:p.previousFilter,comparisonFilter:null,totals:p.previous},undefined,select);p.previous={...p.previous,[query.metric]:previous.value??'0'};}
 }
 if(result.comparisonFilter&&analysis.value!==null){
  const previous=analysis.previousValue===undefined?result.previousTotals[query.metric]??'0':analysis.previousValue;
  if(previous!==null){
   analysis.comparison={previousValue:previous,difference:(BigInt(analysis.value)-BigInt(previous)).toString(),...(query.options?.analysisMode?{percentageChange:percentageChange(analysis.value,previous)}:{})};
   if(analysis.statistic==='sum'&&!query.options?.groupFilter&&!['none','operation','time'].includes(query.grouping)){
    // The complete server-side groups include comparison-only buckets and
    // groups outside the chart's top-N. Never infer maxima from a preview.
    const points=result.tablePoints??(result.points.length===result.groupCount?result.points:[]);
    for(const p of points){const difference=BigInt(p.values[query.metric]??'0')-BigInt(p.previous[query.metric]??'0'),change={label:p.label,difference:difference.toString(),filter:p.filter};
     if(difference>0n&&(!analysis.comparison.largestIncrease||difference>BigInt(analysis.comparison.largestIncrease.difference)))analysis.comparison.largestIncrease=change;
     if(difference<0n&&(!analysis.comparison.largestDecrease||difference<BigInt(analysis.comparison.largestDecrease.difference)))analysis.comparison.largestDecrease=change;
    }
   }
  }
 }
 if(query.options?.groupFilter){
  analysis.notes.push('Условия применены после группировки. Общий итог относится к исходной выборке.');
  if(result.undeterminedGroupCount)analysis.notes.push('Недостаточно данных для оценки условий в '+result.undeterminedGroupCount+' группах.');
  else if(result.selectedGroupTotalMinor!==undefined)analysis.notes.push(selectedGroupTotalLabel+' — '+factDisplay(result.selectedGroupTotalMinor,'money')+'.');
 }
 const mode=query.options?.analysisMode;
 if(mode==='category_declines'){
  if(query.metric!=='expenses'||query.grouping!=='category'||!result.comparisonFilter||!result.tablePoints)throw new TypeError('ANALYSIS_DECLINE_SCOPE_REQUIRED');
  const delta=(p:typeof result.points[number])=>BigInt(p.values.expenses??'0')-BigInt(p.previous.expenses??'0');
  const ranked=result.tablePoints.filter(p=>delta(p)<0n).sort((a,b)=>delta(a)<delta(b)?-1:delta(a)>delta(b)?1:a.label.localeCompare(b.label,'ru')||a.key.localeCompare(b.key));
  result.tablePoints=ranked;result.groupCount=ranked.length;result.points=ranked.slice(0,query.options?.topN??5);result.chart='table';
  if(analysis.comparison&&ranked[0])analysis.comparison.largestDecrease={label:ranked[0].label,difference:delta(ranked[0]).toString(),filter:ranked[0].filter};
  result.analysis=ranked.length?'Категории отсортированы по уменьшению чистых расходов относительно базового периода. Общий итог учитывает все категории.':'По сохранённым операциям категорий со снижением расходов не найдено. Общий итог учитывает все категории.';
  analysis.notes.push(result.analysis+' Сопоставляются выбранные даты, будущие дни не включаются. Неполный месяц не означает завершённый месяц. Равные изменения упорядочены по названию и идентификатору. Полнота выписок не подтверждена.');
 }else if(mode==='top_category_share'){
  const n=query.options?.topN;
  if(query.metric!=='expenses'||query.grouping!=='category'||query.comparison!=='none'||!result.tablePoints||n===undefined||!Number.isInteger(n)||n<1||n>50)throw new TypeError('ANALYSIS_CATEGORY_SHARE_SCOPE_REQUIRED');
  const amount=(p:typeof result.points[number])=>BigInt(p.values.expenses??'0');
  const ranked=result.tablePoints.filter(p=>p.key!=='uncategorized'&&amount(p)>0n).sort((a,b)=>amount(a)>amount(b)?-1:amount(a)<amount(b)?1:a.label.localeCompare(b.label,'ru')||a.key.localeCompare(b.key));
  const top=ranked.slice(0,n),total=BigInt(analysis.sum),subtotal=top.reduce((s,p)=>s+amount(p),0n);
  const percentage=total>0n&&subtotal<=total&&result.tablePoints.every(p=>amount(p)>=0n)?rounded(subtotal*10000n,total):null;
  analysis.categoryShare={topMinor:String(subtotal),totalMinor:String(total),percentageBps:percentage===null?null:String(percentage),count:top.length};
  result.points=top;result.tablePoints=top;result.groupCount=top.length;result.chart='table';
  result.analysis=percentage===null?'Доля не определяется: нулевой, отрицательный итог или отрицательные чистые расходы в отдельных группах.':'Доля '+top.length+' крупнейших категорий: '+String(percentage/100n)+','+String(percentage%100n).padStart(2,'0')+'%.';
  analysis.notes.push(result.analysis+' Знаменатель — все чистые расходы выбранного периода, включая операции без категории. Возвраты и компенсации уменьшают чистые расходы. Полнота выписок не подтверждена.');
 }else if(mode==='expense_month_ranking'){
  if(query.metric!=='expenses'||query.grouping!=='time'||query.comparison!=='none'||result.granularity!=='month'||!result.tablePoints)throw new TypeError('ANALYSIS_MONTH_RANK_SCOPE_REQUIRED');
  const amount=(p:typeof result.points[number])=>BigInt(p.values.expenses??'0');
  const ranked=result.tablePoints.filter(p=>select({...p.filter,metric:'expenses'}).length>0).sort((a,b)=>amount(a)>amount(b)?-1:amount(a)<amount(b)?1:a.key.localeCompare(b.key));
  result.tablePoints=ranked;result.groupCount=ranked.length;result.points=ranked.slice(0,query.options?.topN??12);result.chart='table';
  result.analysis=ranked.length?'Месяцы с учтёнными расходами отсортированы по сумме чистых расходов, при равенстве — по дате.':'В выбранном периоде нет наблюдаемых расходов для ранжирования.';
  analysis.notes.push(result.analysis+' Месяцы без подходящих операций не ранжируются: отсутствие записей не доказывает отсутствие расходов. Полнота выписок не подтверждена.');
 }
 if(mode==='calendar_daily_mean')result.analysis=(analysis.calendarDays===0?'В выбранном интервале нет подходящих календарных дней; среднее не определено.':'Сумма чистых расходов разделена на '+analysis.calendarDays+(result.filter.weekdays?.length?' выбранных дней недели.':' календарных дней выбранного периода.'))+(analysis.previousCalendarDays!==undefined?' Базовый период рассчитан отдельно по '+analysis.previousCalendarDays+' подходящим календарным дням.':'');
 return analysis;
}
