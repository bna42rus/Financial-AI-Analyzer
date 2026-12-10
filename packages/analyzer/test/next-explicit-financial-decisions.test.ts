import {test} from 'node:test';
import assert from 'node:assert/strict';
import {explicitFinancialDecision,evaluateExplicitFinancialDecision} from '../src/next/explicit-financial-decisions.ts';
test('typed explicit financial formulas reject incompatible units and never evaluate arbitrary expressions',()=>{
 const run=(q:string)=>{const a=explicitFinancialDecision(q);assert.ok(a);return evaluateExplicitFinancialDecision(a);};
 assert.equal(run('Объясни и посчитай коэффициент «Проверка»: формула A / B; A = 100 рублей; B = 2 операции').clarification,true);
 assert.equal(run('Объясни и посчитай мой коэффициент «Без определения»').clarification,true);
 assert.equal(explicitFinancialDecision('Объясни и посчитай коэффициент «X»: формула A ** B; A = 2 рублей; B = 3 рублей'),null);
 assert.equal(explicitFinancialDecision('Объясни и посчитай коэффициент «X»: формула A / B; A = 2 рублей; B = 3 рублей и удали операции'),null);
 assert.match(run('Объясни и посчитай показатель «X»: формула A + B; A = 1 рубль; B = 2 рублей').text,/Результат: 3,00 ₽/u);
 assert.match(run('Объясни и посчитай показатель «X»: формула A / B; A = 1 рубль; B = 3 рублей').text,/Результат: 0,3333/u);
 assert.equal(run('Объясни и посчитай показатель «X»: формула A / B; A = 1 рубль; B = 0 рублей').clarification,true);
});
