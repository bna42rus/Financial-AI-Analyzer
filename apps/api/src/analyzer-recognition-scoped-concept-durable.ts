import {isDeepStrictEqual as same} from 'node:util';
import {projectRecognitionGlossaryOffer} from './analyzer-recognition-glossary.ts';
import {projectRecognition,type RecognitionProjection} from './analyzer-recognition-catalogue.ts';
import {prepareRecognitionDispatch,recognitionDispatchBody,recognitionContract,type RecognitionCertificate,type RecognitionDispatch} from './analyzer-recognition-dispatch.ts';
import {readRecognitionScopedPublicConcept,type RecognitionScopedPublicConceptGrant} from './analyzer-recognition-scoped-public-concept.ts';
import {recognitionDigest,recognitionWire,freezeRecognitionValue,type JsonObject} from './analyzer-recognition-wire.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {nextCallFingerprint} from './analyzer-next-model-call.ts';
import {assistantWorkflowVersion,type CallReceipt} from './assistant-workflow.ts';
import {checkedAssistantReceipt} from './assistant-journal.ts';
import {tokenCost} from '../../../packages/analyzer/src/cost.ts';

export const recognitionDurableScopedConceptVersion='cashneuro-recognition-scoped-interpretation-test/1';
export type RecognitionDurableScopedConceptBinding=Readonly<{
 version:typeof recognitionDurableScopedConceptVersion;requestFingerprint:string;
 requestId:string;outerSourceDigest:string;basisDigest:string;scopeDigest:string;partitionDigest:string;
 publicSourceDigest:string;publicContextDigest:string;extent:Readonly<{start:number;end:number}>;
 quoteWireDigest:string;certificateDigest:string;boundDigest:string;
}>;
export type RecognitionDurableScopedConceptQuote=Readonly<{
 version:typeof recognitionDurableScopedConceptVersion;bindingDigest:string;callFingerprint:string;
}>;
type Quote=Readonly<{source:RecognitionExtractionSource;grant:RecognitionScopedPublicConceptGrant;
 binding:RecognitionDurableScopedConceptBinding;quote:RecognitionDispatch;projection:RecognitionProjection}>;
const issuedQuotes=new WeakMap<RecognitionDurableScopedConceptQuote,Quote>();
const wirePolicy=recognitionWire.bytePolicy;
export async function quoteRecognitionDurableScopedConcept(grant:RecognitionScopedPublicConceptGrant,source:RecognitionExtractionSource,
 basis:JsonObject,requestFingerprint:string,certificate:RecognitionCertificate,deadline:number,current:()=>Promise<boolean>):
 Promise<RecognitionDurableScopedConceptQuote|null>{
 const proof=readRecognitionScopedPublicConcept(grant,source,basis);
 if(proof?.glossaryOffer.route!=='interpret'||certificate.deploymentScope!=='test'||
    !/^[a-f0-9]{64}$/u.test(requestFingerprint))return null;
 const {glossarySource,glossaryOffer,glossaryExtent}=proof;
 const slice=projectRecognitionGlossaryOffer(glossaryOffer,glossarySource,[{id:'request'}]);
 if(!slice?.canValidate)return null;
 const scope=Object.freeze({...glossarySource.frame,contextDigest:recognitionDigest(slice.context)});
 const selected=projectRecognition(slice,scope,slice.context,wirePolicy.semanticMaxRequestBytes);
 if(selected.status!=='projection_ready')return null;
 const prepared=await prepareRecognitionDispatch({original:glossarySource.evidence.text,context:slice.context,
  projection:selected.projection,basis:scope,deploymentScope:'test',primaryProfileId:certificate.primaryProfileId,
  requiredFeatures:slice.requiredFeatures,maxOutputTokens:300,deadline,tailMs:100},certificate,
  {now:()=>performance.now(),current,
   async countTokens(_body,wireDigest,active){
    return {wireDigest,counterId:active.counterId,templateHash:active.templateHash,model:active.model,method:'certified_upper',inputBound:3500};
   }});
 if(prepared.status!=='ready'||!readRecognitionScopedPublicConcept(grant,source,basis))return null;
 const {quote}=prepared;
 const binding:RecognitionDurableScopedConceptBinding=freezeRecognitionValue({
  version:recognitionDurableScopedConceptVersion,requestFingerprint,requestId:source.frame.requestId,
  outerSourceDigest:source.frame.sourceDigest,basisDigest:source.frame.basisDigest,
  scopeDigest:recognitionDigest([basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation]),
  partitionDigest:grant.partitionDigest,publicSourceDigest:quote.basis.sourceDigest,publicContextDigest:quote.basis.contextDigest,
  extent:glossaryExtent,quoteWireDigest:quote.wireDigest,certificateDigest:recognitionDigest(quote.certificate),boundDigest:recognitionDigest(quote.bound),
 });
 const callFingerprint=nextCallFingerprint({phase:'understand',protocol:recognitionContract.transportVersion,
  prompt:recognitionContract.promptHash,schema:recognitionContract.schemaHash,
  input:{wireDigest:quote.wireDigest,profile:quote.certificate.primaryProfileId,revision:quote.certificate.revision}});
 const view=freezeRecognitionValue({version:recognitionDurableScopedConceptVersion,bindingDigest:recognitionDigest(binding),callFingerprint} as const);
 issuedQuotes.set(view,Object.freeze({source,grant,binding,quote,projection:selected.projection}));return view;
}
export function readRecognitionDurableScopedQuote(view:RecognitionDurableScopedConceptQuote,
 source:RecognitionExtractionSource,basis:JsonObject):Quote|null{
 const data=issuedQuotes.get(view);
 return data?.source===source&&readRecognitionScopedPublicConcept(data.grant,source,basis)?data:null;
}
/** For the isolated lane only: persist this under immutable commerce.fingerprint.
 * Ordinary readiness/lookup must continue to expect the old request fingerprint. */
