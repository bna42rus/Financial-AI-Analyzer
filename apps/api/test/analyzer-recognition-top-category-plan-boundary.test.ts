import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {isDeepStrictEqual as same} from 'node:util';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionDescriptors,recognitionExecutionKey,recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionLedgerExecutionPorts} from '../src/analyzer-recognition-ledger-execution.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import type {RecognitionBinding,VerifiedRecognitionNode} from '../src/analyzer-recognition-plan.ts';
import {bindRecognitionTopCategoryShare,currentRecognitionTopCategoryScope} from '../src/analyzer-recognition-top-category-source.ts';
import {assertRecognitionPlan,recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-top-category-share.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'99f9cf74f1d609e86f04e5c95997d215a242fd6b1aed80afe274f09cc1e76029');
const original=JSON.parse(raw.toString('utf8')).scenarios[0].turns[0].text as string;
const budget=()=>recognitionWorkBudget(1000,()=>0);
const ordinary={action:'compute',subject:'report',operation:'sum'} as const;
const share='report.share';
const frameBasis={
 ownerId:'synthetic-n57-plan-boundary',generation:'721d46b8-e6b4-4cca-9fa3-e95ab881ad62',timezone:'Europe/Moscow',
 asOf:'2026-12-19T23:00:00.000Z',dataRevision:'7',accessRevision:'3',globalRevision:0,
 globalScope:'unfiltered',globalSnapshotDigest:'1'.repeat(64),checkpointHead:null,checkpointMac:null,
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
} satisfies JsonObject;
function fixture(text=original){
 const frame={requestId:'741d46b8-e6b4-4cca-9fa3-e95ab881ad62',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(frameBasis)};
 const issued=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
 assert.equal(issued.status,'issued');
 const scope=bindRecognitionTopCategoryShare(issued.source,frameBasis,budget());
 const node:VerifiedRecognitionNode={
  ...ordinary,id:'bounded-n57',proof:'true',visible:true,requestedOutputs:[recognitionResultKey],
  parameters:{'analysis.metric':scope?.metric??'expenses','analysis.grouping':'category','analysis.topN':scope?.topN??3},
  conditions:{rows:{field:'period',op:'eq',value:scope?.period??{start:'2026-10-01',end:'2026-11-01'}}},
 };
 const compile=(n:readonly VerifiedRecognitionNode[],bindings:readonly RecognitionBinding[]=[],observeBinding:()=>void=()=>{})=>
  compileRecognitionPlan({basis:frameBasis,requestId:frame.requestId,sourceDigest:frame.sourceDigest,nodes:n,bindings},{
   async current(candidate){
    return candidate.sourceDigest===frame.sourceDigest&&candidate.basisDigest===frame.basisDigest&&
     candidate.requestId===frame.requestId&&(scope?currentRecognitionTopCategoryScope(scope,issued.source,frameBasis):true);
   },
   // This is a contract boundary probe, not a financial or deployment grant.
   async verifyNode(candidate){return n.some(expected=>same(expected,candidate));},
   async verifyBinding(){observeBinding();return false;},
  },budget());
 return {frame,issued,scope,node,compile};
}

test('B125 proves exact topN at C04 but its registered integer has no Plan/10 Value representation',async()=>{
 const x=fixture();assert.ok(x.scope);
 try{
  assert.equal(x.scope.topN,3);assert.equal(x.scope.denominator,'all_in_same_scope');assert.equal(x.scope.metric,'expenses');
  assert.equal(original.slice(x.scope.spans.count.start,x.scope.spans.count.end),'три');
  const ledger=(recognitionWire.registry.canonicalFamilies as JsonObject).ledger as JsonObject;
  assert.deepEqual((ledger.slots as JsonObject)['analysis.topN'],{type:'integer',min:1,max:50});
  const noRank:VerifiedRecognitionNode={...x.node,parameters:{'analysis.metric':'expenses','analysis.grouping':'category'}};
  const admitted=await x.compile([noRank]);assert.ok(admitted.envelope);
  for(const requestedOutputs of [[recognitionResultKey],[share]]){
   await assert.rejects(x.compile([{...x.node,requestedOutputs}]),/ANALYZER_PLAN_SCHEMA_INVALID/u);
   assert.throws(()=>assertRecognitionPlan({steps:[{...admitted.envelope!.plan.steps[0],
    inputs:{...noRank.parameters,rows:noRank.conditions!.rows!,'analysis.topN':x.scope!.topN}}],
    outputs:[{ref:x.node.id,output:requestedOutputs[0]}]}),/ANALYZER_PLAN_SCHEMA_INVALID/u);
  }
  await assert.rejects(x.compile([{...x.node,requestedOutputs:[]}]),/ANALYZER_GRAPH_UNKNOWN_OUTPUT/u);
 }finally{retireRecognitionExtractionSource(x.issued.source);}
});

