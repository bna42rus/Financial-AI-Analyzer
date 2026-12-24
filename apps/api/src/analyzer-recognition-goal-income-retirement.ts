/** Same authenticated submitted request only. No cancellation of a different
 * pending ID, no synthesized financial answer, no model/journal settlement.
 * The caller has a verified signed question and its compatible original
 * reply proof and holds the chat, workspace and exact pending-row locks. */
import {recognitionPendingLockedScope,recognitionFixedClaimTrigger} from './analyzer-recognition-pending-locks.ts';
import type {PoolClient} from 'pg';
import {financialPremiseClarificationVersion,recognitionGoalAdvicePublicationVersion,recognitionGoalAdviceEditPublicationVersion,isGoalAdvicePublicationVersion,validGoalAdviceExpected,isGoalConfirmationProtocol,goalRateClarificationVersion,goalNetIncomeClarificationVersion,spendableIncomeClarificationVersion,goalNetIncomeConfirmationWindowMs,nextStoreVersion} from './analyzer-recognition-read-contract.ts';
import type {Expected} from './analyzer-recognition-read-contract.ts';
import {recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
type Scope=Readonly<{ownerId:string;chatId:string;chatEpoch:string;generation:string}>;
type Input={id:string;request:unknown;expected:unknown;storedInput:unknown;source:RecognitionCheckpoint;sourceBasis:JsonObject;digest:string;fingerprint:string};
export async function retireExpiredNetClaimLocked(db:PoolClient,scope:Scope,input:Input&{protocol?:typeof financialPremiseClarificationVersion|typeof spendableIncomeClarificationVersion|typeof goalRateClarificationVersion|typeof goalNetIncomeClarificationVersion}){
 const protocol=input.protocol??goalNetIncomeClarificationVersion;
 if(!isGoalConfirmationProtocol(protocol))return false;
 return retireExpiredLocalQuestionClaimLocked(db,scope,input,protocol,'clarificationProtocol','clarificationTargetDigest');
}
/** Separate protocol with exactly its own closed expected-field layout. */
export async function retireExpiredGoalAdviceClaimLocked(db:PoolClient,scope:Scope,input:Input){
 const e=input.expected as Expected;
 if(!e||typeof e!=='object'||!validGoalAdviceExpected(e)||!e.goalAdviceTargetDigest||!isGoalAdvicePublicationVersion(e.goalAdviceVersion))return false;
 return retireExpiredLocalQuestionClaimLocked(db,scope,input,e.goalAdviceVersion,'goalAdviceVersion','goalAdviceTargetDigest',e.goalAdviceTransition);
}
export async function retireExpiredGoalAdviceOpeningLocked(db:PoolClient,scope:Scope,input:Omit<Input,'source'|'digest'>){
 if(!input.expected||typeof input.expected!=='object'||!validGoalAdviceExpected(input.expected as Expected)||(input.expected as Expected).goalAdviceTargetDigest)return false;
 return retireExpiredLocalQuestionClaimLocked(db,scope,{...input,source:null,digest:null},recognitionGoalAdvicePublicationVersion,'goalAdviceVersion','goalAdviceTargetDigest');
}
async function retireExpiredLocalQuestionClaimLocked(db:PoolClient,scope:Scope,input:Omit<Input,'source'|'digest'>&{source:RecognitionCheckpoint|null;digest:string|null},protocol:string,protocolField:'clarificationProtocol'|'goalAdviceVersion',targetField:'clarificationTargetDigest'|'goalAdviceTargetDigest',transition?:'edit'|'clarify'){
 const {id,request,expected,storedInput,source,sourceBasis,digest,fingerprint}=input;
 if(source?.head===id||typeof sourceBasis.asOf!=='string'||(!source||!digest)&&(source!==null||digest!==null||protocol!==recognitionGoalAdvicePublicationVersion||protocolField!=='goalAdviceVersion'))return false;
 const hasParent=source!==null;
 if((protocol===recognitionGoalAdviceEditPublicationVersion)!==!!transition||transition&&!hasParent)return false;
 const retired=await db.query<{id:string}>(`WITH retired AS(
  UPDATE finance.analyzer_task_request t SET state='cancelled',execution_token=NULL,execution_until=NULL WHERE
    (${recognitionPendingLockedScope}) AND
    (t.user_id,t.chat_id,t.chat_epoch,t.generation,t.id)=($1,$2::uuid,$3::uuid,$4::uuid,$5::uuid)
    AND t.state='pending' AND t.reply IS NULL AND (t.execution_until IS NULL OR t.execution_until<=clock_timestamp())
    AND (t.execution_token IS NULL OR t.execution_until IS NOT NULL)
    AND t.request=$6::jsonb AND t.expected=$7::jsonb AND t.input=$8::jsonb
    AND t.request->>'version'=$9 AND t.request#>>'{recognition,publication}'=$10
    AND t.expected->>$18::text=$11
    AND (($21::text IS NULL AND NOT(t.expected ? 'goalAdviceTransition')) OR ($21::text IS NOT NULL AND t.expected->>'goalAdviceTransition'=$21))
    AND (($20::boolean AND t.expected->>$19::text=$12 AND t.expected->>'checkpointHead'=$13 AND t.expected->>'checkpointMac'=$14)
      OR (NOT $20::boolean AND NOT(t.expected ? $19::text) AND t.expected->'checkpointHead'='null'::jsonb AND t.expected->'checkpointMac'='null'::jsonb AND t.input->>'now'=$15))
    AND (t.expected - ARRAY['checkpointMac','checkpointHead','recognitionScopeVersion','globalRevision','dataRevision',
     'accessRevision','erasureRevision','timezone',$18::text,$19::text,'goalAdviceTransition']::text[])='{}'::jsonb
    AND clock_timestamp()>=($15::text)::timestamptz+($16::integer*interval '1 millisecond')
    AND ${recognitionFixedClaimTrigger}
    AND (($20::boolean AND EXISTS(SELECT 1 FROM finance.assistant_conversation a WHERE
     (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation) AND
     a.conversation=jsonb_build_object('version',$10::text,'head',$13::text,'mac',$14::text))
    AND EXISTS(SELECT 1 FROM finance.analyzer_task_request q WHERE
     (q.user_id,q.chat_id,q.chat_epoch,q.generation,q.id)=(t.user_id,t.chat_id,t.chat_epoch,t.generation,$13::uuid)
     AND q.state='completed' AND ((($21::text IS NULL OR $21='clarify') AND q.input->>'now'=$15::text) OR ($21='edit' AND t.input->>'now'=$15::text))))
     OR (NOT $20::boolean AND NOT EXISTS(SELECT 1 FROM finance.assistant_conversation a WHERE (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation))
     AND NOT EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE m.user_id=t.user_id AND m.chat_id=t.chat_id)))
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_request q WHERE
     (q.user_id,q.chat_id,q.chat_epoch,q.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation) AND q.id<>t.id AND q.state='pending')
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel c WHERE (c.user_id,c.request_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE (m.user_id,m.id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cache c WHERE (c.user_id,c.request_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_obligation_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM finance.assistant_run r WHERE (r.user_id,r.request_id)=(t.user_id,t.id)
     AND (r.workflow IS DISTINCT FROM $9 OR r.receipt IS DISTINCT FROM jsonb_build_object('fingerprint',$17::text,'calls','[]'::jsonb)))
    AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
    RETURNING t.user_id,t.id,t.chat_id,t.chat_epoch
   ),tombstone AS(
    INSERT INTO finance.analyzer_task_cancel(user_id,request_id,chat_id,chat_epoch)
     SELECT user_id,id,chat_id,chat_epoch FROM retired RETURNING request_id
   ) SELECT id FROM retired JOIN tombstone ON id=request_id`,
  [scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,id,JSON.stringify(request),JSON.stringify(expected),JSON.stringify(storedInput),
   nextStoreVersion,recognitionCheckpointVersion,protocol,digest,source?.head??null,source?.mac??null,sourceBasis.asOf,goalNetIncomeConfirmationWindowMs,fingerprint,protocolField,targetField,hasParent,transition??null]);
 return retired.rows.length===1&&retired.rows[0]?.id===id;
}
