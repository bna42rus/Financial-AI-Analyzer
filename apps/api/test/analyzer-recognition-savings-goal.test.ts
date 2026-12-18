import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { evaluateChecks, parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { calculateFinancial } from '../../../packages/analyzer/src/calculators.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { recognitionExecutionKey, recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import type { VerifiedRecognitionNode } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const zero='Рассчитай необходимый взнос: целевая сумма: 125000,01 рублей; уже накоплено: 5000 рублей; ставка накоплений: 0 процентов годовых; срок накопления: один год';
const annual='Сколько откладывать к цели: ставка: 12% годовых; горизонт накопления: 1 месяц; имеющиеся накопления: 10000 рублей; цель накопления: 15000 рублей?';
const reached='Вычисли взнос для достижения цели: срок 6 месяцев; доходность накоплений 0 процентов годовых; цель накопления двадцать тысяч рублей; начальный капитал двадцать пять тысяч рублей';
function proof(text:string,data:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId:'savings-hypothesis',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(data)};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
 assert.equal(result.status,'issued',text);
 return bindRecognitionCalculatorQuery(result.source,data,budget());
}
async function graph(text:string,override:(n:VerifiedRecognitionNode)=>VerifiedRecognitionNode=n=>n){
 const p=proof(text);assert.equal(p.status,'proven',JSON.stringify({text,p}));
 const node=override(p.node);
 const verifyNode=async(n:VerifiedRecognitionNode)=>isDeepStrictEqual(n,node)&&verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget());
 const reject=async()=>false, current=async()=>true;
 const compiled=await compileRecognitionPlan({requestId:p.frame.requestId,sourceDigest:p.frame.sourceDigest,basis,nodes:[node],bindings:[]},
  {current,verifyNode,verifyBinding:reject},budget());
 assert.ok(compiled.envelope);const plan=compiled.envelope;
 const result=await executeRecognitionPlan(plan,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
  verifyResultBinding:reject,materialize:async()=>{throw Error('UNEXPECTED_REF');},
  validateMaterialized:async(_step,_d,sources)=>sources.length===0,classifyError:async()=>'global'},budget());
 return {p,result};
}
test('explicit goal inputs use the published family and the signed native registered leaf once',async()=>{
 for(const [text,input,monthlyMinor,endingMinor] of [
  [zero,{kind:'savings_goal',targetRubles:'125000.01',initialRubles:'5000',annualRatePercent:'0',months:12},'1000001','12500012'],
  [annual,{kind:'savings_goal',targetRubles:'15000',initialRubles:'10000',annualRatePercent:'12',months:1},'490000','1500000'],
  [reached,{kind:'savings_goal',targetRubles:'20000',initialRubles:'25000',annualRatePercent:'0',months:6},'0','2500000'],
 ] as const){
  const {p,result}=await graph(text);
  assert.equal(p.expectedTask.operation,'goal_contribution');
  assert.equal(recognitionExecutionKey(p.node),'exec:compute:savings:savings_goal');
  assert.equal(p.node.requestedOutputs,undefined);
  assert.equal(result.status,'ok');assert.deepEqual(result.metrics,{invocations:1,materializations:0});
  assert.equal(result.outputs[0]?.outputs[0]?.key,recognitionResultKey);
  const fact=result.outputs[0]?.outputs[0]?.fact;assert.equal(fact?.quality,'exact');
  assert.equal(fact.referenceEligible,false);assert.equal(fact.type,'display_result');
  assert.equal(fact.provenance.calculatorVersion,'cashneuro-scenario/1');assert.equal(fact.provenance.owner,'savings_goal');
  assert.deepEqual(fact.value,calculateFinancial(input));
  const resultValue=fact.value as {metrics:{metricId:string;value:string}[];rows:unknown[]};
  assert.equal(resultValue.metrics.find(m=>m.metricId==='monthly_addition')?.value,monthlyMinor);
  assert.equal(resultValue.metrics.find(m=>m.metricId==='ending')?.value,endingMinor);
  assert.equal(resultValue.rows.length,input.months);
  assert.equal(verifyRecognitionCalculatorCandidate(p,{...p.expectedTask,parameters:{...p.node.parameters,'savings.months':'13'}},budget()),false);
 }
 const p=proof(zero);assert.equal(p.status,'proven');
 const duration=p.obligations.filter(x=>x.atom.role==='savings.months');
 assert.equal(duration.length,2);
 assert.ok(duration.every(x=>x.atom.unit==='year'&&x.atom.normalization==='whole_year_term_to_months'));
});
test('omission, unsupported money conditions, foreign savings and effects never become a proved fixed goal',()=>{
 for(const text of [
  zero.replace('целевая сумма: 125000,01 рублей; ',''),
  zero.replace('уже накоплено: 5000 рублей; ',''),
  zero.replace('ставка накоплений: 0 процентов годовых; ',''),
  zero.replace('; срок накопления: один год',''),
  zero.replace('5000 рублей','деньги на моих счетах'),
  zero.replace('0 процентов годовых','0,01 процентов'),
  zero.replace('0 процентов годовых','0 процентов в месяц'),
  zero.replace('0 процентов годовых','12% в месяц'),
  zero.replace('один год','51 год'),
  zero.replace('один год','365 дней'),
  zero.replace('125000,01 рублей','100000-125000 рублей'),
  zero+'; ежемесячный доход: 100000 рублей',
  zero+'; ставка накоплений: 5 процентов годовых',
  zero+'; разовое пополнение 10000 рублей',
  zero+'; переведи деньги',
  zero.replace('Рассчитай','Внеси'),
  'Сколько откладывать к цели 120000 рублей',
 ])assert.equal(proof(text).status,'unresolved',text);
 assert.equal(proof(zero,{...basis,globalRevision:3,globalScope:'restricted',globalSnapshotDigest:'b'.repeat(64)}).status,'unresolved');
 assert.equal(proof(zero,basis,[{name:'накоплено',id:'unrelated-account',role:'account'}]).status,'unresolved');
});
test('native scenario does not certify reusable money or convert contributions into observed cash',async()=>{
 const {result}=await graph(annual,n=>({...n,requestedOutputs:['savings_goal.monthly_addition']}));
 assert.equal(result.status,'unavailable');
 assert.deepEqual(result.outputs[0]?.outputs[0]?.fact,{quality:'unavailable',reason:'calculator_output_not_certified'});
});

