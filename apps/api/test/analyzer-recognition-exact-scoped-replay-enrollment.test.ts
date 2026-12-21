import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {matchesSyntheticBudgetedScopedCompoundEnrolledSource as matches,
 readSyntheticBudgetedScopedCompoundPublicationForExactSource as read}
 from '../src/analyzer-recognition-scoped-compound-cold-read.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';

const original='Покажи сумму расходов за январь 2024 года; отдельно: Термин: аннуитетный платёж. О чём тут вообще речь?';
const sourceDigest=recognitionDigest(original),globalRevision=3;
const enrolled={expectedSourceDigest:sourceDigest,expectedGlobalRevision:globalRevision};

test('exact enrolled source replay pins select the same signed case only, without classifying a new text',()=>{
 const recorded={sourceDigest,globalRevision};
 assert.equal(matches(enrolled,recorded),true);
 for(const text of [
  original+' ',
  original.replace('2024','2025'),
  original.replace('платёж','платеж'),
  'Покажи сумму расходов за январь 2024 года',
  original.replace('сумму расходов','сумму доходов'),
  original.replace('январь 2024 года','январь'),
  'Сравни два последних месяца из нашего разговора. По каким категориям рост?',
 ])assert.equal(matches({expectedSourceDigest:recognitionDigest(text),expectedGlobalRevision:globalRevision},recorded),false,text);
 assert.equal(matches({...enrolled,expectedGlobalRevision:globalRevision+1},recorded),false);
 assert.equal(matches(enrolled,{...recorded,globalRevision:globalRevision+1}),false);
});

test('reject malformed digest or revision rather than broadening enrollment or using the old cold path',async()=>{
 for(const expectedSourceDigest of ['',sourceDigest.toUpperCase(),sourceDigest+'\n','ab'.repeat(31)])
  assert.equal(matches({...enrolled,expectedSourceDigest},{sourceDigest,globalRevision}),false);
 for(const expectedGlobalRevision of [-1,3.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])
  assert.equal(matches({...enrolled,expectedGlobalRevision},{sourceDigest,globalRevision}),false);
 // Invalid pins terminate before even reading runtime authority, let alone
 // any real DB, saved content, provider or ordinary endpoint fallback.
 const malformed=new Proxy({...enrolled,expectedSourceDigest:'invalid'},{get(target,key,receiver){
  assert.ok(key==='expectedSourceDigest'||key==='expectedGlobalRevision','offline denial touches no runtime fields');
  return Reflect.get(target,key,receiver);
 }}) as Parameters<typeof read>[0];
 assert.equal(await read(malformed),null);
});
