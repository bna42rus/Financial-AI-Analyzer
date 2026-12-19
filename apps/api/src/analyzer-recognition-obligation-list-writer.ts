import { isDeepStrictEqual as same } from 'node:util';
import type { PoolClient } from 'pg';
import { registryVersion } from '../../../packages/analyzer/src/registry.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { analyzerQuota } from './analyzer.ts';
import { checkedAssistantReceipt } from './assistant-journal.ts';
import { assistantWorkflowVersion } from './assistant-workflow.ts';
import type { NextRecognitionPublicationReply } from './analyzer-next-store.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { lockRecognitionPlannedObligationEdgeSources,readRecognitionPlannedObligationEdgesLocked } from './analyzer-recognition-obligation-list-edges.ts';
import { recheckRecognitionPlannedObligationViewLocked } from './analyzer-recognition-obligation-list-bridge.ts';
import type { RecognitionPlannedObligationWitness } from './analyzer-recognition-obligation-list-bridge.ts';
import { inspectRecognitionPlannedObligationStaging,plannedRecognitionObligationDependencyEvidence,
 recognitionPlannedObligationIntent,recognitionPlannedObligationPlaceholder } from './analyzer-recognition-obligation-list-receipt.ts';
import { recognitionPlannedObligationPublicationReady } from './analyzer-recognition-publication-reader.ts';
import { prepareRecognitionPublication } from './analyzer-recognition-publication.ts';
import { recognitionCheckpointVersion } from './analyzer-recognition-read-contract.ts';
import type { Expected,RecognitionCheckpoint } from './analyzer-recognition-read-contract.ts';
import { isIssuedRecognitionStaged } from './analyzer-recognition-turn.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import { HttpError } from './types.ts';

const fail=():never=>{throw new HttpError(409,'AI_STATE_CHANGED');};
type Body={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};

/** Internal C10 commit. Until a separately enabled reader/restoration gate
 * exists the entry is closed even when a test process asks for the writer.
 * Call only after the store's live lease/receipt/access/global/head fences
 * inside the single publication transaction. Display never enters a SQL
 * parameter. Caller may render the projection only after COMMIT resolves. */
