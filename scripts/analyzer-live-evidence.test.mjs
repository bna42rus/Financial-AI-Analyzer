import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveAcceptanceEvidence} from './analyzer-live-evidence.mjs';
import {acceptanceBatches} from './analyzer-acceptance-batches.mjs';
import {cloudOssModel,deepSeekStrongPilotProfile,acceptanceBatchQuote} from '../packages/analyzer/src/cloud-model-prices.ts';
import {tokenCost} from '../packages/analyzer/src/cost.ts';
const runnerSha='a'.repeat(40),deployedSha='b'.repeat(40),offlineEvidenceSha='c'.repeat(64),runId='11111111-1111-4111-8111-111111111111',opts={runnerSha,deployedSha,offlineEvidenceSha};
const fixture={id:'proof',sha256:'d'.repeat(64),corpus:'public_dev',dataSet:'empty_workspace',scenarios:[{id:'dialogue',links:['O001'],variant:'open',turns:[{route:'server',status:'completed'},{route:'weak_one',status:'completed'}]}]};
const price={version:'test',currency:'RUB',inputRubPerMillion:'10',outputRubPerMillion:'20'};
const amount=tokenCost(price,100,50).toString();
const row=(i,patch)=>({runId,case:'dialogue-t0'+i,requestId:'22222222-2222-4222-8222-22222222222'+i,status:'PASS',links:['O001'],variant:'open',scenario:'dialogue',turn:i,expectedRoute:i===1?'server':'weak_one',actualStatus:'completed',actualRoute:i===1?'server':'weak_one',
 checks:{answer:true,status:true,route:true,billing:true},billingChecked:true,failedAssertions:[],failureClass:null,ms:100*i,calls:0,inputTokens:0,outputTokens:0,spentAtoms:'0',heldAtoms:'0',models:[],billing:[],timings:{calls:[],route:'server'},replayed:false,...patch});
const first=row(1,{}),second=row(2,{calls:1,inputTokens:100,outputTokens:50,spentAtoms:amount,models:[cloudOssModel],billing:[{slot:'assistant_0',state:'settled',priceVersion:price.version,model:cloudOssModel,reportedModel:cloudOssModel,inputTokens:100,outputTokens:50,settledAtoms:amount,reservedAtoms:amount}],timings:{route:'primary',reviewDecision:'server_proof',calls:[{phase:'understand',model:cloudOssModel,reserved:true}]}});
const manifest={version:'cashneuro-live-evidence/1',kind:'staging_live',runId,runnerSha,deployedSha,offlineEvidenceSha,deploymentVerification:'WRAPPER_PRECHECK_PASSED_POSTCHECK_REQUIRED',fixture:{id:fixture.id,sha256:fixture.sha256,corpus:fixture.corpus,dataSet:fixture.dataSet,independence:'DECLARED_NOT_VERIFIED'},planned:[{name:first.case,expected:'server'},{name:second.case,expected:'weak_one'}]};
const accounting={runId,requests:[first,second].map(r=>({id:r.requestId,calls:r.calls,inputTokens:r.inputTokens,outputTokens:r.outputTokens,spentAtoms:r.spentAtoms,heldAtoms:r.heldAtoms})),monthlySpentAtoms:amount,monthlyHeldAtoms:'0',limitAtoms:'100000000000'};
const entries=[['MANIFEST',manifest],['PRICING',{runId,weak:price,strong:deepSeekStrongPilotProfile.price,serverLimitAtoms:accounting.limitAtoms}],['CASE',first],['CASE',second],['SUMMARY',{runId,planned:2,PASS:2,FAIL:0,BLOCKED:0,NOT_RUN:0}],['FINAL_ACCOUNTING',accounting],['RELEASE_POSTCHECK',deployedSha],['RUNNER_EXIT','0']];
const render=rows=>rows.map(([k,v])=>'ACCEPTANCE_'+k+' '+(typeof v==='string'?v:JSON.stringify(v))).join('\n');
test('valid transcript reconciles each actual model and final cost',()=>{
 const r=liveAcceptanceEvidence(fixture,render(entries),opts);assert.equal(r.status,'PASS');assert.equal(r.measurements.finalSpentAtoms,amount);assert.equal(r.measurements.finalCalls,1);assert.equal(r.independence,'NOT_VERIFIED');
});
test('missing, duplicate, wrong release, stale fixture, failed checks and false cost are never accepted',()=>{
 for(const patch of [a=>a.splice(3,1),a=>a.push(a[3]),a=>a[6][1]=runnerSha,a=>a[0][1].fixture.sha256='f'.repeat(64),a=>a[3][1].actualStatus='failed',a=>a[3][1].actualRoute='strong_direct',a=>a[3][1].checks.answer=false,a=>a[3][1].replayed=true,a=>a[3][1].billing[0].reportedModel='other',a=>a[5][1].requests[1].spentAtoms='0',a=>a[5][1].monthlyHeldAtoms='100000000000',a=>a[7][1]='1']){
  const a=structuredClone(entries);patch(a);assert.notEqual(liveAcceptanceEvidence(fixture,render(a),opts).status,'PASS');
 }
});
test('batch planner preserves whole dialogues and every scenario exactly once, local first',()=>{
 const f=structuredClone(fixture);f.scenarios.push({id:'local',turns:[{route:'server'}]},{id:'strong',turns:[{route:'strong_direct'}]});
 const p=acceptanceBatches([f],{maxScenarios:1,maxTurns:2});assert.equal(p.plannedScenarios,3);assert.equal(p.plannedTurns,4);assert.equal(p.plannedModelTurns,2);assert.equal(p.batches[0].routeFamily,'server');assert.deepEqual(p.batches.flatMap(b=>b.scenarios).sort(),['dialogue','local','strong']);assert.equal(p.batches.find(b=>b.scenarios[0]==='dialogue').turns,2);assert.throws(()=>acceptanceBatches([f],{maxTurns:1}));
});

