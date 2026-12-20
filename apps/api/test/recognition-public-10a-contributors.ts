/** Offline verifier for grading only the original whole-query selection.
 * Inputs 'verified' must first be bound to the exact persisted, HMAC-signed
 * answer by the existing isolated HTTP collector; this is not that collector. */
import { createHash } from 'node:crypto';
import { parseAcceptanceSeal, sealDataSet } from '../src/analyzer-acceptance-seal.ts';
import type {SealedDataSet} from '../src/analyzer-acceptance-seal.ts';
import { stableJSON } from '../src/finance-history.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import { metricContributorDigest } from '../src/analyzer-recognition-metric-selection.ts';
import type { MetricContributorBinding } from '../src/analyzer-recognition-metric-selection.ts';

const digest=/^[a-f0-9]{64}$(?![\s\S])/u;

export function exactSealedSelection(
 verified:MetricContributorBinding&{actor:string;generation:string;revision:string;datasetSealSha256:string;contributorDigest:string;count:number},
 observed:readonly string[],rawSeal:unknown,expected:readonly number[],dataset:SealedDataSet,
):'PASS'|'FAIL'|'NOT_RUN'{
 // No evidence, unsupported or forged evidence is not an observed selection
 // failure and must never manufacture coverage.
 if(!Array.isArray(expected)||!expected.every(x=>Number.isSafeInteger(x)&&x>=1&&x<=20)||
  new Set(expected).size!==expected.length||!digest.test(verified.contributorDigest)||
  !Array.isArray(observed)||observed.length!==verified.count||metricContributorDigest(verified,observed)!==verified.contributorDigest)return 'NOT_RUN';
 try{
  const seal=parseAcceptanceSeal(rawSeal);
  if(sealDataSet(seal)!==dataset||expected.some(x=>x>seal.labels.length)||verified.actor!==seal.userId||verified.generation!==seal.generation||
   verified.revision!==seal.revision||verified.datasetSealSha256!==createHash('sha256').update(stableJSON(seal)).digest('hex'))
    return 'NOT_RUN';
  const labels=new Map(seal.labels.map((id,i)=>[id,i+1]));
  const actual=observed.map(id=>labels.get(id));
  if(actual.some(x=>x===undefined))return 'NOT_RUN';
  const want=new Set(expected);
  return actual.length===want.size&&actual.every(x=>want.has(x!))?'PASS':'FAIL';
 }catch{return 'NOT_RUN';}
}


const record=(x:unknown):x is JsonObject=>!!x&&typeof x==='object'&&!Array.isArray(x);
/** Pure post-run check: match private witnesses to the exact original
 * assertion, sealed ordinal inventory, HTTP answer and signed C10 result. */
export function gradeSealedSelection(
 expected:readonly number[], artifact:unknown, rawExecution:unknown, publication:JsonObject,
 response:JsonObject, request:JsonObject, datasetSealSha256:string, stageOutcomes:unknown,dataset:SealedDataSet,
):'PASS'|'FAIL'|'NOT_RUN'{
 try{
  if(!record(artifact)||!record(artifact.selection)||!record(artifact.selection.binding)||!Array.isArray(artifact.selection.operationIds)||
   typeof artifact.selection.digest!=='string'||!record(rawExecution)||!Array.isArray(rawExecution.outputs)||
   rawExecution.outputs.length!==1||!record(rawExecution.outputs[0])||!Array.isArray(rawExecution.outputs[0].outputs)||
   rawExecution.outputs[0].outputs.length!==1||!record(response.answer)||!record(response.result)||
   (rawExecution.status!=='ok'&&rawExecution.status!=='partial')||response.result.status!==rawExecution.status||
   !record(response.answer.query)||!record(response.answer.analysis)||
   !Array.isArray(stageOutcomes)||typeof request.actor!=='string'||typeof request.generation!=='string'||
   typeof response.result.asOfRevision!=='string'||typeof publication.planDigest!=='string')return 'NOT_RUN';
  const root=rawExecution.outputs[0], row=(root.outputs as JsonObject[])[0];
  const q=response.answer.query,a=response.answer.analysis,filter=q.filter;
  if(!record(filter))return 'NOT_RUN';
  const b=artifact.selection.binding as unknown as MetricContributorBinding;
  if(!record(row)||!record(row.fact)||!record(row.fact.provenance)||root.status!==rawExecution.status||
   (row.key!=='report.total'&&row.key!=='result.display')||
   row.fact.quality!==(rawExecution.status==='ok'?'exact':'partial')||row.fact.provenance.owner!=='ledger'||
   row.fact.provenance.source!=='workspace_ledger'||row.fact.provenance.unit!=='RUB'||
   row.fact.provenance.metricContributorsDigest!==artifact.selection.digest||
   row.fact.provenance.stepId!==root.id||row.fact.provenance.queryDigest!==b.queryDigest||
   row.fact.provenance.planDigest!==publication.planDigest||row.fact.provenance.basisDigest!==publication.basisDigest||
   row.fact.provenance.metric!==b.metric||b.requestId!==request.httpRequestId||
   b.basisDigest!==publication.basisDigest||b.planDigest!==publication.planDigest||b.stepId!==root.id||
   q.metric!==b.metric||q.grouping!=='none'||q.comparison!=='none'||filter.from!==b.from||filter.through!==b.through||
   a.statistic!==b.statistic||a.sum!==b.sum||typeof a.count!=='number'||!Number.isSafeInteger(a.count)||
   !isScope(b,row.key,row.fact.provenance,a,row.fact)||
   recognitionDigest(q)!==b.queryDigest||
   recognitionDigest({reply:response,staged:{outcomes:stageOutcomes,execution:rawExecution,
    planDigest:publication.planDigest}} as JsonObject)!==publication.resultDigest)return 'NOT_RUN';
  return exactSealedSelection({...b,actor:request.actor,generation:request.generation,revision:response.result.asOfRevision,
   datasetSealSha256,contributorDigest:artifact.selection.digest,count:a.count},
   artifact.selection.operationIds as string[],artifact.seal,expected,dataset);
 }catch{return 'NOT_RUN';}
}

function isScope(binding:MetricContributorBinding,output:unknown,provenance:JsonObject,analysis:JsonObject,fact:JsonObject){
 if(binding.statistic==='sum')return output==='report.total'&&provenance.flow==='period_total'&&fact.type==='money'&&fact.value===binding.sum;
 return binding.statistic==='mean'&&output==='result.display'&&provenance.flow==='daily_rate'&&
  provenance.locator==='ledger_calendar_daily_mean'&&analysis.analysisMode==='calendar_daily_mean'&&
  fact.type==='display_result'&&fact.referenceEligible===false;
}
