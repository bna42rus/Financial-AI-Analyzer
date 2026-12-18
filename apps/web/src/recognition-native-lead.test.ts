import {describe,expect,it} from 'vitest';
import {calculateFinancial,calculatorText} from '../../../packages/analyzer/src/calculators';
import type {Answer} from '../../../packages/analyzer/src/types';
import {recognitionNativeLead} from './recognition-native-lead';
import {nativeGoalBudgetRecognitionPresentation} from '../../../packages/analyzer/src/native-calculation-text';

const goal=calculateFinancial({kind:'goal_term',targetRubles:'500',initialRubles:'100',annualRatePercent:'0',monthlyAdditionRubles:'100'});
const loan=calculateFinancial({kind:'loan',principalRubles:'120000',annualRatePercent:'0',months:12,payment:'annuity'});
const deposit=calculateFinancial({kind:'deposit',principalRubles:'500',annualRatePercent:'12',months:2,capitalization:false});
const answer=(value:typeof goal, text=calculatorText(value)):Answer=>({mode:'deterministic',text,calculation:value,registryVersion:'test'});

describe('exact native presentation lead',()=>{
 it('keeps canonical scenario cautions prominent without repeating the metric grid',()=>{
  const assumptions=goal.assumptions.join(' '),original=answer(goal,calculatorText(goal)+' '+assumptions);
  expect(recognitionNativeLead(original)).toEqual({text:assumptions,showAssumptionsInDetails:false});
  expect(original.text).toContain('Итог накоплений');
 });
 it('does not suppress extra disclosures or explicitly requested presentation',()=>{
  const defaultText=calculatorText(goal)+' '+goal.assumptions.join(' ');
  expect(recognitionNativeLead(answer(goal,defaultText+' Ещё одно важное ограничение.'))).toBeNull();
  expect(recognitionNativeLead({...answer(goal,defaultText),presentation:{format:'table',detail:'normal'}})).toBeNull();
 });
 it('preserves loan method/term/nonofficial wording and leaves deposit totals intact',()=>{
  expect(recognitionNativeLead(answer(loan))?.text).toBe('Расчётная модель кредита. Аннуитетный платёж, срок 12 мес. Это не официальный график банка.');
  expect(recognitionNativeLead(answer(deposit))).toBeNull();
 });
});

const budgetGoal=(input:Partial<{initialRubles:string;targetRubles:string;annualRatePercent:string;monthlyIncomeRubles:string}>={})=>{
 const result=calculateFinancial({kind:'goal_budget_gap',targetRubles:'1000.01',initialRubles:'1000,01',annualRatePercent:'0',
  months:1,monthlyIncomeRubles:'6000',monthlyExpensesRubles:'7000',monthlyOtherCommitmentsRubles:'1000',...input});
 if(!('metrics'in result)||result.kind!=='goal_budget_gap')throw new Error('test expected budget scenario');
 return result;
};

it('uses an exact already-funded notice with either negative or zero monthly budget',()=>{
 for(const [income,amount] of [['6000','200000'],['8000','0']] as const){
  const result=budgetGoal({monthlyIncomeRubles:income}), view=nativeGoalBudgetRecognitionPresentation(result)!;
  expect(result.metrics.find(m=>m.metricId==='shortfall')).toMatchObject({value:amount,label:'Недостаёт в месяц для цели'});
  expect(view.text).toContain('Дефицит бюджета после взноса');
  expect(view.text).not.toContain('Недостаёт в месяц для цели');
  expect(view.lead).toContain('цель уже покрыта начальными накоплениями');
  expect(recognitionNativeLead(answer(result,view.text))).toEqual({text:view.lead,showAssumptionsInDetails:true,verifiedGoalBudget:true});
  expect(view.lead).not.toMatch(/₽|Проценты капитализируются|исходные расходы/);
  expect(recognitionNativeLead(answer(result,view.text+' Индивидуальное ограничение.'))).toBeNull();
 }
});

it('a zero payment computed from future interest does not imply the goal is funded today',()=>{
 const result=budgetGoal({initialRubles:'1000',targetRubles:'1010',annualRatePercent:'12'});
 expect(result.metrics.find(m=>m.metricId==='monthly_addition')?.value).toBe('0');
 expect(nativeGoalBudgetRecognitionPresentation(result)?.lead).not.toContain('цель уже покрыта');
});
