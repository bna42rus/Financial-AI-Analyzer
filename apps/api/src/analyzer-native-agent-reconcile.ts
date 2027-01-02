import {sectionFacts} from '../../../packages/analyzer/src/report.ts';
import {createHash} from 'node:crypto';
import {stableJSON} from './finance-history.ts';
import {nextStoreVersion} from './analyzer-next-store.ts';
import {nativeProjectPrefix} from './analyzer-native-agent-budget.ts';
import {isDeepStrictEqual} from 'node:util';
import type {PoolClient} from 'pg';
import {acceptanceQuestionHash} from '../../../packages/analyzer/src/staging-acceptance-authorization.ts';
import {flashModel,flashReportedAlias} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import {tokenCost,rubAmount} from '../../../packages/analyzer/src/cost.ts';
import {parseNativeAgentPermit,nativeRequestPolicy,parseTargetedPermit,targetedVersion,type AgentSpendScope} from '../../../packages/analyzer/src/agent/native-permit.ts';
const stop=():never=>{throw Error('AGENT_ACCOUNTING_RECONCILIATION_REQUIRED');};
export async function reconcileAgentJob(db:PoolClient,a:AgentSpendScope){
 (a.version===targetedVersion?parseTargetedPermit:parseNativeAgentPermit)(a);
 const project=nativeProjectPrefix(a.budgetCohort)+(a.version===targetedVersion?'d/':'')+a.campaignId,ids=a.requests.map(r=>r.id),unit=tokenCost(a.price,a.bound.inputTokens,a.bound.outputTokens);
 const money=(await db.query(`SELECT c.*,ar.provider,ar.usage_state,ar.input_tokens AS ai,ar.output_tokens AS ao,ar.model_version AS am,ar.state AS ast,ar.fingerprint AS request_fingerprint FROM commerce.ai_cost_reservation c
 LEFT JOIN commerce.analyzer_request ar USING(user_id,request_id,step) WHERE c.request_id=ANY($1::uuid[]) ORDER BY c.request_id,c.step`,[ids])).rows;
 const orphan=await db.query('SELECT 1 FROM commerce.analyzer_request ar LEFT JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step) WHERE ar.request_id=ANY($1::uuid[]) AND c.step IS NULL LIMIT 1',[ids]);if(orphan.rowCount)return stop();
 const summaries=(await db.query(`SELECT request_id,workflow,receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=ANY($2::uuid[])`,[a.userId,ids])).rows;
 const tasks=(await db.query(`SELECT t.id,t.chat_id,t.chat_epoch,t.generation,t.state,t.request AS original,t.expected,t.request->'body' AS body,t.request->'binding' AS binding,t.reply,m.answer AS message FROM finance.analyzer_task_request t LEFT JOIN finance.analyzer_message m ON (t.user_id,t.id,t.chat_id)=(m.user_id,m.id,m.chat_id) WHERE t.user_id=$1 AND t.id=ANY($2::uuid[])`,[a.userId,ids])).rows;
 if(money.some(c=>c.project_id!==project||c.user_id!==a.userId||!ids.includes(c.request_id)||!isDeepStrictEqual(c.price,a.price)||c.quoted_model_version!==a.bound.modelVersion||c.quoted_input_tokens!==a.bound.inputTokens||c.quoted_output_tokens!==a.bound.outputTokens||c.reserved_atoms!==unit.toString()||c.provider!=='cashneuro-agent/1'))return stop();
 let settled=0n,held=0n,modelCalls=0,tokenIn=0,tokenOut=0;
 const results=[];
 for(const r of a.requests){
  const task=tasks.find(t=>t.id===r.id),summary=summaries.find(t=>t.request_id===r.id),rows=money.filter(c=>c.request_id===r.id);
  if(!task){if(summary||rows.length)return stop();results.push({id:r.id,state:'unseen',calls:0});continue;}
  if(task.expected?.dataRevision!==a.dataRevision||task.binding?.run!==a.runId||task.binding?.campaign!==a.campaignId||!task.body||acceptanceQuestionHash(task.body.text)!==r.questionSha256||task.chat_id!==r.chatId||task.chat_epoch!==r.chatEpoch||task.generation!==a.generation||task.body.globalRevision!==a.globalRevision)return stop();
  if(summary&&(summary.receipt?.fingerprint!==createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(task.original)).digest('hex')||summary.workflow!=='cashneuro-agent/1'||!isDeepStrictEqual(summary.receipt?.agent,nativeRequestPolicy(a,r.id))))return stop();
  const calls=summary?.receipt?.calls??[];if(!Array.isArray(calls)||rows.length!==calls.length||calls.length>a.policy.maxModelCalls)return stop();
  let unresolved=false,spend=0n,h=0n,ins=0,outs=0;
  for(const [i,c] of rows.entries()){
   const slot=calls[i];if(c.request_fingerprint!==summary?.receipt?.fingerprint||c.step!=='agent_'+i||slot?.phase!=='agent_action')return stop();
   if(['reserved','unknown'].includes(c.state)){
    if(!['sent','unknown'].includes(c.ast)||!['sent','unknown'].includes(slot.state)||c.settled_atoms!==null||slot.usage||c.usage_state!=='unknown')return stop();unresolved=true;h+=unit;continue;
   }
   if(c.state==='released'){if(c.ast!=='failed'||c.settled_atoms!=='0'||c.usage_state!=='not_sent'||slot.state!=='failed'||slot.usage)return stop();continue;}
   const u=slot.usage;if(c.state!=='settled'||!['received','completed'].includes(c.ast)||!['received','failed'].includes(slot.state)||!u||u.modelVersion!==a.bound.modelVersion||u.wireModel!==undefined&&(u.wireModel!==flashReportedAlias||u.modelVersion!==flashModel)||u.modelVersion!==c.reported_model_version||u.modelVersion!==c.am||u.inputTokens!==c.reported_input_tokens||u.inputTokens!==c.ai||u.outputTokens!==c.reported_output_tokens||u.outputTokens!==c.ao||c.usage_state!=='reported'||!Number.isSafeInteger(u.inputTokens)||!Number.isSafeInteger(u.outputTokens)||u.inputTokens<0||u.outputTokens<0||u.inputTokens>a.bound.inputTokens||u.outputTokens>a.bound.outputTokens)return stop();
   const n=tokenCost(a.price,u.inputTokens,u.outputTokens);if(c.settled_atoms!==n.toString()||n>unit)return stop();spend+=n;ins+=u.inputTokens;outs+=u.outputTokens;
  }
  settled+=spend;held+=h;modelCalls+=rows.filter(c=>c.state==='settled').length;tokenIn+=ins;tokenOut+=outs;
  const complete=task.state==='completed'&&!unresolved&&summary?.receipt?.result?.id===r.id&&task.reply?.id===r.id&&isDeepStrictEqual(task.message,task.reply.answer)&&isDeepStrictEqual(summary.receipt.result.answer,task.reply.answer)&&isDeepStrictEqual(summary.receipt.result.result,task.reply.result);
  const state=complete?'reconciled':task.state==='cancelled'&&!unresolved?'cancelled':'uncertain';
  const an=complete?task.reply.answer:undefined;
  // Diagnostic evidence only, taken from the confirmed synthetic request. A
  // changed/expired fixture never substitutes a new selection for the old one.
  let exactLabels:number[]|null=null,foodCategoryVerified=false,transportCategoryVerified=false,cafeLeafVerified=false;
  if(an?.query?.name==='query_finances'&&a.dataset==='standard_ledger'){
   const {readAcceptanceSeal,inspectAcceptanceSeal}=await import('./analyzer-acceptance-seal.ts');
   const seal=await readAcceptanceSeal('standard_ledger',a.userId),snap=seal&&await inspectAcceptanceSeal(db,a.userId,a.sourceSha256,seal);
   if(snap?.sealSha256===a.sealSha256&&snap&&snap.revision===a.dataRevision&&snap.generation===a.generation){
    const {operationsSelection}=await import('./operations.ts');
    const found=await operationsSelection(db,a.userId,{generation:a.generation,revision:a.dataRevision,query:{filter:{...an.query.filter,metric:an.query.metric}}});
    exactLabels=found.operationIds.map((id:string)=>snap.labels.indexOf(id)+1).sort((a:number,b:number)=>a-b);
    const leaves=an.query.filter?.subcategoryIds;if(Array.isArray(leaves)&&leaves.length===1)cafeLeafVerified=(await db.query("SELECT 1 FROM finance.category x JOIN finance.category y ON y.user_id=x.user_id AND y.id=x.parent_id WHERE x.user_id=$1 AND x.id=$2 AND x.name='Рестораны и кафе' AND y.name='Еда вне дома'",[a.userId,leaves[0]])).rowCount===1;
    const cats=an.query.filter?.categoryIds;if(Array.isArray(cats)&&cats.length===1)foodCategoryVerified=(await db.query("SELECT 1 FROM finance.category WHERE user_id=$1 AND id=$2 AND parent_id IS NULL AND role='expense' AND name='Продукты'",[a.userId,cats[0]])).rowCount===1;
    if(Array.isArray(cats)&&cats.length===1)transportCategoryVerified=(await db.query("SELECT 1 FROM finance.category WHERE user_id=$1 AND id=$2 AND parent_id IS NULL AND role='expense' AND name='Транспорт'",[a.userId,cats[0]])).rowCount===1;
   }
  }
  results.push({id:r.id,state,calls:rows.filter(c=>c.state==='settled').length,inputTokens:ins,outputTokens:outs,spentAtoms:String(spend),heldAtoms:String(h),...(complete?{
   exactLabels,foodCategoryVerified,transportCategoryVerified,cafeLeafVerified,inputBasis:summary.receipt.result.timings?.agent?.inputBasis??null,windowBasis:summary.receipt.result.timings?.agent?.windowBasis??null,claimStats:summary.receipt.result.timings?.agent?.claimStats??null,answerOrigin:summary.receipt.result.timings?.agent?.answerOrigin??null,actionIssues:summary.receipt.result.timings?.agent?.actionIssues??[],pendingField:summary.receipt.result.timings?.agent?.pendingField??null,reviewNotes:summary.receipt.result.timings?.agent?.reviewNotes??[],status:task.reply.result.status,hasProposal:!!an.proposal,facts:summary.receipt.result.timings?.agent?.nativeFacts??(summary.receipt.toolSteps??[]).flatMap((s:any)=>s.payload?.result?.facts??[]).map((f:any)=>({label:f.label,unit:f.unit,value:f.value,sourceKind:f.sourceKind})),question:task.body.text,answer:String(an.text??'').slice(0,12000),advice:an.advice,calculation:an.calculation,query:an.query,analysis:an.analysis,
   ...(an.report?.sections?{sectionCalculations:an.report.sections.slice(0,8).flatMap((s:any)=>s.calculation&&!s.error?[{section:s.index,kind:s.calculation.kind,metrics:sectionFacts({index:s.index,label:s.label,calculation:s.calculation}).filter(f=>f.unit!=='text').slice(0,32).map(f=>({metric:f.ref.split('.').at(-1),unit:f.unit,value:f.value}))}]:[]),sectionTotals:an.report.sections.slice(0,8).flatMap((s:any)=>{const q=s.answer?.query,r=s.answer?.result;if(!q||!r||q.grouping!=='none'||q.comparison!=='none'||!q.filter?.from||!q.filter.through||Object.keys(q.filter).some(k=>k!=='from'&&k!=='through'))return [];const v=r.totals?.[q.metric];return typeof v==='string'&&/^-?[0-9]{1,32}$/u.test(v)?[{metric:q.metric,from:q.filter.from,through:q.filter.through,total:v}]:[];})}:{}),
   toolSteps:(summary.receipt.toolSteps??[]).map((s:any)=>({step:s.key,state:s.state,tool:s.payload?.result?.toolId,...(s.payload?.result?.ledgerPresentation?{ledgerPresentation:s.payload.result.ledgerPresentation}:{}),status:s.payload?.result?.status,warnings:s.payload?.result?.warnings,publicTransfers:s.payload?.result?.web?.transfers??0})),
   slots:rows.map((c,i)=>({wireModel:calls[i]?.usage?.wireModel??c.am,step:c.step,state:c.state,input:c.ai,output:c.ao,model:c.am,spentAtoms:c.settled_atoms,priceVersion:c.price.version})),runtimeMs:summary.receipt.result.timings?.agent?.elapsedMs??summary.receipt.result.timings?.serverWallBeforeCommitMs??null}: {})});
 }
 const budget=(await db.query('SELECT limit_atoms::text,spent_atoms::text,reserved_atoms::text,blocked FROM commerce.ai_project_budget WHERE project_id=$1',[project])).rows;
 if(settled+held>BigInt(a.quoteAtoms)||budget.length>1||(!budget.length&&money.length)||budget.some(b=>b.blocked||b.limit_atoms!==rubAmount(a.campaignCapRub).toString()||BigInt(b.spent_atoms)<settled||BigInt(b.reserved_atoms)<held||BigInt(b.spent_atoms)+BigInt(b.reserved_atoms)>rubAmount(a.campaignCapRub)))return stop();
 return {results,projectSpentAtoms:budget[0]?.spent_atoms??'0',projectHeldAtoms:budget[0]?.reserved_atoms??'0',heldAtoms:String(held),spentAtoms:String(settled),modelCalls,inputTokens:tokenIn,outputTokens:tokenOut};
}
