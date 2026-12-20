import {dateFact} from '../../../packages/finance-core/src/model.ts';
import type {Answer,RecognitionPurchaseExtrema} from '../../../packages/analyzer/src/types.ts';
import type {ObservePurchaseStatistic} from '../../../packages/analyzer/src/analysis.ts';

const clean=(s:unknown):s is string=>typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=100&&
 /^[\p{L}\p{M}\p{N} ()/.,«»"'&+№-]+$/u.test(s)&&!/\d(?:[ -]?\d){5}|[a-f0-9]{8}-[a-f0-9]{4}-|https?:|@/iu.test(s);
const civil=(s:unknown):s is string=>{
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/u.test(s))return false;
 try{return dateFact({precision:'day',date:s}).precision==='day';}catch{return false;}
};
export const purchaseExtremaVersion='cashneuro-purchase-extrema/1';
const keys=(v:unknown,names:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===names.length&&names.every(k=>Object.hasOwn(v,k));
export function validPurchaseExtrema(v:unknown,stat:'min'|'max',from:string,through:string,value:string,count:number):v is RecognitionPurchaseExtrema{
 if(!keys(v,['version','statistic','matchCount','rows'])||v.version!==purchaseExtremaVersion||v.statistic!==stat||
  typeof v.matchCount!=='number'||!Number.isSafeInteger(v.matchCount)||v.matchCount<1||v.matchCount>count||v.matchCount>1000||
  !Array.isArray(v.rows)||v.rows.length!==Math.min(v.matchCount,50)||!civil(from)||!civil(through)||from>through)return false;
 return v.rows.every(r=>keys(r,['day','label','amountMinor'])&&civil(r.day)&&r.day>=from&&r.day<=through&&clean(r.label)&&r.amountMinor===value);
}
/** Compare every native display point to the independent terminal-pass witness.
 * Multiple matching operations survive even when their captions and dates match.
 * The private IDs and the legacy point filters are NEVER display values. */
export function projectPurchaseExtrema(answer:Answer,seen:Parameters<ObservePurchaseStatistic>[0],shifted:ReadonlySet<string>,exact:boolean):RecognitionPurchaseExtrema|null{
 const {statistic:stat,from,through,value,extrema}=seen,r=answer.result;
 if(!exact||!r||!extrema||!value||(stat!=='min'&&stat!=='max')||r.groupCount!==extrema.length||!extrema.length||
  !r.points||r.points.length!==Math.min(extrema.length,50)||extrema.some(e=>e.amountMinor!==value||shifted.has(e.id)))return null;
 const matches=new Map(extrema.map(e=>[e.id,e])),all=new Set(seen.operationIds);
 if(matches.size!==extrema.length||!extrema.every(e=>all.has(e.id))||new Set(r.points.map(p=>p.operationId)).size!==r.points.length)return null;
 const rows=[];
 for(const point of r.points){
  const found=point.operationId&&matches.get(point.operationId);
  if(!found||point.key!==found.id||point.label!==found.label||point.values.gross_expenses!==value||point.filter.operationIds?.length!==1||
    point.filter.operationIds[0]!==found.id)return null;
  // Do not export arbitrary financial memo text, account details or system identifiers.
  rows.push({day:found.day,label:clean(found.merchant)?found.merchant:'Покупка',amountMinor:value});
 }
 const out={version:purchaseExtremaVersion,statistic:stat,matchCount:extrema.length,rows} as const;
 return validPurchaseExtrema(out,stat,from,through,value,all.size)?out:null;
}

/** Tie the exact sealed row payload to the same current statement manifest,
 * in both the C10 transaction and authenticated transcript/replay reader.
 * One singleton account-wide interval; no claims from ordinary display text. */
export function purchaseExtremaManifestMatches(execution:import('./analyzer-next-store.ts').NextRecognitionStaged['execution'],
 windows:import('./analyzer-recognition-ledger-window.ts').RecognitionLedgerWindows|undefined){
 const root=execution?.outputs.length===1?execution.outputs[0]:undefined,out=root?.outputs.length===1?root.outputs[0]:undefined;
 const f=out?.fact,m=windows?.length===1?windows[0]:undefined;
 if(!m||!f||f.quality!=='exact'||!f.provenance||f.provenance.flow!=='purchase_statistic'||
  (f.provenance.statistic!=='min'&&f.provenance.statistic!=='max')||f.provenance.windowDigest!==m.digest)return false;
 const period=f.provenance.period;
 return !!period&&typeof period==='object'&&!Array.isArray(period)&&period.start===m.from&&civil(period.end)&&
  new Date(Date.parse(period.end)-86400000).toISOString().slice(0,10)===m.through;
}
