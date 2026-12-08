/** Compare implied balances on shared end-of-day boundaries, including
 * contiguous periods. Only independently reconciled candidates are passed.
 * Compare only changes in the set of active balances: identical claims
 * between two consecutive event dates need no per-day materialization. */
import {dateFact} from './model.ts';
import {parsePersistedMinor} from './money.ts';
import {maxStatementCoverageDays} from './statement-coverage.ts';
import type {DayRange,StatementInterval} from './statement-coverage.ts';
export type BalanceInterval=DayRange&{accountId:string;fileId:string;openingMinor:string;closingMinor:string;flows:{date:string;amountMinor:string}[]};
function index(value:string){dateFact({precision:'day',date:value});return Date.parse(value+'T00:00:00Z')/86400000;}
export function conflictingStatementBalances(range:DayRange,intervals:readonly BalanceInterval[]):Set<string>{
 const first=index(range.from)-1,last=index(range.through);
 if(last<first+1||last-first>maxStatementCoverageDays||intervals.length>1000)throw new TypeError('INVALID_COVERAGE_SCOPE');
 type Event={day:number;fileId:string;value:bigint|null};
 const byAccount=new Map<string,Event[]>();
 const conflicts=new Set<string>(),ids=new Set<string>();
 for(const v of intervals){
  if(ids.has(v.fileId)||v.flows.length>1000)throw new TypeError('INVALID_COVERAGE_INTERVAL');ids.add(v.fileId);
  const a=index(v.from),b=index(v.through);
  if(a>b||b<first+1||a>last)throw new TypeError('INVALID_COVERAGE_INTERVAL');
  const start=Math.max(first,a-1),end=Math.min(last,b);
  const flows=v.flows.map(f=>({day:index(f.date),amount:parsePersistedMinor(f.amountMinor)})).sort((x,y)=>x.day-y.day);
  let balance=parsePersistedMinor(v.openingMinor),cursor=0;
  if(flows.some(f=>f.day<a||f.day>b)||balance+flows.reduce((s,f)=>s+f.amount,0n)!==parsePersistedMinor(v.closingMinor))throw new TypeError('INVALID_COVERAGE_INTERVAL');
  const events=byAccount.get(v.accountId)??[];
  byAccount.set(v.accountId,events);
  while(cursor<flows.length&&flows[cursor]!.day<=start)balance+=flows[cursor++]!.amount;
  events.push({day:start,fileId:v.fileId,value:balance});
  while(cursor<flows.length&&flows[cursor]!.day<=end){
   const day=flows[cursor]!.day;
   while(cursor<flows.length&&flows[cursor]!.day===day)balance+=flows[cursor++]!.amount;
   events.push({day,fileId:v.fileId,value:balance});
  }
  events.push({day:end+1,fileId:v.fileId,value:null});
 }
 for(const events of byAccount.values()){
  events.sort((a,b)=>a.day-b.day);
  const active=new Map<string,bigint>(),counts=new Map<bigint,number>(),unmarked=new Set<string>();
  for(let i=0;i<events.length;){
   const day=events[i]!.day;
   // Apply every event on the same boundary before comparing balances.
   do{
    const e=events[i++]!,prior=active.get(e.fileId);
    if(prior!==undefined){
     const n=counts.get(prior)!-1;if(n)counts.set(prior,n);else counts.delete(prior);
    }
    if(e.value===null){active.delete(e.fileId);unmarked.delete(e.fileId);}
    else{
     active.set(e.fileId,e.value);counts.set(e.value,(counts.get(e.value)??0)+1);
     if(!conflicts.has(e.fileId))unmarked.add(e.fileId);
    }
   }while(i<events.length&&events[i]!.day===day);
   if(counts.size>1){for(const id of unmarked)conflicts.add(id);unmarked.clear();}
  }
 }
 return conflicts;
}
/** Contradictory balance claims invalidate overlapping count-only evidence too,
 * but not unrelated date windows or other accounts. */
export function applyBalanceConflicts(intervals:readonly StatementInterval[],conflicts:ReadonlySet<string>):StatementInterval[]{
 const bad=intervals.filter(v=>conflicts.has(v.fileId));
 return intervals.map(v=>{
  const conflict=bad.some(b=>b.accountId===v.accountId&&b.from<=v.through&&v.from<=b.through);
  return conflict?{...v,reconciled:false,balanceConflict:true}:v;
 });
}
