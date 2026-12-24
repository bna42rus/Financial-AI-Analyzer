import {currentReviewedCounter,type ReviewedCounterEvidence} from './analyzer-recognition-counter-evidence.ts';
import {readPreparedStagingProfile,type prepareStagingProfile} from './analyzer-recognition-staging-profile-preparation.ts';
import {minimizedPolicy} from './analyzer-recognition-minimized-policy.ts';
import {readStagingMinimizedServing} from './analyzer-recognition-staging-release.ts';
import {minimizedOfferedPacket,resolveMinimizedReply} from './analyzer-recognition-calculator-binding.ts';
import {quotedMinimizedPacket,recognitionCallContract} from './analyzer-recognition-dispatch.ts';
import {proposalOwner} from './analyzer-recognition-proposal-scope.ts';
import {proposalRegistryOwner,proposalRegistryInventory,proposalRegistryPinnedDigest} from './analyzer-recognition-proposal-registry.ts';
import {unselectedProposalSelection} from './analyzer-recognition-calculator-binding.ts';
/** Explicit in-process, local-test-only authority for ONE interpretation of financial conditions the user stated.
 * Separate from the application glossary callback. Nothing here opens a connection to a model or accepts request text from a caller. */
import {createHash} from 'node:crypto';
import {stableJSON} from './finance-history.ts';
import {nextPublicationSessionGuard} from './analyzer-next-session-latch.ts';
import {nextCallFingerprint} from './analyzer-next-model-call.ts';
import {isDeepStrictEqual as same} from 'node:util';
import type {Pool} from 'pg';
import type {Config} from './types.ts';
import {readRecognitionApplicationArchive,requireDeterministicRecognitionAccess,type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {readRecognitionStagingApplicationOwner,requireRecognitionStagingApplicationAccess,isRecognitionStagingApplicationRuntime,type RecognitionStagingApplicationRuntime} from './analyzer-recognition-staging-application-runtime.ts';
import {readRecognitionStagingReleasePin,type StagingRecognitionReleasePin} from './analyzer-recognition-staging-release.ts';
import {operatorStatementArchiveAllowsOwner,operatorStatementArchiveBinding} from './analyzer-statement-source-archive.ts';
import {syntheticSharedBudgetTestProviderScope,type AssistantProvider} from './analyzer-assistant-provider.ts';
import {createSyntheticSharedMonthlyCostGrant,isSyntheticBudgetedScopedCompoundCostGrant,type SyntheticSharedMonthlyCostGrant} from './analyzer-synthetic-shared-monthly-cost.ts';
import {recognitionDigest,recognitionWire,freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import {recognitionDispatchBody,recognitionContract,type RecognitionDispatch,type RecognitionCertificate} from './analyzer-recognition-dispatch.ts';
import {expandRecognitionRegistry} from './analyzer-recognition-compact.ts';
import {completionEndpoints} from './benchmark-transport.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {statedIntentBelongsTo,statedIntentSurface,statedIntentCanonicalRow,type StatedCalculatorIntent} from './analyzer-recognition-calculator-binding.ts';
import {statedProfiles,pairLanes,singleLanes,declaredOutputLimit,declaredStatedLane,declaredRowsOutputBound,isStatedPairLane,type StatedLane} from './analyzer-recognition-stated-profiles.ts';
export type {StatedLane} from './analyzer-recognition-stated-profiles.ts';
export const statedApplicationPurpose=statedProfiles.single.purpose;
import {readStatedPairQuote,offerStatedPair,quoteStatedPair,admitStatedPairReply,readCheckedStatedPair,type StatedPair,type StatedPairQuote} from './analyzer-recognition-stated-pair.ts';
export const pairedApplicationPurpose=statedProfiles.pair.purpose;
export const registeredApplicationPurpose=statedProfiles.registered_pair.purpose;
const purposeOf=(lane:StatedLane)=>statedProfiles[lane].purpose;
type Interpret=(wire:string)=>Promise<string|null>;
export type StatedApplicationRuntime=RecognitionDeterministicRuntime|RecognitionStagingApplicationRuntime;
type Resource=Readonly<{lane:StatedLane;runtime:StatedApplicationRuntime;pool:Pool;provider:AssistantProvider;ownerId:string;monthly?:SyntheticSharedMonthlyCostGrant;
 stage?:Readonly<{pin:StagingRecognitionReleasePin;email:string;binding:string}>;profileDigest:string;certificate:RecognitionCertificate}>;
type Authority={resource:Resource;interpret?:Interpret;live:()=>boolean};
const stagingAuthorities=new WeakMap<RecognitionStagingApplicationRuntime,Map<string,Map<StatedLane,Authority>>>();
const authorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const pairedAuthorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const registeredPairAuthorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const declaredPairAuthorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const declaredSingleAuthorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const alternativeSingleAuthorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const alternativePairAuthorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const privatePairAuthorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const proposalAuthorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const registryProposalAuthorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const neverSynthetic=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;interpret:Interpret;live:()=>boolean}>();
const table=(lane:StatedLane)=>({minimized_single:neverSynthetic,registry_proposal_single:registryProposalAuthorities,proposal_single:proposalAuthorities,private_pair:privatePairAuthorities,alternative_single:alternativeSingleAuthorities,alternative_pair:alternativePairAuthorities,single:authorities,declared_single:declaredSingleAuthorities,pair:pairedAuthorities,registered_pair:registeredPairAuthorities,declared_pair:declaredPairAuthorities})[lane];
const deny=()=>new TypeError('APPLICATION_STATED_TERMS_UNAVAILABLE');
/** Only an operator may install this callback on its own stock runtime; no HTTP/config field, fixture enrollment or public reader can do so. */
export function installStatedCalculatorAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 return installStated(config,runtime,provider,ownerId,interpret,'single');
}
export function installPairedCalculatorAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 return installStated(config,runtime,provider,ownerId,interpret,'pair');
}
export function installRegisteredStatedPairAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 return installStated(config,runtime,provider,ownerId,interpret,'registered_pair');
}
export function installDeclaredFinancePairAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 return installStated(config,runtime,provider,ownerId,interpret,'declared_pair');
}
export function installDeclaredFinanceSingleAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 return installStated(config,runtime,provider,ownerId,interpret,'declared_single');
}
export function installAlternativeFinanceSingleAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 return installStated(config,runtime,provider,ownerId,interpret,'alternative_single');
}
export function installAlternativeFinancePairAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 return installStated(config,runtime,provider,ownerId,interpret,'alternative_pair');
}
export function installPrivateNativePairAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 return installStated(config,runtime,provider,ownerId,interpret,'private_pair');
}
export function installSyntheticRegistryProposalAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 if(!proposalRegistryInventory().pinned)throw deny();
 return installStated(config,runtime,provider,ownerId,interpret,'registry_proposal_single');
}
export function installSyntheticTypedProposalAuthority(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 return installStated(config,runtime,provider,ownerId,interpret,'proposal_single');
}
function installStated(config:Config,runtime:RecognitionDeterministicRuntime,provider:AssistantProvider,ownerId:string,interpret:Interpret,lane:StatedLane){
 const authority=table(lane),purpose=purposeOf(lane);
 const archive=readRecognitionApplicationArchive(runtime,config.pool),brand=syntheticSharedBudgetTestProviderScope(provider);
 if(lane==='minimized_single'||config.environment!=='test'||!archive||authority.has(runtime)||!operatorStatementArchiveAllowsOwner(archive,ownerId)||typeof interpret!=='function'||
    brand?.profile!=='scoped_36'||brand.ownerId!==ownerId||brand.pool!==config.pool||brand.lane!=='assistant')throw deny();
 const pool=config.pool,monthly=createSyntheticSharedMonthlyCostGrant(provider,ownerId),profile=operatorStatementArchiveBinding(archive);
 if(!monthly||!profile||!isSyntheticBudgetedScopedCompoundCostGrant(monthly,provider,pool,ownerId))throw deny();
 const certificate:RecognitionCertificate=freezeRecognitionValue({contract:recognitionContract,primaryProfileId:statedProfiles[lane].profile,
  revision:purpose,provider:'cloud',endpoint:completionEndpoints.cloud,model:provider.model.bound.modelVersion,counterId:'scoped-test-fixed-counter',
  templateHash:statedProfiles[lane].template,deploymentScope:'test',pathMaxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,
  maxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,contextLimit:32768,outputLimit:declaredStatedLane(lane)?declaredOutputLimit:900,p95Ms:30,timeoutMs:1000,features:[],price:provider.policy.price});
 const profileDigest=recognitionDigest({purpose,ownerId,profile,binding:provider.binding,certificate,...(lane==='registry_proposal_single'?{sourceRoleManifest:proposalRegistryPinnedDigest}:{})});
 const resource=Object.freeze({lane,runtime,pool,provider,ownerId,monthly,certificate,profileDigest});
 authority.set(runtime,{resource,interpret,live:()=>archive===readRecognitionApplicationArchive(runtime,pool)&&
  operatorStatementArchiveAllowsOwner(archive,ownerId)&&isSyntheticBudgetedScopedCompoundCostGrant(monthly,provider,pool,ownerId)});
}
function authorityFor(runtime:StatedApplicationRuntime,ownerId:string,lane:StatedLane):Authority|undefined{
 return stagingAuthorities.get(runtime as RecognitionStagingApplicationRuntime)?.get(ownerId)?.get(lane)??table(lane).get(runtime as RecognitionDeterministicRuntime);
}
/** Register the independent versioned singleton and pair policies
 * (newer role families are not supersets of earlier purpose grants) under a NEW signed release namespace. No scripted reply,
 * synthetic grant/key or old sealed permission is inherited. */
