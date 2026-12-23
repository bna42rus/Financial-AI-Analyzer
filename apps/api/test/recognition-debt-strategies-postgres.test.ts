import assert from 'node:assert/strict';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {debtComparison,debtTerms,debtRows} from './recognition-debt-strategies-examples.ts';

const long=(n:number)=>debtTerms+Array.from({length:n},(_,i)=>
 `долг ${i+1}: ставка: 0% годовых | минимум: 0 рублей в месяц | остаток: 100 рублей`).join('; ');
type Metric={label:string;value:string;unit:string;metricId?:string};
// Hand ledger, expensive first: 12.00 + 8.62 + 5.21 + 1.76. Small first:
// 12.00 + 11.12 + 7.23 + 3.30. In both paths the fourth transfer retires all.
const expected=(body:Record<string,unknown>)=>{
 const a=body.answer as {calculation:{metrics:Metric[]}};
 assert.deepEqual(a.calculation.metrics.filter(m=>m.label.startsWith('Сначала')).map(m=>[m.label,m.value,m.unit,m.metricId]),[
 ['Сначала дорогие · проценты','2759','money',undefined],['Сначала дорогие · месяцев','4','count',undefined],
 ['Сначала небольшие · проценты','3365','money',undefined],['Сначала небольшие · месяцев','4','count',undefined]]);
};
registerStockFinancialScenarios('debt priority uses each stated debt and one shared monthly budget',[
 [debtComparison,'debt_strategies','label:Сначала дорогие · проценты','2759',expected],
 [debtTerms+debtRows.toReversed().join('; '),'debt_strategies','label:Сначала небольшие · проценты','3365',expected],
 [long(12),'debt_strategies','label:Сначала небольшие · месяцев','3'],
],[
 debtComparison+'; затем посчитай 20% от результата',long(13),long(1),debtComparison.replace('долг 2','долг 1'),debtComparison.replace('долг 1','долг 3'),
 debtComparison.replace('12% годовых','12% в месяц'),debtComparison.replace('400 рублей в месяц','100 рублей в месяц'),
 debtComparison.replace('400 рублей в месяц','400 рублей'),debtComparison.replace(' | минимум: 100 рублей в месяц',''),
 debtComparison.replace('без новых долгов и комиссий; ',''),debtComparison+'; по моему счету «Учебный счёт архива»',
 long(2).replace('400 рублей в месяц','0,01 рубля в месяц'),
],39767);
