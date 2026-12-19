import { createHash } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';
import type { PoolClient } from 'pg';
import { uuid } from '../../../packages/finance-core/src/model.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import { registryVersion } from '../../../packages/analyzer/src/registry.ts';
import { profileCalendar } from '../../../packages/analyzer/src/assistant-plan.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionContract } from './analyzer-recognition-dispatch.ts';
import { analyzerCycle } from './analyzer.ts';
import { stableJSON } from './finance-history.ts';
import { issueRecognitionCatalogSource } from './analyzer-recognition-entity-source.ts';
import { retireRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { compileRecognitionPlannedObligationRecipe } from './analyzer-recognition-obligation-list-bridge.ts';
import { renderRecognitionPlannedObligationList } from './analyzer-recognition-obligation-list-display.ts';
import { lockRecognitionPlannedObligationEdgeSources,plannedObligationLockedOwnerSql,readRecognitionPlannedObligationEdgesLocked } from './analyzer-recognition-obligation-list-edges.ts';
import { readRecognitionPlannedObligationListLocked } from './analyzer-recognition-obligation-list-reader.ts';
import { inspectRecognitionPlannedObligationStaging,plannedObligationOnlyBasis,plannedRecognitionObligationDependencyEvidence,
 recognitionPlannedObligationIntent,recognitionPlannedObligationPlaceholder } from './analyzer-recognition-obligation-list-receipt.ts';
import { matchesRecognitionPublication } from './analyzer-recognition-publication.ts';
import { nextStoreVersion,pgRevision,recognitionCheckpointVersion } from './analyzer-recognition-read-contract.ts';
import type { Expected,RecognitionCheckpoint } from './analyzer-recognition-read-contract.ts';
import { recognitionDigest,recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import { HttpError } from './types.ts';
import { yandexCatalogWithNameEvidence } from './yandex-runtime.ts';

type ExactExpected=Expected & Required<Pick<Expected,'checkpointHead'|'recognitionScopeVersion'|'erasureRevision'>> &
 {plannedObligationView:typeof recognitionPlannedObligationIntent};
export type PlannedObligationRecordedBasisRow={request:{recognition:{certificate:string}};expected:ExactExpected;
 input:{now:string;global:unknown};anchorExact:string;periodExact:string};
/** Both ports are trusted server dependencies, never a body/config flag.
 * `recordedBasis` is the canonical publication serializer. `restoreCurrent`
 * must establish recovery admission independently of this database and its
 * archive, bind this live execution/connection and exact owned checkpoint,
 * and fail when missing, stale or unavailable. No such service is implemented
 * or enabled here. An archived role, timestamp or matching C10 signature must
 * not be translated into permission. Keep the port local/bounded: it runs
 * while the ordinary access/workspace transaction is already held. */
export type PlannedObligationReplayPolicy=Readonly<{
 certificateDigest:string;
 binding:Readonly<JsonObject>;
 recordedBasis(row:PlannedObligationRecordedBasisRow,publication:true):Readonly<JsonObject>;
 restoreCurrent(db:PoolClient,scope:Readonly<TaskScope>,checkpoint:RecognitionCheckpoint):Promise<boolean>;
 // For the synthetic lost-ack path only: promotion may use the opaque
 // proof only while this verified, locked replay is still in progress.
 acceptVerifiedCurrent?(proof:VerifiedRecognitionPlannedObligationReplay):Promise<boolean>;
}>;

export type VerifiedRecognitionPlannedObligationReplay=Readonly<{head:RecognitionCheckpoint;requestFingerprint:string}>;
const verifiedReplay=new WeakMap<VerifiedRecognitionPlannedObligationReplay,{db:PoolClient;scope:Readonly<TaskScope>}>();
export function isVerifiedRecognitionPlannedObligationReplay(value:VerifiedRecognitionPlannedObligationReplay,
 db:PoolClient,scope:Readonly<TaskScope>){
 const active=verifiedReplay.get(value);return active?.db===db&&same(active.scope,scope);
}

type CurrentRow={conversation:unknown;request:unknown;expected:unknown;input:unknown;anchorExact:string;periodExact:string;
 reply:unknown;messageRequest:unknown;messageAnswer:unknown;question:string;receipt:unknown;currentGlobal:unknown;
 erasureRevision:string;accessRevision:string;globalRevision:string;dataRevision:string;timezone:string};
const own=(x:object,k:string)=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&d.enumerable&&'value' in d;};
const exact=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&
 Reflect.ownKeys(x).length===keys.length&&keys.every(k=>own(x,k));
const digest=(v:unknown):v is string=>typeof v==='string'&&v.length===64&&/^[a-f0-9]+$/u.test(v);
function canonicalId(v:unknown):v is string{try{return typeof v==='string'&&v.length===36&&uuid(v)===v;}catch{return false;}}
const nat=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const instant=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(v)&&
 Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function checkpointShape(v:unknown,requestId:string):v is RecognitionCheckpoint{
 return exact(v,['version','head','mac'])&&v.version===recognitionCheckpointVersion&&v.head===requestId&&canonicalId(v.head)&&digest(v.mac);
}
function quotaShape(v:unknown){
 if(same(v,{available:false,limit:null,used:0,remaining:null,periodStart:null,resetAt:null,warning:null}))return true;
 if(!exact(v,['available','limit','used','reserved','remaining','periodStart','resetAt','warning'])||v.available!==true||
  !nat(v.limit)||!nat(v.used)||!nat(v.reserved)||!nat(v.remaining)||!instant(v.periodStart)||!instant(v.resetAt)||v.periodStart>=v.resetAt)return false;
 const occupied=v.used+v.reserved;
 return Number.isSafeInteger(occupied)&&v.remaining===Math.max(0,v.limit-occupied)&&v.warning===(occupied>=v.limit?100:occupied*100>=v.limit*95?95:occupied*100>=v.limit*80?80:null);
}

function pinnedRaw(row:CurrentRow,scope:Readonly<TaskScope>,requestId:string,policy:PlannedObligationReplayPolicy){
 const {conversation,request,expected,input}=row;
 if(!checkpointShape(conversation,requestId)||!exact(request,['version','body','binding','recognition'])||request.version!==nextStoreVersion||
   !same(request.binding,policy.binding)||!exact(request.recognition,['protocol','publication','submitted','certificate'])||
   request.recognition.protocol!==recognitionContract.transportVersion||request.recognition.publication!==recognitionCheckpointVersion||
   !digest(request.recognition.submitted)||!digest(request.recognition.certificate)||request.recognition.certificate!==policy.certificateDigest||
   !exact(request.body,['id','chatId','chatEpoch','generation','globalRevision','text'])||!same(request.body,row.messageRequest)||request.body.id!==requestId||
   request.body.chatId!==scope.chatId||request.body.chatEpoch!==scope.chatEpoch||request.body.generation!==scope.generation||
   typeof request.body.text!=='string'||!request.body.text.length||request.body.text.length>1000||request.body.text!==row.question||
   !exact(expected,['plannedObligationView','recognitionScopeVersion','checkpointMac','checkpointHead','globalRevision','dataRevision','erasureRevision','accessRevision','timezone'])||
   expected.plannedObligationView!==recognitionPlannedObligationIntent||expected.recognitionScopeVersion!==1||
   !(expected.checkpointHead===null&&expected.checkpointMac===null||canonicalId(expected.checkpointHead)&&expected.checkpointHead!==requestId&&digest(expected.checkpointMac))||
   !pgRevision(expected.dataRevision)||expected.dataRevision!==row.dataRevision||!pgRevision(expected.erasureRevision)||expected.erasureRevision!==row.erasureRevision||
   !pgRevision(expected.accessRevision)||expected.accessRevision!==row.accessRevision||!nat(expected.globalRevision)||
   !pgRevision(row.globalRevision)||String(expected.globalRevision)!==row.globalRevision||request.body.globalRevision!==expected.globalRevision||
   typeof expected.timezone!=='string'||!expected.timezone||expected.timezone!==row.timezone||
   !exact(input,['now','date','timezone','global'])||!instant(input.now)||input.timezone!==row.timezone||!same(input.global,row.currentGlobal)||
   profileCalendar(new Date(input.now),expected.timezone).currentDate!==input.date)return null;
 const basis=policy.recordedBasis({request:{recognition:{certificate:request.recognition.certificate}},expected:expected as ExactExpected,
  input:{now:input.now,global:input.global},anchorExact:row.anchorExact,periodExact:row.periodExact},true);
 if(!plannedObligationOnlyBasis(basis)||!digest(basis.globalSnapshotDigest)||basis.ownerId!==scope.ownerId||basis.chatId!==scope.chatId||
   basis.chatEpoch!==scope.chatEpoch||basis.generation!==scope.generation||basis.dataRevision!==row.dataRevision||basis.erasureRevision!==row.erasureRevision||
   basis.accessRevision!==row.accessRevision||basis.globalRevision!==expected.globalRevision||basis.timezone!==row.timezone||
   basis.checkpointMac!==expected.checkpointMac||basis.checkpointHead!==expected.checkpointHead||basis.asOf!==input.now||basis.anchorAt!==row.anchorExact||
   basis.periodStart!==row.periodExact||basis.registryVersion!==recognitionContract.registryVersion||basis.registryHash!==recognitionWire.registryHash||
   basis.semanticHash!==recognitionWire.semanticHash||basis.planHash!==recognitionWire.planHash||basis.promptHash!==recognitionWire.promptHash||
   basis.policyVersion!==recognitionWire.bytePolicy.version||basis.certificate!==policy.certificateDigest)return null;
 return {basis,checkpoint:conversation,original:request.body.text,asOf:input.now,request};
}

const innerCurrent=`SELECT a.conversation,t.request,t.expected,t.input,t.anchor_at::text AS "anchorExact",t.period_start::text AS "periodExact",
 t.reply,m.request AS "messageRequest",m.answer AS "messageAnswer",m.question,r.receipt,g.snapshot AS "currentGlobal",
 c.erasure_revision::text AS "erasureRevision",s.epoch::text AS "accessRevision",g.revision::text AS "globalRevision",
 w.revision::text AS "dataRevision",p.timezone
 FROM finance.assistant_conversation a
 JOIN finance.workspace w ON (w.user_id,w.generation)=(a.user_id,a.generation)
 JOIN finance.analyzer_chat c ON (c.user_id,c.id,c.epoch)=(a.user_id,a.chat_id,a.chat_epoch)
 JOIN finance.analyzer_task_request t ON (t.user_id,t.chat_id,t.chat_epoch,t.generation)=(a.user_id,a.chat_id,a.chat_epoch,a.generation)
 JOIN finance.analyzer_message m ON (m.user_id,m.id,m.chat_id)=(t.user_id,t.id,t.chat_id)
 JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(t.user_id,t.id)
 JOIN finance.analyzer_globals g ON (g.user_id,g.generation)=(a.user_id,a.generation)
 JOIN finance.assistant_profile p ON p.user_id=a.user_id
 JOIN identity.security_state s ON s.user_id=a.user_id
 JOIN identity.auth_user u ON u.id=a.user_id
 LEFT JOIN commerce.access_cycle entitlement ON entitlement.user_id=a.user_id
 WHERE (${plannedObligationLockedOwnerSql}) AND a.user_id=$1 AND a.chat_id=$2::uuid AND a.chat_epoch=$3::uuid AND a.generation=$4::uuid AND t.id=$5::uuid
  AND a.conversation->>'version'='cashneuro-recognition-checkpoint/1' AND a.conversation->>'head'=t.id::text
  AND t.state='completed' AND t.execution_token IS NULL AND t.execution_until IS NULL AND r.workflow='cashneuro-next-store/1'
  AND t.expected->>'plannedObligationView'='planned_obligation_list' AND m.context IS NULL AND m.action_id IS NULL
  AND u.email_verified AND s.status='active' AND NOT g.invalidated AND g.snapshot->'filter'='{}'::jsonb
  AND CASE WHEN entitlement.user_id IS NOT NULL THEN entitlement.indefinite OR entitlement.access_end>clock_timestamp()
    ELSE s.indefinite OR s.access_end>clock_timestamp() END
  AND w.marketplace_catalog_initialized AND w.bank_events_repaired AND w.classifier_dictionary_initialized
  AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
  AND NOT EXISTS(SELECT 1 FROM finance.analyzer_dependency x WHERE (x.user_id,x.message_id)=(m.user_id,m.id))
  AND NOT EXISTS(SELECT 1 FROM finance.analyzer_statement_dependency x WHERE (x.user_id,x.message_id)=(m.user_id,m.id))
  AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_request x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
  AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
  AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
 FOR SHARE OF a,c,t,m`;

/** Internal current-only answer read. No request creation, claim, focus,
 * accounting, model or legacy reconstruction. The caller still authorizes
 * the actual session and same-ID request/fingerprint if this serves replay.
 * Absent policy is denied before any DB access. Every failure is a refusal,
 * never authorization to return the raw placeholder or historical text. */
export async function readRecognitionPlannedObligationReplayLocked(db:PoolClient,scope:Readonly<TaskScope>,requestId:string,
 wrappingKey:Uint8Array,policy:PlannedObligationReplayPolicy|undefined,budget:RecognitionWorkBudget):Promise<Readonly<Answer>|null>{
 if(!policy||typeof policy.restoreCurrent!=='function'||typeof policy.recordedBasis!=='function'||!digest(policy.certificateDigest)||
   !canonicalId(requestId)||!canonicalId(scope.chatId)||!canonicalId(scope.chatEpoch)||!canonicalId(scope.generation)||
   typeof scope.ownerId!=='string'||!scope.ownerId.length||scope.ownerId.length>256||/[\x00-\x1f\x7f]/u.test(scope.ownerId))return null;
 try{
  budget.tick();
  const params=[scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,requestId];
  const head=await db.query<{conversation:unknown}>(`SELECT a.conversation FROM finance.assistant_conversation a
    WHERE (${plannedObligationLockedOwnerSql}) AND (a.user_id,a.chat_id,a.chat_epoch,a.generation)=($1,$2::uuid,$3::uuid,$4::uuid)
      AND a.conversation->>'version'='cashneuro-recognition-checkpoint/1' AND a.conversation->>'head'=$5
      AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel x WHERE x.user_id=$1 AND x.request_id=$5::uuid) FOR SHARE OF a`,params);
  const active=head.rows.length===1?head.rows[0]?.conversation:undefined;
  // No original question, descriptor, edges or financial source are read
  // from a denied/recovered boundary; the only initial lookup is the head.
  if(!checkpointShape(active,requestId)||await policy.restoreCurrent(db,scope,active)!==true)return null;
  budget.tick();
  const {rows}=await db.query<CurrentRow>(innerCurrent,params);
  const row=rows.length===1?rows[0]:undefined;
  if(!row||!same(row.conversation,active))return null;
  const pin=pinnedRaw(row,scope,requestId,policy);if(!pin)return null;
  const {receipt,reply,messageAnswer}=row;
  if(!exact(receipt,['fingerprint','calls','result','conversation'])||!same(receipt.calls,[])||
    !exact(receipt.result,['reply','staged'])||!same(receipt.result.reply,reply)||!exact(receipt.conversation,['publication','checkpoint'])||
    !same(receipt.conversation.checkpoint,pin.checkpoint)||!exact(reply,['id','quota','answer','result'])||reply.id!==requestId||!quotaShape(reply.quota))return null;
  const storedAnswer={registryVersion,mode:'deterministic' as const,text:recognitionPlannedObligationPlaceholder,
    generation:scope.generation,revision:row.dataRevision,computedAt:pin.asOf};
  if(!same(reply.answer,storedAnswer)||!same(messageAnswer,storedAnswer)||!same(reply.result,{version:recognitionCheckpointVersion,
    status:'planless',planDigest:null,asOfRevision:row.dataRevision,historical:false,replayed:false,understandingCalls:0}))return null;
  const fingerprint=createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(pin.request)).digest('hex');
  const frame={requestId,sourceDigest:recognitionDigest(pin.original),basisDigest:recognitionDigest(pin.basis)};
  const view=inspectRecognitionPlannedObligationStaging(receipt.result.staged,frame,recognitionPlannedObligationIntent,storedAnswer.text);
  if(view.status!=='marked_planned_obligation'||receipt.fingerprint!==fingerprint)return null;
  budget.tick();
  const edges=await readRecognitionPlannedObligationEdgesLocked(db,scope.ownerId,requestId,scope.generation);
  const dependencies=edges&&plannedRecognitionObligationDependencyEvidence(edges);
  if(!edges?.some(e=>e.role==='display')||!dependencies||!matchesRecognitionPublication(receipt.conversation.publication,{...frame,requestFingerprint:fingerprint,
    scope,planDigest:null,resultDigest:recognitionDigest(receipt.result),dependencyDigest:recognitionDigest(dependencies)},wrappingKey)||
    (receipt.conversation.publication as {mac:unknown}).mac!==pin.checkpoint.mac||!await lockRecognitionPlannedObligationEdgeSources(db,scope.ownerId,edges))return null;
  budget.tick();
  const cycle=await analyzerCycle(db,scope.ownerId);
  if(!cycle||cycle.anchorExact!==row.anchorExact||cycle.startExact!==row.periodExact)return null;
  const source=issueRecognitionCatalogSource(frame,pin.original,await yandexCatalogWithNameEvidence(db,scope.ownerId),budget);
  if(source.status!=='issued')return null;
  try{
   const compiled=await compileRecognitionPlannedObligationRecipe(source.source,pin.basis,budget);
   if(!compiled||compiled.recipeDigest!==view.receipt.recipeDigest)return null;
   const fresh=await readRecognitionPlannedObligationListLocked(db,scope,compiled.proof,source.source,pin.basis,budget);
   if(!fresh?.display.rows.length||!same(fresh.lineage.edges,edges)||await policy.restoreCurrent(db,scope,pin.checkpoint)!==true)return null;
   budget.tick();
   const answer=Object.freeze({...storedAnswer,text:renderRecognitionPlannedObligationList(fresh.display)});
   if(policy.acceptVerifiedCurrent){
    const proof=Object.freeze({head:Object.freeze({...pin.checkpoint}),requestFingerprint:fingerprint});
    verifiedReplay.set(proof,{db,scope:Object.freeze({...scope})});
    try{if(await policy.acceptVerifiedCurrent(proof)!==true)return null;}
    finally{verifiedReplay.delete(proof);}
   }
   return answer;
  }finally{retireRecognitionExtractionSource(source.source);}
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError||error instanceof HttpError&&error.status===409)return null;throw error;}
}
