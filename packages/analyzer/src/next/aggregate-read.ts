/** Aggregate conditions and exact hypothetical edits of an existing report. */
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {isExactPeriodLiteral,historicalReadPeriodExpression as periodExpression,quotedRolePeriod} from './period.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {parseQuotedMoney} from '../money-literals.ts';
import {questionQuote} from '../task-literals.ts';
import {assertClosedSchema} from '../closed-schema.ts';
import {factDisplay} from '../fact-display.ts';
import type {Fact} from '../report.ts';
import {canonicalGlobal} from './financial-equality.ts';
import type {OperationsFilter} from '../../../finance-core/src/operations.ts';
import type {Environment,State,ReadTask} from './tasks.ts';
type Period={from:string;through:string};
export type AggregateRead =
 |{mode:'merchant_threshold';period:Period;sumAboveMinor:string;purchaseAtMostMinor:string}
 |{mode:'daily_without_largest';period:Period}
 |{mode:'cohort_refund_share';period:Period;next:Period}
 |{mode:'other_transfer_frequency';period:Period}
 |{mode:'report_exclude_purchase';period:Period;scopeFilter:OperationsFilter;expectedTotalMinor:string;expectedCount:number;amountMinor:string};
export type RefundCohortRead=Extract<AggregateRead,{mode:'cohort_refund_share'}>;
export type RefundCohortSummary={purchaseMinor:string;returnedMinor:string;shareBps:string};
export type AggregateResult={text:string;cohort?:RefundCohortSummary};
type RefundWindowQuote={kind:'period'|'following_month';quote:string};
export type CohortEditSubject={kind:'cohort_edit';purchaseQuote:string|null;refundWindow:RefundWindowQuote|null};
export type ParsedAggregate =
 |{mode:'merchant_threshold';period?:string;sumAbove:string;purchaseAtMost:string}
 |{mode:'daily_without_largest';period?:string}
 |{mode:'cohort_refund_share';period?:string}
 |{mode:'other_transfer_frequency';period?:string};
export type AggregateReadSubject={kind:'aggregate_read';analysis:
 |{mode:'cohort_refund_share';purchaseQuote:string;refundWindow:RefundWindowQuote}
 |{mode:'daily_without_largest';periodQuote:string;exclusionQuote:string;divisorQuote:string}
 |{mode:'report_exclude_purchase';reportQuote:string;amountQuote:string;refundQuote:string}};

