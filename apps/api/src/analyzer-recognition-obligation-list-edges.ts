import type { PoolClient } from 'pg';
import { uuid } from '../../../packages/finance-core/src/model.ts';
import { plannedRecognitionObligationDependencyEvidence,recognitionPlannedObligationIntent,recognitionPlannedObligationPlaceholder } from './analyzer-recognition-obligation-list-receipt.ts';
import type { RecognitionPlannedObligationEdge } from './analyzer-recognition-obligation-list-receipt.ts';

// Internal SQL predicate: $1 is always the authenticated owner. Verify both
// existing same-backend locks; neither a bool nor a DTO is a substitute.
export const plannedObligationLockedOwnerSql=`current_user='finance_api' AND current_setting('app.user_id',true)=$1
 AND NOT EXISTS (
   SELECT 1 FROM (VALUES (hashtextextended('access-cycle:'||$1,0)),(hashtextextended('finance-workspace:'||$1,0))) AS wanted(k)
   WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_locks l
     WHERE l.locktype='advisory' AND l.pid=pg_backend_pid() AND l.granted AND l.mode='ExclusiveLock' AND l.objsubid=1
       AND l.classid::bigint=((wanted.k >> 32) & 4294967295::bigint) AND l.objid::bigint=(wanted.k & 4294967295::bigint))
 )`;

const canonicalId=(value:string)=>{try{return value.length===36&&uuid(value)===value;}catch{return false;}};
type EdgeRow={id:string|null;revision:string|null;role:string|null;generation:string|null};

/** Select from the real owner-qualified private table under the existing
 * transaction. Read all edges for this message before comparing generation;
 * silently filtering a mismatched edge would permit an incomplete set.
 * An authorized empty set and an unavailable fence are different results. */
export async function readRecognitionPlannedObligationEdgesLocked(db:PoolClient,userId:string,messageId:string,generation:string){
  if(typeof userId!=='string'||!userId.length||userId.length>256||/[\x00-\x1f\x7f]/u.test(userId)||!canonicalId(messageId)||!canonicalId(generation))return null;
  const {rows}=await db.query<EdgeRow>(`WITH actor AS MATERIALIZED(
      SELECT m.user_id,m.id FROM finance.analyzer_message m
      JOIN finance.analyzer_task_request t ON (t.user_id,t.id,t.chat_id)=(m.user_id,m.id,m.chat_id)
      JOIN finance.analyzer_chat c ON (c.user_id,c.id,c.epoch)=(m.user_id,m.chat_id,t.chat_epoch)
      JOIN finance.workspace w ON (w.user_id,w.generation)=(t.user_id,t.generation)
      WHERE (${plannedObligationLockedOwnerSql}) AND m.user_id=$1 AND m.id=$2::uuid AND t.generation=$3::uuid
        AND t.state IN ('pending','completed') AND t.request->>'version'='cashneuro-next-store/1'
        AND t.request#>>'{recognition,publication}'='cashneuro-recognition-checkpoint/1'
        AND t.expected->>'plannedObligationView'=$4 AND t.expected->'recognitionScopeVersion'='1'::jsonb
        AND t.request#>>'{body,id}'=m.id::text AND t.request#>>'{body,chatId}'=m.chat_id::text
        AND t.request#>>'{body,chatEpoch}'=t.chat_epoch::text AND t.request#>>'{body,generation}'=t.generation::text
        AND t.request#>>'{body,text}'=m.question AND t.request->'body'=m.request
        AND m.context IS NULL AND m.action_id IS NULL AND m.answer->>'text'=$5
    ) SELECT e.id,e.revision,e.role,e.generation FROM actor LEFT JOIN LATERAL (
      SELECT d.obligation_id AS id,d.obligation_revision::text AS revision,d.role,d.generation
      FROM finance.analyzer_obligation_dependency d WHERE (d.user_id,d.message_id)=(actor.user_id,actor.id)
      ORDER BY d.obligation_id LIMIT 121
    ) e ON true ORDER BY e.id`,[userId,messageId,generation,recognitionPlannedObligationIntent,recognitionPlannedObligationPlaceholder]);
  if(!rows.length||rows.length>120)return null;
  if(rows.length===1&&rows[0]!.id===null&&rows[0]!.revision===null&&rows[0]!.role===null&&rows[0]!.generation===null)return Object.freeze([]) as readonly RecognitionPlannedObligationEdge[];
  if(rows.some(row=>row.generation!==generation))return null;
  const validated=plannedRecognitionObligationDependencyEvidence(rows.map(({id,revision,role})=>({id,revision,role})));
  return validated?.plannedObligations.edges??null;
}

/** Keep each actual exposed/excluded source revision alive for the current
 * replay transaction, independently of a later direct source mutation. The
 * dependency rows themselves intentionally have no UPDATE permission. */
export async function lockRecognitionPlannedObligationEdgeSources(db:PoolClient,userId:string,edges:readonly RecognitionPlannedObligationEdge[]){
  if(!edges.length)return true;
  const {rows}=await db.query<{id:string;revision:string}>(`SELECT o.id,o.revision::text FROM finance.obligation o
    WHERE (${plannedObligationLockedOwnerSql}) AND o.user_id=$1 AND o.id=ANY($2::uuid[])
    ORDER BY o.id FOR SHARE OF o`,[userId,edges.map(e=>e.id)]);
  return rows.length===edges.length&&rows.every((r,i)=>r.id===edges[i]!.id&&r.revision===edges[i]!.revision);
}
