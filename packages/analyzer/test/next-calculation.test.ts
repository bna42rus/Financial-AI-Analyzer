import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PrototypeSession} from '../src/next/workflow.ts';
import {prepareTask,taskProjection} from '../src/next/tasks.ts';
import {intentVersion} from '../src/next/intent.ts';
import {calculatorExamples,exampleMatches} from './fixtures/next-calculators.ts';
import {scope,catalog,account,id} from './fixtures/next-finances.ts';
const env=(n:number,question:string)=>({scope,requestId:id(n),question,date:'2026-11-29',global:{revision:0,filter:{accountIds:[account],amountFrom:'999999999'},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog});
const intent=(calculator:string,edits:unknown[],binding:unknown={mode:'new'})=>({version:intentVersion,action:'calculate',binding,parameters:{calculator,edits},presentation:{format:'auto',detail:'normal'}});
const edits=(input:Record<string,unknown>,quote:string)=>Object.entries(input).filter(([k])=>k!=='kind').map(([field,value])=>({field,op:'set',value,quote}));
async function run(session:PrototypeSession,n:number,question:string,value:unknown){
 const e=env(n,question);return session.run(e,{async understand(){return {relevance:'financial',intent:value};}},{current:()=>e,async authorize(){},async review(){return true;},tools:{async guard(){},async read(){throw Error('Hypothetical calculator must not read operations');}}});
}
test('all fourteen existing non-loan calculators traverse the normal task workflow and match independent integer-cent vectors',async()=>{
 assert.equal(calculatorExamples.length,14);
 for(const [i,c]of calculatorExamples.entries()){
  const session=new PrototypeSession(scope),r=await run(session,7000+i,c.question,intent(c.input.kind,edits(c.input,c.question)));
  if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(c.id+': '+JSON.stringify(r));
  assert.equal(exampleMatches(c,r.outcome.result),true,c.id);assert.equal(session.snapshot().history[0]?.kind,'calculation');
  const restored=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(session.snapshot())));assert.deepEqual(restored.snapshot(),session.snapshot());
  const wrong=structuredClone(r.outcome.result);if('metrics'in wrong)wrong.metrics[0]!.value='wrong';else if(wrong.kind==='deposit')wrong.endingMinor='wrong';else if(wrong.kind==='real_return')wrong.realReturnPercent='wrong';
  if('metrics'in wrong){const key=Object.keys(c.numbers)[0]!;const parts=key.split('.');(wrong.metrics[Number(parts[1])] as any)[parts[2]!]='wrong';}assert.equal(exampleMatches(c,wrong),false,c.id);
 }
});
test('deposit continuation preserves explicit false and zero; clear and missing remain different across clarification',async()=>{
 let s=new PrototypeSession(scope);const c=calculatorExamples[0]!;
 assert.equal((await run(s,7100,c.question,intent('deposit',edits(c.input,c.question)))).status,'completed');
 const q='Без капитализации, пополнение 0 рублей.';
 let r=await run(s,7101,q,intent('deposit',[{field:'capitalization',op:'set',value:false,quote:'Без капитализации'},{field:'monthlyAdditionRubles',op:'set',value:'0',quote:'0 рублей'}],{mode:'continue',conditions:'pin'}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation'||r.outcome.result.kind!=='deposit')throw Error('deposit');
 assert.equal(r.outcome.result.input.capitalization,false);assert.equal(r.outcome.result.input.monthlyAdditionRubles,'0');assert.equal(r.outcome.result.interestMinor,'2000');
 r=await run(s,7102,'Ставку убери.',intent('deposit',[{field:'annualRatePercent',op:'clear'}],{mode:'continue',conditions:'pin'}));
 assert.equal(r.status,'waiting');assert.deepEqual(taskProjection(s.snapshot()).pending?.missing,['annualRatePercent']);assert.equal(taskProjection(s.snapshot()).pending?.calculator,'deposit');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 r=await run(s,7103,'0%',intent('deposit',[{field:'annualRatePercent',op:'set',value:'0',quote:'0%'}],{mode:'answer',clarification:s.snapshot().pending!.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation'||r.outcome.result.kind!=='deposit')throw Error('deposit');assert.equal(r.outcome.result.interestMinor,'0');assert.equal(r.outcome.result.input.capitalization,false);
});
test('a generic calculator never borrows another family, UI money filters or an unquoted number',async()=>{
 const s=new PrototypeSession(scope),c=calculatorExamples[0]!;await run(s,7200,c.question,intent('deposit',edits(c.input,c.question)));
 assert.throws(()=>prepareTask(s.snapshot(),env(7201,'Посчитай резерв.'),intent('reserve',[],{mode:'continue',conditions:'pin'})),/TASK_CONTEXT_INCOMPATIBLE/);
 assert.throws(()=>prepareTask(s.snapshot(),env(7202,'Ставка прежняя.'),intent('deposit',[{field:'annualRatePercent',op:'set',value:'12',quote:'12%'}],{mode:'continue',conditions:'pin'})),/TASK_EVIDENCE_MISSING/);
 const r=prepareTask(s.snapshot(),env(7203,'Новый вклад.'),intent('deposit',[]));assert.equal(r.status,'waiting');if(r.status==='waiting')assert.ok(r.missing.includes('capitalization'));
});

test('an explicit no-contribution continuation clears the old deposit amount without changing unstated terms',async()=>{
 const original={kind:'deposit',principalRubles:'100000',annualRatePercent:'12',months:2,capitalization:true,monthlyAdditionRubles:'1000'};
 const first='Вклад 100000 рублей под 12% годовых на 2 месяца с капитализацией и с пополнением 1000 рублей в месяц.';
 const s=new PrototypeSession(scope);
 assert.equal((await run(s,7300,first,intent('deposit',edits(original,first)))).status,'completed');
 const checkpoint=JSON.parse(JSON.stringify(s.snapshot())),pin={mode:'continue',conditions:'pin'};
 const {monthlyAdditionRubles:_,...terms}=original;
 for(const [question,changes,addition,ending] of [
  ['А если без ежемесячных пополнений?',[],'0','10201000'],
  ['Пополнений не будет, остальное не меняй.',[],'0','10201000'],
  ['Оставь сумму и ставку. Пересчитай без пополнений.',[{field:'monthlyAdditionRubles',op:'clear'}],undefined,'10201000'],
  ['Оставь вклад с пополнениями.',[],'1000','10402000'],
  ['Не без пополнений.',[],'1000','10402000'],
  ['Что будет без пополнений только в первом месяце?',[],'1000','10402000'],
 ] as const){
  const saved=PrototypeSession.fromTrustedCheckpoint(scope,checkpoint);
  const result=await run(saved,7301,question,intent('deposit',[...changes],pin));
  if(result.status!=='completed'||result.outcome.kind!=='calculation'||result.outcome.result.kind!=='deposit')assert.fail(question);
  assert.deepEqual(result.outcome.result.input,{...terms,...(addition===undefined?{}:{monthlyAdditionRubles:addition})},question);
  assert.equal(result.outcome.result.endingMinor,ending,question);
 }
});


import {calculateFinancial} from '../src/calculators.ts';
import {supportsCompositionBinding,supportsLoanCompositionBinding,resolveBoundCompositionInput,resolveBoundLoanInput} from '../src/next/composition-bindings.ts';
import type {BoundCalculationSection,BoundLoanSection} from '../src/next/composition-bindings.ts';
import type {CompositionSection,CompositionResult} from '../src/next/tasks.ts';
import type {GeneralCalculatorInput} from '../src/next/calculation.ts';
import {compositionCalculatorFacts,compositionLoanFacts,compositionFactAccepts,isMonthlyCompositionFact} from '../src/next/composition-fact-registry.ts';
import {fullCalendarMonths} from '../../finance-core/src/monthly-flow-evidence.ts';
import {explicitDependencyIntent} from '../src/next/explicit-dependencies.ts';
import {localReportRevision} from '../src/next/composition-revision.ts';
const autoPresentation={format:'auto',detail:'normal'} as const;
const bindingDate='2026-11-29';
function calculatedSection(key:string,input:GeneralCalculatorInput):Extract<CompositionSection,{kind:'calculation'}>{
 return {key,kind:'calculation',presentation:autoPresentation,input};
}
function calculatedResult(section:Extract<CompositionSection,{kind:'calculation'}>):Extract<CompositionResult,{kind:'calculation'}>{
 const result=calculateFinancial(section.input);
 if(result.kind==='loan')assert.fail('expected non-loan');
 return {key:section.key,kind:'calculation',result};
}
function boundPercentage(key:string,step:string,fact:string,percent:string):BoundCalculationSection{
 return {key,kind:'bound_calculation',calculator:'percentage',input:{percent},bindings:[{field:'baseRubles',step,fact}],presentation:autoPresentation,asOf:bindingDate};
}
function runBound(section:BoundCalculationSection,previous:CompositionSection[],results:CompositionResult[]):Extract<CompositionResult,{kind:'bound_calculation'}>{
 const resolved=resolveBoundCompositionInput(section,previous,results),result=calculateFinancial(resolved.input);
 if(result.kind==='loan')assert.fail('expected non-loan');
 return {key:section.key,kind:'bound_calculation',result,facts:resolved.facts};
}
function principalLoan(step:string,fact:string):BoundLoanSection{
 return {key:'credit',kind:'bound_loan',calculator:'loan',input:{annualRatePercent:'0',months:12,payment:'annuity'},bindings:[{field:'principalRubles',step,fact}],presentation:autoPresentation,asOf:bindingDate};
}
test('every monthly monetary capability rejects one-time principal but preserves its own monthly role',()=>{
 const descriptors=[...Object.values(compositionCalculatorFacts).flatMap(f=>Object.values(f)),...Object.values(compositionLoanFacts)];
 const monthly=descriptors.filter(isMonthlyCompositionFact);
 assert.ok(monthly.length>=12);
 const fields={monthly_income:'monthlyIncomeRubles',monthly_expenses:'monthlyExpensesRubles',monthly_payment:'monthlyPaymentRubles',monthly_addition:'monthlyAdditionRubles'} as const;
 for(const d of monthly){
  assert.equal(compositionFactAccepts(d,'principalRubles'),false,d.label);
  assert.equal(compositionFactAccepts(d,'baseRubles'),true,d.label);
  for(const [role,field]of Object.entries(fields))assert.equal(compositionFactAccepts(d,field),d.role===role,d.label+' -> '+field);
 }
 assert.equal(compositionFactAccepts(compositionLoanFacts.principal!,'principalRubles'),true);
 assert.equal(compositionFactAccepts(compositionLoanFacts.months!,'months'),true);
 assert.equal(compositionFactAccepts(compositionLoanFacts.months!,'baseRubles'),false);
});
test('monthly flow cannot become principal through multiple percentage calculations; literal capital still can',()=>{
 const src=calculatedSection('income',{kind:'income_stress',initialRubles:'0',monthlyIncomeRubles:'100000',monthlyExpensesRubles:'50000',incomeDropPercent:'20',months:3});
 const first=boundPercentage('part','income','monthly_income','50'),second=boundPercentage('fraction','part','share','25');
 const s=calculatedResult(src),a=runBound(first,[src],[s]),b=runBound(second,[src,first],[s,a]);
 assert.deepEqual(a.facts.map(f=>[f.value,f.flow,f.periodMonths]),[['8000000',true,1]]);
 assert.deepEqual(b.facts.map(f=>[f.value,f.flow,f.periodMonths]),[['4000000',true,1]]);
 assert.equal(supportsLoanCompositionBinding(src,{field:'principalRubles',step:'income',fact:'monthly_income'},bindingDate),false);
 assert.throws(()=>resolveBoundLoanInput(principalLoan('fraction','share'),[src,first,second],[s,a,b]),/TASK_COMPOSITION_FACT_UNAVAILABLE/);
 const capital=calculatedSection('capital',{kind:'deposit',principalRubles:'100000',annualRatePercent:'0',months:1,capitalization:true});
 const portion=boundPercentage('part','capital','ending','50'),c=calculatedResult(capital),p=runBound(portion,[capital],[c]);
 assert.equal(resolveBoundLoanInput(principalLoan('part','share'),[capital,portion],[c,p]).input.principalRubles,'50000.00');
});
test('bound monthly income can be forwarded to its matching field, with no role leakage',()=>{
 const src=calculatedSection('income',{kind:'income_stress',initialRubles:'0',monthlyIncomeRubles:'100000',monthlyExpensesRubles:'50000',incomeDropPercent:'20',months:3});
 const b:BoundCalculationSection={key:'purchase',kind:'bound_calculation',calculator:'affordability',input:{priceRubles:'100',availableRubles:'1000',monthlyExpensesRubles:'50000',reserveRubles:'0',months:1},bindings:[{field:'monthlyIncomeRubles',step:'income',fact:'monthly_income'}],presentation:autoPresentation,asOf:bindingDate};
 const r=resolveBoundCompositionInput(b,[src],[calculatedResult(src)]);
 assert.equal(r.input.kind,'affordability');if(r.input.kind==='affordability')assert.equal(r.input.monthlyIncomeRubles,'80000.00');
 assert.equal(r.facts[0]?.periodMonths,1);
 assert.equal(supportsCompositionBinding(src,{field:'monthlyExpensesRubles',step:'income',fact:'monthly_income'},bindingDate),false);
});
test('bound values fail closed on duplicate or literal-overwriting fields and mismatched source results',()=>{
 const src=calculatedSection('capital',{kind:'deposit',principalRubles:'100000',annualRatePercent:'0',months:1,capitalization:true});
 const result=calculatedResult(src),part=boundPercentage('part','capital','ending','50');
 for(const bad of [{...part,bindings:[...part.bindings,...part.bindings]},{...part,input:{...part.input,baseRubles:'0'}}])
  assert.throws(()=>resolveBoundCompositionInput(bad,[src],[result]),/TASK_COMPOSITION_FACT_UNAVAILABLE/);
 assert.throws(()=>resolveBoundCompositionInput(part,[src],[{...result,key:'another'}]),/TASK_COMPOSITION_FACT_UNAVAILABLE/);
});
test('a calendar cannot use the same future deposit as its opening balance and scheduled payout',()=>{
 const src=calculatedSection('deposit',{kind:'deposit',principalRubles:'100000',annualRatePercent:'12',months:12,capitalization:true});
 const section:BoundCalculationSection={key:'calendar',kind:'bound_calculation',calculator:'cashflow_calendar',input:{asOf:'2026-11-29',through:'2027-12-01',reserveRubles:'0',planCoverage:'declared_complete',scheduleAnchors:[{step:'deposit',fact:'deposit_maturity',label:'Вклад',firstDate:'2027-11-29',dayRule:'anchor'}]},bindings:[{field:'initialRubles',step:'deposit',fact:'ending',explicitCapital:true},{field:'entries',step:'deposit',fact:'deposit_maturity'}],presentation:autoPresentation,asOf:bindingDate};
 assert.throws(()=>resolveBoundCompositionInput(section,[src],[calculatedResult(src)]),/TASK_COMPOSITION_FACT_UNAVAILABLE/);
 const separate={...section,input:{...section.input,initialRubles:'1000'},bindings:section.bindings.slice(1)};
 const r=resolveBoundCompositionInput(separate,[src],[calculatedResult(src)]);
 assert.equal(r.input.kind,'cashflow_calendar');if(r.input.kind==='cashflow_calendar'){assert.equal(r.input.initialRubles,'1000');assert.equal(r.input.entries.length,1);}
});
test('calendar spans are validated consistently including years below 100 and leap month boundaries',()=>{
 for(const [from,through,n]of [['0099-01-01','0099-02-28',2],['0004-02-01','0004-02-29',1],['2024-02-01','2024-02-29',1],['2023-02-01','2023-02-29',null],['2024-02-02','2024-02-29',null],['2024-02-01','2024-02-28',null],['2024-03-01','2024-02-29',null]] as const)assert.equal(fullCalendarMonths({from,through}),n,from+' '+through);
});
test('three-step explicit graph recalculates both descendants after a source edit and checkpoint restore',async()=>{
 const q='Процент от суммы: сумма 100000 рублей, процент 10%. Процент от суммы: сумма из раздела 1 (доля), процент 50%. Процент от суммы: сумма из раздела 2 (доля), процент 20%.';
 let session=new PrototypeSession(scope);
 const graph=explicitDependencyIntent(session.snapshot(),env(7400,q));assert.ok(graph);
 const r=await run(session,7400,q,graph);
 if(r.status!=='completed'||r.outcome.kind!=='composed_report')assert.fail(JSON.stringify(r));
 const values=(sections:CompositionResult[])=>sections.map(s=>{
  if((s.kind!=='calculation'&&s.kind!=='bound_calculation')||!('metrics'in s.result))assert.fail('percentage result');
  return s.result.metrics[1]!.value;
 });
 assert.deepEqual(values(r.outcome.sections),['1000000','500000','100000']);
 session=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(session.snapshot())));
 const correction='Измени раздел 1: процент 20%.';
 const revision=localReportRevision(session.snapshot(),correction);assert.ok(revision);
 const next=await run(session,7401,correction,revision);
 if(next.status!=='completed'||next.outcome.kind!=='composed_report')assert.fail(JSON.stringify(next));
 assert.deepEqual(values(next.outcome.sections),['2000000','1000000','200000']);
});

test('goal evidence does not borrow a previous sentence amount for the following income label',async()=>{
 const {goalEvidence,goalPlan,mergeGoal}=await import('../src/next/goal-context.ts');
 const q='Хочу накопить на отпуск, нужно 180 тысяч рублей. Зарплата 90 тысяч, на жизнь 70 тысяч, уже накоплено 20 тысяч. Сколько откладывать?';
 const values=goalEvidence(q);
 assert.deepEqual(values.filter(e=>e.field==='monthlyIncomeRubles').map(e=>e.value),['90000.00']);
 const initial=mergeGoal({purpose:null,edits:[]},q);
 assert.deepEqual(initial.values,{targetRubles:'180000.00',initialRubles:'20000.00',monthlyIncomeRubles:'90000.00',monthlyLivingRubles:'70000.00'});
 const plan=goalPlan(initial);
 assert.ok('execution' in plan);
 assert.deepEqual(plan.execution.input,{kind:'goal_term',targetRubles:'180000.00',initialRubles:'20000.00',annualRatePercent:'0',monthlyAdditionRubles:'20000.00'});
 const next=mergeGoal({purpose:null,edits:[]},'Срок накопления 9 месяцев',initial);
 assert.deepEqual(next.values,{...initial.values,months:9});
 const deadline=goalPlan(next);assert.ok('execution' in deadline);
 assert.equal(deadline.execution.input.kind,'savings_goal');
 for(const [purpose,verb] of [['поездку к морю','понадобится'],['ремонт кухни','требуется']] as const){
  const q='Планирую накопить на '+purpose+'; '+verb+' 120000 рублей. Зарплата 100000 рублей, расходы 60000 рублей, уже накоплено 20000 рублей.';
  assert.equal(mergeGoal({purpose:null,edits:[]},q).values.targetRubles,'120000.00');
 }
 const explicit='Хочу накопить на отпуск, цель 180000 рублей, 90 тыс. зарплата, 70 тыс. на жизнь, 20 тыс. уже накоплено.';
 const saved=mergeGoal({purpose:null,edits:[]},explicit);
 assert.equal(saved.values.monthlyIncomeRubles,'90000.00');
 assert.equal(saved.values.monthlyLivingRubles,'70000.00');
 assert.equal(saved.values.initialRubles,'20000.00');
 // A generic required expense must not be relabelled as a saving target.
 const unknown='Хочу накопить на отпуск, на жизнь нужно 70000 рублей. Зарплата 100000 рублей, уже накоплено 20000 рублей.';
 assert.equal(mergeGoal({purpose:null,edits:[]},unknown).values.targetRubles,undefined);
 assert.throws(()=>mergeGoal({purpose:null,edits:[]},'Хочу накопить на отпуск, цель 180000 рублей, зарплата 90000 рублей, доход 100000 рублей, на жизнь 70000 рублей, уже накоплено 20000 рублей.'),/TASK_GOAL_FIELD_CONFLICT/);
});

test('labelled list corrections share a closed proof and preserve the original question',async()=>{
 const {resolveContextEdits,matchesContextEdits}=await import('../src/next/local-calculators.ts');
 const known={kind:'loan',principalRubles:'120000',annualRatePercent:'12',months:24,payment:'annuity',prepayments:[],rateChanges:[]};
 const fields=Object.keys(known).filter(k=>k!=='kind');
 for(const [question,field,value] of [
  ['Теперь изменения ставки 13:18%','rateChanges',[{month:13,annualRatePercent:'18'}]],
  ['Теперь досрочные взносы 6:20000 рублей уменьшить срок','prepayments',[{month:6,amountRubles:'20000',strategy:'reduce_term'}]],
  ['А теперь изменения ставки: 2:8% / 24:0%','rateChanges',[{month:2,annualRatePercent:'8'},{month:24,annualRatePercent:'0'}]],
 ] as const){
  const proof=resolveContextEdits('loan',question,fields,[],known);
  assert.equal(proof.kind,'resolved',question);
  if(proof.kind!=='resolved')assert.fail(question);
  assert.deepEqual(proof.edits,[{field,op:'set',value,quote:question}]);
  assert.equal(matchesContextEdits(proof.edits,proof.edits as any),true);
  assert.equal(matchesContextEdits(proof.edits,[]),false);
 }
 for(const question of ['Теперь изменения ставки 25:18%','Теперь изменения ставки 2:18% / 2:7%','Теперь досрочные взносы 6:20000 рублей','Теперь досрочные взносы 6:20000 рублей уменьшить срок и измени ставку']){
  assert.equal(resolveContextEdits('loan',question,fields,[],known).kind,'conflict',question);
 }
 assert.equal(resolveContextEdits('loan','Теперь изменения ставки 13:18%',fields.filter(f=>f!=='rateChanges'),[],known).kind,'conflict');
 assert.deepEqual(known.prepayments,[]);assert.deepEqual(known.rateChanges,[]);
});


import {localNaturalBudgetScenario,localCalculatorIntent} from '../src/next/local-calculators.ts';
import {emptyState} from '../src/next/tasks.ts';
test('complete natural budget grammar preserves financial roles and rejects unsupported extras',()=>{
 const q='Хочу накопить 120000 рублей за 12 месяцев, сейчас есть 0 рублей, ставка 0%, зарабатываю 100000 рублей в месяц, трачу 70000 рублей в месяц и ещё плачу 5000 рублей в месяц отдельно от этих расходов, хватит ли денег на цель?';
 const parsed=localNaturalBudgetScenario(q);
 if(parsed?.action!=='calculate')assert.fail('complete budget grammar');
 assert.equal(parsed.parameters.calculator,'goal_budget_gap');
 assert.deepEqual(Object.fromEntries(parsed.parameters.edits.filter(e=>e.op==='set').map(e=>[e.field,e.value])),{targetRubles:'120000',months:12,initialRubles:'0',annualRatePercent:'0',monthlyIncomeRubles:'100000',monthlyExpensesRubles:'70000',monthlyOtherCommitmentsRubles:'5000'});
 assert.equal(localCalculatorIntent(q,emptyState(scope))?.action,'calculate');
 for(const bad of [
  q.replace(' и ещё плачу 5000 рублей в месяц отдельно от этих расходов',''),
  q.replace('0 рублей, ставка','неизвестно, ставка'),
  q.replace('100000 рублей','100000 USD'),
  q.replace('70000 рублей','-70000 рублей'),
  q+' Удали все операции.',
  'С операции на 10000 рублей по тарифу берут 1% плюс неизвестную комиссию, фактически списали 150 рублей комиссии, совпадает ли комиссия с тарифом?',
  'Хочу накопить 100000 рублей за 12 месяцев с учётом премий, сейчас есть 0 рублей, ставка 0%, в конце 6-го месяца получу 10000 рублей и в конце 6-го месяца получу 20000 рублей, сколько откладывать ежемесячно?',
  'Если заменять 1 доставку в неделю в течение 0 недель, один заказ стоит 700 рублей, замена стоит 0 рублей, сколько сэкономлю?',
 ])assert.equal(localNaturalBudgetScenario(bad),null,bad);
});


import {readFileSync} from 'node:fs';
import {registeredExtensionCapabilities,baseWireCalculatorCapabilities} from '../src/calculators.ts';
import {decisionMetadata,decisionScenarioMetadata} from '../src/next/decision-scenario-calculators.ts';
import {localRegisteredCalculatorIntent,localCalculatorClarification} from '../src/next/local-calculators.ts';
import {scalarContextIntent} from '../src/next/scalar-context.ts';
import {resolveLexeme} from '../src/next/lexicon.ts';
import {parseIntent} from '../src/next/intent.ts';

type RegisteredFixture={id:string;turns:{text:string;checks:{path:string;op:string;value?:unknown}[]}[]};
const registeredFixture=(JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-decision-scenario-adapters.json',import.meta.url),'utf8')) as {scenarios:RegisteredFixture[]}).scenarios;
test('all executable extensions have a single semantic registration, complete field roles and lexicon coverage',()=>{
 const keys=registeredExtensionCapabilities.map(c=>c.kind).sort();
 assert.deepEqual(keys,Object.keys(decisionScenarioMetadata).sort());
 for(const capability of registeredExtensionCapabilities){
  const meta=decisionMetadata(capability.kind)!;
  assert.ok(meta.guidance.length>0&&meta.names.length>0);
  assert.deepEqual(Object.keys(meta.fields).sort(),Object.keys(capability.schema.properties).filter(k=>k!=='kind').sort());
  assert.ok(Object.values(meta.fields).every(labels=>labels.length&&labels.every(Boolean)));
  const term=resolveLexeme('calculator',meta.names[0]!);
  assert.equal(term.status,'known');if(term.status==='known')assert.equal(term.key,capability.kind);
  assert.ok(!baseWireCalculatorCapabilities.some(c=>c.kind===capability.kind));
 }
});
test('existing independent decision fixtures all parse with the same registered field grammar in either order',()=>{
 for(const scenario of registeredFixture){
  const turn=scenario.turns[0]!,parsed=localRegisteredCalculatorIntent(turn.text);
  assert.ok(parsed?.action==='calculate',scenario.id);
  assert.doesNotThrow(()=>parseIntent(parsed),scenario.id);
  const expected=turn.checks.filter(c=>c.path.startsWith('answer.calculation.input.'));
  assert.deepEqual(Object.fromEntries(parsed.parameters.edits.flatMap(e=>e.op==='set'?[[e.field,e.value]]:[])),Object.fromEntries(expected.map(c=>[c.path.slice('answer.calculation.input.'.length),c.value])),scenario.id);
 }
});
test('each registered calculation accepts one missing field at a time through the ordinary continuation workflow',async()=>{
 let seq=9000;
 for(const scenario of registeredFixture.filter(s=>s.id.endsWith('-baseline'))){
  const turn=scenario.turns[0]!,full=localRegisteredCalculatorIntent(turn.text);
  if(full?.action!=='calculate')assert.fail(scenario.id);
  const k=full.parameters.calculator,meta=decisionMetadata(k)!;
  const session=new PrototypeSession(scope),q='Рассчитай '+meta.names[0];
  const initial=localRegisteredCalculatorIntent(q);assert.ok(initial,scenario.id);
  let result=await run(session,seq++,q,initial);
  assert.equal(result.status,'waiting',scenario.id);
  // Fill each field in reverse order, independently of schema field order.
  const clauses=turn.text.slice(turn.text.indexOf(':')+1).trim().split(/;\s*/u).reverse();
  for(let n=0;n<clauses.length;n++){
   const text=clauses[n]!,local=localCalculatorClarification(text,session.snapshot());
   assert.ok(local?.action==='calculate',scenario.id+': '+text);
   result=await run(session,seq++,text,local);
   assert.equal(result.status,n===clauses.length-1?'completed':'waiting',scenario.id+': '+text);
  }
  if(result.status!=='completed'||result.outcome.kind!=='calculation')assert.fail(scenario.id);
  assert.equal(result.outcome.result.kind,k);
  const expected=turn.checks.filter(c=>c.path.startsWith('answer.calculation.input.'));
  for(const check of expected)assert.deepEqual((result.outcome.result.input as unknown as Record<string,unknown>)[check.path.slice('answer.calculation.input.'.length)],check.value,scenario.id);
  const restored=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(session.snapshot())));
  assert.deepEqual(restored.snapshot(),session.snapshot());
 }
});
test('registered input grammar never treats days as months or resolves competing amounts or a mixed write request',()=>{
 for(const q of ['Минимальный первоначальный взнос: срок 10 дней','Минимальный первоначальный взнос: цена 100000 рублей или 200000 рублей','Минимальный первоначальный взнос: цена 100000 рублей; удали операции','Дневной лимит до зарплаты: основа __proto__'])assert.equal(localRegisteredCalculatorIntent(q),null,q);
});


import {financialMetric} from '../src/financial-metrics.ts';
test('registered result facts execute through the same dependency graph, survive checkpoints and recompute descendants',async()=>{
 const q='Минимальный первоначальный взнос: цена 100000 рублей, ежемесячный платеж 10000 рублей, ставка 0%, срок 5 месяцев, ежемесячная страховка 0 рублей, разовые комиссии 0 рублей. Процент от суммы: сумма из раздела 1 (Минимальный взнос), процент 10%.';
 let session=new PrototypeSession(scope);
 const graph=explicitDependencyIntent(session.snapshot(),env(9700,q));assert.ok(graph);
 const r=await run(session,9700,q,graph);
 if(r.status!=='completed'||r.outcome.kind!=='composed_report')assert.fail(JSON.stringify(r));
 const metricAt=(sections:CompositionResult[],index:number,key:string)=>{
  const s=sections[index];if(s?.kind!=='calculation'&&s?.kind!=='bound_calculation')assert.fail('expected calculation');
  return financialMetric(s.result,key);
 };
 assert.equal(metricAt(r.outcome.sections,0,'down_payment'),'5000000');
 assert.equal(metricAt(r.outcome.sections,1,'share'),'500000');
 session=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(session.snapshot())));
 const correction='Измени раздел 1: цена 120000 рублей.';
 const revision=localReportRevision(session.snapshot(),correction);assert.ok(revision);
 const next=await run(session,9701,correction,revision);
 if(next.status!=='completed'||next.outcome.kind!=='composed_report')assert.fail(JSON.stringify(next));
 assert.equal(metricAt(next.outcome.sections,0,'down_payment'),'7000000');
 assert.equal(metricAt(next.outcome.sections,1,'share'),'700000');
});
test('registered monthly results retain periodic dimension through derived percentages',()=>{
 const src=calculatedSection('flow',{kind:'goal_budget_gap',targetRubles:'120000',initialRubles:'0',annualRatePercent:'0',months:12,monthlyIncomeRubles:'20000',monthlyExpensesRubles:'5000',monthlyOtherCommitmentsRubles:'0'});
 const r=calculatedResult(src),first=boundPercentage('part','flow','cashflow','50'),a=runBound(first,[src],[r]);
 assert.deepEqual(a.facts.map(f=>[f.value,f.flow,f.periodMonths]),[['1500000',true,1]]);
 assert.throws(()=>resolveBoundLoanInput(principalLoan('part','share'),[src,first],[r,a]),/TASK_COMPOSITION_FACT_UNAVAILABLE|TASK_COMPOSITION_BINDING_UNSUPPORTED/);
});


