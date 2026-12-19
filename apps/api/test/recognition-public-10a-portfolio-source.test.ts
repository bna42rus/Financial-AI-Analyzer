import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { invokeRecognitionCalculator } from '../src/analyzer-recognition-calculators.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionNativeCalculator } from '../src/analyzer-recognition-native-calculators.ts';
import { compileRecognitionPlan, recognitionStepDescriptor } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb');
const original:string=JSON.parse(raw.toString()).scenarios.find((x:{id:string})=>x.id==='portfolio-cashflows').turns[0].text;
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const cap=recognitionNativeCalculator('portfolio_cashflow')!;
const allowed=async()=>true,deny=async()=>false;
function issue(text:string,entities:readonly {name:string;id:string;role:string}[]=[]){
  const frame={requestId:'approved-portfolio-source',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const x=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
  assert.equal(x.status,'issued');
  return x.source;
}
const bind=(text:string)=>bindRecognitionCalculatorQuery(issue(text),basis,budget());
function proven(text:string){
  const p=bind(text);
  assert.equal(p.status,'proven',JSON.stringify(p));
  return p;
}
function evaluate(text:string){
  const proof=proven(text),r=invokeRecognitionCalculator(cap.key,cap.variant,proof.node.parameters!,budget());
  assert.ok('metrics' in r);
  return {proof,r,params:proof.node.parameters!,cf:proof.node.parameters!['investment.cashflow'] as JsonObject};
}

test('original B055 uses the whole signed decimal and the exact native indexed schedule',()=>{
  const {proof,r,params,cf}=evaluate(original);
  assert.equal(proof.node.operation,'portfolio_cashflow');assert.equal(proof.expectedTask.operation,'investment_projection');
  assert.deepEqual(proof.node.requestedOutputs,[recognitionResultKey]);
  assert.equal(params['investment.initial'],'5000000');assert.equal(params['investment.monthlyAddition'],'1000000');
  assert.deepEqual(cf['investment.coupons'],[
    {'investment.coupons.month':'1','investment.coupons.amount':'100000'},
    {'investment.coupons.month':'2','investment.coupons.amount':'200000'},
  ]);
  assert.deepEqual(cf['investment.priceShocks'],[{'investment.priceShocks.month':'2','investment.priceShocks.changePercent':'-10'}]);
  const amount=proof.obligations.find(o=>o.atom.path.join('.')===
    'parameters.investment.cashflow.investment.priceShocks.0.investment.priceShocks.changePercent'&&o.end-o.start===3);
  assert.equal(original.slice(amount!.start,amount!.end),'-10');
  assert.equal(r.metrics[4]!.metricId,'ending');assert.equal(r.metrics[4]!.value,'6690000');
  assert.equal(r.metrics.find(m=>m.metricId==='contributed')?.value,'7000000');
  assert.equal(r.metrics.find(m=>m.metricId==='coupons')?.value,'300000');
  assert.match(cap.render(r),/не прогноз/u);
});

test('same calculator semantics for reordered fields, whole signed decimal variants and named cadence',()=>{
  const pieces=original.slice(original.indexOf(':')+1).split(';');
  const nested=pieces.pop()!.split('|');
  const other='Рассчитай инвестиционный денежный поток: '+[
    ...pieces.reverse().map(p=>p.trim()),
    [nested[0]!,...nested.slice(1).reverse()].map(p=>p.trim()).join(' | '),
  ].join('; ');
  assert.deepEqual(evaluate(other).params,evaluate(original).params);
  const variant=original.replace('50000 рублей','50 000,05 ₽').replace('годовая доходность 0%','годовая доходность +0,50% годовых')
    .replace('10000 рублей','10000 рублей в месяц').replace('годовая комиссия 0%','годовая комиссия 0% годовых')
    .replace('инфляция: 12%','инфляция: 12% годовых')
    .replace('2: -10%','1 = +5% / 2: − 10,50%');
  const {proof,params,cf}=evaluate(variant);
  assert.equal(params['investment.initial'],'5000005');assert.equal(params['investment.changePercent'],'0.5');
  assert.deepEqual(cf['investment.priceShocks'],[
    {'investment.priceShocks.month':'1','investment.priceShocks.changePercent':'5'},
    {'investment.priceShocks.month':'2','investment.priceShocks.changePercent':'-10.5'},
  ]);
  assert.ok(proof.obligations.some(o=>o.atom.unit==='percent_per_year'&&variant.slice(o.start,o.end)==='годовых'));
  assert.ok(proof.obligations.some(o=>o.atom.unit==='month'&&variant.slice(o.start,o.end)==='в месяц'));
});

test('a known instrument, truly stated empty schedules, and absent optional assumptions remain distinct',()=>{
  const prefix=original.split('условия выплат')[0]!;
  for(const [text,kind] of [['деньги','cash'],['вклад','deposit']] as const){
    const src=prefix.replace('100 рублей','0 рублей')+'условия выплат '+text;
    const {cf,r}=evaluate(src);
    assert.deepEqual(cf,{'investment.instrument':kind});
    assert.equal(r.input.kind,'portfolio_cashflow');
    assert.ok(!Object.hasOwn(r.input.cashflow,'taxRatePercent'));
    assert.match(cap.render(r),/Инфляция не задана и не учтена/u);
  }
  const {cf,r}=evaluate(prefix+'условия выплат портфель | купоны: без выплат | изменения цены: нет');
  assert.deepEqual(cf,{'investment.instrument':'portfolio','investment.coupons':[],'investment.priceShocks':[]});
  assert.equal(r.input.kind,'portfolio_cashflow');
  assert.ok(!Object.hasOwn(r.input.cashflow,'taxRatePercent'));
  assert.equal(r.metrics.find(m=>m.metricId==='tax')?.value,'0','unchanged internal applied-withholding metric');
  const snapshot=structuredClone(r);
  const display=cap.render(r);
  assert.match(display,/Налог не задан и не учтён/u);
  assert.match(display,/Итог после заданных издержек без учёта налога/u);
  assert.doesNotMatch(display,/Расчётный налог —/u);
  assert.deepEqual(r,snapshot,'text projection cannot change the calculation wire');
  const explicit=evaluate(prefix+'условия выплат портфель | купоны: без выплат | изменения цены: нет | налог: 0%').r;
  assert.equal(explicit.input.kind,'portfolio_cashflow');
  assert.equal(explicit.input.cashflow.taxRatePercent,'0');
  assert.match(cap.render(explicit),/Расчётный налог — 0,00 ₽/u);
  assert.doesNotMatch(cap.render(explicit),/Налог не задан и не учтён/u);
  assert.match(cap.render(r),/Инфляция не задана и не учтена/u);
  assert.equal(bind(prefix+'условия выплат портфель | купоны: без выплат').status,'unresolved');
  assert.equal(bind(prefix+'условия выплат портфель | изменения цены: нет').status,'unresolved');
});

test('unknown, incomplete, duplicate, actual or misleading terms cannot become an exact portfolio',()=>{
  for(const [from,to] of [
    ['портфель |','облигации |'],['портфель |','вклад |'],['портфель |','«портфель» |'],
    ['срок 2 месяца','срок 2'],['срок 2 месяца','срок 2 недели'],['годовая доходность','доходность'],
    ['годовая комиссия','месячная комиссия'],['ежемесячное пополнение','пополнение'],
    ['10000 рублей','10000'],['50000 рублей','50000 USD'],['0%; комиссия','0% в месяц; комиссия'],
    ['100 рублей; срок','100 рублей в год; срок'],['1: 1000 рублей','1: 1000'],['1: 1000 рублей','1: 0 рублей'],
    ['1: 1000 рублей','1:1000 рублей'],['1: 1000 рублей','2: 1000 рублей'],
    ['2: -10%','2:10%'],['2: -10%','2: -10% годовых'],['2: -10%','2: -10% / 2: 10%'],
    ['2: -10%','3: -10%'],['2: -10%','2: -101%'],['2: -10%','2: -10% - 5%'],
    ['2: -10%','2: -+10%'],['2: -10%','2: 10 - 5%'],['2: -10%','2: -10'],
    ['2: -10%','от 2 до 3: -10%'],['режим купонов: отдельно','режим купонов: автоматически'],
    [' | режим купонов: отдельно',''],[' | база доходности: без купонов',''],
    ['база доходности: без купонов','база доходности: с купонами'],['налог: 10%','налог: ставка банка'],
    ['налог: 10%','налог: 10% | налог: 5%'],['2: -10%','2: -10%; посчитай деньги на моем счете'],
    ['Инвестиционная траектория:','Инвестиционная траектория моего портфеля:'],
  ] as const){
    const text=original.replace(from,to);
    assert.notEqual(text,original,from);
    assert.equal(bind(text).status,'unresolved',text);
  }
  const shadow=issue(original,[{name:'портфель',role:'account',id:'an-existing-portfolio'}]);
  assert.equal(bindRecognitionCalculatorQuery(shadow,basis,budget()).status,'unresolved');
});

test('source authority rejects changed assumptions, sparse arrays, or stale/forged witness',()=>{
  const source=issue(original),p=bindRecognitionCalculatorQuery(source,basis,budget());
  assert.equal(p.status,'proven');
  assert.equal(verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget()),true);
  const positive=structuredClone(p.expectedTask);
  const cfg=(positive.parameters as JsonObject)['investment.cashflow'] as JsonObject;
  (cfg['investment.priceShocks'] as JsonObject[])[0]!['investment.priceShocks.changePercent']='10';
  assert.equal(verifyRecognitionCalculatorCandidate(p,positive,budget()),false);
  const missing=structuredClone(p.expectedTask);
  delete ((missing.parameters as JsonObject)['investment.cashflow'] as JsonObject)['investment.taxRate'];
  assert.equal(verifyRecognitionCalculatorCandidate(p,missing,budget()),false);
  const sparse=structuredClone(p.expectedTask);
  const coupons=((sparse.parameters as JsonObject)['investment.cashflow'] as JsonObject)['investment.coupons'] as JsonObject[];
  delete coupons[0];
  assert.equal(verifyRecognitionCalculatorCandidate(p,sparse,budget()),false);
  assert.equal(verifyRecognitionCalculatorCandidate(structuredClone(p),p.expectedTask,budget()),false);
  retireRecognitionExtractionSource(source);
  assert.equal(verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget()),false);
});

