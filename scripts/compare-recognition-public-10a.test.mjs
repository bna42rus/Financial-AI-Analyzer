import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {chmodSync,mkdirSync,mkdtempSync,renameSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {comparePublic10aDiagnostics,parsePublic10aCompareArgs,readPublic10aComparisonSnapshot} from './compare-recognition-public-10a.mjs';
import {preparePlan} from './plan-recognition-public-10a.mjs';
import {parsePublic10aTriageArguments,triagePublic10aDiagnostics,public10aHistoricalTriageKind,public10aAssertionDomain} from './triage-recognition-public-10a.mjs';
import {validPublic10aGapResult} from './recognition-public-10a-gap-contract.mjs';
import {public10aReadiness} from './recognition-public-10a-readiness.mjs';
import {withLocal10aIndexLock} from './recognition-public-10a-local-index.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
const digest=x=>hash(JSON.stringify(x));
const receiptDigest=x=>hash(JSON.stringify(x,null,2)+'\n');
const oldTarget={sha:'a'.repeat(40),tree:'b'.repeat(40)},newTarget={sha:'c'.repeat(40),tree:'d'.repeat(40)};
const local='LOCAL_HTTP_PG_ELIGIBLE',held='CANDIDATE_DRIVER_NOT_AVAILABLE',fresh='CANDIDATE_FRESH_TOPIC_PERCENT_HTTP_DIAGNOSTIC_ONLY';
const closed='NOT_ACCESSED_SEPARATE_OPERATOR_ONLY';
const keys=['approvedSha256','migrationSha256','candidatesSha256','candidateDatasetsSha256','candidateFactMapSha256',
 'originalValidatorSha256','stage9SemanticSha256','stage9PlanSha256'];
const sources=Object.fromEntries(keys.map((k,i)=>[k,String(i+1).repeat(64)]));
const runtimePins=Object.fromEntries(['registryHash','semanticHash','planHash','promptHash'].map((k,i)=>[k,String(i).repeat(64)]));
const fixture='9'.repeat(64),checkId='metric-1';
const migration=(id,capability,turns=1,lane=local)=>({id,capability,turns,lane,dataset:'standard_ledger',links:['N19'],oldChecks:turns,probes:0,source:fixture});
const candidate=(id,lane)=>({id,capability:'candidate-family-7',turns:1,lane,dataset:'candidate-1',kind:'cases',links:[],oldChecks:0,probes:0,source:sources.candidatesSha256});
const reference={sources,obligations:{activeTaskSlots:1,activeTasks:1,historicalDialogueObligations:0},
 rows:[candidate('CAN-O07-06-1',fresh),candidate('CAN-O07-06-2',fresh),candidate('CAN-O07-05-1',held),
  migration('ledger/dialogue','ledger-detail',2),migration('ledger/short','ledger-detail'),migration('balances/first','balances'),
  migration('special/tool','special',1,'SPECIAL_EXECUTION_NOT_SUPPORTED')],
 details:new Map()};
for(const r of reference.rows)if(!r.kind)for(let turn=1;turn<=r.turns;turn++)reference.details.set(JSON.stringify([r.id,turn]),{
 fixtureSha256:fixture,legacyStatus:'completed',checks:[{id:checkId,path:'answer.value',op:'eq'}],
});

const noProof={outcome:'BLOCKED',reason:'NO_VERIFIED_LOCAL_ROUTE'},unavailable={outcome:'BLOCKED',reason:'HTTP_UNAVAILABLE'};
const good={outcome:'CAPTURED_NOT_GRADED',route:'local',oldChecks:1,failed:[]};
const bad={outcome:'LEGACY_ASSERTIONS_FAIL',route:'local',oldChecks:1,failed:['old:'+checkId]};
const blockedGate=()=>({PASS:0,FAIL:0,BLOCKED:0,NEEDS_REVIEW:0});
function mockReceipt(b, scope, statusByCase={}){
 const outcomes=b.caseIds.flatMap((id,i)=>Array.from({length:b.turnsByCase[i]},(_,n)=>({caseId:id,turn:n+1,
  ...structuredClone(statusByCase[id]?.[n]??unavailable)})));
 const observed=outcomes.filter(o=>!['HTTP_UNAVAILABLE','PRIOR_TURN_UNAVAILABLE'].includes(o.reason)).length;
 const passed=outcomes.reduce((n,o)=>n+(o.oldChecks??0)-(o.failed?.length??0),0),failed=outcomes.reduce((n,o)=>n+(o.failed?.length??0),0);
 return {version:'cashneuro-public-10a-batch-observation/1',target:scope.target,planSha256:scope.planSha256,batch:b.id,dataset:b.dataset,
  admission:'BLOCKED',status:'OBSERVED_NOT_ACCEPTED',paidCalls:0,report:{
   version:'cashneuro-public-10a-operator/1',admission:'BLOCKED',paidCalls:0,runtime:{
    version:'cashneuro-public-10a-runtime/1',dataset:{kind:b.dataset},target:{...scope.target,...runtimePins},admission:'BLOCKED',paidCalls:0,
    observedTurns:observed,localRouteTurns:outcomes.filter(o=>o.route==='local').length,outcomes,
   },joined:{version:'cashneuro-public-10a-joined-evidence/1',...scope.target,...runtimePins,measurement:'OFFLINE_ONLY',admission:'BLOCKED',
    sources:{migration:sources.migrationSha256,candidates:sources.candidatesSha256,referenceValidator:sources.originalValidatorSha256,
     stage9Schemas:{semantic:sources.stage9SemanticSha256,plan:sources.stage9PlanSha256}},
    migration:{observedTurns:observed,legacyChecks:{PASS:passed,FAIL:failed}},structuralGates:{semantic_schema:blockedGate(),plan_types_graph:blockedGate()},
    executionFactsGate:blockedGate(),sideEffectsGate:blockedGate(),presentationGate:blockedGate()},
  }};
}
function snapshot(target,newer,chosen,states){
 const rows=reference.rows.map(r=>!newer&&r.lane===fresh?{...r,lane:held}:r);
 const plan=structuredClone(preparePlan({...reference,rows},target)),planSha256=digest(plan),scope={target,planSha256};
 const ready=public10aReadiness(plan,planSha256,reference.details);
 const eligible=plan.batches.filter(b=>b.lane===local),receipts=[],indexRows=[];
 for(const b of eligible.filter(b=>chosen.includes(b.capability))){
  const receipt=mockReceipt(b,scope,states),sha256=receiptDigest(receipt);
  receipts.push({receipt,filename:b.id+'.json',sha256});ready.addHttp(receipt,b,sha256);
  const {runtime,joined}=receipt.report;
  indexRows.push({batch:b.id,dataset:b.dataset,plannedTurns:b.turns,observedTurns:runtime.observedTurns,legacyChecks:joined.migration.legacyChecks,sha256});
 }
 const observedPublicTurns=indexRows.reduce((n,r)=>n+r.observedTurns,0);
 const indexFile={version:'cashneuro-public-10a-local-index/1',...scope,admission:'BLOCKED',paidCalls:0,recorded:null,
  recordedBatches:indexRows.length,eligibleBatches:eligible.length,nextBatch:eligible.find(b=>!indexRows.some(r=>r.batch===b.id))?.id??null,
  allPublicTurns:plan.coverage.allTurns,observedPublicTurns,unobservedPublicTurns:plan.coverage.allTurns-observedPublicTurns,rows:indexRows,
  modelAcceptance:'NOT_RUN',closed10B:closed};
 return {expected:planSha256,planFile:{planSha256,plan},indexFile,readinessFile:JSON.parse(JSON.stringify(ready.report())),receipts};
}
const previous=()=>snapshot(oldTarget,false,['balances','ledger-detail'],{'ledger/dialogue':[good,noProof],'ledger/short':[bad]});
const current=()=>snapshot(newTarget,true,['balances','ledger-detail'],{'ledger/dialogue':[bad,good],'ledger/short':[good]});
const repin=s=>{s.expected=s.planFile.planSha256=digest(s.planFile.plan);};
const validate=(a,b)=>comparePublic10aDiagnostics(reference,a,b);

test('two diagnostic-only moves relabel batch ordinals; exact stable local turns and check deltas survive',()=>{
 const a=previous(),b=current(),report=validate(a,b);
 assert.notDeepEqual(a.indexFile.rows.map(r=>r.batch),b.indexFile.rows.map(r=>r.batch));
 assert.deepEqual(report.candidateDiagnosticOnlyMoves,[{from:held,to:fresh,turns:2}]);
 assert.deepEqual(report.eligibleLocal,{batches:2,turns:4,allRecordedOnBoth:true});
 assert.deepEqual(report.pairing.counts,{pairedReceiptTurns:4,jointlyObserved:3,previousObserved:3,currentObserved:3,
  observationGains:0,observationLosses:0,previousVerifiedLocal:2,currentVerifiedLocal:3,verifiedLocalGains:1,verifiedLocalLosses:0,
  comparableAssertionTurns:2,failedToMet:1,metToFailed:1});
 assert.deepEqual(report.historical.originalAssertions,{met:1,failed:1,notCharged:3});
 assert.deepEqual(report.current.originalAssertions,{met:2,failed:1,notCharged:2});
 assert.equal(report.historical.plannedNonlocalTurnsByLane[held],3);
 assert.equal(report.current.plannedNonlocalTurnsByLane[held],1);
 assert.equal(report.analysisOnly,'NOT_ACCEPTANCE_EVIDENCE');assert.equal(report.formal10A,'NOT_RUN');
 assert.ok(!JSON.stringify(report).includes(checkId)&&!JSON.stringify(report).includes('ledger/dialogue'));
 assert.deepEqual(validate(a,b),report);
});

test('missing receipts, missing observed routes and planned held turns have different denominators',()=>{
 const a=snapshot(oldTarget,false,['ledger-detail'],{'ledger/dialogue':[good]}),b=snapshot(newTarget,true,['balances'],{});
 const r=validate(a,b);
 assert.equal(r.pairing.status,'NO_PAIRED_RECEIPTS');
 assert.equal(r.pairing.previousReceiptOnly,3);assert.equal(r.pairing.currentReceiptOnly,1);assert.equal(r.pairing.neitherReceipt,0);
 assert.equal(r.current.localTurnsWithoutReceipt,3);assert.equal(r.current.recordedButNotObserved,1);
 assert.equal(r.current.plannedNonlocalTurnsByLane.SPECIAL_EXECUTION_NOT_SUPPORTED,1);
 const bothUnavailable=validate(snapshot(oldTarget,true,['balances'],{}),snapshot(newTarget,true,['balances'],{}));
 assert.equal(bothUnavailable.pairing.status,'NO_JOINTLY_OBSERVED_TURNS');
 assert.equal(bothUnavailable.pairing.counts.pairedReceiptTurns,1);assert.equal(bothUnavailable.pairing.neitherReceipt,3);
 const none=validate(snapshot(oldTarget,true,[],{}),snapshot(newTarget,true,[],{}));
 assert.equal(none.pairing.status,'NO_PAIRED_RECEIPTS');assert.equal(none.pairing.neitherReceipt,4);
 assert.deepEqual(none.candidateDiagnosticOnlyMoves,[]);assert.equal(none.eligibleLocal.allRecordedOnBoth,false);
});

test('rejects duplicate/unknown cohorts, changed pinned oracle, unsafe lane and reverse candidate movement',()=>{
 for(const change of [
  b=>b.planFile.plan.sources.originalValidatorSha256='f'.repeat(64),
  b=>b.planFile.plan.batches.find(x=>x.kind==='migration'&&x.lane===local).dataset='changed_dataset',
  b=>b.planFile.plan.batches[1].caseIds[0]=b.planFile.plan.batches[0].caseIds[0],
  b=>b.planFile.plan.batches.find(x=>x.lane===fresh).lane=local,
  b=>b.planFile.plan.batches.find(x=>x.kind==='migration'&&x.lane===local).oldChecks++,
 ]){
  const b=current();change(b);repin(b);assert.throws(()=>validate(previous(),b),/PLAN_ARCHIVE_SCOPE_CHANGED|DUPLICATE_PLAN_CASE/u);
 }
 assert.throws(()=>validate(snapshot(oldTarget,true,[],{}),snapshot(newTarget,false,[],{})),/UNSAFE_LANE_CHANGE/u);
 assert.throws(()=>validate(previous(),previous()),/DISTINCT_TARGETS_REQUIRED/u);
});

test('cannot reuse another SHA receipt, charge one row twice, mutate known bytes or replace canonical readiness',()=>{
 for(const change of [
  (a,b)=>b.receipts[0].receipt=a.receipts[0].receipt,
  (_a,b)=>b.receipts[1]=b.receipts[0],
  (_a,b)=>b.receipts[0].receipt.report.runtime.outcomes[0].diagnostic={kind:'wrong'},
  (_a,b)=>b.indexFile.rows[0].observedTurns++,
  (_a,b)=>b.indexFile.rows[1]=b.indexFile.rows[0],
  (_a,b)=>b.readinessFile.originalAssertions.local.met++,
  (_a,b)=>b.readinessFile.formal10A='PASS',
 ]){
  const a=previous(),b=current();change(a,b);
  assert.throws(()=>validate(a,b),/RECEIPT_SCOPE_MISMATCH|INDEX_RECEIPTS_MISMATCH|INVALID_INDEX_BATCH|READINESS_RECEIPTS_MISMATCH/u);
 }
 const a=previous(),b=current(),x=b.receipts.find(e=>e.receipt.report.runtime.outcomes.length>1);
 const o=x.receipt.report.runtime.outcomes.find(o=>o.failed?.length);
 o.failed[0]='old:changed-oracle';
 b.indexFile.rows.find(r=>r.batch===x.receipt.batch).sha256=x.sha256=receiptDigest(x.receipt);
 assert.throws(()=>validate(a,b),/HTTP_BLANK_OR_FAKE_GRADE/u);
});

test('CLI only accepts two explicit digests and absolute snapshots; no force, live or private runner flags',()=>{
 const one=['1'.repeat(64),'/plan.json','/index.json','/readiness.json','/receipts'];
 const cmd=['--package','/archive.zip','--previous',...one,'--current',...one];
 assert.deepEqual(parsePublic10aCompareArgs(cmd),{archive:'/archive.zip',previous:one,current:one});
 for(const bad of [[...cmd,'--force'],cmd.map(x=>x==='/plan.json'?'plan.json':x),cmd.map(x=>x==='--current'?'--10b':x),
  cmd.map(x=>x==='/archive.zip'?'https://example.test/zip':x)])assert.throws(()=>parsePublic10aCompareArgs(bad),/PUBLIC_10A_COMPARE_USAGE/u);
});


test('loss of previously verified route is explicit and not an assertion regression on an unobserved turn',()=>{
 const b=snapshot(newTarget,true,['ledger-detail'],{'ledger/dialogue':[unavailable,noProof]});
 const report=validate(previous(),b);
 assert.equal(report.pairing.counts.verifiedLocalLosses,2);
 assert.equal(report.pairing.counts.observationLosses,2);
 assert.equal(report.pairing.counts.metToFailed,0);
 assert.deepEqual(report.pairing.localProofLossByState,{HTTP_UNAVAILABLE:2});
 assert.equal(report.pairing.previousReceiptOnly,1);
});

test('read-only intake requires canonical owner-private files with no active writer or unexpected receipts',()=>{
 const folder=mkdtempSync(join(tmpdir(),'cn-compare-fixture-'));
 try{
  const c=current(),serialization=x=>JSON.stringify(x,null,2)+'\n';
  const plan=join(folder,'plan.json'),index=join(folder,'index.json'),ready=join(folder,'readiness.json'),dir=join(folder,c.expected);
  const anArgs=[c.expected,plan,index,ready,dir];
  mkdirSync(dir,{mode:0o700});
  for(const [path,value] of [[plan,c.planFile],[index,c.indexFile],[ready,c.readinessFile]])
   writeFileSync(path,serialization(value),{mode:0o600,flag:'wx'});
  for(const r of c.receipts)writeFileSync(join(dir,r.filename),serialization(r.receipt),{mode:0o600,flag:'wx'});
  assert.deepEqual(readPublic10aComparisonSnapshot(anArgs),c);
  withLocal10aIndexLock(dir,()=>{
   assert.throws(()=>readPublic10aComparisonSnapshot(anArgs),/PUBLIC_10A_LOCAL_PLAN_LOCKED/u);
  });
  assert.deepEqual(readPublic10aComparisonSnapshot(anArgs),c);
  const lock=join(dir,'.lock');
  writeFileSync(lock,'',{mode:0o600,flag:'wx'});
  assert.throws(()=>readPublic10aComparisonSnapshot(anArgs),/RECEIPT_DIRECTORY_NOT_IDLE/u);
  rmSync(lock);
  const extra=join(dir,'B999.json');
  writeFileSync(extra,serialization(c.receipts[0].receipt),{mode:0o600,flag:'wx'});
  assert.throws(()=>readPublic10aComparisonSnapshot(anArgs),/RECEIPT_DIRECTORY_MEMBERSHIP_MISMATCH/u);
  rmSync(extra);
  chmodSync(ready,0o644);
  assert.throws(()=>readPublic10aComparisonSnapshot(anArgs),/INPUT_PRIVACY/u);
  chmodSync(ready,0o600);
  writeFileSync(plan,JSON.stringify(c.planFile));
  assert.throws(()=>readPublic10aComparisonSnapshot(anArgs),/INPUT_NOT_CANONICAL/u);
  writeFileSync(plan,serialization(c.planFile));
  const inside=join(dir,c.receipts[0].filename),outside=join(folder,'elsewhere.json');
  renameSync(inside,outside);symlinkSync(outside,inside);
  assert.throws(()=>readPublic10aComparisonSnapshot(anArgs),/RECEIPT_FILE_SCOPE/u);
 }finally{rmSync(folder,{recursive:true,force:true});}
});

test('targeted historical triage does not convert an unverified notice, missing route, or failed path into a root cause',()=>{
 const committed=findings=>({witness:'VERIFIED_COMMITTED_CAPTURE',findings});
 const verified={...good,route:undefined,reason:'VERIFIED_CLARIFICATION_ONLY'};
 const m=snapshot(oldTarget,false,['balances','ledger-detail'],{'ledger/dialogue':[
  {...noProof,diagnostic:committed(['SIGNED_CLARIFICATION_WITNESS_ABSENT'])},
  {outcome:'BLOCKED',reason:'PRIOR_TURN_UNAVAILABLE',diagnostic:{witness:'PREDECESSOR_NOT_RUN',findings:['EARLIER_TURN_NOT_VERIFIED']}},
 ],'ledger/short':[verified],'balances/first':[{...bad,diagnostic:committed(['SIGNED_WINDOW_NOT_CERTIFIED'])}]});
 const r=triagePublic10aDiagnostics(reference,m,['ledger-detail','balances','special']);
 assert.deepEqual(r.historical.cohorts[0].byEvidence,{NO_PROVED_ROUTE:1,HELD_PREDECESSOR:1,HISTORICAL_VERIFIED_CLARIFICATION_ONLY:1});
 assert.deepEqual(r.historical.cohorts[1].byEvidence,{HISTORICAL_SIGNED_WITHHOLDING:1});
 assert.deepEqual(r.historical.cohorts[2].heldByLane,{SPECIAL_EXECUTION_NOT_SUPPORTED:1});
 assert.equal(r.historical.failedOriginalPathPresence,'NOT_ATTESTED_IN_HISTORICAL_RECEIPTS');
 assert.equal(r.currentWitness,null);
 assert.equal(public10aHistoricalTriageKind(local,{state:'VERIFIED_LOCAL_ROUTE',findings:[],witness:null}),'CAPTURED_LOCAL_ROUTE_RESULT_NOT_ATTESTED_HERE');
 assert.equal(public10aHistoricalTriageKind(local,undefined),'LOCAL_BATCH_NOT_RECORDED');
 assert.equal(public10aAssertionDomain('answer.result.points'),'PRESENTATION');
 assert.equal(public10aAssertionDomain('answer.analysis.value'),'VALUE_OR_RESULT_FACT');
 assert.throws(()=>triagePublic10aDiagnostics(reference,m,['candidate-family-7']),/UNKNOWN_OR_NON_MIGRATION_COHORT/u);
});

test('current result path witness remains separate, is scoped to exact opened turn and unchanged original predicate',()=>{
 const target=newTarget,o={caseId:'ledger/dialogue',turn:1,heldFollowUpTurns:1,fixtureSha256:fixture,legacyExpectedStatus:'completed',
  kind:'SIGNED_REACHED_RESULT',httpStatus:200,nativeStatus:'partial',failedPaths:[{check:checkId,path:'answer.value',op:'eq',observation:'PATH_ABSENT'}]};
 const report={version:'cashneuro-public-10a-signed-result-gap/1',analysisOnly:'NOT_ACCEPTANCE_EVIDENCE',
  dataset:'standard_ledger',scope:'GROUPED_MONTH_OPENING_ONLY',transport:'LOOPBACK_HTTP_TCP',formal10A:'NOT_RUN',formalT8:'NOT_RUN',
  closed10B:closed,admission:'BLOCKED',protectedStateUnchanged:true,providerCalls:0,paidCalls:0,legacyAssertionsCredited:0,
  target:{...target,...runtimePins},outcomes:[o]};
 const overlay={report,target,digest:'a'.repeat(64)};
 assert.equal(validPublic10aGapResult(report,target,[o.caseId]),true);
 const without=triagePublic10aDiagnostics(reference,previous(),['ledger-detail']);
 const withCurrent=triagePublic10aDiagnostics(reference,previous(),['ledger-detail'],overlay);
 assert.deepEqual(without.historical,withCurrent.historical);
 assert.equal(withCurrent.currentWitness.target.sha,target.sha);
 assert.equal(withCurrent.currentWitness.rows[0].failedPaths[0].observation,'PATH_ABSENT');
 assert.equal(withCurrent.currentWitness.legacyAssertionsCredited,0);
 for(const bad of [
  {...o,turn:2},{...o,heldFollowUpTurns:0},{...o,fixtureSha256:'2'.repeat(64)},
  {...o,failedPaths:[{...o.failedPaths[0],path:'answer.blah'}]},
  {...o,failedPaths:[{...o.failedPaths[0],value:'must never export'}]},
 ])assert.throws(()=>triagePublic10aDiagnostics(reference,previous(),['ledger-detail'],{...overlay,report:{...report,outcomes:[bad]}}),
  /CURRENT_WITNESS_SCOPE|CURRENT_ORIGINAL_SCOPE_CHANGED|CURRENT_ASSERTION_CHANGED/u);
 assert.throws(()=>triagePublic10aDiagnostics(reference,previous(),['ledger-detail'],{...overlay,target:oldTarget}),/CURRENT_WITNESS_SCOPE/u);
 assert.throws(()=>triagePublic10aDiagnostics(reference,previous(),['balances'],overlay),/CURRENT_ORIGINAL_SCOPE_CHANGED/u);
});
test('triage command requires bounded explicit original cohorts and nonlive snapshot paths',()=>{
 const args=['--package','/archive.zip','--snapshot','1'.repeat(64),'/plan','/index','/ready','/receipts','--cohort','ledger-detail'];
 assert.deepEqual(parsePublic10aTriageArguments(args).cohorts,['ledger-detail']);
 for(const bad of [[...args,'--force'],[...args,'--cohort','ledger-detail'],[...args,'--current-witness','1'.repeat(64),'relative'],
  args.map(x=>x==='/plan'?'https://example.test/plan':x),[...args,'--private-corpus','/closed']])
  assert.throws(()=>parsePublic10aTriageArguments(bad),/TRIAGE_USAGE/u);
});
