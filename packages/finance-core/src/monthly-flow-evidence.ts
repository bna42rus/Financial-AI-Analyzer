/** Historical flow observations are not evidence of household completeness.
 * A month with no observations can contribute zero only when its entire
 * declared statement window has been reconciled. */
import {dateFact} from './model.ts';
import {assessStatementCoverage} from './statement-coverage.ts';
import type {StatementCoverage,StatementCoverageStatus,DayRange} from './statement-coverage.ts';
export type MonthlyFlowEvidence=DayRange&{status:StatementCoverageStatus;months:number;observedMonths:number};
export function assessMonthlyFlow(range:DayRange,operationCount:number,observations:readonly {month:string;count:number}[]|undefined,coverage?:StatementCoverage):MonthlyFlowEvidence|null{
 // Validate the literal calendar dates before Date can normalize an impossible day.
 try{dateFact({precision:'day',date:range.from});dateFact({precision:'day',date:range.through});}catch{return null;}
 const from=new Date(range.from+'T00:00:00Z'),through=new Date(range.through+'T00:00:00Z');
 const afterThrough=new Date(through);afterThrough.setUTCDate(through.getUTCDate()+1);
 if(from.getUTCDate()!==1||afterThrough.getUTCDate()!==1||from>through||
    !Number.isSafeInteger(operationCount)||operationCount<0)return null;
 const months=(through.getUTCFullYear()-from.getUTCFullYear())*12+through.getUTCMonth()-from.getUTCMonth()+1;
 if(months<1||months>600)return null;
 const windows=Array.from({length:months},(_,i)=>{
  // Date.UTC treats years 0–99 as 1900–1999; preserve the validated year.
  const start=new Date(from);start.setUTCMonth(from.getUTCMonth()+i,1);
  const end=new Date(start);end.setUTCMonth(start.getUTCMonth()+1,0);
  return {from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};
 });
 const valid=new Set(windows.map(w=>w.from.slice(0,7))),counts=new Map<string,number>();
 if(observations===undefined&&operationCount!==0)return null;
 if(observations!==undefined){
  if(!Array.isArray(observations)||observations.length>months)return null;
  let total=0;
  for(const o of observations){if(!o||!valid.has(o.month)||counts.has(o.month)||!Number.isSafeInteger(o.count)||o.count<=0)return null;counts.set(o.month,o.count);total+=o.count;if(!Number.isSafeInteger(total))return null;}
  if(total!==operationCount)return null;
 }
 try{
  const status=coverage?assessStatementCoverage(coverage,range).status:'unverified';
  for(const w of windows)if(!counts.has(w.from.slice(0,7))&&(!coverage||assessStatementCoverage(coverage,w).status!=='reconciled'))return null;
  return {...range,status,months,observedMonths:counts.size};
 }catch{return null;}
}