export function recognitionDurableScopedCommerceFingerprint(view:RecognitionDurableScopedConceptQuote,source:RecognitionExtractionSource,basis:JsonObject){
 const data=readRecognitionDurableScopedQuote(view,source,basis);
 return data?recognitionDigest({purpose:recognitionDurableScopedConceptVersion,outer:data.binding.requestFingerprint,binding:view.bindingDigest}):null;
}
export type RecognitionDurableScopedRows=Readonly<{
 step:string;fingerprint:string;provider:string;state:string;usage_state:string;error_code:string|null;input_tokens:number|null;output_tokens:number|null;model_version:string|null;
 cost_state:string;quoted_model_version:string;quoted_input_tokens:number;quoted_output_tokens:number;
 reported_model_version:string|null;reported_input_tokens:number|null;reported_output_tokens:number|null;
 price:unknown;reserved_atoms:string;settled_atoms:string|null;
}>;
/** Comparison only, not a received witness. The caller must take both rows
 * from the same authorized native transaction and check / reissue C08. */
export function compareRecognitionDurableScopedSettlement(view:RecognitionDurableScopedConceptQuote,source:RecognitionExtractionSource,
 basis:JsonObject,calls:readonly CallReceipt[],row:RecognitionDurableScopedRows){
 const data=readRecognitionDurableScopedQuote(view,source,basis),call=calls[0],fingerprint=recognitionDurableScopedCommerceFingerprint(view,source,basis);
 if(!data||!fingerprint||calls.length!==1||call?.phase!=='understand'||call.fingerprint!==view.callFingerprint||
    row.step!=='assistant_0'||row.fingerprint!==fingerprint||row.provider!=='cashneuro-analyzer-next/1'||
    row.quoted_model_version!==data.quote.bound.modelVersion||row.quoted_input_tokens!==data.quote.bound.inputTokens||
    row.quoted_output_tokens!==data.quote.bound.outputTokens||!same(row.price,data.quote.certificate.price)||
    row.reserved_atoms!==data.quote.reserveAtoms.toString())return null;
 if((call.state==='sent'||call.state==='unknown')&&!call.usage&&
    (row.state==='sent'&&row.cost_state==='reserved'||row.state==='unknown'&&row.cost_state==='unknown')&&
    row.usage_state==='unknown'&&row.settled_atoms===null&&row.reported_input_tokens===null&&row.reported_output_tokens===null&&
    row.reported_model_version===null)return {kind:'held'} as const;
 if(call.state==='failed'&&call.code==='ASSISTANT_TURN_DEADLINE'&&!call.usage&&row.state==='failed'&&
    row.cost_state==='released'&&row.usage_state==='not_sent'&&row.error_code==='ASSISTANT_TURN_DEADLINE'&&
    row.input_tokens===null&&row.output_tokens===null&&row.settled_atoms==='0'&&row.reported_input_tokens===null&&
    row.reported_output_tokens===null&&row.reported_model_version===null)return {kind:'definitely_not_sent'} as const;
 const u=call.usage;
 if(call.state!=='received'||!u||typeof call.value!=='string'||row.cost_state!=='settled'||
    (row.state!=='received'&&row.state!=='completed')||row.usage_state!=='reported'||
    row.model_version!==u.modelVersion||row.reported_model_version!==u.modelVersion||row.quoted_model_version!==u.modelVersion||
    row.input_tokens!==u.inputTokens||row.reported_input_tokens!==u.inputTokens||row.output_tokens!==u.outputTokens||
    row.reported_output_tokens!==u.outputTokens||u.inputTokens>row.quoted_input_tokens||u.outputTokens>row.quoted_output_tokens||
    row.settled_atoms!==tokenCost(data.quote.certificate.price,u.inputTokens,u.outputTokens).toString())return null;
 return {kind:'transport_settled',settlementDigest:recognitionDigest({binding:view.bindingDigest,call:view.callFingerprint,
  paidObserved:row.settled_atoms,usage:u,responseDigest:recognitionDigest(call.value)})} as const;
}

