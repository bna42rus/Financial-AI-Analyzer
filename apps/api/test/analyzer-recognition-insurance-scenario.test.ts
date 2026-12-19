import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import {financialMetric} from '../../../packages/analyzer/src/financial-metrics.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorQuery,verifyRecognitionCalculatorCandidate} from '../src/analyzer-recognition-calculator-binding.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator,recognitionNativeCalculatorVariant} from '../src/analyzer-recognition-native-calculators.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';

const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const b=()=>recognitionWorkBudget(1000,()=>0,65536),deny=async()=>false,current=async()=>true;
const reference='Страховой сценарий: премия 100 рублей, лимит 1000 рублей, франшиза 100 рублей, вид франшизы безусловная, убыток 500 рублей, событие признано страховым, других исключений нет.';
function scenario(){
 const file=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url));
 assert.equal(createHash('sha256').update(file).digest('hex'),'2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb');
 const fixture=parseAcceptanceFixture(file.toString('utf8'));
 const original=fixture.scenarios.find(s=>s.id==='insurance-explicit-franchise')?.turns[0];
 assert.ok(original);
 return original;
}
function issue(text:string){
 const frame={requestId:'synthetic-insurance-scenario',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const original=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());
 assert.equal(original.status,'issued',text);
 return original.source;
}
async function run(text:string){
 const source=issue(text),proof=bindRecognitionCalculatorQuery(source,basis,b());
 assert.equal(proof.status,'proven',JSON.stringify(proof));
 const cap=recognitionNativeCalculator('insurance_case')!;
 const verified=await compileRecognitionPlan({...proof.frame,basis,nodes:[proof.node],bindings:[]},{current,verifyBinding:deny,
  verifyNode:async(n,d,f,budget)=>n.id===proof.node.id&&f.sourceDigest===proof.frame.sourceDigest&&
   recognitionNativeCalculatorVariant(d,n.variant)===cap&&verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,budget),
 },b());
 assert.ok(verified.envelope);
 const result=await executeRecognitionPlan(verified.envelope,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
  validateMaterialized:async(_step,_d,refs)=>refs.length===0,verifyResultBinding:deny,
  materialize:async()=>{throw Error('UNEXPECTED_INSURANCE_DEPENDENCY');},classifyError:async()=>'global',
 },b());
 assert.equal(result.status,'ok');assert.deepEqual(result.metrics,{invocations:1,materializations:0});
 const [out]=result.outputs[0]!.outputs;
 assert.ok(out);assert.equal(out.key,recognitionResultKey);assert.equal(out.fact.quality,'exact');
 assert.equal(out.fact.referenceEligible,false);assert.equal(out.fact.provenance.owner,'insurance_case');
 const calculation=out.fact.value as CalculatorResult;
 const display=cap.render(calculation);
 assert.match(display,/сценарий по условиям/iu);assert.match(display,/Это не обещание выплаты страховщиком/u);
 return {source,proof,display,calculation};
}

test('the frozen insurance case does not infer a RUB unit; its explicitly denominated counterpart matches the money oracle',async()=>{
 const original=scenario();
 const unresolved=bindRecognitionCalculatorQuery(issue(original.text),basis,b());
 assert.deepEqual(unresolved,{status:'unresolved',reason:'insurance_amount_requires_explicit_rub'});
 const {source,proof,calculation}=await run(reference);
 assert.deepEqual(proof.expectedTask,{action:'compute',subject:'insurance',operation:'insurance_case',parameters:{
  'insurance.premium':'10000','insurance.insuredLimit':'100000','insurance.deductible':'10000',
  'insurance.deductibleKind':'unconditional','insurance.loss':'50000'}});
 assert.deepEqual(evaluateChecks({answer:{calculation}},original.checks),[]);
 const premises=proof.obligations.filter(x=>x.atom.role.startsWith('insurance_assumption:'));
 assert.deepEqual(premises.map(p=>reference.slice(p.start,p.end)),['событие признано страховым','других исключений нет']);
 assert.ok(premises.every(p=>p.atom.scope==='hypothetical'));
 assert.equal(verifyRecognitionCalculatorCandidate(structuredClone(proof),proof.expectedTask,b()),false);
 assert.equal(verifyRecognitionCalculatorCandidate(proof,{...proof.expectedTask,parameters:{...proof.node.parameters,
  'insurance.deductibleKind':'conditional'}},b()),false);
 retireRecognitionExtractionSource(source);
 assert.equal(verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,b()),false);
});

test('the same local calculus caps a conditional payout and distinguishes an exact threshold from absence of terms',async()=>{
 const inputs='Рассчитай гипотетический страховой сценарий: иных исключений нет; убыток: 120,23 ₽; вид франшизы: условная; франшиза 100 ₽; событие признано страховым; страховой лимит: 100,12 ₽; страховая премия 9,91 ₽.';
 const {calculation}=await run(inputs);
 assert.equal(financialMetric(calculation,'payout','money'),'10012');
 assert.equal(financialMetric(calculation,'shortfall','money'),'2011');
 assert.equal(financialMetric(calculation,'cost','money'),'3002');
 const atThreshold=(await run(inputs.replace('120,23 ₽','100 ₽'))).calculation;
 assert.equal(financialMetric(atThreshold,'payout','money'),'0');
 assert.equal(financialMetric(atThreshold,'shortfall','money'),'10000');
 assert.equal(financialMetric(atThreshold,'cost','money'),'10991');
});

test('unknown or actual policy conditions and foreign, duplicated or differently typed terms never produce a plan',()=>{
 for(const text of [
  reference.replace('Страховой сценарий','Рассчитай выплату по моему полису'),
  reference.replace('Страховой сценарий','Подай заявление на страховую выплату'),
  reference.replace('100 рублей','100 долларов'),reference.replace('500 рублей','500'),
  reference.replace('франшиза 100 рублей','франшиза 10%'),reference.replace('убыток 500 рублей','убыток −500 рублей'),
  reference.replace('вид франшизы безусловная','вид франшизы с исключениями'),
  reference.replace('вид франшизы безусловная, ',''),
  reference.replace('событие признано страховым','событие не признано страховым'),
  reference.replace('событие признано страховым','если событие признано страховым, ищи мой полис'),
  reference.replace('событие признано страховым, ',''),
  reference.replace('других исключений нет','не знаю, есть ли исключения'),
  reference.replace(/\.$/u,'?'),
  reference.replace('франшиза 100 рублей, вид','франшиза 100 рублей; вид').replace('событие признано страховым, других исключений нет.','других исключений нет; событие признано страховым?'),
  reference.replace('других исключений нет','других исключений нет, кроме затопления'),
  reference.replace('других исключений нет','других исключений нет; иных исключений нет'),
  reference.replace('франшиза 100 рублей','франшиза 100 рублей, франшиза 400 рублей'),
  reference.replace('событие признано страховым','«событие признано страховым»'),
  reference.replace('других исключений нет','других исключений нет; перечисли деньги'),
 ]){
  assert.equal(bindRecognitionCalculatorQuery(issue(text),basis,b()).status,'unresolved',text);
 }
});
