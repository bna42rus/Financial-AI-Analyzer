import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';
import test from 'node:test';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionKey,recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {verifiesRecognitionDisplayMetadata} from '../src/analyzer-recognition-display-policy.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator,recognitionSavingsScheduleFixtureCapability,resolveRecognitionSavingsScheduleFixture}
 from '../src/analyzer-recognition-native-calculators.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import {proveRecognitionSavingsScheduleSource as prove,verifyRecognitionSavingsScheduleSource as verify} from '../src/analyzer-recognition-savings-schedule-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=(n=65_536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:3,
 globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64)};
const key='exec:compute:savings:savings_schedule';
const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json',import.meta.url));
const scenarios=parseAcceptanceFixture(raw.toString()).scenarios.filter(x=>x.id.startsWith('goal-price-change-'));
const baseline=scenarios[0]!.turns[0]!.text;
function issued(text:string,b:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
 const basisDigest=recognitionDigest(b),frame={requestId:'synthetic-savings-schedule',sourceDigest:recognitionDigest(text),basisDigest};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest,complete:true,entities},budget());assert.equal(result.status,'issued',text);
 return result.source;
}
async function graph(text:string){
 const source=issued(text),proof=prove(source,basis,budget());assert.ok(proof,text);
 const {envelope}=await compileRecognitionPlan({...proof.frame,basis,nodes:[proof.node],bindings:[]},{current:async()=>true,
  verifyBinding:async()=>false,verifyNode:async(n,d,f)=>f.sourceDigest===proof.frame.sourceDigest&&
  f.basisDigest===proof.frame.basisDigest&&d.key===key&&d.adapter==='calculator'&&same(n,proof.node)&&
    verify(proof,source,f.basis,proof.expectedTask)},budget());
 assert.ok(envelope);assert.equal(recognitionExecutionKey(proof.node),key);
 assert.deepEqual(envelope.plan.outputs,[{ref:proof.node.id,output:recognitionResultKey}]);assert.deepEqual(envelope.bindings,[]);
 const step=envelope.plan.steps[0]!;
 assert.deepEqual(recognitionStepDescriptor(envelope,step).outputs.find(o=>o.key===recognitionResultKey),
  {key:recognitionResultKey,type:'display_result',reference:false});
 // Execute exactly the sealed registered input in the independent native
 // codec; this does not enable or fake the production HTTP adapter.
 const calculation=invokeRecognitionCalculator(key,'registered',step.inputs as JsonObject,budget());
 assert.equal(calculation.kind,'savings_schedule');
 return {source,proof,calculation,envelope};
}

test('unchanged four A09-10 opening turns match all original calculation assertions in a sealed native-only test',async()=>{
 assert.equal(createHash('sha256').update(raw).digest('hex'),'c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1');
 assert.equal(scenarios.length,4);let checked=0;
 for(const scenario of scenarios){
  const first=scenario.turns[0]!,{source,proof,calculation}=await graph(first.text);
  assert.equal(first.route,'server');assert.deepEqual(proof.source.rate.literal.normalization,'explicit_zero_savings_schedule_rate_invariant');
  assert.equal(proof.source.rate.literal.sourceUnit,'percent','do not pretend bare 0% explicitly says annual');
  assert.equal(proof.source.rate.literal.normalizedValue,'0');assert.equal(proof.source.additions.rows.length,4);
  const checks=first.checks.filter(x=>x.path.startsWith('answer.calculation.'));
  assert.equal(checks.length,22,'route, no-mutation and follow-up are deliberately not attested by pure execution');
  assert.deepEqual(evaluateChecks({answer:{calculation}},checks),[],scenario.id);checked+=checks.length;
  retireRecognitionExtractionSource(source);
 }
 assert.equal(checked,88);assert.equal(recognitionNativeCalculator('savings_schedule'),undefined,'no runtime activation');
});

