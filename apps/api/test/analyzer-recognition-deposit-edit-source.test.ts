import {hasExactRecognitionDepositEditScope,recognitionDepositEditVersion} from '../src/analyzer-recognition-read-contract.ts';
import {strict as assert} from 'node:assert';
import test from 'node:test';
import {ambiguousRecognitionDepositEditQuestion,potentialRecognitionDepositEdit} from '../src/analyzer-recognition-deposit-edit.ts';

test('a deposit question requires a now/recalculate marker before it can request an edit',()=>{
 for(const text of ['Без капитализации','Без капитализации.','А без капитализации.',
  'А теперь без капитализации?','Теперь без капитализации?','Пересчитай без капитализации?',
  'Пересчитайте без капитализации?']){
  assert.equal(potentialRecognitionDepositEdit(text),true,text);
  assert.equal(ambiguousRecognitionDepositEditQuestion(text),false,text);
 }
 for(const text of ['Без капитализации?','А без капитализации?','без капитализации ?']){
  assert.equal(potentialRecognitionDepositEdit(text),false,text);
  assert.equal(ambiguousRecognitionDepositEditQuestion(text),true,text);
 }
 for(const text of ['Без капитализации!','Уже без капитализации?','Посчитано без капитализации?',
  'А теперь без капитализации и без пополнений?','«Теперь без капитализации?»','Без капитализации? Не меняй.']){
  assert.equal(potentialRecognitionDepositEdit(text),false,text);
  assert.equal(ambiguousRecognitionDepositEditQuestion(text),false,text);
 }
});

test('deposit continuation stamps define one exact lane, not authorization',()=>{
 const stamp={recognitionScopeVersion:1,checkpointMac:'a'.repeat(64),checkpointHead:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  dataRevision:'8',accessRevision:'0',erasureRevision:'0',globalRevision:3,timezone:'Europe/Moscow',depositEdit:recognitionDepositEditVersion};
 assert.equal(hasExactRecognitionDepositEditScope(stamp),true);
 assert.equal(hasExactRecognitionDepositEditScope({...stamp,recognitionScopeVersion:2}),false);
 const {checkpointMac,...incomplete}=stamp;
 assert.equal(hasExactRecognitionDepositEditScope(incomplete),false);
 for(const other of ['savingsTargetEdit','plannedObligationView','expenseCategoryAdapter','purchaseAmountAdapter','sectionChainRestore','unknown'])
  assert.equal(hasExactRecognitionDepositEditScope({...stamp,[other]:null}),false);
});
