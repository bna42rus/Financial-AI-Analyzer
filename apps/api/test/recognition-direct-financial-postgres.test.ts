import assert from 'node:assert/strict';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {repriceLoans as r,savingsContract as s} from './recognition-direct-financial-examples.ts';
function facts(values:Record<string,string>){return (b:Record<string,unknown>)=>{const a=b.answer as {calculation:{metrics:{metricId:string;value:string}[]}};
 const m=new Map(a.calculation.metrics.map(x=>[x.metricId,x.value]));for(const [k,v] of Object.entries(values))assert.equal(m.get(k),v,k);
};}
const refi='refinance_contract',account='savings_account_contract';
// First instalment and economic result are not the same. Explicit costs
// enter their original graph and period, including the up-front cash outlay.
registerStockFinancialScenarios('direct refinance retains two independent schedules and cash costs',[
 [r,refi,'net_result','88000',facts({current_payment:'110000',payment:'202000',current_total:'1320000',new_total:'1232000',cost:'20000'})],
 [r.replace('новый срок: 6','новый срок: 24').replace('20 рублей в месяц','100 рублей в месяц'),refi,'payment','60000',facts({current_total:'1320000',new_total:'1460000',net_result:'-140000'})],
 [r.replace('200 рублей','0 рублей').replace('100 рублей в месяц','0 рублей в месяц').replace('20 рублей в месяц','0 рублей в месяц'),refi,'net_result','0'],
],[
 r.replace('расходы на переход из отдельных средств','расходы на переход включены в кредит'),r.replace('0% годовых','0% в месяц'),
 r.replace('текущий срок','новый срок'),r.replace('новая ставка: 0% годовых','новая ставка: неизвестно'),
 r.replace('100 рублей в месяц','100 рублей'),r.replace('200 рублей','200 рублей в месяц'),r.replace('12000 рублей','12000 долларов'),
 r.replace('; старый график погашения: аннуитетный',''),r.replace('; разовые расходы: 200 рублей',''),r+'; проверь у моего банка',
],39769);
// Day 1: 36500×.10/365 = 10.00. Day 2: 36500×.20/365 +
// (3650−365)×.10/365 = 20.90 (minimum-balance terms = 20.00).
registerStockFinancialScenarios('direct savings account reconciles dated balances, threshold, excess yield and paid cash',[
 [s,account,'interest','3090',facts({paid_interest:'3090',ending:'3978500',withdrawn:'36500',total_received:'4018090'})],
 [s.replace('ежедневный остаток','минимальный остаток за месяц'),account,'interest','3000'],
 [s.replace('в день открытия','со следующего дня после открытия'),account,'interest','2090'],
 [s.replace('лимит: 36500 рублей / сверх лимита: 10% годовых','без лимита'),account,'interest','3180'],
],[
 s.replace(' / сверх лимита: 10% годовых',''),s.replace('лимит: 36500 рублей','без лимита'),
 s.replace('без лимита |',' |'),s.replace('без лимита |','без лимита / сверх лимита: 0% годовых |'),
 s.replace('2025-01-02 → 20%','2025-01-01 → 20%'),s.replace('2025-01-02 → 365 рублей','2025-01-08 → 365 рублей'),
 s.replace('лимит: 36500 рублей','лимит: 36500 штук'),s.replace('сверх лимита: 10% годовых','сверх лимита: 10% в месяц'),
 s.replace('движения по счету до начисления за день; ',''),s.replace('капитализация накопительного счета: нет; ',''),
 s.replace('снятия с накопительного счета: 2025-01-02 → 365 рублей','снятия с накопительного счета: неизвестно'),s+'; найди ставку реального банка',
],39769);