export function installStagingStatedCalculatorAuthorities(runtime:RecognitionStagingApplicationRuntime,pool:Pool,ownerId:string){
 const owner=readRecognitionStagingApplicationOwner(runtime,pool,ownerId);
 if(!owner||!isRecognitionStagingApplicationRuntime(runtime,pool))throw deny();
 const {email,pin,provider}=owner,release=readRecognitionStagingReleasePin(pin,pool,provider,ownerId,email);
 if(!release)throw deny();
 let byOwner=stagingAuthorities.get(runtime);if(!byOwner){byOwner=new Map();stagingAuthorities.set(runtime,byOwner);}
 if(byOwner.has(ownerId))throw deny();const lanes=new Map<StatedLane,Authority>();
 for(const lane of [...singleLanes,...pairLanes]){
  if(lane==='minimized_single'||lane==='proposal_single'||lane==='registry_proposal_single')continue; // old release authorization cannot send unclassified user text.
  const stage=Object.freeze({pin,email,binding:release.binding});
  const profileDigest=recognitionDigest({purpose:'cashneuro-staging-stated-calculator/1',lane,ownerId,releaseBinding:release.binding,
   rolePolicy:statedProfiles[lane].policy,certificate:release.certificate});
  const resource=Object.freeze({lane,runtime,pool,provider,ownerId,stage,profileDigest,certificate:release.certificate});
  lanes.set(lane,Object.freeze({resource,live:()=>{
   const current=readRecognitionStagingApplicationOwner(runtime,pool,ownerId);
   return !!current&&current.email===email&&current.pin===pin&&current.provider===provider&&!!readRecognitionStagingReleasePin(pin,pool,provider,ownerId,email);
  }}));
 }
 byOwner.set(ownerId,lanes);
}
const minimizedCounters=new WeakMap<Resource,NonNullable<ReturnType<typeof readStagingMinimizedServing>>['countTokens']>();
// Sticky privacy mode: withholding or revoking the current approval must never fall back to an older raw-text sender.
const minimizedMounts=new WeakSet<RecognitionStagingApplicationRuntime>();
export const hasStagedMinimizedMount=(r:RecognitionStagingApplicationRuntime)=>minimizedMounts.has(r);
export function installStagedMinimizedProposal(runtime:RecognitionStagingApplicationRuntime,pool:Pool,ownerId:string,
 prep:ReturnType<typeof prepareStagingProfile>,current:()=>Readonly<{payload:string;signature:string}>|null,currentCounter:()=>ReviewedCounterEvidence|null){
 const actor=readRecognitionStagingApplicationOwner(runtime,pool,ownerId);if(!actor||minimizedMounts.has(runtime)||!proposalRegistryInventory().pinned)throw deny();
 const {pin,email,provider}=actor,base=readRecognitionStagingReleasePin(pin,pool,provider,ownerId,email);
 const inspect=()=>{try{const p=readPreparedStagingProfile(prep,runtime,pool,ownerId),v=current(),a=readRecognitionStagingApplicationOwner(runtime,pool,ownerId);
  const signed=p?.profile==='registry_proposal_v2'&&p.namespace===prep.namespace&&v&&a?.pin===pin&&a.provider===provider&&a.email===email?
   readStagingMinimizedServing(pin,v.payload,v.signature,ownerId,p.namespace):null;
  return signed&&currentReviewedCounter(currentCounter(),signed.artifact,signed.modelMetadataSha256,signed.counter)?signed:null;}catch{return null;}};
 const signed=inspect();if(!base||!signed)throw deny();
 const owners=stagingAuthorities.get(runtime)??new Map<string,Map<StatedLane,Authority>>(),lanes=owners.get(ownerId)??new Map<StatedLane,Authority>();
 if(lanes.has('minimized_single'))throw deny();owners.set(ownerId,lanes);stagingAuthorities.set(runtime,owners);
 const lane='minimized_single',stage=Object.freeze({pin,email,binding:base.binding}),certificate=signed.certificate;
 const profileDigest=recognitionDigest({purpose:statedProfiles[lane].purpose,lane,ownerId,releaseBinding:base.binding,preparedNamespace:prep.namespace,
  registry:proposalRegistryPinnedDigest,policy:minimizedPolicy,approval:signed.digest,certificate});
 const resource:Resource=Object.freeze({lane,runtime,pool,ownerId,provider,stage,profileDigest,certificate});
 let revoked=false;const live=()=>{if(!revoked&&inspect()?.digest!==signed.digest)revoked=true;return !revoked;};
 minimizedCounters.set(resource,async(...args)=>{if(!live())throw deny();return signed.countTokens(...args);});
 lanes.set(lane,Object.freeze({resource,live}));minimizedMounts.add(runtime);
}
export async function requireStatedApplicationAccess(db:PoolClient,runtime:StatedApplicationRuntime,pool:Pool,ownerId:string,authorize?:(db:PoolClient)=>Promise<void>){
 if(isRecognitionStagingApplicationRuntime(runtime,pool)){if(!authorize||!nextPublicationSessionGuard(authorize,ownerId))throw deny();return requireRecognitionStagingApplicationAccess(db,runtime,pool,ownerId,authorize);}
 return requireDeterministicRecognitionAccess(db,runtime as RecognitionDeterministicRuntime,pool,ownerId);
}
export function statedApplicationResource(runtime:StatedApplicationRuntime,pool:Pool,ownerId:string,lane:StatedLane='single'){const a=authorityFor(runtime,ownerId,lane);
 return a&&a.resource.pool===pool&&a.resource.ownerId===ownerId&&a.live()?a.resource:null;}
