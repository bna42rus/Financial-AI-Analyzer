import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery } from '../src/analyzer-recognition-calculator-binding.ts';
import { invokeRecognitionCalculator } from '../src/analyzer-recognition-calculators.ts';
import { recognitionExecutionKey,recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionPublicationVersion } from '../src/analyzer-recognition-publication.ts';
import { recognitionCheckpointVersion } from '../src/analyzer-recognition-read-contract.ts';
import { recognitionDigest,recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonValue } from '../src/analyzer-recognition-wire.ts';
import type { Native10AExpected } from './recognition-public-10a-native.ts';
import { grade10ATerminal } from './recognition-public-10a-terminal.ts';
import { grade10AStructures,public10aStructureValidators } from './recognition-public-10a-structures.ts';

const dir=new URL('../../../packages/analyzer/contracts/recognition/',import.meta.url);
const validators=public10aStructureValidators({semantic:readFileSync(new URL('semantic.schema.json',dir)),
 plan:readFileSync(new URL('plan.schema.json',dir))});
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const hash=(x:unknown)=>recognitionDigest(x as JsonValue);
const basis={ownerId:'owner',generation:'gen',chatId:'chat',chatEpoch:'epoch',dataRevision:'0',accessRevision:'0',globalRevision:0,
 asOf:'2026-12-18T18:00:00Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const rows=[
 ['deposit','Вклад 100000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией'],
 ['loan','Рассчитай кредит 12000 рублей под 10% годовых на 12 месяцев, дифференцированные'],
 ['percentage','Посчитай 10% от 1000 ₽'],
] as const;
function fixture(owner:string,text:string){
 const frame={requestId:'private-synthetic-proof',sourceDigest:hash(text),basisDigest:hash(basis)};
 const original=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
 assert.equal(original.status,'issued');
 const bound=bindRecognitionCalculatorQuery(original.source,basis,budget());assert.equal(bound.status,'proven',JSON.stringify(bound));
 const {node,expectedTask,obligations}=structuredClone(bound),id=node.id,key=recognitionExecutionKey(node);
 const proof={node,expectedTask,obligations},task=structuredClone(bound.semantic);
 const semantic={...frame,stage:'verified_local_semantic',mode:'standalone',semantic:task,sourceProof:proof,sourceProofs:[proof]};
 const inputs=node.parameters!,step={id,action:'compute',operation:key,inputs},registryHash=recognitionWire.registryHash;
 const planBody={steps:[step],outputs:[{ref:id,output:recognitionResultKey}]};
 const plan={...frame,stage:'compiled_plan',plan:planBody,planDigest:hash(planBody),registryHash,nodes:[node],
  visibleRoots:[id],blocked:[],pruned:[],bindings:[],sourceProof:proof,sourceProofs:[proof]};
 // Test fixture only: one actual native result. The separate adjudicator does
 // not call a calculator, so changing this original input corrupts the proof.
 const observed=invokeRecognitionCalculator(key,'registered',inputs,budget());
 const origin={owner,stepId:id,variant:'registered',locator:'native_result',planDigest:plan.planDigest,inputDigest:hash(step),
  registryHash,basisDigest:frame.basisDigest,calculatorVersion:observed.version,sourceReceipts:[] as string[]};
 const execution={status:'ok',nodeStates:[[id,'ok']],outputs:[{id,status:'ok',outputs:[{key:recognitionResultKey,fact:{
  quality:'exact',type:'display_result',role:'display',value:observed,referenceEligible:false,producer:id,output:recognitionResultKey,
  basisDigest:frame.basisDigest,provenance:origin,
 }}]}]};
 const body={id:frame.requestId,answer:{mode:'deterministic',text:'Expected synthetic text',calculation:structuredClone(observed)},
  result:{version:recognitionCheckpointVersion,status:'ok',planDigest:plan.planDigest,replayed:false,historical:false,understandingCalls:0}};
 const outcomes=[{id:'request',status:'semantic_ready',nodes:[node]}];
 const publication={...frame,version:recognitionPublicationVersion,planDigest:plan.planDigest,resultDigest:''};
 const stageJournal={publication,requestState:'completed',observedLane:'local',observedCallReceipts:0,observedReservations:0,outcomes};
 function rebind(){publication.resultDigest=hash({reply:body,staged:{outcomes,execution,planDigest:plan.planDigest}});}
 rebind();
 const expected:Native10AExpected={status:'completed',checks:[{path:'answer.calculation.kind',id:'kind',op:'eq',value:owner}]};
 return {request:{httpRequestId:frame.requestId,text},semantic,plan,execution,stageJournal,visibleResponse:{body,httpStatus:200},
  expected,origin,proof,rebind};
}
const pass={semantic_schema:'PASS',plan_types_graph:'PASS'};
test('one visible exact native deposit, loan or percentage agrees with its source spans, typed args and formal expected owner',()=>{
 for(const [owner,text] of rows){
  const f=fixture(owner,text);
  assert.deepEqual(grade10AStructures(f,validators,f.expected),pass,owner);
  assert.equal(grade10ATerminal(f.expected,f,true).status,'PASS');
  assert.deepEqual(grade10AStructures(f,validators),{semantic_schema:'PASS',plan_types_graph:'NOT_RUN'});
 }
});
test('wrong source origin, material input, native digest and case-typed input mismatch cannot pass the plan gate',()=>{
 const [owner,text]=rows[0];
 for(const tamper of [
   (f:ReturnType<typeof fixture>)=>{f.origin.inputDigest='bad';},
   (f:ReturnType<typeof fixture>)=>{f.origin.sourceReceipts=['indirect'];},
   (f:ReturnType<typeof fixture>)=>{const intent=f.proof.obligations.find(o=>o.atom.kind==='intent')!;
    Object.assign(intent.atom,{normalization:'whole_year_term_to_months'});},
   (f:ReturnType<typeof fixture>)=>{f.request.text=f.request.text.replace('100000','200000');},
   (f:ReturnType<typeof fixture>)=>{const o=f.proof.obligations.find(o=>o.id.endsWith('principal:value'))!;
    Object.assign(o,{start:0,end:4});},
   (f:ReturnType<typeof fixture>)=>{Object.assign(f.visibleResponse.body.answer.calculation.input,{months:3});},
   (f:ReturnType<typeof fixture>)=>{(f.expected.checks as Native10AExpected['checks'][number][])
    .push({id:'frozen-month',op:'eq',path:'answer.calculation.input.months',value:4});},
 ]){
  const f=fixture(owner,text);tamper(f);f.rebind();
  assert.deepEqual(grade10AStructures(f,validators,f.expected),{semantic_schema:'PASS',plan_types_graph:'FAIL'});
 }
});

test('the frozen loan-only old profile attests the exact zero loan without a redundant kind check',()=>{
 const f=fixture('loan','Кредит 120000 рублей под 0% на 1 год, аннуитетный платёж.');
 const expected:Native10AExpected={status:'completed',checks:[
  {id:'pay',path:'answer.calculation.input.payment',op:'eq',value:'annuity'},
  {id:'principal',path:'answer.calculation.principalMinor',op:'eq',value:'12000000'},
  {id:'regular',path:'answer.calculation.regularPaymentMinor',op:'eq',value:'1000000'},
 ]};
 assert.deepEqual(grade10AStructures(f,validators,expected),pass);
 const rate=f.proof.obligations.find(o=>o.id.endsWith('loan.annualRate:value'))!;
 Object.assign(rate.atom,{normalization:undefined});
 assert.deepEqual(grade10AStructures(f,validators,expected),{semantic_schema:'PASS',plan_types_graph:'FAIL'});
});
