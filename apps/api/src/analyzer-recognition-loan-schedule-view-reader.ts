import type { PoolClient } from 'pg';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { analyzerCycle } from './analyzer.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { proveRecognitionLoanScheduleViewSource } from './analyzer-recognition-loan-schedule-view-source.ts';
import { prepareRecognitionLoanScheduleView } from './analyzer-recognition-loan-schedule-view.ts';
import { recognitionPublicationReader } from './analyzer-recognition-publication-reader.ts';
import { isRecognitionCheckpoint } from './analyzer-recognition-read-contract.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import { HttpError } from './types.ts';

/** Locked, current, owner-only read port. The caller must be in the same
 * authorized transaction holding the access/workspace and chat advisory locks
 * and must own the live extraction/basis. Never call with a historical scope
 * or configure as a generic HTTP endpoint for client-supplied basis/text. */
export async function readCurrentRecognitionLoanScheduleViewLocked(
 db:PoolClient,scope:Parameters<typeof recognitionPublicationReader>[0],key:Uint8Array,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,
){
 if(scope.ownerId!==basis.ownerId||scope.chatId!==basis.chatId||scope.chatEpoch!==basis.chatEpoch||
  scope.generation!==basis.generation)return null;
 const proof=proveRecognitionLoanScheduleViewSource(source,basis,budget);
 if(proof.status!=='candidate')return null;
 const state=(await db.query(`SELECT c.conversation, ch.epoch, ch.erasure_revision::text AS "erasureRevision",
  w.generation,w.revision::text AS "dataRevision",s.epoch::text AS "accessRevision",p.timezone
  FROM finance.assistant_conversation c JOIN finance.analyzer_chat ch ON (ch.user_id,ch.id)=(c.user_id,c.chat_id)
  JOIN finance.workspace w ON w.user_id=c.user_id JOIN finance.assistant_profile p ON p.user_id=c.user_id
  JOIN identity.security_state s ON s.user_id=c.user_id AND s.status='active'
  WHERE c.user_id=$1 AND c.chat_id=$2 AND c.chat_epoch=ch.epoch AND c.generation=w.generation
  AND current_setting('app.user_id',true)=c.user_id FOR SHARE OF c,ch,w,p,s`,[scope.ownerId,scope.chatId])).rows[0];
 const pin=state?.conversation;
 if(!isRecognitionCheckpoint(pin)||pin.head!==basis.checkpointHead||pin.mac!==basis.checkpointMac||
  state.epoch!==scope.chatEpoch||state.generation!==scope.generation||state.erasureRevision!==basis.erasureRevision||
  state.dataRevision!==basis.dataRevision||state.accessRevision!==basis.accessRevision||state.timezone!==basis.timezone)return null;
 const reader=recognitionPublicationReader(scope,key);
 try{
  const verified=await reader.readPublicationHead(db,pin,true);
  if(!verified)return null;
  await reader.guardGlobal(db,verified.expected,verified.inputGlobal);
  const cycle=await analyzerCycle(db,scope.ownerId);
  if(!cycle||cycle.startExact!==basis.periodStart||cycle.anchorExact!==basis.anchorAt)return null;
  return prepareRecognitionLoanScheduleView(source,basis,pin,verified,budget,proof.candidate);
 }catch(e){if(e instanceof HttpError&&e.status===409)return null;throw e;}
}
