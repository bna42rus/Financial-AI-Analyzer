import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {parsePersistedMinor,POSTGRES_BIGINT_MIN} from '../../../packages/finance-core/src/money.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import type {RecognitionLedgerWindows} from './analyzer-recognition-ledger-window.ts';
import {metricContributorDigest} from './analyzer-recognition-metric-selection.ts';
import type {RecognitionMetricSelection} from './analyzer-recognition-metric-selection.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

export const purchaseAmountListVersion='cashneuro-recognition-purchase-list/1' as const;
export const maxRecognitionPurchaseListRows=50;
export type PurchaseAmountContributorRow=Readonly<{operationId:string;day:string;wholeMinor:string;contributionMinor:string}>;
type Period=Readonly<{start:string;end:string}>;
type Row=Readonly<{day:string;purchaseMinor:string;expenseMinor:string}>;
export type PurchaseAmountList=Readonly<{version:typeof purchaseAmountListVersion;rows:readonly Row[];count:number;totalMinor:string;
 queryDigest:string;selectionDigest:string;windowDigest:string}>;
type ListMetadata=Readonly<{query:Query;period:Period;count:number;totalMinor:string;selectionDigest:string;windowDigest:string}>;
type ProjectionInput=Readonly<{rows:readonly PurchaseAmountContributorRow[];selection:RecognitionMetricSelection;query:Query;period:Period;
 quality:'exact'|'partial';manifest:RecognitionLedgerWindows[number];basis:JsonObject}>;
const hex=/^[a-f0-9]{64}$(?![\s\S])/u,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const pgRevision=/^(?:0|[1-9][0-9]{0,18})$(?![\s\S])/u;
const date=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$(?![\s\S])/u;
// The applicable expense contribution can be signed; do not turn an
// expense reduction into an expense. Leave bounded room for aggregate sums.
const amount=/^(?:0|-?[1-9][0-9]{0,23})$(?![\s\S])/u;
const object=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const keys=(o:unknown,want:readonly string[]):o is Record<string,unknown>=>object(o)&&Reflect.ownKeys(o).length===want.length&&
 want.every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
const has=(x:unknown,p:RegExp):x is string=>typeof x==='string'&&p.test(x);
const abs=(n:bigint)=>n<0n?-n:n;
function day(x:unknown):x is string{
 if(!has(x,date))return false;
 try{return dateFact({precision:'day',date:x}).precision==='day';}catch{return false;}
}
function limit(x:unknown){
 if(!has(x,amount))return null;
 try{const n=parsePersistedMinor(x);return n<0n?null:n;}catch{return null;}
}
function range(query:Query,period:Period){
 if(!keys(period,['start','end'])||!day(period.start)||!day(period.end)||period.start>=period.end||
  !keys(query,['name','metric','grouping','comparison','filter'])||query.name!=='query_finances'||query.metric!=='expenses'||
  query.grouping!=='operation'||query.comparison!=='none'||!object(query.filter))return null;
 const f=query.filter,lower=Object.hasOwn(f,'amountFrom'),upper=Object.hasOwn(f,'amountThrough');
 if(!(lower||upper)||!keys(f,['from','through','kind','amountBasis',...(lower?['amountFrom']:[]),...(upper?['amountThrough']:[])])||
  f.kind!=='purchase'||f.amountBasis!=='absolute_operation'||f.from!==period.start)return null;
 const through=new Date(Date.parse(period.end)-86_400_000).toISOString().slice(0,10);
 if(f.through!==through)return null;
 const lo=lower?limit(f.amountFrom):0n,hi=upper?limit(f.amountThrough):-POSTGRES_BIGINT_MIN;
 if(lo===null||hi===null||lo>hi||(lower&&upper&&lo!==hi))return null;
 return {through,lo,hi};
}
function manifestMatches(manifest:RecognitionLedgerWindows[number],period:Period,through:string){
 return keys(manifest,['from','through','digest','fileIds'])&&manifest.from===period.start&&manifest.through===through&&
  has(manifest.digest,hex)&&Array.isArray(manifest.fileIds)&&manifest.fileIds.length>0&&manifest.fileIds.length<=1000&&
  manifest.fileIds.every((id,i)=>has(id,uuid)&&(i===0||manifest.fileIds[i-1]!<id));
}

