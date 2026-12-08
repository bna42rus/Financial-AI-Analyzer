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
