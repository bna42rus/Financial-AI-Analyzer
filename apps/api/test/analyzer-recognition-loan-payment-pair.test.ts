import {strict as assert} from 'node:assert';
import test from 'node:test';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import type {RecognitionPlanPorts} from '../src/analyzer-recognition-execute.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {isIssuedRecognitionLoanPaymentPairPlan,prepareRecognitionLoanPaymentPair,verifyRecognitionLoanPaymentPairNode} from '../src/analyzer-recognition-loan-payment-pair.ts';
import type {RecognitionLoanPaymentTerms} from '../src/analyzer-recognition-loan-payment-pair.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=()=>recognitionWorkBudget(1000,()=>0,65536),deny=async()=>false,block=async()=>{throw new Error('PAIR_DISABLES_REF');};
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0} satisfies JsonObject;
type Loan=Extract<CalculatorResult,{kind:'loan'}>;
function fixture(annualRate='12',principal='120000',months='2',b:JsonObject=basis){
 const text='Ставка кредита: '+annualRate+'% годовых';
 const frame={requestId:'synthetic-explicit-reply',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)};
 const source=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
 assert.equal(source.status,'issued');
 const proof:RecognitionLoanPaymentTerms=freezeRecognitionValue({version:'cashneuro-recognition-loan-terms-resolution/1',frame,
  parent:{requestId:'synthetic-typed-opening',sourceDigest:recognitionDigest('synthetic pinned C04 witness'),basisDigest:recognitionDigest(b)},
  terms:{'loan.principal':principal,'loan.annualRate':annualRate,'loan.months':months},
  payment:{kind:'registered_policy',policy:'loan_payment_enumeration/1',values:['annuity','differentiated']}} as const);
 // Synthetic trusted *C04 boundary only*. All C09 structure, registry
 // decoding, graph execution and loan arithmetic are the real implementations.
 const approved=new WeakSet<RecognitionLoanPaymentTerms>([proof]);
 const isIssued=(p:RecognitionLoanPaymentTerms,s:RecognitionExtractionSource)=>s===source.source&&approved.has(p);
 return {source:source.source,b,proof,isIssued,approved};
}
async function graph(f=fixture()){
 const pair=prepareRecognitionLoanPaymentPair(f.proof,f.source,f.b,f.isIssued,budget());
 assert.ok(pair);
 const planProof:Parameters<typeof compileRecognitionPlan>[1]={
  current:async frame=>frame.requestId===f.source.frame.requestId&&frame.basisDigest===f.source.frame.basisDigest&&
   frame.sourceDigest===f.source.frame.sourceDigest,
  verifyBinding:deny,verifyNode:async(node,descriptor,frame)=>verifyRecognitionLoanPaymentPairNode(pair,node,descriptor,frame),
 };
 const input={...pair.frame,basis:f.b,nodes:pair.nodes,bindings:[]};
 const built=await compileRecognitionPlan(input,planProof,budget());assert.ok(built.envelope);
 const plan=built.envelope;
 assert.ok(isIssuedRecognitionLoanPaymentPairPlan(pair,plan));
 const native=recognitionCalculatorExecutionPorts();
 let claims=0;
 const ports:RecognitionPlanPorts={...native,
  current:async p=>isIssuedRecognitionLoanPaymentPairPlan(pair,p),
  claimExecution:async p=>isIssuedRecognitionLoanPaymentPairPlan(pair,p)&&++claims===1,
  verifyResultBinding:deny,materialize:block,
  validateMaterialized:async(step,_execution,sources,p)=>isIssuedRecognitionLoanPaymentPairPlan(pair,p)&&
   !sources.length&&p.plan.steps.some(x=>x.id===step.id&&sameStep(x,step)),
  classifyError:async()=> 'global',
 };
 return {...f,pair,plan,input,planProof,ports};
}
const sameStep=(a:JsonObject,b:JsonObject)=>recognitionDigest(a)===recognitionDigest(b);

