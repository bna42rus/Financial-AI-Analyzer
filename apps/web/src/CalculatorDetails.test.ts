import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { calculateFinancial } from '../../../packages/analyzer/src/calculators';
import { nativeGoalBudgetRecognitionPresentation } from '../../../packages/analyzer/src/native-calculation-text';
import { CalculatorDetails } from './CalculatorDetails';
import { recognitionNativeLead } from './recognition-native-lead';

describe('goal budget display',()=>{
 it('shows signed amounts once with human labels, exact conventions and no contradictory goal wording',()=>{
  const value=calculateFinancial({kind:'goal_budget_gap',targetRubles:'1000.01',initialRubles:'1000.01',annualRatePercent:'0',
   months:1,monthlyIncomeRubles:'6000',monthlyExpensesRubles:'7000',monthlyOtherCommitmentsRubles:'1000'});
  if(!('metrics'in value)||value.kind!=='goal_budget_gap')throw new Error('test expected budget scenario');
  const snapshot=structuredClone(value);
  const text=nativeGoalBudgetRecognitionPresentation(value)!.text;
  const lead=recognitionNativeLead({mode:'deterministic',text,calculation:value,registryVersion:'test'})!;
  const html=renderToStaticMarkup(createElement(CalculatorDetails,{value,showChart:false,showAssumptions:lead.showAssumptionsInDetails,verifiedGoalBudget:lead.verifiedGoalBudget}));
  for(const label of [
   'Дефицит бюджета после взноса','Чистый доход за месяц, ₽','Дополнительные обязательства вне указанных расходов за месяц, ₽',
   'Проценты капитализируются ежемесячно до взноса в конце месяца.',
   'Чистый доход, расходы и отдельные обязательства одинаковы каждый месяц.',
   'Новый взнос на цель не входит в исходные расходы.',
  ]) expect(html.split(label)).toHaveLength(2);
  expect(html).not.toMatch(/monthlyOtherCommitmentsRubles|monthlyIncomeRubles|Недостаёт в месяц для цели/);
  expect(html).not.toContain(lead.text);
  expect(lead.text).toContain('цель уже покрыта');
  expect(lead.text).not.toMatch(/\d|₽|капитализируются/);
  expect(value).toEqual(snapshot);
 });

 it('does not infer verified net income or disjoint commitments from a legacy goal budget',()=>{
  const value=calculateFinancial({kind:'goal_budget_gap',targetRubles:'1200',initialRubles:'0',annualRatePercent:'0',
   months:1,monthlyIncomeRubles:'6000',monthlyExpensesRubles:'4000',monthlyOtherCommitmentsRubles:'1000'});
  const html=renderToStaticMarkup(createElement(CalculatorDetails,{value,showChart:false}));
  expect(html).toContain('Месячный доход, ₽');
  expect(html).toContain('Дополнительные обязательства за месяц, ₽');
  expect(html).toContain('Дефицит бюджета после взноса');
  expect(html).toContain('Проценты капитализируются ежемесячно');
  expect(html).not.toMatch(/Чистый доход за месяц|вне указанных расходов|Чистый доход, расходы/);
 });

 it('retains the generic input labels and unrelated assumptions for other budget calculators',()=>{
  const value=calculateFinancial({kind:'income_allocation',monthlyIncomeRubles:'10000',monthlyExpensesRubles:'5000',
   reserveTargetRubles:'1000',goalTargetRubles:'2000'});
  const html=renderToStaticMarkup(createElement(CalculatorDetails,{value,showChart:false}));
  expect(html).toContain('Месячный доход, ₽');
  expect(html).not.toMatch(/Чистый доход за месяц|Новый взнос на цель не входит|Дефицит бюджета после взноса/);
 });
});
