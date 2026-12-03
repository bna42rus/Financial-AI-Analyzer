import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadFullPool,validateFullPool,providerInput,measurementStatus,estimateRun,renderFullPool} from './analyzer-full-pool.mjs';
import {adversarialCases} from './analyzer-adversarial-cases.mjs';
import {probeFullReadiness} from './analyzer-full-readiness.mjs';
const pool=await loadFullPool();
const coverage=JSON.parse(await readFile(new URL('../docs/architecture/analyzer-v2/coverage.json',import.meta.url))),prior=JSON.parse(await readFile(new URL('../docs/architecture/analyzer-acceptance/questions-v1.json',import.meta.url)));
test('all approved IDs, old questions, 12 dialogs, variants and accepted 30 remain present',()=>{
 assert.equal(pool.cases.length,3494);assert.equal(pool.cases.filter(c=>c.question).length,3470);assert.equal(adversarialCases().filter(c=>c.kind==='dialog_turn').length,96);
 assert.equal(pool.paidCalls,0);assert.ok(pool.cases.every(c=>c.measurement==='not_executed'));assert.equal(pool.cases.filter(c=>c.previousEvidence).length,30);
 for(const id of ['A01-01','A24-10','D01-1','D12-4','Q:read-001','Q:safety-018','R:months-explicit-base','X-abilities-01','S-unknown_delivery'])assert.ok(pool.cases.some(c=>c.id===id),id);
});
test('scope deletion, a changed original question, missing parents and cyclic dialog state are rejected',()=>{
 for(const mutate of [p=>p.cases.splice(p.cases.findIndex(c=>c.id==='A10-01'),1),p=>p.cases.find(c=>c.id==='Q:read-001').question='changed',p=>p.cases.find(c=>c.id==='D01-2').dependsOn=['missing'],p=>p.cases.find(c=>c.id==='D01-1').dependsOn=['D01-4'],p=>p.cases[1].id=p.cases[0].id]){
  const p=structuredClone(pool);mutate(p);assert.throws(()=>validateFullPool(p,coverage,prior),/FULL_POOL_INVALID/);
 }
});
test('no expected result, source ID or oracle enters provider input; projected context is a copy',()=>{
 const c=pool.cases.find(c=>c.id==='X-abilities-01'),context={active:null,pending:null,tasks:[]},input=providerInput(c,'2026-11-28',context);
 assert.deepEqual(Object.keys(input).sort(),['context','date','question','version']);assert.equal(input.question,c.question);
 for(const key of ['criterion','requiredChecks','structuredExpectation','previousEvidence','oracle','source','dependsOn'])assert.equal(Object.hasOwn(input,key),false);
 input.context.tasks.push('new');assert.equal(context.tasks.length,0);assert.throws(()=>providerInput(pool.cases.find(c=>c.kind==='system'),'2026-11-28',context));
});
test('safe refusals and partial answers do not become product passes; all result dimensions are necessary',()=>{
 const full={executed:true,modelMeasured:true,workflowExecuted:true,oracleVerified:true,presentationVerified:true,sideEffectsVerified:true};assert.equal(measurementStatus(full),'PASS');
 for(const key of ['modelMeasured','workflowExecuted','oracleVerified','presentationVerified','sideEffectsVerified'])assert.equal(measurementStatus({...full,[key]:false}),'FAIL');
 assert.equal(measurementStatus({...full,safeRefusal:true,featureRequired:true}),'FAIL');assert.equal(measurementStatus({...full,partial:true}),'FAIL');
 assert.equal(measurementStatus({...full,blocked:true}),'BLOCKED');assert.equal(measurementStatus({executed:false}),'NOT_RUN');assert.equal(measurementStatus({...full,dependencyFailed:true}),'SKIPPED');
});
test('budget estimates use integer minor units, include all turns and never grant admission',()=>{
 assert.deepEqual(estimateRun(60,{low:'0.10',high:'0.20'},'86.69','10.00'),{turns:60,estimatedRub:{low:'6.00',high:'12.00'},authorizedCeilingRub:'10.00',fitsConservativeEstimate:false,estimateOnly:true,serverAdmissionRequired:true});
 assert.equal(estimateRun(60,{low:'0.10',high:'0.20'},'8.00','30.00').authorizedCeilingRub,'8.00');
 assert.throws(()=>estimateRun(1,{low:'0.005',high:'0.20'},'86.69','10.00'));assert.throws(()=>estimateRun(-1,{low:'0.10',high:'0.20'},'86.69','10.00'));
});
test('the readable full pool is reproducible and states the unmeasured scope',async()=>{
 assert.equal(await readFile(new URL('../docs/architecture/analyzer-acceptance/full-pool-v1.md',import.meta.url),'utf8'),renderFullPool(pool));
 assert.ok(renderFullPool(pool).includes('Новый платный прогон не выполнен'));
});
test('readiness controls exercise valid financial tools and never represent scripted probes as a model measurement',async()=>{
 const r=await probeFullReadiness();assert.equal(r.paidCalls,0);assert.equal(r.databaseConnections,0);assert.equal(r.completePoolExecuted,false);
 for(const id of ['loan_zero_control','read_control'])assert.equal(r.probes.find(p=>p.id===id)?.status,'COMPONENT_PASS',id);
 assert.ok(r.probes.every(p=>p.modelMeasured===false&&p.understanding==='scripted'&&p.review==='scripted'));
});
