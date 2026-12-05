import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openConceptQuestion,checkedOpenConcept} from '../src/analyzer-next-open-concept.ts';
test('open concept is educational only; private data, fresh facts and actions cannot enter',()=>{
 for(const q of ['Что такое дюрация облигации?','Чем отличается номинальная доходность от реальной?','Почему растет цена облигации?','Почему меняется цена облигации?','Объясни мне дюрацию','Как работает денежный мультипликатор?'])assert.ok(openConceptQuestion(q),q);
 for(const q of ['Что такое ключевая ставка сейчас?','Объясни мои расходы','Объясни 15% по кредиту','Что такое облигация и рассчитай доход','Что купить?','Что такое аннуитет?'])assert.ok(!openConceptQuestion(q),q);
});
test('qualitative output is grounded to original question and rejects unverified numeric claims',()=>{
 const question='Что такое дюрация облигации?',v={version:'cashneuro-next-review/1',decision:'accept',conditions:[{quote:question,covered:true}],explanation:'Дюрация характеризует чувствительность стоимости облигации к изменению доходности.'};
 assert.equal(checkedOpenConcept(v,question).text,v.explanation);
 assert.equal(checkedOpenConcept({...v,explanation:'Гарантированно заработаете 100000 рублей.'},question).accepted,false);
 assert.throws(()=>checkedOpenConcept({...v,conditions:[{quote:'другой вопрос',covered:true}]},question));
});