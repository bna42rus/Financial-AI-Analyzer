/** Confirmed-by-user future assumptions. No bank operation or contract is
 * created by saving a schedule. Historical candidates are not obligations. */
import {object,dateFact} from '../../finance-core/src/model.ts';
import {safeText} from '../../privacy/src/text.ts';
import {parseCashflowCalendar,recurringDay} from './cashflow-calendar.ts';
import type {CalendarEntry,CalendarAmendment,RegistrySelection} from './cashflow-calendar.ts';
import {foldSource,sourceOccurrences} from './next/source-literals.ts';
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

/** A server-owned, revision-pinned snapshot. Never included in the model
 * input or accepted as model output. Materialization is shared by the graph
 * and standalone calculation. */
export type RegistrySnapshot={revision:string;entries:Obligation[];settlements:ObligationSettlement[]};
export type RegistrySource={revision:string;dependencyIds:string[];selectedCount?:number;scope?:RegistrySelection['scope'];settlementMode?:RegistrySelection['settlementMode'];staleLinks?:number;registryDraft?:Record<string,unknown>};
const registryReferencePattern=/(?:реестр(?:а|е|у|ом)? (?:обязательств|платеж|поступлен|поток)|(?:сохраненн|записанн|зарегистрированн|подтвержденн|добавленн|внесенн)\p{L}* (?:обязательств|платеж|поступлен|поток|график|подписк|расход|доход)|(?:мо(?:и|их|им|ими|его|ему)|наш\p{L}*|ранее добавленн\p{L}*) (?:планов\p{L}* )?(?:обязательств|поток)|обязательств\p{L}* (?:из реестра|которые (?:я|мы) (?:сохранил|записал|добавил)))/u;
export function registryReferenceSignal(question:string){
 const q=foldSource(question).replace(/"[^"]*"/gu,' ');
 return registryReferencePattern.test(q);
}
const scopeError=():never=>{throw new TypeError('TASK_OBLIGATION_SELECTION_UNRESOLVED');};
/** Exact role-bearing evidence supplements semantic review, never guesses
 * a registry ID. Read and calculate share this guard. A model's short quote
 * cannot erase a contradictory selection elsewhere in the source clause. */
