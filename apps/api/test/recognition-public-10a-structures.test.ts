import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { grade10AStructures, public10aStructureValidators } from './recognition-public-10a-structures.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonValue } from '../src/analyzer-recognition-wire.ts';

const dir=new URL('../../../packages/analyzer/contracts/recognition/',import.meta.url);
const bytes={semantic:readFileSync(new URL('semantic.schema.json',dir)),plan:readFileSync(new URL('plan.schema.json',dir))};
const source=public10aStructureValidators(bytes);
const hash=(x:unknown)=>recognitionDigest(x as JsonValue);
function fixture(daily=false,grouped=false){
 const frame={requestId:'synthetic-test-request',sourceDigest:'source',basisDigest:'basis'};
 const params=daily?{'analysis.metric':'expenses','analysis.calendarDailyMean':true}:grouped?{'analysis.metric':'expenses','analysis.grouping':'category'}:{'analysis.metric':'expenses'};
 const rows={field:'period',op:'eq',value:{start:'2026-10-01',end:'2026-11-01'}};
 const conditions={rows};
 const t={action:'compute',subject:'report',operation:daily?'mean':'sum',parameters:params,conditions};
 const id='r1',output=daily||grouped?'result.display':'report.total';
 const node={id,...structuredClone(t),proof:'true',visible:true,requestedOutputs:[output]};
 const proof={expectedTask:structuredClone(t),obligations:[],node:structuredClone(node)};
 const semantic={...frame,stage:'verified_local_semantic',mode:'standalone',semantic:{tasks:[t]},sourceProof:proof,sourceProofs:[proof]};
 const p={steps:[{id,action:'compute',operation:'exec:compute:report:'+t.operation,inputs:{...params,rows}}],
  outputs:[{ref:id,output}]};
 const plan={...frame,stage:'compiled_plan',plan:p,planDigest:hash(p),registryHash:recognitionWire.registryHash,nodes:[node],
  visibleRoots:[id],blocked:[],pruned:[],bindings:[],sourceProof:proof,sourceProofs:[proof]};
 const execution={status:'partial',nodeStates:[[id,'partial']],outputs:[{id,status:'partial',outputs:[{key:output,
  fact:{quality:'partial',basisDigest:frame.basisDigest,type:daily||grouped?'display_result':'money',role:daily||grouped?'display':'money',
   producer:id,output,referenceEligible:false,value:'19677',provenance:{owner:'ledger',stepId:id,
    planDigest:plan.planDigest,basisDigest:frame.basisDigest,registryHash:plan.registryHash,metric:params['analysis.metric'],
    period:structuredClone(rows.value)}}}]}]};
 const visibleResponse={httpStatus:200,body:{id:frame.requestId,result:{planDigest:plan.planDigest,replayed:false,historical:false,status:'partial'}}};
 const outcomes=[{id:'request',status:'semantic_ready',nodes:[structuredClone(node)]}];
 const publication={...frame,planDigest:plan.planDigest,resultDigest:''};
 const stageJournal={publication,requestState:'completed',observedLane:'local',outcomes};
 function rebind(){
  const digest=hash(p);
  plan.planDigest=publication.planDigest=visibleResponse.body.result.planDigest=digest;
  execution.outputs[0]!.outputs[0]!.fact.provenance.planDigest=digest;
  publication.resultDigest=hash({reply:visibleResponse.body,staged:{outcomes,execution,planDigest:digest}});
 }
 rebind();
 return {semantic,plan,execution,visibleResponse,stageJournal,rebind};
}
const pass={semantic_schema:'PASS',plan_types_graph:'PASS'};
const pause={semantic_schema:'PASS',plan_types_graph:'NOT_RUN'};

test('source authorities must match original 10A raw bytes, not just equivalent JSON',()=>{
 assert.throws(()=>public10aStructureValidators({...bytes,semantic:Buffer.concat([bytes.semantic,Buffer.from(' ')])}),
  /PUBLIC_10A_SCHEMA_SOURCE_MISMATCH/u);
 assert.throws(()=>public10aStructureValidators({...bytes,plan:bytes.semantic}),/PUBLIC_10A_SCHEMA_SOURCE_MISMATCH/u);
});
test('tied semantic, exact plan outputs and node bindings pass for complete direct graphs even with partial data',()=>{
 assert.deepEqual(grade10AStructures(fixture(),source),pass);
 assert.deepEqual(grade10AStructures(fixture(true),source),pass);
});
test('missing evidence, context modes or unproved bindings never receive the structural grade',()=>{
 assert.deepEqual(grade10AStructures({semantic:fixture().semantic},source),{semantic_schema:'NOT_RUN',plan_types_graph:'NOT_RUN'});
 const data=fixture();
 data.semantic.mode='edit';
 assert.deepEqual(grade10AStructures(data,source),{semantic_schema:'NOT_RUN',plan_types_graph:'NOT_RUN'});
 data.semantic.mode='standalone';
 data.plan.bindings=[{}] as never[];
 assert.deepEqual(grade10AStructures(data,source),pause);
});
test('a different source proof, signed outcome, request or stored HTTP response cannot be substituted',()=>{
 for(const bad of [
  (x:ReturnType<typeof fixture>)=>{x.semantic.requestId='other';},
  (x:ReturnType<typeof fixture>)=>{x.visibleResponse.body.result.replayed=true;},
  (x:ReturnType<typeof fixture>)=>{x.stageJournal.publication.resultDigest='invented';},
  (x:ReturnType<typeof fixture>)=>{x.plan.nodes[0]!.visible=false;},
  (x:ReturnType<typeof fixture>)=>{x.semantic.sourceProofs=[];},
 ]){
  const x=fixture();bad(x);
  assert.deepEqual(grade10AStructures(x,source),{semantic_schema:'FAIL',plan_types_graph:'FAIL'});
 }
});
test('schema-valid plan operation and outputs cannot drift away from exact typed task layout',()=>{
 const x=fixture(true);
 x.plan.plan.steps[0]!.operation='exec:compute:report:sum';x.rebind();
 assert.deepEqual(grade10AStructures(x,source),{semantic_schema:'PASS',plan_types_graph:'FAIL'});
 const y=fixture();
 y.plan.plan.outputs.push({...y.plan.plan.outputs[0]!});y.rebind();
 assert.deepEqual(grade10AStructures(y,source),{semantic_schema:'PASS',plan_types_graph:'FAIL'});
 const forged=fixture();
 forged.visibleResponse.body.result.status='ok';forged.rebind();
 assert.deepEqual(grade10AStructures(forged,source),{semantic_schema:'PASS',plan_types_graph:'FAIL'});
 const z=fixture();
 z.execution.outputs[0]!.outputs[0]!.fact.quality='unavailable';z.rebind();
 assert.deepEqual(grade10AStructures(z,source),pause);
});
test('new schema properties fail even if they agree with the injected proof artifact',()=>{
 const x=fixture(),t=x.semantic.semantic.tasks[0]!;
 Object.assign(t,{unregisteredNewField:'injected'});
 Object.assign(x.semantic.sourceProof.expectedTask,{unregisteredNewField:'injected'});
 assert.deepEqual(grade10AStructures(x,source),{semantic_schema:'FAIL',plan_types_graph:'NOT_RUN'});
});

test('valid grouped category Sum has an independently checked schema but does not inherit direct totals graph proof',()=>{
 const group=fixture(false,true);
 assert.deepEqual(grade10AStructures(group,source),pause);
 group.semantic.mode='category_groups';
 assert.deepEqual(grade10AStructures(group,source),pause);
});
