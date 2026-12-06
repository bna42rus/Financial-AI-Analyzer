/** Confirmed-by-user future assumptions. No bank operation or contract is
 * created by saving a schedule. Historical candidates are not obligations. */
import {object,dateFact} from '../../finance-core/src/model.ts';
import {safeText} from '../../privacy/src/text.ts';
import {parseCashflowCalendar,recurringDay} from './cashflow-calendar.ts';
import type {CalendarEntry,CalendarAmendment} from './cashflow-calendar.ts';
import {calculateFinancial,calculatorRublesMinor} from './calculators.ts';

export type Obligation={id:string;revision:string;enabled:boolean;entry:CalendarEntry};
export type ObligationBook={generation:string;entries:Obligation[]};
export type ObligationPlan={initialRubles:string;reserveRubles:string;asOf:string;through:string;planCoverage:'partial'|'declared_complete'};
const fail=():never=>{throw new TypeError('OBLIGATION_INPUT_INVALID');};
const dayMs=86400000;
function day(value:unknown):string{
 const parsed=dateFact({precision:'day',date:value});
 if(parsed.precision!=='day')return fail();return parsed.date;
}
const index=(value:string)=>Date.parse(value+'T00:00:00Z')/dayMs;
const iso=(value:number)=>new Date(value*dayMs).toISOString().slice(0,10);
const month=(s:string)=>Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;
export const obligationLabelKey=(label:string)=>label.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
export function parseObligationEntry(raw:unknown):CalendarEntry{
 const e=object(raw,['label','kind','certainty','amountRubles','firstDate','repeat','interval','endDate','dayRule']);
 const label=safeText(e.label,80),firstDate=day(e.firstDate);
 if(!obligationLabelKey(label))return fail();
 const end=e.repeat==='once'?undefined:day(e.endDate);
 if(end!==undefined&&end<firstDate)return fail();
 // Validate original shape, monetary bounds, recurrence rule and date anchor
 // with the same calculator. Long-lived series have an independent end;
 // the calculator's 1096-day limit applies to a selected planning window.
 const probe={...e,label,...(end===undefined?{}:{endDate:firstDate})};
 const parsed=parseCashflowCalendar({kind:'cashflow_calendar',initialRubles:'0',reserveRubles:'0',asOf:firstDate,through:firstDate,planCoverage:'partial',entries:[probe]},calculatorRublesMinor);
 return {...parsed.entries[0]!,...(end===undefined?{}:{endDate:end})};
}
function windowDays(asOf:string,through:string){
 const a=index(day(asOf)),b=index(day(through));if(b<a||b-a+1>1096)return fail();return {a,b};
}
/** Restrict a saved schedule to a finite calendar without changing its
 * original anchor. February 28 from a day-31 series is NOT a new anchor.
 * Split only at a change in the clipped recurrence, not one row per day. */
export function clipObligation(raw:CalendarEntry,asOf:string,through:string):CalendarEntry[]{
 const e=parseObligationEntry(raw),{a,b}=windowDays(asOf,through),first=index(e.firstDate);
 if(e.repeat==='once')return first>=a&&first<=b?[e]:[];
 const end=Math.min(b,index(e.endDate!));if(end<a||first>end)return [];
 if(e.repeat==='days'){
  const interval=e.interval!,start=first+Math.max(0,Math.ceil((a-first)/interval))*interval;
  if(start>end)return [];
  return [{...e,firstDate:iso(start),endDate:iso(start+Math.floor((end-start)/interval)*interval)}];
 }
 const interval=e.interval!,rule=e.dayRule!,dates:string[]=[];
 let n=Math.max(0,Math.floor((month(asOf)-month(e.firstDate))/interval));
 for(;;n++){
  const date=recurringDay(e.firstDate,n*interval,rule);if(!date||index(date)>end)break;
  if(index(date)>=a)dates.push(date);
 }
 const result:CalendarEntry[]=[];
 for(let i=0;i<dates.length;){
  const start=dates[i]!;let j=i+1;
  while(j<dates.length&&recurringDay(start,(j-i)*interval,rule)===dates[j])j++;
  result.push({...e,firstDate:start,endDate:dates[j-1]!});i=j;
 }
 return result;
}
export function calculateObligationPlan(raw:unknown,selected:readonly Obligation[],settlements:readonly ObligationSettlement[]=[]){
 const p=object(raw,['initialRubles','reserveRubles','asOf','through','planCoverage']),asOf=day(p.asOf),through=day(p.through);
 windowDays(asOf,through);
 if(!selected.length||selected.length>120||selected.some(e=>!e.enabled)||new Set(selected.map(e=>e.id)).size!==selected.length)return fail();
 const entries:CalendarEntry[]=[],included:string[]=[],outsideWindow:string[]=[];
 for(const row of selected){
  const clipped=clipObligation(row.entry,asOf,through);
  (clipped.length?included:outsideWindow).push(row.id);entries.push(...clipped);
 }
 const adjustment=adjustObligationPlan(selected,asOf,through,settlements);
 const result=calculateFinancial({kind:'cashflow_calendar',initialRubles:p.initialRubles,reserveRubles:p.reserveRubles,asOf,through,planCoverage:p.planCoverage,entries,...(adjustment.amendments.length?{amendments:adjustment.amendments}:{})});
 return {result,included,outsideWindow,selection:selected.map(({id,revision})=>({id,revision})),settlementSummary:adjustment.summary};
}

