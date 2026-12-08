/** Aggregate ONLY measured safe counters from a run. Prices are already
 * settled at the receipt; no model, prompt, account ID, or guessed token rate.
 * The projection is a scenario at the observed mix, not a population forecast. */
import {baseMonthlyCost} from '../packages/analyzer/src/cost.ts';
export type RouteSample={ok:boolean;ms:number;calls:number;inputTokens:number;outputTokens:number;spentAtoms:string;heldAtoms:string;
 route?:string;reviewDecision?:string;readCache?:string;routeReason?:string;replayed?:boolean};
const natural=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const atoms=(v:unknown)=>{if(typeof v!=='string'||!/^(?:0|[1-9]\d{0,29})$/u.test(v))throw Error('METRIC_RECEIPT_INVALID');return BigInt(v);};
const ceil=(value:bigint,count:number)=>count>0?((value+BigInt(count)-1n)/BigInt(count)).toString():null;
function validate(s:RouteSample){
 if(typeof s.ok!=='boolean'||![s.ms,s.calls,s.inputTokens,s.outputTokens].every(natural)||s.calls>3)throw Error('METRIC_RECEIPT_INVALID');
 const spent=atoms(s.spentAtoms),held=atoms(s.heldAtoms);
 if((s.calls===0||s.replayed)&&(spent!==0n||held!==0n||s.inputTokens!==0||s.outputTokens!==0||s.replayed&&s.calls!==0))throw Error('METRIC_RECEIPT_INVALID');
}
function route(s:RouteSample){
 if(s.replayed)return 'replay';
 if(s.calls===0)return s.route==='server'?'server':'zero_call_unclassified';
 if(s.route==='strong_direct')return 'strong_direct';
 if(s.route==='strong_escalated')return 'strong_escalated';
 if(s.route==='primary')return s.calls===1?'primary_one':s.calls===2?'primary_review':'unclassified';
 return 'unclassified';
}
function group(samples:readonly RouteSample[]){
 const n=samples.length,pass=samples.filter(s=>s.ok).length,spent=samples.reduce((sum,s)=>sum+atoms(s.spentAtoms),0n),held=samples.reduce((sum,s)=>sum+atoms(s.heldAtoms),0n);
 const times=samples.map(s=>s.ms).sort((a,b)=>a-b);
 const percentile=(p:number)=>n?times[Math.ceil(n*p)-1]!:null;
 return {n,pass,fail:n-pass,calls:samples.reduce((sum,s)=>sum+s.calls,0),inputTokens:samples.reduce((sum,s)=>sum+s.inputTokens,0),
  outputTokens:samples.reduce((sum,s)=>sum+s.outputTokens,0),settledAtoms:spent.toString(),heldAtoms:held.toString(),
  settledPerAttemptAtoms:ceil(spent,n),settledPerCorrectAtoms:ceil(spent,pass),costComplete:held===0n,
  p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:n>=100?percentile(.99):null,
  cacheHits:samples.filter(s=>s.readCache==='hit').length,cacheMisses:samples.filter(s=>s.readCache==='miss').length,
  serverProof:samples.filter(s=>s.reviewDecision==='server_proof').length,modelReview:samples.filter(s=>s.reviewDecision==='model_review').length};
}
export function summarizeAnalyzerRun(samples:readonly RouteSample[],planned:number,kind:'staging_live'|'synthetic'){
 if(!natural(planned)||samples.length>planned)throw Error('METRIC_SAMPLE_INVALID');
 samples.forEach(validate);
 const fresh=samples.filter(s=>!s.replayed),summary=group(fresh),replay=group(samples.filter(s=>s.replayed));
 const complete=planned>0&&samples.length===planned&&summary.costComplete;
 const spent=BigInt(summary.settledAtoms),n=fresh.length;
 const projections=complete&&n>0?[100,300,1000].map(requests=>{
  const projected=(spent*BigInt(requests)+BigInt(n)-1n)/BigInt(n);
  return {requests,projectedAtoms:projected.toString(),withinBaseBudget:projected<=baseMonthlyCost};
 }):[];
 const routes=Object.fromEntries([...new Set(samples.map(route))].sort().map(key=>[key,group(samples.filter(s=>route(s)===key))]));
 const cache=Object.fromEntries(['hit','miss'].map(key=>[key,group(fresh.filter(s=>s.readCache===key))]));
 const recovery=Object.fromEntries(['confirmed_truncation','invalid_interpretation','semantic_contradiction','invalid_review'].map(key=>[key,group(fresh.filter(s=>s.route==='strong_escalated'&&s.routeReason===key))]));
 return {version:'cashneuro-analyzer-run-metrics/1',kind,planned,tested:samples.length,notRun:planned-samples.length,complete,
  fresh:summary,replay,routes,cache,recovery,projectionBasis:'observed_sample_mix_not_population',baseMonthlyAtoms:baseMonthlyCost.toString(),projections};
}
