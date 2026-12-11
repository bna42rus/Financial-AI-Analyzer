/** Aggregate conditions and exact hypothetical edits of an existing report. */
import {foldSource} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import {calculatorRublesMinor} from '../calculators.ts';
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
export type ParsedAggregate =
 |{mode:'merchant_threshold';period?:string;sumAbove:string;purchaseAtMost:string}
 |{mode:'daily_without_largest';period?:string}
 |{mode:'cohort_refund_share';period?:string}
 |{mode:'other_transfer_frequency';period?:string};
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
 const task=state.history.find((t):t is ReadTask=>t.kind==='read'&&t.handle===state.active);
 if(!task||state.pending||state.running||state.failure||task.dataRevision!==env.dataRevision||canonicalGlobal(task.node.global)!==canonicalGlobal(env.global))
  return fail('TASK_REPORT_EXCLUSION_STALE');
 const q=task.node.query,o=q.options,f=task.result.filter,total=task.result.totals.expenses;
 if(q.metric!=='expenses'||q.comparison!=='none'||task.result.comparisonFilter!==null||o?.statistic&&o.statistic!=='sum'||o?.purpose&&o.purpose!=='summary'||o?.analysisMode||o?.groupFilter||o?.dateBasis==='posted'||o?.topN||!f.from||!f.through||f.calendarBasis==='posted'||f.postedFrom||f.postedThrough||total===undefined)
  return fail('TASK_REPORT_EXCLUSION_SCOPE');
 const minor=amount(literal);if(BigInt(minor)<=0n)return fail('TASK_AMOUNT_LITERAL_REQUIRED');
 return {mode:'report_exclude_purchase',period:{from:f.from,through:f.through},scopeFilter:structuredClone(f),expectedTotalMinor:total,expectedCount:task.result.operationCount,amountMinor:minor};
}
