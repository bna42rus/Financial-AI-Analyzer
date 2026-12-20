import {recognitionHasNoCommercialRows as recognitionExpenseLoanHasNoCommercialRows} from './analyzer-recognition-commercial-guard.ts';
import {purchaseAmountAdapterVersion,expenseCategoryAdapterVersion,recurringHistoryAdapterVersion} from './analyzer-recognition-read-contract.ts';
import type { PoolClient } from 'pg';
import { uuid } from '../../../packages/finance-core/src/model.ts';
import { stableJSON } from './finance-history.ts';
import { createHash,createHmac,timingSafeEqual } from 'node:crypto';
import { recognitionDigest } from './analyzer-recognition-wire.ts';

import { recognitionExpenseCalculation,recognitionExpenseLoanWindowVersion,
  recognitionExpensePercentageWindowVersion } from './analyzer-recognition-exact-expense-calculation.ts';
import type { RecognitionExpenseCalculationWindowVersion } from './analyzer-recognition-exact-expense-calculation.ts';
export { recognitionExpenseLoanWindowVersion };
export const recognitionExpenseFixtureVersion=(fixture:RecognitionExpenseLoanFixture|undefined):RecognitionExpenseCalculationWindowVersion=>
  recognitionExpenseCalculation(fixture?.calculation??'loan').windowVersion;
export type RecognitionExpenseLoanFixture = Readonly<{
  ownerId:string; chatId:string; chatEpoch:string; generation:string; requestId:string; sourceDigest:string; calculation?:'percentage';
}>;
const uuidValue=(v:unknown):v is string=>{
  try{return typeof v==='string'&&v.length===36&&uuid(v)===v;}catch{return false;}
};
export function recognitionExpenseLoanFixtureScope(raw:unknown,allowPercentage=false):RecognitionExpenseLoanFixture|null{
  if(!raw||typeof raw!=='object'||Object.getPrototypeOf(raw)!==Object.prototype)return null;
  const keys=['ownerId','chatId','chatEpoch','generation','requestId','sourceDigest'];
  const hasCalculation=Object.hasOwn(raw,'calculation');
  if(hasCalculation&&!allowPercentage)return null;
  if(hasCalculation)keys.push('calculation');
  if(Reflect.ownKeys(raw).length!==keys.length||!keys.every(k=>{const d=Object.getOwnPropertyDescriptor(raw,k);
    return !!d&&d.enumerable&&Object.hasOwn(d,'value');}))return null;
  const r=raw as Record<string,unknown>;
  if(hasCalculation&&r.calculation!=='percentage')return null;
  return typeof r.ownerId==='string'&&r.ownerId.length>0&&r.ownerId.length<=256&&uuidValue(r.chatId)&&
    uuidValue(r.chatEpoch)&&uuidValue(r.generation)&&uuidValue(r.requestId)&&typeof r.sourceDigest==='string'&&/^[a-f0-9]{64}$/u.test(r.sourceDigest)
    ?Object.freeze({ownerId:r.ownerId,chatId:r.chatId,chatEpoch:r.chatEpoch,generation:r.generation,requestId:r.requestId,sourceDigest:r.sourceDigest,...(hasCalculation?{calculation:'percentage' as const}:{})}):null;
}
export function matchesRecognitionExpenseLoanFixture(fixture:RecognitionExpenseLoanFixture|undefined,
  scope:Pick<RecognitionExpenseLoanFixture,'ownerId'|'chatId'|'chatEpoch'|'generation'>,requestId:string,textDigest:string):boolean{
  return !!fixture&&fixture.requestId===requestId&&fixture.ownerId===scope.ownerId&&fixture.chatId===scope.chatId&&
    fixture.chatEpoch===scope.chatEpoch&&fixture.generation===scope.generation&&fixture.sourceDigest===textDigest;
}
export {recognitionExpenseLoanHasNoCommercialRows};
/** Expired synthetic claims never take over. Caller already owns the chat
 * and request rows under the normal locks. Don't delete any accounting or
 * reuse an ambiguous/corrupt journal, result or prior focus. */