test('the common sealed graph executes two truly independent native schedules from shared exact terms',async()=>{
 const {plan,ports}=await graph(),run=await executeRecognitionPlan(plan,ports,budget());
 assert.equal(run.status,'ok');assert.deepEqual(run.metrics,{invocations:2,materializations:0});assert.deepEqual(plan.bindings,[]);
 assert.deepEqual(run.outputs.map(x=>x.id),['loan-payment-annuity','loan-payment-differentiated']);
 const [annuity,differentiated]=run.outputs.map(row=>{
  assert.equal(row.status,'ok');const out=row.outputs[0];
  assert.ok(out);assert.equal(row.outputs.length,1);assert.equal(out.key,recognitionResultKey);
  const f=out.fact;assert.equal(f.quality,'exact');assert.equal(f.referenceEligible,false);
  assert.equal(f.type,'display_result');assert.equal(f.role,'display');
  assert.equal(f.provenance.owner,'loan');assert.equal(f.provenance.variant,'registered');
  assert.equal(f.provenance.locator,'native_result');assert.deepEqual(f.provenance.sourceReceipts,[]);
  assert.equal(f.provenance.planDigest,plan.planDigest);
  const c=f.value as unknown as Loan;
  assert.equal(c.kind,'loan');assert.deepEqual(c.input,{kind:'loan',principalRubles:'1200',annualRatePercent:'12',months:2,payment:c.input.payment});
  return c;
 });
 assert.equal(annuity?.input.payment,'annuity');assert.equal(differentiated?.input.payment,'differentiated');
 assert.deepEqual(annuity.rows.map(x=>[x.principalMinor,x.interestMinor,x.paymentMinor,x.closingMinor]),
  [['59701','1200','60901','60299'],['60299','603','60902','0']]);
 assert.deepEqual(differentiated.rows.map(x=>[x.principalMinor,x.interestMinor,x.paymentMinor,x.closingMinor]),
  [['60000','1200','61200','60000'],['60000','600','60600','0']]);
 assert.deepEqual([annuity.interestMinor,annuity.totalPaidMinor,differentiated.interestMinor,differentiated.totalPaidMinor],
  ['1803','121803','1800','121800']);
 await assert.rejects(executeRecognitionPlan(plan,ports,budget()),/ANALYZER_GRAPH_ALREADY_EXECUTED/u);
});

test('explicit annual zero is accepted; equal rows do not turn distinct policy variants into one guess',async()=>{
 const {plan,ports}=await graph(fixture('0','100000','1'));
 const run=await executeRecognitionPlan(plan,ports,budget());
 assert.equal(run.status,'ok');assert.deepEqual(run.metrics,{invocations:2,materializations:0});
 for(const [i,row] of run.outputs.entries()){
  const f=row.outputs[0]!.fact;assert.equal(f.quality,'exact');const c=f.value as unknown as Loan;
  assert.equal(c.input.annualRatePercent,'0');assert.equal(c.input.payment,i===0?'annuity':'differentiated');
  assert.deepEqual(c.rows,[{month:1,openingMinor:'100000',annualRateBps:0,interestMinor:'0',principalMinor:'100000',
   paymentMinor:'100000',extraMinor:'0',unusedExtraMinor:'0',closingMinor:'0'}]);
 }
});

