import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { proveExplicitCashScheduleSource, proveSelectedSavedPaymentPlanScenarioSource } from '../src/analyzer-recognition-cash-schedule-source.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';

const budget=()=>recognitionWorkBudget(10_000,()=>0,65_536);
function issue(text:string){
 const basisDigest=recognitionDigest({test:true});
 const result=issueRecognitionExtractionSource({requestId:'saved-calendar-test',basisDigest,sourceDigest:recognitionDigest(text)},
  text,{basisDigest,complete:true,entities:[]},budget());
 assert.equal(result.status,'issued');return result.source;
}
const base='Покажи прогноз по сохранённому плану платежей: остаток на начало плана: 1 003,07 рубля; начало плана: 28 февраля 2028 года; конец плана: 2 марта 2028 года';

test('closed saved plan selection owns exact RUB and both civil dates, separate from manual events',()=>{
 for(const text of [base,'Рассчитай кассовый сценарий по сохраненному плану платежей: конец плана: 2028-03-02; стартовый остаток: 1003,07 ₽; начало плана: 2028-02-28']){
  const source=issue(text), proof=proveSelectedSavedPaymentPlanScenarioSource(source,budget());
  assert.ok(proof);assert.equal(proof.scope,'saved_payment_plan');
  assert.deepEqual([proof.starting.value.value,proof.from.value.value,proof.through.value.value],['100307','2028-02-28','2028-03-02']);
  assert.match(text.slice(proof.starting.value.unit.start,proof.starting.value.unit.end),/рубл|₽/u);
  assert.match(text.slice(proof.operation.start,proof.operation.end),/сохран[её]нному плану платежей/u);
  assert.equal(proveExplicitCashScheduleSource(source,budget()),null);
  retireRecognitionExtractionSource(source);
  assert.equal(proveSelectedSavedPaymentPlanScenarioSource(source,budget()),null);
 }
 const manual=issue(base.replace('сохранённому плану платежей','введённому плану')+'; введённые платежи: 2028-02-29 списание 50 рублей');
 assert.ok(proveExplicitCashScheduleSource(manual,budget()));
 assert.equal(proveSelectedSavedPaymentPlanScenarioSource(manual,budget()),null);
 retireRecognitionExtractionSource(manual);
});

test('scope cannot infer a year, currency, real balance, recurring event, another source, missing/extra role or overlong horizon',()=>{
 for(const text of [base.replace('2028 года','2029 года'),base.replace('28 февраля 2028 года','29 февраля 2027 года'),
  base.replace('28 февраля 2028 года','28 февраля'),base.replace('2 марта 2028 года','20 апреля 2028 года'),
  base.replace('рубля','доллара'),base.replace(' рубля',''),base.replace('1 003,07 рубля','мой реальный остаток'),
  base.replace('сохранённому','предыдущему'),base.replace('; конец плана: 2 марта 2028 года',''),
  base+'; добавь реальные обязательства',base+'; введённые платежи: 2028-02-29 списание 50 рублей',
  base+'; стартовый остаток: 0 ₽']){
  const source=issue(text);try{assert.equal(proveSelectedSavedPaymentPlanScenarioSource(source,budget()),null,text);}
  finally{retireRecognitionExtractionSource(source);}
 }
});
