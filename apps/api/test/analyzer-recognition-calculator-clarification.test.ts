import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorOrClarification, bindRecognitionCalculatorQuery,
  isIssuedRecognitionCalculatorClarification, matchesRecognitionCalculatorClarificationShape,
  proposeRecognitionCalculatorClarificationCompletion } from '../src/analyzer-recognition-calculator-binding.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const baseline:JsonObject={ownerId:'owner', generation:'generation', chatId:'chat', chatEpoch:'epoch',
  dataRevision:'0', accessRevision:'0', globalRevision:0, asOf:'2026-12-18T19:00:00.000Z',
  timezone:'Europe/Moscow', registryVersion:recognitionWire.registry.version!, registryHash:recognitionWire.registryHash};
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
function issued(text:string,entities:{name:string;role:string;id:string}[] = []) {
  const basisDigest=recognitionDigest(baseline);
  const witness=issueRecognitionExtractionSource({requestId:'unit',sourceDigest:recognitionDigest(text),basisDigest},text,
    {basisDigest,complete:true,entities},budget());
  assert.equal(witness.status,'issued',text);
  return witness.source;
}

test('C04 emits one issued non-executable missing scalar for a closed explicit hypothetical deposit',()=>{
  const questions=[
    ['Рассчитай вклад: сумма вклада: 10000 рублей; срок вклада: 12 месяцев; капитализация: без капитализации',
      'deposit.annualRate','percent_per_year','deposit.months','12'],
    ['Посчитай вклад 10000 ₽ под 9% годовых без капитализации',
      'deposit.months','month','deposit.annualRate','9'],
    ['Рассчитай вклад на 50000 рублей на 12 месяцев без капитализации',
      'deposit.annualRate','percent_per_year','deposit.months','12'],
  ] as const;
  for(const [text,missing,unit,known,knownValue] of questions) {
    const source=issued(text);
    const pending=bindRecognitionCalculatorOrClarification(source,baseline,budget());
    assert.equal(pending.status,'clarification_pending',text);
    const {gap}=pending;
    assert.deepEqual(gap.path,[missing]);
    assert.equal(gap.unit,unit);
    assert.deepEqual(gap.frame,source.frame);
    assert.match(gap.descriptorDigest,/^[a-f0-9]{64}$/u);
    const parameters=gap.draft.parameters as JsonObject;
    assert.equal(parameters[known],knownValue);
    assert.equal(parameters['deposit.capitalization'],false);
    assert.ok(!Object.hasOwn(parameters,missing));
    assert.ok(!Object.hasOwn(gap,'node'));
    assert.ok(!Object.hasOwn(gap,'plan'));
    assert.ok(!Object.hasOwn(gap,'output'));
    assert.equal(isIssuedRecognitionCalculatorClarification(gap,source),true);
    assert.equal(isIssuedRecognitionCalculatorClarification(structuredClone(gap),source),false);
    assert.equal(isIssuedRecognitionCalculatorClarification(gap,structuredClone(source)),false);
    assert.equal(bindRecognitionCalculatorQuery(source,baseline,budget()).status,'unresolved');
    retireRecognitionExtractionSource(source);
    assert.equal(isIssuedRecognitionCalculatorClarification(gap,source),false);
  }
});