export function statedResourceForMarker(runtime:StatedApplicationRuntime,pool:Pool,ownerId:string,marker:unknown){
 if(typeof marker!=='string')return null;
 const matches=([...singleLanes,...pairLanes] as const).map(lane=>statedApplicationResource(runtime,pool,ownerId,lane)).filter(r=>!!r&&r.profileDigest===marker);
 return matches.length===1?matches[0]!:null;
}
export type StatedTurn=Readonly<{version:ReturnType<typeof purposeOf>}>;
const turns=new WeakMap<StatedTurn,{resource:Resource;id:string;fetcher?:typeof fetch;guardFetch:(endpoint:Parameters<typeof fetch>[0],options?:Parameters<typeof fetch>[1])=>Promise<void>;secret:{wire?:string;quote?:RecognitionDispatch;parent?:string;currentPair?:()=>boolean;consumed:boolean}}>;
export function issueStatedTurn(resource:Resource,id:string,authorize?:(db:PoolClient)=>Promise<void>){const a=authorityFor(resource.runtime,resource.ownerId,resource.lane);
 if(!a||resource!==a.resource||!a.live()||resource.stage&&(!authorize||!nextPublicationSessionGuard(authorize,resource.ownerId))||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(id))return null;
 const secret:{wire?:string;quote?:RecognitionDispatch;parent?:string;currentPair?:()=>boolean;consumed:boolean}={consumed:false};const ticket:StatedTurn=Object.freeze({version:purposeOf(resource.lane)});
 const guardFetch=async(endpoint:Parameters<typeof fetch>[0],options?:Parameters<typeof fetch>[1])=>{
  const body=options?.body;if(!a.live()||String(endpoint)!==resource.certificate.endpoint||typeof body!=='string'||secret.consumed||body!==secret.wire)throw deny();
  const quote=secret.quote;secret.consumed=true;delete secret.wire;delete secret.quote;
  if(!quote||!await liveHeldSlot(resource,id,quote,secret.parent,authorize)||!a.live()||isStatedPairLane(resource.lane)&&secret.currentPair?.()!==true)throw deny();
 };
 const fetcher:typeof fetch|undefined=resource.stage?undefined:async(endpoint,options)=>{
  const quote=secret.quote;await guardFetch(endpoint,options);
  if(!quote||!a.interpret||typeof options?.body!=='string')throw deny();
  const result=await a.interpret(options.body);
  if(result===null||typeof result!=='string'||Buffer.byteLength(result)>recognitionWire.bytePolicy.maxResponseBytes)throw deny();
  const completion=declaredStatedLane(resource.lane)?Buffer.byteLength(result):40;
  if(completion>quote.bound.outputTokens)throw deny();
  return Response.json({model:resource.certificate.model,choices:[{finish_reason:'stop',message:{role:'assistant',content:result}}],usage:{prompt_tokens:1200,completion_tokens:completion,total_tokens:1200+completion}});
 };
 turns.set(ticket,{resource,id,secret,fetcher,guardFetch});return ticket;
}
export function readStatedTurn(t:StatedTurn,runtime:StatedApplicationRuntime,pool:Pool,ownerId:string,id:string){const e=turns.get(t);
 return e?.id===id&&e.resource===statedApplicationResource(runtime,pool,ownerId,e.resource.lane)?{resource:e.resource,fetcher:e.fetcher}:null;}
