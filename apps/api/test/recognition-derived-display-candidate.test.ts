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
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/candidates/derived-display-read.candidate.json',import.meta.url));
const draft=JSON.parse(raw.toString('utf8')), shape=compileRecognitionSchema(draft);
const candidateDefinition=(key:string)=>compileRecognitionSchema({$schema:draft.$schema,$defs:draft.$defs,$ref:'#/$defs/'+key});
const outcomeShape=candidateDefinition('Outcome'),axesShape=candidateDefinition('ScheduleRowAxes');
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
const prefix=()=>build(names[1],{metric:'expenses',window:{kind:'last_days',days:'3'}});
const schedule=()=>build(names[2],{scope:'all_outgoing',horizonDays:'14'});
const qualities=['complete_for_selector','observed_partial','plan_only'] as const;
const hex=(c:string)=>c.repeat(64);
const intervalDigest=(r:Row)=>recognitionDigest({start:r.step.input.start,endExclusive:r.step.input.endExclusive} as JsonObject);
function proofFor(r:Row,i:number):Record<string,unknown>{
 if(i===0)return {kind:'same_scope_closed_statement',intervalDigest:intervalDigest(r),windowAttestationDigest:hex('1'),
  denominatorTerminalsDigest:hex('2'),numeratorTerminalsDigest:hex('3'),allocationDependenciesDigest:hex('4'),
  attestedStatementSetDigest:hex('5'),retirementStatementSetDigest:hex('6')};
 if(i===1)return {kind:'current_event_prefix',cutoffAt:r.claim.capturedAt,temporalMembershipDigest:hex('1'),
  timedContributorsDigest:hex('2'),causalDependenciesDigest:hex('3')};
 return {kind:'current_authorized_plan_revision',scope:r.step.input.scope,planRevisionSetDigest:hex('1'),
  recurrencePolicyDigest:hex('2'),shownSlotSetDigest:hex('3'),retirementEdgesDigest:hex('4')};
}
const selected=()=>[ratio(),prefix(),schedule()];
// Only a mechanical comparison against independently held test witnesses.
// The receipt, SHA or JSON does not authorize or acquire a production lease.
function agrees(request:Row,issued?:Row){
 if(!shape(request)||!issued||!same(request,issued))return false;
 try{
  dateFact({precision:'day',date:request.claim.capturedAt.slice(0,10)});
  if(request.step.operation.endsWith(names[0])){
   const i=request.step.input as {start:string;endExclusive:string};
   dateFact({precision:'day',date:i.start});dateFact({precision:'day',date:i.endExclusive});
   if(i.start>=i.endExclusive)return false;
  }
  return true;
 }catch{return false;}
}
const stepDigest=(r:Row)=>recognitionDigest(r.step as JsonObject);
const witness=(r:Row,i:number)=>({operation:r.step.operation,claim:{...r.claim},stepDigest:stepDigest(r),referenceEligible:false,
 quality:qualities[i],sourceProof:proofFor(r,i)});
function agreesOutcome(r:Row,p:ReturnType<typeof witness>,observed:Record<string,unknown>){
 if(!outcomeShape(p)||p.operation!==r.step.operation||!same(p.claim,r.claim)||p.stepDigest!==stepDigest(r))return false;
 if(p.sourceProof.kind==='same_scope_closed_statement'&&p.sourceProof.intervalDigest!==intervalDigest(r))return false;
 if(p.sourceProof.kind==='current_event_prefix'&&p.sourceProof.cutoffAt!==r.claim.capturedAt)return false;
 if(p.sourceProof.kind==='current_authorized_plan_revision'&&p.sourceProof.scope!==r.step.input.scope)return false;
 return same(p.sourceProof,observed);
}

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
 for(const v of [3,'03','3.0','3/1','+3','0','51',' 3','3\n','٣',{ref:'old',output:'report.total'}]){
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
 const alteredClaim={...p,claim:{...p.claim,capturedAt:later}};
 assert.equal(shape(alteredClaim),true);assert.equal(agrees(alteredClaim,p),false);
 const ms=(exact:string)=>exact.slice(0,23)+'Z'; // A derived display projection, not a seal.
 assert.equal(ms(p.claim.capturedAt),ms(later));
 for(const cutoffAt of [later,p.claim.capturedAt,ms(p.claim.capturedAt)]){
  assert.equal(shape(build(names[1],{...p.step.input,cutoffAt})),false,'request has no second selectable cutoff');
  const w=witness(p,1),changed={...w,sourceProof:{...w.sourceProof,cutoffAt}};
  assert.equal(agreesOutcome(p,changed,changed.sourceProof),cutoffAt===p.claim.capturedAt);
 }
 const impossible=build(names[0],{...ratio().step.input,start:'2026-02-31'});
 assert.equal(shape(impossible),true);assert.equal(agrees(impossible,impossible),false);
 for(const key of ['sourceDigest','basisDigest','snapshotDigest'] as const){
  const candidate={...p,claim:{...p.claim,[key]:'5'.repeat(64)}};
  assert.equal(shape(candidate),true);assert.equal(agrees(candidate,p),false);
 }
 for(const [i,r] of selected().entries()){
  const w=witness(r,i),observed=proofFor(r,i);assert.equal(agreesOutcome(r,w,observed),true);
  assert.equal(agreesOutcome(r,{...w,claim:{...w.claim,snapshotDigest:hex('a')}},observed),false);
  assert.equal(agreesOutcome(r,{...w,stepDigest:hex('b')},observed),false);
  assert.equal(outcomeShape({...w,referenceEligible:true}),false);
  assert.equal(outcomeShape({...w,quality:'exact'}),false);
  assert.equal(outcomeShape({...w,sourceProof:observed.kind}),false,'a kind or one common digest is not a full witness');
  for(const key of Object.keys(observed)){
   const omit=Object.fromEntries(Object.entries(observed).filter(([k])=>k!==key));
   assert.equal(outcomeShape({...w,sourceProof:omit}),false,key);
  }
  for(const j of [0,1,2])if(i!==j)assert.equal(outcomeShape({...w,quality:qualities[j],sourceProof:proofFor(r,j)}),false);
 }
});