test('C09 does not reissue C04, fill a missing term, annualize a monthly rate or default a currency',()=>{
 const f=fixture(),{proof:p,source,b}=f;
 assert.equal(prepareRecognitionLoanPaymentPair(structuredClone(p),source,b,f.isIssued,budget()),null);
 assert.equal(prepareRecognitionLoanPaymentPair(p,structuredClone(source),b,f.isIssued,budget()),null);
 const invalid:readonly unknown[]=[
  {...p,frame:{...p.frame,sourceDigest:'f'.repeat(64)}},
  {...p,parent:{...p.parent,requestId:p.frame.requestId}}, {...p,parent:{...p.parent,basisDigest:'forged'}},
  {...p,terms:{'loan.annualRate':'12','loan.months':'2'}},
  {...p,terms:{'loan.principal':'120000','loan.months':'2'}},
  {...p,terms:{...p.terms,'loan.annualRate':'12% в месяц'}},
  {...p,terms:{...p.terms,'loan.principal':'1200 USD'}},
  {...p,terms:{...p.terms,'loan.principal':'0'}},
  {...p,terms:{...p.terms,'loan.months':'601'}},
  {...p,terms:{...p.terms,'loan.months':'2.5'}},
  {...p,terms:{...p.terms,'loan.principal':{ref:'earlier',output:'report.total'}}},
  {...p,terms:{...p.terms,'loan.annualRate':'012'}},
  {...p,terms:{...p.terms,'loan.payment':'annuity'}},
  {...p,payment:{kind:'explicit',value:'annuity'}},
  {...p,payment:{...p.payment,values:['differentiated','annuity']}},
  {...p,payment:{...p.payment,values:['annuity','annuity']}},
  {...p,payment:{...p.payment,policy:'undeclared_default'}},
  {...p,payment:{...p.payment,assumeCurrency:'RUB'}},
 ];
 for(const raw of invalid){
  // Even the test's approved handle may not bypass the closed input shape.
  const x=raw as RecognitionLoanPaymentTerms;f.approved.add(x);
  assert.equal(prepareRecognitionLoanPaymentPair(x,source,b,f.isIssued,budget()),null,JSON.stringify(x));
 }
 const restricted=fixture('12','120000','2',{...basis,globalScope:'restricted',globalSnapshotDigest:'1'.repeat(64)});
 assert.equal(prepareRecognitionLoanPaymentPair(restricted.proof,restricted.source,restricted.b,restricted.isIssued,budget()),null);
 assert.equal(prepareRecognitionLoanPaymentPair(p,source,b,f.isIssued,recognitionWorkBudget(1000,()=>0,1)),null);
 retireRecognitionExtractionSource(source);
 assert.equal(prepareRecognitionLoanPaymentPair(p,source,b,f.isIssued,budget()),null);
});

test('a different plan, extra output or wrong branch leaves no pair authority; revocation between native calls suppresses both outputs',async()=>{
 const g=await graph(),[annuity,differentiated]=g.pair.nodes;
 const changed=[
  {...annuity,variant:'related_loan_rate_changes'},
  {...annuity,parameters:{...annuity.parameters,'loan.annualRate':'18'}},
  {...annuity,requestedOutputs:[recognitionResultKey,'loan.payment']},
  {...annuity,proof:'model_only' as const},
  {...annuity,operation:'loan_modes'},
 ];
 for(const node of changed)
  await assert.rejects(compileRecognitionPlan({...g.input,nodes:[node,differentiated]},g.planProof,budget()),/ANALYZER_GRAPH_(?:NODE_PROOF|UNREGISTERED_SIGNATURE)/u);
 const singleton=await compileRecognitionPlan({...g.input,nodes:[annuity]},g.planProof,budget());
 assert.ok(singleton.envelope);
 assert.equal(isIssuedRecognitionLoanPaymentPairPlan(g.pair,singleton.envelope),false);
 assert.equal(isIssuedRecognitionLoanPaymentPairPlan(g.pair,structuredClone(g.plan)),false);
 assert.equal(isIssuedRecognitionLoanPaymentPairPlan(structuredClone(g.pair),g.plan),false);
 let used=0;
 const fenced=await executeRecognitionPlan(g.plan,{...g.ports,async invoke(...args){
  const r=await g.ports.invoke(...args);used++;retireRecognitionExtractionSource(g.source);return r;
 }},budget());
 assert.equal(used,1);assert.equal(fenced.status,'stale');assert.deepEqual(fenced.outputs,[]);
 assert.deepEqual(fenced.metrics,{invocations:1,materializations:0});
});
