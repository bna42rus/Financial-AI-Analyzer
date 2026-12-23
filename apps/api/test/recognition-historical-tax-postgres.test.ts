import assert from 'node:assert/strict';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {depositTax,securitiesTax,documentedTax} from './recognition-historical-tax-examples.ts';

const earlier=depositTax.replace('2025 год','2024 год').replace('250000 рублей','230000 рублей').replace('2390000 рублей','0 рублей')+'; примененный налоговый вычет: 1000 рублей';
const nonresident=depositTax.replace('статус резидента: резидент','статус резидента: нерезидент').replace('2390000 рублей','0 рублей');
const dated=(body:Record<string,unknown>)=>{const a=body.answer as {text:string};assert.match(a.text,/2026-12-06|06\.12\.2026/u);assert.match(a.text,/nalog\.gov\.ru/u);};
// 250000 − 210000 = 40000; 10000 in lower and 30000 in upper range of this stored example.
registerStockFinancialScenarios('dated deposit-tax snapshot uses stated eligible interest, carry and disjoint aggregate',[
 [depositTax,'ru_deposit_tax','tax','580000',dated],
 [earlier,'ru_deposit_tax','tax','247000',dated],
 [nonresident,'ru_deposit_tax','tax','600000',dated],
 [depositTax.replace('НДФЛ по вкладам','налог на проценты вкладов').replace('250000 рублей','100000 рублей'),'ru_deposit_tax','tax_base','0',dated],
],[
 depositTax.replace('2025 год','2026 год'),depositTax.replace('2026-12-06','2026-12-07'),depositTax.replace('редакция правил: 2026-12-06; ',''),
 depositTax.replace('учитываемый перенос: 0 рублей; ',''),depositTax.replace('статус резидента: резидент','статус резидента: уточни'),
 nonresident.replace('2025 год','2024 год'),nonresident.replace('другая налоговая база: 0 рублей','другая налоговая база: 100 рублей'),
 depositTax+'; примененный налоговый вычет: 1000 рублей',depositTax+'; используй фактические данные всех моих банков',
],39767);
// 100000 incremental basis straddles the 2.4m threshold equally, independently 6500 + 7500.
registerStockFinancialScenarios('dated securities-tax snapshot separates a documented final base from its components',[
 [securitiesTax,'ru_securities_tax','tax','1400000',dated],
 [documentedTax,'ru_securities_tax','tax_base','10000000',dated],
 [documentedTax+'; удержанный налог: 3000 рублей','ru_securities_tax','label:Оценочная разница между приростом налога и удержанием','1100000',dated],
 [documentedTax.replace('250000 рублей','50000 рублей'),'ru_securities_tax','tax_base','0',dated],
],[
 securitiesTax.replace('2025 год','2026 год'),securitiesTax.replace('2025 год','2024 год'),securitiesTax.replace('статус резидента: резидент','статус резидента: нерезидент'),
 documentedTax.replace('подтвержденные расходы: 100000 рублей; ',''),documentedTax+'; подтвержденная налоговая база: 1000 рублей',
 securitiesTax+'; налогооблагаемый доход: 1500 рублей',securitiesTax.replace('другая налоговая база: 2350000 рублей','моя зарплата: 2350000 рублей'),
 securitiesTax.replace('100000 рублей','100000 долларов'),securitiesTax+'; эти же суммы учти ещё раз для дивидендов',
 securitiesTax.replace('суммы за один указанный налоговый период без повторного учета другой базы; ',''),
],39767);