test('sealed original input executes once, publishes only display and denies direct substitution or scalar outputs',async()=>{
  const p=proven(original);
  const {envelope}=await compileRecognitionPlan({...p.frame,basis,nodes:[p.node],bindings:[]},{
    current:allowed,verifyBinding:deny,
    verifyNode:async(node,descriptor,_frame,work)=>isDeepStrictEqual(node,p.node)&&descriptor.owner==='portfolio_cashflow'&&
      verifyRecognitionCalculatorCandidate(p,p.expectedTask,work),
  },budget());
  assert.ok(envelope);
  const port=recognitionCalculatorExecutionPorts();
  const result=await executeRecognitionPlan(envelope,{...port,current:allowed,claimExecution:allowed,verifyResultBinding:deny,
    validateMaterialized:async(_step,_d,sources)=>sources.length===0,
    materialize:async()=>{throw Error('UNEXPECTED_NATIVE_REFERENCE');},classifyError:async()=> 'global',
  },budget());
  assert.equal(result.status,'ok');assert.deepEqual(result.metrics,{invocations:1,materializations:0});
  assert.deepEqual(result.outputs[0]!.outputs.map(x=>x.key),[recognitionResultKey]);
  const fact=result.outputs[0]!.outputs[0]!.fact;
  assert.equal(fact?.quality,'exact');assert.equal(fact.referenceEligible,false);
  const native=fact.value as unknown as {metrics:{value:string}[]};
  assert.equal(native.metrics[4]!.value,'6690000');

  const step=envelope.plan.steps[0]!,d=recognitionStepDescriptor(envelope,step)!;
  const changed=structuredClone(step);delete ((changed.inputs as JsonObject)['investment.cashflow'] as JsonObject)['investment.priceShocks'];
  const swapped=await port.invoke(changed,d,[],envelope,budget());
  assert.equal(swapped.status,'unavailable');
  assert.deepEqual(swapped.outputs[recognitionResultKey],{quality:'unavailable',reason:'calculator_output_not_certified'});
  const extra={...p.node,requestedOutputs:[recognitionResultKey,'portfolio_cashflow.ending']};
  const fake=await compileRecognitionPlan({...p.frame,basis,nodes:[extra],bindings:[]},{
    current:allowed,verifyNode:allowed,verifyBinding:allowed,
  },budget());
  assert.ok(fake.envelope,'syntactically registered output alone is not a C09 Ref proof');
  const fakeStep=fake.envelope.plan.steps[0]!;
  const denied=await port.invoke(fakeStep,recognitionStepDescriptor(fake.envelope,fakeStep)!,[],fake.envelope,budget());
  assert.equal(denied.status,'unavailable');assert.equal(denied.outputs['portfolio_cashflow.ending']?.quality,'unavailable');
});
