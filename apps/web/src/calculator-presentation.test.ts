import {describe,it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CalculatorDetails} from './CalculatorDetails';
import {AnalyzerReport} from './AnalyzerReport';
import {calculateFinancial} from '../../../packages/analyzer/src/calculators';
import type {FinanceState} from './finance-client';
import type {ReportResult} from '../../../packages/analyzer/src/report';
const input={kind:'loan' as const,principalRubles:'1200',annualRatePercent:'12',months:2,payment:'differentiated' as const};
const text=(html:string)=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
describe('calculator presentation',()=>{
 it('shows monthly payments and their composition with exact independently checkable two-month values',()=>{
  const value=calculateFinancial(input),html=renderToStaticMarkup(createElement(CalculatorDetails,{value})),content=text(html);
  expect(content).toContain('Ежемесячные платежи: основной долг и проценты');expect(content).toContain('612 ₽');expect(content).toContain('606 ₽');expect(content).toContain('18 ₽');expect(content).toContain('1 218 ₽');
  expect(content).not.toContain('Остаток долга по месяцам');expect(content).not.toContain('Версия');expect(content).not.toContain('Экономия');expect(content).not.toContain('Не использовано');expect(content).not.toContain('Досрочно');expect(html).toContain('role="img"');
 });
 it('uses one real categorical bar only for an explicitly charted single payment, while retaining the schedule table',()=>{
  const value=calculateFinancial({...input,principalRubles:'1000',months:1});
  const html=renderToStaticMarkup(createElement(CalculatorDetails,{value,showSinglePeriodLoanChart:true}));
  expect(html).toMatch(/aria-label="1-й месяц. Весь платёж — 1\s010 ₽. Основной долг — 1\s000 ₽. Проценты — 10 ₽/u);
  expect(html.match(/<rect\b/gu)).toHaveLength(2);
  expect(html).not.toMatch(/<path|[N]aN|Infinity|2-й месяц|первый месяц,|последний\./u);
  expect(html).toMatch(/<tr><td>1<\/td><td>1\s010 ₽<\/td><td>1\s000 ₽<\/td><td>10 ₽<\/td><td>0 ₽<\/td><\/tr>/u);
  expect(renderToStaticMarkup(createElement(CalculatorDetails,{value}))).not.toContain('role="img"');
  expect(renderToStaticMarkup(createElement(CalculatorDetails,{value,showChart:false,showSinglePeriodLoanChart:true}))).not.toContain('role="img"');
  const shortDeposit=calculateFinancial({kind:'deposit',principalRubles:'1000',annualRatePercent:'12',months:1,capitalization:true});
  expect(renderToStaticMarkup(createElement(CalculatorDetails,{value:shortDeposit,showSinglePeriodLoanChart:true}))).not.toContain('role="img"');
 });
 it('shows explicit zero interest as zero, not as a second visible colored segment',()=>{
  const value=calculateFinancial({...input,principalRubles:'1000',annualRatePercent:'0',months:1});
  const html=renderToStaticMarkup(createElement(CalculatorDetails,{value,showSinglePeriodLoanChart:true}));
  expect(html).toMatch(/aria-label="1-й месяц. Весь платёж — 1\s000 ₽. Основной долг — 1\s000 ₽. Проценты — 0 ₽/u);
  expect(html.match(/<rect\b/gu)).toHaveLength(1);
  expect(html).not.toContain('stroke-dasharray');
 });
 it('keeps prepayment amounts and a genuine zero saving visible when the scenario actually includes prepayment',()=>{
  const value=calculateFinancial({...input,annualRatePercent:'0',prepayments:[{month:1,amountRubles:'600',strategy:'reduce_term'}]}),content=text(renderToStaticMarkup(createElement(CalculatorDetails,{value})));
  expect(content).toContain('Экономия процентов');expect(content).toContain('Досрочно');
 });
 it('lists payment load without inventing a ranking, regardless of equal loan principal',()=>{
  const render=(principalRubles:string)=>{
   const value:ReportResult={version:'cashneuro-report/1',facts:[],narrative:[],sections:[{index:1,label:'Аннуитетный',calculation:calculateFinancial({...input,payment:'annuity'})},{index:2,label:'Дифференцированный',calculation:calculateFinancial({...input,principalRubles})}]};
   return text(renderToStaticMarkup(createElement(AnalyzerReport,{id:'synthetic-report',value,state:{} as FinanceState,onOpen:()=>{}})));
  };
  const same=render('1200');expect(same).toContain('Проценты за весь срок');expect(same).not.toContain('Наименьшая сумма процентов');expect(render('2400')).not.toContain('Наименьшая сумма процентов');
 });
});

it('shows comparison differences and the largest changes in a public answer',async()=>{
 const {AnalyzerAnalysis}=await import('./AnalyzerAnalysis');
 const value={version:'cashneuro-analysis/1' as const,statistic:'sum' as const,unit:'money' as const,value:'16000',sum:'16000',count:2,mean:'8000',median:null,minimum:'6000',maximum:'10000',notes:[],comparison:{previousValue:'18000',difference:'-2000',largestIncrease:{label:'Beta',difference:'6000',filter:{}},largestDecrease:{label:'Gamma',difference:'-9000',filter:{}}}};
 const content=text(renderToStaticMarkup(createElement(AnalyzerAnalysis,{value,onOpen:()=>{}})));
 expect(content).toContain('Изменение относительно периода сравнения: −20 ₽');expect(content).toContain('Наибольший рост — Beta : +60 ₽');expect(content).toContain('Наибольшее снижение — Gamma : −90 ₽');
});

it('renders both V2 payment schedules with their charts; number/table mode can hide charts',()=>{
 const inputs=['annuity','differentiated'].map(payment=>({...input,months:24,payment})) as Parameters<typeof calculateFinancial>[0][];
 const results=inputs.map(v=>calculateFinancial(v)) as Extract<ReturnType<typeof calculateFinancial>,{kind:'loan'}>[];
 const report:ReportResult={version:'cashneuro-report/1',facts:[],narrative:[],sections:results.map((calculation,i)=>({index:i+1,label:'Вариант '+(i+1)+' · '+(calculation.input.payment==='annuity'?'аннуитетный':'дифференцированный'),calculation}))};
 const render=(showCharts:boolean)=>renderToStaticMarkup(createElement(AnalyzerReport,{id:'synthetic-v2',value:report,state:{} as FinanceState,onOpen:()=>{},showCharts}));
 const html=render(true);expect((html.match(/role="img"/g)??[]).length).toBe(2);expect((html.match(/Расчётный график кредита/g)??[]).length).toBe(2);
 expect(text(html)).toContain('Основной долг');expect(text(html)).toContain('Проценты');expect(text(html)).toContain('12 из 24');expect(text(html)).toContain('Вариант 1 · аннуитетный');expect(text(html)).toContain('Вариант 2 · дифференцированный');
 expect(render(false)).not.toContain('role="img"');
});


it('preserves the server-selected comparison conclusion and suppresses the extra comparison table for number format',()=>{
 const value:ReportResult={version:'cashneuro-report/1',facts:[],narrative:[{kind:'conclusion',text:'Критерий: первый платёж. Лучшее значение — вариант 1.'}],sections:[{index:1,label:'Первый',calculation:calculateFinancial({...input,payment:'annuity'})},{index:2,label:'Второй',calculation:calculateFinancial(input)}]};
 const html=renderToStaticMarkup(createElement(AnalyzerReport,{id:'comparison',value,state:{} as FinanceState,onOpen:()=>{},showTables:false,showCharts:false}));
 expect(text(html)).toContain('Критерий: первый платёж. Лучшее значение — вариант 1.');
 expect(html).not.toContain('Сравнение кредитных расчётов');expect(html).not.toContain('role="img"');expect(text(html)).not.toContain('Наименьшая сумма процентов');
});


it('shows contract conditions and monthly interest with correct labels instead of presenting it as contributions or loan principal',()=>{
 const value=calculateFinancial({kind:'deposit_contract_monthly',principalRubles:'100000',months:6,elapsedMonths:3,capitalizationType:'monthly',rateSchedule:[{month:1,annualRatePercent:'12'},{month:3,annualRatePercent:'6'}],contributionSchedule:[{month:1,amountRubles:'10000'}],closePolicy:'recalculate',closeRatePercent:'3',closeCapitalization:'none',paidInterestRubles:'0',feesRubles:'100',taxRubles:'0'});
 const html=renderToStaticMarkup(createElement(CalculatorDetails,{value})),content=text(html);
 expect(content).toContain('Начальная сумма вклада, ₽');expect(content).toContain('График годовых ставок');expect(content).toContain('Месяц 1: 12% годовых');expect(content).toContain('Месяц 3: 6% годовых');
 expect(content).toContain('Проценты по условию закрытия');expect(content).toContain('Остаток вклада без отдельно выплачиваемых процентов');expect(content).toContain('Без капитализации');expect(content).toContain('Остаток вклада по условию досрочного закрытия');
 expect(content).not.toContain('Платёж / пополнение');expect(content).not.toContain('Сумма кредита, ₽');expect(content).not.toContain('rateSchedule');expect(content).not.toContain('Не задано');
});
it('shows dates and basis for the daily contract and never invents a monthly chart',()=>{
 const value=calculateFinancial({kind:'deposit_contract_daily',principalRubles:'36600',openingDate:'2024-02-28',closingDate:'2024-03-02',maturityDate:'2024-03-04',dayBasis:'actact',accrualRounding:'at_credit',capitalizationType:'none',rateSchedule:[{date:'2024-02-28',annualRatePercent:'10'},{date:'2024-03-02',annualRatePercent:'20'}],contributionSchedule:[{date:'2024-02-29',amountRubles:'3660'}],withdrawalSchedule:[{date:'2024-03-01',amountRubles:'3660'}],closePolicy:'recalculate',closeRatePercent:'5',closeCapitalization:'none',paidInterestRubles:'5',feesRubles:'1',taxRubles:'0.50'});
 const html=renderToStaticMarkup(createElement(CalculatorDetails,{value})),content=text(html);
 expect(content).toContain('ACT/ACT');expect(content).toContain('График снятий');expect(content).toContain('2024-03-01: 3660 ₽');expect(content).toContain('К выплате при закрытии');expect(content).toContain('При капитализации и выплате');
 expect(content).not.toContain('withdrawalSchedule');expect(content).not.toContain('Не задано');expect(html).not.toContain('role="img"');
});
