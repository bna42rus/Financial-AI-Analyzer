import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,writeFileSync,rmSync,chmodSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {public10aReadiness,readinessArtifact} from './recognition-public-10a-readiness.mjs';
const hex=(c,n=64)=>c.repeat(n),target={sha:hex('1',40),tree:hex('2',40)};
const artifact={revision:target.sha,tree:target.tree,sourceSha256:hex('3')};
const id='credit-ledger-accounting-modes',a=id+'/first',b=id+'/second';
const batch=(id,lane,caseIds)=>({id,lane,kind:'migration',caseIds,turnsByCase:caseIds.map(()=>1)});
const A=batch('B001','LOCAL_HTTP_PG_ELIGIBLE',[a]),B=batch('B002','SPECIAL_EXECUTION_NOT_SUPPORTED',[b]);
const D={id:'B003',lane:'CANDIDATE_DRIVER_NOT_AVAILABLE',kind:'dialogues',caseIds:['C1'],turnsByCase:[2]};
const plan={target,batches:[A,B,D],coverage:{allCases:3,allTurns:4,oldChecks:2,primaryParserProbes:1}};
const details=new Map([a,b].map(caseId=>[JSON.stringify([caseId,1]),{fixtureSha256:hex('4'),legacyStatus:'explanation',checks:[{id:'p',path:'answer.text',op:'contains'}]}]));
const make=()=>public10aReadiness(plan,hex('5'),details);
const gate={PASS:1,BLOCKED:0,FAIL:0,NEEDS_REVIEW:0,NOT_RUN:3};
const http=()=>({report:{runtime:{observedTurns:1,localRouteTurns:1,outcomes:[{caseId:a,turn:1,outcome:'CAPTURED_NOT_GRADED',route:'local',oldChecks:1,failed:[]}]},joined:{
 migration:{legacyChecks:{PASS:1,FAIL:0}},structuralGates:{semantic_schema:gate,plan_types_graph:gate},executionFactsGate:gate,sideEffectsGate:gate,presentationGate:gate}}});
function browser(viewport='desktop',digest=hex('6')){
 return {digest,report:{version:'cashneuro-synthetic-credit-browser-diagnostic/1',target:artifact,fixtureId:id,fixtureSha256:hex('4'),viewport,
  actualBrowser:'CHROMIUM',loopbackHttp:true,disposablePg18:true,paidCalls:0,providerCalls:0,protectedCommittedStateUnchanged:true,
  actualBrowserTasks:2,reloads:2,legacyEscapes:0,formal10A:'NOT_RUN',formalT8:'NOT_RUN',independent10B:'NOT_ACCESSED',releaseAdmission:'BLOCKED',
  turns:[{caseId:'first',turn:1,sourceCount:2,reloads:1,httpStatus:200,route:'SIGNED_LOCAL_RESULT',legacyExpectedStatus:'explanation',nativeStatus:'partial',
   verdict:'ORIGINAL_ASSERTIONS_MET_NOT_GRADED',checks:{original:1,evaluated:1,met:1,failed:0,notEvaluated:0},failedChecks:[]},
   {caseId:'second',turn:1,sourceCount:0,reloads:1,httpStatus:200,route:'SIGNED_LOCAL_UNAVAILABLE',legacyExpectedStatus:'explanation',nativeStatus:'unavailable',
   verdict:'ORIGINAL_ASSERTIONS_FAILED',checks:{original:1,evaluated:1,met:0,failed:1,notEvaluated:0},failedChecks:[{check:'p',path:'answer.text',op:'contains'}]}]}};
}
test('canonical HTTP, saved browser overlay, model/held cases and mismatches do not charge a turn or its assertions twice',()=>{
 const v=make();v.addHttp(http(),A,hex('7'));v.addBrowser(browser(),artifact);v.addBrowser(browser('mobile',hex('8')),artifact);
 const r=v.report();assert.equal(r.observation.uniqueTurns,2);assert.equal(r.observation.notObserved,2);assert.equal(r.observation.heldByLane.CANDIDATE_DRIVER_NOT_AVAILABLE,2);
 assert.deepEqual(r.originalAssertions,{met:1,failed:1,notCharged:0,local:{met:1,failed:0},browserWithoutCanonicalBatch:{met:0,failed:1},browserOverlays:1});
 assert.equal(r.localGradeDimensions.effects.PASS,1);assert.equal(r.browserWitness.profileViews,4);assert.equal(r.browserWitness.uniqueTurns,2);
 assert.equal(r.admission,'BLOCKED');assert.equal(r.formalT8,'NOT_RUN');assert.equal(r.browserWitness.originalFailedTurns[0].caseId,b);
 assert.throws(()=>v.addHttp(http(),A,hex('9')),/DUPLICATE_HTTP_BATCH/);
});
test('a held or blank request cannot look locally executed and duplicate/mixed browser evidence fails closed',()=>{
 for(const mutate of [x=>x.report.target={...artifact,tree:hex('9',40)},x=>x.report.formalT8='PASS',x=>x.report.releaseAdmission='PASS',
  x=>x.report.turns[0].httpStatus=409,x=>x.report.turns[0].verdict='PASS',x=>x.report.turns[0].checks.evaluated=0,
  x=>x.report.turns[1]=x.report.turns[0],x=>x.report.turns[1].caseId='invented',x=>x.report.turns[1].failedChecks[0].op='absent',
  x=>x.report.turns[1].sourceCount=1,x=>x.report.paidCalls=1,x=>x.report.protectedCommittedStateUnchanged=false]){
  const e=structuredClone(browser());mutate(e);assert.throws(()=>make().addBrowser(e,artifact),/PUBLIC_10A_READINESS_/);
 }
 const v=make();v.addBrowser(browser(),artifact);
 const renamed=structuredClone(browser('mobile',hex('8'))),conflict=renamed.report.turns[0];
 conflict.verdict='ORIGINAL_ASSERTIONS_FAILED';conflict.checks.met=0;conflict.checks.failed=1;
 conflict.failedChecks=[{check:'p',path:'answer.text',op:'contains'}];
 assert.throws(()=>v.addBrowser(renamed,artifact),/PROFILE_DISAGREES/);
 assert.throws(()=>v.addBrowser(browser(),artifact),/DUPLICATE_ARTIFACT/);
 const block=http();Object.assign(block.report.runtime.outcomes[0],{outcome:'BLOCKED',reason:'HTTP_UNAVAILABLE'});
 assert.throws(()=>make().addHttp(block,A,hex('7')),/HTTP_BLANK/);
});
test('private named exports require exact bytes and cannot be read through symlinks or copied from a writable public mode',()=>{
 const dir=mkdtempSync(join(tmpdir(),'cn-readiness-')),path=join(dir,'report.json'),other=join(dir,'alias.json');
 const text='{"diagnostic":true}',pin=createHash('sha256').update(text).digest('hex');
 try{
  writeFileSync(path,text,{mode:0o600});assert.deepEqual(readinessArtifact(path,pin).report,{diagnostic:true});
  assert.throws(()=>readinessArtifact(path,hex('0')),/ARTIFACT_PIN/);
  chmodSync(path,0o644);assert.throws(()=>readinessArtifact(path,pin),/ARTIFACT_PIN/);
  chmodSync(path,0o600);symlinkSync(path,other);assert.throws(()=>readinessArtifact(other,pin),/ARTIFACT_/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