export type ObligationSettlement={id:string;obligationId:string;dueDate:string;actualDate:string;amountMinor:string;valid:boolean};
export type ObligationOccurrence={obligationId:string;label:string;kind:CalendarEntry['kind'];dueDate:string;plannedMinor:string;actualMinor:string;remainingMinor:string;deltaMinor:string;status:'unmatched'|'partial'|'matched'|'overpaid';staleCount:number;matches:ObligationSettlement[]};
const cash=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
export function obligationDates(entry:CalendarEntry,from:string,through:string):string[]{
 const dates:string[]=[];
 for(const e of clipObligation(entry,from,through)){
  if(e.repeat==='once'){dates.push(e.firstDate);continue;}
  for(let n=0;;n++){
   if(e.repeat==='days'&&index(e.firstDate)+n*e.interval!>index(e.endDate!))break;
   const date=e.repeat==='months'?recurringDay(e.firstDate,n*e.interval!,e.dayRule!):iso(index(e.firstDate)+n*e.interval!);
   if(!date||date>e.endDate!)break;dates.push(date);
  }
 }
 return dates;
}
export function obligationOccurrences(selected:readonly Obligation[],from:string,through:string,settlements:readonly ObligationSettlement[]):ObligationOccurrence[]{
 windowDays(from,through);
 const byKey=new Map<string,ObligationSettlement[]>(),seen=new Set<string>();
 for(const s of settlements){
  if(seen.has(s.id)||!(/^[1-9]\d*$/u.test(s.amountMinor)))return fail();seen.add(s.id);
  day(s.dueDate);day(s.actualDate);
  const k=JSON.stringify([s.obligationId,s.dueDate]),a=byKey.get(k)??[];a.push(s);byKey.set(k,a);
 }
 const rows:ObligationOccurrence[]=[];
 for(const row of selected)for(const date of obligationDates(row.entry,from,through)){
  const matches=byKey.get(JSON.stringify([row.id,date]))??[],planned=BigInt(calculatorRublesMinor(row.entry.amountRubles)),actual=matches.filter(m=>m.valid).reduce((n,m)=>n+BigInt(m.amountMinor),0n);
  const remaining=planned>actual?planned-actual:0n;
  rows.push({obligationId:row.id,label:row.entry.label,kind:row.entry.kind,dueDate:date,plannedMinor:String(planned),actualMinor:String(actual),remainingMinor:String(remaining),deltaMinor:String(actual-planned),status:actual===0n?'unmatched':actual<planned?'partial':actual===planned?'matched':'overpaid',staleCount:matches.filter(m=>!m.valid).length,matches});
  if(rows.length>4000)return fail();
 }
 return rows.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.label.localeCompare(b.label)||a.obligationId.localeCompare(b.obligationId));
}
export function adjustObligationPlan(selected:readonly Obligation[],asOf:string,through:string,settlements:readonly ObligationSettlement[]){
 const relevant=settlements.filter(s=>selected.some(row=>row.id===s.obligationId));
 // Validate unique operation identity even when a link is stale.
 const seen=new Set<string>();for(const s of relevant){if(seen.has(s.id))return fail();seen.add(s.id);}
 const valid=relevant.filter(s=>s.valid&&s.actualDate<=through),amendments:CalendarAmendment[]=[];
 const occurrences=obligationOccurrences(selected,asOf,through,valid),byId=new Map(selected.map(row=>[row.id,row]));
 // Actual cash inside window goes on its real date; pre-opening cash is
 // already reflected in opening liquidity. Never silently carry old debt.
 const actualByDate=new Map<string,{row:Obligation;date:string;minor:bigint}>();
 const usedLabels=new Set(selected.map(row=>obligationLabelKey(row.entry.label))),labels=new Map<string,string>();
 for(const s of valid){
  if(s.actualDate<asOf)continue;
  const row=byId.get(s.obligationId)!;
  const key=JSON.stringify([s.obligationId,s.actualDate]),old=actualByDate.get(key);
  actualByDate.set(key,{row,date:s.actualDate,minor:(old?.minor??0n)+BigInt(s.amountMinor)});
 }
 for(const r of occurrences)if(r.actualMinor!=='0'){
  const base={label:r.label,kind:r.kind,from:r.dueDate,through:r.dueDate};
  amendments.push(r.remainingMinor==='0'?{op:'cancel',...base}:{op:'change',...base,amountRubles:cash(BigInt(r.remainingMinor))});
 }
 for(const {row,date,minor} of actualByDate.values()){
  let label=labels.get(row.id);
  if(!label){
   for(let n=1;;n++){
    const prefix=n===1?'Факт: ':'Факт '+n+': ',candidate=prefix+row.entry.label.slice(0,80-prefix.length);
    if(!usedLabels.has(obligationLabelKey(candidate))){label=candidate;usedLabels.add(obligationLabelKey(candidate));labels.set(row.id,candidate);break;}
   }
  }
  amendments.push({op:'add',label,kind:row.entry.kind,date,amountRubles:cash(minor),certainty:'confirmed'});
 }
 if(amendments.length>120)return fail();
 const inScope=valid.filter(s=>s.dueDate>=asOf&&s.dueDate<=through||s.actualDate>=asOf&&s.actualDate<=through);
 return {amendments,summary:{linkedOperations:inScope.length,reflectedBeforeOpening:inScope.filter(s=>s.actualDate<asOf).length,actualWithinWindow:inScope.filter(s=>s.actualDate>=asOf).length,staleLinks:relevant.filter(s=>!s.valid).length,dependencyIds:inScope.map(s=>s.id)}};
}
