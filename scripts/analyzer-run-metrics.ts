/** Aggregate ONLY measured safe counters from a run. Prices are already
 * settled at the receipt; no model, prompt, account ID, or guessed token rate.
 * The projection is a scenario at the observed mix, not a population forecast. */
import {baseMonthlyCost} from '../packages/analyzer/src/cost.ts';
export type BillingSample={slot:string;state:'settled'|'released'|'reserved'|'unknown';model:string;reportedModel?:string|null;inputTokens:number|null;outputTokens:number|null;reservedAtoms:string;settledAtoms:string|null};
export type RouteSample={ok:boolean;ms:number;calls:number;inputTokens:number;outputTokens:number;spentAtoms:string;heldAtoms:string;
 route?:string;reviewDecision?:string;readCache?:string;routeReason?:string;replayed?:boolean;billing?:readonly BillingSample[]};
const natural=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const atoms=(v:unknown)=>{if(typeof v!=='string'||!/^(?:0|[1-9]\d{0,29})$/u.test(v))throw Error('METRIC_RECEIPT_INVALID');return BigInt(v);};
const ceil=(value:bigint,count:number)=>count>0?((value+BigInt(count)-1n)/BigInt(count)).toString():null;
function validate(s:RouteSample){
 if(typeof s.ok!=='boolean'||![s.ms,s.calls,s.inputTokens,s.outputTokens].every(natural)||s.calls>3)throw Error('METRIC_RECEIPT_INVALID');
 const spent=atoms(s.spentAtoms),held=atoms(s.heldAtoms);
 if((s.calls===0||s.replayed)&&(spent!==0n||held!==0n||s.inputTokens!==0||s.outputTokens!==0||s.replayed&&s.calls!==0))throw Error('METRIC_RECEIPT_INVALID');
 if(s.billing!==undefined){
  if(!Array.isArray(s.billing)||s.billing.length!==s.calls)throw Error('METRIC_RECEIPT_INVALID');
  let billed=0n,heldTotal=0n,input=0,output=0;
  for(const [index,b] of s.billing.entries()){
   if(!b||b.slot!=='assistant_'+index||!['settled','released','reserved','unknown'].includes(b.state)||typeof b.model!=='string'||!/^[A-Za-z0-9._/-]{1,160}$/u.test(b.model)||
     b.reportedModel!=null&&(typeof b.reportedModel!=='string'||!/^[A-Za-z0-9._/-]{1,160}$/u.test(b.reportedModel))||
     b.inputTokens!==null&&!natural(b.inputTokens)||b.outputTokens!==null&&!natural(b.outputTokens))throw Error('METRIC_RECEIPT_INVALID');
   const reserved=atoms(b.reservedAtoms),settled=atoms(b.settledAtoms??'0'),pending=b.state==='reserved'||b.state==='unknown';
   if(pending&&settled!==0n||b.state==='settled'&&(b.settledAtoms===null||!natural(b.inputTokens)||!natural(b.outputTokens))||b.state==='released'&&settled!==0n||b.state!=='settled'&&((b.inputTokens??0)!==0||(b.outputTokens??0)!==0))throw Error('METRIC_RECEIPT_INVALID');
   billed+=settled;if(pending)heldTotal+=reserved;input+=b.inputTokens??0;output+=b.outputTokens??0;
  }
  if(billed!==spent||heldTotal!==held||input!==s.inputTokens||output!==s.outputTokens)throw Error('METRIC_RECEIPT_INVALID');
 }
}
function route(s:RouteSample){
 if(s.replayed)return 'replay';
 if(s.calls===0)return s.route==='server'?'server':'zero_call_unclassified';
 if(s.route==='strong_direct')return 'strong_direct';
 if(s.route==='strong_escalated')return 'strong_escalated';
 if(s.route==='primary'&&s.routeReason?.startsWith('weak_'))return 'weak_recovery';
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
 const correctAnswerProjections=complete&&summary.pass>0?[100,300,1000].map(correctAnswers=>{
  const projected=(spent*BigInt(correctAnswers)+BigInt(summary.pass)-1n)/BigInt(summary.pass);
  return {correctAnswers,projectedAtoms:projected.toString(),withinBaseBudget:projected<=baseMonthlyCost};
 }):[];
 const billing=fresh.flatMap(s=>s.billing??[]),billingComplete=fresh.every(s=>s.calls===0||s.billing!==undefined);
 const byQuotedModel=Object.fromEntries([...new Set(billing.map(b=>b.model))].sort().map(model=>{
  const rows=billing.filter(b=>b.model===model);
  return [model,{calls:rows.length,settledAtoms:rows.reduce((n,b)=>n+atoms(b.settledAtoms??'0'),0n).toString(),heldAtoms:rows.reduce((n,b)=>n+(['reserved','unknown'].includes(b.state)?atoms(b.reservedAtoms):0n),0n).toString(),
   inputTokens:rows.reduce((n,b)=>n+(b.inputTokens??0),0),outputTokens:rows.reduce((n,b)=>n+(b.outputTokens??0),0),
   reportedIdentityConfirmed:rows.filter(b=>b.reportedModel===model).length,reportedIdentityMismatch:rows.filter(b=>b.reportedModel!=null&&b.reportedModel!==model).length}];
 }));
 const routes=Object.fromEntries([...new Set(samples.map(route))].sort().map(key=>[key,group(samples.filter(s=>route(s)===key))]));
 const cache=Object.fromEntries(['hit','miss'].map(key=>[key,group(fresh.filter(s=>s.readCache===key))]));
 const recovery=Object.fromEntries(['confirmed_truncation','invalid_interpretation','semantic_contradiction','invalid_review'].map(key=>[key,group(fresh.filter(s=>s.route==='strong_escalated'&&s.routeReason===key))]));
 return {version:'cashneuro-analyzer-run-metrics/1',kind,planned,tested:samples.length,notRun:planned-samples.length,complete,
  fresh:summary,replay,routes,cache,recovery,billingComplete,byQuotedModel,projectionBasis:'observed_sample_mix_not_population',projectionScope:'assistant_turns_only_excludes_classification_other_ai_and_contingency',baseMonthlyAtoms:baseMonthlyCost.toString(),projections,correctAnswerProjections};
}