function explicitRegistryNames(question:string){
 const q=foldSource(question),include=new Set<string>(),exclude=new Set<string>();
 const group=/"[^"]+"(?:\s*(?:[,;]\s*|(?:,?\s+)?и\s+)"[^"]+")*/gu;
 for(const match of q.matchAll(group)){
  const before=q.slice(0,match.index).trimEnd();
  if(!registryReferenceSignal(before))continue;
  const negative=/(?:^|[^\p{L}])(?:кроме|за исключением|исключая|исключи(?:те)?|не учитыва(?:й|йте|ть)|не включа(?:й|йте|ть)|без)\s*(?:(?:обязательств|платеж|поток|подписк|поступлен)\p{L}*\s*)?[:\s]*$/u.test(before);
  // A separately named manual flow is not a registry selector.
  const positive=new RegExp(registryReferencePattern.source+String.raw`\p{L}*[\s,:]*(?:только\s+)?/** Confirmed-by-user future assumptions. No bank operation or contract is
 * created by saving a schedule. Historical candidates are not obligations. */
import {object,dateFact} from '../../finance-core/src/model.ts';
import {safeText} from '../../privacy/src/text.ts';
import {parseCashflowCalendar,recurringDay} from './cashflow-calendar.ts';
import type {CalendarEntry,CalendarAmendment,RegistrySelection} from './cashflow-calendar.ts';
import {foldSource,sourceOccurrences} from './next/source-literals.ts';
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

/** A server-owned, revision-pinned snapshot. Never included in the model
 * input or accepted as model output. Materialization is shared by the graph
 * and standalone calculation. */
export type RegistrySnapshot={revision:string;entries:Obligation[];settlements:ObligationSettlement[]};
export type RegistrySource={revision:string;dependencyIds:string[];selectedCount?:number;scope?:RegistrySelection['scope'];settlementMode?:RegistrySelection['settlementMode'];staleLinks?:number;registryDraft?:Record<string,unknown>};
const registryReferencePattern=/(?:реестр(?:а|е|у|ом)? (?:обязательств|платеж|поступлен|поток)|(?:сохраненн|записанн|зарегистрированн|подтвержденн|добавленн|внесенн)\p{L}* (?:обязательств|платеж|поступлен|поток|график|подписк|расход|доход)|(?:мо(?:и|их|им|ими|его|ему)|наш\p{L}*|ранее добавленн\p{L}*) (?:планов\p{L}* )?(?:обязательств|поток)|обязательств\p{L}* (?:из реестра|которые (?:я|мы) (?:сохранил|записал|добавил)))/u;
export function registryReferenceSignal(question:string){
 const q=foldSource(question).replace(/"[^"]*"/gu,' ');
 return registryReferencePattern.test(q);
}
const scopeError=():never=>{throw new TypeError('TASK_OBLIGATION_SELECTION_UNRESOLVED');};
/** Exact role-bearing evidence supplements semantic review, never guesses
 * a registry ID. Read and calculate share this guard. A model's short quote
 * cannot erase a contradictory selection elsewhere in the source clause. */
function explicitRegistryNames(question:string){
 const q=foldSource(question),include=new Set<string>(),exclude=new Set<string>();
 const group=/"[^"]+"(?:\s*(?:[,;]\s*|(?:,?\s+)?и\s+)"[^"]+")*/gu;
 for(const match of q.matchAll(group)){
  const before=q.slice(0,match.index).trimEnd();
  if(!registryReferenceSignal(before))continue;
  const negative=/(?:^|[^\p{L}])(?:кроме|за исключением|исключая|исключи(?:те)?|не учитыва(?:й|йте|ть)|не включа(?:й|йте|ть)|без)\s*(?:(?:обязательств|платеж|поток|подписк|поступлен)\p{L}*\s*)?[:\s]*$/u.test(before);
,'u').test(before);
  if(!negative&&!positive)continue;
  const set=negative?exclude:include;
  for(const name of match[0].matchAll(/"([^"]+)"/gu))set.add(obligationLabelKey(name[1]!));
 }
 return {include,exclude};
}
function registrySettlementEvidence(question:string){
 const q=foldSource(question).replace(/"[^"]*"/gu,' ');
 // Past paid amounts, confirmed factual payments and comparison with
 // actuals. Future obligations alone do not authorize actual settlement.
 const fact=String.raw`(?:фактическ\p{L}* (?:платеж|оплат|поступлен|списан|расход|доход)\p{L}*|факт(?:ом|у|а)?(?!\p{L})|(?:уже )?оплаченн\p{L}* (?:сумм|платеж|обязательств)\p{L}*|подтвержденн\p{L}* оплат\p{L}*|уже (?:оплатил|оплатила|оплачено|уплатил|уплачено|списано|поступило))`;
 const negative=new RegExp(String.raw`(?:без\s+(?:учета\s+|сверки\s+)?|не\s+(?:учитыва\p{L}*|включа\p{L}*|бер\p{L}*|сверя\p{L}*)\s+)(?:уже\s+)?`+fact,'gu');
 const without=q.replace(negative,' ');
 const actual=new RegExp(fact,'u').test(without);
 const planned=without!==q||/(?:только|исключительно)\s+по\s+плану/u.test(q);
 return {actual,planned};
}
export function checkRegistrySelection(selection:RegistrySelection,question:string,fullQuestion=question){
 if(!registryReferenceSignal(question)||!['all','include','exclude'].includes(selection.scope)||!['planned','actual'].includes(selection.settlementMode)||
  !Array.isArray(selection.names)||selection.names.length>120||selection.names.some(n=>typeof n!=='string'||!n.trim()||!sourceOccurrences(n,question).length)||
  selection.scope==='all'&&selection.names.length!==0||selection.scope!=='all'&&!selection.names.length||new Set(selection.names.map(obligationLabelKey)).size!==selection.names.length)return scopeError();
 if(selection.scope==='exclude'&&!/(?:кроме|исключ|не учитыва|не включа|без )/u.test(foldSource(question)))return scopeError();
 if(!sourceOccurrences(question,fullQuestion).length)return scopeError();
 const names=new Set(selection.names.map(obligationLabelKey)),evidence=explicitRegistryNames(fullQuestion);
 if(evidence.include.size&&evidence.exclude.size)return scopeError();
 for(const role of ['include','exclude'] as const){
  const required=evidence[role];
  if(required.size&&(selection.scope!==role||names.size!==required.size||[...required].some(name=>!names.has(name))))return scopeError();
 }
 const mode=registrySettlementEvidence(fullQuestion);
 if(mode.actual&&mode.planned||selection.settlementMode==='actual'&&(!mode.actual||mode.planned)||selection.settlementMode==='planned'&&mode.actual)return scopeError();
 return selection;
}
export function selectRegistry(snapshot:RegistrySnapshot,selection:RegistrySelection,activeOnly=true){
 const rows=snapshot.entries.filter(r=>!activeOnly||r.enabled),names=selection.names.map(obligationLabelKey);
 if(selection.scope==='all'&&names.length||selection.scope!=='all'&&!names.length||new Set(names).size!==names.length)return scopeError();
 if(names.some(name=>rows.filter(r=>obligationLabelKey(r.entry.label)===name).length!==1))return scopeError();
 return rows.filter(r=>selection.scope==='all'||(selection.scope==='include')===names.includes(obligationLabelKey(r.entry.label)));
}
export function materializeRegistryCalendar(input:Record<string,unknown>,snapshot:RegistrySnapshot|undefined,revision:string,schedules=false){
 const {registrySelection,manualEntries,amendments,entries,...rest}=input;
 if(!registrySelection||!snapshot||snapshot.revision!==revision||entries!==undefined||typeof rest.asOf!=='string'||typeof rest.through!=='string')return scopeError();
 windowDays(rest.asOf,rest.through);
 const selection=registrySelection as RegistrySelection,selected=selectRegistry(snapshot,selection);
 if(!selected.length)return scopeError();
 if(rest.planCoverage==='declared_complete'&&selection.scope!=='all')return scopeError();
 const saved=selected.flatMap(r=>clipObligation(r.entry,rest.asOf as string,rest.through as string)),manual=(manualEntries??[]) as CalendarEntry[];
 if(!Array.isArray(manual))return scopeError();
 const labels=new Set(selected.map(r=>obligationLabelKey(r.entry.label)));
 if(manual.some(e=>labels.has(obligationLabelKey(e.label))))return scopeError();
 const related=selection.settlementMode==='actual'?snapshot.settlements.filter(s=>
  selected.some(r=>r.id===s.obligationId)&&(s.dueDate>=String(rest.asOf)&&s.dueDate<=String(rest.through)||s.actualDate>=String(rest.asOf)&&s.actualDate<=String(rest.through))):[];
 const actual=adjustObligationPlan(selected,rest.asOf,rest.through,related);
 if(rest.planCoverage==='declared_complete'&&actual.summary.staleLinks)return scopeError();
 if(amendments!==undefined&&!Array.isArray(amendments))return scopeError();
 const edits=[...actual.amendments,...(amendments??[]) as CalendarAmendment[]];
 const raw={...rest,...(schedules?{manualEntries:[...saved,...manual]}:{entries:[...saved,...manual]}),...(edits.length?{amendments:edits}:{})};
 return {raw,source:{revision,dependencyIds:actual.summary.dependencyIds,selectedCount:selected.length,scope:selection.scope,settlementMode:selection.settlementMode,staleLinks:actual.summary.staleLinks,registryDraft:structuredClone(input)} satisfies RegistrySource};
}

/** Provider view of a previously materialized registry scenario. The user
 * can supply a new label/date/amount; private saved amounts and actuals stay
 * in the authenticated checkpoint. */
export function registryProjection(input:Record<string,unknown>,source:RegistrySource){
 const {entries,manualEntries,amendments,...rest}=input;
 return {...rest,registrySource:{selectedCount:source.selectedCount??null,scope:source.scope??null,settlementMode:source.settlementMode??null,staleLinks:source.staleLinks??0},entriesCount:Array.isArray(entries)?entries.length:Array.isArray(manualEntries)?manualEntries.length:0};
}
