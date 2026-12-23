import assert from 'node:assert/strict';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {newOpening as n,fundedMaturity as f,regularLoan as l,savingsContributions as v} from './recognition-calendar-chain-examples.ts';
const kind='graph:cashflow_calendar',native=(b:Record<string,unknown>)=>(b.answer as {report:{sections:{calculation:{kind:string;input:{entries:{label:string;amountRubles:string;firstDate:string;certainty:string}[]}}}[]}}).report.sections.map(s=>s.calculation);
registerStockFinancialScenarios('a calendar may consume only same-plan executed and typed payment/deposit streams',[
 [n,kind,'ending','202412',b=>{const [parent,calendar]=native(b);assert.equal(parent!.kind,'deposit');assert.deepEqual(calendar!.input.entries.map(e=>[e.firstDate,e.amountRubles,e.certainty]),[['2027-01-01','1200.00','confirmed'],['2027-03-01','1224.12','conditional']]);}],
 [f,kind,'ending','322412',b=>assert.deepEqual(native(b)[1]!.input.entries.map(e=>e.amountRubles),['1224.12'])],
 [l,kind,'ending','-100000',b=>{const [parent,calendar]=native(b);assert.equal(parent!.kind,'loan');assert.deepEqual(calendar!.input.entries.map(e=>e.amountRubles),['1000.00','1000.00','1000.00']);}],
 [v,kind,'ending','202512',b=>assert.deepEqual(native(b)[1]!.input.entries.map(e=>e.amountRubles),['1200.00','100.00','100.00','1425.12'])],
],[
 n.replace('новое открытие','уже профинансирован'),f.replace('уже профинансирован','новое открытие'),f.replace(' | уже профинансирован',''),
 n.replace('возврат вклада из раздела 1','платежи по кредиту из раздела 1'),l.replace('из раздела 1','из чата'),
 f.replace('из раздела 1','из раздела 2'),f.replace(' | по исходной дате',' | как-нибудь'),f.replace('2027-03-01 |','2027-03-29 |'),
 n.replace('«Возврат»','«Размещение»'),f+'; внеси реальные деньги',v.replace('; пополнения вклада из раздела 1 «Пополнение»: 2027-02-01 | по исходной дате',''),
],39768);
