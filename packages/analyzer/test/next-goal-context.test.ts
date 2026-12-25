import {test} from 'node:test';
import assert from 'node:assert/strict';
import {goalRequestSignal,goalEvidence,goalLocalEdits,mergeGoal,goalPlan} from '../src/next/goal-context.ts';
import {calculateFinancial} from '../src/calculators.ts';
const question='Хочу накопить на квартиру 3500000 рублей, зарплата 200к, сколько откладывать на жизнь и накопления?';
test('typed saving roles preserve the objective and refuse conflicting evidence',()=>{
 const original=mergeGoal({purpose:'квартиру',edits:[]},question);
 assert.equal(original.values.targetRubles,'3500000.00');assert.equal(original.values.monthlyIncomeRubles,'200000.00');
 assert.ok(goalRequestSignal(question));assert.ok(!goalRequestSignal('Расходы за октябрь. На сколько месяцев хватит накоплений без дохода?'));
 assert.ok(!goalRequestSignal('Какова доходность накоплений за год?'));
 assert.ok(!goalEvidence('зарплата 1200000 рублей в год').some(x=>x.field==='monthlyIncomeRubles'));
 const next=mergeGoal({purpose:null,edits:[]},'50 тысяч накоплено, цена квартиры 10 миллионов',original);
 assert.equal(next.values.initialRubles,'50000.00');assert.equal(next.values.priceRubles,'10000000.00');
 assert.throws(()=>mergeGoal({purpose:null,edits:[{field:'targetRubles',value:'50000',quote:'50 тысяч'}]},'50 тысяч накоплено',next),/TASK_GOAL_ROLE_EVIDENCE/);
 assert.throws(()=>mergeGoal({purpose:null,edits:[]},'цель 50000 рублей',next),/TASK_GOAL_FIELD_CONFLICT/);
 assert.equal(next.values.targetRubles,'3500000.00');
 const corrected=mergeGoal({purpose:null,edits:[]},'Теперь цель 4000000 рублей',next);
 assert.equal(corrected.values.targetRubles,'4000000.00');
 assert.equal(mergeGoal({purpose:null,edits:[]},question,corrected).values.targetRubles,'4000000.00');
 const tuple='50к, 10%, 20 лет',candidate=mergeGoal(goalLocalEdits(tuple,next)!,tuple,next);
 assert.deepEqual(candidate.values,next.values);assert.equal(candidate.ambiguousTerms?.months,240);
 const choice='Ставка и срок ипотеки',resolved=mergeGoal(goalLocalEdits(choice,candidate)!,choice,candidate);
 assert.deepEqual(resolved.values,next.values);assert.equal(resolved.ambiguousTerms,undefined);assert.equal(resolved.mortgageTerms?.months,240);assert.equal(resolved.mortgageTerms?.annualRatePercent,'10');
 const unresolvedAmount=mergeGoal(goalLocalEdits('75к, 10%, 20 лет',next)!,'75к, 10%, 20 лет',next);
 const selected=mergeGoal(goalLocalEdits(choice,unresolvedAmount)!,choice,unresolvedAmount);
 assert.equal(selected.ambiguousTerms?.role,'mortgage');assert.equal(selected.mortgageTerms,undefined);
 const skipped=mergeGoal(goalLocalEdits('Пока не учитывай эти условия',selected)!,'Пока не учитывай эти условия',selected);
 assert.equal(skipped.ambiguousTerms,undefined);assert.equal(skipped.mortgageTerms,undefined);assert.equal(skipped.values.initialRubles,'50000.00');
 assert.equal(goalLocalEdits('На жизнь 100000 рублей в месяц и покажи расходы',next),null);
});
test('existing calculators give a conditional affordable baseline or a budget conflict, never a false success',()=>{
 const a=mergeGoal({purpose:'квартиру',edits:[]},question);
 const b=mergeGoal({purpose:null,edits:[]},'накоплено 50000 рублей',a);
 const plan=goalPlan(mergeGoal({purpose:null,edits:[]},'на жизнь 100000 рублей в месяц',b));
 if(!('execution' in plan))assert.fail(plan.message);
 assert.equal(plan.execution.incomeConditional,true);
 const result=calculateFinancial(plan.execution.input);if(!('metrics' in result))assert.fail('result');
 assert.equal(result.metrics[1]!.value,'10000000');assert.equal(result.metrics[2]!.value,'35');
 const conflict=goalPlan(mergeGoal({purpose:null,edits:[]},'расходы в месяц 210000 рублей',b));
 if(!('missing' in conflict))assert.fail('deficit');assert.equal(conflict.code,'TASK_GOAL_BUDGET_CONFLICT');
 const limited=goalPlan(mergeGoal({purpose:null,edits:[]},'на жизнь 190000 рублей, срок накопления 36 месяцев',b));
 if(!('missing' in limited))assert.fail('insufficient budget');assert.equal(limited.code,'TASK_GOAL_BUDGET_CONFLICT');
});

