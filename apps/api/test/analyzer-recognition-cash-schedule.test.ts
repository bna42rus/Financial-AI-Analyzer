import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { evaluateChecks, parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { recognitionExecutionKey, recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionNativeCalculator } from '../src/analyzer-recognition-native-calculators.ts';
import { recognitionNativePublicText } from '../src/analyzer-recognition-display-policy.ts';
import { compileRecognitionPlan, recognitionStepDescriptor } from '../src/analyzer-recognition-plan.ts';
import type { VerifiedRecognitionNode } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import type { CalculatorResult } from '../../../packages/analyzer/src/calculators.ts';

const budget=()=>recognitionWorkBudget(1000,()=>0);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const key='exec:compute:cashflow:cash_schedule';
const current=async()=>true, reject=async()=>false;
const file=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url));
const scenarios=parseAcceptanceFixture(file.toString('utf8')).scenarios.filter(s=>s.id.startsWith('cash-plan-and-shortage-'));
const baseline=scenarios[0]!.turns[0]!.text;
function issued(text:string, ownBasis:JsonObject=basis, entities:{name:string;id:string;role:string}[]=[]){
  const frame={requestId:'recognition-cash-schedule',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(ownBasis)};
  const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
  assert.equal(result.status,'issued',text);
  return result.source;
}
async function graph(text:string, outputs?:VerifiedRecognitionNode['requestedOutputs']){
  const source=issued(text);
  const proof=bindRecognitionCalculatorQuery(source,basis,budget());assert.equal(proof.status,'proven',JSON.stringify(proof));
  const node=outputs?{...proof.node,requestedOutputs:outputs}:proof.node;
  const graph=await compileRecognitionPlan({...proof.frame,basis,nodes:[node],bindings:[]},{
    current,verifyBinding:reject, verifyNode:async(n,d,frame,b)=>
      frame.sourceDigest===source.frame.sourceDigest&&frame.requestId===source.frame.requestId&&frame.basisDigest===source.frame.basisDigest&&
      isDeepStrictEqual(node,n)&&d.key===key&&verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,b),
  },budget());
  assert.ok(graph.envelope);
  const plan=graph.envelope;
  const result=await executeRecognitionPlan(plan,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
    verifyResultBinding:reject,validateMaterialized:async(_step,_d,sources)=>sources.length===0,
    materialize:async()=>{throw Error('UNEXPECTED_CASH_SCHEDULE_REFERENCE');},classifyError:async()=>'global',
  },budget());
  return {source,proof,plan,result};
}

test('complete manual cash schedule uses the real local binder and native C09 ports for the four original public first turns',async()=>{
  assert.equal(createHash('sha1').update('blob '+file.length+'\0').update(file).digest('hex'),
    '7dd0c47c377aabea13f40746f0255f3c96cc2b7a');
  assert.equal(scenarios.length,4);
  for(const scenario of scenarios){
    const first=scenario.turns[0]!;
    assert.equal(first.route,'server');
    const {source,proof,plan,result}=await graph(first.text);
    assert.deepEqual(proof.semantic.tasks.map(({action,subject,operation})=>({action,subject,operation})),
      [{action:'compute',subject:'cashflow',operation:'cash_schedule'}]);
    assert.equal(recognitionExecutionKey(proof.node),key);
    assert.deepEqual(plan.plan.outputs,[{ref:proof.node.id,output:recognitionResultKey}]);
    assert.equal(plan.bindings.length,0);
    assert.equal(recognitionStepDescriptor(plan,plan.plan.steps[0]!).outputs.find(o=>o.key===recognitionResultKey)?.reference,false);
    assert.equal(result.status,'ok');assert.deepEqual(result.metrics,{invocations:1,materializations:0});
    const fact=result.outputs[0]?.outputs[0]?.fact;
    assert.ok(fact?.quality==='exact'&&fact.type==='display_result'&&!fact.referenceEligible);
    assert.deepEqual(fact.provenance.sourceReceipts,[]);
    const calculation=fact.value as unknown as CalculatorResult, cap=recognitionNativeCalculator('cash_schedule')!;
    assert.equal(cap.displayOnly,true);
    const answer={calculation,text:recognitionNativePublicText(cap,calculation)};
    assert.match(answer.text,/^По введённому плану/u);
    assert.equal(answer.text.match(/Реальные счета и сохранённые платежи не использованы\./gu)?.length,1);
    assert.throws(()=>recognitionNativePublicText(recognitionNativeCalculator('deposit')!,calculation),
      /ANALYZER_RECOGNITION_PRESENTATION_INVALID/);
    assert.match(answer.text,/Внутридневной порядок поступлений и списаний не задан. Учтены только указанные события./u);
    assert.deepEqual(evaluateChecks({answer},first.checks),[],scenario.id);
    retireRecognitionExtractionSource(source);
  }
});

