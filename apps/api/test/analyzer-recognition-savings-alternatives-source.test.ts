import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { evaluateChecks, parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { proposeRecognitionScalarAt, savingsAlternativesLiteral } from '../src/analyzer-recognition-literal.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const named='Три независимых сценария экономии: второй процент: тридцать три целых тридцать три сотых процента; сумма: 101 рубль; третий процент: 100%; первый процент: 0%';
const natural='Сравните 3 отдельных сценария снижения расходов на 0%, 33,33% либо 100% от одной и той же исходной суммы 101 рубль';
const plainNamed='Три сценария экономии: сумма 10000 рублей; первый процент 10%; второй процент 20%; третий процент 30%';
function source(text:string,data:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
  const frame={requestId:'three-independent-cost-alternatives',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(data)};
  const original=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
  assert.equal(original.status,'issued');return original.source;
}
function binder(text:string,data:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[],allowance=budget()){
  return bindRecognitionCalculatorQuery(source(text,data,entities),data,allowance);
}
async function execute(text:string,forcedOutput?:string){
  const offer=binder(text);assert.equal(offer.status,'proven',text+': '+JSON.stringify(offer));
  const current=async()=>true,reject=async()=>false;
  const node=forcedOutput?{...offer.node,requestedOutputs:[forcedOutput]}:offer.node;
  const compile=await compileRecognitionPlan({...offer.frame,basis,nodes:[node],bindings:[]},{current,verifyBinding:reject,
    verifyNode:async()=>verifyRecognitionCalculatorCandidate(offer,offer.expectedTask,budget())},budget());
  assert.ok(compile.envelope);
  return {offer,result:await executeRecognitionPlan(compile.envelope,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
    verifyResultBinding:reject,materialize:async()=>{throw Error('UNEXPECTED_ALTERNATIVE_REFERENCE');},validateMaterialized:async(_s,_d,sources)=>!sources.length,
    classifyError:async()=>'global'},budget())};
}

test('all 8 unchanged 10A explicit savings comparisons preserve every original indexed native value',async()=>{
  let turns=0,predicates=0;
  for(const [name,sha] of [
    ['empty-budget-scenario-adapters','ff86d2c2dc0c9a10772cde0052f6334a159447cedeed37e109199185f6cfb5b5'],
    ['empty-budget-natural-scenarios','91cf8bb021507d3e5e98d75904c7028a858982e3a21be87ed7cdffd2acfb9353'],
  ] as const){
    const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/'+name+'.json',import.meta.url));
    assert.equal(createHash('sha256').update(raw).digest('hex'),sha);
    const originals=parseAcceptanceFixture(raw.toString('utf8')).scenarios.filter(x=>/^(?:natural-)?savings-alternatives-/u.test(x.id));
    assert.equal(originals.length,4);
    for(const entry of originals){
      assert.equal(entry.turns.length,1);
      const turn=entry.turns[0]!,{offer,result}=await execute(turn.text);
      assert.equal(offer.node.operation,'savings_alternatives');
      assert.deepEqual(result.metrics,{invocations:1,materializations:0});
      const f=result.outputs[0]?.outputs[0];assert.equal(f?.key,recognitionResultKey);assert.ok(f.fact.quality==='exact');
      assert.equal(f.fact.referenceEligible,false);assert.equal(f.fact.type,'display_result');
      assert.deepEqual(f.fact.provenance.sourceReceipts,[]);
      assert.deepEqual(evaluateChecks({answer:{calculation:f.fact.value}},turn.checks),[],entry.id);
      turns++;predicates+=turn.checks.length;
    }
  }
  assert.equal(turns,8);assert.equal(predicates,144);
});