test('gross income and actual disposable income remain separate confirmed facts',()=>{
 const first='Хочу накопить 3500000 рублей, зарплата 200к до налогов, сколько откладывать?';
 const initial=mergeGoal({purpose:'накопить',edits:[]},first);
 const q='На руки 174000 рублей в месяц',edits=goalLocalEdits(q,initial);
 assert.ok(edits);const net=mergeGoal(edits!,q,initial);
 assert.equal(net.values.monthlyIncomeRubles,'200000.00');assert.equal(net.values.incomeBasis,'gross');assert.equal(net.netIncome?.amountRubles,'174000.00');
 const saved=mergeGoal({purpose:null,edits:[]},'Накоплено 50000 рублей, на жизнь 74000 рублей',net);
 const plan=goalPlan(saved);if(!('execution' in plan))assert.fail(plan.message);
 assert.equal(plan.execution.incomeConditional,false);
 assert.equal(plan.execution.monthlyAvailableMinor,'10000000');
 assert.throws(()=>mergeGoal({purpose:null,edits:[]},'На руки 160000 рублей',net),/TASK_GOAL_FIELD_CONFLICT/);
});

test('same roles and calculator apply to different savings purposes without purpose-specific execution',()=>{
 for(const purpose of ['обучение','отпуск','финансовую подушку','переезд']){
  const q='Хочу накопить на '+purpose+', цель 300000 рублей, зарплата 100к, на жизнь 70000 рублей, уже накоплено 30000 рублей';
  assert.ok(goalRequestSignal(q));const d=mergeGoal({purpose,edits:[]},q);
  const p=goalPlan(d);if(!('execution' in p))assert.fail(p.message);
  const r=calculateFinancial(p.execution.input);if(!('metrics' in r))assert.fail('result');
  assert.equal(r.metrics[1]!.value,'3000000');assert.equal(r.metrics[2]!.value,'9');
 }
 const d=mergeGoal({purpose:'квартиру',edits:[]},question);
 assert.throws(()=>mergeGoal({purpose:null,edits:[]},'не цель 50000 рублей',d),/TASK_GOAL_ROLE_EVIDENCE/);
 assert.throws(()=>mergeGoal({purpose:null,edits:[]},'накоплено 50000 или 60000 рублей',d),/TASK_GOAL_ROLE_EVIDENCE/);
});

test('explicit saving deadline correction with a preposition retains all other budget roles',()=>{
 const opening=mergeGoal({purpose:null,edits:[]},'Хочу накопить 3500000 рублей, зарплата 200к, накоплено 50000 рублей, на жизнь 100000 рублей, сколько откладывать?');
 const short=mergeGoal({purpose:null,edits:[]},'Срок накопления 12 месяцев',opening);
 assert.equal(short.values.months,12);assert.ok('missing' in goalPlan(short));
 for(const q of ['Исправь срок накопления на 36 месяцев','Теперь срок накопления 36 месяцев']){
  const edits=goalLocalEdits(q,short);assert.ok(edits,q);
  const revised=mergeGoal(edits!,q,short);assert.deepEqual(revised.values,{...short.values,months:36});
  const plan=goalPlan(revised);assert.ok('execution' in plan,q);
 }
 assert.throws(()=>mergeGoal({purpose:null,edits:[]},'Исправь срок накопления на 36 месяцев или 48',short),/TASK_GOAL_ROLE_EVIDENCE/);
});

test('short source-grounded goals bind price, duration or contribution, never hypothetical income',async()=>{
 const {simpleGoalOpening,goalPlan,goalLocalEdits,mergeGoal}=await import('../src/next/goal-context.ts');
 const q='Хочу накопить на образование стоимостью 300 тысяч';const opening=simpleGoalOpening(q);assert.ok(opening);
 let draft=mergeGoal(opening,q);
 const respond=(s:string)=>{const p=goalPlan(draft);assert.ok('missing'in p);draft.questionFields=p.missing;const edits=goalLocalEdits(s,draft);assert.ok(edits);draft=mergeGoal(edits,s,draft);};
 respond('20 тысяч в месяц');respond('уже накоплено 100 тыс');
 const p=goalPlan(draft);assert.ok('execution'in p);assert.deepEqual(p.execution.input,{kind:'goal_term',targetRubles:'300000.00',initialRubles:'100000.00',annualRatePercent:'0',monthlyAdditionRubles:'20000.00'});assert.equal(p.execution.monthlyAvailableMinor,null);assert.equal(draft.values.monthlyIncomeRubles,undefined);
 for(const q of ['Как накопить на квартиру или дом за 3 месяца','Как накопить на квартиру без кредита за 3 месяца','Как накопить на квартиру за 3 месяца и взять кредит на 20 лет','Как накопить на квартиру за 0 месяцев','Как накопить на квартиру под 10%'])assert.equal(simpleGoalOpening(q),null);
});
