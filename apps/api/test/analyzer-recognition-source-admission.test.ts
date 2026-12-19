import { strict as assert } from 'node:assert';
import test from 'node:test';
import { cleanAssistantQuestion } from '../../../packages/analyzer/src/assistant-plan.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorNewTopic,bindRecognitionCalculatorQuery,verifyRecognitionCalculatorCandidate}
 from '../src/analyzer-recognition-calculator-binding.ts';
import {bindRecognitionNewTopic,isIssuedRecognitionNewTopic} from '../src/analyzer-recognition-new-topic.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {recognitionExecutionKey} from '../src/analyzer-recognition-catalogue.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import { preparePublishedRecognitionQuestion } from '../src/analyzer-recognition-source-admission.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';

const budget=()=>recognitionWorkBudget(1000,()=>0,65536);

test('valid R18 grouping keeps the exact authenticated original, source digest, and UTF-16 evidence',async()=>{
 const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
 for(const grouped of ['12\u00a0345,60','12\u202f345,60','12 345,60','1\u00a0234\u202f567,89']){
  const raw='Посчитай 10% от '+grouped+' рублей.';
  const admitted=await preparePublishedRecognitionQuestion(raw);
  assert.equal(admitted,raw);
  const frame={requestId:'grouping-only',sourceDigest:recognitionDigest(admitted),basisDigest:recognitionDigest(basis)};
  const catalog={basisDigest:frame.basisDigest,complete:true,entities:[]};
  const source=issueRecognitionExtractionSource(frame,admitted,catalog,budget());
  assert.equal(source.status,'issued');
  const bound=bindRecognitionCalculatorQuery(source.source,basis,budget());assert.equal(bound.status,'proven',JSON.stringify(bound));
  assert.equal(bound.node.parameters?.['scenario.base'],grouped.startsWith('12')?'1234560':'123456789');
  const value=bound.obligations.find(o=>o.id.endsWith('scenario.base:value'));assert.ok(value);
  assert.equal(admitted.slice(value.start,value.end),grouped+' рублей');
  if(/[\u00a0\u202f]/u.test(raw)){
   assert.equal(recognitionDigest(cleanAssistantQuestion(raw))===frame.sourceDigest,false);
   assert.deepEqual(issueRecognitionExtractionSource(frame,cleanAssistantQuestion(raw),catalog,budget()),
    {status:'unresolved',reason:'source_changed'});
  }
 }
});

test('rejects all non-grouping differences, partial numeric envelopes, quote identity, and privacy edits',async()=>{
 for(const raw of [
  'Сумма 12\u00a034', 'Сумма 1 234\u202f56', 'Сумма 1\u00a0234 56',
  'Сумма 1\u00a0\u202f234', 'Сумма 1\u202f234,56,78', 'Сумма 1\u202f234/567',
  'Сумма 1\u00a0234–567', 'Сумма 1\u202f234e2', 'Сумма 1\u202f234.5.6',
  'Сумма −\u00a020', 'Сумма −20\u202f000', 'В профиле «12\u202f345»',
  'В профиле «12\u202f345', 'Доходы\u00a0за октябрь', 'Сумма 1000\u202fрублей',
  'Сумма １2\u00a0345', 'Сумма ﬃ 12\u00a0345', 'Сумма 12\u202f345\u200b рублей',
  'Сумма 12\u202f345\nрублей', ' Сумма 12\u00a0345', 'Сумма 12\u00a0345 ',
  'Сумма 12\u2007345', 'Сумма 12\u2009345',
  'пароль: 12\u202f345', 'секрет=12\u00a0345', 'номер документа: 12\u202f345\u202f678',
  'Карта 1\u00a0234\u00a0567\u00a0890\u00a0123', 'Исходник 12\u202f345 ₽; runner@example.test',
 ]){
  const cleaned=cleanAssistantQuestion(raw);
  assert.notEqual(cleaned,raw,'case must trigger the existing exact-source guard');
  assert.equal(await preparePublishedRecognitionQuestion(raw),cleaned,JSON.stringify(raw));
 }
 const withAstralPrefix='🙂 Сумма 12\u202f345 рублей';
 assert.equal(await preparePublishedRecognitionQuestion(withAstralPrefix),withAstralPrefix);
 assert.equal(await preparePublishedRecognitionQuestion(withAstralPrefix),withAstralPrefix,'admission is replay-stable');
 assert.equal(await preparePublishedRecognitionQuestion('Сумма 1000 рублей'),'Сумма 1000 рублей');
 await assert.rejects(preparePublishedRecognitionQuestion('a'.repeat(2001)),/ASSISTANT_QUESTION_INVALID/u);
 await assert.rejects(preparePublishedRecognitionQuestion(123),/ASSISTANT_QUESTION_INVALID/u);
});

