/** Typed period totals, not capital or confirmed monthly rates. */
import {factDisplay} from '../report.ts';
import type {Fact} from '../report.ts';
import type {CompositionResult} from './tasks.ts';
import {specialReportFactDescriptors} from './composition-fact-registry.ts';
export function specialReportFacts(result:CompositionResult,index:number):Fact[]{
 if(result.kind!=='monthly_report'&&result.kind!=='savings_review')return [];
 const descriptors=specialReportFactDescriptors[result.kind],facts:Fact[]=[];
 const add=(key:string,value:string|null|undefined,periodMonths?:number)=>{
  const d=descriptors[key];
  if(!d||typeof value!=='string'||! /^-?(?:0|[1-9]\d*)$/u.test(value))return;
  facts.push({ref:'s'+index+'.'+key,label:d.label,value,unit:'money',display:factDisplay(value,'money'),flow:true,flowRole:'period_total',...(periodMonths?{periodMonths}:{})});
 };
 if(result.kind==='monthly_report'){
  for(const [offset,key,metric] of [[0,'report_expenses','expenses'],[2,'report_loan_payments','loan_payments']] as const){
   const section=result.answer.report?.sections[offset],a=section?.answer;
   if(!a?.result||a.query?.metric!==metric||!a.analysis||a.analysis.statistic!=='sum'||a.analysis.count<=0||a.analysis.value!==a.result.totals[metric])continue;
   add(key,a.analysis.value);
  }
 }else{
  const e=result.review.evidence;
  if(!e||result.review.clarification)return [];
  add('saved_plan_base',e.baseline.baseMinor);
  add('planned_saving',e.baseline.plannedMinor);
  if(e.kind==='comparison'&&e.actualCount>0){add('actual_expenses',e.actualMinor,1);add('observed_saving',e.achievedMinor,1);add('savings_variance',e.varianceMinor,1);}
 }
 return facts;
}
