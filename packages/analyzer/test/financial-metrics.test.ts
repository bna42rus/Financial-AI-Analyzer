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
 m.unit='count';assert.equal(financialMetric(r,'monthly_addition'),null);assert.throws(()=>requiredFinancialMetric(r,'monthly_addition'),/TASK_RESULT_KIND_MISMATCH/);
});