const freshBasis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
function freshSource(text:string,basis:JsonObject=freshBasis,entities:{id:string;name:string;role:string}[]=[]){
 const frame={requestId:'fresh-topic',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const extracted=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
 assert.equal(extracted.status,'issued');return extracted.source;
}

test('a proved V4 fresh topic binds its whole original suffix, without old target, data or new wire fields',()=>{
 for(const [text,owner,parameters,expected]of [
  ['Теперь новый вопрос: 10% от 9000 ₽.','percentage',{'scenario.base':'900000','scenario.percent':'10'},'90000'],
  ['Теперь новый вопрос: 10% от 18000 ₽.','percentage',{'scenario.base':'1800000','scenario.percent':'10'},'180000'],
  ['Другая тема: Вычисли 20% от 12\u202f345,60 рублей.','percentage',{'scenario.base':'1234560','scenario.percent':'20'},'246912'],
  ['Новая задача: Вклад 100000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией.','deposit',
   {'deposit.principal':'10000000','deposit.annualRate':'12','deposit.months':'2','deposit.capitalization':true},'10201000'],
 ] as const){
  const source=freshSource(text);
  assert.equal(bindRecognitionCalculatorQuery(source,freshBasis,budget()).status,'unresolved','whole fresh prefix is not ignored by the normal binder');
  const scope=bindRecognitionNewTopic(source,budget());assert.ok(scope);
  const proof=bindRecognitionCalculatorNewTopic(source,freshBasis,budget());assert.equal(proof.status,'proven',JSON.stringify(proof));
  assert.equal(proof.node.proof,'true');assert.equal(proof.node.operation,owner);assert.deepEqual(proof.node.parameters,parameters);
  const calculated=invokeRecognitionCalculator(recognitionExecutionKey(proof.node),proof.node.variant!,proof.node.parameters!,budget());
  assert.equal(calculated.kind,owner);
  assert.equal(calculated.kind==='deposit'?calculated.endingMinor:'metrics'in calculated?calculated.metrics[1]?.value:undefined,expected);
  assert.equal(proof.frame.sourceDigest,recognitionDigest(text));assert.equal(proof.frame,source.frame);
  assert.ok(!Object.hasOwn(proof.expectedTask,'context')&&!Object.hasOwn(proof.expectedTask,'id'));
  const [reset]=proof.obligations.filter(x=>x.atom.role==='explicit_new_task');
  assert.ok(reset);assert.deepEqual({start:reset.start,end:reset.end},scope.prefix);
  assert.ok(proof.obligations.filter(x=>x!==reset).every(x=>x.start>=scope.body.start));
  assert.equal(verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,budget()),true);
  assert.equal(verifyRecognitionCalculatorCandidate(structuredClone(proof),proof.expectedTask,budget()),false);
  assert.equal(isIssuedRecognitionNewTopic(structuredClone(scope),source),false);
  retireRecognitionExtractionSource(source);
  assert.equal(isIssuedRecognitionNewTopic(scope,source),false);
  assert.equal(verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,budget()),false);
 }
});

test('fresh boundary does not hide another clause, operator, context, entity or live strict question',()=>{
 for(const text of [
  'Теперь 10% от 9000 ₽.', 'А теперь новый вопрос: 10% от 9000 ₽.', // explicit edit candidate overlaps the proposed prefix
  'Пожалуй новый вопрос: 10% от 9000 ₽.', 'Не новый вопрос: 10% от 9000 ₽.',
  'Новый вопрос, 10% от 9000 ₽.', 'Новый вопрос: \n10% от 9000 ₽.', '«Новый вопрос»: 10% от 9000 ₽.',
  'Новый вопрос: новый вопрос: 10% от 9000 ₽.', 'Новый вопрос: 10% от той же суммы.',
  'Новая задача: 10% от 9000 ₽; заплати этот итог.', 'Другой расчёт: 10% от 9000 ₽ в месяц.',
  'Новый вопрос: 10% от доходов за ноябрь.', 'Теперь новый вопрос: 9000 ₽.',
 ])assert.notEqual(bindRecognitionCalculatorNewTopic(freshSource(text),freshBasis,budget()).status,'proven',text);
 const text='Теперь новый вопрос: 10% от 9000 ₽.';
 const entity=freshSource(text,freshBasis,[{id:'one',name:'новый вопрос',role:'account'}]);
 assert.equal(bindRecognitionNewTopic(entity,budget()),null);
 for(const basis of [
  {...freshBasis,globalRevision:1},{...freshBasis,clarificationTargetDigest:'a'.repeat(64)},
  {...freshBasis,clarificationProtocol:'cashneuro-recognition-scalar-gap/2'},{...freshBasis,cashInspectionView:'cash_shortage_days'},
 ])assert.equal(bindRecognitionCalculatorNewTopic(freshSource(text,basis),basis,budget()).status,'unresolved');
 assert.equal(bindRecognitionCalculatorNewTopic(freshSource(text),{...freshBasis,globalRevision:1},budget()).status,'unresolved');
 assert.equal(bindRecognitionCalculatorNewTopic(freshSource(text),freshBasis,recognitionWorkBudget(1000,()=>0,5)).status,'unresolved');
});