const quote={type:'string',minLength:1,maxLength:160};
const enumeration=(...values:string[])=>({type:'string',enum:values});
const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const windowQuoteSchema=closed({kind:enumeration('period','following_month'),quote});
const cohortModeSchema=closed({mode:enumeration('cohort_refund_share'),purchaseQuote:quote,refundWindow:windowQuoteSchema});
export const cohortEditSubjectSchema=closed({kind:enumeration('cohort_edit'),purchaseQuote:{anyOf:[quote,{type:'null'}]},refundWindow:{anyOf:[windowQuoteSchema,{type:'null'}]}});
export const cohortReadSubjectSchema=closed({kind:enumeration('aggregate_read'),analysis:cohortModeSchema});
export const aggregateReadSubjectSchema=closed({kind:enumeration('aggregate_read'),analysis:{anyOf:[
 cohortModeSchema,
 closed({mode:enumeration('daily_without_largest'),periodQuote:quote,exclusionQuote:quote,divisorQuote:quote}),
 closed({mode:enumeration('report_exclude_purchase'),reportQuote:quote,amountQuote:quote,refundQuote:quote}),
]}});
const unsigned={type:'string',pattern:'^(?:0|[1-9][0-9]{0,29})$'};
const aggregateResultSchema={...closed({text:{type:'string',minLength:1,maxLength:4000},cohort:closed({purchaseMinor:unsigned,returnedMinor:unsigned,shareBps:unsigned})}),required:['text']};
export function refundCohortSummary(purchase:bigint,returned:bigint):RefundCohortSummary{
 if(purchase<=0n||returned<0n||returned>purchase)throw new TypeError('TASK_RESULT_KIND_MISMATCH');
 return {purchaseMinor:purchase.toString(),returnedMinor:returned.toString(),shareBps:((returned*10000n+purchase/2n)/purchase).toString()};
}
export function validRefundCohortResult(result:AggregateResult):boolean{
 try{
  assertClosedSchema(result,aggregateResultSchema);
  if(!result.cohort)return true;
  const {purchaseMinor,returnedMinor,shareBps}=result.cohort;
  return refundCohortSummary(BigInt(purchaseMinor),BigInt(returnedMinor)).shareBps===shareBps;
 }catch{return false;}
}
export const cohortRefundFactFields={
 cohort_purchase_total:{field:'purchaseMinor',label:'Валовая сумма покупок когорты',unit:'money'},
 cohort_refund_total:{field:'returnedMinor',label:'Подтверждённые возвраты по когорте',unit:'money'},
 cohort_refund_share:{field:'shareBps',label:'Доля подтверждённых возвратов',unit:'percent'},
} as const;
export function cohortRefundFacts(result:AggregateResult,index:number):Fact[]{
 const facts=result.cohort;
 return facts?Object.entries(cohortRefundFactFields).map(([key,{field,label,unit}])=>({ref:'s'+index+'.'+key,label,unit,value:facts[field],display:factDisplay(facts[field],unit)})):[];
}
export function isAggregateRead(request:{mode:string}):request is AggregateRead{
 return ['merchant_threshold','daily_without_largest','cohort_refund_share','other_transfer_frequency','report_exclude_purchase'].includes(request.mode);
}
const clean=(s:string)=>foldSource(s).replace(/[.!?]+$/u,'');
const cash='([\\d ]{1,40}(?:[.,]\\d{1,2})?)(?: (?:рублей|рубля|рубль|₽))?';
const optional='(?: ((?:за|с|в) .+))?$';
export function parseAggregateRead(question:string):ParsedAggregate|null{
 const q=clean(question);if(q.length>1000)return null;
 const merchant=new RegExp('^(?:где|в каких магазинах) сумма(?: чистых)?(?: расходов)? больше '+cash+',? а (?:ни одной |отдельной )?покупки дороже '+cash+' нет'+optional,'u').exec(q);
 if(merchant)return {mode:'merchant_threshold',sumAbove:merchant[1]!,purchaseAtMost:merchant[2]!,period:merchant[3]};
 const daily=/^(?:посчитай |покажи )?(?:средние )?расходы (?:на|за календарный) день без крупнейшей покупки(?: ((?:за|с|в) .+?))?,? раздели на все дни месяца(?: ((?:за|с|в) .+))?$/u.exec(q);
 if(daily&&!(daily[1]&&daily[2]))return {mode:'daily_without_largest',period:daily[1]??daily[2]};
 const refund=/^какой процент расходов(?: на покупки)?(?: ((?:за|с|в) .+?))? вернули в следующем месяце$/u.exec(q);
 if(refund)return {mode:'cohort_refund_share',period:refund[1]};
 const transfers=/^(?:кому (?:я )?переводил(?:а)? чаще всего|кому чаще всего отправлял(?:а)? переводы),? (?:но |только )?(?:своим счетам не считай|без переводов между моими счетами)(?: ((?:за|с|в) .+))?$/u.exec(q);
 if(transfers)return {mode:'other_transfer_frequency',period:transfers[1]};
 return null;
}
const fail=(code:string):never=>{throw new TypeError(code);};
function amount(value:string){
 try{return calculatorRublesMinor(value.replace(/\s/gu,''));}catch{return fail('TASK_AMOUNT_LITERAL_REQUIRED');}
}
export function completeMonth(p:Period):boolean{
 if(!p.from.endsWith('-01')||p.from.slice(0,7)!==p.through.slice(0,7))return false;
 const d=new Date(p.from+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1,0);return d.toISOString().slice(0,10)===p.through;
}
function followingMonth(p:Period):Period{
 const start=new Date(p.from+'T00:00:00Z');start.setUTCMonth(start.getUTCMonth()+1);
 const end=new Date(start);end.setUTCMonth(end.getUTCMonth()+1,0);
 return {from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};
}
function quotedClosedPeriod(quote:string,env:Environment,prior?:Period):Period{
 const {from,through}=quotedRolePeriod(quote,env.question,env.date,prior);
 if(!from||!through||through>env.date)return fail('TASK_PERIOD_UNSUPPORTED');
 return {from,through};
}
function refundPeriod(period:Period,window:RefundWindowQuote,env:Environment,prior?:Period):Period{
 const evidence=questionQuote(window.quote,env.question);
 if(window.kind==='period')return quotedClosedPeriod(evidence,env,prior);
 if(!completeMonth(period)||!/(?:следующ\p{L}+\s+месяц|месяц\p{L}*\s+(?:спустя|позже|после)|через\s+месяц)/u.test(foldSource(evidence)))return fail('TASK_PERIOD_UNSUPPORTED');
 const next=followingMonth(period);
 if(next.through>=env.date)return fail('TASK_PERIOD_UNSUPPORTED');
 return next;
}
function checkCohortSpans(purchaseQuote:string,windowQuote:string,question:string){
 const purchaseSpans=sourceOccurrences(purchaseQuote,question);
 if(!sourceOccurrences(windowQuote,question).some(span=>purchaseSpans.some(p=>span.end<=p.start||p.end<=span.start)))
  return fail('TASK_PERIOD_EVIDENCE_AMBIGUOUS');
}
export function resolveCohortEdit(subject:CohortEditSubject,prior:RefundCohortRead,env:Environment):RefundCohortRead{
 if(!subject.purchaseQuote&&!subject.refundWindow)return fail('TASK_EVIDENCE_MISSING');
 if(subject.purchaseQuote&&subject.refundWindow)checkCohortSpans(subject.purchaseQuote,subject.refundWindow.quote,env.question);
 const source=foldSource(env.question);
 const verifyRole=(quote:string,opposite:string)=>{
  const spans=sourceOccurrences(quote,env.question);
  const explicitRole=/(?:период|окно|даты) (покупок|возвратов)(?:\s+(?:на|теперь|только|за|в|будет|составит))*\s*$/u;
  if(spans.length&&spans.every(span=>explicitRole.exec(source.slice(0,span.start))?.[1]===opposite))return fail('TASK_PERIOD_EVIDENCE_MISMATCH');
 };
 if(subject.purchaseQuote)verifyRole(subject.purchaseQuote,'возвратов');
 if(subject.refundWindow)verifyRole(subject.refundWindow.quote,'покупок');
 const period=subject.purchaseQuote?quotedClosedPeriod(subject.purchaseQuote,env,prior.period):prior.period;
 const next=subject.refundWindow?refundPeriod(period,subject.refundWindow,env,prior.next):prior.next;
 return {mode:prior.mode,period:structuredClone(period),next:structuredClone(next)};
}
/** Resolve the model's operation and individual literal roles using the
 * same calendar and saved report guards as the deterministic route. */
