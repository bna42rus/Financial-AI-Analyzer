/** Explicit in-process, local-test-only authority for ONE interpretation of financial conditions the user stated.
 * Separate from the application glossary callback. Nothing here opens a connection to a model or accepts request text from a caller. */
import {createHash} from 'node:crypto';
import {stableJSON} from './finance-history.ts';
import {nextCallFingerprint} from './analyzer-next-model-call.ts';
import {isDeepStrictEqual as same} from 'node:util';
import type {Pool} from 'pg';
import type {Config} from './types.ts';
import {readRecognitionApplicationArchive,type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {operatorStatementArchiveAllowsOwner,operatorStatementArchiveBinding} from './analyzer-statement-source-archive.ts';
import {syntheticSharedBudgetTestProviderScope,type AssistantProvider} from './analyzer-assistant-provider.ts';
import {createSyntheticSharedMonthlyCostGrant,isSyntheticBudgetedScopedCompoundCostGrant,type SyntheticSharedMonthlyCostGrant} from './analyzer-synthetic-shared-monthly-cost.ts';
import {recognitionDigest,recognitionWire,freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import {recognitionDispatchBody,recognitionContract,type RecognitionDispatch,type RecognitionCertificate} from './analyzer-recognition-dispatch.ts';
import {completionEndpoints} from './benchmark-transport.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {statedIntentBelongsTo,statedIntentSurface,type StatedCalculatorIntent} from './analyzer-recognition-calculator-binding.ts';
export const statedApplicationPurpose='cashneuro-application-stated-calculator-offline/1';
type Interpret=(wire:string)=>Promise<string|null>;
type Resource=Readonly<{runtime:RecognitionDeterministicRuntime;pool:Pool;provider:AssistantProvider;ownerId:string;monthly:SyntheticSharedMonthlyCostGrant;
 profileDigest:string;certificate:RecognitionCertificate}>;
const authorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const deny=()=>new TypeError('APPLICATION_STATED_TERMS_UNAVAILABLE');
/** Only an operator may install this callback on its own stock runtime; no HTTP/config field, fixture enrollment or public reader can do so. */
export function installStatedCalculatorAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 const archive=readRecognitionApplicationArchive(runtime,config.pool),brand=syntheticSharedBudgetTestProviderScope(provider);
 if(config.environment!=='test'||!archive||authorities.has(runtime)||!operatorStatementArchiveAllowsOwner(archive,ownerId)||typeof interpret!=='function'||
    brand?.profile!=='scoped_36'||brand.ownerId!==ownerId||brand.pool!==config.pool||brand.lane!=='assistant')throw deny();
 const pool=config.pool,monthly=createSyntheticSharedMonthlyCostGrant(provider,ownerId),profile=operatorStatementArchiveBinding(archive);
 if(!monthly||!profile||!isSyntheticBudgetedScopedCompoundCostGrant(monthly,provider,pool,ownerId))throw deny();
 const certificate:RecognitionCertificate=freezeRecognitionValue({contract:recognitionContract,primaryProfileId:'application-stated-calculator-offline',
  revision:statedApplicationPurpose,provider:'cloud',endpoint:completionEndpoints.cloud,model:provider.model.bound.modelVersion,counterId:'scoped-test-fixed-counter',
  templateHash:'stated-source-terms/1',deploymentScope:'test',pathMaxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,
  maxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,contextLimit:32768,outputLimit:900,p95Ms:30,timeoutMs:1000,features:[],price:provider.policy.price});
 const profileDigest=recognitionDigest({purpose:statedApplicationPurpose,ownerId,profile,binding:provider.binding,certificate});
 const resource=Object.freeze({runtime,pool,provider,ownerId,monthly,certificate,profileDigest});
 authorities.set(runtime,{resource,interpret,live:()=>archive===readRecognitionApplicationArchive(runtime,pool)&&
  operatorStatementArchiveAllowsOwner(archive,ownerId)&&isSyntheticBudgetedScopedCompoundCostGrant(monthly,provider,pool,ownerId)});
}
export function statedApplicationResource(runtime:RecognitionDeterministicRuntime,pool:Pool,ownerId:string){const a=authorities.get(runtime);
 return a&&a.resource.pool===pool&&a.resource.ownerId===ownerId&&a.live()?a.resource:null;}
export type StatedTurn=Readonly<{version:typeof statedApplicationPurpose}>;
const turns=new WeakMap<StatedTurn,{resource:Resource;id:string;fetcher:typeof fetch;secret:{wire?:string;quote?:RecognitionDispatch;consumed:boolean}}>;
export function issueStatedTurn(resource:Resource,id:string){const a=authorities.get(resource.runtime);
 if(!a||resource!==a.resource||!a.live()||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(id))return null;
 const secret:{wire?:string;quote?:RecognitionDispatch;consumed:boolean}={consumed:false};const ticket:StatedTurn=Object.freeze({version:statedApplicationPurpose});
 const fetcher:typeof fetch=async(endpoint,options)=>{
  const body=options?.body;if(!a.live()||String(endpoint)!==resource.certificate.endpoint||typeof body!=='string'||secret.consumed||body!==secret.wire)throw deny();
  const quote=secret.quote;secret.consumed=true;delete secret.wire;delete secret.quote;
  if(!quote||!await liveHeldSlot(resource,id,quote)||!a.live())throw deny();
  const result=await a.interpret(body);
  if(result===null||typeof result!=='string'||Buffer.byteLength(result)>recognitionWire.bytePolicy.maxResponseBytes)throw deny();
  return Response.json({model:resource.certificate.model,choices:[{finish_reason:'stop',message:{role:'assistant',content:result}}],usage:{prompt_tokens:1200,completion_tokens:40,total_tokens:1240}});
 };
 turns.set(ticket,{resource,id,secret,fetcher});return ticket;
}
export function readStatedTurn(t:StatedTurn,runtime:RecognitionDeterministicRuntime,pool:Pool,ownerId:string,id:string){const e=turns.get(t);
 return e?.id===id&&e.resource===statedApplicationResource(runtime,pool,ownerId)?{resource:e.resource,fetcher:e.fetcher}:null;}
export function armStatedTurn(t:StatedTurn,o:StatedCalculatorIntent,s:RecognitionExtractionSource,quote:RecognitionDispatch){const e=turns.get(t);
 if(!e||!statedIntentBelongsTo(o,s)||e.secret.consumed||e.secret.wire||e.id!==s.frame.requestId||
  statedApplicationResource(e.resource.runtime,e.resource.pool,e.resource.ownerId)!==e.resource||
  !same(quote.basis,{...s.frame,contextDigest:recognitionDigest([])}))return false;
 const wire=recognitionDispatchBody(quote,e.resource.certificate),payload=JSON.parse(JSON.parse(wire).messages[1].content);
 if(payload.original!==s.evidence.text||!same(payload.context,[])||!same(Object.keys(payload).sort(),['context','original','registry']))return false;
 // Check the actual quoted projection belongs to this offered owner before releasing a single byte to the interpreter.
 const surface=statedIntentSurface(o,s);
 if(!surface||!Object.hasOwn(payload.registry,'signatures')||!same(Object.keys(payload.registry.signatures),['calc:'+surface.operation]))return false;
 e.secret.wire=wire;e.secret.quote=quote;return true;
}

import type {PoolClient} from 'pg';
import type {CallReceipt} from './assistant-workflow.ts';
import {tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {nextStoreVersion} from './analyzer-recognition-read-contract.ts';
export type StatedResource=Resource;
const callDigest=(q:RecognitionDispatch)=>nextCallFingerprint({phase:'understand',protocol:recognitionContract.transportVersion,
 prompt:recognitionContract.promptHash,schema:recognitionContract.schemaHash,
 input:{wireDigest:q.wireDigest,profile:q.certificate.primaryProfileId,revision:q.certificate.revision}});
/** A source quotation alone is not consent to dispatch. A distinct transaction must observe the actually committed native reservation with its matching body, frame, price, owner and live lease. */
async function liveHeldSlot(r:Resource,id:string,q:RecognitionDispatch){const db=await r.pool.connect();let destroy=false;
 try{await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true),set_config('statement_timeout','3s',true)",[r.ownerId]);
  const row=(await db.query(`SELECT t.request,t.expected,t.state,t.execution_token IS NOT NULL AND t.execution_until>clock_timestamp() AS current_lease,
   i.state AS si,i.step,i.fingerprint,c.state AS cs,c.reserved_atoms::text AS held,c.project_id,c.quoted_model_version AS qm,c.quoted_input_tokens AS qi,c.quoted_output_tokens AS qo,
   a.workflow,a.receipt FROM finance.analyzer_task_request t JOIN finance.assistant_run a ON (t.user_id,t.id)=(a.user_id,a.request_id)
   JOIN commerce.analyzer_request i ON (i.user_id,i.request_id)=(t.user_id,t.id) JOIN commerce.ai_cost_reservation c ON (c.user_id,c.request_id,c.step)=(i.user_id,i.request_id,i.step)
   WHERE t.user_id=$1 AND t.id=$2`,[r.ownerId,id])).rows;
  const x=row[0],slot=x?.receipt?.calls?.[0];
  const ok=row.length===1&&x.state==='pending'&&x.current_lease===true&&x.si==='sent'&&x.cs==='reserved'&&x.step==='assistant_0'&&
   x.request?.recognition?.applicationStated===r.profileDigest&&x.request.recognition.certificate===recognitionDigest(q.certificate)&&
   same(x.request.binding,r.provider.binding)&&x.request.body?.id===id&&q.basis.sourceDigest===recognitionDigest(x.request.body.text)&&
   x.fingerprint===createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(x.request)).digest('hex')&&
   x.held===q.reserveAtoms.toString()&&x.qm===q.bound.modelVersion&&x.qi===q.bound.inputTokens&&x.qo===q.bound.outputTokens&&x.project_id===r.provider.policy.projectId&&
   x.workflow===nextStoreVersion&&x.receipt.calls.length===1&&slot?.state==='sent'&&slot.phase==='understand'&&slot.fingerprint===callDigest(q);
  await db.query('COMMIT');return ok;
 }catch(error){try{await db.query('ROLLBACK');}catch{destroy=true;}throw error;}finally{db.release(destroy);}
}
/** One real row pair, followed by one native billed unit. Inspect append-only usage, never try to acquire a write lock on it. */
export async function verifyStatedCost(db:PoolClient,r:Resource,id:string,fingerprint:string,calls:readonly CallReceipt[],completed:boolean){
 if(statedApplicationResource(r.runtime,r.pool,r.ownerId)!==r||calls.length!==1)return false;
 const call=calls[0],u=call?.usage;if(!call||call.phase!=='understand'||call.state!=='received'||typeof call.value!=='string'||!u||u.modelVersion!==r.certificate.model)return false;
 const rows=(await db.query(`SELECT i.step,i.state,i.provider,i.model,i.fingerprint,i.usage_state,i.model_version,i.input_tokens,i.output_tokens,
  c.project_id,c.state AS cs,c.quoted_model_version AS qm,c.quoted_input_tokens AS qi,c.quoted_output_tokens AS qo,c.reported_model_version AS rm,
  c.reported_input_tokens AS ri,c.reported_output_tokens AS ro,c.reserved_atoms::text AS held,c.settled_atoms::text AS actual,c.price,
  i.anchor_at=t.anchor_at AND i.period_start=t.period_start AS same_period,
  (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2) AS attempts,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2) AS holds
  FROM commerce.analyzer_request i JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step)
  JOIN finance.analyzer_task_request t ON (i.user_id,i.request_id)=(t.user_id,t.id)
  WHERE i.user_id=$1 AND i.request_id=$2 FOR SHARE OF i,c`,[r.ownerId,id])).rows;
 const x=rows[0];if(rows.length!==1||x.step!=='assistant_0'||x.provider!=='cashneuro-analyzer-next/1'||x.model!==u.modelVersion||
  x.fingerprint!==fingerprint||x.attempts!==1||x.holds!==1||!x.same_period||x.project_id!==r.provider.policy.projectId||x.state!==(completed?'completed':'received')||
  x.usage_state!=='reported'||x.cs!=='settled'||x.model_version!==u.modelVersion||x.qm!==u.modelVersion||x.rm!==u.modelVersion||
  x.input_tokens!==u.inputTokens||x.output_tokens!==u.outputTokens||x.ri!==u.inputTokens||x.ro!==u.outputTokens||
  x.qi!==statedFixtureInputBound||x.qo!==200||x.qi<u.inputTokens||x.qo<u.outputTokens||!same(x.price,r.provider.policy.price)||
  x.held!==tokenCost(r.certificate.price,x.qi,x.qo).toString()||x.actual!==tokenCost(r.certificate.price,u.inputTokens,u.outputTokens).toString())return false;
 const units=(await db.query(`SELECT u.*,u.anchor_at=i.anchor_at AND u.period_start=i.period_start AS same_period FROM commerce.analyzer_usage u
  JOIN commerce.analyzer_request i USING(user_id,request_id) WHERE u.user_id=$1 AND u.request_id=$2`,[r.ownerId,id])).rows;
 if(!completed)return units.length===0;
 return units.length===1&&units[0].same_period===true&&units[0].units===1&&units[0].input_tokens===u.inputTokens&&units[0].output_tokens===u.outputTokens&&
  units[0].model===u.modelVersion&&units[0].provider===x.provider&&units[0].provider_version===nextStoreVersion;
}

