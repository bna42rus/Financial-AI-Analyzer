import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {bind10AObservation,officialVerdicts,summarize10A} from './check-recognition-10a-evidence.mjs';
import {recognitionDigest} from '../apps/api/src/analyzer-recognition-wire.ts';
import {prepareRecognitionPublication} from '../apps/api/src/analyzer-recognition-publication.ts';

const sha='a'.repeat(64), req='11111111-1111-4111-8111-111111111111', checked='visible_check';
const phaseMs=Object.fromEntries(['extract','projection','provider','validate','context','compile','execute','render','settle'].map(k=>[k,null]));
const trace={requestId:req,path:'local',localProof:true,dispatches:0,modelId:null,delivery:'none',tokenIn:0,tokenOut:0,costRub:'0',durationMs:1,phaseMs,replayOf:null};
const obligation={kind:'migration',caseId:'case',turnId:'migration/case/1',turn:1,fixtureSha:sha,dataset:'standard_ledger',
 text:'Synthetic assertion sample',legacy:{expected:{checks:[{id:checked,path:'answer.value',op:'eq',value:1}]}},
 original:['old:'+checked],criteria:['selection'],probeRequired:true};
const direct={kind:'direct',caseId:'candidate',turnId:'direct/candidate/1',turn:1,original:[],criteria:['outcome','fact:metric','sideEffects']};
function captured(){
 const scope={ownerId:'synthetic-fixture-owner',chatId:'22222222-2222-4222-8222-222222222222',
  chatEpoch:'33333333-3333-4333-8333-333333333333',generation:'44444444-4444-4444-8444-444444444444'};
 const publication=prepareRecognitionPublication({requestId:req,requestFingerprint:sha,sourceDigest:recognitionDigest(obligation.text),
  scope,basisDigest:sha,planDigest:null,resultDigest:sha,dependencyDigest:sha},new Uint8Array(32));
 const row={requestId:req,paidCalls:0},artifacts={
  request:{httpRequestId:req,text:obligation.text,dataset:obligation.dataset,datasetSeal:sha,fixtureSha256:sha,
   actor:scope.ownerId,chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation,
   clock:'2026-12-18T18:00:00Z',timezone:'Europe/Moscow',globalRevision:0},
  stageJournal:{requestState:'completed',observedLane:'local',observedCallReceipts:0,observedReservations:0,
   publication:{...publication},localRouteTrace:trace},
  visibleResponse:{httpStatus:200,body:{id:req,answer:{value:1},result:{replayed:false,planDigest:null,understandingCalls:0}}},
 };
 return {row,artifacts};
}
test('missing observations are NOT_RUN for each case, turn and assertion kind',()=>{
 const r=summarize10A([obligation,direct],new Map(),items=>{assert.deepEqual(items,[]);return [];});
 assert.equal(r.migration.caseStatuses.NOT_RUN,1);assert.equal(r.migration.legacyChecks.NOT_RUN,1);
 assert.equal(r.migration.additionalAssertions.NOT_RUN,10);
 assert.equal(r.direct.assertions.NOT_RUN,12);assert.equal(r.direct.caseStatuses.NOT_RUN,1);assert.equal(r.executionFactsGate.NOT_RUN,2);
 assert.deepEqual(r.primaryParserProbes,{expected:1,NOT_RUN:1});assert.equal(r.admission,'BLOCKED');
});
test('duplicate expected turn or assertion IDs and unexpected observation IDs never enter accounting',()=>{
 assert.throws(()=>summarize10A([obligation,obligation],new Map(),()=>[]),/PUBLIC_10A_DUPLICATE_OBLIGATION/u);
 assert.throws(()=>summarize10A([{...obligation,criteria:['selection','selection']}],new Map(),()=>[]),/PUBLIC_10A_DUPLICATE_OBLIGATION/u);
 assert.throws(()=>summarize10A([obligation],new Map([['unrelated',{}]]),()=>[]),/PUBLIC_10A_UNKNOWN_OBSERVATION/u);
});
test('a persisted receipt with correct visible check and genuine route still does not grade the case',()=>{
 const {row,artifacts}=captured(), b=bind10AObservation(obligation,row,artifacts,sha);
 const r=summarize10A([obligation],new Map([[obligation.turnId,{...b,responseRef:sha,traceRef:sha}]]),items=>{
  assert.equal(items.length,1);assert.deepEqual(items[0].expected,['old:'+checked,'selection']);
  assert.equal(items[0].assertions.find(x=>x.id==='selection').status,'NOT_RUN');
  return ['NOT_RUN']; // Exercise report plumbing separately from the pinned Python contract.
 });
 assert.equal(r.migration.legacyChecks.PASS,1);assert.equal(r.migration.additionalAssertions.PASS,1);
 assert.equal(r.migration.caseStatuses.NOT_RUN,1);
});
test('a pinned execution-facts grade has separate counts and does not complete an unproved case',()=>{
 const {row,artifacts}=captured(), b=bind10AObservation(obligation,row,artifacts,sha);
 const r=summarize10A([obligation],new Map([[obligation.turnId,{...b,responseRef:sha,traceRef:sha,
  assertionGrades:{execution_facts:{status:'PASS',evidenceRef:sha}}}]]),items=>{
  assert.deepEqual(items[0].assertions.find(x=>x.id==='execution_facts'),{id:'execution_facts',status:'PASS',evidenceRef:sha});
  assert.equal(items[0].assertions.find(x=>x.id==='intent_roles').status,'NOT_RUN');
  return ['NOT_RUN'];
 });
 assert.equal(r.executionFactsGate.PASS,1);assert.equal(r.migration.caseStatuses.NOT_RUN,1);
});
test('exact observed legacy assertion failure stays FAIL without any routing artifact',()=>{
 const r=summarize10A([obligation],new Map([[obligation.turnId,{response:{answer:{value:2}},responseRef:sha}]]),()=>[]);
 assert.equal(r.migration.legacyChecks.FAIL,1);assert.equal(r.migration.caseStatuses.FAIL,1);
});
test('capture rejects substituted fixture, source, committed id, receipt version and forced probe',()=>{
 for(const mutate of [
  a=>{a.request.fixtureSha256='b'.repeat(64);},a=>{a.request.datasetSeal='b'.repeat(64);},
  a=>{a.request.text+='x';},a=>{a.stageJournal.requestState='pending';},
  a=>{delete a.request.chatEpoch;},a=>{a.request.generation='55555555-5555-4555-8555-555555555555';},
  a=>{a.request.actor='other-synthetic-user';},a=>{delete a.request.clock;},
  a=>{a.stageJournal.publication.version='cashneuro-recognition-publication/2';},
  a=>{a.stageJournal.observedLane='synthetic_parser';},a=>{a.visibleResponse.body.result.replayed=true;},
  a=>{a.routing={...trace,path:'replay'};},
 ]){
  const {row,artifacts}=captured();mutate(artifacts);
  assert.throws(()=>bind10AObservation(obligation,row,artifacts,sha),/PUBLIC_10A_/u);
 }
});
test('validator cannot be replaced with a self-approving program',()=>{
 assert.throws(()=>officialVerdicts('print("PASS")',[],null),/PUBLIC_10A_DIGEST_MISMATCH/u);
});
const packageDir=process.env.CASHNEURO_PUBLIC_10A_PACKAGE;
if(packageDir)test('exact public 10A inventory and unchanged Python validator reject duplicate grades',()=>{
 const source=readFileSync(packageDir+'/reference/acceptance_contract.py','utf8');
 const gateIds=['intent_roles','source_completeness','semantic_schema','scope_context','plan_types_graph',
  'execution_facts','presentation','side_effects','route_receipt'];
 const assertions=[...gateIds,'selection'].map(id=>({id,status:'NOT_RUN',evidenceRef:'NOT_RUN'}));
 assert.deepEqual(officialVerdicts(source,[{expected:['selection'],assertions,trace}],null),['NOT_RUN']);
 assert.throws(()=>officialVerdicts(source,[{expected:['selection'],assertions:[...assertions,assertions[0]],trace}],null),/PUBLIC_10A_REFERENCE_FAILED/u);
 assert.throws(()=>officialVerdicts(source,[{expected:['selection'],assertions,trace:{...trace,dispatches:2}}],null),/PUBLIC_10A_REFERENCE_FAILED/u);
 const tool=new URL('./check-recognition-10a-evidence.mjs',import.meta.url);
 const r=JSON.parse(execFileSync(process.execPath,['--import','tsx',tool.pathname,'--inventory',packageDir],{encoding:'utf8'}));
 assert.equal(r.migration.cases,1479);assert.equal(r.migration.turns,2220);assert.equal(r.migration.legacyChecks.NOT_RUN,18974);
 assert.equal(r.direct.cases,180);assert.equal(r.direct.turns,360);assert.equal(r.primaryParserProbes.NOT_RUN,61);
 assert.equal(r.executionFactsGate.NOT_RUN,2580);
});
