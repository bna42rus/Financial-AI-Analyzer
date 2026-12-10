import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monthlyFinancialReport} from '../src/next/monthly-financial-report.ts';
test('monthly report keeps one calendar scope and refuses future facts or unrelated commands',()=>{
 assert.deepEqual(monthlyFinancialReport('Собери один отчёт за месяц: расходы, бюджеты и выплаты по кредитам','2026-12-10'),{kind:'month',from:'2026-11-01',through:'2026-11-30',observedThrough:'2026-11-30'});
 assert.deepEqual(monthlyFinancialReport('Собери один отчёт за декабрь 2026: расходы, бюджеты и выплаты по кредитам','2026-12-10'),{kind:'month',from:'2026-12-01',through:'2026-12-31',observedThrough:'2026-12-10'});
 assert.deepEqual(monthlyFinancialReport('Собери один отчёт за январь 2027: расходы, бюджеты и выплаты по кредитам','2026-12-10'),{kind:'clarify',reason:'future'});
 assert.equal(monthlyFinancialReport('Собери один отчёт за месяц: расходы, бюджеты и выплаты по кредитам и удали операции','2026-12-10'),null);
});
