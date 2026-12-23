/** Nominal local application C10 structured preview capability. Never route
 * a Recognition receipt into the legacy message/preview reader. The native
 * preview engine computes genuine impact under SAVEPOINT and rolls back
 * financial changes. Only its actual preview journal may persist; commit
 * remains separately closed until the complete lifecycle is authorized. */
import {isDeepStrictEqual as same} from 'node:util';
import type {Pool,PoolClient} from 'pg';
import {object,uuid} from '../../../packages/finance-core/src/model.ts';
import {parseTool} from '../../../packages/analyzer/src/registry.ts';
import {readRecognitionApplicationArchive,recognitionDeterministicRequestBinding,requireDeterministicRecognitionAccess,type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {withNextPublicationSession,nextPublicationSessionGuard} from './analyzer-next-session-latch.ts';
import {isRecognitionCheckpoint,recognitionStructuredCataloguePreview} from './analyzer-recognition-read-contract.ts';
import {recognitionPublicationReader,isAuthenticatedRecognitionPublication} from './analyzer-recognition-publication-reader.ts';
import {reopenRecognitionDraft} from './analyzer-recognition-proposal-output.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {previewFinance,lockExistingFinanceWorkspace} from './finance.ts';
import {HttpError} from './types.ts';
import {recognitionStructuredPreviewSchemaReady} from './analyzer-recognition-structured-preview-schema.ts';
const deny=(code='ANALYZER_PROPOSAL_PREVIEW_UNAVAILABLE'):never=>{throw new HttpError(409,code);};
export async function recognitionStructuredCataloguePropose(db:PoolClient,userId:string,value:unknown,runtime:RecognitionDeterministicRuntime,pool:Pool,key:Uint8Array,sessionId:string){
 const r=object(value,['actionId','tool']),actionId=uuid(r.actionId),tool=parseTool(r.tool);
 if(tool.name!=='finance_action')return deny('ANALYZER_PROPOSAL_CHANGED');
 const archive=readRecognitionApplicationArchive(runtime,pool);if(!archive)return deny();
 const authorize=withNextPublicationSession((c:PoolClient)=>requireDeterministicRecognitionAccess(c,runtime,pool,userId),userId,sessionId);
 const session=nextPublicationSessionGuard(authorize,userId);if(!session)return deny();
 await authorize(db);await session(db);if(!await recognitionStructuredPreviewSchemaReady(db))return deny();
 const workspace=await lockExistingFinanceWorkspace(db,userId);if(!workspace)return deny();
 const row=(await db.query(`SELECT t.chat_id,t.chat_epoch,t.generation,a.conversation
   FROM finance.analyzer_task_request t JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation)
    JOIN finance.analyzer_message m ON (m.user_id,m.id,m.chat_id)=(t.user_id,t.id,t.chat_id)
   WHERE t.user_id=$1 AND t.id=$2 AND t.generation=$3 AND t.state='completed' AND t.execution_token IS NULL AND t.execution_until IS NULL
    AND t.expected->>'proposalPreview'=$4 AND t.expected->>'dataRevision'=$5 AND m.action_id IS NULL
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel c WHERE (c.user_id,c.request_id)=(t.user_id,t.id))
   FOR SHARE OF t,a,m`,[userId,tool.answerId,workspace.generation,recognitionStructuredCataloguePreview,workspace.revision])).rows[0];
 const pin=row?.conversation;if(!row||!isRecognitionCheckpoint(pin)||pin.head!==tool.answerId)return deny();
 const reader=recognitionPublicationReader({ownerId:userId,chatId:row.chat_id,chatEpoch:row.chat_epoch,generation:row.generation},key,archive,
  undefined,undefined,true,false,false,undefined,undefined,false,recognitionDeterministicRequestBinding(runtime),true,false,false,true,false,false,false,false,true);
 const child=await reader.readPublicationHead(db,pin);
 if(!child||!isAuthenticatedRecognitionPublication(child)||!same(child.checkpoint,pin)||child.expected.proposalPreview!==recognitionStructuredCataloguePreview||
  child.expected.dataRevision!==workspace.revision)return deny();
 const source=(await db.query('SELECT request FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[userId,pin.head])).rows[0]?.request?.body?.text;
 if(typeof source!=='string')return deny();
 const answer=await reopenRecognitionDraft(db,reader,child,source,recognitionWorkBudget(performance.now()+5000),authorize);
 if(!answer?.proposal||answer.recognitionStructuredPreview?.version!==recognitionStructuredCataloguePreview||answer.recognitionStructuredPreview.mode!=='preview_only')return deny();
 if(!same(tool.intent,answer.proposal.intent))return deny('ANALYZER_PROPOSAL_CHANGED');
 const marker={version:recognitionStructuredCataloguePreview,requestId:pin.head,checkpointMac:pin.mac,
  proposalDigest:recognitionDigest(answer.proposal),generation:workspace.generation,dataRevision:workspace.revision};
 const old=(await db.query(`SELECT id,intent,status,expected_revision::text AS revision,recognition_preview_request_id AS "recognitionRequestId",expires_at>clock_timestamp() AS fresh
  FROM finance.action WHERE user_id=$1 AND (id=$2 OR recognition_preview_request_id=$3) ORDER BY id FOR UPDATE`,[userId,actionId,pin.head])).rows;
 if(old.length&&(old.length!==1||old[0].recognitionRequestId!==pin.head||!same(old[0].intent.recognitionPreviewOnly,marker)||old[0].status!=='previewed'||old[0].revision!==workspace.revision||!old[0].fresh))return deny('ACTION_REUSED');
 // A reload may generate a fresh client ID. Reuse an existing authentic
 // journal for this sealed request, never add a second action or adopt another.
 const effectiveId=old[0]?.id??actionId;
 await session(db);
 const preview=await previewFinance(db,userId,{actionId:effectiveId,generation:workspace.generation,revision:workspace.revision,intent:answer.proposal.intent});
 if(preview.status!=='previewed'||preview.actionId!==effectiveId)return deny();
 if(!old.length){
  const saved=await db.query("UPDATE finance.action SET intent=jsonb_set(intent,'{recognitionPreviewOnly}',$3::jsonb),recognition_preview_request_id=$4 WHERE user_id=$1 AND id=$2 AND status='previewed' AND recognition_preview_request_id IS NULL AND NOT (intent ? 'recognitionPreviewOnly')",
   [userId,effectiveId,JSON.stringify(marker),pin.head]);
  if(saved.rowCount!==1)return deny();
 }
 // Do NOT write action_id or impact dependencies to the signed C10 message:
 // its exact result/dependency digest must stay immutable. This action is
 // independently and explicitly marked noncommittable instead.
 await session(db);
 if(readRecognitionApplicationArchive(runtime,pool)!==archive)return deny();
 return {...preview,generation:workspace.generation,requiresConfirmation:true,recognitionPreviewOnly:true as const};
}