export function armStatedTurn(t:StatedTurn,o:StatedCalculatorIntent,s:RecognitionExtractionSource,quote:RecognitionDispatch){const e=turns.get(t);
 if(!e||isStatedPairLane(e.resource.lane)||o.version!==statedProfiles[e.resource.lane].intentVersion||!statedIntentBelongsTo(o,s)||e.secret.consumed||e.secret.wire||e.id!==s.frame.requestId||
  statedApplicationResource(e.resource.runtime,e.resource.pool,e.resource.ownerId,e.resource.lane)!==e.resource||
  !same(quote.basis,{...s.frame,contextDigest:recognitionDigest([])}))return false;
 if(e.resource.lane==='minimized_single'){
  const p=minimizedOfferedPacket(o,s);if(!e.resource.stage||!p||quotedMinimizedPacket(quote)!==p||quote.bound.outputTokens!==statedReleaseOutputBound(e.resource))return false;
  e.secret.wire=recognitionDispatchBody(quote,e.resource.certificate);e.secret.quote=quote;return true;
 }
 const wire=recognitionDispatchBody(quote,e.resource.certificate),payload=JSON.parse(JSON.parse(wire).messages[1].content);
 if(payload.original!==s.evidence.text||!same(payload.context,[])||!same(Object.keys(payload).sort(),['context','original','registry']))return false;
 // Check the actual quoted projection belongs to this offered owner before releasing a single byte to the interpreter.
 const surface=statedIntentSurface(o,s);
 const registry=quote.representation==='registry-compact/1'?expandRecognitionRegistry(payload.registry):payload.registry;
 if(o.owner===null){
  const sel=unselectedProposalSelection(o,s);if(!sel||e.resource.stage||e.resource.lane!==(o.version==='cashneuro-fresh-proposal/2'?'registry_proposal_single':'proposal_single'))return false;
  const planned=projectRecognition({candidates:sel.candidates,complete:true},{...s.frame,contextDigest:recognitionDigest([])},[],recognitionWire.bytePolicy.semanticMaxRequestBytes);
  if(planned.status!=='projection_ready'||!same(registry,JSON.parse(planned.projection.payload))||
     !same(planned.projection.leafCandidates,sel.candidates))return false;
 }else if(!surface||!registry||typeof registry!=='object'||!Object.hasOwn(registry,'signatures')||!same(Object.keys(registry.signatures),['calc:'+surface.operation]))return false;
 if(e.resource.stage?quote.bound.outputTokens!==statedReleaseOutputBound(e.resource):declaredStatedLane(e.resource.lane)&&quote.bound.outputTokens!==statedSingletonOutputBound(o,s))return false;
 e.secret.wire=wire;e.secret.quote=quote;return true;
}