test('empty or partial transcript fails closed with explicit missing records',()=>{const r=liveAcceptanceEvidence(fixture,'',opts);assert.equal(r.status,'INCOMPLETE_OR_FAILED');assert.equal(r.counts.NOT_RUN,2);assert.equal(r.measurements.finalSpentAtoms,null);});

test('weak-only comparison can improve the route to server, but cannot count as mixed acceptance',()=>{
 const f=structuredClone(fixture),a=structuredClone(entries);
 f.scenarios[0].turns[1].route='strong_direct';
 a[0][1].kind='staging_weak_only_comparison';a[0][1].planned[1].expected='strong_direct';
 a[2][1].modelMode='weak_only';a[2][1].originalRouteOk=true;
 a[3][1]={...row(2,{}),expectedRoute:'strong_direct',actualRoute:'server',modelMode:'weak_only',originalRouteOk:false};
 const limit=acceptanceBatchQuote(2,{price,inputTokens:131072,outputTokens:2400},'weak_only').toString();
 a[1][1].serverLimitAtoms=limit;
 a[5][1].requests=[a[2][1],a[3][1]].map(r=>({id:r.requestId,calls:r.calls,inputTokens:r.inputTokens,outputTokens:r.outputTokens,spentAtoms:r.spentAtoms,heldAtoms:r.heldAtoms}));
 a[5][1].monthlySpentAtoms='0';a[5][1].limitAtoms=limit;
 const mode={...opts,modelMode:'weak_only'};
 const report=liveAcceptanceEvidence(f,render(a),mode);
 assert.equal(report.status,'PASS');assert.equal(report.version,'cashneuro-verified-weak-only-comparison/1');
 assert.notEqual(liveAcceptanceEvidence(f,render(a),opts).status,'PASS');
 for(const patch of [x=>x[3][1].modelMode='mixed',x=>x[3][1].originalRouteOk=true,x=>x[1][1].serverLimitAtoms='100',x=>x[3][1].checks.answer=false]){
  const altered=structuredClone(a);patch(altered);assert.notEqual(liveAcceptanceEvidence(f,render(altered),mode).status,'PASS');
 }
});