test('roles may be reordered; original Unicode literals and per-month contributions remain distinct',async()=>{
 const text='Рассчитайте накопления с нерегулярными взносами: взносы в конце месяцев 2:1\u202f200,50 ₽ / 1:пятьсот рублей; '+
  'горизонт накопления: 3 месяца; ставка накоплений: 12 процентов годовых; начальный капитал: 300 рублей';
 const {source,proof,calculation}=await graph(text);
 assert.equal(proof.source.target,undefined);assert.equal(proof.source.rate.literal.sourceUnit,'percent_per_year');
 assert.equal(proof.source.additions.timing,'end_of_model_month');
 assert.deepEqual(proof.source.additions.rows.map(x=>[x.month.value,text.slice(x.amount.spans.value.start,x.amount.spans.value.end),
   x.amount.normalizedValue,x.amount.path]),[
  ['2','1\u202f200,50','120050',['savings.additions',0,'savings.additions.amount']],
  ['1','пятьсот','50000',['savings.additions',1,'savings.additions.amount']],
 ]);
 const compact=proof.source.additions.rows[0]!.compoundEnvelope;assert.ok(compact);
 assert.equal(text.slice(compact.start,compact.end),'2:1\u202f200,50');
 assert.equal(proof.source.additions.rows[1]!.compoundEnvelope,undefined);
 assert.deepEqual(calculation.input,{kind:'savings_schedule',initialRubles:'300',annualRatePercent:'12',months:3,
   additions:[{month:2,amountRubles:'1200.5'},{month:1,amountRubles:'500'}]});
 assert.ok('rows' in calculation);
 assert.deepEqual(calculation.rows.map(row=>'month' in row?[row.month,row.amountMinor,row.closingMinor]:null),[
  [1,'50000','80300'],[2,'120050','201153'],[3,'0','203165'],
 ]);
 const p=proof.expectedTask.parameters as JsonObject,events=p['savings.additions'] as JsonObject[];
 assert.equal(verify(proof,source,basis,{...proof.expectedTask,parameters:{...p,'savings.additions':[...events].reverse()}}),false);
 assert.equal(verify(structuredClone(proof),source,basis,proof.expectedTask),false);
 assert.equal(verify(proof,structuredClone(source),basis,proof.expectedTask),false);
 retireRecognitionExtractionSource(source);
 assert.equal(verify(proof,source,basis,proof.expectedTask),false);
});

test('typed capital, goal and indexed additions share one exact finite RUB scale policy',async()=>{
 const text='График накоплений: начальная сумма 2,35 тыс. рублей; срок 3 месяца; ставка 0%; '+
  'цель 0,005001 млн ₽; пополнения в конце месяца 1: 0,00001 тыс. ₽ / 2: два с половиной тыс. руб.';
 const {source,proof,calculation}=await graph(text);
 assert.deepEqual(calculation.input,{kind:'savings_schedule',initialRubles:'2350',targetRubles:'5001',annualRatePercent:'0',months:3,
  additions:[{month:1,amountRubles:'0.01'},{month:2,amountRubles:'2500'}]});
 assert.ok('rows' in calculation);
 assert.equal(calculation.rows.at(-1)?.closingMinor,'485001');
 const scales=proof.obligations.filter(row=>row.atom.normalization==='explicit_single_money_scale_v1'&&/^(?:тыс|млн)\.?$/u.test(text.slice(row.start,row.end)));
 assert.deepEqual(scales.map(x=>[x.atom.path,x.atom.normalized]),[
  [['parameters','savings.initialCapital'],'235000'],[['parameters','savings.target'],'500100'],
  [['parameters','savings.additions',0,'savings.additions.amount'],'1'],[['parameters','savings.additions',1,'savings.additions.amount'],'250000'],
 ]);
 for(const [from,to] of [['2,35 тыс. рублей','2 тысячи тыс. рублей'],['0,005001 млн ₽','0,000000001 млн ₽'],
  ['два с половиной тыс. руб.','два с половиной тыс. долларов'],['0,00001 тыс. ₽','0,00001 тыс. ₽ в месяц']]){
  const wrong=text.replace(from!,to!);assert.equal(prove(issued(wrong),basis,budget()),null,wrong);
 }
 retireRecognitionExtractionSource(source);
});

test('missing or approximate money/term/rate, cross-role or live funds, and unsupported timing refuse closed',()=>{
 for(const text of [
  baseline.replace('начальная сумма 10000 рублей; ',''),
  baseline.replace('срок 4 месяца','срок около 4 месяцев'),
  baseline.replace('цель 50000 рублей','цель примерно 50000 рублей'),
  baseline.replace('ставка 0%; ',''),
  baseline.replace('ставка 0%','ставка 12%'),
  baseline.replace('ставка 0%','ставка 0% в месяц'),
  baseline.replace('ставка 0%','ставка 12% в месяц'),
  baseline.replace('ставка 0%','ставка 1000,01% годовых'),
  baseline.replace('начальная сумма 10000 рублей','начальная сумма по остатку счета'),
  baseline.replace('начальная сумма 10000 рублей','начальная сумма 10000 рублей со счёта'),
  baseline.replace('начальная сумма 10000 рублей','начальная сумма 10000 долларов'),
  baseline.replace('цель 50000 рублей','цель 50000 рублей; цель 60000 рублей'),
  baseline.replace('1:10000','0:10000'),baseline.replace('1:10000','2:10000'),
  baseline.replace('1:10000','5:10000'),baseline.replace('1:10000','+1:10000'),
  baseline.replace('1:10000','1,5:10000'),baseline.replace('1:10000','первый:10000'),
  baseline.replace('1:10000','1:30'),baseline.replace('1:10000','1:1:10000'),baseline.replace('1:10000','1:10_000'),
  baseline.replace('1:10000','1:10e3'),baseline.replace('1:10000','１:10000'),
  baseline.replace('1:10000 рублей','1:10000 рублей в месяц'),
  baseline.replace('в конце месяца','в начале месяца'),
  baseline.replace('в конце месяца','в конце каждого месяца'),
  baseline.replace('; пополнения в конце месяца','; списания в конце месяца'),
  baseline.replace(/ 1:10000.+/u,''),
  baseline+' Переведи деньги.',
 ]){
  assert.equal(prove(issued(text),basis,budget()),null,text);
 }
 const protectedBasis={...basis,globalScope:'restricted'};
 assert.equal(prove(issued(baseline,protectedBasis),protectedBasis,budget()),null);
 assert.equal(prove(issued(baseline),{...basis,globalRevision:4},budget()),null);
 const entity=issued(baseline,basis,[{name:'накоплений',id:'synthetic-hidden-account',role:'account'}]);
 assert.equal(prove(entity,basis,budget()),null);
 assert.equal(prove(issued(baseline),basis,budget(3)),null);
});


