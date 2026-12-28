import test from 'node:test';
import assert from 'node:assert/strict';
import {provedGoalOpening,goalConditions,independentlyBoundGoal} from '../src/next/goal-condition-proof.ts';
import {mergeGoal,simpleGoalOpening} from '../src/next/goal-context.ts';
import {uncoveredSource,stripRetainedFields} from '../src/next/condition-coverage.ts';
import {durationSensitivity} from '../../../scripts/analyzer-duration-oracle.ts';
const question='Хочу накопить 875321 рублей, на жизнь 51700 рублей, уже накоплено 152000 рублей, зарплата 97600 рублей, сколько можно откладывать?';
test('typed money roles commute but extra material conditions and conflicting units cannot disappear',()=>{
 const proof=provedGoalOpening(question);assert.ok(proof);assert.deepEqual(Object.fromEntries(proof.edits.map(e=>[e.field,e.value])),{targetRubles:'875321.00',monthlyLivingRubles:'51700.00',initialRubles:'152000.00',monthlyIncomeRubles:'97600.00'});
 for(const q of [question+' Кроме трат на страховку',question+' но по другой ставке',question.replace('на жизнь','не на жизнь'),question.replace('97600 рублей','97600 рублей в год'),question.replace('97600 рублей','97600 долларов'),question.replace('97600 рублей','97600 рублей или 44000 рублей'),question+' и сравни с кредитом',question.replace('сколько можно','зарплата 88000 рублей, сколько можно')])assert.equal(provedGoalOpening(q),null,q);
 assert.equal(!!goalConditions('Книга о бюджете для брата'),false);
});
test('open-purpose model fills only a named slot; qualifiers cannot be smuggled in the name',()=>{
 const q='Коплю на телескоп, цель 875321 рублей, зарплата 97600 рублей, сколько откладывать?';
 assert.equal(independentlyBoundGoal(q,{purpose:'телескоп',edits:[]}),true);
 for(const p of ['автомобиль','телескоп или автомобиль',null])assert.equal(independentlyBoundGoal(q,{purpose:p,edits:[]}),false);
 assert.equal(independentlyBoundGoal(q+' без зарплаты',{purpose:'телескоп',edits:[]}),false);
});
test('span coverage rejects crossed spans; retained fields may not collide with the edit',()=>{
 assert.equal(uncoveredSource('abcdef',[{start:0,end:3},{start:2,end:5}]),null);
 const roles={сумму:'principal',ставку:'rate',срок:'months',капитализацию:'capitalization'};
 assert.equal(stripRetainedFields('сохрани сумму и срок, но включи капитализацию',roles,'capitalization'),'включи капитализацию');
 assert.equal(stripRetainedFields('сохрани капитализацию и срок, но включи капитализацию',roles,'capitalization'),null);
});
test('duration wording equivalence requires bond price sensitivity, never the isolated word rates',()=>{
 assert.equal(durationSensitivity('Дюрация показывает, насколько цена облигации чувствительна к изменению рыночных процентных ставок.'),true);
 for(const text of ['Срок погашения и процентные ставки.','Цена облигации не зависит от изменения ставок.','При росте доходности цена растет. Цена облигации реагирует на изменение ставок.','Чувствительность купона к изменению ставок.'])assert.equal(durationSensitivity(text),false);
});

test('a currency in a free-form goal name cannot turn unconverted amounts into rubles',()=>{
 for(const currency of ['USD','EUR','CHF','долларах','€']){
  for(const start of ['Хочу накопить на','Коплю на']){
   const name='дом в '+currency,q=start+' '+name+', цель 1000000, зарплата 100000, сколько откладывать?';
   assert.equal(provedGoalOpening(q),null);assert.equal(independentlyBoundGoal(q,{purpose:name,edits:[]}),false);
   assert.equal(simpleGoalOpening(start+' '+name),null);assert.throws(()=>mergeGoal({purpose:name,edits:[]},q),/TASK_GOAL_RUBLES_REQUIRED/);
  }
 }
});

test('purchase purpose is bound across distinct price and down-payment roles, never across unknown qualifiers',()=>{
 const q='Хочу купить квартиру, нужно накопить на первоначальный взнос 3,5 млн, зарплата 200к, накоплено 50000 рублей, на жизнь 100000 рублей, цена квартиры 10 млн, сколько откладывать?';
 for(const text of [q,'На жизнь 100 тыс; мы планируем приобрести автомобиль; зарплата 200 тыс; стоимость автомобиля 10 млн; первоначальный взнос 3,5 млн; уже есть 50 тыс. Сколько можно откладывать в месяц?']){
  const proof=provedGoalOpening(text);assert.ok(proof,text);assert.equal(proof.purpose,'первоначальный взнос');
  const draft=mergeGoal(proof,text);assert.deepEqual(draft.values,{targetRubles:'3500000.00',priceRubles:'10000000.00',monthlyIncomeRubles:'200000.00',monthlyLivingRubles:'100000.00',initialRubles:'50000.00'});
 }
 for(const text of [q.replace('цена квартиры','цена дома'),q.replace('купить квартиру','купить квартиру или машину'),q.replace('Хочу','Не хочу'),q+' Затем сравни вклады.',q.replace('10 млн','10 млн евро'),q.replace('сколько откладывать','как накопить быстрее'),q.replace('первоначальный взнос','ремонт'),q.replace('купить квартиру','купить квартиру в кредит'),q.replace('зарплата 200к','зарплата 200к, доход 150к')]){
  assert.equal(provedGoalOpening(text),null,text);
 }
});
