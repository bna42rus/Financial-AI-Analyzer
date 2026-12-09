import {test} from 'node:test';
import assert from 'node:assert/strict';
import {financialMetrics,financialMetric,requiredFinancialMetric} from '../src/financial-metrics.ts';
import {calculateFinancial} from '../src/calculators.ts';
import {compositionCalculatorFacts,standaloneInvestmentFacts,investmentDiagnosticFacts,cashflowCalendarFacts} from '../src/next/composition-fact-registry.ts';
test('each positional composition descriptor has an exact semantic metric definition',()=>{
 for(const [kind,facts] of Object.entries({...compositionCalculatorFacts,...standaloneInvestmentFacts,...investmentDiagnosticFacts,...cashflowCalendarFacts}))for(const [key,d] of Object.entries(facts!)){
  if(!d.key.startsWith('metric'))continue;
  const definition=financialMetrics[kind]?.[key];assert.ok(definition,kind+'.'+key);assert.equal(definition.legacy,d.key);assert.equal(definition.unit,d.unit);
 }
});
test('metric reorder is safe; missing, duplicate and wrong units fail closed',()=>{
 const r=calculateFinancial({kind:'savings_goal',targetRubles:'120000',initialRubles:'0',annualRatePercent:'0',months:12});
 if(!('metrics'in r))assert.fail('expected metrics');
 assert.equal(financialMetric(r,'monthly_addition'),'1000000');
 r.metrics.reverse();assert.equal(financialMetric(r,'monthly_addition'),'1000000');
 const m=r.metrics.find(m=>m.label==='Пополнение в конце месяца')!;
 r.metrics.push({...m});assert.equal(financialMetric(r,'monthly_addition'),null);r.metrics.pop();
 assert.equal(m.metricId,'monthly_addition');
 const old=structuredClone(r);for(const row of old.metrics)delete row.metricId;
 assert.equal(financialMetric(old,'monthly_addition'),'1000000');
 m.label='Переведённая подпись';assert.equal(financialMetric(r,'monthly_addition'),'1000000');
 const incomplete=structuredClone(r);delete incomplete.metrics.find(x=>x.metricId==='monthly_addition')!.metricId;
 assert.equal(financialMetric(incomplete,'monthly_addition'),null);
 m.unit='count';assert.equal(financialMetric(r,'monthly_addition'),null);assert.throws(()=>requiredFinancialMetric(r,'monthly_addition'),/TASK_RESULT_KIND_MISMATCH/);
});

import {calculatorExamples} from './fixtures/next-calculators.ts';
test('semantic descriptors agree with independent calculator acceptance vectors',()=>{
 for(const example of calculatorExamples){
  const result=calculateFinancial(example.input);
  if(!('metrics'in result))continue;
  const facts=compositionCalculatorFacts[example.input.kind]??{};
  for(const [key,d] of Object.entries(facts)){
   if(!d.key.startsWith('metric'))continue;
   const index=Number(d.key.slice(6))-1;
   const value=result.metrics[index]?.value;
   assert.ok(value!==undefined,example.id+'.'+key);assert.equal(result.metrics[index]?.metricId,key,example.id+'.'+key);
   assert.equal(financialMetric(result,key),value,example.id+'.'+key);
   const expected=example.numbers['metrics.'+index+'.value'];
   if(expected!==undefined)assert.equal(financialMetric(result,key),String(expected),example.id+'.'+key);
  }
  result.metrics.reverse();
  for(const [key,d] of Object.entries(facts)){
   if(!d.key.startsWith('metric'))continue;
   const expected=example.numbers['metrics.'+(Number(d.key.slice(6))-1)+'.value'];
   if(expected!==undefined)assert.equal(financialMetric(result,key),String(expected),example.id+'.'+key);
  }
 }
});


import {readFileSync} from 'node:fs';
import {registeredScenarioMetrics} from '../src/financial-metrics.ts';
import {registeredScenarioFacts,calculatorCompositionFacts,compositionFactAccepts,explicitFactKey} from '../src/next/composition-fact-registry.ts';
import {localCalculatorIntent} from '../src/next/local-calculators.ts';
import {emptyState} from '../src/next/tasks.ts';
import {scope} from './fixtures/next-finances.ts';
test('every tagged output from both registered scenario families has a matching semantic descriptor, independently of position',()=>{
 const seen=new Set<string>();
 for(const name of ['empty-budget-scenario-adapters','empty-decision-scenario-adapters']){
  const fixture=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/'+name+'.json',import.meta.url),'utf8'));
  for(const scenario of fixture.scenarios){
   const turn=scenario.turns[0],local=localCalculatorIntent(turn.text,emptyState(scope));
   if(local?.action!=='calculate'||!registeredScenarioMetrics[local.parameters.calculator])continue;
   const kind=local.parameters.calculator;
   const input={kind,...Object.fromEntries(local.parameters.edits.flatMap(e=>e.op==='set'?[[e.field,e.value]]:[]))};
   const result=calculateFinancial(input);
   if(!('metrics'in result))assert.fail(kind);
   const definitions=registeredScenarioMetrics[kind]!;
   assert.deepEqual(result.metrics.map(m=>m.metricId).sort(),Object.keys(definitions).sort(),scenario.id);
   for(const m of result.metrics){
    const definition=definitions[m.metricId!]!;
    assert.equal(m.label,definition.labels[0],scenario.id);assert.equal(m.unit,definition.unit,scenario.id);
    assert.equal(financialMetric(result,m.metricId!),m.value,scenario.id);
   }
   result.metrics.reverse();
   for(const m of result.metrics)assert.equal(financialMetric(result,m.metricId!),m.value,scenario.id);
   const duplicate=structuredClone(result),m=duplicate.metrics[0]!;
   duplicate.metrics.push({...m});assert.equal(financialMetric(duplicate,m.metricId!),null);
   const untagged=structuredClone(result);for(const row of untagged.metrics)delete row.metricId;
   assert.equal(financialMetric(untagged,result.metrics[0]!.metricId!),null);
   seen.add(kind);
  }
 }
 assert.deepEqual([...seen].sort(),Object.keys(registeredScenarioMetrics).sort());
});
test('registered composition roles prevent time-basis and financial-role substitutions',()=>{
 const gap=registeredScenarioFacts.goal_budget_gap!.shortfall!;
 assert.equal(compositionFactAccepts(gap,'principalRubles'),false);
 assert.equal(compositionFactAccepts(gap,'targetRubles'),false);
 const addition=registeredScenarioFacts.credit_or_save!.savings_addition!;
 assert.equal(compositionFactAccepts(addition,'monthlyAdditionRubles'),true);
 assert.equal(compositionFactAccepts(addition,'principalRubles'),false);
 assert.equal(compositionFactAccepts(registeredScenarioFacts.minimum_down_payment!.payment!,'monthlyPaymentRubles'),false);
 assert.equal(registeredScenarioFacts.daily_allowance?.daily,undefined);
 assert.equal(registeredScenarioFacts.payoff_deadline?.payments,undefined);
 assert.equal(registeredScenarioFacts.delivery_savings?.weekly_saving,undefined);
 assert.equal(explicitFactKey('daily_allowance','Лимит в день'),null);
 assert.equal(explicitFactKey('minimum_down_payment','Минимальный взнос'),'down_payment');
 assert.equal(calculatorCompositionFacts('credit_or_save'),registeredScenarioFacts.credit_or_save);
});
