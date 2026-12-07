/** Historical flow observations are not evidence of household completeness.
 * A month with no observations can contribute zero only when its entire
 * declared statement window has been reconciled. */
import {assessStatementCoverage} from './statement-coverage.ts';
import type {StatementCoverage,StatementCoverageStatus,DayRange} from './statement-coverage.ts';
export type MonthlyFlowEvidence=DayRange&{status:StatementCoverageStatus;months:number;observedMonths:number};
export function assessMonthlyFlow(range:DayRange,operationCount:number,observations:readonly {month:string;count:number}[]|undefined,coverage?:StatementCoverage):MonthlyFlowEvidence|null{
 const from=new Date(range.from+'T00:00:00Z'),through=new Date(range.through+'T00:00:00Z');
 if(!Number.isFinite(from.getTime())||!Number.isFinite(through.getTime())||from.getUTCDate()!==1||
    through.getUTCDate()!==new Date(Date.UTC(through.getUTCFullYear(),through.getUTCMonth()+1,0)).getUTCDate()||from>through||
    !Number.isSafeInteger(operationCount)||operationCount<0)return null;
 const months=(through.getUTCFullYear()-from.getUTCFullYear())*12+through.getUTCMonth()-from.getUTCMonth()+1;
 if(months<1||months>600)return null;
 const windows=Array.from({length:months},(_,i)=>{
  const start=new Date(Date.UTC(from.getUTCFullYear(),from.getUTCMonth()+i,1)),end=new Date(Date.UTC(from.getUTCFullYear(),from.getUTCMonth()+i+1,0));
  return {from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};
 });
 const valid=new Set(windows.map(w=>w.from.slice(0,7))),counts=new Map<string,number>();
 if(observations===undefined&&operationCount!==0)return null;
 if(observations!==undefined){
  if(!Array.isArray(observations)||observations.length>months)return null;
  let total=0;
  for(const o of observations){if(!o||!valid.has(o.month)||counts.has(o.month)||!Number.isSafeInteger(o.count)||o.count<=0)return null;counts.set(o.month,o.count);total+=o.count;}
  if(total!==operationCount)return null;
 }
 try{
  const status=coverage?assessStatementCoverage(coverage,range).status:'unverified';
  for(const w of windows)if(!counts.has(w.from.slice(0,7))&&(!coverage||assessStatementCoverage(coverage,w).status!=='reconciled'))return null;
  return {...range,status,months,observedMonths:counts.size};
 }catch{return null;}
}
