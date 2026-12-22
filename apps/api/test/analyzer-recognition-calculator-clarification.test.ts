import { strict as assert } from 'node:assert';
import test from 'node:test';
import { RecognitionWorkLimit, recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionFinalSlotBudget } from '../src/analyzer-recognition-capacity.ts';
import { bindRecognitionCalculatorOrClarification, bindRecognitionCalculatorQuery, bindRecognitionCalculatorWithSavingsHorizon,
  isIssuedRecognitionPendingCalculatorClarification, matchesRecognitionSavingsHorizonClarificationShape,
  recognitionCalculatorClarificationPrompt, proposeRecognitionSavingsHorizonCompletion,
  isIssuedRecognitionCalculatorClarification, matchesRecognitionCalculatorClarificationShape,
  isRecognitionSavingsHorizonSourceProof, proveRecognitionSavingsHorizonLiteral, proveRecognitionSavingsHorizonSource,
  proposeRecognitionCalculatorClarificationCompletion } from '../src/analyzer-recognition-calculator-binding.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import { savingsHorizonClarificationVersion } from '../src/analyzer-recognition-read-contract.ts';

const baseline:JsonObject={ownerId:'owner', generation:'generation', chatId:'chat', chatEpoch:'epoch',
  dataRevision:'0', accessRevision:'0', globalRevision:0, asOf:'2026-12-18T19:00:00.000Z',
  timezone:'Europe/Moscow', registryVersion:recognitionWire.registry.version!, registryHash:recognitionWire.registryHash};
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
function issued(text:string,entities:{name:string;role:string;id:string}[] = [],basis=baseline,requestId='unit') {
  const basisDigest=recognitionDigest(basis);
  const witness=issueRecognitionExtractionSource({requestId,sourceDigest:recognitionDigest(text),basisDigest},text,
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

const missingHorizon='Рассчитай необходимый взнос: цель накопления: 120000 рублей; имеющиеся накопления: 20000 рублей; ставка накоплений: 12% годовых';
test('design-only savings horizon proof isolates the exact missing slot without widening signed deposit C06',()=>{
 const source=issued(missingHorizon);
 const result=proveRecognitionSavingsHorizonSource(source,baseline,budget());
 assert.equal(result.status,'savings_horizon_source_proof');
 const {proof}=result;
 assert.equal(proof.owner,'savings_goal');
 assert.equal(proof.executionKey,'exec:compute:savings:savings_goal');
 assert.deepEqual(proof.path,['savings.months']);
 assert.equal(proof.unit,'month');assert.match(proof.descriptorDigest,/^[a-f0-9]{64}$/u);
 assert.deepEqual(proof.frame,source.frame);
 assert.deepEqual(proof.draft,{action:'compute',subject:'savings',operation:'goal_contribution',parameters:{
  'savings.target':'12000000','savings.initialCapital':'2000000','savings.annualRate':'12',
 }});
 assert.ok(proof.obligations.every(o=>o.atom.role!=='savings.months'));
 assert.equal(proof.obligations.length,9);
 assert.ok(Object.isFrozen(proof)&&Object.isFrozen(proof.draft)&&Object.isFrozen(proof.obligations));
 for(const name of ['node','plan','expectedTask','output','version'])assert.equal(Object.hasOwn(proof,name),false,name);
 assert.equal(isRecognitionSavingsHorizonSourceProof(proof,source),true);
 assert.equal(isRecognitionSavingsHorizonSourceProof(structuredClone(proof),source),false);
 assert.equal(isRecognitionSavingsHorizonSourceProof(proof,structuredClone(source)),false);
 assert.equal(matchesRecognitionCalculatorClarificationShape(proof,budget()),false,'not old signed C06');
 assert.equal(matchesRecognitionCalculatorClarificationShape({...proof,version:'cashneuro-recognition-scalar-gap/1'},budget()),false);
 assert.equal(bindRecognitionCalculatorOrClarification(source,baseline,budget()).status,'unresolved','live route stays unchanged');
 assert.equal(bindRecognitionCalculatorQuery(source,baseline,budget()).status,'unresolved');
 retireRecognitionExtractionSource(source);
 assert.equal(isRecognitionSavingsHorizonSourceProof(proof,source),false);
});

test('missing is not unknown, invalid, ambiguous, present, out-of-scope or a different goal owner',()=>{
 for(const bad of [
  missingHorizon.replace('Рассчитай ',''),
  missingHorizon.replace('необходимый взнос','срок достижения цели'),
  missingHorizon.replace('необходимый взнос','цель и бюджет'),
  missingHorizon.replace('; имеющиеся накопления: 20000 рублей',''),
  missingHorizon.replace('120000 рублей','120000 евро'),
  missingHorizon.replace('12% годовых','12% в месяц'),
  missingHorizon.replace('12% годовых','0%'),
  missingHorizon.replace('12% годовых','1001% годовых'),
  missingHorizon+'; срок накопления: 12 месяцев',
  missingHorizon+'; срок накопления: 0 месяцев',
  missingHorizon+'; срок накопления: неизвестен',
  missingHorizon+'; срок накопления: примерно год',
  missingHorizon+'; срок накопления: 2028-07-01',
  missingHorizon+'; отдельно рассчитай вклад',
  missingHorizon+'; затем внеси деньги',
 ])assert.equal(proveRecognitionSavingsHorizonSource(issued(bad),baseline,budget()).status,'unresolved',bad);
 const catalogCollision=issued(missingHorizon,[{name:'накопления',id:'savings-account',role:'account'}]);
 assert.equal(proveRecognitionSavingsHorizonSource(catalogCollision,baseline,budget()).status,'unresolved');
 assert.equal(proveRecognitionSavingsHorizonSource(issued(missingHorizon),{...baseline,dataRevision:'1'},budget()).status,'unresolved');
});

test('the design reply proves a single exact month literal, never a completion or an edit',()=>{
 for(const [text,expected,label] of [
  ['Срок накопления: 1 месяц','1','Срок накопления'],
  ['Горизонт накопления: двенадцать месяцев','12','Горизонт накопления'],
  ['Срок накопления: 600 месяцев','600','Срок накопления'],
  ['Срок накопления 12 месяцев','12','Срок накопления'],
  ['Горизонт накопления шесть месяцев','6','Горизонт накопления'],
 ] as const){
  const source=issued(text), result=proveRecognitionSavingsHorizonLiteral(source,baseline,budget());
  assert.equal(result.status,'literal_proposal',text);
  assert.deepEqual(result.path,['savings.months']);
  assert.equal(result.sourceUnit,'month');assert.equal(result.normalizedValue,expected);
  assert.deepEqual(result.frame,source.frame);
  assert.equal(Object.hasOwn(result,'node'),false);
  assert.equal(Object.hasOwn(result,'draft'),false);
  assert.equal(text.slice(result.spans.label.start,result.spans.label.end),label);
 }
 for(const bad of [
  '12 месяцев','Да','Срок: 12 месяцев','Срок вклада: 12 месяцев','Срок кредита: 12 месяцев',
  'Срок накопления: 0 месяцев','Срок накопления: 601 месяц','Горизонт накопления: 1,5 месяца',
  'Срок накопления: 1,5 года','Срок накопления: 2028-06-01','Срок накопления: 365 дней',
  'Срок накопления: 12–13 месяцев','Срок накопления: примерно 12 месяцев',
  'Срок накопления: 12 месяцев; цель накопления: 200000 рублей',
  'Срок накопления: «12 месяцев»','Срок накопления: не 12 месяцев',
  'Срок накопления: 12 месяцев; переведи 1000 рублей',
  'Срок кредита 12 месяцев','Срок накопления 1 год','Срок накопления 12–13 месяцев',
  'Срок накопления 12 месяцев; измени цель','Срок накопления12 месяцев',
 ])assert.equal(proveRecognitionSavingsHorizonLiteral(issued(bad),baseline,budget()).status,'unresolved',bad);
 const reply=issued('Срок накопления: 12 месяцев');
 assert.equal(proveRecognitionSavingsHorizonLiteral(reply,{...baseline,chatEpoch:'different'},budget()).status,'unresolved');
 retireRecognitionExtractionSource(reply);
 assert.equal(proveRecognitionSavingsHorizonLiteral(reply,baseline,budget()).status,'unresolved');
});


test('closed C06 /2 writer emits a separate checked draft with exact original obligations, never widening /1',()=>{
 const source=issued(missingHorizon),written=bindRecognitionCalculatorWithSavingsHorizon(source,baseline,budget());
 assert.equal(written.status,'savings_horizon_pending');
 const {gap}=written;
 assert.equal(gap.version,savingsHorizonClarificationVersion);
 assert.equal(isIssuedRecognitionPendingCalculatorClarification(gap,source),true);
 assert.equal(isIssuedRecognitionPendingCalculatorClarification(structuredClone(gap),source),false);
 assert.equal(matchesRecognitionSavingsHorizonClarificationShape(gap,budget(),missingHorizon.length),true);
 assert.equal(matchesRecognitionCalculatorClarificationShape(gap,budget()),false);
 assert.equal(recognitionCalculatorClarificationPrompt(gap).code,'ANALYZER_SAVINGS_HORIZON_REQUIRED');
 assert.equal(bindRecognitionCalculatorOrClarification(source,baseline,budget()).status,'unresolved');
 const deposit=issued('Рассчитай вклад 10000 ₽ под 9% годовых без капитализации');
 assert.deepEqual(bindRecognitionCalculatorWithSavingsHorizon(deposit,baseline,budget()),
   bindRecognitionCalculatorOrClarification(deposit,baseline,budget()),'/1 representation unchanged even with writer enabled');
 retireRecognitionExtractionSource(source);
 assert.equal(isIssuedRecognitionPendingCalculatorClarification(gap,source),false);
 for(const tamper of [
   {...gap,version:'cashneuro-recognition-scalar-gap/1'}, {...gap,version:'cashneuro-recognition-scalar-gap/77'},
   {...gap,owner:'goal_term'}, {...gap,unit:'year'}, {...gap,path:['savings.annualRate']}, {...gap,proof:true},
   {...gap,descriptorDigest:'a'.repeat(64)}, {...gap,draft:{...gap.draft,parameters:{...gap.draft.parameters as JsonObject,'savings.months':'12'}}},
   {...gap,obligations:[gap.obligations[1],...gap.obligations.slice(1)]},
   {...gap,obligations:gap.obligations.map((o,i)=> i?o:{...o,end:missingHorizon.length+1})},
   {...gap,obligations:gap.obligations.map(o=>o.atom.role==='savings.annualRate'?{...o,atom:{...o.atom,unit:'percent'}}:o)},
   {...gap,obligations:gap.obligations.map(o=>o.id==='calculator:intent'?{...o,atom:{...o.atom,role:'complete_hypothetical_goal'}}:o)},
 ])assert.equal(matchesRecognitionSavingsHorizonClarificationShape(tamper,budget(),missingHorizon.length),false,JSON.stringify(tamper));
 assert.equal(matchesRecognitionSavingsHorizonClarificationShape(gap,budget(),10),false);
});

test('C06 /2 proposal uses exact local month spans and carries only three authentic original slots',()=>{
 const question=issued(missingHorizon),written=bindRecognitionCalculatorWithSavingsHorizon(question,baseline,budget());
 assert.equal(written.status,'savings_horizon_pending');
 const gap=JSON.parse(JSON.stringify(written.gap)) as typeof written.gap;
 const basis={...baseline,checkpointHead:gap.frame.requestId,checkpointMac:'1'.repeat(64),
   clarificationTargetDigest:recognitionDigest(gap),clarificationProtocol:savingsHorizonClarificationVersion};
 for(const [text,term] of [['Срок накопления: 1 месяц','1'],['Горизонт накопления: двенадцать месяцев','12'],
   ['Срок накопления: 600 месяцев','600']] as const){
  const source=issued(text,[],basis,'reply'), result=proposeRecognitionSavingsHorizonCompletion(gap,missingHorizon.length,source,basis,budget());
  assert.equal(result.status,'completion_proposed',text);
  assert.equal(result.completion.mode,'calculator_clarification');
  assert.equal(result.completion.node.operation,'savings_goal');
  assert.deepEqual(result.completion.node.parameters,{...gap.draft.parameters as JsonObject,'savings.months':term});
  assert.equal(result.completion.obligations.length,3,'original spans are not passed off as new source');
  const [label,value]=text.split(':').map(x=>x.trim());
  assert.deepEqual(result.completion.obligations.map(o=>text.slice(o.start,o.end)),[label,...value!.split(' ')]);
  assert.ok(result.completion.obligations.every(o=>o.atom.role==='savings.months'&&o.atom.unit==='month'));
  assert.deepEqual(result.completion.frame,source.frame);
  retireRecognitionExtractionSource(source);
  assert.equal(proposeRecognitionSavingsHorizonCompletion(gap,missingHorizon.length,source,basis,budget()).status,'invalid_reply');
 }
 for(const text of ['Да','12 месяцев','Срок вклада: 12 месяцев','Срок накопления: 1 год','Срок накопления: 12–13 месяцев',
   'Срок накопления: 0 месяцев','Срок накопления: 601 месяц','Срок накопления: 12 месяцев; цель накопления: 200000 рублей',
   'Срок накопления: 12 месяцев; затем переведи деньги','Ставка накоплений: 15% годовых','Рассчитай срок достижения цели: 12 месяцев']){
  assert.equal(proposeRecognitionSavingsHorizonCompletion(gap,missingHorizon.length,issued(text,[],basis,'reply'),basis,budget()).status,'invalid_reply',text);
 }
 const reply='Срок накопления: 12 месяцев';
 for(const badBasis of [{...basis,checkpointHead:'unrelated'}, {...basis,checkpointMac:'bad'}, {...basis,clarificationProtocol:undefined},
    {...basis,clarificationTargetDigest:'0'.repeat(64)}, {...basis,globalScope:'restricted',globalSnapshotDigest:'2'.repeat(64)}]){
  assert.equal(proposeRecognitionSavingsHorizonCompletion(gap,missingHorizon.length,
    issued(reply,[],badBasis as JsonObject,'reply'),badBasis as JsonObject,budget()).status,'invalid_reply');
 }
 assert.equal(proposeRecognitionSavingsHorizonCompletion(gap,missingHorizon.length,issued(reply,[],basis,gap.frame.requestId),basis,budget()).status,'invalid_reply');
 assert.equal(proposeRecognitionSavingsHorizonCompletion(gap,missingHorizon.length,
   issued(reply,[],{...basis,chatId:'other'},'reply'),basis,budget()).status,'invalid_reply');
});


test('last-slot capacity does not treat an absorbed work allowance as a proved absence',()=>{
 let now=0;
 const limit=recognitionFinalSlotBudget(recognitionWorkBudget(1000,()=>now,50));
 // The underlying tick rejects the 51-unit demand without spending it. A
 // later successful cheap tick would still be non-authorizing, even though
 // the real caller catches the originating exception behind an outcome.
 assert.throws(()=>limit.budget.tick(51),RecognitionWorkLimit);
 assert.throws(()=>limit.check(),RecognitionWorkLimit);
 assert.throws(()=>limit.budget.tick(1),RecognitionWorkLimit);
 const deadline=recognitionFinalSlotBudget(recognitionWorkBudget(10,()=>now,65536));
 assert.equal(proveRecognitionSavingsHorizonSource(issued(missingHorizon),baseline,deadline.budget).status,
   'savings_horizon_source_proof');
 now=10;
 assert.throws(()=>deadline.check(),RecognitionWorkLimit);
 now=0;
 const indeterminate=recognitionFinalSlotBudget(recognitionWorkBudget(1000,()=>now,1));
 // Actual source binder deliberately absorbs exhausted budget into unresolved.
 assert.equal(proveRecognitionSavingsHorizonSource(issued(missingHorizon),baseline,indeterminate.budget).status,'unresolved');
 assert.throws(()=>indeterminate.check(),RecognitionWorkLimit);
 const completed=recognitionFinalSlotBudget(budget());
 const full=issued(missingHorizon+'; срок накопления: 12 месяцев');
 assert.equal(proveRecognitionSavingsHorizonSource(full,baseline,completed.budget).status,'unresolved');
 assert.doesNotThrow(()=>completed.check(),'a complete ordinary calculation may use the last slot');
});
