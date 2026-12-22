import {strict as assert} from 'node:assert';
import {createHash,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {isDeepStrictEqual} from 'node:util';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {bindRecognitionCalculatorQuery,bindRecognitionCalculatorOrClarification} from '../src/analyzer-recognition-calculator-binding.ts';
import {invokeRecognitionCalculator,validateRecognitionStandaloneCalculatorInput} from '../src/analyzer-recognition-calculators.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {goalBudgetIncomeDraftVersion,proveRecognitionGoalBudgetIncomeBasisGap as open,proveRecognitionGoalBudgetIncomeBasisReply as confirm}
 from '../src/analyzer-recognition-goal-budget-income-gap.ts';
import {proveRecognitionNaturalGoalBudgetSource} from '../src/analyzer-recognition-goal-budget-source.ts';
import {recognitionNativeCalculator} from '../src/analyzer-recognition-native-calculators.ts';
import {isStrictCalculatorProtocol,loanTermsGapVersion} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=(n?:number)=>recognitionWorkBudget(1000,()=>0,n);
const initial:JsonObject={
 ownerId:'synthetic-n28-owner',chatId:randomUUID(),chatEpoch:randomUUID(),generation:randomUUID(),dataRevision:'7',accessRevision:'3',
 erasureRevision:'0',globalRevision:2,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),timezone:'Europe/Moscow',
 anchorAt:'2026-12-10 14:37:05+00',periodStart:'2026-12-10 14:37:05+00',asOf:'2026-12-18T19:00:00.000Z',
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,semanticHash:recognitionWire.semanticHash,
 planHash:recognitionWire.planHash,promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,
 checkpointHead:null,checkpointMac:null,certificate:recognitionDigest(null),
};
const example='Рассчитай дефицит взноса на цель: цель накопления: 120000 рублей; имеющиеся накопления: 0 рублей; ставка накоплений: 0% годовых; срок накопления: 12 месяцев; месячный доход: 100000 рублей в месяц; ежемесячные расходы: 70000 рублей в месяц; прочие обязательства в месяц отдельно от этих расходов: 5000 рублей в месяц';
const alternate='Вычисли цель и бюджет: траты в месяц: 4000 рублей в месяц; прочие обязательства в месяц отдельно от указанных трат: 1000 рублей в месяц; зарплата: 6000 рублей в месяц; цель накопления: 1000 рублей; начальный капитал: 0 рублей; срок накопления: 12 месяцев; ставка накоплений: 12% годовых';
const explicit='Доход на руки: сто тысяч рублей в месяц';
const capability=recognitionNativeCalculator('goal_budget_gap')!;
function src(text:string,basis:JsonObject=initial,id:string=randomUUID(),entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId:id,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const source=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
 assert.equal(source.status,'issued',text);return source.source;
}
function prepare(text=example){
 const parent=src(text),probe=open(parent,initial,budget());assert.ok(probe,text);
 const b={...initial,asOf:'2026-12-18T19:00:01.000Z',checkpointHead:parent.frame.requestId,checkpointMac:'c'.repeat(64),
  clarificationProtocol:goalBudgetIncomeDraftVersion,clarificationTargetDigest:probe.targetDigest};
 return {parent,...probe,b};
}
const missing='budget.monthlyIncome';
test('one unknown income basis carries exact source witness, no net operand and no executable calculation',()=>{
 for(const [text,amount,label] of [[example,'10000000','месячный доход'],[alternate,'600000','зарплата']] as const){
  const {parent,gap,question}=prepare(text);
  assert.match(question,/на руки или до вычета налогов/u);
  assert.deepEqual(gap.path,[missing]);assert.equal(gap.unknown.minor,amount);assert.equal(gap.unknown.basis,'unspecified');
  const get=(k:keyof typeof gap.unknown.spans)=>{const s=gap.unknown.spans[k];return text.slice(s.start,s.end);};
  assert.equal(get('role'),label);
  assert.match(get('value'),/^(?:6000|100000)$/u);assert.equal(get('unit'),'рублей в месяц');
  assert.match(text.slice(gap.disjointCommitments.start,gap.disjointCommitments.end),/отдельно от /u);
  const known=gap.draft.parameters as JsonObject;
  assert.equal(Object.keys(known).length,6);
  assert.equal(known['savings.months'],'12');
  if(text===alternate)assert.equal(known['savings.annualRate'],'12');
  assert.ok(!Object.hasOwn(known,missing));
  assert.ok(!gap.obligations.some(o=>o.atom.path.includes(missing)));
  for(const key of ['node','plan','calculation','pendingClarification'])assert.ok(!Object.hasOwn(gap,key));
  assert.throws(()=>validateRecognitionStandaloneCalculatorInput(capability.key,capability.variant,known,budget()));
  assert.equal(bindRecognitionCalculatorQuery(parent,initial,budget()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorOrClarification(parent,initial,budget()).status,'unresolved');
  assert.equal(isStrictCalculatorProtocol(goalBudgetIncomeDraftVersion),false);
  assert.equal(open(parent,initial,budget()),null,'one gap per issued original handle');
 }
});
test('only the exact net amount and cadence confirm a fresh matching typed reply, without calculating or reading anything',()=>{
 for(const [original,reply,amount] of [
  [example,explicit,'10000000'],
  [example,'Зарплата нетто: 100000,00 рублей в месяц.','10000000'],
  [alternate,'Зарплата чистыми: 6000 руб в месяц','600000'],
 ] as const){
  const p=prepare(original),fresh=src(reply,p.b),done=confirm(p.gap,p.parent,fresh,p.b,budget());
  assert.equal(done.status,'goal_budget_net_income_confirmed',reply);
  assert.equal(done.literal.minor,amount);
  assert.equal(done.literal.basis,'net');assert.equal(done.literal.unit,'money_per_month');
  assert.equal(done.literal.frame.requestId,fresh.frame.requestId);
  assert.match(reply.slice(done.literal.spans.net.start,done.literal.spans.net.end),/на руки|нетто|чистыми/u);
  const before=p.gap.draft.parameters as JsonObject,after=done.inputDraft.parameters;
  assert.ok(isDeepStrictEqual(after,{...before,[missing]:amount}));
  assert.deepEqual(Object.keys(done).sort(),['inputDraft','literal','original','status','targetDigest']);
  assert.equal(confirm(p.gap,p.parent,fresh,p.b,budget()).status,'invalid_goal_budget_income_reply');
 }
});
test('unknown cadence, disjointness, rate basis, income gross, conditions and non-owned sources cannot become this gap',()=>{
 const exact=example.replace('месячный доход','доход на руки');
 assert.equal(bindRecognitionCalculatorQuery(src(exact),initial,budget()).status,'proven');
 for(const bad of [
  exact,example.replace('месячный доход','зарплата до вычета налогов'),
  example.replace('месячный доход','зарплата брутто'),example.replace('месячный доход','доход до или после налогов'),
  example.replace('100000 рублей в месяц','100000 рублей'),example.replace('100000 рублей в месяц','100000 рублей в год'),
  example.replace('100000 рублей в месяц','100000 долларов в месяц'),example.replace('100000 рублей в месяц','примерно 100000 рублей в месяц'),
  example.replace('100000 рублей в месяц','-100000 рублей в месяц'),example.replace('100000 рублей в месяц','10000000000001 рублей в месяц'),
  example.replace('месячный доход: 100000 рублей в месяц; ',''),example.replace('0% годовых','0%'),
  example.replace('0% годовых','12%'),example.replace('0% годовых','12% в месяц'),
  example.replace('12 месяцев','0 месяцев'),example.replace('12 месяцев','601 месяц'),
  example.replace('12 месяцев','1 год'),
  example.replace('5000 рублей в месяц','5000 рублей'),example.replace('70000 рублей в месяц','70000 рублей'),
  example.replace(' отдельно от этих расходов',''),example.replace('5000 рублей в месяц','5000 рублей в месяц?'),
  example.replace('100000 рублей в месяц','100000 рублей в месяц?'),example+'; ещё переведи деньги',
  example+'; зарплата: 100000 рублей в месяц',example+'; зарплата нетто: 100000 рублей в месяц',
  example.replace('Рассчитай','Вложи'),
 ])assert.equal(open(src(bad),initial,budget()),null,bad);
 for(const wrong of [
  {...initial,checkpointHead:randomUUID(),checkpointMac:'c'.repeat(64)}, {...initial,globalScope:'restricted'},
  {...initial,certificate:recognitionDigest('model')},{...initial,cashInspectionView:'cash_minimum_opening'},
 ])assert.equal(open(src(example,wrong),wrong,budget()),null);
 assert.equal(open(src(example,initial,randomUUID(),[{id:'own',name:'месячный доход',role:'account'}]),initial,budget()),null);
 assert.equal(open(src(example),initial,budget(15)),null);
});
test('changed amount, role, owner, revision, erased or fabricated head cannot satisfy a follow-up',()=>{
 const p=prepare();
 for(const bad of [
  'Да','100000 рублей в месяц','Доход на руки: 100000 рублей','Доход на руки: 100000 рублей в год',
  'Доход на руки: 100000 долларов в месяц','Зарплата: 100000 рублей в месяц','Зарплата брутто: 100000 рублей в месяц',
  'Доход на руки: 101000 рублей в месяц','Доход на руки: 100000 рублей в месяц?',
  'Доход на руки: 100000 рублей в месяц; измени ставку','Зарплата нетто или брутто: 100000 рублей в месяц',
  'Зарплата нетто: не 100000 рублей в месяц','Траты в месяц: 100000 рублей в месяц',
 ])assert.equal(confirm(p.gap,p.parent,src(bad,p.b),p.b,budget()).status,'invalid_goal_budget_income_reply',bad);
 for(const b of [
  {...p.b,ownerId:'other'}, {...p.b,chatId:randomUUID()}, {...p.b,chatEpoch:randomUUID()},
  {...p.b,generation:randomUUID()}, {...p.b,timezone:'Europe/Riga'}, {...p.b,dataRevision:'8'},
  {...p.b,accessRevision:'4'}, {...p.b,erasureRevision:'1'}, {...p.b,globalRevision:3}, {...p.b,globalScope:'restricted'},
  {...p.b,checkpointHead:randomUUID()},{...p.b,checkpointMac:null}, {...p.b,clarificationTargetDigest:'b'.repeat(64)},
  {...p.b,clarificationProtocol:loanTermsGapVersion}, {...p.b,asOf:'2026-12-18T18:59:59.000Z'},
 ])assert.equal(confirm(p.gap,p.parent,src(explicit,b),b,budget()).status,'invalid_goal_budget_income_reply');
 assert.equal(confirm(structuredClone(p.gap),p.parent,src(explicit,p.b),p.b,budget()).status,'invalid_goal_budget_income_reply');
 assert.equal(confirm(p.gap,structuredClone(p.parent),src(explicit,p.b),p.b,budget()).status,'invalid_goal_budget_income_reply');
 assert.equal(confirm(p.gap,p.parent,src(explicit,p.b,p.parent.frame.requestId),p.b,budget()).status,'invalid_goal_budget_income_reply');
 const next=src(explicit,p.b);
 retireRecognitionExtractionSource(p.parent);
 assert.equal(confirm(p.gap,p.parent,next,p.b,budget()).status,'invalid_goal_budget_income_reply');
});
test('original natural N28 fixtures remain unsupported; an explicitly qualified synthetic counterpart can validate unchanged baseline arithmetic',async()=>{
 const raw=await readFile(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-budget-natural-scenarios.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'91cf8bb021507d3e5e98d75904c7028a858982e3a21be87ed7cdffd2acfb9353');
 const fixtures=parseAcceptanceFixture(raw.toString()).scenarios.filter(x=>x.id.startsWith('natural-goal-budget-'));
 assert.equal(fixtures.length,4);
 for(const fixture of fixtures)for(const turn of fixture.turns){
  const original=src(turn.text);
  assert.equal(bindRecognitionCalculatorOrClarification(original,initial,budget()).status,'unresolved');
  assert.equal(open(original,initial,budget()),null);
 }
 const p=prepare(),done=confirm(p.gap,p.parent,src(explicit,p.b),p.b,budget());
 assert.equal(done.status,'goal_budget_net_income_confirmed');
 // Test-only native invocation, after the exact reply. The C06 prototype
 // does not execute this draft or authorize it for C10 publication.
 const evaluated=invokeRecognitionCalculator(capability.key,capability.variant,done.inputDraft.parameters,budget());
 const baseline=fixtures.find(x=>x.id==='natural-goal-budget-baseline')!.turns[0]!;
 assert.deepEqual(evaluateChecks({answer:{calculation:evaluated}},baseline.checks),[]);
});

const natural='Хочу накопить 120000 рублей за 12 месяцев, уже накоплено 0 рублей, ставка накоплений 0% годовых, получаю на руки 100000 рублей в месяц, трачу 70000 рублей в месяц и ещё плачу 25000 рублей в месяц отдельно от этих расходов, хватит ли бюджета на эту цель?';
const reordered='Моя цель: накопить 360000 рублей в течение двенадцати месяцев; трачу 60000 рублей в месяц; уже накоплено 60000 рублей; прочие обязательные платежи: 12000 рублей в месяц помимо этих трат; доход нетто: 95000 рублей в месяц; годовая ставка: 12% годовых. Сравни этот план с моим бюджетом.';
test('explicit natural goal budget binds seven independently sourced fields across reordered clauses, not a pending C06',()=>{
 for(const [text,expected] of [[natural,{
  'savings.target':'12000000','savings.initialCapital':'0','savings.annualRate':'0','savings.months':'12',
  'budget.monthlyIncome':'10000000','budget.monthlyExpenses':'7000000','budget.monthlyOtherCommitments':'2500000',
 }],[reordered,{
  'savings.target':'36000000','savings.initialCapital':'6000000','savings.annualRate':'12','savings.months':'12',
  'budget.monthlyIncome':'9500000','budget.monthlyExpenses':'6000000','budget.monthlyOtherCommitments':'1200000',
 }]] as const){
  const source=src(text),proved=proveRecognitionNaturalGoalBudgetSource(source,budget());
  assert.ok(proved,text);
  assert.deepEqual(proved.parameters,expected);
  assert.ok(proved.claims.some(c=>c.role===missing&&/^(?:на руки|нетто)$/u.test(text.slice(c.span.start,c.span.end))));
  assert.ok(proved.claims.some(c=>c.role==='budget.monthlyOtherCommitments'&&/^(?:отдельно от|помимо) /u.test(text.slice(c.span.start,c.span.end))));
  for(const claim of proved.claims)assert.equal(claim.value,expected[claim.role as keyof typeof expected]);
  const bound=bindRecognitionCalculatorQuery(source,initial,budget());
  assert.equal(bound.status,'proven');assert.equal(bound.node.operation,'goal_budget_gap');
  assert.deepEqual(bound.node.parameters,expected);assert.equal(open(source,initial,budget()),null);
 }
});
test('natural budget does not source gross, duplicate obligations, unsupported rate or a contextual transfer',()=>{
 for(const text of [
  natural.replace(' на руки',''),natural.replace('на руки','брутто'),natural.replace('на руки','нетто или брутто'),
  natural.replace('на руки','на руки до вычета налогов'),natural.replace('100000 рублей в месяц','100000 рублей'),
  natural.replace('100000 рублей в месяц','100000 рублей в год'),natural.replace('0% годовых','0%'),
  natural.replace('0% годовых','12% в месяц'),natural.replace('0% годовых','12%'),
  natural.replace('12 месяцев','1 год'),natural.replace('12 месяцев','12 месяцев или 24 месяца'),
  natural.replace('25000 рублей в месяц отдельно от этих расходов','25000 рублей в месяц'),
  natural.replace('отдельно от этих расходов','включено в эти расходы'),
  natural.replace('отдельно от этих расходов','помимо расходов на аренду'),
  natural.replace('и ещё плачу','и трачу'),
  natural.replace('25000 рублей в месяц отдельно','25000 рублей отдельно'),
  natural.replace('уже накоплено 0 рублей','сейчас есть на счете 0 рублей'),
  natural.replace('Хочу накопить','Вложи на вклад'),
  natural.replace('хватит ли бюджета на эту цель?','переведи деньги на цель'),
  natural.replace('уже накоплено 0 рублей','уже накоплено 0 рублей?'),
  natural+' и ещё возьми кредит',natural.replace('25000 рублей в месяц','25000 рублей в месяц или 20000 рублей в месяц'),
 ]){
  assert.equal(proveRecognitionNaturalGoalBudgetSource(src(text),budget()),null,text);
  assert.equal(bindRecognitionCalculatorQuery(src(text),initial,budget()).status,'unresolved',text);
 }
 for(const changed of [{...initial,checkpointHead:randomUUID(),checkpointMac:'c'.repeat(64)},{...initial,globalScope:'restricted'},
  {...initial,clarificationProtocol:goalBudgetIncomeDraftVersion},{...initial,loanScheduleView:'loan_payment_interest_chart'}])
  assert.equal(bindRecognitionCalculatorQuery(src(natural,changed),changed,budget()).status,'unresolved');
 const withEntity=src(natural,initial,randomUUID(),[{id:'test-id',name:'бюджета',role:'account'}]);
 assert.equal(proveRecognitionNaturalGoalBudgetSource(withEntity,budget()),null);
});

test('N28 durable C06 target is distinct from the draft and keeps gross/net/period uncertainty out of executable money',async()=>{
 const api=await import('../src/analyzer-recognition-calculator-binding.ts');
 const {goalNetIncomeClarificationVersion:version}=await import('../src/analyzer-recognition-read-contract.ts');
 for(const [text,minor] of [[example,'10000000'],[alternate,'600000']] as const){
  const origin=src(text),gap=api.proveGoalNetIncomeGap(origin,initial,budget());assert.ok(gap);
  assert.equal(isStrictCalculatorProtocol(version),true);assert.equal(api.matchesGoalNetIncomeGap(gap,budget(),text.length),true);
  assert.equal(api.isIssuedRecognitionPendingCalculatorClarification(gap,origin),true);
  assert.ok(!Object.hasOwn(gap.draft.parameters as JsonObject,'budget.monthlyIncome'));
  assert.equal(api.matchesGoalNetIncomeGap({...gap,unknown:{...gap.unknown,basis:'net'}},budget(),text.length),false);
  const c={...initial,asOf:'2026-12-18T19:00:01.000Z',checkpointHead:origin.frame.requestId,checkpointMac:'c'.repeat(64),
   clarificationProtocol:version,clarificationTargetDigest:recognitionDigest(gap)};
  const reply='Доход на руки: '+Number(minor)/100+' рублей в месяц';
  const ask=(t:string,b:JsonObject=c)=>api.proposeGoalNetIncomeCompletion(gap,text.length,initial,src(t,b),b,budget());
  const r=ask(reply);assert.equal(r.status,'completion_proposed');
  assert.equal(r.completion.node.operation,'goal_budget_gap');assert.equal(r.completion.node.parameters!['budget.monthlyIncome'],minor);
  for(const bad of [reply.replace('на руки','брутто'),reply.replace('в месяц','в год'),reply.replace('рублей в месяц','рублей'),
   reply.replace(String(Number(minor)/100),'777'),reply+'; прочие доходы 5 рублей','зарплата такая же','Да'])assert.equal(ask(bad).status,'invalid_reply',bad);
  const end=Date.parse(String(initial.asOf))+15*60*1000;
  assert.equal(ask(reply,{...c,asOf:new Date(end-1).toISOString()}).status,'completion_proposed');
  assert.equal(ask(reply,{...c,asOf:new Date(end).toISOString()}).status,'invalid_reply');
  assert.equal(ask(reply,{...c,asOf:new Date(Date.parse(String(initial.asOf))-1).toISOString()}).status,'invalid_reply');
  assert.equal(ask(reply,{...c,plannedObligationView:'planned_obligation_list'}).status,'invalid_reply');
  assert.equal(api.proveGoalNetIncomeGap(src(text,{...initial,search:'пенсия'}),{...initial,search:'пенсия'},budget()),null);
  assert.equal(ask(reply,{...c,accessRevision:'9999'}).status,'invalid_reply');
  assert.equal(ask(reply,{...c,ownerId:randomUUID()}).status,'invalid_reply');
  assert.equal(ask(reply,{...c,chatId:randomUUID()}).status,'invalid_reply');
 }
 assert.equal(api.proveGoalNetIncomeGap(src(example.replace('100000 рублей в месяц','100000 рублей')),initial,budget()),null);
});
