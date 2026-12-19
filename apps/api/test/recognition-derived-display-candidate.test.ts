import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {isDeepStrictEqual as same} from 'node:util';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionDescriptors,recognitionExecutionKey} from '../src/analyzer-recognition-catalogue.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {assertRecognitionPlan,compileRecognitionSchema,decodeRecognitionSemantic,recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/candidates/derived-display-read.candidate.json',import.meta.url));
const draft=JSON.parse(raw.toString('utf8')), shape=compileRecognitionSchema(draft);
const outcomeShape=compileRecognitionSchema({$schema:draft.$schema,$defs:draft.$defs,$ref:'#/$defs/Outcome'});
const contract='cashneuro-derived-display/candidate-1';
const stamp={requestId:'741d46b8-e6b4-4cca-9fa3-e95ab881ad62',sourceDigest:'1'.repeat(64),basisDigest:'2'.repeat(64),
 snapshotDigest:'3'.repeat(64),capturedAt:'2026-12-20T09:00:00.123456Z'};
const names=['top_category_share','observed_expense_prefix','upcoming_saved_plans'] as const;
type Mode=typeof names[number];
type Row={contract:string;claim:typeof stamp;step:{operation:string;input:Record<string,unknown>};bindings:unknown[];outputs:unknown[]};
const build=(mode:Mode,input:Record<string,unknown>):Row=>({
 contract,claim:{...stamp},step:{operation:'exec:compute:report:'+mode,input},bindings:[],outputs:[{ref:'derived',output:'result.display'}],
});
const ratio=()=>build(names[0],{metric:'expenses',rankCount:'3',start:'2026-10-01',endExclusive:'2026-11-01'});
const prefix=()=>build(names[1],{metric:'expenses',window:{kind:'last_days',days:'3'},cutoffAt:stamp.capturedAt});
const schedule=()=>build(names[2],{scope:'all_outgoing',horizonDays:'14'});
const outcomes=[
 {quality:'complete_for_selector',sourceProof:'same_scope_closed_statement'},
 {quality:'observed_partial',sourceProof:'current_event_prefix'},
 {quality:'plan_only',sourceProof:'current_authorized_plan_revision'},
] as const;
const selected=()=>[ratio(),prefix(),schedule()];
// Only a mechanical comparison against independently held test witnesses.
// The receipt, SHA or JSON does not authorize or acquire a production lease.
function agrees(request:Row,issued?:Row){
 if(!shape(request)||!issued||!same(request,issued))return false;
 try{
  dateFact({precision:'day',date:request.claim.capturedAt.slice(0,10)});
  if(request.step.operation.endsWith(names[1]))return request.step.input.cutoffAt===issued.claim.capturedAt;
  if(request.step.operation.endsWith(names[0])){
   const i=request.step.input as {start:string;endExclusive:string};
   dateFact({precision:'day',date:i.start});dateFact({precision:'day',date:i.endExclusive});
   if(i.start>=i.endExclusive)return false;
  }
  return true;
 }catch{return false;}
}
const witness=(r:Row,i:number)=>({operation:r.step.operation,snapshotDigest:r.claim.snapshotDigest,referenceEligible:false,...outcomes[i]});
const agreesOutcome=(r:Row,p:ReturnType<typeof witness>)=>outcomeShape(p)&&
 p.operation===r.step.operation&&p.snapshotDigest===r.claim.snapshotDigest;

