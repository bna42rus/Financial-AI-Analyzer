import type { PoolClient } from 'pg';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { recognitionContract } from './analyzer-recognition-dispatch.ts';
import { plannedObligationLockedOwnerSql } from './analyzer-recognition-obligation-list-edges.ts';
import { recognitionPlannedObligationIntent } from './analyzer-recognition-obligation-list-receipt.ts';
import { nextStoreVersion,recognitionCheckpointVersion } from './analyzer-recognition-read-contract.ts';
import type { Expected } from './analyzer-recognition-read-contract.ts';

type CurrentBasis=Readonly<{expected:Expected;global:unknown;anchor:string;start:string}>;
type Cleanup=Readonly<{id:string;fingerprint:string}|{retain:string|null;current:CurrentBasis}>;
/** Only this owner/current chat lifetime's exact unpaid planned namespace.
 * No generic receipt settlement. A replacement preserves the still-current
 * request for the live fixture; an exact closed-writer retry has no such pin.
 * The terminal marker also prevents same-ID revival after claim retirement. */
export async function cancelInactiveRecognitionPlannedObligationLocked(db:PoolClient,scope:Readonly<TaskScope>,cleanup:Cleanup){
 const one='id' in cleanup?cleanup:null;
 const replacement='current' in cleanup?cleanup:null;
 const e=replacement?.current.expected;
 const basis=e?{recognitionScopeVersion:1,checkpointMac:e.checkpointMac,checkpointHead:e.checkpointHead??null,
   globalRevision:e.globalRevision,dataRevision:e.dataRevision,erasureRevision:e.erasureRevision,accessRevision:e.accessRevision,timezone:e.timezone}:null;
 const {rows}=await db.query<{id:string}>(`WITH retired AS (
  UPDATE finance.analyzer_task_request t SET state='cancelled',execution_token=NULL,execution_until=NULL
  WHERE (${plannedObligationLockedOwnerSql})
   AND (t.user_id,t.chat_id,t.chat_epoch,t.generation)=($1,$2::uuid,$3::uuid,$4::uuid)
   AND ($5::uuid IS NULL OR t.id=$5) AND t.state='pending' AND t.reply IS NULL
   AND (t.execution_until IS NULL OR t.execution_until<=clock_timestamp())
   AND t.request->>'version'=$6 AND t.request#>>'{recognition,publication}'=$7 AND t.request#>>'{recognition,protocol}'=$8
   AND t.expected->>'plannedObligationView'=$9 AND t.expected->'recognitionScopeVersion'='1'::jsonb
   AND NOT (t.expected ?| array['cashInspectionView','loanScheduleView','clarificationProtocol','clarificationTargetDigest','legacyReadSettingsRevision','depositEdit','recurringHistoryAdapter'])
   AND t.request#>>'{body,id}'=t.id::text AND t.request#>>'{body,chatId}'=t.chat_id::text
   AND t.request#>>'{body,chatEpoch}'=t.chat_epoch::text AND t.request#>>'{body,generation}'=t.generation::text
   AND ($10::uuid IS DISTINCT FROM t.id OR
    NOT (t.expected @> $11::jsonb) OR t.input->'global' IS DISTINCT FROM $12::jsonb
    OR t.anchor_at IS DISTINCT FROM $13::timestamptz OR t.period_start IS DISTINCT FROM $14::timestamptz)
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel c WHERE (c.user_id,c.request_id)=(t.user_id,t.id)
    AND (c.chat_id,c.chat_epoch) IS DISTINCT FROM (t.chat_id,t.chat_epoch))
   AND NOT EXISTS(SELECT 1 FROM finance.assistant_conversation a WHERE (a.user_id,a.chat_id)=(t.user_id,t.chat_id)
    AND a.conversation->>'head'=t.id::text)
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE (m.user_id,m.id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_obligation_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM finance.assistant_run r WHERE (r.user_id,r.request_id)=(t.user_id,t.id)
    AND (r.workflow IS DISTINCT FROM $6 OR NOT COALESCE(
      jsonb_typeof(r.receipt->'fingerprint')='string' AND r.receipt->>'fingerprint' ~ '^[0-9a-f]{64}$'
      AND ($15::text IS NULL OR r.receipt->>'fingerprint'=$15)
      AND r.receipt=jsonb_build_object('fingerprint',r.receipt->'fingerprint','calls','[]'::jsonb),false)))
   AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
  RETURNING t.user_id,t.id,t.chat_id,t.chat_epoch
 ), tombstone AS (
  INSERT INTO finance.analyzer_task_cancel(user_id,request_id,chat_id,chat_epoch)
   SELECT user_id,id,chat_id,chat_epoch FROM retired ON CONFLICT DO NOTHING
 ) SELECT id FROM retired`,[scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,one?.id??null,nextStoreVersion,
  recognitionCheckpointVersion,recognitionContract.transportVersion,recognitionPlannedObligationIntent,replacement?.retain??null,
  basis?JSON.stringify(basis):null,replacement?JSON.stringify(replacement.current.global):null,replacement?.current.anchor??null,
  replacement?.current.start??null,one?.fingerprint??null]);
 return rows.map(({id})=>id);
}