export function resolveAggregateSubject(subject:AggregateReadSubject,env:Environment,state?:State):AggregateRead{
 const request=subject.analysis;
 if(request.mode==='report_exclude_purchase'){
  if(!state)return fail('TASK_REPORT_EXCLUSION_STALE');
  const report=foldSource(questionQuote(request.reportQuote,env.question)),refund=foldSource(questionQuote(request.refundQuote,env.question));
  if(!/отчет|сводк|расчет|выборк/u.test(report)||!/возврат/u.test(refund))return fail('TASK_EVIDENCE_MISSING');
  const literal=questionQuote(request.amountQuote,env.question);
  let minor:string;
  try{minor=parseQuotedMoney(literal,env.question);}catch{return fail('TASK_AMOUNT_LITERAL_REQUIRED');}
  return reportExclusionFromMinor(minor,state,env);
 }
 if(request.mode==='daily_without_largest'){
  const period=quotedClosedPeriod(request.periodQuote,env);
  if(!completeMonth(period)||period.through>=env.date)return fail('TASK_PERIOD_UNSUPPORTED');
  const exclusion=foldSource(questionQuote(request.exclusionQuote,env.question));
  const divisor=foldSource(questionQuote(request.divisorQuote,env.question));
  if(!/(?:крупнейш|сам\p{L}+\s+(?:дорог|крупн)|максимальн)/u.test(exclusion)||!/(?:все\s+(?:календарн\p{L}+\s+)?дни|кажд\p{L}+\s+календарн\p{L}+\s+день|календарн\p{L}+\s+(?:день|дн\p{L}*))/u.test(divisor))return fail('TASK_EVIDENCE_MISSING');
  return {mode:request.mode,period};
 }
 const period=quotedClosedPeriod(request.purchaseQuote,env),window=request.refundWindow;
 checkCohortSpans(request.purchaseQuote,window.quote,env.question);
 return {mode:request.mode,period,next:refundPeriod(period,window,env)};
}
export function resolveAggregateRead(parsed:ParsedAggregate,env:Environment):AggregateRead{
 let period:OperationsFilter;
 if(parsed.period){
  if(!isExactPeriodLiteral(parsed.period,env.date))return fail('TASK_PERIOD_UNSUPPORTED');
  period=periodExpression(parsed.period,parsed.period,env.date);
 }else period=env.global.filter;
 if(!period.from||!period.through||period.from>env.date)return fail('TASK_PERIOD_UNSUPPORTED');
 const p={from:period.from,through:period.through};
 if(parsed.mode==='merchant_threshold')return {mode:parsed.mode,period:p,sumAboveMinor:amount(parsed.sumAbove),purchaseAtMostMinor:amount(parsed.purchaseAtMost)};
 if(parsed.mode==='other_transfer_frequency')return {mode:parsed.mode,period:p};
 if(!completeMonth(p)||p.through>=env.date)return fail('TASK_PERIOD_UNSUPPORTED');
 if(parsed.mode==='daily_without_largest')return {mode:parsed.mode,period:p};
 const next=followingMonth(p);if(next.through>=env.date)return fail('TASK_PERIOD_UNSUPPORTED');
 return {mode:'cohort_refund_share',period:p,next};
}
export function reportExclusionLiteral(question:string):string|null{
 const m=new RegExp('^(?:убери|исключи) из (?:этого |предыдущего )?(?:отчета|расчета) только (?:ту |эту )?покупку на '+cash+',? (?:но )?возврат(?:ы)? оставь$','u').exec(clean(question));
 return m?m[1]!:null;
}
export function resolveReportExclusion(literal:string,state:State,env:Environment):AggregateRead{
 return reportExclusionFromMinor(amount(literal),state,env);
}
function reportExclusionFromMinor(minor:string,state:State,env:Environment):AggregateRead{
 const task=state.history.find((t):t is ReadTask=>t.kind==='read'&&t.handle===state.active);
 if(!task||state.pending||state.running||state.failure||task.dataRevision!==env.dataRevision||canonicalGlobal(task.node.global)!==canonicalGlobal(env.global))
  return fail('TASK_REPORT_EXCLUSION_STALE');
 const q=task.node.query,o=q.options,f=task.result.filter,total=task.result.totals.expenses;
 if(q.metric!=='expenses'||q.comparison!=='none'||task.result.comparisonFilter!==null||o?.statistic&&o.statistic!=='sum'||o?.purpose&&o.purpose!=='summary'||o?.analysisMode||o?.groupFilter||o?.dateBasis==='posted'||o?.topN||!f.from||!f.through||f.calendarBasis==='posted'||f.postedFrom||f.postedThrough||total===undefined)
  return fail('TASK_REPORT_EXCLUSION_SCOPE');
 if(BigInt(minor)<=0n)return fail('TASK_AMOUNT_LITERAL_REQUIRED');
 return {mode:'report_exclude_purchase',period:{from:f.from,through:f.through},scopeFilter:structuredClone(f),expectedTotalMinor:total,expectedCount:task.result.operationCount,amountMinor:minor};
}