test('same-day events retain separately grounded roles, amounts and original UTF-16 source spans',async()=>{
  const text=' \t'+scenarios.find(s=>s.id.endsWith('-conversational'))!.turns[0]!.text.replace('12000 рублей','12\u00a0000 рублей');
  const {source,proof}=await graph(text);
  const expected=[
    ['calendar.events.date','2026-12-12','2026-12-12'],['calendar.events.kind','расход','expense'],
    ['calendar.events.amount','12\u00a0000 рублей','1200000'],['calendar.events.amount','рублей','1200000'],
  ];
  const first=proof.obligations.filter(x=>x.atom.path.length===4&&x.atom.path[2]===0);
  assert.deepEqual(first.map(o=>[o.atom.path[3],text.slice(o.start,o.end),o.atom.normalized]),expected);
  const second=proof.obligations.filter(x=>x.atom.path.length===4&&x.atom.path[2]===1);
  assert.equal(second[0]?.atom.normalized,first[0]?.atom.normalized);
  assert.equal(second[1]?.atom.normalized,'income');
  assert.ok(second[0]!.start>first.at(-1)!.end,'equal day labels are attached to different physical occurrences');
  const params=proof.expectedTask.parameters as JsonObject, rows=params['calendar.events'] as JsonObject[];
  for(const changed of [
    {...rows[0]!,'calendar.events.amount':'12000'},
    {...rows[0]!,'calendar.events.date':'2026-12-13'},
    {...rows[0]!,'calendar.events.kind':'income'},
  ])assert.equal(verifyRecognitionCalculatorCandidate(proof,{...proof.expectedTask,parameters:{...params,
    'calendar.events':[changed,...rows.slice(1)]}},budget()),false);
  assert.equal(verifyRecognitionCalculatorCandidate(proof,{...proof.expectedTask,parameters:{...params,
    'calendar.events':[rows[1]!,rows[0]!,...rows.slice(2)]}},budget()),false);
  assert.equal(verifyRecognitionCalculatorCandidate(proof,{...proof.expectedTask,operation:'cashflow_calendar'},budget()),false);
  assert.equal(bindRecognitionCalculatorQuery(structuredClone(source),basis,budget()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorQuery(source,{...basis,testOtherBasis:'changed'},budget()).status,'unresolved');
  retireRecognitionExtractionSource(source);
  assert.equal(verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,budget()),false);
});

