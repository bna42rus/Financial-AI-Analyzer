import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { calculatorGrammarInventory } from '../../../packages/analyzer/src/next/local-calculators.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { invokeRecognitionCalculator } from '../src/analyzer-recognition-calculators.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';

import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionNativeCalculator } from '../src/analyzer-recognition-native-calculators.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb');
const scenarios=JSON.parse(raw.toString()).scenarios;
const original:string=scenarios.find((x:{id:string})=>x.id==='bond-cashflows').turns[0].text;
const budget=()=>recognitionWorkBudget(1000,()=>0);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
function issue(text:string,entities:readonly {name:string;id:string;role:string}[]=[]){
  const frame={requestId:'approved-bond-source',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const x=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
  assert.equal(x.status,'issued');
  return x.source;
}
const bind=(text:string)=>bindRecognitionCalculatorQuery(issue(text),basis,budget());
function evaluate(text:string){
  const proof=bind(text);
  assert.equal(proof.status,'proven',JSON.stringify(proof));
  const cap=recognitionNativeCalculator('bond_cashflow')!;
  return {proof,result:invokeRecognitionCalculator(cap.key,cap.variant,proof.node.parameters!,budget())};
}

test('original B055 bond text supplies exact registered leaves and retains the native result/indexes',()=>{
  const {proof,result}=evaluate(original);
  assert.equal(proof.node.operation,'bond_cashflow');
  assert.equal(proof.node.subject,'bond');
  assert.deepEqual(proof.node.requestedOutputs,[recognitionResultKey]);
  assert.deepEqual(proof.node.parameters!['bond.coupons'],[
    {'bond.coupons.date':'2025-07-01','bond.coupons.amount':'5000'},
    {'bond.coupons.date':'2026-01-01','bond.coupons.amount':'4000'},
  ]);
  assert.equal(proof.node.parameters!['bond.nominal'],'100000');
  assert.equal(proof.node.parameters!['bond.entryFees'],'3000');
  assert.ok('metrics'in result);
  assert.equal(result.metrics[10]!.value,'39000');
  assert.equal(result.days?.length,3);
  assert.deepEqual(result.days?.map(row=>row.date),['2025-01-01','2025-07-01','2026-01-01']);
  const tail=proof.obligations.find(o=>o.atom.path.join('.')==='parameters.bond.coupons.1.bond.coupons.date');
  assert.equal(original.slice(tail!.start,tail!.end),'2026-01-01');
  assert.equal(verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,budget()),true);
  assert.ok(proof.obligations.every(o=>o.start<o.end&&o.end<=original.length));
  const standalonePortfolio=bind(scenarios.find((x:{id:string})=>x.id==='portfolio-cashflows').turns[0].text);
  assert.equal(standalonePortfolio.status,'proven');
  assert.equal(standalonePortfolio.node.operation,'portfolio_cashflow','distinct calculator, not a bond shortcut');
});

test('same explicit shape works with registered titles, reordered declarations, leap day and decimal rubles',()=>{
  const fields=original.slice(original.indexOf(':')+1).split(';');
  const reordered='Посчитай денежные потоки облигаций: '+fields.reverse().join(';');
  const {proof}=evaluate(reordered);
  assert.deepEqual(proof.node.parameters,evaluate(original).proof.node.parameters);
  const grammar=calculatorGrammarInventory().find(c=>c.kind==='bond_cashflow')!;
  assert.ok(grammar.names.includes('денежные потоки облигаций'));
  assert.ok(grammar.fields.find(f=>f.field==='purchasePricePercent')?.labels.includes('чистая цена покупки'));
  const other=original.replace('2025-01-01','2024-02-29').replace('50 рублей','50,01 рубля');
  assert.equal((evaluate(other).proof.node.parameters!['bond.coupons'] as JsonObject[])[0]!['bond.coupons.amount'],'5001');
});

