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