test('missing is not zero, invalid, unknown-target, incompatible scope, incomplete grammar, or consent',()=>{
  const full='Рассчитай вклад 10000 ₽ на 12 месяцев под 0% годовых без капитализации';
  assert.equal(bindRecognitionCalculatorOrClarification(issued(full),baseline,budget()).status,'proven');
  for(const text of [
    'Вклад 10000 ₽ на 12 месяцев без капитализации',
    'Рассчитай вклад 10000 ₽ без капитализации',
    'Рассчитай вклад 0 ₽ на 12 месяцев без капитализации',
    'Рассчитай вклад 10000 ₽ под 1001% годовых без капитализации',
    'Рассчитай вклад 10000 ₽ под 9% без капитализации',
    'Рассчитай вклад 10000 ₽ на 12 месяцев с капитализацией',
    'Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации по средней ставке',
    'Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации; найди ставку',
    'Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации, а потом переведи деньги',
    'Рассчитай кредит 10000 ₽ на 12 месяцев, аннуитет',
    'Скажи, какая ставка у вклада на 12 месяцев',
    'Рассчитай вклад 10000 ₽ на 12 месяцев, а не 13 месяцев, без капитализации',
  ]) assert.equal(bindRecognitionCalculatorOrClarification(issued(text),baseline,budget()).status,'unresolved',text);
  const positive='Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации';
  assert.equal(bindRecognitionCalculatorOrClarification(issued(positive,[{name:'вклад',role:'account',id:'local'}]),baseline,budget()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorOrClarification(issued(positive),{...baseline,dataRevision:'1'},budget()).status,'unresolved');
});

test('single registered reply verifies a complete native proposal without authorizing any stale draft',()=>{
  const question=issued('Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации');
  const pending=bindRecognitionCalculatorOrClarification(question,baseline,budget());
  assert.equal(pending.status,'clarification_pending');
  const {gap}=pending;
  const stored=JSON.parse(JSON.stringify(gap));
  assert.equal(matchesRecognitionCalculatorClarificationShape(stored,budget()),true);
  assert.equal(matchesRecognitionCalculatorClarificationShape({...stored,descriptorDigest:'0'.repeat(64)},budget()),false);
  assert.equal(matchesRecognitionCalculatorClarificationShape({...stored,path:['deposit.months']},budget()),false);
  assert.equal(matchesRecognitionCalculatorClarificationShape({...stored,obligations:stored.obligations.slice(1)},budget()),false);
  assert.equal(isIssuedRecognitionCalculatorClarification(stored,question),false);
  for(const answer of ['Ставка вклада: 0% годовых','Ставка вклада: 12% годовых','Ставка вклада: двенадцать процентов годовых']){
    const source=issued(answer);
    const proposed=proposeRecognitionCalculatorClarificationCompletion(stored,source,baseline,budget());
    assert.equal(proposed.status,'completion_proposed',answer);
    assert.equal(proposed.completion.node.parameters?.['deposit.months'],'12');
    assert.equal(proposed.completion.node.parameters?.['deposit.annualRate'],answer.includes('0%')?'0':'12');
    assert.equal(proposed.completion.node.parameters?.['deposit.principal'],'1000000');
    assert.equal(proposed.completion.node.parameters?.['deposit.capitalization'],false);
    assert.ok(proposed.completion.obligations.every(o=>o.end<=answer.length));
  }
  for(const answer of ['Да','12% годовых','Ставка вклада: 12%','Ставка вклада: 12 месяцев','Срок вклада: 12 месяцев',
    'Ставка вклада: 12% годовых; сумма вклада: 90000 рублей','Ставка вклада: «12% годовых»','Ставка вклада: 1001% годовых'])
    assert.notEqual(proposeRecognitionCalculatorClarificationCompletion(stored,issued(answer),baseline,budget()).status,'completion_proposed',answer);
});

test('a known whole-year term keeps its real source unit across a rate clarification',()=>{
  const question=issued('Рассчитай вклад 10000 ₽ на 1 год без капитализации');
  const pending=bindRecognitionCalculatorOrClarification(question,baseline,budget());
  assert.equal(pending.status,'clarification_pending');
  const saved=JSON.parse(JSON.stringify(pending.gap));
  assert.equal(matchesRecognitionCalculatorClarificationShape(saved,budget()),true);
  const a=saved.obligations.find((o:{id:string})=>o.id==='calculator:deposit.months:role').atom;
  assert.equal(a.unit,'year');
  assert.equal(a.normalization,'whole_year_term_to_months');
  a.unit='month'; delete a.normalization;
  assert.equal(matchesRecognitionCalculatorClarificationShape(saved,budget()),false,'signed role/value interpretation must agree');
});

test('decimal-year version does not silently widen the persisted C06 v1 carry or reply',()=>{
 const exact='Рассчитай вклад 10000 ₽ на 1,5 года без капитализации';
 const unresolved=bindRecognitionCalculatorOrClarification(issued(exact),baseline,budget());
 assert.equal(unresolved.status,'unresolved','partial occurrence cannot mint a new v1 receipt');
 const pending=bindRecognitionCalculatorOrClarification(
  issued('Рассчитай вклад 10000 ₽ на 1 год без капитализации'),baseline,budget());
 assert.equal(pending.status,'clarification_pending');
 const saved=JSON.parse(JSON.stringify(pending.gap));
 saved.draft.parameters['deposit.months']='18';
 for(const obligation of saved.obligations.filter((o:{id:string})=>o.id.startsWith('calculator:deposit.months:')))
  Object.assign(obligation.atom,{normalized:'18',normalization:'exact_decimal_year_term_to_months_v1'});
 assert.equal(matchesRecognitionCalculatorClarificationShape(saved,budget()),false,'v1 reader is unchanged');
 const needTerm=bindRecognitionCalculatorOrClarification(
  issued('Рассчитай вклад 10000 ₽ под 9% годовых без капитализации'),baseline,budget());
 assert.equal(needTerm.status,'clarification_pending');
 assert.equal(proposeRecognitionCalculatorClarificationCompletion(needTerm.gap,
  issued('Срок вклада: 1,5 года'),baseline,budget()).status,'invalid_reply');
});
