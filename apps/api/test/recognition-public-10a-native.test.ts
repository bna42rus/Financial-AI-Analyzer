import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { publicCashBrowserFirstTurnCase,publicNativeBrowserOriginal } from '../../../scripts/run-recognition-public-10a.mjs';
import { loadRecognitionRegression } from '../../../scripts/analyzer-recognition-regression.ts';
import { parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { bindRecognitionCalculatorQuery } from '../src/analyzer-recognition-calculator-binding.ts';
import { invokeRecognitionCalculator } from '../src/analyzer-recognition-calculators.ts';
import { recognitionExecutionKey,recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionPublicationVersion } from '../src/analyzer-recognition-publication.ts';
import { recognitionCheckpointVersion } from '../src/analyzer-recognition-read-contract.ts';
import { recognitionDigest,recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonValue } from '../src/analyzer-recognition-wire.ts';
import type { Native10AExpected } from './recognition-public-10a-native.ts';
import { public10aBrowserConfirmableOracle,readPublic10aBrowserSchemas,verifiedPublic10aBrowserCalculation,verifiedPublic10aBrowserReload } from './recognition-public-10a-browser-native-proof.ts';
import { public10aCashScheduleSource } from './recognition-public-10a-cash-schedule.ts';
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
 const execution={status:'ok',metrics:{invocations:1,materializations:0},nodeStates:[[id,'ok']],outputs:[{id,status:'ok',outputs:[{key:recognitionResultKey,fact:{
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

const amountCheck=(name:string,value:string)=>({id:name,path:'answer.calculation.'+name,op:'eq' as const,value});
function depositFacts(capitalization:boolean):Native10AExpected {
 return {status:'completed',checks:[amountCheck('kind','deposit'),amountCheck('input.principalRubles','100000'),
  {id:'months',path:'answer.calculation.input.months',op:'eq',value:2},
  {id:'capitalization',path:'answer.calculation.input.capitalization',op:'eq',value:capitalization},
  amountCheck('endingMinor',capitalization?'10201000':'10200000'),amountCheck('interestMinor',capitalization?'201000':'200000')]};
}
function zeroLoanFacts(mode:'annuity'|'differentiated'):Native10AExpected {
 return {status:'completed',checks:[amountCheck('input.payment',mode),amountCheck('principalMinor','12000000'),
  amountCheck('interestMinor','0'),amountCheck('regularPaymentMinor','1000000'),amountCheck('totalPaidMinor','12000000'),
  {id:'length',path:'answer.calculation.rows',op:'length',value:12},amountCheck('rows.11.closingMinor','0')]};
}
const fourNative:[string,string,Native10AExpected][]=[
 ['deposit','Вклад 100000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией.',depositFacts(true)],
 ['deposit','Вклад 100000 рублей под 12% годовых на 2 месяца без капитализации.',depositFacts(false)],
 ['loan','Кредит 120000 рублей под 0% на 1 год, аннуитетный платёж.',zeroLoanFacts('annuity')],
 ['loan','Кредит 120000 рублей под 0% на 1 год, дифференцированный платёж.',zeroLoanFacts('differentiated')],
];
const setBoth=(f:ReturnType<typeof fixture>,edit:(calc:Record<string,unknown>&{rows:Record<string,unknown>[]})=>void)=>{
 const a=f.visibleResponse.body.answer.calculation;
 assert.ok('rows' in a&&Array.isArray(a.rows));
 edit(a as Record<string,unknown>&{rows:Record<string,unknown>[]});
 const t=f.execution.outputs[0]!.outputs[0]!.fact.value;
 Object.assign(t,structuredClone(f.visibleResponse.body.answer.calculation));
};

test('native execution facts separately attest exact frozen money and a complete coherent schedule',()=>{
 for(const [owner,text,expected] of fourNative){
  const f=fixture(owner,text);
  assert.deepEqual(grade10AStructures(f,validators,expected),{...pass,execution_facts:'PASS'},text);
  assert.deepEqual(grade10AStructures(f,validators,f.expected),pass,'an owner or valid Plan is not a financial oracle');
 }
});
test('unchanged money totals and fully re-signed results cannot mask an inconsistent published schedule',()=>{
 const [owner,text,expected]=fourNative[1]!;
 const f=fixture(owner,text);
 // The two old deposit amount checks still pass: shift a kopeck between
 // simple-interest rows, preserving all totals, balances and representation.
 setBoth(f,a=>{a.rows[0]!.interestMinor='100001';a.rows[1]!.interestMinor='99999';});
 f.rebind();
 assert.deepEqual(grade10AStructures(f,validators,expected),{...pass,execution_facts:'FAIL'});
 const [loan,loanText,loanOracle]=fourNative[2]!;
 const g=fixture(loan,loanText);
 // Preserve regular amount, interest, total, row count and ending balance,
 // but displace a kopeck between two later zero-rate equal payments.
 setBoth(g,a=>{
  a.rows[1]!.principalMinor=a.rows[1]!.paymentMinor='1000001';a.rows[1]!.closingMinor='9999999';
  a.rows[2]!.principalMinor=a.rows[2]!.paymentMinor='999999';a.rows[2]!.openingMinor='9999999';
 });
 g.rebind();
 assert.deepEqual(grade10AStructures(g,validators,loanOracle),{...pass,execution_facts:'FAIL'});
});
test('signed unsupported top-level money or malformed assumptions cannot pass the narrow typed execution gate',()=>{
 const [owner,text,expected]=fourNative[0]!;
 for(const edit of [(r:Record<string,unknown>)=>{r.extraRevenueMinor='1000';},
                     (r:Record<string,unknown>)=>{r.assumptions=[];}]){
  const f=fixture(owner,text);setBoth(f,edit);f.rebind();
  assert.deepEqual(grade10AStructures(f,validators,expected),{...pass,execution_facts:'FAIL'});
 }
});

test('bad frozen money, absent frozen output paths, and synthetic unmatched route never award execution facts',()=>{
 const [owner,text,expected]=fourNative[0]!;
 const wrongMoney={...expected,checks:expected.checks.map(c=>c.id==='endingMinor'?amountCheck('endingMinor','10201001'):c)};
 assert.deepEqual(grade10AStructures(fixture(owner,text),validators,wrongMoney),{...pass,execution_facts:'FAIL'});
 for(const missing of [
  {...expected,checks:expected.checks.filter(c=>c.id!=='interestMinor')},
  {...expected,checks:expected.checks.map(c=>c.id==='endingMinor'?{...c,value:10201000}:c)},
  {...expected,checks:[...expected.checks,amountCheck('unknownMinor','7')]},
  {...expected,checks:[...expected.checks,{id:'report',path:'answer.report.totalMinor',op:'eq' as const,value:'10201000'}]},
  {...expected,checks:[...expected.checks,amountCheck('endingMinor','10201000')]},
 ])assert.deepEqual(grade10AStructures(fixture(owner,text),validators,missing),pass);
 const f=fixture(owner,text);
 f.stageJournal.observedReservations=1;
 assert.deepEqual(grade10AStructures(f,validators,expected),pass);
 f.stageJournal.observedReservations=0;
 setBoth(f,a=>{a.endingMinor='1020100';}); // published digest not refreshed
 assert.deepEqual(grade10AStructures(f,validators,expected),{semantic_schema:'FAIL',plan_types_graph:'FAIL'});
});
test('a proved positive-rate loan or contextual/native result cannot borrow the zero-loan execution grade',()=>{
 const [owner,text,expected]=fourNative[2]!;
 const f=fixture(owner,text.replace('0%','10% годовых'));
 assert.deepEqual(grade10AStructures(f,validators,expected),pass);
 const g=fixture(owner,text);
 g.semantic.mode='calculator_clarification';
 assert.deepEqual(grade10AStructures(g,validators,expected),{semantic_schema:'NOT_RUN',plan_types_graph:'NOT_RUN'});
});

const publicPackage=process.env.CASHNEURO_PUBLIC_10A_PACKAGE;
if(publicPackage)test('approved archive keeps the isolated Chromium cash slice a three-turn case',()=>{
 const turns=loadRecognitionRegression(publicPackage,readFileSync(publicPackage+'/migration-index.json','utf8'))
  .filter(row=>row.caseId===publicCashBrowserFirstTurnCase);
 assert.deepEqual(turns.map(t=>t.turn),[1,2,3]);
 assert.ok(turns.every(t=>t.fixture.corpus==='public_dev'&&t.fixture.dataSet==='empty_workspace'&&t.expected.route==='server'));
 const scope=readPublic10aBrowserSchemas(publicPackage), first=turns[0]!.expected;
 const proof=fixture('cash_schedule',first.text);
 assert.equal(verifiedPublic10aBrowserCalculation(proof,scope,first)?.kind,'cash_schedule');
 for(const follow of turns.slice(1))assert.equal(verifiedPublic10aBrowserCalculation(proof,scope,follow.expected),null);
});
if(publicPackage)test('all four exact public 10A fixtures support the native execution grade without modifying the oracle',()=>{
 const turns=loadRecognitionRegression(publicPackage,readFileSync(publicPackage+'/migration-index.json','utf8'));
 const ids=['deposit-base','deposit-no-capitalization','annuity-zero','differentiated-zero'];
 for(const [index,id] of ids.entries()){
  const turn=turns.find(t=>t.caseId==='empty-calculators-and-routes/'+id&&t.turn===1);
  assert.ok(turn,id);
  const f=fixture(index<2?'deposit':'loan',turn.expected.text);
  assert.deepEqual(grade10AStructures(f,validators,turn.expected),{...pass,execution_facts:'PASS'},id);
 }
});

const frozenGoalFixture=()=>parseAcceptanceFixture(readFileSync(new URL(
 '../../../docs/architecture/analyzer-v2/fixtures/empty-calculators-and-routes.json',import.meta.url),'utf8'
)).scenarios;
const frozenGoals=()=>frozenGoalFixture().filter(s=>s.id==='goal-monthly'||s.id.startsWith('saving-goal-'));
const frozenGoalTerms=()=>frozenGoalFixture().filter(s=>s.id.startsWith('goal-term-'));

test('five untouched public 10A fixed goals independently certify complete extents, typed Plan and zero-rate schedule',()=>{
 const original=frozenGoals();
 assert.equal(original.length,5);
 for(const scenario of original){
  assert.equal(scenario.turns.length,1);
  const t=scenario.turns[0]!,f=fixture('savings_goal',t.text);
  assert.deepEqual(grade10AStructures(f,validators,t),{...pass,execution_facts:'PASS'},scenario.id);
  assert.deepEqual(grade10AStructures(f,validators,f.expected),pass,'a proved Plan with only a kind oracle is not enough');
 }
});

test('same-deadline forged goals, typed unit claims, incomplete or untyped oracle cannot pass the independent gate',()=>{
 const t=frozenGoals().find(s=>s.id==='goal-monthly')!.turns[0]!;
 for(const alter of [
  (f:ReturnType<typeof fixture>)=>{
   const arm=f.proof.obligations.find(o=>o.id.endsWith('savings.annualRate:value'))!;
   Object.assign(arm.atom,{unit:'percent_per_year',normalization:undefined});
  },
  (f:ReturnType<typeof fixture>)=>{
   const arm=f.proof.obligations.find(o=>o.id.endsWith('savings.initialCapital:role'))!;
   Object.assign(arm,{end:arm.end-1});
  },
 ]){const f=fixture('savings_goal',t.text);alter(f);
  assert.deepEqual(grade10AStructures(f,validators,t),{semantic_schema:'PASS',plan_types_graph:'FAIL'});
 }
 for(const change of [
  // The unchanged legacy monthly and ending numbers still match: an extra
  // kopeck is moved between two periods in *both* re-signed results.
  (r:Record<string,unknown>&{rows:Record<string,unknown>[]})=>{
   r.rows[0]!.amountMinor='1000001';r.rows[0]!.closingMinor='3000001';r.rows[1]!.amountMinor='999999';
  },
  (r:Record<string,unknown>)=>{(r.metrics as Record<string,unknown>[])[1]!.metricId='actual_transfer';},
  (r:Record<string,unknown>)=>{(r.metrics as Record<string,unknown>[])[1]!.unit='count';},
  (r:Record<string,unknown>)=>{r.hiddenNetAmountMinor='10000';},
 ]){const f=fixture('savings_goal',t.text);setBoth(f,change);f.rebind();
  assert.deepEqual(grade10AStructures(f,validators,t),{...pass,execution_facts:'FAIL'});
 }
 const smaller={...t,checks:t.checks.filter(c=>c.id!=='total')};
 assert.deepEqual(grade10AStructures(fixture('savings_goal',t.text),validators,smaller),pass);
 const wrong={...t,checks:t.checks.map(c=>c.id==='total'?{...c,value:'12000001'}:c)};
 assert.deepEqual(grade10AStructures(fixture('savings_goal',t.text),validators,wrong),{...pass,execution_facts:'FAIL'});
 const annual=fixture('savings_goal',
  'Сколько откладывать к цели: ставка: 12% годовых; горизонт накопления: 1 месяц; имеющиеся накопления: 10000 рублей; цель накопления: 15000 рублей?');
 assert.deepEqual(grade10AStructures(annual,validators,{...t,checks:t.checks.map(c=>c.id==='monthly'?{...c,value:'490000'}:
  c.id==='total'?{...c,value:'1500000'}:c.id==='schedule'?{...c,value:1}:c)}),pass,
  'a positive-rate goal cannot borrow the zero-rate execution grade');
});

test('four original goal_term fixtures certify the independent first-hit proof, including a funded empty schedule',()=>{
 const original=frozenGoalTerms();assert.equal(original.length,4);
 for(const scenario of original){
  const t=scenario.turns[0]!,f=fixture('goal_term',t.text);
  assert.deepEqual(grade10AStructures(f,validators,t),{...pass,execution_facts:'PASS'},scenario.id);
  assert.deepEqual(grade10AStructures(f,validators,f.expected),pass,'a proved Plan with only a kind oracle is still not money evidence');
 }
 const positive=fixture('goal_term','Сколько месяцев до цели: ставка накоплений: 12% годовых; начальный капитал: 10000 рублей; взнос в месяц: 4000 рублей; целевая сумма: 18000 рублей?');
 assert.deepEqual(grade10AStructures(positive,validators,positive.expected),pass);
});

test('a later or missing term is not certified by a synchronized fictional schedule, wrong cadence or incomplete old oracle',()=>{
 const t=frozenGoalTerms().find(s=>s.id==='goal-term-baseline')!.turns[0]!;
 const late=fixture('goal_term',t.text);
 setBoth(late,r=>{
  r.rows.push({month:4,amountMinor:'30000',closingMinor:'130000'});
  const metrics=r.metrics as Record<string,unknown>[];
  metrics[2]!.value='4';metrics[3]!.value='130000';
 });late.rebind();
 // Even if an entirely synthetic oracle accepted the extra coherent month
 // and its balance, the typed first-hit check must reject overcontinuation.
 const counter={...t,checks:t.checks.map(c=>c.id==='fact-3'?{...c,value:'4'}:c.id==='fact-4'?{...c,value:'130000'}:c)};
 assert.deepEqual(grade10AStructures(late,validators,counter),{...pass,execution_facts:'FAIL'});
 const cadence=fixture('goal_term',t.text);
 const arm=cadence.proof.obligations.find(o=>o.id.endsWith('savings.monthlyAddition:role'))!;
 Object.assign(arm.atom,{unit:'money_per_month',normalization:undefined});
 assert.deepEqual(grade10AStructures(cadence,validators,t),{semantic_schema:'PASS',plan_types_graph:'FAIL'});
 const noTime={...t,checks:t.checks.filter(c=>c.id!=='fact-3')};
 assert.deepEqual(grade10AStructures(fixture('goal_term',t.text),validators,noTime),pass);
});

test('browser-through verifies actual typed native families, rejects weaker or changed witnesses and funds no model',()=>{
 const original=frozenGoalTerms().find(s=>s.id==='goal-term-boundary')!.turns[0]!;
 const absentProposal={id:'no-proposal',path:'answer.proposal',op:'absent' as const};
 const options=[
  ...fourNative.map(([kind,text,expected])=>({kind,text,expected:{...expected,checks:[...expected.checks,absentProposal]}})),
  {kind:'goal_term',text:original.text,expected:original},
 ];
 for(const {kind,text,expected} of options){
  const synthetic=fixture(kind,text);
  const proof=verifiedPublic10aBrowserCalculation(synthetic,validators,expected);
  assert.equal(proof?.kind,kind);
  if(kind==='goal_term')assert.equal(proof?.rows.length,0);
  assert.equal(verifiedPublic10aBrowserCalculation(synthetic,validators,{...expected,status:'partial'}),null);
  assert.equal(verifiedPublic10aBrowserCalculation(synthetic,validators,{...expected,
   checks:[...expected.checks,{id:'arbitrary-format',path:'answer.presentation.format',op:'eq',value:'table'}]}),null);
  assert.equal(verifiedPublic10aBrowserCalculation({...synthetic,execution:undefined},validators,expected),null);
  synthetic.stageJournal.observedReservations=1;
  assert.equal(verifiedPublic10aBrowserCalculation(synthetic,validators,expected),null);
 }
 const [owner,text,schedule]=fourNative[1]!;
 const wrong=fixture(owner,text);
 setBoth(wrong,a=>{a.rows[0]!.interestMinor='100001';a.rows[1]!.interestMinor='99999';});wrong.rebind();
 assert.equal(verifiedPublic10aBrowserCalculation(wrong,validators,{...schedule,checks:[...schedule.checks,absentProposal]}),null);
});

if(publicPackage)test('browser-through frozen allowlist has 13 original public one-turn read-only native profiles',()=>{
 const turns=loadRecognitionRegression(publicPackage,readFileSync(publicPackage+'/migration-index.json','utf8'));
 const actual=turns.filter(t=>publicNativeBrowserOriginal(t.caseId));
 assert.equal(actual.length,13);
 assert.equal(new Set(actual.map(t=>t.caseId)).size,13);
 const validator=readPublic10aBrowserSchemas(publicPackage);
 for(const turn of actual){
  assert.equal(turn.turn,1);assert.equal(turn.scenario.turns.length,1);assert.equal(turn.fixture.corpus,'public_dev');
  assert.equal(turn.fixture.dataSet,'empty_workspace');assert.equal(turn.expected.route,'server');
  assert.equal(turn.fixture.execution,undefined);assert.ok(public10aBrowserConfirmableOracle(turn.expected));
  const owner=String(turn.expected.checks.find(c=>c.path==='answer.calculation.kind')?.value??'loan');
  const actualProfile=verifiedPublic10aBrowserCalculation(fixture(owner,turn.expected.text),validator,turn.expected);
  assert.equal(actualProfile?.kind,owner,turn.caseId);
 }
});

test('browser reload accepts only the exact current authenticated singleton without private publication fields',()=>{
 const request={id:'synthetic-message',chatId:'synthetic-chat',chatEpoch:'synthetic-epoch',generation:'synthetic-generation',text:'synthetic'};
 const answer={generation:request.generation,revision:'0',text:'original signed answer',calculation:{kind:'goal_term',rows:[]}};
 const message={id:request.id,question:request.text,createdAt:'2026-01-03T11:00:00Z',actionId:null,answer,
  recognitionDisplay:{version:'cashneuro-recognition-transcript/1',kind:'current_verified',generation:request.generation,observedRevision:'0'}};
 const state={chats:[{id:request.chatId,chatEpoch:request.chatEpoch,messages:[message]}]};
 assert.equal(verifiedPublic10aBrowserReload(state,request,answer,'0'),true);
 assert.equal(verifiedPublic10aBrowserReload(state,{...request,chatEpoch:'different'},answer,'0'),false);
 for(const wrong of [
  {...message,recognitionDisplay:{...message.recognitionDisplay,kind:'historical_read_only'}},
  {...message,recognitionDisplay:{...message.recognitionDisplay,observedRevision:'1'}},
  {...message,answer:{...answer,text:'replacement'}},
  {...message,request:{privateDigest:'must not appear'}},
  {...message,actionId:'unauthorized'},
 ])assert.equal(verifiedPublic10aBrowserReload({chats:[{...state.chats[0],messages:[wrong]}]},request,answer,'0'),false);
 assert.equal(verifiedPublic10aBrowserReload({chats:[{...state.chats[0],messages:[message,message]}]},request,answer,'0'),false);
});

function frozenCashSchedules(){
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),
  '716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9');
 const frozen=parseAcceptanceFixture(raw.toString('utf8'));
 assert.equal(frozen.dataSet,'empty_workspace');
 const cases=frozen.scenarios.filter(s=>s.id.startsWith('cash-plan-and-shortage-'));
 assert.equal(cases.length,4);
 return cases;
}

test('independent source and cash schedule grade agrees with each of four unmodified public first turns only',()=>{
 for(const scenario of frozenCashSchedules()){
  const [first,...following]=scenario.turns;
  assert.ok(first);assert.equal(first.route,'server');assert.equal(first.checks.length,8);
  const f=fixture('cash_schedule',first.text);
  assert.deepEqual(grade10AStructures(f,validators,first),{...pass,execution_facts:'PASS'},scenario.id);
  assert.equal(grade10ATerminal(first,f,true).status,'PASS');
  for(const later of following){
   assert.equal(public10aCashScheduleSource(later.text,'calculator'),null);
   assert.deepEqual(grade10AStructures(f,validators,later),{semantic_schema:'PASS',plan_types_graph:'NOT_RUN'});
  }
 }
});

test('browser daily cash admits a proved original first turn, never a frozen continuation or changed signed display',()=>{
 const scenario=frozenCashSchedules().find(s=>s.id==='cash-plan-and-shortage-baseline')!;
 const [first,...following]=scenario.turns;
 assert.ok(first);assert.equal(following.length,2);
 const f=fixture('cash_schedule',first.text),display=verifiedPublic10aBrowserCalculation(f,validators,first);
 assert.ok(display?.kind==='cash_schedule'&&'metrics'in display);
 assert.deepEqual(display.rows,[],'no monthly schedule');
 const expectedDays=first.checks.find(c=>c.id==='daily-rows')?.value;
 assert.deepEqual(display.days,expectedDays);
 assert.equal(display.days?.[0]?.closingMinor,'-100000');
 assert.equal(display.metrics.find(m=>m.metricId==='shortfall')?.value,'100000');
 for(const untouched of following)assert.equal(verifiedPublic10aBrowserCalculation(f,validators,untouched),null);
 setBoth(f,a=>{(a.days as Record<string,unknown>[])[0]!.closingMinor='100000';});f.rebind();
 assert.equal(verifiedPublic10aBrowserCalculation(f,validators,first),null);
});

test('cash source verifier refuses impossible dates, ambiguous money and unowned conditions independently',()=>{
 const original=frozenCashSchedules()[0]!.turns[0]!.text;
 for(const changed of [
  original.replace('2026-12-10','0000-12-10'),
  original.replace('2026-12-20','2026-02-29'),
  original.replace('2026-12-17 расход','2026-12-21 расход'),
  original.replace('5000 рублей','5² рублей'),
  original.replace('6000 рублей','6000'),
  original+'; зарезервируй средства',
  original+'; начальная сумма 5000 рублей',
 ])assert.equal(public10aCashScheduleSource(changed,'calculator'),null,changed);
 const source='Кассовый план: начальная сумма 1\u202f000,30 рублей; начиная с 2028-02-29; по дату 2028-02-29; события 2028-02-29 расход 1,25 рублей';
 const independent=public10aCashScheduleSource(source,'calculator');
 assert.ok(independent);
 assert.equal(independent.native.initialRubles,'1000.3');
 const amount=independent.obligations.find(o=>o.id==='calculator:calendar.events.amount:0');
 assert.equal(source.slice(Number(amount?.start),Number(amount?.end)),'1,25 рублей');
});

test('re-signed cash receipts cannot add financial effects, references, or alter source ownership',()=>{
 const first=frozenCashSchedules()[1]!.turns[0]!;
 for(const alter of [
  (f:ReturnType<typeof fixture>)=>{
   const firstDay=f.proof.obligations.find(o=>o.id.endsWith('calendar.events.date:0'))!;
   const secondDay=f.proof.obligations.find(o=>o.id.endsWith('calendar.events.date:1'))!;
   // These days are textually equal but belong to different raw rows.
   Object.assign(firstDay,{start:secondDay.start,end:secondDay.end});
  },
  (f:ReturnType<typeof fixture>)=>{
   const cash=f.proof.obligations.find(o=>o.id.endsWith('calendar.events.amount:0'))!;
   // Duplicated inline span metadata is not evidence independent of actual O.
   const unit=f.proof.obligations.find(o=>o.id.endsWith('calendar.events.amount:0:unit'))!;
   Object.assign(cash,{unit:{start:unit.start,end:unit.end}});
  },
  (f:ReturnType<typeof fixture>)=>{
   const cash=f.proof.obligations.find(o=>o.id.endsWith('calendar.events.amount:0'))!;
   Object.assign(cash,{value:cash.atom.normalized});
  },
  (f:ReturnType<typeof fixture>)=>{f.origin.sourceReceipts=['indirect'];},
  (f:ReturnType<typeof fixture>)=>{f.execution.outputs[0]!.outputs[0]!.fact.referenceEligible=true;},
  (f:ReturnType<typeof fixture>)=>{f.execution.metrics.materializations=1;},
  (f:ReturnType<typeof fixture>)=>{Object.assign(f.visibleResponse.body.answer,{analysis:{pretendedScope:true}});},
  (f:ReturnType<typeof fixture>)=>{Object.assign(f.visibleResponse.body.answer,{proposal:{pretendedAction:true}});},
 ]){
  const f=fixture('cash_schedule',first.text);alter(f);f.rebind();
  assert.deepEqual(grade10AStructures(f,validators,first),{semantic_schema:'PASS',plan_types_graph:'FAIL'});
 }
 const f=fixture('cash_schedule',first.text);
 f.stageJournal.observedReservations=1;
 assert.deepEqual(grade10AStructures(f,validators,first),pass,'No economical zero-model grade from claimed local route alone');
});

test('re-signed cash facts and a matching but wrong old oracle cannot invent a balance, omit a zero day, or alter units',()=>{
 const first=frozenCashSchedules().find(s=>s.id.endsWith('boundary'))!.turns[0]!;
 for(const edit of [
  (r:Record<string,unknown>)=>{const days=r.days as Record<string,unknown>[];days[0]!.amountMinor='-99999';},
  (r:Record<string,unknown>)=>{(r.days as unknown[]).pop();},
  (r:Record<string,unknown>)=>{(r.metrics as Record<string,unknown>[])[0]!.unit='count';},
  (r:Record<string,unknown>)=>{(r.metrics as Record<string,unknown>[])[1]!.value='100';},
  (r:Record<string,unknown>)=>{(r.metrics as Record<string,unknown>[])[2]!.value='100';},
  (r:Record<string,unknown>)=>{(r.metrics as Record<string,unknown>[])[3]!.value='100001';},
 ]){
  const f=fixture('cash_schedule',first.text);
  setBoth(f,edit);
  f.rebind();
  const actual=f.visibleResponse.body.answer.calculation as unknown as {days:JsonValue;metrics:{value:string}[]};
  const weakened={...first,checks:first.checks.map(c=>c.id==='daily-rows'?{...c,value:actual.days}:
   c.id.startsWith('cash-metric-')?{...c,value:actual.metrics[Number(c.id.at(-1))]!.value}:c)};
  assert.deepEqual(grade10AStructures(f,validators,weakened),{...pass,execution_facts:'FAIL'});
 }
 const noOracle={...first,checks:first.checks.filter(c=>c.id!=='daily-rows')};
 assert.deepEqual(grade10AStructures(fixture('cash_schedule',first.text),validators,noOracle),pass);
});
