import {hasStagedMinimizedMount} from './analyzer-recognition-stated-application.ts';
import {readStagedExactWriter,stagedExactServingVersion} from './analyzer-recognition-staging-exact-serving.ts';
/** Stock /finance/analyzer-task admission for an explicitly installed offline
 * semantic resource. Only a source-proved public extent can leave this actor;
 * the encrypted request, commercial fence and original C04 are rebuilt by
 * the ordinary store. A recognition miss is not permission to interpret. */
import {pairLanes,singleLanes,statedProfiles} from './analyzer-recognition-stated-profiles.ts';
import {offerStatedPair} from './analyzer-recognition-stated-pair.ts';
import {statedResourceForMarker,statedApplicationResource,requireStatedApplicationAccess,type StatedApplicationRuntime} from './analyzer-recognition-stated-application.ts';
import {bindRecognitionCalculatorQuery,offerStatedCalculatorIntent} from './analyzer-recognition-calculator-binding.ts';
import {isDeepStrictEqual as same} from 'node:util';
import type {Pool,PoolClient} from 'pg';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import {CostError} from '../../../packages/analyzer/src/cost.ts';
import {globalSnapshot} from '../../../packages/analyzer/src/task-context.ts';
import {recognitionWorkBudget,RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {analyzerCycle} from './analyzer.ts';
import {applicationSemanticPurpose,applicationSemanticResource} from './analyzer-recognition-application-semantic-runtime.ts';
import {isRecognitionDeterministicRuntime,type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {isRecognitionStagingApplicationRuntime,readRecognitionStagingLedger,stagingLedgerRecognitionVersion,readRecognitionStagingCompatibleReceipt,requireRecognitionStagingApplicationAccess,type RecognitionStagingApplicationRuntime} from './analyzer-recognition-staging-application-runtime.ts';
import {bindRecognitionStagingNativeHypothesis,recognitionStagingNativeBinding,stagingNativeRecognitionVersion,stagingDialogueRecognitionVersion,stageDialogueProtocol,bindRecognitionStagingDialogueGap,bindRecognitionStagingLedgerTotal} from './analyzer-recognition-staging-native.ts';
import {nextPublicationSessionGuard} from './analyzer-next-session-latch.ts';
import {isRecognitionCheckpoint,pgRevision,type Expected} from './analyzer-recognition-read-contract.ts';
import {recognitionHasNoCommercialRows} from './analyzer-recognition-commercial-guard.ts';
import {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {preparePublishedRecognitionQuestion} from './analyzer-recognition-source-admission.ts';
import {issueRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {admitRecognitionScopedPublicConcept} from './analyzer-recognition-scoped-public-concept.ts';
import {readRecognitionExplicitExpenseCompoundWriterSource} from './analyzer-recognition-explicit-expense-compound-writer-source.ts';
import {selectRecognitionPrivateComparisonRoute} from './analyzer-recognition-private-comparison-route.ts';
import {readApplicationSemanticPublicationLocked} from './analyzer-recognition-scoped-compound-cold-read.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {yandexCatalogWithNameEvidence} from './yandex-runtime.ts';
import {lockExistingFinanceWorkspace} from './finance.ts';
import {HttpError} from './types.ts';
import {runApplicationSemanticPublication,type NextRecognitionPublicationReply} from './analyzer-next-store.ts';

type Body={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
function readBody(x:unknown):Body|null{
 if(!x||typeof x!=='object'||Object.getPrototypeOf(x)!==Object.prototype||Reflect.ownKeys(x).length!==6)return null;
 const fields=['id','chatId','chatEpoch','generation','globalRevision','text'];
 if(!fields.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d?.enumerable&&Object.hasOwn(d,'value');}))return null;
 const obj=x as Body;
 if(![obj.id,obj.chatId,obj.chatEpoch,obj.generation].every(v=>typeof v==='string'&&v.length===36&&uuid.test(v))||
   !Number.isSafeInteger(obj.globalRevision)||obj.globalRevision<0||typeof obj.text!=='string'||obj.text.length>16384)return null;
 return obj;
}
/** Current-only re-opening of a completed signed noncommercial receipt after
 * an explicit compatible release renewal. No claim, execution, write, model,
 * old head mutation or compatibility fallback for a fresh request. */
async function readCompatibleStageReplay(db:PoolClient,pool:Pool,ownerId:string,q:Body,runtime:RecognitionStagingApplicationRuntime,
 key:Uint8Array,authorize:(db:PoolClient)=>Promise<void>,oldBinding:unknown):Promise<NextRecognitionPublicationReply|null>{
 const grant=readRecognitionStagingCompatibleReceipt(runtime,pool,ownerId,oldBinding);
 if(!grant||!await recognitionHasNoCommercialRows(db,ownerId,q.id))return null;
 await requireRecognitionStagingApplicationAccess(db,runtime,pool,ownerId,authorize);
 const workspace=await lockExistingFinanceWorkspace(db,ownerId);
 if(!workspace||workspace.generation!==q.generation)return null;
 const row=(await db.query(`SELECT c.erasure_revision::text AS "erasureRevision",s.epoch::text AS "accessRevision",p.timezone,
  g.revision AS "globalRevision",g.snapshot,g.invalidated,a.conversation
  FROM finance.analyzer_chat c JOIN identity.security_state s USING(user_id)
  JOIN finance.assistant_profile p USING(user_id) JOIN finance.analyzer_globals g USING(user_id)
  JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(c.user_id,c.id,c.epoch,g.generation)
  JOIN finance.analyzer_task_request t ON (t.user_id,t.chat_id,t.chat_epoch,t.generation)=(a.user_id,a.chat_id,a.chat_epoch,a.generation)
  WHERE c.user_id=$1 AND c.id=$2 AND c.epoch=$3 AND g.generation=$4 AND t.id=$5 AND t.state='completed'
  AND t.execution_token IS NULL AND t.execution_until IS NULL
  AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
  FOR SHARE OF c,s,p,g,a,t`,[ownerId,q.chatId,q.chatEpoch,q.generation,q.id])).rows[0];
 if(!row||row.invalidated!==false||Number(row.globalRevision)!==q.globalRevision||!isRecognitionCheckpoint(row.conversation)||row.conversation.head!==q.id)return null;
 const reader=recognitionPublicationReader({ownerId,chatId:q.chatId,chatEpoch:q.chatEpoch,generation:q.generation},key,grant.archive,
  undefined,undefined,true,false,false,undefined,undefined,false,grant.binding);
 const prior=await reader.readPublicationHead(db,row.conversation);
 if(!prior||prior.stored.reply.answer.mode!=='deterministic'||prior.stored.reply.result.status!=='ok'||prior.stored.reply.result.understandingCalls!==0||
   !prior.currentPeriodComparisonPolicy||!prior.currentLedgerWindowPolicy||prior.expected.globalRevision!==q.globalRevision||
   prior.expected.dataRevision!==workspace.revision||prior.expected.erasureRevision!==row.erasureRevision||
   prior.expected.accessRevision!==row.accessRevision||prior.expected.timezone!==row.timezone||!same(prior.inputGlobal,row.snapshot))return null;
 const cycle=await analyzerCycle(db,ownerId);
 if(!cycle||cycle.startExact!==prior.recordedBasis.periodStart||cycle.anchorExact!==prior.recordedBasis.anchorAt)return null;
 await reader.guardGlobal(db,prior.expected,prior.inputGlobal);
 await requireRecognitionStagingApplicationAccess(db,runtime,pool,ownerId,authorize);
 if(!readRecognitionStagingCompatibleReceipt(runtime,pool,ownerId,oldBinding))return null;
 return {...prior.stored.reply,result:{...prior.stored.reply.result,understandingCalls:0,replayed:true}};
}
export async function tryApplicationSemanticTask(pool:Pool,ownerId:string,value:unknown,runtime:StatedApplicationRuntime,
 key:Uint8Array,authorize:(db:PoolClient)=>Promise<void>):Promise<NextRecognitionPublicationReply|null>{
 const localRuntime=isRecognitionDeterministicRuntime(runtime,pool)?runtime:undefined;
 const stageRuntime=isRecognitionStagingApplicationRuntime(runtime,pool)?runtime:undefined;
 const resource=localRuntime&&applicationSemanticResource(localRuntime,pool,ownerId),singles=singleLanes.flatMap(lane=>{const r=statedApplicationResource(runtime,pool,ownerId,lane);return r?[{r,policy:statedProfiles[lane].policy}]:[];}),pairs=pairLanes.flatMap(lane=>{const r=statedApplicationResource(runtime,pool,ownerId,lane);return r?[{r,policy:statedProfiles[lane].policy}]:[];}),q=readBody(value);
 if(!resource&&!singles.length&&!pairs.length&&!stageRuntime||!q)return null;
 const terminal=nextPublicationSessionGuard(authorize,ownerId);
 if(!terminal)throw new HttpError(401,'AUTH_REQUIRED');
 const db=await pool.connect();let destroy=false;
 const decision=await (async()=>{
  try{
   await db.query('BEGIN');
   await db.query("SELECT set_config('app.user_id',$1,true),set_config('lock_timeout','4s',true),set_config('statement_timeout','8s',true)",[ownerId]);
   await authorize(db);await requireStatedApplicationAccess(db,runtime,pool,ownerId,authorize);
   await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['analyzer-chat:'+ownerId+':'+q.chatId]);
   const old=(await db.query(`SELECT t.state,t.request,t.execution_until>clock_timestamp() AS "leaseActive",r.receipt
    FROM finance.analyzer_task_request t LEFT JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
    WHERE t.user_id=$1 AND t.id=$2 FOR SHARE OF t`,[ownerId,q.id])).rows[0];
   const native=async()=>{await db.query('COMMIT');return {kind:'native'} as const;};
   if(old){
    if(stageRuntime&&old.request?.binding?.deterministicRecognition===stagedExactServingVersion){
     const x=readStagedExactWriter(stageRuntime,pool,ownerId);
     if(!x||!same(q,old.request?.body)||!same(x.binding,old.request.binding)||!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_STATE_CHANGED');
     if(old.state!=='completed'&&old.leaseActive)throw new HttpError(409,'AI_REQUEST_IN_PROGRESS');
     await terminal(db);if(readStagedExactWriter(stageRuntime,pool,ownerId)?.binding!==x.binding)throw new HttpError(409,'AI_STATE_CHANGED');
     await db.query('COMMIT');return {kind:'stage_native',dialogue:false,ledger:false,exact:true} as const;
    }
    const dialogue=old.request?.binding?.deterministicRecognition===stagingDialogueRecognitionVersion;
    const ledger=old.request?.binding?.deterministicRecognition===stagingLedgerRecognitionVersion;
    if(stageRuntime&&(ledger||dialogue||old.request?.binding?.deterministicRecognition===stagingNativeRecognitionVersion)){
     if(!same(q,old.request?.body)||!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_REQUEST_CHANGED');
     if(!same(old.request.binding,ledger?readRecognitionStagingLedger(stageRuntime,pool,ownerId)?.binding:recognitionStagingNativeBinding(stageRuntime,pool,ownerId,dialogue))){
      if(old.state!=='completed'||old.leaseActive)throw new HttpError(409,'AI_REQUEST_CHANGED');
      const opened=await readCompatibleStageReplay(db,pool,ownerId,q,stageRuntime,key,authorize,old.request.binding);
      if(!opened)throw new HttpError(409,'AI_REQUEST_CHANGED');
      await terminal(db);await db.query('COMMIT');return {kind:'replay',reply:opened} as const;
     }
     if(old.state!=='completed'&&old.leaseActive)throw new HttpError(409,'AI_REQUEST_IN_PROGRESS');
     await terminal(db);await db.query('COMMIT');return {kind:'stage_native',dialogue,ledger} as const;
    }
    const marker=old.request?.recognition?.applicationStated;
    if(marker!==undefined){
     const selected=statedResourceForMarker(runtime,pool,ownerId,marker);if(!selected||!same(q,old.request?.body))throw new HttpError(409,'AI_REQUEST_CHANGED');
     if(old.state!=='completed'){
      const slot=(await db.query('SELECT state FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 AND step=$3',[ownerId,q.id,'assistant_0'])).rows[0];
      if(slot?.state==='unknown'||slot?.state==='sent')throw new HttpError(409,'ASSISTANT_DELIVERY_UNKNOWN');
      if(old.state!=='pending'||slot||!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_COST_RECONCILIATION_REQUIRED');
      if(old.leaseActive)throw new HttpError(409,'AI_REQUEST_IN_PROGRESS');
     }
     await terminal(db);await db.query('COMMIT');return {kind:'stated',lane:selected.lane} as const;
    }
    if(old.request?.recognition?.scopedCompoundWriter!==applicationSemanticPurpose)return await native();
    if(!resource||!localRuntime||old.request.recognition.applicationSemantic!==resource.profileDigest||!same(q,old.request.body))throw new HttpError(409,'AI_REQUEST_CHANGED');
    if(old.state!=='completed'){
     // In particular a lost delivery acknowledgement must not cause another
     // send: inspect the owner's original slot, never claim a replacement.
     const slot=(await db.query('SELECT state FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 AND step=$3',[ownerId,q.id,'assistant_0'])).rows[0];
     if(slot?.state==='unknown'||slot?.state==='sent')throw new HttpError(409,'ASSISTANT_DELIVERY_UNKNOWN');
     if(old.state!=='pending')throw new HttpError(409,'AI_REQUEST_CHANGED');
     if(old.leaseActive)throw new HttpError(409,'AI_REQUEST_IN_PROGRESS');
     // A cap or an input rejection can have created a task but sent nothing.
     // Only the same pinned request and a provably unused slot can re-enter;
     // the store rechecks its original scope/source and takes the real lease.
     if(slot||old.receipt&&(!Array.isArray(old.receipt.calls)||old.receipt.calls.length!==0||old.receipt.result||old.receipt.conversation)||
        !await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_COST_RECONCILIATION_REQUIRED');
     await terminal(db);await db.query('COMMIT');return {kind:'mixed'} as const;
    }
    const opened=await readApplicationSemanticPublicationLocked(db,{runtime:localRuntime,pool,key,ownerId,request:q,authorize},
     {expectedSourceDigest:recognitionDigest(q.text),expectedGlobalRevision:q.globalRevision});
    if(!opened)throw new HttpError(409,'AI_STATE_CHANGED');
    await db.query('COMMIT');return {kind:'replay',reply:opened.reply} as const;
   }
   if(await preparePublishedRecognitionQuestion(q.text)!==q.text)return await native();
   const workspace=await lockExistingFinanceWorkspace(db,ownerId);
   if(workspace?.generation!==q.generation||!pgRevision(workspace?.revision))return await native();
   const row=(await db.query(`SELECT c.erasure_revision::text AS "erasureRevision",s.epoch::text AS "accessRevision",p.timezone,
    g.revision AS "globalRevision",g.snapshot,g.invalidated,a.conversation,clock_timestamp() AS "now"
    FROM finance.analyzer_chat c JOIN identity.security_state s USING(user_id)
    JOIN finance.assistant_profile p USING(user_id) JOIN finance.analyzer_globals g USING(user_id)
    LEFT JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(c.user_id,c.id,c.epoch,g.generation)
    WHERE c.user_id=$1 AND c.id=$2 AND c.epoch=$3 AND g.generation=$4 FOR SHARE OF c,p,g`,
    [ownerId,q.chatId,q.chatEpoch,q.generation])).rows[0];
   // This purpose supports a standalone mixed question, not an unbound
   // pronoun or silently carrying an older conversation into a model call.
   if(!row||row.invalidated!==false||Number(row.globalRevision)!==q.globalRevision||
    !pgRevision(row.erasureRevision)||!pgRevision(row.accessRevision)||typeof row.timezone!=='string'||!row.timezone||!(row.now instanceof Date))return await native();
   const global=globalSnapshot(row.snapshot),cycle=await analyzerCycle(db,ownerId);
   if(!cycle||global.revision!==q.globalRevision||!same(global,row.snapshot))return await native();
   if(row.conversation!==null){
    if(!stageRuntime||!isRecognitionCheckpoint(row.conversation))return await native();
    // A row's marker only selects the reader. A matching current signed head,
    // a planless typed gap, the owner and live authorization are all required.
    const head=row.conversation,binding=recognitionStagingNativeBinding(stageRuntime,pool,ownerId,true);
    const marker=(await db.query("SELECT request->'binding' AS binding FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2",[ownerId,head.head])).rows[0];
    if(!binding||!same(marker?.binding,binding))return await native();
    const reader=recognitionPublicationReader({ownerId,chatId:q.chatId,chatEpoch:q.chatEpoch,generation:q.generation},key,undefined,undefined,undefined,true,false,false,undefined,undefined,false,binding);
    const prior=await reader.readPublicationHead(db,head,true),gap=prior&&reader.calculatorGapFromPublication(prior);
    if(!gap||!stageDialogueProtocol(gap.pending.version)||!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_STATE_CHANGED');
    await terminal(db);await db.query('COMMIT');return {kind:'stage_native',dialogue:true} as const;
   }
   const expected:Expected={checkpointHead:null,checkpointMac:null,recognitionScopeVersion:1,globalRevision:q.globalRevision,
    dataRevision:workspace.revision,accessRevision:row.accessRevision,erasureRevision:row.erasureRevision,timezone:row.timezone};
   const reader=recognitionPublicationReader({ownerId,chatId:q.chatId,chatEpoch:q.chatEpoch,generation:q.generation},key);
   const basis=reader.recognitionBasis({expected,request:{recognition:{certificate:recognitionDigest(null)}},input:{now:row.now.toISOString(),global},anchorExact:cycle.anchorExact,periodExact:cycle.startExact},true);
   const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
   const issued=issueRecognitionCatalogSource({requestId:q.id,sourceDigest:recognitionDigest(q.text),basisDigest:recognitionDigest(basis)},q.text,await yandexCatalogWithNameEvidence(db,ownerId),budget);
   if(issued.status!=='issued')return await native();
   try{
    // Exact server-first native hypotheses; reprove on locked C04 source and
    // publish only the separate noncommercial staged namespace. No private
    // ledger path is authorized by this branch.
    if(stageRuntime&&/из\s+раздела\s+[0-9]/iu.test(q.text)){
     const x=readStagedExactWriter(stageRuntime,pool,ownerId);
     if(x){
      const graph=await import('./analyzer-recognition-section-chain.ts'),g=graph.proveRecognitionSectionChain(issued.source,basis,budget,x.grant);
      if(!g||!graph.isOperatorExactChain(g))throw new HttpError(409,'ANALYZER_STAGING_EXACT_ROUTE_UNAVAILABLE');
      if(!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_REQUEST_CHANGED');
      await terminal(db);if(readStagedExactWriter(stageRuntime,pool,ownerId)?.binding!==x.binding)throw new HttpError(409,'AI_STATE_CHANGED');
      await db.query('COMMIT');return {kind:'stage_native',dialogue:false,ledger:false,exact:true} as const;
     }
    }
    const nativeProof=stageRuntime&&bindRecognitionStagingNativeHypothesis(issued.source,basis,budget);
    const dialogue=!!(stageRuntime&&!nativeProof&&bindRecognitionStagingDialogueGap(issued.source,basis,budget));
    if(stageRuntime&&(nativeProof||dialogue)){
     if(!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_REQUEST_CHANGED');
     await terminal(db);if(!recognitionStagingNativeBinding(stageRuntime,pool,ownerId,dialogue))throw new HttpError(409,'AI_STATE_CHANGED');
     await db.query('COMMIT');return {kind:'stage_native',dialogue} as const;
    }
    if(stageRuntime&&readRecognitionStagingLedger(stageRuntime,pool,ownerId)&&bindRecognitionStagingLedgerTotal(issued.source,basis,budget)){
     if(!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_REQUEST_CHANGED');
     await terminal(db);if(!readRecognitionStagingLedger(stageRuntime,pool,ownerId))throw new HttpError(409,'AI_STATE_CHANGED');
     await db.query('COMMIT');return {kind:'stage_native',dialogue:false,ledger:true} as const;
    }
    if(stageRuntime&&/из\s+раздела\s+[0-9]/iu.test(q.text))throw new HttpError(409,'ANALYZER_STAGING_EXACT_ROUTE_UNAVAILABLE');
    const local=selectRecognitionPrivateComparisonRoute(issued.source,basis,budget);
    if(local.status!=='deny'||local.reason!=='out_of_closed_allowlist')return await native();
    if((!stageRuntime||!hasStagedMinimizedMount(stageRuntime))&&pairs.length&&bindRecognitionCalculatorQuery(issued.source,basis,budget).status==='unresolved'){
     // Use the narrowest applicable grant. A retired v2 reply never reopens using v1.
     const selected=pairs.find(x=>offerStatedPair(issued.source,basis,budget,x.policy))?.r;
     if(selected){
      if(!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_REQUEST_CHANGED');
      await terminal(db);if(statedApplicationResource(runtime,pool,ownerId,selected.lane)!==selected)throw new HttpError(409,'AI_STATE_CHANGED');
      await db.query('COMMIT');return {kind:'stated',lane:selected.lane} as const;
     }
    }
    if(singles.length&&bindRecognitionCalculatorQuery(issued.source,basis,budget).status==='unresolved'){
     const selected=singles.find(x=>(!stageRuntime||!hasStagedMinimizedMount(stageRuntime)||x.r.lane==='minimized_single')&&offerStatedCalculatorIntent(issued.source,basis,budget,x.policy))?.r;
     if(selected){
      if(!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_REQUEST_CHANGED');
      await terminal(db);if(statedApplicationResource(runtime,pool,ownerId,selected.lane)!==selected)throw new HttpError(409,'AI_STATE_CHANGED');
      await db.query('COMMIT');return {kind:'stated',lane:selected.lane} as const;
     }
    }
    if(!resource||!localRuntime)return await native();
    const compound=admitRecognitionScopedPublicConcept(issued.source,basis,budget);
    if(!compound||!readRecognitionExplicitExpenseCompoundWriterSource(compound,issued.source,basis,budget))return await native();
    if(!await recognitionHasNoCommercialRows(db,ownerId,q.id))throw new HttpError(409,'AI_REQUEST_CHANGED');
    await terminal(db);
    if(applicationSemanticResource(localRuntime,pool,ownerId)!==resource)throw new HttpError(409,'AI_STATE_CHANGED');
    await db.query('COMMIT');return {kind:'mixed'} as const;
   }finally{retireRecognitionExtractionSource(issued.source);}
  }catch(error){try{await db.query('ROLLBACK');}catch{destroy=true;}
   if(error instanceof RecognitionWorkLimit)throw new HttpError(409,'AI_STATE_CHANGED');throw error;
  }finally{db.release(destroy);}
 })();
 if(decision.kind==='native')return null;
 if(decision.kind==='replay')return decision.reply;
 try{if(decision.kind==='stage_native'){if(!stageRuntime)throw new HttpError(409,'AI_CHAT_PROTOCOL_CHANGED');
  const exact='exact' in decision&&decision.exact===true,active=exact?readStagedExactWriter(stageRuntime,pool,ownerId):null;
  if(exact&&!active)throw new HttpError(409,'AI_STATE_CHANGED');
  const reply=await (await import('./analyzer-recognition-engine.ts')).runStagingNativeRecognitionApplication(pool,ownerId,q,stageRuntime,key,authorize,decision.dialogue,'ledger' in decision&&decision.ledger,exact);
  if(exact&&readStagedExactWriter(stageRuntime,pool,ownerId)?.binding!==active?.binding)throw new HttpError(409,'AI_STATE_CHANGED');return reply;}
  if(decision.kind==='stated')return await (await import('./analyzer-recognition-engine.ts')).runStatedRecognitionApplication(pool,ownerId,q,runtime,key,authorize,decision.lane);
  if(!localRuntime)throw new HttpError(409,'AI_CHAT_PROTOCOL_CHANGED');
  return await runApplicationSemanticPublication(pool,ownerId,q,localRuntime,key,authorize);}
 catch(error){
  if((error instanceof CostError||error instanceof AssistantError)&&
    ['AI_USER_COST_EXHAUSTED','AI_COST_RECONCILIATION_REQUIRED','ASSISTANT_DELIVERY_UNKNOWN'].includes(error.code))
   throw new HttpError(409,error.code);
  throw error;
 }
}