import {verifyDepositContractEdit} from '../src/deposit-contract-calculator.ts';
const depositMonthly={kind:'deposit_contract_monthly',principalRubles:'100000',months:6,elapsedMonths:3,capitalizationType:'monthly',rateSchedule:[{month:1,annualRatePercent:'12'},{month:3,annualRatePercent:'6'}],contributionSchedule:[{month:1,amountRubles:'10000'},{month:3,amountRubles:'5000'},{month:5,amountRubles:'20000'}],closePolicy:'recalculate',closeRatePercent:'0',closeCapitalization:'none',paidInterestRubles:'0',feesRubles:'100',taxRubles:'0'} as const;
const depositDaily={kind:'deposit_contract_daily',principalRubles:'36600',openingDate:'2024-02-28',maturityDate:'2024-03-04',closingDate:'2024-03-02',dayBasis:'actact',accrualRounding:'at_credit',capitalizationType:'none',rateSchedule:[{date:'2024-02-28',annualRatePercent:'10'},{date:'2024-03-02',annualRatePercent:'20'}],contributionSchedule:[{date:'2024-02-29',amountRubles:'3660'}],withdrawalSchedule:[{date:'2024-03-01',amountRubles:'3660'}],closePolicy:'recalculate',closeRatePercent:'5',closeCapitalization:'none',paidInterestRubles:'5',feesRubles:'1',taxRubles:'0.50'} as const;
const depEdits=(p:Record<string,unknown>,quotes:Record<string,string>)=>Object.entries(p).filter(([field])=>field!=='kind').map(([field,value])=>({field,op:'set',value,quote:quotes[field]}));
const monthQuotes={principalRubles:'100000 рублей',months:'6 месяцев',elapsedMonths:'3 месяца',capitalizationType:'ежемесячно',rateSchedule:'1: 12% / 3: 6%',contributionSchedule:'1: 10000 рублей / 3: 5000 рублей / 5: 20000 рублей',closePolicy:'пересчёт',closeRatePercent:'0%',closeCapitalization:'без капитализации',paidInterestRubles:'выплат не было',feesRubles:'100 рублей',taxRubles:'налога нет'};
const dayQuotes={principalRubles:'36600 рублей',openingDate:'28 февраля 2024',maturityDate:'04.03.2024',closingDate:'2 марта 2024',dayBasis:'ACT/ACT',accrualRounding:'при капитализации и выплате',capitalizationType:'без капитализации',rateSchedule:'28 февраля 2024 — 10%; 2 марта 2024 — 20%',contributionSchedule:'29 февраля 2024 — 3660 рублей',withdrawalSchedule:'1 марта 2024 — 3660 рублей',closePolicy:'пересчёт',closeRatePercent:'5%',closeCapitalization:'без капитализации',paidInterestRubles:'5 рублей',feesRubles:'1 рубль',taxRubles:'0,50 рубля'};
test('registered deposit contract calculators return tagged financial facts, not an isolated explanation',()=>{
 for(const [p,expected] of [[depositMonthly,'11490000'],[depositDaily,'3660900']] as const){
  const r=calculateFinancial(p);assert.equal(r.kind,p.kind);assert.equal(financialMetric(r,'ending','money'),expected);
  assert.notEqual(financialMetric(r,'interest','money'),null);assert.equal(financialMetric(r,'ending','count'),null);
  const tampered=structuredClone(r);if('metrics'in tampered)tampered.metrics.push({...tampered.metrics.find(m=>m.metricId==='ending')!});assert.equal(financialMetric(tampered,'ending'),null);
 }
});
test('contract model interpretation validates date, rate, schedule, missing values, units and quoted cash',()=>{
 for(const [p,q] of [[depositMonthly,monthQuotes],[depositDaily,dayQuotes]] as const)for(const e of depEdits(p,q))assert.doesNotThrow(()=>verifyDepositContractEdit(p.kind,e.field,e.value,e.quote),e.field);
 assert.throws(()=>verifyDepositContractEdit(depositDaily.kind,'closingDate','2024-03-03',dayQuotes.closingDate),/TASK_EVIDENCE_MISSING/);
 assert.throws(()=>verifyDepositContractEdit(depositDaily.kind,'closeRatePercent','5','5% в месяц'),/TASK_EVIDENCE_MISSING/);
 assert.throws(()=>verifyDepositContractEdit(depositDaily.kind,'paidInterestRubles','500','5 рублей'),/TASK_EVIDENCE_MISSING/);
 assert.throws(()=>verifyDepositContractEdit(depositDaily.kind,'feesRubles','0','комиссия неизвестна'),/TASK_EVIDENCE_MISSING/);
 assert.throws(()=>verifyDepositContractEdit(depositDaily.kind,'contributionSchedule',[{date:'2024-03-01',amountRubles:'3660'}],dayQuotes.contributionSchedule),/TASK_EVIDENCE_MISSING/);
 assert.throws(()=>verifyDepositContractEdit(depositDaily.kind,'rateSchedule',[depositDaily.rateSchedule[0]],dayQuotes.rateSchedule),/TASK_EVIDENCE_MISSING/);
 assert.throws(()=>verifyDepositContractEdit(depositDaily.kind,'withdrawalSchedule',[],'снятие не указано'),/TASK_EVIDENCE_MISSING/);
});
test('ordinary workflow retains a contract through missing-field clarification, checkpoint recovery and recalculation',async()=>{
 let s=new PrototypeSession(scope);const entries=depEdits(depositDaily,dayQuotes);
 const first=entries.filter(e=>e.field!=='closeRatePercent'&&e.field!=='closeCapitalization');
 const question='Если я расторгну вклад раньше, то сколько получу? '+first.map(e=>e.quote).join('; ');
 let r=await run(s,8910,question,intent(depositDaily.kind,first));assert.equal(r.status,'waiting');
 assert.deepEqual(taskProjection(s.snapshot()).pending?.missing,['closeRatePercent','closeCapitalization']);
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 const q2='5% годовых, без капитализации';
 r=await run(s,8911,q2,intent(depositDaily.kind,entries.filter(e=>e.field==='closeRatePercent'||e.field==='closeCapitalization'),{mode:'answer',clarification:s.snapshot().pending!.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error('contract continuation '+JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'ending','money'),'3660900');
 const original=s.snapshot();s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(original)));
 const q3='А если комиссия 2 рубля?';
 r=await run(s,8912,q3,intent(depositDaily.kind,[{field:'feesRubles',op:'set',value:'2',quote:'2 рубля'}],{mode:'continue',conditions:'pin'}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error('contract revision '+JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'ending','money'),'3660800');assert.deepEqual(r.outcome.result.input,{...depositDaily,feesRubles:'2'});
 const q4='Банк сохраняет начисленные проценты.';
 r=await run(s,8913,q4,intent(depositDaily.kind,[{field:'closePolicy',op:'set',value:'preserve',quote:'сохраняет начисленные проценты'}],{mode:'continue',conditions:'pin'}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error('contract rule change '+JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'ending','money'),'3662350');
 assert.equal(Object.hasOwn(r.outcome.result.input,'closeRatePercent'),false);assert.equal(Object.hasOwn(r.outcome.result.input,'closeCapitalization'),false);
});
test('a later percentage reads the actual contract payout, not the original capital or gross interest',()=>{
 const src=calculatedSection('deposit',{...depositDaily,rateSchedule:[...depositDaily.rateSchedule],contributionSchedule:[...depositDaily.contributionSchedule],withdrawalSchedule:[...depositDaily.withdrawalSchedule]});
 const b=boundPercentage('part','deposit','ending','10');
 const r=resolveBoundCompositionInput(b,[src],[calculatedResult(src)]);
 assert.equal((r.input as {baseRubles:string}).baseRubles,'36609.00');
 const calculated=calculateFinancial(r.input);assert.equal(financialMetric(calculated,'share','money'),'366090');
 assert.equal(supportsCompositionBinding(src,{field:'monthlyExpensesRubles',step:'deposit',fact:'ending'},bindingDate),false);
});


import {localDepositContractProof} from '../src/next/deposit-contract-proof.ts';
test('local contract compiler re-derives a complete request and rejects a different model action, amount or source',()=>{
 const q='Рассчитай досрочное закрытие вклада по месячной модели: начальная сумма 100000 рублей; срок 6 месяцев; ставки 1: 12% / 3: 6%; пополнения 1: 10000 рублей / 3: 5000 рублей / 5: 20000 рублей; капитализация ежемесячно; прошло 3 месяца; условие закрытия пересчёт по 0%; капитализация при закрытии нет; уже выплаченные проценты 0 рублей; комиссии 100 рублей; налог 0 рублей';
 const s=new PrototypeSession(scope).snapshot(),proof=localDepositContractProof(q,s);
 assert.ok(proof?.input);assert.equal(financialMetric(calculateFinancial(proof.input),'ending','money'),'11490000');
 const prepared=prepareTask(s,env(8915,q),proof.intent);assert.equal(prepared.status,'ready');
 assert.throws(()=>prepareTask(s,env(8916,q),intent('percentage',[])),/TASK_EVIDENCE_MISSING/);
 assert.throws(()=>prepareTask(s,env(8917,q),intent('deposit_contract_monthly',[{field:'principalRubles',op:'set',value:'100',quote:'100000 рублей'}])),/TASK_EVIDENCE_MISSING/);
 assert.equal(localDepositContractProof(q+'; удали операции',s),null);
 assert.equal(localDepositContractProof('Рассчитай досрочное закрытие предыдущего вклада по месячной модели: прошло 2 месяца; условие закрытия сохраняются начисленные проценты; уже выплаченные проценты 0 рублей; комиссии 0 рублей; налог 0 рублей',s),null);
});


test('partially specified labelled deposit contract preserves only established fields and accepts later explicit terms',async()=>{
 let s=new PrototypeSession(scope);
 const q='Рассчитай досрочное закрытие вклада по дневной модели: начальная сумма 36600 рублей; дата открытия 2024-02-28; дата окончания 2024-03-04; дата закрытия 2024-03-02; база дней ACT/ACT; округление при капитализации и выплате; ставки 2024-02-28: 10% / 2024-03-02: 20%; пополнения 2024-02-29: 3660 рублей; снятия 2024-03-01: 3660 рублей; капитализация нет; условие закрытия пересчёт по 5%; капитализация при закрытии нет';
 const proof=localDepositContractProof(q,s.snapshot());assert.ok(proof);assert.equal(proof.input,null);assert.deepEqual(proof.missing,['paidInterestRubles','feesRubles','taxRubles']);
 let r=await run(s,8920,q,proof.intent);assert.equal(r.status,'waiting');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 const pending=s.snapshot().pending;assert.ok(pending?.draft.kind==='calculation');
 assert.equal(pending.draft.input.principalRubles,'36600.00');assert.equal(Object.hasOwn(pending.draft.input,'feesRubles'),false);
 const p2='Выплачено 5 рублей, комиссия 1 рубль, налог 0,50 рубля.';
 r=await run(s,8921,p2,intent('deposit_contract_daily',[{field:'paidInterestRubles',op:'set',value:'5',quote:'5 рублей'},{field:'feesRubles',op:'set',value:'1',quote:'1 рубль'},{field:'taxRubles',op:'set',value:'0.50',quote:'0,50 рубля'}],{mode:'answer',clarification:pending.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error('partial deposit '+JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'ending','money'),'3660900');
});


test('unknown literal contract basis stays missing and subsequent typed answers preserve all other terms',async()=>{
 const q='Рассчитай досрочное закрытие вклада по дневной модели: начальная сумма 1 рубль; дата открытия 2025-01-01; дата окончания 2025-01-12; дата закрытия 2025-01-11; база дней неизвестна; округление при капитализации и выплате; ставки 2025-01-01: 36,5%; пополнения нет; снятия нет; капитализация нет; условие закрытия сохраняются начисленные проценты; уже выплаченные проценты 0 рублей; комиссии 0 рублей; налог 0 рублей';
 const s=new PrototypeSession(scope),proof=localDepositContractProof(q,s.snapshot());assert.ok(proof);assert.deepEqual(proof.missing,['dayBasis']);
 assert.equal((await run(s,8925,q,proof.intent)).status,'waiting');
 const answer='ACT/365',pending=s.snapshot().pending!;
 const r=await run(s,8926,answer,intent('deposit_contract_daily',[{field:'dayBasis',op:'set',value:'act365',quote:answer}],{mode:'answer',clarification:pending.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error('deposit basis '+JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'ending','money'),'101');
});


import {localExplicitDecisionProof} from '../src/next/explicit-decision-proof.ts';
test('explicit salary allocation becomes a durable calculation and a revision preserves the other targets',async()=>{
 const q='Распредели зарплату: чистый доход 100000 рублей в месяц; обязательные расходы 60000 рублей; резерв 10000 рублей; цель 15000 рублей; отдых 10000 рублей';
 let s=new PrototypeSession(scope);const proof=localExplicitDecisionProof(q,s.snapshot());assert.ok(proof);
 let r=await run(s,8930,q,proof.intent);if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'remaining','money'),'500000');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 r=await run(s,8931,'А если зарплата 80000 рублей?',intent('salary_allocation',[{field:'monthlyIncomeRubles',op:'set',value:'80000',quote:'80000 рублей'}],{mode:'continue',conditions:'pin'}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'reserve','money'),'1000000');assert.equal(financialMetric(r.outcome.result,'goal','money'),'1000000');assert.equal(financialMetric(r.outcome.result,'leisure','money'),'0');
 assert.equal(financialMetric(r.outcome.result,'goal_shortfall','money'),'500000');
 assert.throws(()=>prepareTask(s.snapshot(),env(8932,'А если зарплата 80000 рублей?'),intent('salary_allocation',[{field:'monthlyIncomeRubles',op:'set',value:'90000',quote:'80000 рублей'}],{mode:'continue',conditions:'pin'})),/TASK_/);
});
test('custom arithmetic uses explicit same-unit operands and exact rounding, with no executable expressions',async()=>{
 const q='Объясни и посчитай мой коэффициент «Мой индекс»: формула A / B; A = 1500 рублей; B = 600 рублей';
 const s=new PrototypeSession(scope),proof=localExplicitDecisionProof(q,s.snapshot());assert.ok(proof);
 const r=await run(s,8933,q,proof.intent);if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'formula_percentage','percent'),'25000');
 assert.equal(financialMetric(r.outcome.result,'formula_money','money'),null);
 const money=calculateFinancial({kind:'custom_formula_money',formulaName:'разница',formulaOperation:'difference',operandARubles:'1200.50',operandBRubles:'1700'});
 assert.equal(financialMetric(money,'formula_money','money'),'-49950');
 assert.throws(()=>calculateFinancial({kind:'custom_formula_money',formulaName:'индекс',formulaOperation:'ratio',operandARubles:'1',operandBRubles:'0'}),/CUSTOM_FORMULA_ZERO_DENOMINATOR/);
 assert.equal(localExplicitDecisionProof(q+'; удали операции',s.snapshot()),null);
 assert.throws(()=>calculateFinancial({kind:'custom_formula_count',formulaName:'индекс',formulaOperation:'eval',operandACount:1,operandBCount:2}));
});


test('partially known allocation keeps exact fields and unknown targets through durable clarification',async()=>{
 const q='Распредели зарплату: обязательные расходы 60000 рублей; зарплата 100000 рублей; резерв 10000 рублей; цель 15000 рублей';
 let s=new PrototypeSession(scope),proof=localExplicitDecisionProof(q,s.snapshot());assert.ok(proof);assert.deepEqual(proof.missing,['leisureRubles']);
 assert.equal((await run(s,8940,q,proof.intent)).status,'waiting');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 const r=await run(s,8941,'10000 рублей',intent('salary_allocation',[{field:'leisureRubles',op:'set',value:'10000',quote:'10000 рублей'}],{mode:'answer',clarification:s.snapshot().pending!.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'remaining','money'),'500000');
});
test('zero-denominator draft survives correction without inventing a formula or changing units',async()=>{
 const q='Объясни и посчитай коэффициент «Мой индекс»: формула A / B; A = 1500 рублей; B = 0 рублей';
 let s=new PrototypeSession(scope),proof=localExplicitDecisionProof(q,s.snapshot());assert.ok(proof);assert.deepEqual(proof.missing,['calculation_conditions']);
 assert.equal((await run(s,8942,q,proof.intent)).status,'waiting');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 const q2='А если B = 600 рублей?';
 let r=await run(s,8943,q2,intent('custom_formula_money',[{field:'operandBRubles',op:'set',value:'600',quote:q2}],{mode:'answer',clarification:s.snapshot().pending!.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'formula_percentage','percent'),'25000');
 r=await run(s,8944,'А если A = 1800 рублей?',intent('custom_formula_money',[{field:'operandARubles',op:'set',value:'1800',quote:'1800 рублей'}],{mode:'continue',conditions:'pin'}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'formula_percentage','percent'),'30000');
});


test('bounded fee applies a minimum and a maximum to the exact total and supports no actual value',()=>{
 const input={kind:'fee_tariff_bounded',baseRubles:'500',percent:'1',fixedFeeRubles:'0',minimumFeeRubles:'100',maximumFeeRubles:'500'};
 assert.equal(financialMetric(calculateFinancial(input),'expected','money'),'10000');
 assert.equal(financialMetric(calculateFinancial({...input,baseRubles:'20000'}),'expected','money'),'20000');
 assert.equal(financialMetric(calculateFinancial({...input,baseRubles:'100000',actualFeeRubles:'600'}),'difference','money'),'10000');
 assert.equal(financialMetric(calculateFinancial({...input,baseRubles:'100000',maximumFeeRubles:'none'}),'expected','money'),'100000');
 assert.equal(financialMetric(calculateFinancial(input),'actual','money'),null);
 assert.throws(()=>calculateFinancial({...input,maximumFeeRubles:'50'}));
});
test('bounded tariff draft preserves minimum, added maximum and percentage across a checkpoint',async()=>{
 const q='Проверь комиссии по этому тарифу: 1% от суммы, минимум 100';
 let s=new PrototypeSession(scope),proof=localExplicitDecisionProof(q,s.snapshot());assert.ok(proof);assert.deepEqual(proof.missing,['baseRubles']);
 assert.equal((await run(s,8980,q,proof.intent)).status,'waiting');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 const cap='Добавь ограничение 500 на одну операцию';
 let r=await run(s,8981,cap,intent('fee_tariff_bounded',[{field:'maximumFeeRubles',op:'set',value:'500',quote:cap}],{mode:'answer',clarification:s.snapshot().pending!.handle,option:null}));
 assert.equal(r.status,'waiting');
 const answer='Сумма операции 100000 рублей';
 r=await run(s,8982,answer,intent('fee_tariff_bounded',[{field:'baseRubles',op:'set',value:'100000',quote:answer}],{mode:'answer',clarification:s.snapshot().pending!.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'expected','money'),'50000');
});
test('stock divided by monthly flow is a duration, with fractional remainder and no percentage metric',async()=>{
 let s=new PrototypeSession(scope),q='Хочу отношение накоплений к обязательным месячным расходам',proof=localExplicitDecisionProof(q,s.snapshot());assert.ok(proof);assert.deepEqual(proof.missing,['initialRubles','monthlyExpensesRubles']);
 assert.equal((await run(s,8983,q,proof.intent)).status,'waiting');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 q='Накопления 120000, расходы 30000 в месяц';
 const r=await run(s,8984,q,intent('custom_formula_duration',[{field:'initialRubles',op:'set',value:'120000',quote:'Накопления 120000'},{field:'monthlyExpensesRubles',op:'set',value:'30000',quote:'расходы 30000 в месяц'}],{mode:'answer',clarification:s.snapshot().pending!.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'months','count'),'4');
 assert.equal(financialMetric(r.outcome.result,'formula_percentage','percent'),null);
 assert.equal(financialMetric(calculateFinancial({kind:'custom_formula_duration',formulaName:'покрытие',initialRubles:'125000',monthlyExpensesRubles:'30000'}),'remaining','money'),'500000');
 assert.throws(()=>calculateFinancial({kind:'custom_formula_duration',formulaName:'покрытие',initialRubles:'1',monthlyExpensesRubles:'0'}),/CUSTOM_FORMULA_ZERO_DENOMINATOR/);
});
test('priority allocation uses arbitrary ordered targets without inventing their amounts',()=>{
 const input={kind:'priority_allocation',monthlyIncomeRubles:'100000',monthlyExpensesRubles:'60000',allocationTargets:[{label:'отдых',amountRubles:'30000'},{label:'ремонт',amountRubles:'20000'},{label:'резерв',amountRubles:'10000'}]};
 const r=calculateFinancial(input);assert.ok('metrics'in r);assert.equal(r.metrics.find(m=>m.metricId==='allocation_1')?.value,'3000000');assert.equal(r.metrics.find(m=>m.metricId==='allocation_2')?.value,'1000000');assert.equal(r.metrics.find(m=>m.metricId==='allocation_3')?.value,'0');
 assert.equal(financialMetric(r,'remaining','money'),'0');
 assert.throws(()=>calculateFinancial({...input,allocationTargets:[input.allocationTargets[0],input.allocationTargets[0]]}));
});


test('dimension-aware expression evaluator supports nested exact arithmetic and rejects code, mismatched units and zero denominators',()=>{
 const input={kind:'financial_expression',formulaName:'комиссия',formulaExpression:'min(500*a/a,max(100*a/a,b*1%))*a',formulaVariables:[{key:'a',label:'денежная база',unit:'money',value:'1'},{key:'b',label:'другая сумма',unit:'number',value:'25000'}]};
 const r=calculateFinancial(input);assert.equal(financialMetric(r,'formula_money','money'),'25000');
 const data={kind:'financial_expression',formulaName:'срок',formulaExpression:'a/b',formulaVariables:[{key:'a',label:'накопления',unit:'money',value:'120000'},{key:'b',label:'расходы',unit:'monthly_money',value:'30000'}]};
 assert.equal(financialMetric(calculateFinancial(data),'formula_months','count'),'4');
 assert.throws(()=>calculateFinancial({...data,formulaOutput:'percent'}),/CUSTOM_FORMULA_DIMENSION_MISMATCH/);
 assert.throws(()=>calculateFinancial({...data,formulaExpression:'a+b'}),/CUSTOM_FORMULA_DIMENSION_MISMATCH/);
 assert.throws(()=>calculateFinancial({...data,formulaExpression:'a;process.exit()'}));
 assert.throws(()=>calculateFinancial({...data,formulaVariables:[data.formulaVariables[0],{...data.formulaVariables[1],value:'0'}]}),/CUSTOM_FORMULA_ZERO_DENOMINATOR/);
});
test('unknown user-defined formula is a durable draft; definition, units, inputs and name survive clarification',async()=>{
 let s=new PrototypeSession(scope),q='Посчитай мой коэффициент финансовой свободы',proof=localExplicitDecisionProof(q,s.snapshot());assert.ok(proof);assert.deepEqual(proof.missing,['formulaExpression','formulaVariables']);
 assert.equal((await run(s,8990,q,proof.intent)).status,'waiting');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 q='Хочу отношение накоплений к обязательным месячным расходам';
 const edit1=intent('financial_expression',[{field:'formulaExpression',op:'set',value:'a/b',quote:q},{field:'formulaVariables',op:'set',value:[{key:'a',label:'накопления',unit:'money'},{key:'b',label:'обязательные месячные расходы',unit:'monthly_money'}],quote:q}],{mode:'answer',clarification:s.snapshot().pending!.handle,option:null});
 assert.equal((await run(s,8991,q,edit1)).status,'waiting');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 q='Накопления 120000, расходы 30000 в месяц';
 const values=[{key:'a',label:'накопления',unit:'money',value:'120000.00'},{key:'b',label:'обязательные месячные расходы',unit:'monthly_money',value:'30000.00'}];
 const r=await run(s,8992,q,intent('financial_expression',[{field:'formulaVariables',op:'set',value:values,quote:q}],{mode:'answer',clarification:s.snapshot().pending!.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(JSON.stringify(r));
 assert.equal(financialMetric(r.outcome.result,'formula_months','count'),'4');assert.equal(r.outcome.result.input.kind,'financial_expression');
 if(r.outcome.result.input.kind==='financial_expression')assert.equal(r.outcome.result.input.formulaName,'финансовой свободы');
 assert.throws(()=>prepareTask(s.snapshot(),env(8993,'Теперь в процентах'),intent('financial_expression',[{field:'formulaOutput',op:'set',value:'percent',quote:'Теперь в процентах'}],{mode:'continue',conditions:'pin'})),/TASK_/);
});

test('model candidates cannot bind a monthly rate to the annual field of a deposit or loan',async()=>{
 for(const [index,calculator] of ['deposit','loan'].entries()){
  const question='Рассчитай 100000 рублей под 1% в месяц на 6 месяцев';
  const session=new PrototypeSession(scope);
  const candidate=intent(calculator,[
   {field:'principalRubles',op:'set',value:'100000',quote:'100000 рублей'},
   {field:'annualRatePercent',op:'set',value:'1',quote:'1%'},
   {field:'months',op:'set',value:6,quote:'6 месяцев'}
  ]);
  const result=await run(session,9000+index,question,candidate);
  assert.equal(result.status,'ambiguous');
  assert.equal('code' in result?result.code:null,'TASK_ANNUAL_RATE_BASIS_REQUIRED');
  assert.equal(session.snapshot().history.length,0);
 }
});
