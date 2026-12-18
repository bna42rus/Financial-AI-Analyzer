import { strict as assert } from 'node:assert';
import test from 'node:test';
import { cleanAssistantQuestion } from '../../../packages/analyzer/src/assistant-plan.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery } from '../src/analyzer-recognition-calculator-binding.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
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