/** Only the provider's private transport can use this guard. Before raw fetch
 * it consumes the exact issued ticket and re-reads the committed native hold. */
export function readStagingStatedPrimaryGate(t:StatedTurn,provider:AssistantProvider,q:RecognitionDispatch){
 const e=turns.get(t),r=e?.resource;if(!e||!r?.stage||r.lane==='proposal_single'||r.lane==='registry_proposal_single'||r.provider!==provider||e.secret.quote!==q||e.secret.consumed||q.basis.requestId!==e.id||
  r!==statedApplicationResource(r.runtime,r.pool,r.ownerId,r.lane))return null;
 const p=readRecognitionStagingReleasePin(r.stage.pin,r.pool,provider,r.ownerId,r.stage.email);
 return p&&(r.lane==='minimized_single'?!!quotedMinimizedPacket(q)&&same(r.certificate,q.certificate):same(p.certificate,q.certificate))&&q.bound.outputTokens<=statedReleaseOutputBound(r)?Object.freeze({certificate:r.certificate,guardFetch:e.guardFetch}):null;
}
export function statedReleaseOutputBound(r:Resource){return Math.min(declaredOutputLimit,r.certificate.outputLimit);}
export function statedInputCounter(r:Resource){
 if(r.lane==='minimized_single'){const c=minimizedCounters.get(r);if(!c)throw deny();return c;}
 if(r.stage){const p=readRecognitionStagingReleasePin(r.stage.pin,r.pool,r.provider,r.ownerId,r.stage.email);if(!p)throw deny();return p.countTokens;}
 if(r.lane==='registry_proposal_single')return async(body:string,wireDigest:string,c:RecognitionCertificate)=>{
  const messages=JSON.parse(body).messages;
  if(!Array.isArray(messages)||messages.length!==2||messages[0]?.role!=='system'||messages[1]?.role!=='user'||
    typeof messages[0].content!=='string'||typeof messages[1].content!=='string'||
    createHash('sha256').update(messages[0].content).digest('hex')!=='1b1a2a9ac0e1e0e145a38b5023d973e4e9a2e147339de1b01d02b89722c3c935')throw deny();
  // This synthetic transport reports exactly 1200 prompt tokens by design.
  // Reserve that fixed fixture charge PLUS a conservative bound on the actual
  // variable source/registry bytes. Never use this as a provider tokenizer.
  const inputBound=1200+Buffer.byteLength(messages[1].content);if(inputBound>7000)throw deny();
  return {wireDigest,model:c.model,counterId:c.counterId,templateHash:c.templateHash,method:'certified_upper' as const,inputBound};
 };
 return async(_body:string,wireDigest:string,c:RecognitionCertificate)=>({wireDigest,model:c.model,counterId:c.counterId,templateHash:c.templateHash,method:'certified_upper' as const,inputBound:statedFixtureInputBound});
}
export function armPairedStatedTurn(t:StatedTurn,token:StatedPairQuote,pair:StatedPair,s:RecognitionExtractionSource,basis:JsonObject){
 const e=turns.get(t),q=readStatedPairQuote(token,pair,s,basis);
 if(!e||!isStatedPairLane(e.resource.lane)||t.version!==purposeOf(e.resource.lane)||pair.version!==statedProfiles[e.resource.lane].version||!q||!same(q.certificate,e.resource.certificate)||e.secret.consumed||e.secret.wire||
  e.id!==s.frame.requestId||q.basis.basisDigest!==s.frame.basisDigest||q.basis.requestId!==e.id||
  statedApplicationResource(e.resource.runtime,e.resource.pool,e.resource.ownerId,e.resource.lane)!==e.resource)return false;
 const wire=recognitionDispatchBody(q,e.resource.certificate);
 e.secret.parent=s.frame.sourceDigest;e.secret.wire=wire;e.secret.quote=q;e.secret.currentPair=()=>readStatedPairQuote(token,pair,s,basis)===q;return true;
}
/** Distinct from the wire's narrowed C07 source: the journal still authenticates the immutable full turn. */
export function statedPairQuoteForParent(t:StatedTurn,r:Resource,id:string,parentDigest:string,q:RecognitionDispatch){
 const e=turns.get(t);return isStatedPairLane(r.lane)&&t.version===purposeOf(r.lane)&&e?.resource===r&&e.id===id&&q.basis.requestId===id&&
  e.resource===statedApplicationResource(r.runtime,r.pool,r.ownerId,r.lane)&&e.secret.currentPair?.()===true&&
  e.secret.parent===parentDigest&&e.secret.quote===q&&!e.secret.consumed;
}
import type {PoolClient} from 'pg';
import type {CallReceipt} from './assistant-workflow.ts';
import {tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {nextStoreVersion} from './analyzer-recognition-read-contract.ts';
export type StatedResource=Resource;
const callDigest=(q:RecognitionDispatch)=>nextCallFingerprint({phase:'understand',protocol:recognitionCallContract(q).transportVersion,
 prompt:recognitionCallContract(q).promptHash,schema:recognitionCallContract(q).schemaHash,
 input:{wireDigest:q.wireDigest,profile:q.certificate.primaryProfileId,revision:q.certificate.revision}});
/** A source quotation alone is not consent to dispatch. A distinct transaction must observe the actually committed native reservation with its matching body, frame, price, owner and live lease. */
async function liveHeldSlot(r:Resource,id:string,q:RecognitionDispatch,parent?:string,authorize?:(db:PoolClient)=>Promise<void>){const db=await r.pool.connect();let destroy=false;
 try{await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true),set_config('statement_timeout','3s',true)",[r.ownerId]);
  if(r.stage)await requireStatedApplicationAccess(db,r.runtime,r.pool,r.ownerId,authorize);
  const row=(await db.query(`SELECT t.request,t.expected,t.state,t.execution_token IS NOT NULL AND t.execution_until>clock_timestamp() AS current_lease,
   i.state AS si,i.step,i.fingerprint,c.state AS cs,c.reserved_atoms::text AS held,c.project_id,c.quoted_model_version AS qm,c.quoted_input_tokens AS qi,c.quoted_output_tokens AS qo,
   a.workflow,a.receipt FROM finance.analyzer_task_request t JOIN finance.assistant_run a ON (t.user_id,t.id)=(a.user_id,a.request_id)
   JOIN commerce.analyzer_request i ON (i.user_id,i.request_id)=(t.user_id,t.id) JOIN commerce.ai_cost_reservation c ON (c.user_id,c.request_id,c.step)=(i.user_id,i.request_id,i.step)
   WHERE t.user_id=$1 AND t.id=$2`,[r.ownerId,id])).rows;
  const x=row[0],slot=x?.receipt?.calls?.[0];
  const ok=row.length===1&&x.state==='pending'&&x.current_lease===true&&x.si==='sent'&&x.cs==='reserved'&&x.step==='assistant_0'&&
   x.request?.recognition?.applicationStated===r.profileDigest&&x.request.recognition.certificate===recognitionDigest(q.certificate)&&
   same(x.request.binding,r.provider.binding)&&x.request.body?.id===id&&(isStatedPairLane(r.lane)?parent:q.basis.sourceDigest)===recognitionDigest(x.request.body.text)&&
   x.fingerprint===createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(x.request)).digest('hex')&&
   x.held===q.reserveAtoms.toString()&&x.qm===q.bound.modelVersion&&x.qi===q.bound.inputTokens&&x.qo===q.bound.outputTokens&&x.project_id===r.provider.policy.projectId&&
   x.workflow===nextStoreVersion&&x.receipt.calls.length===1&&slot?.state==='sent'&&slot.phase==='understand'&&slot.fingerprint===callDigest(q);
  await db.query('COMMIT');return ok;
 }catch(error){try{await db.query('ROLLBACK');}catch{destroy=true;}throw error;}finally{db.release(destroy);}
}
/** One real row pair, followed by one native billed unit. Inspect append-only usage, never try to acquire a write lock on it. */
export async function verifyStatedCost(db:PoolClient,r:Resource,id:string,fingerprint:string,calls:readonly CallReceipt[],completed:boolean){
 if(statedApplicationResource(r.runtime,r.pool,r.ownerId,r.lane)!==r||calls.length!==1)return false;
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
  (r.stage?!(Number.isSafeInteger(x.qi)&&x.qi>0&&x.qi+x.qo<=r.certificate.contextLimit&&x.qo===statedReleaseOutputBound(r)):(r.lane==='registry_proposal_single'?!(Number.isSafeInteger(x.qi)&&x.qi>=1200&&x.qi<=7000):x.qi!==statedFixtureInputBound)||(declaredStatedLane(r.lane)?!(Number.isSafeInteger(x.qo)&&x.qo>32&&x.qo<=declaredOutputLimit&&u.outputTokens===Buffer.byteLength(call.value)):x.qo!==200))||x.qi<u.inputTokens||x.qo<u.outputTokens||!same(x.price,r.provider.policy.price)||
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
export function statedSingletonOutputBound(o:StatedCalculatorIntent,s:RecognitionExtractionSource){
 if(o.owner===null)return unselectedProposalSelection(o,s)?.bound??null;
 const row=statedIntentCanonicalRow(o,s);if(!row)return null;
 const needed=declaredRowsOutputBound([row]);return needed<=declaredOutputLimit?needed:null;
}
async function exactDeclaredQuoteHold(db:PoolClient,r:Resource,id:string,q:RecognitionDispatch){
 const held=await db.query("SELECT quoted_output_tokens AS output,quoted_input_tokens AS input FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2 AND step='assistant_0'",[r.ownerId,id]);
 return held.rowCount===1&&held.rows[0].output===q.bound.outputTokens&&(!r.stage&&r.lane!=='registry_proposal_single'||held.rows[0].input===q.bound.inputTokens);
}
/** Rebuild the original single-owner C07 quote and C04 binding from the current local catalogue.
 * No dispatch, callback or reservation occurs. Only a response for that exact wire and unchanged source yields the same real calculation. */
export async function recheckStatedCalculation(db:PoolClient,r:Resource,frame:RecognitionSourceFrame,basis:JsonObject,original:string,
 answer:Answer,call:CallReceipt|undefined){
 if(!call||call.state!=='received'||typeof call.value!=='string'||basis.ownerId!==r.ownerId||answer.mode!=='ai'||
    r!==statedApplicationResource(r.runtime,r.pool,r.ownerId,r.lane))return false;
 const deadline=performance.now()+8000,budget=recognitionWorkBudget(deadline,()=>performance.now());
 const issue=issueRecognitionCatalogSource(frame,original,await yandexCatalogWithNameEvidence(db,r.ownerId),budget);if(issue.status!=='issued')return false;
 const source=issue.source;
 try{
  if(isStatedPairLane(r.lane)){
   const report=answer.report;if(answer.calculation||!report||report.version!=='cashneuro-report/1'||report.sections.length!==2)return false;
   const o=offerStatedPair(source,basis,budget,statedProfiles[r.lane].policy);if(!o)return false;
   const tok=await quoteStatedPair(o,source,basis,r.certificate,deadline,{now:()=>performance.now(),current:async()=>r===statedApplicationResource(r.runtime,r.pool,r.ownerId,r.lane),
    countTokens:statedInputCounter(r)},r.stage?statedReleaseOutputBound(r):undefined,undefined,r.stage?'staging':'test');
   const q=tok&&readStatedPairQuote(tok,o,source,basis);if(!tok||!q||call.fingerprint!==callDigest(q))return false;
   if((r.stage||declaredStatedLane(r.lane))&&!await exactDeclaredQuoteHold(db,r,frame.requestId,q))return false;
   const check=admitStatedPairReply(tok,o,source,basis,call.value,budget),rows=check&&readCheckedStatedPair(check,o,source,basis);
   return !!rows&&rows.length===2&&rows.every((p,i)=>{const entry=report.sections[i];
    return !!entry&&entry.index===i+1&&!!entry.calculation&&!entry.error&&!entry.answer&&p.node.id==='part-'+(i+1)&&!!p.node.parameters&&
      same(entry.calculation,invokeRecognitionCalculator(recognitionExecutionKey(p.node),p.node.variant??'registered',p.node.parameters,budget));});
  }
  if(!answer.calculation)return false;
  const o=offerStatedCalculatorIntent(source,basis,budget,statedProfiles[r.lane].policy);if(!o||(o.owner===null?r.stage&&r.lane!=='minimized_single'||!(r.lane==='proposal_single'?proposalOwner(answer.calculation.kind):(r.lane==='registry_proposal_single'||r.lane==='minimized_single')&&proposalRegistryOwner(answer.calculation.kind)):o.owner!==answer.calculation.kind))return false;
  const cands=o.owner===null?unselectedProposalSelection(o,source)?.candidates:[o.candidate];if(!cands)return false;
  const qb={...frame,contextDigest:recognitionDigest([])},p=projectRecognition({candidates:cands,complete:true},qb,[],recognitionWire.bytePolicy.semanticMaxRequestBytes);
  if(p.status!=='projection_ready')return false;
  const quote=await prepareRecognitionDispatch({...(r.lane==='minimized_single'?{minimized:minimizedOfferedPacket(o,source)??undefined}:{}),original,context:[],projection:p.projection,basis:qb,deploymentScope:r.stage?'staging':'test',primaryProfileId:r.certificate.primaryProfileId,
   requiredFeatures:[],maxOutputTokens:r.stage?statedReleaseOutputBound(r):declaredStatedLane(r.lane)?statedSingletonOutputBound(o,source)??0:200,deadline,tailMs:2000},r.certificate,{now:()=>performance.now(),current:async()=>r===statedApplicationResource(r.runtime,r.pool,r.ownerId,r.lane),
   countTokens:statedInputCounter(r)});
  if(quote.status!=='ready'||call.fingerprint!==callDigest(quote.quote))return false;
  if((r.stage||declaredStatedLane(r.lane))&&!await exactDeclaredQuoteHold(db,r,frame.requestId,quote.quote))return false;
  let resolved:{text:string;owner:string}|undefined;
  if(r.lane==='minimized_single'){try{resolved=resolveMinimizedReply(call.value,o,source,basis,budget);}catch{return false;}}
  const d=partitionRecognitionQuotedReply(resolved?.text??call.value,quote.quote,p.projection,budget,()=>resolved?.owner??o.owner),proof=admitStatedCalculatorIntent(o,d,p.projection,source,basis,budget);
  return !!proof?.node.parameters&&proof.node.proof==='model_only'&&proof.node.operation===answer.calculation.kind&&same(answer.calculation,invokeRecognitionCalculator(recognitionExecutionKey(proof.node),'registered',proof.node.parameters,budget));
 }finally{retireRecognitionExtractionSource(source);}
}