/** This is a selected account's project-period observation, NOT its global
 * entitlement balance. Classification is system funded but still costs money.
 * No assumed future classification volume or population-level forecast. */
export function accountProjectPeriodCost(report:{accountAssistantSpentAtoms:string;accountAssistantHeldAtoms:string;accountClassificationSpentAtoms:string;accountClassificationHeldAtoms:string}){
 const assistantSpent=atoms(report.accountAssistantSpentAtoms),assistantHeld=atoms(report.accountAssistantHeldAtoms),classificationSpent=atoms(report.accountClassificationSpentAtoms),classificationHeld=atoms(report.accountClassificationHeldAtoms);
 const settled=assistantSpent+classificationSpent,held=assistantHeld+classificationHeld,occupied=settled+held;
 return {assistantSpentAtoms:assistantSpent.toString(),assistantHeldAtoms:assistantHeld.toString(),classificationSpentAtoms:classificationSpent.toString(),classificationHeldAtoms:classificationHeld.toString(),
  scope:'selected_account_project_period_not_global_user_budget',settledAtoms:settled.toString(),heldAtoms:held.toString(),
  baseBusinessTargetAtoms:baseMonthlyCost.toString(),occupiedAtoms:occupied.toString(),
  remainingToBusinessTargetAtoms:(occupied<baseMonthlyCost?baseMonthlyCost-occupied:0n).toString(),overBusinessTarget:occupied>baseMonthlyCost,
  accountingComplete:held===0n};
}