export async function publishRecognitionPlannedObligationLocked(db:PoolClient,options:Readonly<{
 scope:TaskScope;body:Body;expected:Expected;checkpoint:RecognitionCheckpoint|null;recordedAt:string;token:string;
 fingerprint:string;key:Uint8Array;witness:RecognitionPlannedObligationWitness;basis:JsonObject;staged:unknown;deadline:number;
}>){
 if(!recognitionPlannedObligationPublicationReady())return fail();
 const {scope,body,expected,checkpoint,recordedAt,token,fingerprint,key,witness,basis,staged,deadline}=options;
 if(performance.now()>=deadline||!isIssuedRecognitionStaged(staged,witness.frame,'planned_obligation_view')||
  body.id!==witness.frame.requestId||scope.chatId!==body.chatId||scope.chatEpoch!==body.chatEpoch||scope.generation!==body.generation||
  expected.plannedObligationView!==recognitionPlannedObligationIntent||(checkpoint?.head??null)!==expected.checkpointHead||
  (checkpoint?.mac??null)!==expected.checkpointMac||recognitionDigest(basis)!==witness.frame.basisDigest)return fail();
 const inspected=inspectRecognitionPlannedObligationStaging(staged,witness.frame,expected.plannedObligationView,recognitionPlannedObligationPlaceholder);
 if(inspected.status!=='marked_planned_obligation'||!same(inspected.receipt,witness))return fail();
 const fresh=await recheckRecognitionPlannedObligationViewLocked(db,scope,witness,basis,recognitionWorkBudget(deadline,()=>performance.now()));
 if(!fresh?.display.rows.length||!fresh.lineage.edges.length)return fail();
 const noCalls=(await db.query(`SELECT NOT EXISTS(SELECT 1 FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2)
   AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2)
   AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2) AS clean`,[scope.ownerId,body.id])).rows[0];
 if(noCalls?.clean!==true||!await lockRecognitionPlannedObligationEdgeSources(db,scope.ownerId,fresh.lineage.edges)||
  performance.now()>=deadline)return fail();
 const answer={registryVersion,mode:'deterministic' as const,text:recognitionPlannedObligationPlaceholder,
  generation:scope.generation,revision:expected.dataRevision,computedAt:recordedAt};
 await db.query('INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,context,request) VALUES($1,$2,$3,$4,$5,NULL,$6)',
  [scope.ownerId,body.id,scope.chatId,body.text,JSON.stringify(answer),JSON.stringify(body)]);
 const edges=fresh.lineage.edges;
 const inserted=await db.query(`INSERT INTO finance.analyzer_obligation_dependency(user_id,message_id,generation,obligation_id,obligation_revision,role)
   SELECT $1,$2,$3,e.id,e.revision,e.role FROM unnest($4::uuid[],$5::bigint[],$6::text[]) AS e(id,revision,role)`,
  [scope.ownerId,body.id,scope.generation,edges.map(e=>e.id),edges.map(e=>e.revision),edges.map(e=>e.role)]);
 if(inserted.rowCount!==edges.length)return fail();
 const stored=await readRecognitionPlannedObligationEdgesLocked(db,scope.ownerId,body.id,scope.generation);
 const dependencies=stored&&plannedRecognitionObligationDependencyEvidence(stored);
 if(!dependencies||!same(dependencies.plannedObligations.edges,edges))return fail();
 const reply:NextRecognitionPublicationReply={id:body.id,answer,quota:await analyzerQuota(db,scope.ownerId,true),result:{
  version:recognitionCheckpointVersion,status:'planless',planDigest:null,replayed:false,asOfRevision:expected.dataRevision,historical:false,understandingCalls:0}};
 const result={reply,staged},publication=prepareRecognitionPublication({requestId:body.id,requestFingerprint:fingerprint,
  sourceDigest:witness.frame.sourceDigest,scope,basisDigest:witness.frame.basisDigest,planDigest:null,
  resultDigest:recognitionDigest(result),dependencyDigest:recognitionDigest(dependencies)},key);
 const head:RecognitionCheckpoint={version:recognitionCheckpointVersion,head:body.id,mac:publication.mac};
 const receipt={fingerprint,calls:[],result,conversation:{checkpoint:head,publication}};
 checkedAssistantReceipt({version:assistantWorkflowVersion,receipt},fingerprint);
 const saved=await db.query('UPDATE finance.assistant_run SET receipt=$3 WHERE user_id=$1 AND request_id=$2',
  [scope.ownerId,body.id,JSON.stringify(receipt)]);
 if(saved.rowCount!==1)return fail();
 const moved=checkpoint?await db.query(`UPDATE finance.assistant_conversation SET conversation=$5
  WHERE user_id=$1 AND chat_id=$2 AND chat_epoch=$3 AND generation=$4 AND conversation=$6`,
  [scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,JSON.stringify(head),JSON.stringify(checkpoint)]):
  await db.query(`INSERT INTO finance.assistant_conversation(user_id,chat_id,chat_epoch,generation,conversation)
   VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,JSON.stringify(head)]);
 if(moved.rowCount!==1)return fail();
 const done=await db.query(`UPDATE finance.analyzer_task_request SET state='completed',reply=$3,execution_token=NULL,execution_until=NULL
   WHERE (user_id,id,chat_id,chat_epoch,generation)=($1,$2,$5,$6,$7)
    AND state='pending' AND execution_token=$4 AND execution_until>clock_timestamp()`,
  [scope.ownerId,body.id,JSON.stringify(reply),token,scope.chatId,scope.chatEpoch,scope.generation]);
 if(done.rowCount!==1||performance.now()>=deadline)return fail();
 await db.query('UPDATE finance.analyzer_chat SET modified_at=clock_timestamp() WHERE user_id=$1 AND id=$2',[scope.ownerId,scope.chatId]);
 return {reply,display:fresh.display,checkpoint:head};
}
