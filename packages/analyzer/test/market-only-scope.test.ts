import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bankProductLookupQuestion} from '../src/next/market-only-scope.ts';
test('explicit shopping is distinguished from manual terms and ledger questions',()=>{
 for(const q of ['В каком банке выгоднее открыть вклад?','Где выгоднее взять ипотеку?','Покажи банки по военной ипотеке','Найди лучшие предложения по вкладам банков','Подбери банк с вкладом под 12%','Найди предложения по вкладам в Сбере и ВТБ'])assert.equal(bankProductLookupQuestion(q),true,q);
 for(const q of ['Сравни вклад под 12% и вклад под 13%','Где выгоднее хранить деньги: вклад или накопительный счёт?','Какие комиссии нужно учесть при сравнении банковских предложений?','Какая средняя ставка по вкладам?','Покажи ставки по вкладам','Сколько я потратил в Сбере?','Рассчитай кредит в ВТБ на 100000 рублей под 10% на 24 месяца'])assert.equal(bankProductLookupQuestion(q),false,q);
});