import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {prepareRecognitionDispatch} from './analyzer-recognition-dispatch.ts';
import {projectRecognition,recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import {partitionRecognitionQuotedReply} from './analyzer-recognition-cases.ts';
import {issueRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource,type RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {offerStatedCalculatorIntent,admitStatedCalculatorIntent} from './analyzer-recognition-calculator-binding.ts';
import {invokeRecognitionCalculator} from './analyzer-recognition-calculators.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {yandexCatalogWithNameEvidence} from './yandex-runtime.ts';
export const statedFixtureInputBound=3500;
/** Rebuild the original single-owner C07 quote and C04 binding from the current local catalogue.
 * No dispatch, callback or reservation occurs. Only a response for that exact wire and unchanged source yields the same real calculation. */
export async function recheckStatedCalculation(db:PoolClient,r:Resource,frame:RecognitionSourceFrame,basis:JsonObject,original:string,
 answer:Answer,call:CallReceipt|undefined){
 if(!call||call.state!=='received'||typeof call.value!=='string'||basis.ownerId!==r.ownerId||!answer.calculation||answer.mode!=='ai'||
    r!==statedApplicationResource(r.runtime,r.pool,r.ownerId))return false;
 const deadline=performance.now()+8000,budget=recognitionWorkBudget(deadline,()=>performance.now());
 const issue=issueRecognitionCatalogSource(frame,original,await yandexCatalogWithNameEvidence(db,r.ownerId),budget);if(issue.status!=='issued')return false;
 const source=issue.source;
 try{
  const o=offerStatedCalculatorIntent(source,basis,budget);if(!o||o.owner!==answer.calculation.kind)return false;
  const qb={...frame,contextDigest:recognitionDigest([])},p=projectRecognition({candidates:[o.candidate],complete:true},qb,[],recognitionWire.bytePolicy.semanticMaxRequestBytes);
  if(p.status!=='projection_ready')return false;
  const quote=await prepareRecognitionDispatch({original,context:[],projection:p.projection,basis:qb,deploymentScope:'test',primaryProfileId:r.certificate.primaryProfileId,
   requiredFeatures:[],maxOutputTokens:200,deadline,tailMs:2000},r.certificate,{now:()=>performance.now(),current:async()=>r===statedApplicationResource(r.runtime,r.pool,r.ownerId),
   countTokens:async(_b,wireDigest,c)=>({wireDigest,model:c.model,counterId:c.counterId,templateHash:c.templateHash,method:'certified_upper',inputBound:statedFixtureInputBound})});
  if(quote.status!=='ready'||call.fingerprint!==callDigest(quote.quote))return false;
  const d=partitionRecognitionQuotedReply(call.value,quote.quote,p.projection,budget,()=>o.owner),proof=admitStatedCalculatorIntent(o,d,p.projection,source,basis,budget);
  return !!proof?.node.parameters&&proof.node.proof==='model_only'&&same(answer.calculation,invokeRecognitionCalculator(recognitionExecutionKey(proof.node),'registered',proof.node.parameters,budget));
 }finally{retireRecognitionExtractionSource(source);}
}