test('NET-only prefix, one N57 civil interval and independently typed file/terminal witnesses',()=>{
 const r=ratio();
 assert.equal(shape(build(names[0],{...r.step.input,metric:'gross_expenses'})),true);
 assert.equal(shape(build(names[1],{...prefix().step.input,metric:'gross_expenses'})),false);
 for(const rows of [{field:'period',op:'eq',value:{start:r.step.input.start,end:r.step.input.endExclusive}},
   {field:'period',op:'eq',value:{start:'2026-09-01',end:'2026-10-01'}}]){
  assert.equal(shape(build(names[0],{...r.step.input,rows})),false,'both matching and conflicting second predicates are rejected');
 }
 const w=witness(r,0),authentic=proofFor(r,0);
 const replaced={...w,sourceProof:{...w.sourceProof,intervalDigest:intervalDigest(build(names[0],{...r.step.input,start:'2026-09-01'}))}};
 assert.equal(outcomeShape(replaced),true);assert.equal(agreesOutcome(r,replaced,replaced.sourceProof),false);
 for(const [field,substitute] of [['numeratorTerminalsDigest','denominatorTerminalsDigest'],['attestedStatementSetDigest','retirementStatementSetDigest']] as const){
  const swapped={...w,sourceProof:{...w.sourceProof,[field]:w.sourceProof[substitute]}};
  assert.equal(outcomeShape(swapped),true);assert.equal(agreesOutcome(r,swapped,authentic),false);
 }
 // Distinct roles may have identical file membership, if independently proven.
 const sameFiles={...w,sourceProof:{...w.sourceProof,retirementStatementSetDigest:w.sourceProof.attestedStatementSetDigest}};
 assert.equal(agreesOutcome(r,sameFiles,{...authentic,retirementStatementSetDigest:authentic.attestedStatementSetDigest}),true);
});

test('N39 filters kind and renders certainty independently on all four combinations',()=>{
 type Axes={kind:'mandatory'|'discretionary';certainty:'confirmed'|'conditional'};
 const section=(scope:string,row:Axes)=>scope==='all_outgoing'||row.kind==='mandatory'?row.certainty:null;
 for(const kind of ['mandatory','discretionary'] as const)for(const certainty of ['confirmed','conditional'] as const){
  const row={kind,certainty};assert.equal(axesShape(row),true);
  assert.equal(section('all_outgoing',row),certainty);
  assert.equal(section('mandatory_outgoing',row),kind==='mandatory'?certainty:null);
 }
 for(const row of [{kind:'confirmed',certainty:'mandatory'},{kind:'discretionary',certainty:'paid'},
   {kind:'mandatory',certainty:'conditional',paid:false},{kind:'mandatory'}])assert.equal(axesShape(row),false);
 for(const scope of ['confirmed','conditional','mandatory','discretionary','planned_paid'])
  assert.equal(shape(build(names[2],{...schedule().step.input,scope})),false);
 const r=schedule(),w=witness(r,2),changed={...w,sourceProof:{...w.sourceProof,scope:'mandatory_outgoing'}};
 assert.equal(outcomeShape(changed),true);assert.equal(agreesOutcome(r,changed,changed.sourceProof),false);
});