test('legacy contract bytes stay pinned; a candidate body is not an admitted legacy Plan or semantic projection',async()=>{
 const pinned={
  'registry-v11.json':'159d4698b5b60e70dcf2a7a63ffc48c5fe55f0b9a8d51b0a0a1a729b43c7ead4',
  'semantic.schema.json':'1a061e00c5ff5334468d113b7e6dd35d6ba52251df09dbf4f3e6362ce2da8df0',
  'plan.schema.json':'2ac4430b29a3a53baa36753c219a613490328c772cef731c4cf30f78a24801ee',
 };
 for(const [file,sha] of Object.entries(pinned)){
  const bytes=readFileSync(new URL('../../../packages/analyzer/contracts/recognition/'+file,import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,file);
 }
 const sem={tasks:[{action:'compute',subject:'report',operation:'sum',parameters:{'analysis.metric':'expenses'}}]};
 assert.doesNotThrow(()=>decodeRecognitionSemantic(JSON.stringify(sem)));
 const basis={registryVersion:recognitionWire.registry.version!};
 const listed=recognitionExecutionDescriptors().map(d=>recognitionExecutionKey(d.signature));
 for(const [i,p] of selected().entries()){
  assert.equal(shape(p),true);assert.equal(listed.includes(p.step.operation),false);
  assert.throws(()=>assertRecognitionPlan(p),/ANALYZER_PLAN_SCHEMA_INVALID/u);
  assert.throws(()=>decodeRecognitionSemantic(JSON.stringify({...sem,candidate:p})),/ANALYZER_SEMANTIC_SCHEMA_INVALID/u);
  // A raw Plan/10 record shape accepts arbitrary operation strings. The
  // actual normative compiler refuses the unregistered execution even when
  // a caller claims a positive internal proof.
  assert.doesNotThrow(()=>assertRecognitionPlan({steps:[{id:'derived',action:'compute',operation:p.step.operation,inputs:p.step.input}],outputs:p.outputs}));
  await assert.rejects(compileRecognitionPlan({
    basis,requestId:stamp.requestId,sourceDigest:recognitionDigest(names[i]!),
    nodes:[{action:'compute',subject:'report',operation:names[i],internal:true,id:'derived',proof:'true',visible:true}],
    bindings:[],
   },{async current(){return true;},async verifyNode(){throw Error('UNREGISTERED_MODE_MUST_NOT_REACH_PROOF');},async verifyBinding(){throw Error('NO_REF');}},
   recognitionWorkBudget(1000,()=>0)),/ANALYZER_GRAPH_UNREGISTERED_SIGNATURE/u);
 }
});

test('the three closed step recipes do not accept each other’s inputs, policy fields or reusable outputs',()=>{
 const all=selected(),independentWitnesses=selected();
 for(const [i,a] of all.entries()){
  assert.equal(shape(a),true);assert.equal(agrees(a,undefined),false);assert.equal(agrees(a,independentWitnesses[i]),true);
  for(const b of all)if(a!==b)assert.equal(shape({...a,step:{...a.step,input:b.step.input}}),false);
  assert.equal(shape({...a,step:{...a.step,operation:'exec:compute:report:sum'}}),false);
  for(const k of ['bankId','ownerId','calendar','settled','paid','forecast','sourceFile','defaultToSum']){
   assert.equal(shape({...a,step:{...a.step,input:{...a.step.input,[k]:'made-up'}}}),false);
  }
  assert.equal(shape({...a,bindings:[{ref:'a',output:'report.total'}]}),false);
  for(const output of ['report.total','report.share','result.display_only']){
   assert.equal(shape({...a,outputs:[{ref:'derived',output}]}),false);
  }
 }
 for(const v of [3,'03','3.0','+3','0','51',' 3','3\n','٣',{ref:'old',output:'report.total'}]){
  assert.equal(shape(build(names[0],{...ratio().step.input,rankCount:v})),false);
 }
 for(const n of ['1','3660'])assert.equal(shape(build(names[1],{...prefix().step.input,window:{kind:'last_days',days:n}})),true);
 for(const n of [1,'0001','0','3661','4000','-1','1e2'])assert.equal(shape(build(names[1],{...prefix().step.input,window:{kind:'last_days',days:n}})),false);
 for(const n of ['1','90'])assert.equal(shape(build(names[2],{...schedule().step.input,horizonDays:n})),true);
 for(const n of [90,'0','91','99','100','14 ','14\n'])assert.equal(shape(build(names[2],{...schedule().step.input,horizonDays:n})),false);
});

test('clock and same-snapshot comparison reject valid-looking substitutions; stage quality is not transferable',()=>{
 const p=prefix();
 for(const bad of ['2026-12-20T09:00:00.123Z','2026-12-20T09:00:00.123456+00:00','2026-12-20T09:00:60.123456Z','2026-12-20T09:00:00.123456Z\n']){
  assert.equal(shape({...p,claim:{...p.claim,capturedAt:bad}}),false);
 }
 const later='2026-12-20T09:00:00.123457Z';
 const equalButNotIssued={...p,claim:{...p.claim,capturedAt:later},step:{...p.step,input:{...p.step.input,cutoffAt:later}}};
 assert.equal(shape(equalButNotIssued),true);assert.equal(agrees(equalButNotIssued,p),false);
 const unequal=build(names[1],{...p.step.input,cutoffAt:later});
 assert.equal(shape(unequal),true);assert.equal(agrees(unequal,unequal),false);
 const impossible=build(names[0],{...ratio().step.input,start:'2026-02-31'});
 assert.equal(shape(impossible),true);assert.equal(agrees(impossible,impossible),false);
 for(const key of ['sourceDigest','basisDigest','snapshotDigest'] as const){
  const candidate={...p,claim:{...p.claim,[key]:'5'.repeat(64)}};
  assert.equal(shape(candidate),true);assert.equal(agrees(candidate,p),false);
 }
 for(const [i,r] of selected().entries()){
  const w=witness(r,i);assert.equal(agreesOutcome(r,w),true);
  assert.equal(agreesOutcome(r,{...w,snapshotDigest:'a'.repeat(64)}),false);
  assert.equal(outcomeShape({...w,referenceEligible:true}),false);
  assert.equal(outcomeShape({...w,quality:'exact'}),false);
  for(const [j,out] of outcomes.entries())if(i!==j)assert.equal(outcomeShape({...w,...out}),false);
 }
});
