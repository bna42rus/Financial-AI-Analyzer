/** Independent observational streams. Do not equate repeated shopping,
 * a category or a merchant with a confirmed contract or a future payment. */
import {dateFact} from '../../finance-core/src/model.ts';
export type FlowKind='salary_candidate'|'income_candidate'|'subscription_candidate'|'utility_candidate'|'debt_candidate'|'expense_candidate';
export type FlowObservation={accountId:string;identity:string;label:string;categoryId:string|null;categoryLabel:string;kind:FlowKind;date:string;amountMinor:string;operationId:string};
export type RecurringFlow={label:string;categoryLabel:string;kind:FlowKind;cadence:'weekly'|'fixed_days'|'monthly'|'twice_monthly'|'quarterly'|'annual'|'annual_candidate'|'irregular';count:number;firstDate:string;lastDate:string;minimumMinor:string;maximumMinor:string;typicalMinor:string;observedMonthlyMinimumMinor?:string;observedMonthlyMaximumMinor?:string;monthlyEstimateMinor?:string;nextDate?:string;status:'observed_pattern'|'insufficient_or_irregular'|'overdue_or_stale';increase?:{previousMinor:string;lastMinor:string};sameAmountCloseDates?:[string,string];totalMinor?:string;previousDate?:string;closeAmountMinor?:string};
export type RecurringFlowEvidence={version:'recurring-flows/1';flows:RecurringFlow[];limited:boolean;unidentifiedCount:number;ambiguousCount:number;unusableDateCount:number};
const dayMs=86400000;
function index(s:string){dateFact({precision:'day',date:s});return Date.parse(s+'T00:00:00Z')/dayMs;}
const iso=(n:number)=>new Date(n*dayMs).toISOString().slice(0,10);
const month=(s:string)=>Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;
function calendarDate(m:number,d:number){
 const result=new Date(0);result.setUTCFullYear(Math.floor(m/12),m%12+1,0);result.setUTCDate(Math.min(result.getUTCDate(),d));return result.toISOString().slice(0,10);
}
const cmp=(a:bigint,b:bigint)=>a<b?-1:a>b?1:0;
const med=(v:bigint[])=>v.length%2?v[(v.length-1)/2]!:(v[v.length/2-1]!+v[v.length/2]!+1n)/2n;
const rounded=(n:bigint,d:bigint)=>(n+d/2n)/d;
function anchor(dates:string[]){
 // Fixed calendar anchors include February clamping and end of month.
 const matches=Array.from({length:31},(_,i)=>i+1).filter(d=>dates.every(s=>calendarDate(month(s),d)===s));
 if(matches.length===1)return matches[0]!;
 // End of month is an observed convention only if all dates are EOM.
 // If all observed months are short, a higher fixed day is indistinguishable;
 // defer exact dates rather than assert the convention.
 return null;
}
function approximateAnchor(dates:string[]){
 return Array.from({length:31},(_,i)=>i+1).some(d=>dates.every(s=>Math.abs(index(calendarDate(month(s),d))-index(s))<=3));
}
function cadenceFor(dates:string[]){
 const unique=new Set(dates);
 if(unique.size!==dates.length)return {cadence:'irregular' as const};
 const buckets=new Map<number,string[]>();
 for(const date of dates){const m=month(date),v=buckets.get(m)??[];v.push(date);buckets.set(m,v);}
 const months=[...buckets.keys()],step=months[1]===undefined?0:months[1]-months[0]!;
 const sequential=months.length>=3&&months.slice(1).every((m,i)=>m-(months[i]!)===step);
 if(sequential&&step===1&&months.every(m=>buckets.get(m)!.length===2)){
  const a=months.map(m=>buckets.get(m)![0]!),b=months.map(m=>buckets.get(m)![1]!);
  const x=anchor(a),y=anchor(b);
  if(a.every((s,i)=>index(b[i]!)-index(s)>=7)&&approximateAnchor(a)&&approximateAnchor(b))return {cadence:'twice_monthly' as const,anchors:x!==null&&y!==null?[x,y]:undefined,monthStep:1};
 }
 if(sequential&&months.length===dates.length&&[1,3,12].includes(step)&&approximateAnchor(dates)){
  const d=anchor(dates);
  return {cadence:step===1?'monthly' as const:step===3?'quarterly' as const:'annual' as const,anchors:d===null?undefined:[d],monthStep:step};
 }
 const gaps=dates.slice(1).map((s,i)=>index(s)-index(dates[i]!));
 if(dates.length===2&&months.length===2&&step===12&&approximateAnchor(dates))return {cadence:'annual_candidate' as const};
 if(gaps.length>=2&&gaps[0]!>=7&&gaps[0]!<=366&&gaps.every(g=>g===gaps[0]))return {cadence:gaps[0]===7?'weekly' as const:'fixed_days' as const,interval:gaps[0]!};
 return {cadence:'irregular' as const};
}
/** Shared cadence rule for historical partitions. It does not imply a contract or future payment. */
export function observedRecurringCadence(dates:readonly string[]){const result=cadenceFor([...dates].sort());return result.cadence==='irregular'||result.cadence==='annual_candidate'?null:result.cadence;}
/** All money is in integer minor units. No imputed missing dates/amounts. */
export function detectRecurringFlows(observations:readonly FlowObservation[],asOf:string,diagnostics:{unidentifiedCount:number;ambiguousCount:number;unusableDateCount:number},details?:{includeSingles?:boolean}):RecurringFlowEvidence{
 index(asOf);
 const groups=new Map<string,FlowObservation[]>();
 const seen=new Set<string>(),end=index(asOf);
 let limited=false;
 if(observations.length>50000)return {version:'recurring-flows/1',flows:[],limited:true,...diagnostics};
 for(const o of observations){
  if(index(o.date)>end||!/^[1-9]\d*$/u.test(o.amountMinor))continue;
  const key=JSON.stringify([o.accountId,o.identity,o.categoryId,o.kind]);
  const rowKey=JSON.stringify([key,o.operationId]);if(seen.has(rowKey))throw new TypeError('RECURRING_DUPLICATE_OBSERVATION');seen.add(rowKey);
  const entries=groups.get(key)??[];entries.push(o);groups.set(key,entries);
 }
 if(groups.size>5000)return {version:'recurring-flows/1',flows:[],limited:true,...diagnostics};
 const flows:RecurringFlow[]=[];
 for(const a of groups.values()){
  if(a.length<2&&!details?.includeSingles)continue;
  if(a.length>1000){limited=true;continue;}
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.operationId.localeCompare(y.operationId));
  const dates=a.map(o=>o.date),amounts=a.map(o=>BigInt(o.amountMinor)).sort(cmp),first=dates[0]!,last=dates.at(-1)!;
  const schedule=cadenceFor(dates),cadence=schedule.cadence;
  const status:RecurringFlow['status']=cadence==='irregular'||cadence==='annual_candidate'?'insufficient_or_irregular':'observed_pattern';
  const f:RecurringFlow={label:a[0]!.label,categoryLabel:a[0]!.categoryLabel,kind:a[0]!.kind,cadence,count:a.length,firstDate:first,lastDate:last,minimumMinor:String(amounts[0]),maximumMinor:String(amounts.at(-1)),typicalMinor:String(med(amounts)),status};
  if(details){f.totalMinor=String(amounts.reduce((x,y)=>x+y,0n));if(a.length>1)f.previousDate=a.at(-2)!.date;}
  if(cadence==='monthly'||cadence==='twice_monthly'){
   const byMonth=new Map<number,bigint>();
   for(const o of a)byMonth.set(month(o.date),(byMonth.get(month(o.date))??0n)+BigInt(o.amountMinor));
   const observed=[...byMonth.values()].sort(cmp);
   f.observedMonthlyMinimumMinor=String(observed[0]);f.observedMonthlyMaximumMinor=String(observed.at(-1));
   if(observed[0]===observed.at(-1))f.monthlyEstimateMinor=String(observed[0]);
  }else if(schedule.interval&&amounts[0]===amounts.at(-1))f.monthlyEstimateMinor=String(rounded(amounts[0]!*365n,BigInt(schedule.interval)*12n));
  else if((cadence==='quarterly'||cadence==='annual')&&amounts[0]===amounts.at(-1))f.monthlyEstimateMinor=String(rounded(amounts[0]!,BigInt(schedule.monthStep!)));
  // Report near-equal dates and rate changes only within this stream.
  const lastByAmount=new Map<string,string>();
  for(const entry of a){const prev=lastByAmount.get(entry.amountMinor);if(prev&&index(entry.date)-index(prev)<=2){f.sameAmountCloseDates=[prev,entry.date];if(details)f.closeAmountMinor=entry.amountMinor;}lastByAmount.set(entry.amountMinor,entry.date);}
  if(a.length>=3&&cadence!=='irregular'&&cadence!=='annual_candidate'&&cadence!=='twice_monthly'){
   const recent=a.slice(-3).map(o=>BigInt(o.amountMinor));
   if(recent[0]===recent[1]&&recent[2]!>recent[1]!)f.increase={previousMinor:String(recent[1]),lastMinor:String(recent[2])};
  }
  let next:string|undefined;
  if(schedule.anchors&&schedule.monthStep){
   const nextMonth=month(last)+schedule.monthStep;
   if(nextMonth<120000)next=calendarDate(nextMonth,schedule.anchors[0]!);
  }else if(schedule.interval){
   const n=index(last)+schedule.interval;if(n<2932897)next=iso(n);
  }
  // Approximate dates do not receive invented exact dates; an absent or late
  // next occurrence cannot support an active contract estimate.
  const stale=next!==undefined?next<asOf:
   cadence==='monthly'||cadence==='twice_monthly'?month(asOf)>month(last)+1:
   cadence==='quarterly'?month(asOf)>month(last)+3:cadence==='annual'?month(asOf)>month(last)+12:false;
  if(stale){f.status='overdue_or_stale';delete f.monthlyEstimateMinor;}
  else if(next&&status==='observed_pattern')f.nextDate=next;
  // Dates on future/uncertain contracts are conditional, not payment orders.
  flows.push(f);
 }
 flows.sort((a,b)=>Number(b.status==='observed_pattern')-Number(a.status==='observed_pattern')||cmp(BigInt(b.typicalMinor),BigInt(a.typicalMinor))||a.label.localeCompare(b.label,'ru')||a.firstDate.localeCompare(b.firstDate));
 return {version:'recurring-flows/1',flows:flows.slice(0,50),limited:limited||flows.length>50,...diagnostics};
}
