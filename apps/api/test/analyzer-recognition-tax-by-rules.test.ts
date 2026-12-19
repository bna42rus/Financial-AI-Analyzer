import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import test from 'node:test';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorQuery,verifyRecognitionCalculatorCandidate} from '../src/analyzer-recognition-calculator-binding.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {recognitionCalculatorSlot} from '../src/analyzer-recognition-calculators.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator} from '../src/analyzer-recognition-native-calculators.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const key='exec:compute:tax:tax_by_rules';
const original='Налог по заданным правилам: доход 1000 рублей, необлагаемая сумма 100 рублей, ступени до 500 рублей 10% / остальное 20%, округление до копеек.';
function issue(text:string,entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId:'synthetic-tax-assumptions',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
 assert.equal(s.status,'issued');return s.source;
}
const current=async()=>true,deny=async()=>false;
const noRef=async()=>{throw Error('UNEXPECTED_TAX_REFERENCE');};
const runtime=()=>({...recognitionCalculatorExecutionPorts(),current,claimExecution:current,verifyResultBinding:deny,materialize:noRef,
 validateMaterialized:async(_step:unknown,_d:unknown,links:readonly unknown[])=>links.length===0,classifyError:async()=>'global' as const});
async function graph(text:string){
 const source=issue(text),proof=bindRecognitionCalculatorQuery(source,basis,budget());assert.equal(proof.status,'proven',text);
 const {envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:[proof.node],bindings:[]},{current,verifyBinding:deny,
  verifyNode:async(n,d,f,w)=>d.key===key&&f.sourceDigest===source.frame.sourceDigest&&
   isDeepStrictEqual(n,proof.node)&&verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,w)},budget());
 assert.ok(envelope);return {source,proof,envelope};
}
const amount=(o:JsonObject,key:string)=>(o.metrics as JsonObject[]).find(m=>m.metricId===key)?.value;
test('exact tax_by_rules pays no model or effects, supports field order, two roundings, scales and finite coverage',async()=>{
 const cases=[
  [original,'13000'],
  [original.replace('доход 1000 рублей','доход до вычета 1000 рублей'),'13000'],
  [original.replace('остальное 20%','сверх последнего порога 20%'),'13000'],
  [original.replace('до 500 рублей 10% / остальное 20%','остальное 20%'),'18000'],
  ['Рассчитайте налог по заданным ставкам: шкала налога: остаток базы — 10%; округление налога до копейки; доход до вычета 105,05 ₽; налоговое освобождение 0 ₽','1051'],
  ['Расчёт налога по ступеням: необлагаемая сумма 0 рублей; округление до целого рубля; доход 105,05 ₽; пороговые ставки: остальное: 10 процентов','1100'],
  ['Налог по заданным правилам: доход 100 рублей, необлагаемая сумма 100 рублей, ставки неизвестны, округление до рубля',null],
  ['Налог по заданным правилам: доход 100 рублей; необлагаемая сумма 110 рублей; ступени до 10 рублей 2%; округление до рубля','0'],
  ['Налог по заданным правилам: доход две тысячи рублей; необлагаемая сумма 0 рублей; ступени до одной тысячи рублей: 5,0% / до 2000 рублей — 10%; округление до копейки','15000'],
 ] as const;
 for(const [text,expected] of cases){
  if(expected===null){assert.equal(bindRecognitionCalculatorQuery(issue(text),basis,budget()).status,'unresolved');continue;}
  const g=await graph(text);
  assert.deepEqual(g.envelope.plan.outputs,[{ref:'calculator',output:'result.display'}]);
  const execution=await executeRecognitionPlan(g.envelope,runtime(),budget());
  assert.equal(execution.status,'ok');assert.deepEqual(execution.metrics,{invocations:1,materializations:0});
  const fact=execution.outputs[0]!.outputs[0]!.fact;assert.equal(fact.quality,'exact');
  assert.equal(fact.referenceEligible,false);assert.equal(fact.type,'display_result');
  const native=fact.value as JsonObject;
  assert.equal(amount(native,'tax'),expected,text);
  assert.match(recognitionNativeCalculator('tax_by_rules')!.render(native as unknown as CalculatorResult),/Применимость.*не подтверждается/u);
 }
});
test('a proved open band stays source wording in Semantic and becomes structural null only in the native Plan',async()=>{
 const {source,proof,envelope}=await graph(original);
 const params=proof.expectedTask.parameters as JsonObject,bands=params['tax.bands'] as JsonObject[];
 assert.deepEqual(bands,[{'tax.bands.upTo':'50000','tax.bands.rate':'10'},{'tax.bands.upTo':'остальное','tax.bands.rate':'20'}]);
 assert.deepEqual(envelope.plan.steps[0]!.inputs,{...params,'tax.bands':[bands[0],{...bands[1],'tax.bands.upTo':null}]});
 const cap=proof.obligations.find(o=>o.atom.role==='explicit_open_final_band')!;
 assert.equal(source.evidence.text.slice(cap.start,cap.end),'остальное');
 const relative=await graph(original.replace('остальное 20%','сверх последнего порога 20%'));
 const relativeBands=(relative.proof.expectedTask.parameters as JsonObject)['tax.bands'] as JsonObject[];
 assert.equal(relativeBands[1]!['tax.bands.upTo'],'сверх последнего порога');
 assert.deepEqual(relative.envelope.plan.steps[0]!.inputs,envelope.plan.steps[0]!.inputs);
 assert.equal(recognitionCalculatorSlot(key,'registered',['tax.bands',0,'tax.bands.upTo'],budget()),undefined,'arbitrary references cannot narrow this union');
 assert.equal(recognitionCalculatorSlot(key,'registered',['tax.bands',20,'tax.bands.upTo'],budget(),'explicit_tax_cap_rubles'),undefined);
 const changed={...proof.expectedTask,parameters:{...params,'tax.bands':[bands[1]!,bands[0]!]}};
 assert.equal(verifyRecognitionCalculatorCandidate(proof,changed,budget()),false);
 assert.equal(verifyRecognitionCalculatorCandidate(structuredClone(proof),proof.expectedTask,budget()),false);
 retireRecognitionExtractionSource(source);
 assert.equal(verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,budget()),false);
});
test('closed income, explicit exemption, ordered complete bracket coverage and units are required; legal tax is not this capability',()=>{
 for(const [find,replace] of [
  ['доход 1000 рублей','налогооблагаемый доход 1000 рублей'],
  ['доход 1000 рублей','доход для налога 1000 рублей'],
  ['доход 1000 рублей','налоговая база 1000 рублей'],
  ['1000 рублей','1000'],['1000 рублей','1000 долларов'],['необлагаемая сумма 100 рублей, ',''],
  ['необлагаемая сумма 100 рублей','вычет автоматически'],['округление до копеек','округление как обычно'],
  [', округление до копеек',''],['до 500 рублей','до 500'],['до 500 рублей','до 0 рублей'],
  ['10%','101%'],['10%','-10%'],['10%','10% годовых'],['остальное 20%','остальное -20%'],
  ['до 500 рублей 10%','до 500 рублей -10%'],['остальное 20%','остальное —20%'],
  ['до 500 рублей 10% / остальное 20%','сверх последнего порога 20%'],
  ['до 500 рублей 10% / остальное 20%','остальное 10% / сверх последнего порога 20%'],
  [' / остальное 20%',''],['остальное 20%','до 500 рублей 20%'],['остальное 20%','до 450 рублей 20%'],
  ['до 500 рублей 10% / остальное 20%','остальное 20% / до 500 рублей 10%'],
  ['до 500 рублей 10% / остальное 20%','остальное 20% / остальное 10%'],
  ['остальное 20%','остальное ставка по закону'],['доход 1000 рублей','доход своего счёта'],
  ['округление до копеек','округление до копеек; налоговый год 2025'],
  ['округление до копеек','округление до копеек; удержи налог'],['Налог по заданным правилам','Налог по закону'],
 ] as const){
  const q=original.replace(find,replace);assert.notEqual(q,original);
  assert.equal(bindRecognitionCalculatorQuery(issue(q),basis,budget()).status,'unresolved',q);
 }
 const t=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8'));
 const realLawSource=t.scenarios.find((s:{id:string})=>s.id==='source-tax-year').turns[0].text;
 assert.equal(bindRecognitionCalculatorQuery(issue(realLawSource),basis,budget()).status,'unresolved');
 const fixed=issue(original);assert.equal(bindRecognitionCalculatorQuery(fixed,{...basis,globalRevision:1},budget()).status,'unresolved');
 assert.equal(bindRecognitionCalculatorQuery(fixed,basis,budget(3)).status,'unresolved');
 assert.equal(bindRecognitionCalculatorQuery(issue(original,[{id:'current-account',role:'account',name:'Остальное'}]),basis,budget()).status,'unresolved');
});
test('bounded tax branch maximum and display-only policy do not expose a composable tax Ref',async()=>{
 const rows=Array.from({length:20},(_,i)=>'до '+(i+1)*100+' рублей 10%');
 const input=original.replace('до 500 рублей 10% / остальное 20%',rows.join(' / '));
 const g=await graph(input);
 const output=await executeRecognitionPlan(g.envelope,runtime(),budget());assert.equal(output.status,'ok');
 assert.equal(bindRecognitionCalculatorQuery(issue(input.replace('2000 рублей 10%','2000 рублей 10% / остальное 1%')),basis,budget()).status,'unresolved');
 const checked=await compileRecognitionPlan({...g.source.frame,basis,nodes:[{...g.proof.node,requestedOutputs:['tax_by_rules.tax']}],bindings:[]},{
  current,verifyBinding:deny,verifyNode:current,
 },budget());
 assert.ok(checked.envelope);
 const rejected=await executeRecognitionPlan(checked.envelope,runtime(),budget());
 assert.equal(rejected.status,'unavailable');
 assert.deepEqual(rejected.outputs[0]!.outputs[0]!.fact,{quality:'unavailable',reason:'calculator_output_not_certified'});
});