test('explicit zero, explicit opt-out, explicit empty event list, and absent optional comparator differ',()=>{
  const woutComparator=original.replace(/; сравниваемый вклад .+$/u,'');
  const text=woutComparator.replace('комиссия покупки 30 рублей','комиссия покупки 0 рублей')
    .replace('условный налог с купонов 10%','условный налог с купонов не учитывать')
    .replace('условный налог с результата 10%','условный налог с результата 0%')
    .replace('амортизация на бумагу 2025-07-01 200 рублей','амортизация на бумагу нет')
    .replace('купоны на бумагу 2025-07-01 50 рублей / 2026-01-01 40 рублей','купоны на бумагу без выплат');
  const optout=evaluate(text).proof;
  const values=optout.node.parameters!;
  assert.equal((optout.expectedTask.parameters as JsonObject)['bond.couponTax'],'не учитывать');
  assert.equal(verifyRecognitionCalculatorCandidate(optout,optout.expectedTask,budget()),true);
  assert.equal(verifyRecognitionCalculatorCandidate(optout,{...optout.expectedTask,parameters:values},budget()),false);
  assert.equal(values['bond.entryFees'],'0');assert.equal(values['bond.couponTax'],null);
  assert.equal(values['bond.capitalTax'],'0');assert.deepEqual(values['bond.redemptions'],[]);
  assert.deepEqual(values['bond.coupons'],[]);assert.ok(!Object.hasOwn(values,'bond.depositComparison'));
  const cmp=evaluate(original.replace('10% / 0 рублей / 10%','10% / 0 рублей / не учитывать')).proof.node.parameters!;
  assert.deepEqual(cmp['bond.depositComparison'],{'bond.depositComparison.annualRate':'10','bond.depositComparison.fees':'0',
    'bond.depositComparison.taxRate':null});
  for(const [from,to] of [
    ['; условный налог с купонов 10%',''],['условный налог с купонов 10%','условный налог с купонов не задан'],
    ['; комиссия покупки 30 рублей',''],['; НКД при выходе 15 рублей',''],
    ['; амортизация на бумагу 2025-07-01 200 рублей',''],
    ['; купоны на бумагу 2025-07-01 50 рублей / 2026-01-01 40 рублей',''],
    ['10% / 0 рублей / 10%','10% / 0 рублей'],['10% / 0 рублей / 10%','10% в месяц / 0 рублей / 10%'],
  ]) assert.equal(bind(original.replace(from!,to!)).status,'unresolved',from);
});

test('never silently changes denomination, basis, calendar, payoff, monetary domain or a quote',()=>{
  for(const [from,to] of [
    ['1000 рублей','1000'],['1000 рублей','1000 долларов'],['50 рублей','50 рублей всего'],
    ['купоны на бумагу','купоны на все бумаги'],['номинал 1000 рублей','номинал 1000 рублей на весь портфель'],
    ['комиссия покупки 30 рублей','комиссия покупки 30 рублей на бумагу'],
    ['чистая цена покупки','грязная цена покупки'],['чистая цена выхода 90%','чистая цена выхода 90% от начального номинала'],
    ['чистая цена покупки 95%','чистая цена покупки 95% годовых'],
    ['2025-01-01','2025-02-29'],['2025-01-01','01.01'],['2026-01-01;','2025-01-01;'],
    ['2025-07-01 50 рублей','2025-01-01 50 рублей'],['2025-07-01 50 рублей','2026-01-01 50 рублей'],
    ['2025-07-01 50 рублей','2026-01-02 50 рублей'],['2025-07-01 50 рублей','2025-07-01 0 рублей'],
    ['2025-07-01 50 рублей','2025-07-01 1e2 рублей'],['2025-07-01 50 рублей','2025-07-01 50 / 1 рублей'],
    ['2025-07-01 200 рублей','2026-01-01 200 рублей'],['2025-07-01 200 рублей','2025-07-01 1000 рублей'],
    ['выход продажа','выход погашение'],['условный налог с купонов 10%','условный налог с купонов 100,01%'],
    ['выход продажа','выход «продажа»'],['номинал 1000 рублей','номинал из раздела 1'],
    ['купоны на бумагу 2025-07-01 50 рублей / 2026-01-01 40 рублей','купонный график 2025-07-01 / 2026-01-01 / 6 месяцев / 50 рублей / по дню'],
  ]) assert.equal(bind(original.replace(from!,to!)).status,'unresolved',from+' => '+to);
  assert.equal(bind(original+'; покажи мои операции').status,'unresolved');
  assert.equal(bind(original+'; комиссия покупки 0 рублей').status,'unresolved');
  const shadow=issue(original,[{id:'workspace:bond-account',name:'Облигации',role:'account'}]);
  assert.equal(bindRecognitionCalculatorQuery(shadow,basis,budget()).status,'unresolved');
  const full=issue(original);
  assert.equal(bindRecognitionCalculatorQuery(full,basis,budget(),{start:0,end:original.length,id:'part'}).status,'unresolved');
  const proof=bindRecognitionCalculatorQuery(full,basis,budget());
  assert.equal(proof.status,'proven');
  const forged=structuredClone(proof.expectedTask);
  const coupon=(forged.parameters as JsonObject)['bond.coupons'] as JsonObject[];
  coupon[0]!['bond.coupons.amount']='5010';
  assert.equal(verifyRecognitionCalculatorCandidate(proof,forged,budget()),false);
  retireRecognitionExtractionSource(full);
  assert.equal(verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,budget()),false);
});

