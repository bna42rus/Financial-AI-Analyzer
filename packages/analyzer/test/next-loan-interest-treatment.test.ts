import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ambiguousLoanTreatment,ordinaryLoanTreatment,stripLoanCapitalization,loanCapitalizationExplanation} from '../src/next/loan-interest-treatment.ts';
test('capitalization of loan interest is not a deposit or an implicit ordinary schedule',()=>{
 assert.ok(ambiguousLoanTreatment('Кредит 120000 под 12% на 12 месяцев с капитализацией'));
 assert.equal(stripLoanCapitalization('Кредит 120000 под 12% на 12 месяцев с капитализацией'),'кредит 120000 под 12% на 12 месяцев');
 assert.ok(ordinaryLoanTreatment('Обычный кредит без капитализации'));
 assert.ok(!ambiguousLoanTreatment('Вклад с капитализацией'));
 assert.ok(!ambiguousLoanTreatment('Кредит без капитализации'));
 assert.ok(!ambiguousLoanTreatment('Сравни кредит и вклад с капитализацией'));
 assert.match(loanCapitalizationExplanation('Что такое капитализация кредита?')??'',/основному долгу/);
});