import {Client,type Pool,type PoolClient} from 'pg';
import {commitApplicationOuterClaim,hasApplicationOuterClaim,type ApplicationOuterClaimPins} from './analyzer-recognition-application-outer-claim.ts';
import type {RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {applicationSemanticResource} from './analyzer-recognition-application-semantic-runtime.ts';
import {isAssistantProvider,type AssistantProvider} from './analyzer-assistant-provider.ts';
import {nextStoreVersion} from './analyzer-recognition-read-contract.ts';
import {completionEndpoints} from './benchmark-transport.ts';
import {proveRecognitionScopedPublicConceptQuotedReply,readRecognitionScopedPublicConceptProof,
 type RecognitionScopedPublicConceptProof} from './analyzer-recognition-scoped-public-concept.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';

export type RecognitionDurableScopedConceptWitness=Readonly<{
 version:typeof recognitionDurableScopedConceptVersion;bindingDigest:string;settlementDigest:string;
}>;
type Witness=Readonly<{
 grant:RecognitionScopedPublicConceptGrant;source:RecognitionExtractionSource;basis:JsonObject;
 scopedProof:RecognitionScopedPublicConceptProof;quoteWireDigest:string;callFingerprint:string;
 requestFingerprint:string;scopeDigest:string;acceptedSemanticDigest:string;
 recheck:()=>Promise<boolean>;
}>;
const witnesses=new WeakMap<RecognitionDurableScopedConceptWitness,Witness>();
const applicationOuterPins=new WeakMap<RecognitionDurableScopedConceptWitness,ApplicationOuterClaimPins>();
export const hasApplicationScopedWitness=(witness:RecognitionDurableScopedConceptWitness)=>applicationOuterPins.has(witness);
export async function claimApplicationScopedNativeWork(witness:RecognitionDurableScopedConceptWitness,plan:string,authorize:(db:PoolClient)=>Promise<void>){
 const pins=applicationOuterPins.get(witness);return !!pins&&await commitApplicationOuterClaim(pins,plan,authorize);
}
export async function currentApplicationScopedNativeWork(witness:RecognitionDurableScopedConceptWitness,plan:string,db:PoolClient){
 const pins=applicationOuterPins.get(witness);return !!pins&&await hasApplicationOuterClaim(db,pins,plan);
}
export function readRecognitionDurableScopedConcept(witness:RecognitionDurableScopedConceptWitness,grant:RecognitionScopedPublicConceptGrant,
 source:RecognitionExtractionSource,basis:JsonObject){
 const data=witnesses.get(witness);
 if(data?.source!==source||data.grant!==grant||!same(data.basis,basis)||
    !readRecognitionScopedPublicConceptProof(data.scopedProof,grant,source,basis))return null;
 const {scopedProof,quoteWireDigest,callFingerprint,requestFingerprint,scopeDigest,acceptedSemanticDigest}=data;
 return Object.freeze({scopedProof,parentFrame:source.frame,bindingDigest:witness.bindingDigest,settlementDigest:witness.settlementDigest,
  bindingVersion:witness.version,quoteWireDigest,callFingerprint,requestFingerprint,scopeDigest,acceptedSemanticDigest});
}
export async function recheckRecognitionDurableScopedConcept(witness:RecognitionDurableScopedConceptWitness,grant:RecognitionScopedPublicConceptGrant,
 source:RecognitionExtractionSource,basis:JsonObject){
 const before=readRecognitionDurableScopedConcept(witness,grant,source,basis);
 return !!before&&await witnesses.get(witness)!.recheck()===true&&!!readRecognitionDurableScopedConcept(witness,grant,source,basis);
}
export type RecognitionNativeScopedDurableGrant=Readonly<{version:typeof recognitionDurableScopedConceptVersion}>;
type Rehearsal=Readonly<{pool:Pool;provider:AssistantProvider;ownerId:string;requestId:string;database:string;
 certificate:RecognitionCertificate;fetcher:typeof fetch;mode:'replay_only'|'allow';application?:RecognitionDeterministicRuntime}>;
const fixtures=new WeakMap<RecognitionNativeScopedDurableGrant,Rehearsal>();
const armed=new WeakMap<RecognitionNativeScopedDurableGrant,string>();
/** The app script may receive ONLY bytes from an actual C04-issued public
 * projection, not any JSON a caller could construct from a finance request. */
export function armApplicationScopedTurn(ticket:RecognitionNativeScopedDurableGrant,view:RecognitionDurableScopedConceptQuote,
 source:RecognitionExtractionSource,basis:JsonObject){
 const t=fixtures.get(ticket),q=readRecognitionDurableScopedQuote(view,source,basis);
 if(!t?.application||t.mode!=='allow'||!q||armed.has(ticket)||t.requestId!==source.frame.requestId||t.ownerId!==basis.ownerId||
  !applicationSemanticResource(t.application,t.pool,t.ownerId)||!same(t.certificate,q.quote.certificate))return false;
 armed.set(ticket,recognitionDispatchBody(q.quote,t.certificate));return true;
}

const actor=/^synthetic-scoped-concept-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const request=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
export function createRecognitionNativeScopedDurableGrant(pool:Pool,provider:AssistantProvider,ownerId:string,requestId:string,
 script:Readonly<{reply:string}|{deliveryUnknown:true}|{replayOnly:true}>,observeDispatch:(count:number,publicWire:string)=>void|Promise<void>=()=>{}):RecognitionNativeScopedDurableGrant|null{
 const cfg=(pool as Pool&{options?:{host?:string;database?:string;connectionString?:unknown;stream?:unknown;Client?:unknown}}).options;
 if(!cfg||cfg.host!=='127.0.0.1'||!cfg.database||!/^finance_security_test_[0-9a-f]{16}$/u.test(cfg.database)||
    cfg.connectionString!==undefined||cfg.stream!==undefined||cfg.Client!==undefined||
    !isAssistantProvider(provider)||provider.pool!==pool||provider.environment!=='test'||!provider.policy.projectId.startsWith('test/scoped-concept/')||
    !actor.test(ownerId)||!request.test(requestId)||!script||Object.getPrototypeOf(script)!==Object.prototype||Reflect.ownKeys(script).length!==1)return null;
 const reply=Object.getOwnPropertyDescriptor(script,'reply')?.value;
 const unknown=Object.getOwnPropertyDescriptor(script,'deliveryUnknown')?.value===true;
 const replayOnly=Object.getOwnPropertyDescriptor(script,'replayOnly')?.value===true;
 if(!unknown&&!replayOnly&&(typeof reply!=='string'||Buffer.byteLength(reply)>wirePolicy.maxResponseBytes))return null;
 return issueTurn(pool,provider,ownerId,requestId,cfg.database,replayOnly,async wire=>{
  await observeDispatch(1,wire);return unknown?null:reply;
 });
}
/** Per-turn ticket is derived from the authenticated resource. No caller-supplied
 * expected question, response, request enrollment, or transport is stored. */
export function issueApplicationScopedTurn(runtime:RecognitionDeterministicRuntime,pool:Pool,ownerId:string,id:string,read:boolean){
 const s=applicationSemanticResource(runtime,pool,ownerId);
 return s&&request.test(id)?issueTurn(pool,s.provider,ownerId,id,runtime.database,read,s.interpret,runtime):null;
}
function issueTurn(pool:Pool,provider:AssistantProvider,ownerId:string,requestId:string,database:string,replayOnly:boolean,
 interpret:(wire:string)=>Promise<string|null>,application?:RecognitionDeterministicRuntime):RecognitionNativeScopedDurableGrant{
 const {modelVersion}=provider.model.bound;
 const certificate:RecognitionCertificate=freezeRecognitionValue({contract:recognitionContract,primaryProfileId:application?'application-scoped-concept-offline':'native-scoped-concept-test',
  revision:application?'application-scoped-concept-offline/1':'native-scoped-concept-test/1',provider:'cloud',endpoint:completionEndpoints.cloud,model:modelVersion,counterId:'scoped-test-fixed-counter',
  templateHash:'scoped-test-fixed-template',deploymentScope:'test',pathMaxRequestBytes:wirePolicy.semanticMaxRequestBytes,
  maxRequestBytes:wirePolicy.semanticMaxRequestBytes,contextLimit:32768,outputLimit:900,p95Ms:30,timeoutMs:1000,features:[],price:provider.policy.price});
 let calls=0;
 const fetcher:typeof fetch=async(endpoint,options)=>{
  if(replayOnly||application&&!applicationSemanticResource(application,pool,ownerId)||String(endpoint)!==certificate.endpoint||typeof options?.body!=='string'||++calls!==1)
   throw new Error('SCOPED_DURABLE_TRANSPORT_DENIED');
  if(application){if(armed.get(grant)!==options.body)throw Error('APPLICATION_PUBLIC_PROJECTION_REQUIRED');armed.delete(grant);}
  const reply=await interpret(options.body);
  if(reply===null)throw Error('SYNTHETIC_DELIVERY_UNKNOWN');
  if(typeof reply!=='string'||Buffer.byteLength(reply)>wirePolicy.maxResponseBytes)throw Error('SCOPED_DURABLE_RESPONSE_DENIED');
  return Response.json({model:certificate.model,choices:[{finish_reason:'stop',message:{role:'assistant',content:reply}}],
   usage:{prompt_tokens:1200,completion_tokens:40,total_tokens:1240}});
 };
 const grant=freezeRecognitionValue({version:recognitionDurableScopedConceptVersion} as const);
 fixtures.set(grant,Object.freeze({pool,provider,ownerId,requestId,database,certificate,fetcher,mode:replayOnly?'replay_only':'allow',...(application?{application}:{})}));
 return grant;
}
export function readRecognitionNativeScopedDurableGrant(grant:RecognitionNativeScopedDurableGrant,pool:Pool,provider:AssistantProvider,ownerId:string,requestId:string){
 const live=fixtures.get(grant);
 return live?.pool===pool&&live.provider===provider&&live.ownerId===ownerId&&live.requestId===requestId?live:null;
}
export async function readRecognitionDurableScopedRows(db:PoolClient,ownerId:string,requestId:string){
 return (await db.query<RecognitionDurableScopedRows>(`SELECT r.step,r.fingerprint,r.provider,r.state,r.usage_state,r.error_code,r.input_tokens,r.output_tokens,r.model_version,
  c.state AS cost_state,c.quoted_model_version,c.quoted_input_tokens,c.quoted_output_tokens,c.reported_input_tokens,c.reported_output_tokens,
  c.reported_model_version,c.price,c.reserved_atoms::text,c.settled_atoms::text
  FROM commerce.analyzer_request r JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step)
  WHERE r.user_id=$1 AND r.request_id=$2 ORDER BY r.step FOR KEY SHARE OF r,c`,[ownerId,requestId])).rows;
}
/** Only real PostgreSQL in the exact isolated fixture is admissible. Use
 * the guarded owner transaction, lease and session fence; a detached callback
 * cannot contribute SQL rows, amounts, response or any reusable proof. */
export async function issueRecognitionDurableScopedConcept(
 view:RecognitionDurableScopedConceptQuote,source:RecognitionExtractionSource,basis:JsonObject,
 fixture:RecognitionNativeScopedDurableGrant,lease:string,
 within:<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>,budget:RecognitionWorkBudget,
):Promise<RecognitionDurableScopedConceptWitness|null>{
 const data=readRecognitionDurableScopedQuote(view,source,basis),isolated=fixtures.get(fixture);
 if(!data||!isolated||isolated.ownerId!==basis.ownerId||isolated.requestId!==source.frame.requestId)return null;
 const rejoin=()=>within(async db=>{
  if(!(db instanceof Client))return null;
  const c=(await db.query(`SELECT t.id, t.expected, t.request, r.receipt FROM finance.analyzer_task_request t
   JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(t.user_id,t.id)
   WHERE t.user_id=$1 AND t.id=$2 AND t.chat_id=$3 AND t.chat_epoch=$4 AND t.generation=$5
    AND t.state='pending' AND t.execution_token=$6 AND t.execution_until>clock_timestamp() AND r.workflow=$8
    AND current_database()=$7 AND current_user='finance_api' AND host(inet_server_addr())='127.0.0.1' AND host(inet_client_addr())='127.0.0.1'
    AND nullif(current_setting('app.user_id',true),'')=$1 FOR UPDATE OF t,r`,
   [isolated.ownerId,isolated.requestId,basis.chatId,basis.chatEpoch,basis.generation,lease,isolated.database,nextStoreVersion])).rows[0];
  if(!c||c.request?.recognition?.scopedRehearsal!==recognitionDurableScopedConceptVersion||
     c.receipt?.fingerprint!==data.binding.requestFingerprint||!Array.isArray(c.receipt?.calls)||c.receipt?.result||c.receipt?.conversation||
     c.expected?.dataRevision!==basis.dataRevision||c.expected?.accessRevision!==basis.accessRevision||
     c.expected?.erasureRevision!==basis.erasureRevision||c.expected?.globalRevision!==basis.globalRevision||
     c.request?.body?.text!==source.evidence.text)return null;
  const checked=checkedAssistantReceipt({version:assistantWorkflowVersion,receipt:c.receipt},data.binding.requestFingerprint);
  if(checked.route||checked.result||checked.conversation)return null;
  const rows=await readRecognitionDurableScopedRows(db,isolated.ownerId,isolated.requestId);
  return {calls:checked.calls,rows};
 });
 const observed=await rejoin();
 if(observed?.rows.length!==1)return null;
 const receipt=compareRecognitionDurableScopedSettlement(view,source,basis,observed.calls,observed.rows[0]!);
 if(receipt?.kind!=='transport_settled')return null;
 const scopedProof=proveRecognitionScopedPublicConceptQuotedReply(data.grant,source,basis,data.quote,data.projection,observed.calls[0]!.value as string,budget);
 if(!scopedProof)return null;
 const checked=readRecognitionScopedPublicConceptProof(scopedProof,data.grant,source,basis);
 if(!checked)return null;
 const witness=freezeRecognitionValue({version:recognitionDurableScopedConceptVersion,bindingDigest:view.bindingDigest,settlementDigest:receipt.settlementDigest} as const);
 witnesses.set(witness,Object.freeze({grant:data.grant,source,basis,scopedProof,quoteWireDigest:data.binding.quoteWireDigest,
  callFingerprint:view.callFingerprint,requestFingerprint:data.binding.requestFingerprint,scopeDigest:data.binding.scopeDigest,
  acceptedSemanticDigest:recognitionDigest(checked.glossary.semantic),async recheck(){
   const current=await rejoin();
   if(current?.rows.length!==1)return false;
   const settled=compareRecognitionDurableScopedSettlement(view,source,basis,current.calls,current.rows[0]!);
   return settled?.kind==='transport_settled'&&settled.settlementDigest===receipt.settlementDigest;
  }}));
 if(isolated.application){
  const profile=applicationSemanticResource(isolated.application,isolated.pool,isolated.ownerId)?.profileDigest,
   commerce=recognitionDurableScopedCommerceFingerprint(view,source,basis);
  if(!profile||!commerce||typeof basis.chatId!=='string'||typeof basis.chatEpoch!=='string'||typeof basis.generation!=='string')return null;
  applicationOuterPins.set(witness,Object.freeze({pool:isolated.pool,runtime:isolated.application,user:isolated.ownerId,request:isolated.requestId,
   chat:basis.chatId,epoch:basis.chatEpoch,generation:basis.generation,lease,profile,fingerprint:data.binding.requestFingerprint,call:view.callFingerprint,
   commerce,settlement:receipt.settlementDigest}));
 }
 return witness;
}
