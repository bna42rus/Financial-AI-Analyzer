import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { calculateFinancial, calculatorText } from '../../../packages/analyzer/src/calculators';
import type { CalculatorResult } from '../../../packages/analyzer/src/calculators';
import { nativeGoalBudgetRecognitionPresentation } from '../../../packages/analyzer/src/native-calculation-text';
import { CalculatorDetails } from './CalculatorDetails';
import { recognitionNativeLead } from './recognition-native-lead';

describe('independent savings alternatives details',()=>{
 it('names the shared RUB base and all three reductions in original variant order without hiding any outcomes',()=>{
  const value=calculateFinancial({kind:'savings_alternatives',baseRubles:'1000.01',percentA:'17.25',percentB:'0',percentC:'100'});
  if(!('metrics'in value)||value.kind!=='savings_alternatives')throw new Error('test expected savings alternatives');
  const snapshot=structuredClone(value);
  const html=renderToStaticMarkup(createElement(CalculatorDetails,{value,showChart:false}));
  const details=html.slice(html.indexOf('<details>'),html.indexOf('</details>'));
  const inputs=[['Общая исходная сумма для всех вариантов, ₽','1000.01'],['Сокращение расходов, вариант 1, %','17.25'],
   ['Сокращение расходов, вариант 2, %','0'],['Сокращение расходов, вариант 3, %','100']] as const;
  for(const [label,input] of inputs)expect(details).toContain(`<dt>${label}</dt><dd>${input}</dd>`);
  expect(details).not.toMatch(/percentA|percentB|percentC|baseRubles/u);
  const display=html.slice(0,html.indexOf('<details>'));
  for(const i of [1,2,3]){
   expect(display).toContain(`Сокращение, вариант ${i}`);
   expect(display).toContain(`Экономия, вариант ${i}`);
   expect(display).toContain(`Оставшиеся расходы, вариант ${i}`);
  }
  expect(display).toContain('<dt>Сокращение, вариант 2</dt><dd>0,00%</dd>');
  expect(display).toContain('<dt>Сокращение, вариант 3</dt><dd>100,00%</dd>');
  expect(details).toContain('применяются независимо к одной исходной сумме, не складываются');
  expect(details).toContain('должна исключать защищённые расходы');
  expect(value).toEqual(snapshot);
 });
});

describe('standalone RUB percentage details',()=>{
 const rawTiming='Сценарий по введённым условиям не меняет операции и обязательства. Равные месяцы, годовая ставка / 12, округление до копейки.';
 const formula='Сумма × процент / 100. Результат округлён до копейки. Операции и обязательства не меняются.';
 const render=(value:CalculatorResult)=>renderToStaticMarkup(createElement(CalculatorDetails,{value,showChart:false}));
 const percentage=()=>{
  const value=calculateFinancial({kind:'percentage',baseRubles:'2310.00',percent:'14.50'});
  if(value.kind!=='percentage'||value.input.kind!=='percentage')throw new Error('test expected scalar percentage');return value;
 };
 it('renders the formula and exact values without pretending to use months or an annual rate',()=>{
  const value=percentage(),snapshot=structuredClone(value);
  expect(value.assumptions).toEqual([rawTiming]);
  const html=render(value);
  expect(html).toContain(formula);
  expect(html).toContain('<dt>Сумма, ₽</dt><dd>2310.00</dd>');
  expect(html).toContain('<dt>Процент</dt><dd>14.50</dd>');
  expect(html).toContain('<dt>Доля от суммы</dt><dd>334,95 ₽</dd>');
  expect(html).not.toMatch(/равные месяцы|годовая ставка|<table/iu);
  expect(value).toEqual(snapshot);
 });
 it('preserves independent warnings and never rewrites an unfamiliar combined line',()=>{
  const value=percentage(),qualifier='Дополнительное ограничение по данным.',combined=rawTiming+' '+qualifier;
  const html=render({...value,assumptions:[qualifier,rawTiming,combined]});
  expect(html).toContain(`<li>${qualifier}</li><li>${formula}</li><li>${combined}</li>`);
  expect(render({...value,assumptions:[qualifier]})).not.toContain(formula);
 });
 it('keeps existing conditions for unknown versions, extended inputs, and a different result kind',()=>{
  const value=percentage();
  for(const candidate of [
   {...value,version:'cashneuro-scenario/2'},
   {...value,input:{...value.input,months:3}},
   {...value,input:{kind:'percentage',baseRubles:'2310.00',percent:14.5}},
   {...value,input:{...value.input,kind:'reserve'}},
   {...value,kind:'future_percentage'},
  ]){
   const html=render(candidate as unknown as CalculatorResult);
   expect(html).toContain(rawTiming);
   expect(html).not.toContain(formula);
  }
 });
 it('keeps true periodic assumptions and warnings for a monthly savings scenario',()=>{
  const value=calculateFinancial({kind:'savings_goal',targetRubles:'1500',initialRubles:'0',annualRatePercent:'12',months:3});
  const html=render(value);
  expect(html).toContain(rawTiming);
  expect(html).toContain('Ставка — условие сценария, не гарантированная доходность.');
  expect(html).not.toContain(formula);
 });
});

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
  expect(html).not.toMatch(/monthlyOtherCommitmentsRubles|monthlyIncomeRubles|Недостаёт в месяц для цели|вариант 1/u);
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