/** A pure inverse for C10 structural/parity checks. Does not authenticate
 * anything: caller must have the verified current plan/selection/window. */
export function validPurchaseAmountList(value:unknown,expected:ListMetadata):value is PurchaseAmountList{
 const p=range(expected.query,expected.period);
 if(!p||!has(expected.totalMinor,amount)||!has(expected.selectionDigest,hex)||!has(expected.windowDigest,hex)||
  !keys(value,['version','rows','count','totalMinor','queryDigest','selectionDigest','windowDigest'])||
  value.version!==purchaseAmountListVersion||value.queryDigest!==recognitionDigest(expected.query)||
  value.selectionDigest!==expected.selectionDigest||value.windowDigest!==expected.windowDigest||
  value.totalMinor!==expected.totalMinor||value.count!==expected.count||!Array.isArray(value.rows)||
  value.rows.length!==expected.count||value.rows.length>maxRecognitionPurchaseListRows)return false;
 let last=p.through,total=0n;
 for(const row of value.rows){
  if(!keys(row,['day','purchaseMinor','expenseMinor'])||!day(row.day)||row.day>last||row.day<expected.period.start||
   !has(row.purchaseMinor,amount)||!has(row.expenseMinor,amount))return false;
  const whole=BigInt(row.purchaseMinor);
  if(whole<p.lo||whole>p.hi)return false;
  last=row.day;total+=BigInt(row.expenseMinor);
 }
 return total.toString()===expected.totalMinor;
}

/** Use only the actual private contributor observation from the verified
 * authorized calculation; a list or digest from a request is not authority.
 * No reread, reconstruction from broad dependencies, truncation or titles.
 * The private operation IDs are used only for equality and tie-breaking. */
export function projectPurchaseAmountList(input:ProjectionInput):PurchaseAmountList|null{
 try{
  const {rows,selection,query,period,quality,manifest,basis}=input;
  const p=range(query,period);
  if(quality!=='exact'||!p||!manifestMatches(manifest,period,p.through)||!object(basis)||
   typeof basis.ownerId!=='string'||basis.ownerId.length<1||basis.ownerId.length>256||!has(basis.generation,uuid)||!has(basis.dataRevision,pgRevision)||
   !Array.isArray(rows)||rows.length>maxRecognitionPurchaseListRows||!selection||!Array.isArray(selection.operationIds)||
   selection.operationIds.length!==rows.length||!has(selection.digest,hex))return null;
  const b=selection.binding,queryDigest=recognitionDigest(query);
  if(!b||b.basisDigest!==recognitionDigest(basis)||b.queryDigest!==queryDigest||b.metric!=='expenses'||b.statistic!=='sum'||
   b.from!==period.start||b.through!==p.through||!has(b.sum,amount)||
   metricContributorDigest(b,selection.operationIds)!==selection.digest)return null;
  const resultRows:{operationId:string;display:Row}[]=[],seen=new Set<string>();
  const allowed=new Set(selection.operationIds);
  for(const row of rows){
   if(!keys(row,['operationId','day','wholeMinor','contributionMinor'])||!has(row.operationId,uuid)||!allowed.has(row.operationId)||
    seen.has(row.operationId)||!day(row.day)||row.day<period.start||row.day>p.through||
    !has(row.wholeMinor,amount)||!has(row.contributionMinor,amount))return null;
   const whole=abs(parsePersistedMinor(row.wholeMinor));
   if(whole<p.lo||whole>p.hi)return null;
   seen.add(row.operationId);
   resultRows.push({operationId:row.operationId,display:Object.freeze({day:row.day,purchaseMinor:whole.toString(),expenseMinor:row.contributionMinor})});
  }
  resultRows.sort((a,b)=>a.display.day===b.display.day?(a.operationId<b.operationId?-1:1):a.display.day>b.display.day?-1:1);
  const result=Object.freeze({version:purchaseAmountListVersion,rows:Object.freeze(resultRows.map(r=>r.display)),count:rows.length,totalMinor:b.sum,
   queryDigest,selectionDigest:selection.digest,windowDigest:manifest.digest});
  return validPurchaseAmountList(result,{query,period,count:rows.length,totalMinor:b.sum,selectionDigest:selection.digest,windowDigest:manifest.digest})?result:null;
 }catch{return null;}
}
