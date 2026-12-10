import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBudgetLimitChange,parseBudgetComparison} from '../src/next/budget-decisions.ts';
test('budget decisions bind explicit amounts, names and period, not an arbitrary current selection',()=>{
 assert.deepEqual(parseBudgetLimitChange('Уменьши лимит бюджета «A» до 4250,50 рублей со следующего периода после показа последствий'),{kind:'reduce_budget_limit',name:'A',amountMinor:'425050',applyFrom:'next'});
 assert.deepEqual(parseBudgetLimitChange('Перенеси 1000 рублей лимита из бюджета «A» в бюджет «B» с текущего периода, сначала покажи результат'),{kind:'transfer_budget_limit',fromName:'A',toName:'B',amountMinor:'100000',applyFrom:'current'});
 assert.equal(parseBudgetLimitChange('Перенеси 1000 рублей из бюджета «A» в бюджет «a» с текущего периода'),null);
 assert.equal(parseBudgetLimitChange('Уменьши лимит бюджета «A» до 1000 рублей'),null);
 assert.equal(parseBudgetLimitChange('Перенеси 1000 рублей из бюджета «A» в бюджет «B» со следующего месяца и удали операции'),null);
 assert.equal(parseBudgetComparison('Почему расходы по категории «Продукты» отличаются от факта бюджета «A» за ноябрь 2026')?.period,'за ноябрь 2026');
});