test('stated tax omission remains a semantic literal and a native null through the sealed display-only Plan',async()=>{
  const text=original.replace('условный налог с купонов 10%','условный налог с купонов не учитывать')
    .replace('10% / 0 рублей / 10%','10% / 0 рублей / не учитывать');
  const bound=bind(text);
  assert.equal(bound.status,'proven');
  const {envelope}=await compileRecognitionPlan({...bound.frame,basis,nodes:[bound.node],bindings:[]},{
    current:async()=>true,
    verifyNode:async(node,descriptor,_frame,work)=>isDeepStrictEqual(node,bound.node)&&descriptor.owner==='bond_cashflow'&&
      verifyRecognitionCalculatorCandidate(bound,bound.expectedTask,work),
    verifyBinding:async()=>false,
  },budget());
  assert.ok(envelope);
  assert.equal((envelope.plan.steps[0]!.inputs as JsonObject)['bond.couponTax'],null);
  const result=await executeRecognitionPlan(envelope,{...recognitionCalculatorExecutionPorts(),
    current:async()=>true,claimExecution:async()=>true,verifyResultBinding:async()=>false,
    validateMaterialized:async(_step,_d,sources)=>sources.length===0,
    materialize:async()=>{throw Error('UNEXPECTED_NATIVE_REFERENCE');},classifyError:async()=> 'global',
  },budget());
  assert.equal(result.status,'ok');assert.deepEqual(result.metrics,{invocations:1,materializations:0});
  const fact=result.outputs[0]!.outputs[0]!.fact;
  assert.equal(fact?.quality,'exact');
  assert.equal(fact.referenceEligible,false);
  const native=fact.value as unknown as {input:{couponTaxPercent:null;capitalTaxPercent:string;depositComparison:{taxPercent:null}},assumptions:string[]};
  assert.equal(native.input.couponTaxPercent,null);assert.equal(native.input.depositComparison.taxPercent,null);
  assert.equal(native.input.capitalTaxPercent,'10');assert.ok(native.assumptions.some(x=>x.includes('Налог с купонов не задан, не учтён.')));
});

test('explicit annual comparator and per-paper accrued interest preserve scoped native values and unique spans',()=>{
  const text=original.replace('НКД при покупке 20 рублей','НКД при покупке 20 рублей на бумагу')
    .replace('НКД при выходе 15 рублей','НКД при выходе 15 рублей на одну бумагу')
    .replace('сравниваемый вклад 10%','сравниваемый вклад 10% годовых');
  const {proof,result}=evaluate(text), baseline=evaluate(original);
  assert.deepEqual(proof.node.parameters,baseline.proof.node.parameters);
  assert.deepEqual(result,baseline.result);
  for(const [role,phrase] of [
    ['bond.purchaseAccrued','на бумагу'],['bond.exitAccrued','на одну бумагу'],
    ['bond.depositComparison.annualRate','годовых'],
  ] as const){
    const hits=proof.obligations.filter(x=>x.atom.role===role&&text.slice(x.start,x.end)===phrase);
    assert.equal(hits.length,1,role);
  }
  for(const [from,to] of [
    ['20 рублей на бумагу','20 долларов на бумагу'],
    ['20 рублей на бумагу','20 рублей за весь пакет'],
    ['20 рублей на бумагу','20 рублей на 10 бумаг'],
    ['20 рублей на бумагу','20 рублей на бумагу всего'],
    ['15 рублей на одну бумагу','15 рублей в месяц'],
    ['10% годовых','10% ежемесячно'],
    ['10% годовых','10% годовых в месяц'],
    ['условный налог с купонов 10%','условный налог с купонов 10% годовых'],
    ['комиссия покупки 30 рублей','комиссия покупки 30 рублей на бумагу'],
    ['0 рублей / 10%','0 рублей на бумагу / 10%'],
  ]) assert.equal(bind(text.replace(from!,to!)).status,'unresolved',to);
});
