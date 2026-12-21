import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {AssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {recognitionContract,type RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {isAuthenticatedRecognitionPublication,recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {requireCurrentOwnedPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {nextStoreVersion} from '../src/analyzer-next-store.ts';
import {checkedAssistantReceipt} from '../src/assistant-journal.ts';
import {assistantWorkflowVersion} from '../src/assistant-workflow.ts';
import {lockExistingFinanceWorkspace} from '../src/finance.ts';
import {stableJSON} from '../src/finance-history.ts';

type Scope=Readonly<{ownerId:string;chatId:string;chatEpoch:string;generation:string}>;
type Input=Readonly<{scope:Scope;id:string;sourceDigest:string;wireDigest:string;certificate:RecognitionCertificate;projectId:string;
 semanticDigest:string}>;
const wholeSourceVersion='cashneuro-existing-whole-source-primary-control/1';
const digest=(v:string)=>v.length===64&&/^[a-f0-9]{64}$/u.test(v);

/** Inspect only an actual existing standalone Recognition attempt from its
 * disposable authenticated FINANCE fixture. No write, provider, or ability
 * to obtain a scoped dispatch witness from the old generic receipt. */
async function readJoined(db:PoolClient,x:Input){
 const {scope:s,id}=x;
 if(!x.projectId.startsWith('test/')||x.certificate.deploymentScope!=='test'||
    ![x.sourceDigest,x.wireDigest,x.semanticDigest].every(digest))return null;
 const claim=(await db.query(`SELECT t.state,t.request,t.anchor_at::text AS anchor,t.period_start::text AS period,
  a.workflow,a.receipt FROM finance.analyzer_task_request t JOIN finance.assistant_run a
  ON (a.user_id,a.request_id)=(t.user_id,t.id)
  WHERE t.user_id=$1 AND t.id=$2 AND t.chat_id=$3 AND t.chat_epoch=$4 AND t.generation=$5
    AND current_user='finance_api' AND current_setting('app.user_id',true)=$1 FOR SHARE OF t,a`,
 [s.ownerId,id,s.chatId,s.chatEpoch,s.generation])).rows[0];
 const body=claim?.request?.body;
 if(!body||claim.workflow!==nextStoreVersion||body.id!==id||body.chatId!==s.chatId||body.chatEpoch!==s.chatEpoch||
    body.generation!==s.generation||typeof body.text!=='string'||recognitionDigest(body.text)!==x.sourceDigest||
    claim.request.recognition?.certificate!==recognitionDigest(x.certificate))return null;
 const requestFingerprint=createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(claim.request)).digest('hex');
 const receipt=checkedAssistantReceipt({version:assistantWorkflowVersion,receipt:claim.receipt},requestFingerprint);
 if(receipt.route||receipt.calls.length!==1)return null;
 const call=receipt.calls[0];
 const callFingerprint=nextCallFingerprint({phase:'understand',protocol:recognitionContract.transportVersion,
  prompt:recognitionContract.promptHash,schema:recognitionContract.schemaHash,
  input:{wireDigest:x.wireDigest,profile:x.certificate.primaryProfileId,revision:x.certificate.revision}});
 if(!call||call.phase!=='understand'||call.fingerprint!==callFingerprint)return null;
 const {rows}=await db.query(`SELECT r.step,r.fingerprint,r.provider,r.model,r.state,r.usage_state,r.dispatched_at IS NOT NULL AS admitted,
  r.input_tokens,r.output_tokens,r.model_version,r.anchor_at::text AS anchor,r.period_start::text AS period,
  c.state AS cost_state,c.project_id,c.quoted_model_version,c.quoted_input_tokens,c.quoted_output_tokens,
  c.reported_input_tokens,c.reported_output_tokens,c.reported_model_version,c.reserved_atoms::text,c.settled_atoms::text,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2) AS reservation_count,
  (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND id=$2) AS message_count,
  u.input_tokens AS unit_input,u.output_tokens AS unit_output,u.provider AS unit_provider,u.model AS unit_model,
  u.units,u.provider_version,u.anchor_at::text AS unit_anchor,u.period_start::text AS unit_period
  FROM commerce.analyzer_request r LEFT JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step)
  LEFT JOIN commerce.analyzer_usage u USING(user_id,request_id)
  WHERE r.user_id=$1 AND r.request_id=$2 FOR SHARE OF r`,[s.ownerId,id]);
 const row=rows[0];
 if(rows.length!==1||!row||row.step!=='assistant_0'||row.fingerprint!==requestFingerprint||row.provider!=='cashneuro-analyzer-next/1'||
    row.model!==x.certificate.model||row.project_id!==x.projectId||row.quoted_model_version!==x.certificate.model||
    !row.admitted||row.anchor!==claim.anchor||row.period!==claim.period||row.reservation_count!==1||
    typeof row.reserved_atoms!=='string'||!/^[1-9][0-9]*$/u.test(row.reserved_atoms)||
    !Number.isSafeInteger(row.quoted_input_tokens)||row.quoted_input_tokens<=0||
    !Number.isSafeInteger(row.quoted_output_tokens)||row.quoted_output_tokens<=0)return null;
 const pins={version:wholeSourceVersion,requestId:id,requestFingerprint,sourceDigest:x.sourceDigest,
  wireDigest:x.wireDigest,callFingerprint,slot:'assistant_0' as const,dispatches:1 as const,reservations:1 as const};
 if(call.state==='sent'||call.state==='unknown'){
  if(receipt.result||receipt.conversation||row.message_count||row.units!==null||row.usage_state!=='unknown'||call.usage!==undefined||
     Object.hasOwn(call,'value')||row.reported_input_tokens!==null||row.reported_output_tokens!==null||row.reported_model_version!==null||
     (call.state==='sent'?(claim.state!=='pending'||row.state!=='sent'||row.cost_state!=='reserved'):
       (row.state!=='unknown'||row.cost_state!=='unknown')))return null;
  return {state:call.state,pins,receipt} as const;
 }
 const u=call.usage;
 if(call.state!=='received'||!u||typeof call.value!=='string'||recognitionDigest(call.value)!==x.semanticDigest||!receipt.result||
    !receipt.conversation||claim.state!=='completed'||row.message_count!==1||row.state!=='completed'||row.usage_state!=='reported'||
    row.cost_state!=='settled'||typeof row.settled_atoms!=='string'||!/^[0-9]+$/u.test(row.settled_atoms)||
    BigInt(row.settled_atoms)>BigInt(row.reserved_atoms)||
    u.modelVersion!==row.model_version||u.modelVersion!==row.reported_model_version||u.modelVersion!==row.quoted_model_version||
    u.inputTokens!==row.input_tokens||u.inputTokens!==row.reported_input_tokens||u.inputTokens>row.quoted_input_tokens||
    u.outputTokens!==row.output_tokens||u.outputTokens!==row.reported_output_tokens||u.outputTokens>row.quoted_output_tokens||
    row.units!==1||row.unit_input!==u.inputTokens||row.unit_output!==u.outputTokens||row.unit_anchor!==claim.anchor||
    row.unit_period!==claim.period||row.unit_provider!==row.provider||row.unit_model!==row.model||row.provider_version!==nextStoreVersion)return null;
 return {state:'received',pins,receipt,settledDigest:recognitionDigest({...pins,semanticDigest:x.semanticDigest,
  reservedAtoms:row.reserved_atoms,settledAtoms:row.settled_atoms,usage:u,customerUnits:1})} as const;
}

/** Safe hold/unknown measurement: never return semantic bytes or receipt. */
export async function inspectExistingPrimaryNoReplyControl(db:PoolClient,x:Input){
 const observed=await readJoined(db,x);
 return observed?.state==='sent'||observed?.state==='unknown'?Object.freeze({state:observed.state,...observed.pins}):null;
}

/** Cold detached control requires the authentic current signed C10, actual
 * terminal session, whole-source slot, cost and customer unit. The labeled
 * result is intentionally NOT a signed/durable scoped settlement token. */
export async function inspectExistingSignedPrimaryControl(db:PoolClient,x:Input,key:Uint8Array,sessionId:string,provider:AssistantProvider){
 const s=x.scope;
 if(provider.environment!=='test'||provider.policy.projectId!==x.projectId)return null;
 const workspace=await lockExistingFinanceWorkspace(db,s.ownerId);
 if(!workspace||workspace.generation!==s.generation)return null;
 const head=(await db.query(`SELECT a.conversation,c.erasure_revision::text AS erasure,s.epoch::text AS access,p.timezone
  FROM finance.assistant_conversation a JOIN finance.analyzer_chat c
    ON (a.user_id,a.chat_id,a.chat_epoch)=(c.user_id,c.id,c.epoch)
  JOIN identity.security_state s ON s.user_id=a.user_id JOIN finance.assistant_profile p ON p.user_id=a.user_id
  WHERE a.user_id=$1 AND a.chat_id=$2 AND a.chat_epoch=$3 AND a.generation=$4 FOR SHARE OF a,c`,
 [s.ownerId,s.chatId,s.chatEpoch,s.generation])).rows[0];
 if(!head||!isRecognitionCheckpoint(head.conversation)||head.conversation.head!==x.id)return null;
 const reader=recognitionPublicationReader(s,key,recognitionCalendarTrust(provider));
 const verified=await reader.readPublicationHead(db,head.conversation);
 if(!verified||!isAuthenticatedRecognitionPublication(verified)||verified.recordedSourceDigest!==x.sourceDigest||
    !verified.currentLedgerWindowPolicy||verified.hasDependencies||verified.expected.dataRevision!==workspace.revision||
    verified.expected.erasureRevision!==head.erasure||verified.expected.accessRevision!==head.access||verified.expected.timezone!==head.timezone||
    verified.stored.reply.answer.mode!=='ai'||verified.stored.reply.answer.report!==undefined||
    verified.stored.reply.result.status!=='ok'||verified.stored.reply.result.understandingCalls!==1)return null;
 await reader.guardGlobal(db,verified.expected,verified.inputGlobal);
 const joined=await readJoined(db,x);
 if(joined?.state!=='received'||!same(joined.receipt.result,verified.stored))return null;
 const conversation=joined.receipt.conversation as unknown as {checkpoint:unknown};
 if(!same(conversation.checkpoint,head.conversation))return null;
 await requireCurrentOwnedPublicationSession(db,{ownerId:s.ownerId,sessionId});
 return Object.freeze({...joined.pins,received:true as const,scope:'standalone_whole_source_control_only' as const,
  basisDigest:verified.recordedBasisDigest,planDigest:verified.stored.staged.planDigest,settledDigest:joined.settledDigest,
  scopedCompoundAdmissible:false as const});
}