test('an ambiguous compact clock is not sliced, but separated explicit model index and RUB amount are distinct evidence',async()=>{
 const compact=baseline.replace('1:10000','1:30'),separate=baseline.replace('1:10000','1: 30');
 assert.equal(prove(issued(compact),basis,budget()),null);
 const {proof}=await graph(separate);
 assert.equal(proof.source.additions.rows[0]!.amount.normalizedValue,'3000');
 assert.equal(proof.source.additions.rows[0]!.compoundEnvelope,undefined);
});


test('scoped C09 adapter admits only exact non-reference native display and existing C10 display policy',async()=>{
 const {calculation,envelope,proof,source}=await graph(baseline);
 const current=async()=>true,reject=async()=>false;
 const runtime={current,claimExecution:current,verifyResultBinding:reject,materialize:async()=>{throw Error('UNEXPECTED_REF');},
  validateMaterialized:async(_step:unknown,_d:unknown,sources:readonly unknown[])=>sources.length===0,
  classifyError:async()=>'global' as const};
 const execution=await executeRecognitionPlan(envelope,{...runtime,
  ...recognitionCalculatorExecutionPorts(resolveRecognitionSavingsScheduleFixture)},budget());
 assert.equal(execution.status,'ok');assert.deepEqual(execution.metrics,{invocations:1,materializations:0});
 assert.equal(execution.outputs.length,1);assert.equal(execution.outputs[0]!.outputs.length,1);
 const result=execution.outputs[0]!.outputs[0]!;
 assert.equal(result.key,recognitionResultKey);assert.equal(result.fact.quality,'exact');
 assert.equal(result.fact.type,'display_result');assert.equal(result.fact.referenceEligible,false);
 assert.deepEqual(result.fact.value,calculation);
 assert.deepEqual(result.fact.provenance.sourceReceipts,[]);
 const text=recognitionSavingsScheduleFixtureCapability().render(calculation);
 assert.match(text,/50\s000,00\s*₽/u);
 const answer={calculation, text, registryVersion,mode:'deterministic' as const};
 assert.equal(verifiesRecognitionDisplayMetadata(answer,execution),true);
 assert.equal(verifiesRecognitionDisplayMetadata({...answer,result:{} as never},execution),false);
 const active=recognitionStepDescriptor(envelope,envelope.plan.steps[0]!);
 assert.equal(resolveRecognitionSavingsScheduleFixture(active,'anonymous'),undefined);
 assert.equal(resolveRecognitionSavingsScheduleFixture({...active,owner:'savings_goal'},'registered'),undefined);
 assert.equal(recognitionNativeCalculator('savings_schedule'),undefined);

 const off=await graph(baseline);
 const absent=await executeRecognitionPlan(off.envelope,{...runtime,...recognitionCalculatorExecutionPorts()},budget());
 assert.equal(absent.status,'unavailable');
 assert.equal(absent.outputs[0]?.outputs[0]?.fact.quality,'unavailable');

 // Use the signed catalogue's candidate scalar to exercise C09 independently:
 // even a structurally valid synthetic step cannot expose it via this adapter.
 const node={...proof.node,requestedOutputs:['savings_schedule.ending']};
 const loaned=await compileRecognitionPlan({...proof.frame,basis,nodes:[node],bindings:[]},{current,verifyBinding:reject,
  verifyNode:async(n,d,f)=>same(n,node)&&d.key===key&&verify(proof,source,f.basis,proof.expectedTask)},budget());
 assert.ok(loaned.envelope);
 const blocked=await executeRecognitionPlan(loaned.envelope,{...runtime,
  ...recognitionCalculatorExecutionPorts(resolveRecognitionSavingsScheduleFixture)},budget());
 assert.equal(blocked.status,'unavailable');
 assert.deepEqual(blocked.outputs[0]?.outputs[0]?.fact,{quality:'unavailable',reason:'calculator_output_not_certified'});
});