test('inherited complete goal notation proves only exact bare zero against unchanged native checks',async()=>{
 const raw=await readFile(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-calculators-and-routes.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'fd2797cd8f24ad3241fa8ce20edf9ac4e0e989ccb70d01d3cae28551c6941a48');
 const original=parseAcceptanceFixture(raw.toString('utf8')).scenarios
  .filter(s=>s.id==='goal-monthly'||s.id.startsWith('saving-goal-'));
 assert.equal(original.length,5);
 for(const scenario of original){
  assert.equal(scenario.turns.length,1);
  const turn=scenario.turns[0]!;
  const {p,result}=await graph(turn.text);
  const rate=p.obligations.filter(x=>x.atom.role==='savings.annualRate');
  assert.equal(rate.length,2);
  assert.ok(rate.every(x=>x.atom.unit==='percent'&&x.atom.normalization==='explicit_zero_fixed_savings_goal_rate_invariant'));
  const intent=p.obligations.find(x=>x.atom.kind==='intent');
  assert.ok(intent);assert.equal(intent.atom.role,scenario.id==='saving-goal-conversational'?'arithmetic_calculation':'complete_hypothetical_goal');
  assert.equal(result.status,'ok');assert.deepEqual(result.metrics,{invocations:1,materializations:0});
  const f=result.outputs[0]?.outputs[0]?.fact;
  assert.ok(f?.quality==='exact',scenario.id);
  assert.deepEqual(evaluateChecks({answer:{calculation:f.value}},turn.checks),[],scenario.id);
 }
});
test('alternate complete native title permits lexical variants, never implied rate or unnamed intent',()=>{
 const title='Накопить к сроку';
 const goal=`${title}: СРОК: два года; НАЧАЛЬНАЯ  СУММА: пять тысяч рублей; ЦЕЛЬ: 17500,04 рубля; СТАВКА: ноль процентов`;
 const p=proof(goal);assert.equal(p.status,'proven',JSON.stringify(p));
 for(const text of [
  goal.replace(title,'Это не значит «накопить к сроку»'),
  goal.replace(title,'Хочу накопить к сроку'),
  goal.replace(title,'Срок накопления'),
  goal.replace('ноль процентов','0,01%'),
  goal.replace('ноль процентов','0% в месяц'),
  goal.replace('ноль процентов','примерно 0%'),
  goal.replace('СТАВКА: ноль процентов','ставка: неизвестна'),
  goal.replace('; СТАВКА: ноль процентов',''),
  goal+'; гарантировано банком',
  goal+'; цель: 30000 рублей',
 ])assert.equal(proof(text).status,'unresolved',text);
});
