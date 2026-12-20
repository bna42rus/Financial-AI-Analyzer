/** A private, computation-bound identity for test-only selection evidence.
 * This module grants no read capability and publishes no raw operation IDs. */
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import { isRecognitionLedgerBank, isRecognitionLedgerSumMetric } from './analyzer-recognition-read-contract.ts';
import type { RecognitionLedgerBank, RecognitionLedgerSumMetric } from './analyzer-recognition-read-contract.ts';
const digest=/^[a-f0-9]{64}$(?![\s\S])/u;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const minor=/^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u;
export type MetricContributorBinding=Readonly<{
 requestId:string; basisDigest:string; planDigest:string; stepId:string; queryDigest:string;
 metric:RecognitionLedgerSumMetric; from:string;through:string; statistic:'sum'|'mean'; sum:string; bankId?:RecognitionLedgerBank;
}>;
const isClosedRange=(b:MetricContributorBinding)=>/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(b.from)&&
 /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(b.through)&&b.from<=b.through;
function canonicalOperationIds(ids:readonly string[]) {
 return Array.isArray(ids)&&ids.length<=1000&&ids.every(id=>typeof id==='string'&&uuid.test(id))&&
   ids.every((id,i)=>i===0||ids[i-1]!<id);
}
export function metricContributorDigest(binding:MetricContributorBinding,operationIds:readonly string[]) {
 if(!uuid.test(binding.requestId)||![binding.basisDigest,binding.planDigest,binding.queryDigest].every(d=>digest.test(d))||
  !binding.stepId||!isClosedRange(binding)||!isRecognitionLedgerSumMetric(binding.metric)||
  binding.bankId!==undefined&&(!isRecognitionLedgerBank(binding.bankId)||binding.statistic!=='sum')||
  !['sum','mean'].includes(binding.statistic)||!minor.test(binding.sum)||!canonicalOperationIds(operationIds))return null;
 const {requestId,basisDigest,planDigest,stepId,queryDigest,metric,from,through,statistic,sum,bankId}=binding;
 return recognitionDigest({version:'cashneuro-metric-contributors/1',requestId,basisDigest,planDigest,stepId,
  queryDigest,metric,from,through,statistic,sum,...(bankId?{bankId}:{}),operationIds:[...operationIds]} satisfies JsonObject);
}

export type RecognitionMetricSelection=Readonly<{
 binding:MetricContributorBinding; operationIds:readonly string[]; digest:string;
}>;