test('string-count substitution is syntactic only and current ledger C09 never runs it as group share',async()=>{
 const s=fixture(),rank=fixture('Покажи три крупнейшие категории расходов за октябрь 2026');
 assert.ok(s.scope);assert.equal(rank.scope,null);
 try{
  const parameters={...s.node.parameters,'analysis.topN':String(s.scope.topN)};
  const displayNode={...s.node,parameters};
  const a=await s.compile([displayNode]),b=await rank.compile([{...rank.node,parameters}]);
  assert.ok(a.envelope&&b.envelope);
  assert.deepEqual(a.envelope.plan,b.envelope.plan);
  assert.equal(a.envelope.planDigest,b.envelope.planDigest);
  assert.notEqual(a.envelope.sourceDigest,b.envelope.sourceDigest);
  // Only the issued source is different; the display-only string-count
  // Plan itself contains no ratio intent or denominator representation.
  let ledgerReads=0;
  const ports=recognitionLedgerExecutionPorts({basis:frameBasis,async readRecognitionExtraction(){return s.issued;},
   async within(){ledgerReads++;throw new Error('AMBIGUOUS_PLAN_MUST_NOT_READ_LEDGER');}});
  for(const node of [displayNode,{...displayNode,requestedOutputs:[share]},
   {...displayNode,parameters:{...parameters,'analysis.mode':'top_category_share'}}]){
   const {envelope}=await s.compile([node]);assert.ok(envelope);
   const step=envelope.plan.steps[0]!,descriptor=recognitionStepDescriptor(envelope,step);
   const result=await ports.invoke(step,descriptor,[],envelope,budget());
   assert.equal(result.status,'unavailable');
   assert.ok(Object.values(result.outputs).length>0);
   assert.ok(Object.values(result.outputs).every(f=>f.quality==='unavailable'&&f.reason==='ledger_scope_not_supported'));
  }
  assert.equal(ledgerReads,0);
 }finally{retireRecognitionExtractionSource(s.issued.source);retireRecognitionExtractionSource(rank.issued.source);}
});

test('generic report.share is conditionally bindable by contract, unlike result.display; no N57 execution is registered',async()=>{
 const x=fixture();assert.ok(x.scope);
 try{
  const slots={'analysis.metric':'expenses','analysis.grouping':'category'};
  const root={...x.node,parameters:slots,requestedOutputs:[share]};
  const {envelope}=await x.compile([root]);assert.ok(envelope);
  const d=recognitionStepDescriptor(envelope,envelope.plan.steps[0]!);
  assert.deepEqual(d.outputs.find(o=>o.key===share),{key:share,type:'percent_same_basis',reference:'conditional'});
  assert.deepEqual(d.outputs.find(o=>o.key===recognitionResultKey),{key:recognitionResultKey,type:'display_result',reference:false});
  assert.equal(recognitionExecutionDescriptors().some(e=>recognitionExecutionKey(e.signature)==='exec:compute:report:top_category_share'),false);
  await assert.rejects(x.compile([{...root,operation:'top_category_share',internal:true}]),/ANALYZER_GRAPH_UNREGISTERED_SIGNATURE/u);
  let bindChecks=0;
  for(const [output,error] of [[share,/ANALYZER_GRAPH_BINDING_PROOF/u],[recognitionResultKey,/ANALYZER_GRAPH_DISPLAY_REFERENCE/u]] as const){
   const consumer={...root,id:'synthetic-ref-proof',parameters:{...slots,'analysis.metric':{ref:root.id,output}},requestedOutputs:[recognitionResultKey]};
   const edge={consumer:consumer.id,producer:root.id,output,path:['inputs','analysis.metric'],proof:{}};
   await assert.rejects(x.compile([{...root,requestedOutputs:[output]},consumer],[edge],()=>{bindChecks++;}),error);
  }
  assert.equal(bindChecks,1,'generic report.share reaches external proof, display does not');
 }finally{retireRecognitionExtractionSource(x.issued.source);}
});