test('rejects missing, contradictory, externally sourced or unstated fields; never a recurring obligation, effect or segment',()=>{
  for(const text of [
    baseline+'; создай напоминание',
    baseline+'; начальная сумма 2000 рублей',
    baseline+'; считай, что это обязательства из банка',
    baseline.replace('2026-12-10 расход 6000 рублей','2026-12-10 расход неизвестно'),
    baseline.replace('2026-12-10 расход 6000 рублей','после зарплаты расход 6000 рублей'),
    baseline.replace('5000 рублей','остаток на моих счетах'),
    baseline.replace('5000 рублей','5000'),
    baseline.replace('5000 рублей','５000 рублей'),
    baseline.replace('6000 рублей','⁶000 рублей'),
    baseline.replace('6000 рублей','6000'),
    baseline.replace('6000 рублей','6000 долларов'),
    baseline.replace('2026-12-10 расход','2026-02-31 расход'),
    baseline.replace('начиная с 2026-12-10','начиная с 0000-01-01'),
    baseline.replace('по дату 2026-12-20','по дату 0000-01-01'),
    baseline.replace('2026-12-10 расход','0000-01-01 расход'),
    baseline.replace('; по дату 2026-12-20',''),
    baseline.replace('; события','; события из выписки'),
    baseline.replace('Кассовый план','Выполни платежи'),
    baseline+' / ', 'Покажи ближайшие обязательные платежи по известным графикам',
    'Составь кассовый план до следующей зарплаты',
  ])assert.equal(bindRecognitionCalculatorQuery(issued(text),basis,budget()).status,'unresolved',text);
  const restricted={...basis,globalRevision:1,globalScope:'restricted',globalSnapshotDigest:'b'.repeat(64)};
  assert.equal(bindRecognitionCalculatorQuery(issued(baseline,restricted),restricted,budget()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorQuery(issued(baseline,basis,[{name:'расход',id:'account-with-colliding-name',role:'account'}]),
    basis,budget()).status,'unresolved');
  const appended=baseline+'; отдельно: посчитай 12% от 200 рублей';
  assert.equal(bindRecognitionCalculatorQuery(issued(appended),basis,budget(),{start:0,end:baseline.length,id:'part-1'}).status,'unresolved');
});

test('financial date-bound errors stay local and no scalar output or Reference can be certified',async()=>{
  for(const [text,reason] of [
    [baseline.replace('2026-12-17 расход','2026-12-21 расход'),'calculator_cash_event_outside_period'],
    [baseline.replace('по дату 2026-12-20','по дату 2026-12-09'),'calculator_cash_period_invalid'],
  ] as const){
    const {result}=await graph(text);
    assert.equal(result.status,'unavailable');
    assert.deepEqual(result.metrics,{invocations:1,materializations:0});
    assert.deepEqual(result.outputs[0]?.outputs[0]?.fact,{quality:'unavailable',reason});
  }
  for(const requested of ['cash_schedule.ending','cash_schedule.shortfall']){
    const {result}=await graph(baseline,[requested]);
    assert.equal(result.status,'unavailable');
    assert.deepEqual(result.outputs[0]?.outputs[0]?.fact,{quality:'unavailable',reason:'calculator_output_not_certified'});
  }
});

const manual='Покажи прогноз по введённому плану: остаток на начало плана: 1000,00 рублей; начало плана: 28 февраля 2028 года; конец плана: 2 марта 2028 года; введённые платежи: 2 марта 2028 года: поступление 1000 рублей / 29 февраля 2028 года — списание 750 рублей / 29 февраля 2028 года — списание 750 рублей / 1 марта 2028 года: поступление 10 рублей / 1 марта 2028 года: списание 10 рублей / 28 февраля 2028 года расход 200 рублей';
test('fully written civil dates and separate syntactically identical planned events reach the original cash schedule wire',async()=>{
 const {proof,plan,result}=await graph(manual);
 const p=plan.plan.steps[0]!.inputs;
 assert.ok(p&&typeof p==='object'&&!Array.isArray(p));
 assert.equal(p['calendar.asOf'],'2028-02-28');assert.equal(p['calendar.through'],'2028-03-02');
 const events=p['calendar.events'] as JsonObject[];
 assert.deepEqual(events.map(r=>[r['calendar.events.date'],r['calendar.events.kind'],r['calendar.events.amount']]),[
  ['2028-03-02','income','100000'],['2028-02-29','expense','75000'],['2028-02-29','expense','75000'],
  ['2028-03-01','income','1000'],['2028-03-01','expense','1000'],['2028-02-28','expense','20000'],
 ]);
 const duplicates=proof.obligations.filter(x=>x.atom.path.length===4&&[1,2].includes(Number(x.atom.path[2]))&&
  x.atom.path[3]==='calendar.events.date');
 assert.deepEqual(duplicates.map(d=>manual.slice(d.start,d.end)),['29 февраля 2028 года','29 февраля 2028 года']);
 assert.ok(duplicates[0]!.end<duplicates[1]!.start);
 const fact=result.outputs[0]?.outputs[0]?.fact;
 assert.ok(fact?.quality==='exact'&&!fact.referenceEligible);
 const calculation=fact.value as unknown as CalculatorResult;
 assert.ok(calculation.kind==='cash_schedule');
 assert.deepEqual(calculation.days,[
  {date:'2028-02-28',amountMinor:'-20000',closingMinor:'80000'},
  {date:'2028-02-29',amountMinor:'-150000',closingMinor:'-70000'},
  {date:'2028-03-01',amountMinor:'0',closingMinor:'-70000'},
  {date:'2028-03-02',amountMinor:'100000',closingMinor:'30000'},
 ]);
 assert.deepEqual(calculation.metrics.map(m=>m.value),['30000','-70000','70000','170000']);
});
test('a clearly hypothetical manual schedule does not infer a civil year, actual source, recurrence or endpoint semantics',()=>{
 for(const bad of [
  manual.replace('29 февраля 2028 года','29 февраля 2027 года'),
  manual.replace('29 февраля 2028 года','29 февраля'),
  manual.replace('2 марта 2028 года: поступление','2 марта: поступление'),
  manual.replace('начало плана: 28 февраля 2028 года','начало плана: завтра'),
  manual.replace('конец плана: 2 марта 2028 года','до даты 2 марта 2028 года'),
  manual.replace('поступление 1000 рублей','поступление из выписки 1000 рублей'),
  manual.replace('750 рублей /','750 рублей каждый месяц /'),
  manual.replace('остаток на начало плана: 1000,00 рублей','остаток на начало плана: мой фактический остаток'),
  manual.replace('введённые платежи:','введённые платежи из раздела «План платежей»:'),
  manual+'; добавь реальные обязательства',
 ])assert.equal(bindRecognitionCalculatorQuery(issued(bad),basis,budget()).status,'unresolved',bad);
});