describe('hypothetical daily cash schedule display',()=>{
 it('keeps the scenario and intraday limitation visible without repeating the signed amounts',()=>{
  const value=calculateFinancial({kind:'cash_schedule',initialRubles:'5000',asOf:'2026-12-10',through:'2026-12-20',events:[
   {date:'2026-12-12',kind:'income',amountRubles:'3000'},
   {date:'2026-12-10',kind:'expense',amountRubles:'6000'},
   {date:'2026-12-10',kind:'income',amountRubles:'100'},
  ]});
  const snapshot=structuredClone(value);
  const text=calculatorText(value)+' '+value.assumptions.join(' ');
  const reply={mode:'deterministic' as const,text,calculation:value,registryVersion:'test'};
  const lead=recognitionNativeLead(reply)!;
  expect(lead.text).toContain('Первый дефицит на конец дня');
  expect(lead.text).toContain('Внутридневной порядок');
  expect(lead.text).toContain('Учтены только указанные события.');
  expect(lead.text).not.toContain('₽');
  const html=renderToStaticMarkup(createElement(CalculatorDetails,{value,showAssumptions:lead.showAssumptionsInDetails}));
  expect(html).toContain('Остаток на начало плана, ₽');
  expect(html).toContain('Движения по датам');
  expect(html).toMatch(/<th>Дата<\/th><th>Движение за день<\/th>/u);
  expect(html.indexOf('<td>2026-12-10</td>')).toBeLessThan(html.indexOf('<td>2026-12-12</td>'));
  expect(html).toContain('<td>−900 ₽</td>');
  expect(html).toContain('<td>2 100 ₽</td>');
  expect(html).not.toMatch(/<svg|initialRubles|Учтены только указанные события/u);
  const withDisclosure=text+' Дополнительное ограничение.';
  expect(recognitionNativeLead({...reply,text:withDisclosure})?.text).toBe(withDisclosure);
  expect(value).toEqual(snapshot);
 });
});


it('keeps the cash inspection headline and removes only an already displayed full assumption from details',()=>{
 const value=calculateFinancial({kind:'cash_schedule',initialRubles:'5000',asOf:'2026-12-10',through:'2026-12-20',events:[
  {date:'2026-12-10',kind:'expense',amountRubles:'6000'},
 ]});
 const [first,conditional]=value.assumptions;
 const reply={mode:'deterministic' as const,text:'Кассовый план, не сведения о реальных счетах. '+conditional,
  calculation:value,registryVersion:'test'};
 const lead=recognitionNativeLead(reply)!;
 expect(lead).toEqual({text:reply.text,showAssumptionsInDetails:true,alreadyVisibleAssumptions:[conditional]});
 const details=(alreadyVisibleAssumptions?:readonly string[])=>renderToStaticMarkup(createElement(CalculatorDetails,{value,alreadyVisibleAssumptions}));
 expect(details(lead.alreadyVisibleAssumptions)).toContain(first);
 expect(details(lead.alreadyVisibleAssumptions)).not.toContain(conditional);
 expect(details()).toContain(conditional);
 expect(recognitionNativeLead({...reply,text:String(conditional).slice(0,-1)})).toBeNull();
});

describe('optional portfolio tax in the calculator card',()=>{
 const input={
  kind:'portfolio_cashflow',initialRubles:'50000',changePercent:'12',feesRubles:'0',months:2,
  monthlyAdditionRubles:'0',annualFeePercent:'0',
  cashflow:{instrument:'portfolio',inflationPercent:'12',coupons:[],priceShocks:[]},
 } as const;

 it('does not present an omitted tax as a known zero on the visible web card',()=>{
  const value=calculateFinancial(input);
  if(!('metrics'in value)||value.input.kind!=='portfolio_cashflow')throw new Error('test expected portfolio scenario');
  const snapshot=structuredClone(value);
  expect(Object.hasOwn(value.input.cashflow,'taxRatePercent')).toBe(false);
  expect(value.metrics.find(m=>m.metricId==='tax')?.value).toBe('0');
  const html=renderToStaticMarkup(createElement(CalculatorDetails,{value,showChart:false,showAssumptions:false}));
  expect(html).toContain('Итог после заданных издержек без учёта налога');
  expect(html).toContain('Заданные издержки без налога');
  expect(html).toContain('Реальный финансовый результат без учёта налога');
  expect(html).not.toContain('Расчётный налог');
  expect(calculatorText(value)).not.toContain('Расчётный налог');
  expect(value).toEqual(snapshot);
 });

 it('retains the tax metric for both an explicit zero and a positive rate',()=>{
  for(const taxRatePercent of ['0','10']){
   const value=calculateFinancial({...input,cashflow:{...input.cashflow,taxRatePercent}});
   if(!('metrics'in value)||value.input.kind!=='portfolio_cashflow')throw new Error('test expected portfolio scenario');
   const html=renderToStaticMarkup(createElement(CalculatorDetails,{value,showChart:false,showAssumptions:false}));
   expect(html).toContain('Расчётный налог');
   expect(html).not.toContain('без учёта налога');
   expect(value.metrics.find(m=>m.metricId==='tax')?.value==='0').toBe(taxRatePercent==='0');
   expect(calculatorText(value)).toContain('Расчётный налог');
  }
 });
});
