/** Test operator only. A proved clarification lets the driver send the next
 * frozen utterance. It is not a local computation, Plan, T8 or terminal pass. */
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionCheckpointVersion,isRecognitionCheckpoint,loanTermsGapVersion,loanTwoConfirmationsVersion} from '../src/analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {loanTwoConfirmationsNotice} from '../src/analyzer-recognition-loan-two-confirmations.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {loanGapInformationNotice} from '../src/analyzer-recognition-loan-terms-information.ts';
type Capture=Awaited<ReturnType<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>>;
type Scope=Readonly<{ownerId:string;chatId:string;chatEpoch:string;generation:string}>;
export type ObservedQuestion=Readonly<{scope:Scope;globalRevision:number;checkpoint:RecognitionCheckpoint;sourceDigest:string;targetDigest:string}>;
const denied=():never=>{throw Error('PUBLIC_10A_CLARIFICATION_UNVERIFIED');};
export function possiblePublic10aClarification(c:Capture){
 const a=c.evidence.visibleResponse.body.answer;
 return a.mode==='clarification'&&(a.notice?.code==='ANALYZER_LOAN_TERMS_REQUIRED'||
  a.notice?.code==='ANALYZER_LOAN_CURRENCY_REQUIRED'||a.notice?.code===loanGapInformationNotice||a.notice?.code===loanTwoConfirmationsNotice);
}
export async function inspectPublic10aClarification(db:PoolClient,key:Uint8Array,c:Capture,previous:ObservedQuestion|null){
 if(!possiblePublic10aClarification(c))return null;
 const {request:r,visibleResponse:{body},stageJournal:j}=c.evidence;
 if(r.actor!==c.evidence.effects.scope.actor||c.requestId!==r.httpRequestId||body.id!==c.requestId||c.paidCalls||
  c.financialBeforeHash!==c.financialAfterHash||c.evidence.effects.beforeHash!==c.financialBeforeHash||
  c.evidence.effects.afterHash!==c.financialAfterHash||j.observedLane!=='local'||j.requestState!=='completed'||
  j.observedCallReceipts||j.observedReservations||j.localRouteTrace||j.verifiedSavedView||c.evidence.execution||c.evidence.plan||
  body.result.understandingCalls!==0||body.result.replayed!==false||body.result.status!=='planless'||body.result.planDigest!==null||
  body.answer.calculation||body.answer.report||body.answer.proposal||j.publication.sourceDigest!==recognitionDigest(r.text))return denied();
 const scope={ownerId:r.actor,chatId:r.chatId,chatEpoch:r.chatEpoch,generation:r.generation};
 const pin={version:recognitionCheckpointVersion,head:c.requestId,mac:j.publication.mac} as const;
 if(!isRecognitionCheckpoint(pin))return denied();
 const hit=await db.query(`SELECT a.conversation FROM finance.assistant_conversation a JOIN finance.analyzer_chat c
 ON c.user_id=a.user_id AND c.id=a.chat_id AND c.epoch=a.chat_epoch JOIN identity.security_state s ON s.user_id=c.user_id
 JOIN finance.workspace w ON w.user_id=c.user_id AND w.generation=a.generation JOIN finance.assistant_profile p ON p.user_id=c.user_id
 JOIN finance.analyzer_task_request t ON t.user_id=a.user_id AND t.id=$5 AND t.chat_id=a.chat_id AND t.generation=a.generation AND t.chat_epoch=a.chat_epoch
 WHERE a.user_id=$1 AND a.chat_id=$2 AND a.chat_epoch=$3 AND a.generation=$4
 AND t.expected->>'accessRevision'=s.epoch::text AND t.expected->>'erasureRevision'=c.erasure_revision::text
 AND t.expected->>'dataRevision'=w.revision::text AND t.expected->>'timezone'=p.timezone AND t.expected->>'globalRevision'=$6 FOR SHARE OF a,c,s,w,p`,
 [r.actor,r.chatId,r.chatEpoch,r.generation,c.requestId,String(r.globalRevision)]);
 if(hit.rowCount!==1||!isRecognitionCheckpoint(hit.rows[0].conversation))return denied();
 const active=hit.rows[0].conversation;
 const reader=recognitionPublicationReader(scope,key,undefined,undefined,undefined,false,true);
 const child=await reader.readPublicationHead(db,pin);
 const expectedVersion=body.answer.notice?.code===loanTwoConfirmationsNotice?loanTwoConfirmationsVersion:loanTermsGapVersion;
 if(!child||child.expected.loanTermsVersion!==expectedVersion||child.hasDependencies||
  child.recordedSourceDigest!==j.publication.sourceDigest||child.recordedBasisDigest!==j.publication.basisDigest||
  !same(child.stored.reply,body)||child.stored.staged.execution!==null||child.stored.staged.planDigest!==null||
  !same(child.stored.staged.outcomes,j.outcomes))return denied();
 await reader.guardGlobal(db,child.expected,child.inputGlobal);
 if(body.answer.notice?.code!=='ANALYZER_LOAN_CURRENCY_REQUIRED'&&body.answer.notice?.code!==loanGapInformationNotice){
  const target=reader.loanTermsParent(child);
  if(previous||!target||!same(active,pin)||!same(target.checkpoint,pin))return denied();
  return {scope,globalRevision:r.globalRevision,checkpoint:pin,sourceDigest:child.recordedSourceDigest,targetDigest:target.digest};
 }
 if(!previous||!same(previous.scope,scope)||previous.globalRevision!==r.globalRevision||
  !same(previous.checkpoint,active)||child.expected.loanTermsTargetDigest!==previous.targetDigest||
  child.expected.checkpointHead!==active.head||child.expected.checkpointMac!==active.mac||active.head===pin.head||
  !await reader.loanTermsPredecessorLive(db,child))return denied();
 const origin=await reader.readPublicationHead(db,active);
 if(!origin||origin.recordedSourceDigest!==previous.sourceDigest)return denied();
 // A currency prompt or explanation of the actual open fields does not consume or replace the original question.
 return previous;
}