export async function cancelInactiveRecognitionExpenseLoan(db:PoolClient,scope:Pick<RecognitionExpenseLoanFixture,
  'ownerId'|'chatId'|'chatEpoch'|'generation'>,row:{id:string;request:unknown},workflow:string,publication:string,
  protocol:string,key:Uint8Array,lane:'expenseLoanFixture'|'purchaseAmountAdapter'|'expenseCategoryAdapter'|'recurringHistoryAdapter'='expenseLoanFixture'):Promise<boolean>{
  const plain=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
  const request=row.request;
  if(!plain(request)||!plain(request.body)||!plain(request.recognition)||!plain(request.binding)||Object.keys(request).length!==4||
    request.version!==workflow||!uuidValue(row.id))return false;
  const body=request.body,wire=request.recognition;
  if(Object.keys(body).length!==6||body.id!==row.id||body.chatId!==scope.chatId||body.chatEpoch!==scope.chatEpoch||
    body.generation!==scope.generation||typeof body.text!=='string'||!body.text.trim()||body.text.length>16384||
    typeof body.globalRevision!=='number'||!Number.isSafeInteger(body.globalRevision)||body.globalRevision<0||
    Object.keys(wire).length!==4||wire.protocol!==protocol||wire.publication!==publication||wire.certificate!==recognitionDigest(null)||
    typeof wire.submitted!=='string'||!/^[a-f0-9]{64}$/u.test(wire.submitted))return false;
  // Every admitted probe preserves the source exactly, hence the original
  // submission MAC is recomputable from the owned saved body on a new ID.
  const mac=createHmac('sha256',key).update('recognition-input/1\0'+stableJSON({userId:scope.ownerId,...body})).digest();
  if(!timingSafeEqual(mac,Buffer.from(wire.submitted,'hex')))return false;
  const fingerprint=createHash('sha256').update(workflow+'\0'+stableJSON(request)).digest('hex');
  const removed=await db.query(`UPDATE finance.analyzer_task_request t SET state='cancelled',execution_token=NULL,execution_until=NULL
   WHERE (t.user_id,t.id,t.chat_id,t.chat_epoch,t.generation)=($1,$2,$3,$4,$5) AND t.state='pending' AND t.reply IS NULL
    AND (t.execution_until IS NULL OR t.execution_until<=clock_timestamp())
    AND (t.expected->>($12::text))=ANY($6::text[]) AND NOT (t.expected ?| $13::text[]) AND t.expected @> '{"recognitionScopeVersion":1,"checkpointHead":null,"checkpointMac":null}'::jsonb
    AND NOT (t.expected ?| array['cashInspectionView','loanScheduleView','plannedObligationView','savingsTargetEdit','clarificationTargetDigest','clarificationProtocol','depositEdit'])
    AND t.request->>'version'=$7 AND t.request->'recognition'->>'publication'=$8 AND t.request->'recognition'->>'certificate'=$11
    AND t.request->'body'->>'id'=t.id::text AND t.request->'body'->>'chatId'=t.chat_id::text AND t.request->'body'->>'chatEpoch'=t.chat_epoch::text
    AND t.request->'body'->>'generation'=t.generation::text AND t.request=$10::jsonb
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE (m.user_id,m.id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM finance.assistant_conversation a WHERE a.user_id=t.user_id AND a.chat_id=t.chat_id
      AND a.conversation->>'head'=t.id::text)
    AND NOT EXISTS(SELECT 1 FROM finance.assistant_run r WHERE (r.user_id,r.request_id)=(t.user_id,t.id)
      AND (r.workflow IS DISTINCT FROM $7 OR r.receipt IS DISTINCT FROM $9::jsonb))
    AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))`,
   [scope.ownerId,row.id,scope.chatId,scope.chatEpoch,scope.generation,lane==='expenseLoanFixture'?[recognitionExpenseLoanWindowVersion,recognitionExpensePercentageWindowVersion]:[lane==='purchaseAmountAdapter'?purchaseAmountAdapterVersion:lane==='expenseCategoryAdapter'?expenseCategoryAdapterVersion:recurringHistoryAdapterVersion],workflow,publication,
    JSON.stringify({fingerprint,calls:[]}),JSON.stringify(row.request),recognitionDigest(null),lane,['expenseLoanFixture','purchaseAmountAdapter','expenseCategoryAdapter','recurringHistoryAdapter'].filter(k=>k!==lane)]);
  return removed.rowCount===1;
}
