import assert from 'node:assert/strict';
import test from 'node:test';
import {expenseEntityComparisonProjection,renderExpenseEntityComparison} from '../src/analyzer-recognition-expense-entity-comparison-display.ts';

const window={from:'2026-10-01',through:'2026-10-31'},a={label:'Основная карта',amountMinor:'350001'},b={label:'Вторая карта',amountMinor:'260002'};
test('named operand order is preserved and an unqualified ruble difference is absolute',()=>{
 const first=expenseEntityComparisonProjection('account',window,'pair_and_ruble_difference',a,b);
 const second=expenseEntityComparisonProjection('account',window,'pair_and_ruble_difference',b,a);
 assert.ok(first&&second);
 assert.deepEqual(first.amounts,[a,b]);assert.deepEqual(second.amounts,[b,a]);
 assert.equal(first.differenceMinor,'89999');assert.equal(second.differenceMinor,'89999');
 assert.match(renderExpenseEntityComparison(second),/Разница между сч[её]тами: 899,99 ₽\.$/u);
});
test('native amounts keep the sign for net refunds, exact ties are zero, and no unasked delta is rendered',()=>{
 const refund={label:'Расходы с возвратами',amountMinor:'-701'};
 const other={label:'Другие расходы',amountMinor:'-701'};
 const checked=expenseEntityComparisonProjection('category',window,'pair_and_ruble_difference',refund,other);
 assert.ok(checked);assert.equal(checked.differenceMinor,'0');
 assert.match(renderExpenseEntityComparison(checked),/−7,01 ₽\./u);
 const pair=expenseEntityComparisonProjection('category',window,'pair',refund,other);
 assert.ok(pair);assert.equal(pair.differenceMinor,undefined);
 assert.doesNotMatch(renderExpenseEntityComparison(pair),/разница|процент/iu);
});
test('ambiguous captions and malformed amounts cannot be rendered as distinct verified sides',()=>{
 assert.equal(expenseEntityComparisonProjection('account',window,'pair',a,{...b,label:'основная карта'}),null);
 assert.equal(expenseEntityComparisonProjection('account',window,'pair',a,{...b,label:'Вторая\nкарта'}),null);
 assert.equal(expenseEntityComparisonProjection('account',window,'pair',{...a,amountMinor:'3500,01'},b),null);
});
