import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,recognitionCheckpointVersion,recognitionPercentageEditVersion,recognitionPercentageHistoryVersion} from '../src/analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
type Scope=Readonly<{ownerId:string;chatId:string;chatEpoch:string;generation:string}>;
type Capture=Awaited<ReturnType<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>>;
const denied=():never=>{throw Error('DIALOGUE_HEAD_UNVERIFIED');};
export async function readCandidateDialogueHead(db:PoolClient,scope:Scope){
 const found=await db.query<{conversation:unknown}>(`SELECT a.conversation FROM finance.assistant_conversation a
  JOIN finance.analyzer_chat c ON c.user_id=a.user_id AND c.id=a.chat_id AND c.epoch=a.chat_epoch
  JOIN finance.workspace w ON w.user_id=a.user_id AND w.generation=a.generation
  WHERE a.user_id=$1 AND a.chat_id=$2 AND a.chat_epoch=$3 AND a.generation=$4 FOR SHARE OF a,c,w`,
  [scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation]);
 if(found.rowCount===0)return null;
 const raw=found.rows[0]?.conversation;
 if(found.rowCount!==1||!isRecognitionCheckpoint(raw))return denied();
 return raw;
}
export type CandidateDialogueHead=Readonly<{head:RecognitionCheckpoint;prior:'FIRST_TURN'|'SAME_CHAT_WITHOUT_BOUND_PARENT'|'PREVIOUS_SIGNED_HEAD_BOUND'}>;
export async function guardPublicCandidateSignedHead(db:PoolClient,scope:Scope,key:Uint8Array,observation:Capture,previous:RecognitionCheckpoint|null):Promise<CandidateDialogueHead>{
 const {request,visibleResponse:{body},stageJournal:j}=observation.evidence;
 if(request.actor!==scope.ownerId||request.chatId!==scope.chatId||request.chatEpoch!==scope.chatEpoch||request.generation!==scope.generation||
  body.id!==observation.requestId||request.httpRequestId!==observation.requestId||j.observedLane!=='local'||!j.localRouteTrace||
  j.observedCallReceipts||j.observedReservations||observation.paidCalls||body.result.replayed||body.result.understandingCalls!==0)return denied();
 const head={version:recognitionCheckpointVersion,head:observation.requestId,mac:j.publication.mac} as const;
 if(!isRecognitionCheckpoint(head)||!same(await readCandidateDialogueHead(db,scope),head))return denied();
 // Same no-model scope as the candidate server. This is observation of
 // the specific signed child, not authorization for the request to run.
 const reader=recognitionPublicationReader(scope,key,undefined,undefined,undefined,false,false,false,undefined,undefined,true);
 const row=await reader.readPublicationHead(db,head);
 if(!row||!same(row.stored.reply,body)||row.recordedSourceDigest!==recognitionDigest(request.text)||
  row.recordedSourceDigest!==j.publication.sourceDigest||row.recordedBasisDigest!==j.publication.basisDigest)return denied();
 if(row.expected.depositEdit&&(
   (row.expected.depositEdit!==recognitionPercentageEditVersion&&row.expected.depositEdit!==recognitionPercentageHistoryVersion)||
   !await reader.exactNativeEditPredecessorLive(db,row)))return denied();
 await reader.guardGlobal(db,row.expected,row.inputGlobal);
 const {checkpointHead,checkpointMac}=row.expected;
 const prior=!checkpointHead&&!checkpointMac?previous?'SAME_CHAT_WITHOUT_BOUND_PARENT':'FIRST_TURN':
  previous&&checkpointHead===previous.head&&checkpointMac===previous.mac?'PREVIOUS_SIGNED_HEAD_BOUND':null;
 if(!prior)return denied();
 return {head,prior};
}
