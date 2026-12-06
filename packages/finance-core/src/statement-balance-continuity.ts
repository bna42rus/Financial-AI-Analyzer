/** Compare implied balances on shared end-of-day boundaries, including
 * contiguous periods. Only independently reconciled candidates are passed.
 * Window is bounded: at most 367 boundaries per file, plus its own rows. */
import {dateFact} from './model.ts';
import {parsePersistedMinor} from './money.ts';
import type {DayRange,StatementInterval} from './statement-coverage.ts';
export type BalanceInterval=DayRange&{accountId:string;fileId:string;openingMinor:string;closingMinor:string;flows:{date:string;amountMinor:string}[]};
function index(value:string){dateFact({precision:'day',date:value});return Date.parse(value+'T00:00:00Z')/86400000;}
export function conflictingStatementBalances(range:DayRange,intervals:readonly BalanceInterval[]):Set<string>{
 const first=index(range.from)-1,last=index(range.through);
 if(last<first+1||last-first>366||intervals.length>1000)throw new TypeError('INVALID_COVERAGE_SCOPE');
 const checkpoints=new Map<string,Map<number,{value:bigint;files:string[];conflict:boolean}>>();
 const conflicts=new Set<string>(),ids=new Set<string>();
 for(const v of intervals){
  if(ids.has(v.fileId)||v.flows.length>1000)throw new TypeError('INVALID_COVERAGE_INTERVAL');ids.add(v.fileId);
  const a=index(v.from),b=index(v.through);
  if(a>b||b<first+1||a>last)throw new TypeError('INVALID_COVERAGE_INTERVAL');
  const start=Math.max(first,a-1),end=Math.min(last,b);
  const flows=v.flows.map(f=>({day:index(f.date),amount:parsePersistedMinor(f.amountMinor)})).sort((x,y)=>x.day-y.day);
  let balance=parsePersistedMinor(v.openingMinor),cursor=0;
  if(flows.some(f=>f.day<a||f.day>b)||balance+flows.reduce((s,f)=>s+f.amount,0n)!==parsePersistedMinor(v.closingMinor))throw new TypeError('INVALID_COVERAGE_INTERVAL');
  const days=checkpoints.get(v.accountId)??new Map<number,{value:bigint;files:string[];conflict:boolean}>();
  checkpoints.set(v.accountId,days);
  for(let day=start;day<=end;day++){
   while(cursor<flows.length&&flows[cursor]!.day<=day)balance+=flows[cursor++]!.amount;
   const prior=days.get(day);
   if(!prior){days.set(day,{value:balance,files:[v.fileId],conflict:false});continue;}
   if(prior.conflict||prior.value!==balance){
    if(!prior.conflict){for(const id of prior.files)conflicts.add(id);prior.files=[];prior.conflict=true;}
    conflicts.add(v.fileId);
   }else prior.files.push(v.fileId);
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
