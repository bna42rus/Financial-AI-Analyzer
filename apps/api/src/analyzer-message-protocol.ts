import type {PoolClient} from 'pg';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';

const retiredRecognitionHeadFamily='cashneuro-recognition-head-retired';
export const retiredRecognitionHeadVersion=`${retiredRecognitionHeadFamily}/1`;

/** Storage-only, deny-only. A partially reset workspace can retain this row
 * after all its task journals are removed. A newer or malformed version in
 * the same family still never authorizes rendering or Legacy routing. */
export const retiredRecognitionHeadSql=(alias:'a'|'ma')=>`(
 ${alias}.conversation->>'version'='${retiredRecognitionHeadFamily}' OR
 starts_with(${alias}.conversation->>'version','${retiredRecognitionHeadFamily}/')
)`;

/** Common trusted DB discriminator, never inferred from answer/query/context
 * bytes or from an ID proposed by a model. It only denies legacy use; it does
 * not authorize displaying a Recognition answer (that requires its receipt).
 *
 * A partial workspace reset can remove the task journal but leave the chat and
 * its unrelated messages. The owned Recognition conversation (or its explicit
 * retirement marker), plus the task envelope, may deny an old message, not
 * verify its result. An ordinary Legacy query's request has no task lifetime.
 * SQL fragments have fixed aliases and no caller-derived interpolation. */
export const analyzerMessageProtocolJoins=`
 JOIN finance.active_analyzer_chat mc ON (mc.user_id,mc.id)=(m.user_id,m.chat_id)
 LEFT JOIN finance.analyzer_task_request mr ON (mr.user_id,mr.id)=(m.user_id,m.id)
 LEFT JOIN finance.assistant_conversation ma ON (ma.user_id,ma.chat_id,ma.chat_epoch)=(m.user_id,m.chat_id,mc.epoch)`;
export const isRecognitionMessageSql=`(
 COALESCE(mr.request->'recognition'->>'publication'='${recognitionCheckpointVersion}',false) OR
 COALESCE(mr.expected ? 'plannedObligationView',false) OR
 COALESCE(mr.id IS NULL AND m.request->>'id'=m.id::text AND m.request->>'chatId'=m.chat_id::text AND
  m.request->>'chatEpoch'=mc.epoch::text AND (ma.conversation->>'version'='${recognitionCheckpointVersion}' OR
    ${retiredRecognitionHeadSql('ma')} AND m.request->>'text'=m.question AND m.request ?& ARRAY['generation','globalRevision']),false)
)`;

type LegacyMessage={kind:'legacy';answer:Answer;actionId:string|null;request:unknown;context:unknown};
type FoundMessage=LegacyMessage|{kind:'recognition'};
/** Call inside the same authenticated workspace transaction as the consumer.
 * Return no saved answer/request/context or action pointer for Recognition. */
export async function readOwnedLegacyAnalyzerMessage(
 db:PoolClient,userId:string,id:string,chatId?:string,
):Promise<FoundMessage|null>{
 const row=(await db.query<Omit<LegacyMessage,'kind'>&{recognized:boolean}>(`SELECT p.recognized,
  CASE WHEN NOT p.recognized THEN m.answer END AS answer,
  CASE WHEN NOT p.recognized THEN m.action_id END AS "actionId",
  CASE WHEN NOT p.recognized THEN m.request END AS request,
  CASE WHEN NOT p.recognized THEN m.context END AS context
  FROM finance.analyzer_message m ${analyzerMessageProtocolJoins}
  CROSS JOIN LATERAL (SELECT ${isRecognitionMessageSql} AS recognized) p
  WHERE m.user_id=$1 AND m.id=$2 AND ($3::uuid IS NULL OR m.chat_id=$3)`,
 [userId,id,chatId??null])).rows[0];
 if(!row)return null;
 if(row.recognized)return {kind:'recognition'};
 return {kind:'legacy',answer:row.answer,actionId:row.actionId,request:row.request,context:row.context};
}

/** Protect a legacy request/resume before any dispatch or lease. In this path
 * Recognition is not selected. This also covers a recognized pending journal
 * (which has no message yet) and a chat with a surviving protocol checkpoint. */
export async function legacyAnalyzerTaskConflictsWithRecognition(db:PoolClient,userId:string,id:string,chatId:string):Promise<boolean>{
 const row=(await db.query<{recognized:boolean}>(`SELECT
  EXISTS(SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 AND
   (request->'recognition'->>'publication'=$4 OR expected ? 'plannedObligationView')) OR
  EXISTS(SELECT 1 FROM finance.assistant_conversation a WHERE a.user_id=$1 AND a.chat_id=$3
   AND (a.conversation->>'version'=$4 OR ${retiredRecognitionHeadSql('a')})) OR
  EXISTS(SELECT 1 FROM finance.analyzer_message m ${analyzerMessageProtocolJoins}
   WHERE m.user_id=$1 AND m.id=$2 AND ${isRecognitionMessageSql}) AS recognized`,
 [userId,id,chatId,recognitionCheckpointVersion])).rows[0];
 return row?.recognized===true;
}