test('labeled index stays tied to its source, including repeated amounts and exact kopeck rounding',async()=>{
  const expected={'scenario.base':'10100','budget.alternativePercent':['0','33.33','100']};
  for(const text of [named,natural]){
    const {offer,result}=await execute(text);
    assert.deepEqual(offer.node.parameters,expected);
    const claims=offer.obligations.filter(x=>x.atom.role==='budget.alternativePercent');
    assert.deepEqual([...new Set(claims.map(x=>x.atom.path.join('.')))],
      ['parameters.budget.alternativePercent.0','parameters.budget.alternativePercent.1','parameters.budget.alternativePercent.2']);
    assert.equal(verifyRecognitionCalculatorCandidate(offer,{...offer.expectedTask,parameters:{...expected,'budget.alternativePercent':['33.33','0','100']}},budget()),false);
    const f=result.outputs[0]?.outputs[0]?.fact;assert.ok(f?.quality==='exact');
    const v=f.value as unknown as {metrics:{metricId:string;value:string}[];assumptions:string[]};
    assert.deepEqual(v.metrics.map(m=>m.value),['10100','0','0','10100','3333','3366','6734','10000','10100','0']);
    assert.ok(v.assumptions.some(x=>x.includes('не складываются')));
    assert.ok(v.assumptions.some(x=>x.includes('защищённые расходы')));
  }
  assert.deepEqual((await execute(natural,'savings_alternatives.saving_2')).result.outputs[0]?.outputs[0]?.fact,
    {quality:'unavailable',reason:'calculator_output_not_certified'});
});

test('denies aggregate, unbound, rate cadence, missing roles, duplicate rates, and real budget/history requests',()=>{
  for(const text of [
    natural.replace('от одной и той же исходной суммы','от разных сумм'), natural.replace('отдельных','последовательных'),
    natural+'; сложи экономию', natural+'; установи лимит', natural.replace('101 рубль','моих расходов по выписке'),
    natural.replace('101 рубль','101 USD'),natural.replace('101 рубль','101'),natural.replace('101 рубль','101 рубль в месяц'),
    natural.replace('100%','100,01%'),natural.replace('0%','минус 0%'),natural.replace('33,33%','33,333%'),
    natural.replace('33,33%','33–34%'),natural.replace('33,33%','33,33'),natural.replace('33,33%','33,33% годовых'),
    natural.replace('33,33%','13.11'),natural.replace('33,33%','13.11% годовых'),natural.replace('33,33%','13.11.2026%'),
    natural.replace('33,33%','0,0%'),natural.replace('0%, ','').replace(' 3 ',' 2 '),
    natural.replace('100%','80% или 100%'),natural.replace('на 0%,','на 0%, 20%,'),
    plainNamed.replace('второй процент 20%; ',''),plainNamed.replace('второй процент','первый процент'),
    plainNamed.replace('второй процент 20%','второй процент 1000%'),plainNamed.replace('второй процент 20%','второй процент 10,0%'),
    plainNamed.replace('сумма 10000 рублей','защищённые расходы 10000 рублей'),plainNamed+'; четвертый процент 40%',
    'Проверь три сценария экономии одновременно',
  ])assert.equal(binder(text).status,'unresolved',text);
  assert.equal(binder(natural,{...basis,globalRevision:1,globalScope:'restricted',globalSnapshotDigest:'a'.repeat(64)}).status,'unresolved');
  assert.equal(binder(natural,basis,[{name:'расходов',id:'account-shadow',role:'account'}]).status,'unresolved');
  assert.equal(binder(natural,basis,[],recognitionWorkBudget(1000,()=>0,80)).status,'unresolved');
});

test('the existing scalar proof accepts only the new closed percentage key/index, never lender cadences or fake positions',()=>{
  const original=source('33,33%'),role=savingsAlternativesLiteral.role;
  const prove=(path:readonly (string|number)[],executionKey:string=savingsAlternativesLiteral.executionKey)=>proposeRecognitionScalarAt(original,
    {frame:original.frame,executionKey,variant:'registered',path,mode:'hypothesis'},budget(),{start:0,end:6});
  assert.equal(prove([role,1]).status,'scalar_proposal');
  for(const path of [[role],[role,3],[role,-1],[role,1.5],[role,'1'],[role,0,'extra'],['scenario.base',0]])
    assert.equal(prove(path).status,'unresolved');
  assert.equal(prove([role,1],'exec:compute:loan:loan').status,'unresolved');
});
