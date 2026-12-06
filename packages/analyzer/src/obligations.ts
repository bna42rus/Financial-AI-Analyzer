/** Confirmed-by-user future assumptions. No bank operation or contract is
 * created by saving a schedule. Historical candidates are not obligations. */
import {object,dateFact} from '../../finance-core/src/model.ts';
import {safeText} from '../../privacy/src/text.ts';
import {parseCashflowCalendar,recurringDay} from './cashflow-calendar.ts';
import type {CalendarEntry} from './cashflow-calendar.ts';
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
export function calculateObligationPlan(raw:unknown,selected:readonly Obligation[]){
 const p=object(raw,['initialRubles','reserveRubles','asOf','through','planCoverage']),asOf=day(p.asOf),through=day(p.through);
 windowDays(asOf,through);
 if(!selected.length||selected.length>120||selected.some(e=>!e.enabled)||new Set(selected.map(e=>e.id)).size!==selected.length)return fail();
 const entries:CalendarEntry[]=[],included:string[]=[],outsideWindow:string[]=[];
 for(const row of selected){
  const clipped=clipObligation(row.entry,asOf,through);
  (clipped.length?included:outsideWindow).push(row.id);entries.push(...clipped);
 }
 const result=calculateFinancial({kind:'cashflow_calendar',initialRubles:p.initialRubles,reserveRubles:p.reserveRubles,asOf,through,planCoverage:p.planCoverage,entries});
 return {result,included,outsideWindow,selection:selected.map(({id,revision})=>({id,revision}))};
}
