import {test} from 'node:test';
import assert from 'node:assert/strict';
import {financialConceptText,financialConcepts} from '../src/financial-concepts.ts';
import {conceptDialogue} from '../src/next/concept-dialogue.ts';
import {emptyState} from '../src/next/tasks.ts';
import type {LoanTask} from '../src/next/tasks.ts';
import {calculateFinancial} from '../src/calculators.ts';
import {savedLoanExplanation} from '../src/next/loan-explanation.ts';
import {nextInformationText} from '../src/next/information.ts';
test('every curated educational concept has an exact local definition through the next route',()=>{
 for(const concept of financialConcepts)for(const form of concept.forms){
  assert.equal(financialConceptText('Что такое '+form+'?'),concept.text,form);
  assert.equal(nextInformationText('Объясни простыми словами '+form),concept.text,form);
 }
});
test('capitalization typo resolves through shared term lexicon and is not a capability refusal',()=>{
 for(const q of ['А что такое капиталзиация?','Что такое капитализация?','Объясни капитализацию простыми словами','Как работает капитализация процентов по вкладу?'])
  assert.match(nextInformationText(q)??'',/начисленн.*процент/iu,q);
});
test('open concepts and requests with calculations, private data, fresh facts or actions are not swallowed by the glossary',()=>{
 for(const q of ['Что такое дюрация?','Что такое ключевая ставка сегодня?','Что такое капитализация и рассчитай вклад','Объясни капитализацию. Посчитай мой доход','Что такое ПСК по моему кредиту?','Объясни облигации и купи их','Объясни какова ставка 12%','Что такое капитализация и инфляция?'])
  assert.equal(financialConceptText(q),null,q);
});

test('educational context compares recognized concepts and supports bounded relative followups',()=>{
 const first=conceptDialogue('Что такое рефинансирование?')!;
 assert.deepEqual(first.context.concepts,['рефинансирование']);
 const compared=conceptDialogue('А чем это отличается от реструктуризации?',first.context)!;
 assert.match(compared.text,/новый кредит погашает старый/);
 assert.deepEqual(compared.context.concepts,['рефинансирование','реструктуризация']);
 assert.match(conceptDialogue('Приведи пример',compared.context)!.text,/действующий кредитор/);
 assert.match(conceptDialogue('А в чем разница?',compared.context)!.text,/рефинансировании/);
 assert.match(conceptDialogue('В чем разница между акцией и облигацией')!.text,/долговое требование/);
 assert.match(conceptDialogue('Чем отличаются ликвидность и доходность')!.text,/доступность денег/);
 for(const q of ['Приведи пример и удали операции','Чем отличается ПСК от ставки 10%','Что такое капитализация и посчитай вклад','Что такое капитализация сегодня','А чем это отличается от неизвестного понятия?','А что выгоднее?','Сравни мои кредиты','Объясни этот расчет'])assert.equal(conceptDialogue(q,first.context),null,q);
 assert.equal(conceptDialogue('Приведи пример'),null);
 assert.equal(conceptDialogue('А чем это отличается от капитализации?',compared.context),null);
});

test('complete multistep education keeps every named concept and never consumes a separate action',()=>{
 const first=conceptDialogue('Что такое инфляция, реальная доходность и финансовая подушка?')!;
 assert.deepEqual(first.context.concepts,['инфляция','реальная доходность','финансовая подушка']);
 assert.match(first.text,/рост общего уровня цен/);
 assert.match(first.text,/покупательной способности/);
 assert.match(first.text,/доступный запас/);
 const examples=conceptDialogue('Приведи примеры',first.context)!;
 assert.equal(examples.context.concepts.length,3);
 assert.match(examples.text,/потере дохода/);
 const chain=conceptDialogue('Что такое акция? Чем она отличается от облигации? Приведи пример.');
 assert.ok(chain);assert.deepEqual(chain.context.concepts,['акция','облигация']);
 assert.match(chain.text,/долговое требование/);
 for(const q of ['Что такое инфляция и удали операции','Что такое инфляция. Покажи расходы','Что такое инфляция и неизвестный термин','Что такое инфляция. Приведи пример и купи акцию'])assert.equal(conceptDialogue(q),null,q);
});

test('saved loan explanations use exact rows and reject unrelated, combined and calendar-relative requests',()=>{
 const scope={userId:'owner',chatId:'chat',generation:'generation'};
 const result=calculateFinancial({kind:'loan',principalRubles:'12000',annualRatePercent:'12',months:12,payment:'annuity'});
 assert.equal(result.kind,'loan');if(result.kind!=='loan')throw Error('loan result');
 // Only immutable loan fields and state discriminants are used by the
 // explanation adapter; no account or operation identifiers are needed.
 const state=emptyState(scope as Parameters<typeof emptyState>[0]);
 const task:LoanTask={handle:'t1',requestId:'loan',dataRevision:'r1',kind:'loan',input:result.input,results:[result]};
 state.history.push(task);state.active=task.handle;
 const before=structuredClone(state);
 for(const q of ['Покажи проценты в первом месяце','Объясни начисление процентов во втором месяце','Покажи платёж за 2-й месяц','Теперь покажи формулу и первый месяц']){
  const answer=savedLoanExplanation(q,state);assert.ok(answer,q);
  assert.match(answer,/Сохранённый график, без пересчёта/);
  assert.match(answer,/Остаток до платежа:/);
  assert.match(answer,/Проценты:/);
  assert.match(answer,/годовая ставка \/ 12/);
 }
 assert.match(savedLoanExplanation('Покажи проценты в 13-м месяце',state)??'',/отсутствует/);
 for(const q of ['Покажи проценты в прошлом месяце','Покажи проценты за год','Покажи проценты в первом месяце и измени ставку','Покажи расходы в первом месяце','Посчитай проценты в первом месяце','Покажи проценты за месяц до оплаты'])assert.equal(savedLoanExplanation(q,state),null,q);
 assert.equal(savedLoanExplanation('Покажи проценты в первом месяце',{...state,active:null}),null);
 assert.deepEqual(state,before);
});
test('expanded educational families consume only the complete informational request',()=>{
 for(const q of [
  'Объясни, почему досрочное погашение снижает переплату',
  'Чем категория отличается от типа операции?',
  'Можно ли считать подписку регулярной по одному списанию?',
  'Как правильно учитывать возвраты покупок?',
  'Какие данные нужны для расчёта процентов по кредитке?',
 ]){
  assert.ok(nextInformationText(q),q);
  assert.equal(nextInformationText(q.replace(/[?!.]+$/u,'')+' и измени мои операции'),null,q);
 }
});
