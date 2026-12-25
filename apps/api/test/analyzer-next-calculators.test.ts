import {test} from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import assert from 'node:assert/strict';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {nextReviewCall,nextReviewVersion} from '../src/analyzer-next-review.ts';
import type {AssistantJournal,AssistantModel} from '../src/assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {parseUnderstanding,PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import {emptyState,prepareTask,taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {understandingPrompt,understandingSchema} from '../../../packages/analyzer/src/next/understanding.ts';
import {calculationUnderstandingSchema,calculationUnderstandingPrompt,groupedCalculationSchema,groupedCalculationPrompt} from '../../../packages/analyzer/src/next/calculation-understanding.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {calculatorExamples,exampleMatches} from '../../../packages/analyzer/test/fixtures/next-calculators.ts';
import {scope,catalog,id} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {connectedCases,connectedSignature,connectedRetestCases,connectedCompletionPlan,connectedDepositRepairPlan,connectedDepositRepairs,runConnectedTurn,verifyConnectedRetest} from '../src/analyzer-next-connected-pilot.ts';
import {savingsPilotCases,savingsPilotPlan,savingsPilotSignature} from '../src/analyzer-next-savings-pilot.ts';
import {loansPilotCases,loansPilotPlan,loansPilotSignature} from '../src/analyzer-next-loans-pilot.ts';
import {localLoanIntent} from '../../../packages/analyzer/src/next/local-loan.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {createPilotSuite} from '../src/analyzer-next-pilot-suite.ts';
import {deliveryCases,deliveryPilotPlan,deliverySignature,runDeliveryTurn} from '../src/analyzer-next-delivery-pilot.ts';
import {catalogueCases,cataloguePilotPlan,catalogueSignature} from '../src/analyzer-next-catalogue-pilot.ts';
import {localAnalysisIntent} from '../../../packages/analyzer/src/next/local-analysis.ts';
import {localReportIntent} from '../../../packages/analyzer/src/next/local-report.ts';
const environment=(n:number,question:string)=>({scope,requestId:id(n),question,date:'2026-11-29',global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog});
const fakeUsage={modelVersion:'synthetic-connected',inputTokens:100,outputTokens:50};
function journal(){const counts={reserves:0,settles:0};const value:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){counts.reserves++;},async settle(){counts.settles++;}};return {value,counts};}
test('A14 and A15 new deposit and cash scenarios keep explicit contract terms without dispatch',async()=>{
 const cases=[
  ['Чистый доход по вкладу: сумма 1000 рублей; ставка 12%; срок 2 месяца; капитализация нет; ежемесячное пополнение 0 рублей; комиссии 2 рубля; налог 3 рубля.','deposit_net',['2000','200','300','1500','101500','150']],
  ['Досрочное закрытие вклада: сумма 1000 рублей; ставка 12%; срок 6 месяцев; капитализация нет; прошло 2 месяца; ставка при закрытии 3%; капитализация при закрытии нет; комиссии 1 рубль.','deposit_early_close',['6000','2000','500','100','100400','1500']],
  ['Смена ставки накопительного счёта: остаток 36500 рублей; ставка 10%; новая ставка 20%; до изменения 10 дней; после изменения 20 дней; база 365 дней.','savings_rate_change',['30000','50000','20000']],
  ['Вклад или досрочное погашение: сумма кредита 1200 рублей; ставка кредита 0%; срок 3 месяца; доступная сумма 200 рублей; ставка вклада 12%; капитализация нет; комиссии 1 рубль; налог 1 рубль.','deposit_or_prepay',['200','0','-200']],
  ['Накопления без дохода: начальная сумма 100500 рублей; ежемесячные расходы 40000 рублей.','cash_runway',['10050000','4000000','2','2050000']],
  ['Повышение аренды: начальная сумма 1000 рублей; ежемесячные доходы 3000 рублей; ежемесячные расходы 2500 рублей; прежняя аренда 1000 рублей; новая аренда 1200 рублей; срок 2 месяца.','rent_increase',['270000','-20000','200000','160000']],
 ] as const;
 for(const [index,[question,kind,values]] of cases.entries()){
  const h=journal(),reply=await executeNextTurn(new PrototypeSession(scope),environment(9970+index,question),()=>{throw Error('Unexpected model');},h.value,async()=>{},async()=>{throw Error('Unexpected read');});
  assert.equal(reply.result.understandingCalls,0);
  assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));
  const calculation=reply.answer.calculation;
  assert.equal(calculation?.kind,kind);
  assert.deepEqual(calculation&&'metrics'in calculation?calculation.metrics.map(metric=>metric.value):null,values);
  assert.equal(h.counts.reserves,0);
 }
});
test('deposit capitalization, cash plan edits and recurring-payment questions execute without model calls',async()=>{
 const model=()=>{throw Error('Unexpected model dispatch');};
 const sessions={deposit:new PrototypeSession(scope),cash:new PrototypeSession(scope),recurring:new PrototypeSession(scope)};
 const check=async(n:number,chain:keyof typeof sessions,question:string,expected:Record<string,string|number|boolean>,status:'completed'|'explanation'='completed')=>{
  const c={id:String(n),chain,question,expected,status,block:'plans',requiresModel:false};
  const h=journal();
  const result=await runDeliveryTurn(c,sessions[chain],environment(n,question),model,h.value,async()=>{},'replay_only');
  assert.equal(result.matches,true,JSON.stringify({question,answer:result.answer,expected}));
  assert.equal(h.counts.reserves,0);
 };
 await check(9900,'deposit','Вклад 1000 рублей под 12% на 2 месяца с капитализацией.',{'answer.calculation.interestMinor':'2010'});
 await check(9901,'deposit','А если пополнять вклад по 100 рублей в конце каждого месяца?',{'answer.calculation.interestMinor':'2110','answer.calculation.endingMinor':'122110'});
 await check(9902,'deposit','Сравни проценты с капитализацией и без неё.',{
  'answer.report.sections.0.label':'С капитализацией','answer.report.sections.0.calculation.interestMinor':'2110',
  'answer.report.sections.1.label':'Без капитализации','answer.report.sections.1.calculation.interestMinor':'2100',
 });
 await check(9903,'cash','Кассовый план: начальная сумма 1000 рублей; начиная с 2025-10-01; по дату 2025-10-10; события 2025-10-03 расход 1500 рублей / 2025-10-05 доход 2000 рублей.',{
  'answer.calculation.metrics.2.value':'50000','answer.calculation.metrics.3.value':'150000',
 });
 await check(9904,'cash','Сколько нужно держать на счёте с учётом ближайших обязательств?',{'answer.calculation.metrics.3.value':'150000'});
 await check(9905,'cash','Отмени в расчёте расход 1500 рублей на 2025-10-03.',{
  'answer.calculation.input.events.length':1,'answer.calculation.metrics.0.value':'300000','answer.calculation.metrics.3.value':'0',
 });
 await check(9906,'recurring','Сколько стоят регулярные платежи в месяц и в год?',{'answer.query.options.purpose':'recurring','answer.analysis.recurring.length':0});
 await check(9907,'recurring','Что можно понять о подписке, если списание было только один раз?',{},'explanation');
 await check(9908,'recurring','Какие регулярные платежи подорожали?',{'answer.query.options.purpose':'recurring','answer.analysis.recurring.length':0});
 await check(9909,'recurring','Когда ожидается следующий регулярный платёж?',{'answer.query.options.purpose':'recurring','answer.analysis.recurring.length':0});
 await check(9910,'deposit','Почему рекламная ставка отличается от моего фактического дохода?',{},'explanation');
 await check(9911,'cash','Какая часть моих выводов зависит от неизвестного остатка на счёте?',{},'explanation');
 await check(9912,'cash','Объясни простыми словами разницу между категорией и типом операции.',{},'explanation');
});
test('catalogue A05–A13 fixes the six paid failures locally and replays the three verified model turns',async()=>{
 const calculate=(calculator:string,edits:Array<[string,unknown,string]>)=>({action:'calculate',
  parameters:{calculator,edits:edits.map(([field,value,quote])=>({field,op:'set',value,quote}))}});
 const frames:Record<string,unknown>={
  'catalogue-goal-contribution':calculate('savings_goal',[
   ['targetRubles','15000','15000 рублей'],['months',6,'6 месяцев'],['initialRubles','3000','3000 рублей'],['annualRatePercent','0','0% годовых'],
  ]),
  'catalogue-car-terms':calculate('secured_loan',[
   ['priceRubles','120000','120000 рублей'],['downPaymentRubles','20000','20000 рублей'],['annualRatePercent','0','0% годовых'],
   ['months',10,'10 месяцев'],['upfrontFeesRubles','2000','2000 рублей'],['monthlyInsuranceRubles','50','50 рублей'],
  ]),
  'catalogue-card-statement':calculate('card_grace',[
   ['statementRubles','17000','17000 рублей'],['alreadyPaidRubles','5000','5000 рублей'],['graceThrough','2025-10-05','2025-10-05'],['asOf','2025-10-08','2025-10-08'],
  ]),
 };
 const suite=createPilotSuite('catalogue',catalog);
 assert.equal(catalogueSignature,'af048f6dfaf9aea047e9ed8e683959e5ac21db9b87e05ade11d0355e4515ab52');
 assert.equal(suite.caseSignature,catalogueSignature);
 assert.equal(suite.limitRub,'5');
 assert.equal(new Set(catalogueCases.map(c=>c.id)).size,catalogueCases.length);
 const reviewed=catalogueCases.filter(c=>c.requiresModel);
 assert.deepEqual(reviewed.map(c=>c.block),['A09','A11','A13']);
 assert.deepEqual(reviewed.map(c=>c.id).sort(),Object.keys(frames).sort());
 const ids=catalogueCases.map((_,i)=>id(9850+i));
 const plan=cataloguePilotPlan(ids,true);
 assert.ok(plan.every(entry=>entry.dispatch==='replay_only'));
 assert.deepEqual(cataloguePilotPlan(ids,true),plan);
 assert.deepEqual(plan.filter(entry=>entry.requestId!==ids[entry.index]).map(entry=>entry.scenario.id),[
  'catalogue-compare-months','catalogue-proof','catalogue-cut-taxi','catalogue-budget-pace','catalogue-rate-followup','catalogue-prepay-once',
 ]);
 const sessions=new Map<string,PrototypeSession>();
 for(const {index:i,scenario:c,requestId} of plan){
  const h=journal(),session=sessions.get(c.chain)??new PrototypeSession(scope);
  sessions.set(c.chain,session);
  const prior=session.snapshot(),env={...environment(9850+i,c.question),requestId,date:'2026-11-25'};
  if(c.id==='catalogue-rate-followup')assert.equal(localLoanIntent(c.question.replace('Первые 12','Первые 11'),prior),null);
  if(c.id==='catalogue-prepay-once')assert.equal(localLoanIntent(c.question.replace('Прежний обычный платёж сохрани.','Прежний обычный платёж сохрани, но начисли комиссию.'),prior),null);
  if(c.id==='catalogue-cut-taxi')assert.equal(localAnalysisIntent(c.question.replace('25%','125%'),prior,env.date),null);
  const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(call,before){
   assert.ok(c.requiresModel,c.id);await before();
   const value=call.phase==='understand'?{relevance:'financial',intent:{version:intentVersion,binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},...frames[c.id] as object}}:
    {version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};
   assertClosedSchema(value,call.schema);
   assert.ok(!JSON.stringify(call.input).includes(scope.ownerId));
   return {value,usage:fakeUsage};
  }};
  const result=await runDeliveryTurn(c,session,env,()=>model,h.value,async()=>{},c.requiresModel?'allow':'replay_only');
  assert.equal(result.matches,true,c.id+' '+JSON.stringify(result.answer.notice??result.answer.analysis??result.answer.calculation??result.answer.report??result.answer.text));
  assert.equal(h.counts.reserves,c.requiresModel?2:0,c.id);
  const replay=await runDeliveryTurn(c,PrototypeSession.fromTrustedCheckpoint(scope,prior),env,()=>model,h.value,async()=>{},'replay_only');
  assert.ok(replay.matches,c.id);assert.deepEqual(replay.answer,result.answer,c.id);
  assert.equal(h.counts.reserves,c.requiresModel?2:0,c.id);
 }
});
test('remaining catalogue cases: equal elapsed days, budget fact and a mid-loan rate change run without dispatch',async()=>{
 const session=new PrototypeSession(scope),model=()=>{throw new Error('Unexpected model dispatch');};
 const run=async(index:number,question:string,expected:Record<string,string|number|boolean>,date='2025-10-10')=>{
  const receipt=journal();
  const c={id:'catalogue-'+index,chain:'catalogue',block:'regression',question,expected,requiresModel:false,status:'completed' as const};
  const result=await runDeliveryTurn(c,session,{...environment(index,question),date},model,receipt.value,async()=>{},'replay_only');
  assert.equal(result.matches,true,JSON.stringify({question,answer:result.answer,expected}));
  assert.equal(receipt.counts.reserves,0);
 };
 const comparison='Сравни этот неполный месяц с таким же числом дней прошлого месяца.';
 await run(9810,comparison,{'answer.result.filter.through':'2025-10-10','answer.result.comparisonFilter.through':'2025-09-10','answer.analysis.value':'15000','answer.analysis.comparison.previousValue':'10000'});
 await run(9811,comparison.replace('Сравни','Сравни расходы за'),{'answer.result.filter.through':'2025-03-28','answer.result.comparisonFilter.through':'2025-02-28'},'2025-03-31');
 await run(9817,'Покажи расходы по категории «Продукты» за октябрь 2025.',{'answer.analysis.value':'15000'});
 await run(9818,comparison,{'answer.query.filter.categoryIds.0':catalog.categories[0]!.id,'answer.analysis.comparison.previousValue':'10000'});
 await run(9812,'Сравни план бюджета с фактом и объясни отклонения.',{
  'answer.report.sections.0.budgets.items.0.basis':'net','answer.report.sections.0.budgets.items.0.summary.grossExpensesMinor':'16800',
  'answer.report.sections.0.budgets.items.0.indicator.remainingMinor':'14200',
 });
 await run(9813,'Какие бюджеты превышены и почему?',{'answer.report.sections.0.budgets.view':'exceeded','answer.report.sections.0.budgets.items.length':0});
 await run(9814,'Кредит 24000 рублей под 0% на 24 месяца, аннуитетный.',{'answer.calculation.kind':'loan'});
 await run(9815,'Пересчитай, если ставка изменится с тринадцатого месяца на 12% годовых.',{
  'answer.calculation.input.annualRatePercent':'0','answer.calculation.rows.11.interestMinor':'0',
  'answer.calculation.rows.12.annualRateBps':1200,'answer.calculation.rows.12.interestMinor':'12000',
  'answer.calculation.rows.23.closingMinor':'0',
 });
 const state=session.snapshot();
 assert.equal(localLoanIntent('А если ставка с тринадцатого месяца?',state),null);
 assert.equal(localLoanIntent('Если ставка изменится с 12-го месяца на 9%, а страховка вырастет.',state),null);
});
test('free-form matched-month comparisons keep their filters and reject a different baseline',()=>{
 const question='Сравни расходы за этот неполный месяц с таким же числом дней прошлого месяца только по категории «Продукты».';
 const env={...environment(9816,question),date:'2025-10-10'};
 const state=emptyState(scope);
 assert.equal(localReportIntent(env,state),null);
 const raw={version:intentVersion,action:'read',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:{
  metric:'expenses',grouping:'none',comparison:'custom',conditions:[
   {field:'period',op:'set',expression:'этот неполный месяц'},
   {field:'categories',op:'set',expression:'Продукты'},
  ],options:{},
 }} as const;
 const intent=parseUnderstanding({relevance:'financial',intent:raw},state,question).intent!;
 const result=prepareTask(state,env,intent);
 assert.ok(result.status==='ready'&&result.task.kind==='read');
 const {filter,options}=result.task.node.query;
 assert.deepEqual(filter.categoryIds,[catalog.categories[0]!.id]);
 assert.equal(filter.through,'2025-10-10');
 assert.deepEqual(options?.comparisonPeriod,{from:'2025-09-01',through:'2025-09-10'});
 const bad=parseUnderstanding({relevance:'financial',intent:{...raw,parameters:{...raw.parameters,options:{comparisonPeriod:{from:'2025-09-01',through:'2025-09-30'}}}}},state,question).intent!;
 assert.throws(()=>prepareTask(state,env,bad),/TASK_COMPARISON_PERIOD_MISMATCH/);
});
test('delivery suite verifies every synthetic result with zero paid calls and can replay the model paths',async()=>{
 const response=(action:string,parameters:unknown)=>({version:intentVersion,action,binding:{mode:'new'},parameters,presentation:{format:'auto',detail:'normal'}});
 const reads=['expenses','refunds'].map((metric,i)=>({key:'part'+(i+1),after:[],bindings:[],intent:response('read',
  {metric,grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'октябрь 2025'}],options:{}})}));
 const frames:Record<string,unknown>={
  'delivery-reviewed-report':{relevance:'financial',intent:response('report',{steps:reads})},
  'delivery-reviewed-card':{relevance:'financial',intent:response('calculate',{calculator:'card_grace',edits:[
   ['statementRubles','30000','30000 рублей'],['alreadyPaidRubles','10000','10000 рублей'],['graceThrough','2025-10-31','2025-10-31'],['asOf','2025-10-26','2025-10-26'],
  ].map(([field,value,quote])=>({field,op:'set',value,quote}))})},
  'delivery-off-topic':{relevance:'unrelated',intent:null},
 };
 assert.equal(deliverySignature,'598167bdcdf79b772bb9926f0e70c3003cda0b0f05907ec958c6061fc8b749a6');
 const ids=deliveryCases.map((_,index)=>id(9400+index));
 const plan=deliveryPilotPlan(ids,true);
 assert.deepEqual(deliveryPilotPlan(ids,true),plan);
 assert.ok(plan.every(entry=>entry.dispatch==='replay_only'));
 assert.deepEqual(plan.filter(entry=>entry.requestId!==ids[entry.index]).map(entry=>entry.scenario.id),
  ['delivery-reviewed-report','delivery-reviewed-card']);
 assert.deepEqual(deliveryPilotPlan(ids,false).filter(entry=>entry.dispatch==='allow').map(entry=>entry.scenario.id),['delivery-off-topic']);
 const dialogs=new Map<string,PrototypeSession>(),failures:string[]=[];
 for(const {scenario:c,index,requestId} of plan){
  const e={...environment(9400+index,c.question),requestId},h=journal(),session=dialogs.get(c.chain)??new PrototypeSession(scope);
  dialogs.set(c.chain,session);
  const previous=session.snapshot(),model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(call,before){
   assert.ok(c.requiresModel,c.id);await before();
   const value=call.phase==='understand'?frames[c.id]:{version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};
   assertClosedSchema(value,call.schema);assert.ok(!JSON.stringify(call.input).includes(scope.ownerId));
   return {value,usage:fakeUsage};
  }};
  const run=(session:PrototypeSession,dispatch:'allow'|'replay_only')=>runDeliveryTurn(c,session,e,()=>model,h.value,async()=>{},dispatch);
  const measured=await run(session,c.requiresModel?'allow':'replay_only');
  if(!measured.matches)failures.push(c.id+' '+JSON.stringify({result:measured.result.status,code:measured.answer.notice?.code,
   resultValues:measured.answer.calculation&&'metrics'in measured.answer.calculation?measured.answer.calculation.metrics:measured.answer.analysis?.value,sectionValues:measured.answer.report?.sections.map(s=>s.answer?.analysis?.value)}));
  const replay=await run(PrototypeSession.fromTrustedCheckpoint(scope,previous),'replay_only');
  assert.deepEqual(replay.answer,measured.answer,c.id);
  assert.equal(h.counts.reserves,c.requiresModel?2:0,c.id);
 }
 // Simple wording runs locally. The original, reviewed paths remain available
 // when a message contains a construction the local grammar does not cover.
 for(const [index,id] of ['delivery-reviewed-report','delivery-reviewed-card'].entries()){
  const baseline=deliveryCases.find(c=>c.id===id)!;
  const c={...baseline,question:'Пожалуйста, помоги разобраться. '+baseline.question,requiresModel:true};
  const e=environment(9500+index,c.question),h=journal();
  const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(call,before){
   await before();
   const value=call.phase==='understand'?frames[id]:{version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};
   // Exercise the emitted provider schema. The production parser independently checks
   // the report envelope and each child. Never use a fixture depth limit as a transport failure.
   const validate=new Ajv2020({strictTypes:false,ownProperties:true}).compile(call.schema as object);
   assert.ok(validate(value),JSON.stringify(validate.errors));
   if(call.phase==='understand'&&id==='delivery-reviewed-report'){
    const bad=structuredClone(value) as typeof frames;
    (bad.intent as {parameters:{steps:{intent:{parameters:Record<string,unknown>}}[]}}).parameters.steps[0]!.intent.parameters.unregistered=true;
    assert.equal(validate(bad),false,'unregistered nested report fields stay invalid');
   }
   return {value,usage:fakeUsage};
  }};
  const checked=await runDeliveryTurn(c,new PrototypeSession(scope),e,()=>model,h.value,async()=>{},'allow');
  assert.equal(checked.matches,true,c.id+': '+JSON.stringify(checked.result));
  assert.equal(h.counts.reserves,2);
 }
 assert.deepEqual(failures,[]);
});
test('local report and credit card grammars keep amounts, separate periods and unrecognized conditions',async()=>{
 const state=new PrototypeSession(scope).snapshot();
 const expenses=environment(9600,'Покажи расходы до возвратов за сентябрь 2025 и отдельно возвраты за октябрь 2025.');
 const report=localReportIntent(expenses,state);
 if(report?.action!=='report')assert.fail();
 assert.deepEqual(report.parameters.steps.map(step=>step.intent.action==='read'&&[step.intent.parameters.metric,step.intent.parameters.conditions[0]]),
  [['gross_expenses',{field:'period',op:'set',expression:'за сентябрь 2025'}],['refunds',{field:'period',op:'set',expression:'за октябрь 2025'}]]);
 assert.equal(localReportIntent({...expenses,question:expenses.question.replace('сентябрь 2025','сентябрь 2025 без такси')},state),null);
 const q='По выписке по условиям льготного периода кредитной карты нужно внести 12 345,67 рубля. Банк уже учёл 1 000,12 рубля. Окончание льготного периода — 2026-12-31. Покажи остаток и срок на дату 2026-12-30.';
 const card=localCalculatorIntent(q,state);
 if(card?.action!=='calculate'||card.parameters.calculator!=='card_grace')assert.fail();
 assert.deepEqual(card.parameters.edits.map(edit=>edit.op==='set'?edit.value:null),['12345.67','1000.12','2026-12-31','2026-12-30']);
 for(const message of [q+' И рассчитай проценты после окончания.',q.replace('Банк уже учёл','Банк ещё не учёл'),q.replace('2026-12-31','2026-11-31')]){
  assert.equal(localCalculatorIntent(message,state),null);
 }
});
test('all nine credit pilot turns pass with zero dispatch and the original paid receipts remain addressable',async()=>{
 const suite=createPilotSuite('loans',catalog);
 assert.equal(suite.cases.length,9);
 assert.equal(suite.limitRub,'5');
 assert.equal(loansPilotSignature,'54c9448e74e5fb6d63d0e3e05c873ec68cde841df8c442fa524fd4f9099f3c7e');
 const ids=loansPilotCases.map((_,i)=>id(8800+i)),plan=loansPilotPlan(ids);
 assert.deepEqual(loansPilotPlan(ids),plan);
 assert.deepEqual(plan.filter(entry=>entry.requestId!==ids[entry.index]).map(entry=>entry.scenario.id),
  ['prepay-free-form','refinance-free-form']);
 const sessions=new Map<string,PrototypeSession>();
 for(const {scenario:c,index,requestId,dispatch} of plan){
  const session=sessions.get(c.chain)??new PrototypeSession(scope);
  sessions.set(c.chain,session);
  assert.equal(dispatch,'replay_only');
  const env={...environment(8800+index,c.question),requestId},checkpoint=session.snapshot(),h=journal();
  const checked=await runConnectedTurn(c,session,env,()=>{throw Error('Unexpected model');},h.value,async()=>{},dispatch);
  assert.equal(checked.matches,true,c.id+': '+JSON.stringify(checked.result));
  assert.equal(h.counts.reserves,0,c.id);
  if(c.comparison){
   for(const extra of [' И замени ставку на 8%.',' Без второго досрочного взноса.']){
    assert.equal(localLoanIntent(c.question+extra,checkpoint),null);
   }
   assert.equal(localLoanIntent(c.question,{...checkpoint,active:checkpoint.history[0]!.handle}),null);
  }
 }
});
test('natural loan and refinance calculations preserve explicit terms and reject unsupported conditions on the local path',()=>{
 const state=new PrototypeSession(scope).snapshot();
 const q='Кредит 12000 рублей под 0% на 4 месяца. Платёж аннуитетный. После ежемесячного платежа в 1-м месяце досрочно внесу 1 500,50 рубля. После обычного платежа в третьем месяце внесу досрочно 500 рублей. Снизь ежемесячный платёж, срок оставь прежним.';
 const refi='На текущем кредите осталось 12 тыс. рублей на три месяца под 12% годовых. Новый кредит на ту же сумму на 4 месяца под 0%. За оформление заплачу 50,25 рубля единовременно. Выгодно ли рефинансирование?';
 const loan=localCalculatorIntent(q,state);
 assert.ok(loan?.action==='calculate'&&loan.parameters.calculator==='loan');
 const edits=loan.parameters.edits;
 assert.deepEqual(edits.find(edit=>edit.field==='prepayments'),{field:'prepayments',op:'set',quote:q,value:[
  {month:1,amountRubles:'1500.50',strategy:'reduce_payment'},{month:3,amountRubles:'500',strategy:'reduce_payment'},
 ]});
 const numbers=localCalculatorIntent(refi,state);
 assert.ok(numbers?.action==='calculate'&&numbers.parameters.calculator==='refinance');
 assert.equal(numbers.parameters.edits.find(edit=>edit.field==='upfrontFeesRubles'&&edit.op==='set')?.value,'50.25');
 for(const bad of [
  q.replace('После ежемесячного платежа','До ежемесячного платежа'),
  q.replace('в третьем месяце','в первом месяце'),
  q.replace('в третьем месяце','в следующем месяце'),
  q.replace('Снизь ежемесячный платёж, срок оставь прежним','Хочу закрыть кредит раньше, сохрани основную часть обычного платежа'),
  q+' И прибавь 250 рублей к ежемесячному платежу.',
  refi.replace('на ту же сумму','на остаток за вычетом комиссии'),
  refi.replace('рубля единовременно','рубля каждый месяц'),
  refi.replace('За оформление заплачу 50,25 рубля единовременно. ',''),
 ]){
  assert.equal(localCalculatorIntent(bad,state),null,bad);
 }
});
test('the savings live suite checks exact amounts and sends only the free-form goal change to the model',async()=>{
 const suite=createPilotSuite('savings',catalog);
 assert.equal(suite.limitRub,'5');
 assert.equal(suite.cases.length,7);
 const journals=savingsPilotCases.map(()=>journal());
 for(const replay of [false,true]){
  const sessions=new Map<string,PrototypeSession>();
  let paidCalls=0;
  for(const [i,c] of savingsPilotCases.entries()){
   const session=sessions.get(c.chain)??new PrototypeSession(scope);
   sessions.set(c.chain,session);
   const common={version:intentVersion,presentation:{format:'auto',detail:'normal'}};
   const intent={...common,action:'calculate',binding:{mode:'continue',conditions:'pin'},parameters:{
     calculator:c.example?.input.kind,edits:[{field:'months',op:'set',value:4,quote:'четыре месяца'}],
    }};
   const receipt=journals[i]!;
   const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(call,before){
    assert.equal(replay,false);
    assert.equal(c.requiresModel,true,c.id);
    assert.equal(JSON.stringify(call.input).includes('1425120'),false);
    await before();
    paidCalls++;
    const value=call.phase==='understand'?{relevance:'financial',intent}:{version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};
    assertClosedSchema(value,call.schema);return {value,usage:fakeUsage};
   }};
   const env=environment(8500+i,c.question);
   if(c.comparison){
    const wrong={...c,comparison:{...c.comparison,winnerIndexes:[0]}};
    const prior=PrototypeSession.fromTrustedCheckpoint(scope,session.snapshot());
    const checked=await runConnectedTurn(wrong,prior,env,()=>model,receipt.value,async()=>{},replay?'replay_only':'allow');
    assert.equal(checked.matches,false);
   }
   const checked=await runConnectedTurn(c,session,env,()=>model,receipt.value,async()=>{},replay?'replay_only':'allow');
   assert.equal(checked.matches,true,c.id+': '+JSON.stringify(checked.result));
   assert.equal(receipt.counts.reserves,c.requiresModel?2:0,c.id);
   if(c.comparison){
    const question='Сравни последние два вклада';
    const repeated=await runConnectedTurn({...c,question,requiresModel:false},session,environment(8590,question),
     ()=>{throw Error('Unexpected model for an explicit comparison');},journal().value,async()=>{},'replay_only');
    assert.equal(repeated.matches,true);
   }
  }
  assert.equal(paidCalls,replay?0:2);
 }
});
test('the paid Staging interest reply is reused and only the missing deposit review is billed',async()=>{
 const session=new PrototypeSession(scope),auth=async()=>{};
 const noModel=()=>{throw Error('Unexpected model');};
 for(const [i,c] of savingsPilotCases.slice(0,2).entries()){
  assert.equal((await runConnectedTurn(c,session,environment(8540+i,c.question),noModel,journal().value,auth,'replay_only')).matches,true);
 }
 const c={...savingsPilotCases[2]!,requiresModel:true},env=environment(8542,c.question),checkpoint=session.snapshot();
 const prior=():PrototypeSession=>PrototypeSession.fromTrustedCheckpoint(scope,checkpoint);
 const input:ProviderInput={version:workflowPrototypeVersion,question:env.question,date:env.date,context:taskProjection(checkpoint)};
 const received={relevance:'financial',intent:{version:intentVersion,action:'compare',binding:{mode:'new'},
  parameters:{scenarios:['t1','t2'],criterion:'interest',objective:'max'},presentation:{format:'auto',detail:'normal'}}};
 const saved=journal();
 const first={state:'received' as const,phase:'understand' as const,fingerprint:nextCallFingerprint(nextUnderstandingCall(input)),
  value:received,usage:{...fakeUsage,inputTokens:10162,outputTokens:478}};
 saved.value.receipt.calls.push(structuredClone(first));
 let sends=0;
 const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:12000,outputTokens:500},async complete(call,before){
  assert.equal(call.phase,'check_changes');
  assert.match(call.prompt,/сумму разницы вычислит калькулятор/u);
  const effect=(call.input as {effect:{kind:string;criterion:string;scenarios:string[]}}).effect;
  assert.equal(effect.kind,'deposit_comparison');
  assert.equal(effect.criterion,'interest');
  assert.deepEqual(effect.scenarios,['t1','t2']);
  await before();sends++;
  return {value:{version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]},usage:fakeUsage};
 }};
 const tooSmall={...model,bound:{...model.bound,inputTokens:1000}};
 const refused=await runConnectedTurn(c,prior(),env,()=>tooSmall,saved.value,auth,'replay_only');
 assert.equal('code'in refused.result&&refused.result.code,'ASSISTANT_MODEL_CHANGED');
 assert.equal(sends,0);assert.deepEqual(saved.counts,{reserves:0,settles:0});
 const missing=await runConnectedTurn(c,prior(),env,()=>model,saved.value,auth,'replay_only');
 assert.equal('code'in missing.result&&missing.result.code,'PILOT_REPLAY_MISSING');
 assert.equal(saved.counts.reserves,0);
 const run=async (dispatch:'allow'|'replay_only')=>{
  const checked=await runConnectedTurn(c,prior(),env,()=>model,saved.value,auth,dispatch);
  assert.equal(checked.matches,true);
  assert.equal(checked.replayed,true);
  assert.equal(checked.accepted,true);
 };
 await run('allow');
 await run('replay_only');
 assert.equal(sends,1);
 assert.equal(saved.counts.reserves,1);
 assert.equal(saved.counts.settles,1);
 assert.deepEqual(saved.value.receipt.calls[0],first);
});
test('resume recalculates the two optimized turns locally and preserves the old receipt IDs',()=>{
 const ids=savingsPilotCases.map((_,i)=>id(8550+i));
 const resume=savingsPilotPlan(ids,true,false);
 assert.equal(savingsPilotSignature,'465dc8521e893c1bbb601c578258c9e07995edcdd34b6c66fdc70fddf9278710');
 const comparison=resume.find(entry=>entry.scenario.id==='deposit-compare-saved')!;
 assert.ok(!ids.includes(comparison.requestId));
 assert.equal(comparison.requestId,savingsPilotPlan(ids,true,true)[2]?.requestId);
 assert.ok(resume.every(entry=>entry.dispatch==='replay_only'));
 assert.equal(resume.find(entry=>entry.scenario.id==='savings-keep-goal')?.requestId,ids[6]);
 assert.ok(!ids.includes(resume.find(entry=>entry.scenario.id==='deposit-keep-terms')!.requestId));
 assert.ok(savingsPilotPlan(ids,true,true).every(entry=>entry.dispatch==='replay_only'));
});
test('an unambiguous comparison of two just-shown deposits can rank in either direction; other scopes stay reviewed',async()=>{
 const session=new PrototypeSession(scope),auth=async()=>{};
 const noModel=()=>{throw Error('Unexpected model');};
 for(const [i,c] of savingsPilotCases.slice(0,2).entries()){
  assert.equal((await runConnectedTurn(c,session,environment(8570+i,c.question),noModel,journal().value,auth,'replay_only')).matches,true);
 }
 const comparison=savingsPilotCases[2]!;
 const checkpoint=session.snapshot();
 const min={...comparison,question:'В каком из этих двух вкладов будет меньше процентов и на сколько?',
  comparison:{...comparison.comparison!,winnerIndexes:[0]}};
 assert.equal((await runConnectedTurn(min,session,environment(8572,min.question),noModel,journal().value,auth,'replay_only')).matches,true);
 for(const question of [
  'Где начислится больше процентов за весь срок?',
  comparison.question+' Учти налог и комиссию.',
  'В каком из этих двух вкладов будет больше процентов за месяц?',
  'Возьми оба только что рассчитанных варианта вклада. Где начислится меньше процентов на тысячу рублей?',
 ]){
  assert.equal(localCalculatorIntent(question,checkpoint),null,question);
 }
 assert.equal(localCalculatorIntent(comparison.question,session.snapshot()),null,'A comparison result is not a calculated deposit');
 assert.equal(localCalculatorIntent(comparison.question,{...checkpoint,active:checkpoint.history[0]!.handle}),null);
});
test('the rejected deposit continuation is local while compound commands and missing context still reach review',async()=>{
 const source=savingsPilotCases[0]!,change=savingsPilotCases[1]!,session=new PrototypeSession(scope);
 const deny=()=>{throw Error('Unexpected model or finance read');};
 const begin=environment(8560,source.question),env=environment(8561,change.question);
 const execute=(active:PrototypeSession,e:typeof env,h:ReturnType<typeof journal>,getModel:()=>AssistantModel=deny)=>
  executeNextTurn(active,e,getModel,h.value,async()=>{},deny);
 assert.equal((await execute(session,begin,journal())).result.status,'completed');
 const checkpoint=session.snapshot();
 const fromCheckpoint=()=>PrototypeSession.fromTrustedCheckpoint(scope,checkpoint);
 // The actual Staging wire candidate chose a new task and supplied only capitalization.
 const badReply={relevance:'financial',intent:{version:intentVersion,action:'calculate',binding:{mode:'new'},
  parameters:{calculator:'deposit',edits:[{field:'capitalization',op:'set',value:true,quote:env.question.slice(env.question.indexOf('Пусть'))}]},
  presentation:{format:'auto',detail:'normal'}}};
 const rejected={version:nextReviewVersion,decision:'reject',conditions:[
  {quote:'Оставь тот же вклад.',covered:false},{quote:badReply.intent.parameters.edits[0]!.quote,covered:true},
 ]};
 const input:ProviderInput={version:workflowPrototypeVersion,question:env.question,date:env.date,context:taskProjection(checkpoint)};
 const recorded=journal();
 const reviewCall=nextReviewCall(input,parseUnderstanding(badReply,checkpoint,env.question),checkpoint,env);
 recorded.value.receipt.calls.push(
  {phase:'understand',fingerprint:nextCallFingerprint(nextUnderstandingCall(input)),state:'received',value:badReply,usage:fakeUsage},
  {phase:'check_changes',fingerprint:nextCallFingerprint(reviewCall),state:'received',value:rejected,usage:fakeUsage},
 );
 const oldReceipt=structuredClone(recorded.value.receipt);
 const failed=await execute(fromCheckpoint(),env,recorded,()=>({
  bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(){throw Error('No dispatch for receipt replay');},
 }));
 assert.equal(failed.result.status,'failed');
 assert.equal('code'in failed.result&&failed.result.code,'SEMANTIC_REVIEW_REJECTED');
 assert.deepEqual(recorded.value.receipt,oldReceipt);
 assert.equal(recorded.counts.reserves,0);
 const changed=await execute(session,env,journal());
 assert.equal(changed.result.understandingCalls,0);
 assert.equal(changed.answer.calculation?.kind,'deposit');
 if(changed.answer.calculation?.kind!=='deposit')assert.fail();
 assert.equal(changed.answer.calculation.endingMinor,'1425120');
 assert.deepEqual(changed.answer.calculation.input,change.example?.input);
 const off=await execute(session,environment(8562,'Возьми прежний депозит. Каждый месяц проценты не добавляются к вкладу.'),journal());
 assert.equal(off.result.understandingCalls,0);
 if(off.answer.calculation?.kind!=='deposit')assert.fail();
 assert.equal(off.answer.calculation.endingMinor,'1425000');
 for(const q of [
  change.question+' И замени срок на полгода.',
  change.question+' И сделай пополнение в начале месяца.',
  'Каждый месяц проценты не добавляются к вкладу и в следующем месяце тоже приносят проценты.',
  'Оставь прежний вклад.',
  'Проценты каждый месяц начисляются на остаток.',
  'Можно ли оставить вклад без капитализации?',
 ]){
  assert.equal(localCalculatorIntent(q,checkpoint),null,q);
 }
 assert.equal(localCalculatorIntent(change.question,new PrototypeSession(scope).snapshot()),null);
 const pending=new PrototypeSession(scope);
 assert.equal((await execute(pending,environment(8563,savingsPilotCases[3]!.question),journal())).result.status,'waiting');
 assert.equal(localCalculatorIntent(change.question,pending.snapshot()),null);
});
test('the ordinary calculator engine checks all fourteen numerical oracles and replays its actual route without reserving twice',async t=>{
 for(const [i,c]of calculatorExamples.entries())await t.test(c.id,async()=>{
  const h=journal(),e=environment(8000+i,'Разбери задачу со всеми её условиями. '+c.question);let calls=0;
  const reply={relevance:'financial',intent:{version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:c.input.kind,edits:Object.entries(c.input).filter(([field])=>field!=='kind').map(([field,value])=>({field,op:'set',value,quote:c.question}))},presentation:{format:'auto',detail:'normal'}}};
  const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(call,before){await before();calls++;
   for(const hidden of [scope.ownerId,scope.chatId,scope.generation,'numbers','expected','CalculatorExample'])assert.equal(JSON.stringify(call.input).includes(hidden),false,hidden);
   if(call.phase==='check_changes'&&['deposit','savings_goal','goal_term','savings_schedule'].includes(c.input.kind)){
    assert.equal((call.input as {effect:{contributionTiming:string}}).effect.contributionTiming,'end_of_month_after_interest');
   }
   const value=call.phase==='understand'?reply:{version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};assertClosedSchema(value,call.schema);return {value,usage:fakeUsage};}};
  const run=(session:PrototypeSession,replay=false)=>executeNextTurn(session,e,()=>model,h.value,async()=>{},async()=>{throw Error('No financial read');},replay?'replay_only':'allow');
  const result=await run(new PrototypeSession(scope));if(result.result.status!=='completed'||result.result.outcome.kind!=='calculation')throw Error(c.id+JSON.stringify(result));
  const calculation=result.result.outcome.result;assert.equal(exampleMatches(c,calculation),true,c.id);assert.deepEqual(result.answer.calculation,calculation);
  // Money oracles are in kopecks, not counts. The two term fields below are months;
  // the named deposit and real-return result fields have their own explicit units.
  for(const path of Object.keys(c.numbers)){
   const index=/^metrics\.(\d+)\.value$/u.exec(path)?.[1];if(index===undefined)continue;
   const isTerm=c.id==='loan-term'&&index==='0'||c.id==='goal-term'&&index==='2';
   assert.equal('metrics'in calculation&&calculation.metrics[Number(index)]?.unit,isTerm?'count':'money',c.id+':'+path);
  }
  const phases=h.value.receipt.calls.map(call=>call.phase);
  const firstCalls=['deposit','percentage','investment-change'].includes(c.id)?0:2;assert.equal(calls,firstCalls,c.id);
  assert.deepEqual(phases,firstCalls===0?[]:['understand','check_changes']);assert.deepEqual(h.counts,{reserves:firstCalls,settles:firstCalls});
  const replay=await run(new PrototypeSession(scope),true);assert.equal(replay.result.status,'completed');assert.deepEqual(replay.answer.calculation,result.answer.calculation);
  assert.equal(calls,firstCalls);assert.deepEqual(h.counts,{reserves:firstCalls,settles:firstCalls});
 });
});
test('whole deposit clauses handle zero contributions locally and leave additional conditions visible',()=>{
 const state=new PrototypeSession(scope).snapshot();
 const question='Посчитай вклад 75000 рублей под 10% годовых на 2 месяца с капитализацией и без ежемесячных пополнений.';
 const plan=localCalculatorIntent(question,state);
 const prepared=prepareTask(state,environment(7400,question),plan);
 if(prepared.status!=='ready'||prepared.task.kind!=='calculation'||prepared.task.input.kind!=='deposit')assert.fail('expected a deposit');
 assert.equal(prepared.task.input.monthlyAdditionRubles,'0');
 for(const added of [' в первом месяце',' и комиссией 500 рублей',' либо с пополнением 500 рублей']){
  assert.equal(localCalculatorIntent(question.slice(0,-1)+added+'.',state),null);
 }
});
test('complete help and definitions use no model, reserve or tool, preserve active state and still recheck access',async()=>{
 for(const [i,q]of ['Что ты умеешь?','А какие функции у тебя пока недоступны?','Что означает капитализация процентов?','Ты умеешь посчитать вклад с капитализацией?'].entries()){
  const h=journal(),session=new PrototypeSession(scope),before=session.snapshot();let guards=0;
  const r=await executeNextTurn(session,environment(8100+i,q),()=>{throw Error('No model');},h.value,async()=>{guards++;},async()=>{throw Error('No read');});
  assert.equal(r.result.status,'explanation');assert.equal(r.answer.mode,'ai');assert.equal(r.result.understandingCalls,0);assert.equal(h.counts.reserves,0);assert.equal(h.value.receipt.calls.length,0);assert.deepEqual(session.snapshot(),i===2?{...before,education:{concepts:['капитализация']}}:before);assert.equal(guards,1);
  if(i===2){
   const follow=await executeNextTurn(session,environment(8150,'Приведи пример'),()=>assert.fail('No model'),h.value,async()=>{},async()=>assert.fail('No read'));
   assert.equal(follow.result.status,'explanation');assert.match(follow.answer.text,/процент/iu);
   assert.deepEqual(session.snapshot(),{...before,education:{concepts:['капитализация']}});assert.deepEqual(h.counts,{reserves:0,settles:0});
  }
  await assert.rejects(executeNextTurn(session,environment(8200+i,q),()=>{throw Error('No model');},journal().value,async()=>{throw Error('ACCESS_REVOKED');},async()=>{throw Error('No read');}),/ACCESS_REVOKED/);
 }
});
test('help phrases with a concrete calculation, negation or compound request continue through the ordinary reviewer',async()=>{
 for(const [i,q]of ['Если умеешь, посчитай вклад 1000 рублей под 12% на год.','Объясни капитализацию и посчитай вклад.','Можешь считать кредиты и отправить деньги?'].entries()){
  const h=journal();let calls=0;
  const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(input,before){await before();calls++;return {value:input.phase==='understand'?{relevance:'ambiguous',intent:null}:{version:nextReviewVersion,decision:'reject',conditions:[{quote:q,covered:false}]},usage:fakeUsage};}};
  const r=await executeNextTurn(new PrototypeSession(scope),environment(8300+i,q),()=>model,h.value,async()=>{},async()=>{throw Error('No read');});
  assert.equal(calls,2);assert.equal(r.result.status,'failed');assert.equal('code'in r.result?r.result.code:null,'SEMANTIC_REVIEW_REJECTED');
 }
});
test('received legacy understanding keeps its exact schema/prompt/fingerprint; changed inputs cannot use that contract',()=>{
 const s=new PrototypeSession(scope),input={version:workflowPrototypeVersion as typeof workflowPrototypeVersion,question:'Расходы за октябрь 2025',date:'2026-11-29',context:taskProjection(s.snapshot())},legacy={phase:'understand' as const,prompt:understandingPrompt,input,schema:understandingSchema};
 const stored={phase:'understand' as const,state:'received' as const,usage:fakeUsage,fingerprint:nextCallFingerprint(legacy),value:{}};
 assert.deepEqual(nextUnderstandingCall(input,stored),legacy);assert.deepEqual(nextUnderstandingCall(input,{...stored,state:'unknown'}),legacy);
 const previous={...legacy,prompt:calculationUnderstandingPrompt,schema:calculationUnderstandingSchema};
 assert.deepEqual(nextUnderstandingCall(input,{...stored,fingerprint:nextCallFingerprint(previous)}),previous);
 const grouped={...legacy,prompt:groupedCalculationPrompt,schema:groupedCalculationSchema};
 assert.deepEqual(nextUnderstandingCall(input,{...stored,fingerprint:nextCallFingerprint(grouped)}),grouped);
 const pendingHandle='c1';
 const answer=(clarification:string)=>({relevance:'financial',intent:{version:intentVersion,action:'calculate',
  binding:{mode:'answer',clarification,option:null},parameters:{calculator:'deposit',edits:[]},presentation:{format:'auto',detail:'normal'}}});
 assert.throws(()=>assertClosedSchema(answer('clarify_capitalization'),nextUnderstandingCall(input).schema));
 const pendingInput={...input,context:{...input.context,pending:{handle:pendingHandle,kind:'calculation' as const,missing:['capitalization']}}};
 const pendingSchema=nextUnderstandingCall(pendingInput).schema;
 assert.doesNotThrow(()=>assertClosedSchema(answer(pendingHandle),pendingSchema));
 assert.throws(()=>assertClosedSchema(answer('other'),pendingSchema));
 assert.notEqual(nextCallFingerprint(nextUnderstandingCall({...input,question:input.question+' другое'},stored)),stored.fingerprint);
});
test('the exact new live-wave manifest passes the ordinary engine offline, including typo help and dependent clarifications',async()=>{
 const ids=connectedCases.map((_,i)=>id(8400+i));
 const plan=connectedCompletionPlan(ids);
 assert.equal(connectedCases.length,24);
 assert.equal(connectedSignature,'511de554c0c8fb56492d52aee7c676c822bc6bbea54349f59333c49db19bbb28');
 assert.equal(new Set(plan.map(entry=>entry.requestId)).size,24);
 assert.ok(plan.slice(0,15).every(entry=>entry.dispatch==='replay_only'));
 assert.deepEqual(plan.slice(15).map(entry=>entry.scenario.id),[
  'connected-tax-rules','connected-insurance','connected-savings-schedule',
  'connected-term-in-context','connected-deposit-zero','connected-reserve-months',
  'connected-reserve-expenses','connected-deposit-missing','connected-deposit-answer',
 ]);
 for(const attempt of connectedRetestCases(ids))assert.equal(plan.find(entry=>entry.index===attempt.index)?.requestId,attempt.id);
 const journals=new Map(plan.map(entry=>[entry.requestId,journal().value]));
 const repairPlan=connectedDepositRepairPlan(ids),repairs=connectedDepositRepairs(ids);
 assert.deepEqual(repairPlan.filter(entry=>entry.dispatch==='allow').map(entry=>entry.scenario.id),[
  'connected-deposit-zero','connected-deposit-missing',
 ]);
 assert.equal(repairPlan.at(-1)?.scenario.id,'connected-deposit-answer');
 assert.notEqual(repairPlan.at(-1)?.requestId,ids.at(-1));
 assert.equal(repairPlan.at(-1)?.dispatch,'replay_only');
 const run=async (mode:'initial'|'resume'|'repair')=>{
  const sessions=new Map<string,PrototypeSession>();
  let totalCalls=0;
  const ordered=mode==='repair'?repairPlan:mode==='resume'?plan:[...plan].sort((a,b)=>a.index-b.index);
  for(const {index:i,scenario:c,requestId,dispatch} of ordered){
   const session=sessions.get(c.chain)??new PrototypeSession(scope);sessions.set(c.chain,session);
   let binding:unknown={mode:'new'},edits:unknown[]=[];
   let calculator=c.example?.input.kind??'deposit';
   if(c.example)edits=Object.entries(c.example.input).filter(([k])=>k!=='kind').map(([field,value])=>({field,op:'set',value,quote:c.question}));
   if(c.id==='connected-deposit-zero'){binding={mode:'continue',conditions:'pin'};edits=[{field:'annualRatePercent',op:'set',value:'0',quote:'0%'}];}
   if(c.id==='connected-reserve-months'){binding={mode:'continue',conditions:'pin'};edits=[{field:'reserveMonths',op:'set',value:3,quote:'3 месяца'}];}
   if(c.id==='connected-reserve-expenses'){binding={mode:'continue',conditions:'pin'};edits=[{field:'monthlyExpensesRubles',op:'set',value:'30000',quote:'30000 рублей'}];}
   if(c.missing){edits=Object.entries(calculatorExamples[0]!.input).filter(([k])=>!['kind','capitalization'].includes(k)).map(([field,value])=>({field,op:'set',value,quote:c.question}));}
   if(c.id==='connected-deposit-answer'){binding={mode:'answer',clarification:session.snapshot().pending!.handle,option:null};edits=[{field:'capitalization',op:'set',value:false,quote:'Без капитализации'}];}
   const env={...environment(8400+i,c.question),requestId};
   const saved=journals.get(requestId)??journal().value;
   let expectedCalls=c.information||['connected-deposit','connected-percentage','connected-investment-change','connected-deposit-answer'].includes(c.id)?0:2;
   if(mode!=='initial'&&dispatch==='replay_only')expectedCalls=0;
   if(mode==='resume'&&dispatch==='allow'){
    saved.receipt.calls.splice(c.id==='connected-tax-rules'?1:0);
    if(c.id==='connected-tax-rules')expectedCalls=1;
   }
   if(mode==='repair'&&dispatch==='allow'){
    const attempt=repairs.find(entry=>entry.index===i);
    if(attempt){
     const old=journals.get(attempt.originalId)!;
     const state=session.snapshot();
     const input:ProviderInput={version:workflowPrototypeVersion,question:env.question,date:env.date,context:taskProjection(state)};
     const seed=structuredClone(old.receipt.calls[0]!);
     if(attempt.reviewOnly){
      const beforeChange=nextReviewCall(input,parseUnderstanding(seed.value,state,env.question),state,env);
      const oldPrompt=beforeChange.prompt.split('\nДля расчёта верни ровно объект')[0]!;
      old.receipt.calls[1]={...old.receipt.calls[1]!,fingerprint:nextCallFingerprint({...beforeChange,prompt:oldPrompt}),value:{result:'accept',evidence:[]}};
      saved.receipt.calls.push(seed);
      expectedCalls=1;
     }else{
      const oldValue=seed.value as {intent:{binding:unknown}};
      oldValue.intent.binding={mode:'answer',clarification:'clarify_capitalization',option:null};
      seed.fingerprint=nextCallFingerprint({phase:'understand',prompt:groupedCalculationPrompt,input,schema:groupedCalculationSchema});
      old.receipt.calls=[seed];
     }
     const oldEnv={...env,requestId:attempt.originalId};
     const checkpoint=PrototypeSession.fromTrustedCheckpoint(scope,state);
     await verifyConnectedRetest(c,attempt.expectedFailure,checkpoint,oldEnv,()=>({bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(){assert.fail('Paid retry during preflight');}}),old.receipt,async()=>{});
    }else saved.receipt.calls.length=0;
   }
   let calls=0;
   const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(call,before){await before();calls++;const value=call.phase==='understand'?{relevance:'financial',intent:{version:intentVersion,action:'calculate',binding,parameters:{calculator,edits},presentation:{format:'auto',detail:'normal'}}}:{version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};assertClosedSchema(value,call.schema);return {value,usage:fakeUsage};}};
   const r=await runConnectedTurn(c,session,env,()=>{assert.equal(!!c.information||c.id==='connected-deposit-answer',false);return model;},saved,async()=>{},mode==='initial'?'allow':dispatch);
   assert.equal(r.matches,true,c.id+': '+JSON.stringify(r.result));assert.equal(calls,expectedCalls,c.id);
   totalCalls+=calls;
  }
  return totalCalls;
 };
 assert.equal(await run('initial'),30);
 assert.equal(await run('resume'),13);
 assert.equal(await run('repair'),3);
});

test('a refused pilot reservation identifies the limit at either phase, without recording a reviewer verdict',async()=>{
 const c=connectedCases.find(c=>c.id==='connected-percentage')!;
 for(const blocked of [0,1]){
  const h=journal(),env=environment(9000+blocked,'Разбери способ расчёта. '+c.question);
  let sends=0;
  h.value.reserve=async index=>{if(index===blocked)throw Error('PILOT_RUN_COST_LIMIT');};
  const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(_call,before){
   await before();sends++;
   return {value:{relevance:'financial',intent:{version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:'percentage',edits:[
    {field:'percent',op:'set',value:'12.5',quote:'12,5%'},
    {field:'baseRubles',op:'set',value:'1000',quote:'1000 рублей'},
   ]},presentation:{format:'auto',detail:'normal'}}},usage:fakeUsage};
  }};
  const checked=await runConnectedTurn(c,new PrototypeSession(scope),env,()=>model,h.value,async()=>{});
  assert.equal(checked.result.status,'failed');
  assert.equal('code'in checked.result&&checked.result.code,'PILOT_RUN_COST_LIMIT');
  assert.equal(checked.accepted,undefined);
  assert.equal(checked.matches,false);
  assert.equal(sends,blocked);
  assert.equal(h.counts.settles,blocked);
  assert.equal(h.value.receipt.calls.length,blocked);
 }
});

test('compact calculator edits retain per-field constraints, including the rejected deposit and savings shapes',()=>{
 const actions=(schema:any)=>schema.anyOf[0].properties.intent.anyOf.find((b:any)=>b.properties.action.enum[0]==='calculate').properties.parameters.anyOf;
 const original=actions(calculationUnderstandingSchema),grouped=actions(groupedCalculationSchema);
 // Expand each grouped enum back into single-field branches. Every field,
 // operator, value restriction and quote requirement must survive exactly.
 for(const [index,branch] of grouped.entries()){
  const expand=(edits:any[])=>edits.flatMap(edit=>edit.properties.field.enum.map((name:string)=>{
   const single=structuredClone(edit);
   single.properties.field.enum=[name];
   return JSON.stringify(single);
  })).sort();
  assert.deepEqual(expand(branch.properties.edits.items.anyOf),expand(original[index].properties.edits.items.anyOf));
 }
 for(const [calculator,field,value] of [
  ['deposit','initialRubles','1000'],['deposit','months','2'],['savings_schedule','monthlyAdditionRubles','300'],
 ]){
  const branch=grouped.find((b:any)=>b.properties.calculator.enum[0]===calculator);
  assert.throws(()=>assertClosedSchema({calculator,edits:[{field,op:'set',value,quote:'синтетический пример'}]},branch));
 }
});

test('the live retest selects only four received failures, with repeatable new IDs and zero preflight calls',async()=>{
 const ids=connectedCases.map((_,i)=>id(9100+i));
 const attempts=connectedRetestCases(ids);
 assert.deepEqual(attempts,connectedRetestCases(ids));
 assert.deepEqual(attempts.map(a=>connectedCases[a.index]!.id),[
  'connected-deposit','connected-savings-goal','connected-goal-term','connected-refinance',
 ]);
 assert.equal(new Set([...ids,...attempts.map(a=>a.id)]).size,ids.length+4);
 for(const attempt of attempts){
  const scenario=connectedCases[attempt.index]!;
  const env={...environment(0,scenario.question),requestId:attempt.originalId};
  const session=new PrototypeSession(scope),state=session.snapshot();
  const input:ProviderInput={version:workflowPrototypeVersion,question:env.question,date:env.date,context:taskProjection(state)};
  const edits=(fields:Record<string,unknown>)=>Object.entries(fields).map(([field,value])=>({field,op:'set',value,quote:env.question}));
  const badParameters={
   'connected-deposit':{calculator:'deposit',edits:edits({initialRubles:'1000',months:'2'})},
   'connected-savings-goal':{calculator:'savings_schedule',edits:edits({targetRubles:'12000',months:12,annualRatePercent:'0'})},
   'connected-goal-term':{calculator:'savings_schedule',edits:edits({initialRubles:'100',monthlyAdditionRubles:'300'})},
   'connected-refinance':{scenarios:['current_refinance','new_refinance'],criterion:'interest',objective:'min'},
  };
  const value={relevance:'financial',intent:{version:intentVersion,action:scenario.id==='connected-refinance'?'compare':'calculate',binding:{mode:'new'},parameters:badParameters[scenario.id as keyof typeof badParameters],presentation:{format:'auto',detail:'normal'}}};
  const old={phase:'understand' as const,prompt:calculationUnderstandingPrompt,input,schema:calculationUnderstandingSchema};
  const {value:original}=journal();
  original.receipt.calls.push({phase:'understand',state:'received',usage:fakeUsage,fingerprint:nextCallFingerprint(old),value});
  if(scenario.id==='connected-savings-goal'){
   const review=nextReviewCall(input,parseUnderstanding(value,state,env.question),state,env);
   original.receipt.calls.push({phase:'check_changes',state:'received',usage:fakeUsage,fingerprint:nextCallFingerprint(review),value:{version:nextReviewVersion,decision:'reject',conditions:[{quote:'начальная сумма 0 рублей',covered:false}]}});
  }
  const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(){assert.fail('Preflight attempted model dispatch');}};
  await verifyConnectedRetest(scenario,attempt.expectedFailure,session,env,()=>model,original.receipt,async()=>{});
  assert.deepEqual(session.snapshot(),state);
  original.receipt.calls[0]!.state='unknown';
  await assert.rejects(verifyConnectedRetest(scenario,attempt.expectedFailure,new PrototypeSession(scope),env,()=>model,original.receipt,async()=>{}),/CONNECTED_RETEST_RECEIPT_INVALID/);
 }
});

test('only complete capitalization answers and verified simultaneous edits resolve a matching draft without model or private reads',async()=>{
 const deposit=calculatorExamples[0]!.input;
 const seedSession=new PrototypeSession(scope);
 const question='Вклад 1000 рублей под 12% годовых на 2 месяца, с пополнением 100 рублей в конце каждого месяца.';
 const initial=environment(9920,question);
 const edits=Object.entries(deposit).filter(([field])=>field!=='kind'&&field!=='capitalization')
  .map(([field,value])=>({field,value,op:'set',quote:question}));
 const journalSeed=journal();
 const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(input,before){
  await before();
  const value=input.phase==='understand'?
   {relevance:'financial',intent:{version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:'deposit',edits},presentation:{format:'auto',detail:'normal'}}}:
   {version:nextReviewVersion,decision:'accept',conditions:[{quote:question,covered:true}]};
  return {value,usage:fakeUsage};
 }};
 const noRead=async()=>assert.fail('Private read');
 const start=await executeNextTurn(seedSession,initial,()=>model,journalSeed.value,async()=>{},noRead);
 assert.equal(start.result.status,'waiting');
 const state=seedSession.snapshot();
 for(const [i,phrase] of [' С   капитализацией! ','Без капитализации.'].entries()){
  const session=PrototypeSession.fromTrustedCheckpoint(scope,state);
  const h=journal();
  let checks=0;
  const r=await executeNextTurn(session,environment(9921+i,phrase),()=>assert.fail('Model required'),h.value,async()=>{checks++;},noRead);
  assert.equal(r.localClarification,true);
  assert.equal(r.result.status,'completed');
  assert.equal(r.result.understandingCalls,0);
  assert.equal(checks,3);
  assert.equal(h.counts.reserves,0);
  assert.equal(h.value.receipt.calls.length,0);
  assert.equal(session.snapshot().pending,null);
  assert.equal(r.answer.calculation?.kind,'deposit');
  if(r.answer.calculation?.kind==='deposit')assert.equal(r.answer.calculation.input.capitalization,i===0);
 }
 const h=journal();
 const combined='Без капитализации, но на 3 года';
 const combinedEnv=environment(9930,combined),paired=PrototypeSession.fromTrustedCheckpoint(scope,state);
 const answerEdits=[{field:'capitalization',op:'set',value:false,quote:'Без капитализации'},{field:'months',op:'set',value:36,quote:'на 3 года'}];
 const candidate=(edits:unknown[])=>({version:intentVersion,action:'calculate',binding:{mode:'answer',clarification:state.pending!.handle,option:null},parameters:{calculator:'deposit',edits},presentation:{format:'auto',detail:'normal'}});
 for(const wrong of [answerEdits.slice(0,1),answerEdits.slice(1),[answerEdits[0],{...answerEdits[1],value:3}],[...answerEdits,{field:'principalRubles',op:'set',value:'36',quote:'3 года'}]]){
  assert.throws(()=>prepareTask(state,combinedEnv,candidate(wrong)),/TASK_CLARIFICATION_FIELD_CONFLICT/);
 }
 const pair=await executeNextTurn(paired,combinedEnv,()=>assert.fail('complete pair must be free'),h.value,async()=>{},noRead);
 assert.equal(pair.result.status,'completed',JSON.stringify(pair.result));assert.equal(pair.result.understandingCalls,0);
 assert.equal(pair.answer.calculation?.kind,'deposit');if(pair.answer.calculation?.kind!=='deposit')assert.fail();
 assert.deepEqual(pair.answer.calculation.input,{...deposit,months:36,capitalization:false});
 assert.equal(pair.answer.calculation.endingMinor,'559000');assert.equal(paired.snapshot().pending,null);
 let attempts=0; const stopModel=()=>{attempts++;throw Error('FALLBACK');};
 const waiting=()=>PrototypeSession.fromTrustedCheckpoint(scope,state);
 for(const [session,n,text] of [[waiting(),9923,'Без капитализации, но срок выберу позже'],[new PrototypeSession(scope),9924,'Без капитализации.']] as const){
  const before=session.snapshot(),priorAttempts=attempts;
  const rejected=await executeNextTurn(session,environment(n,text),stopModel,h.value,async()=>{},noRead);
  assert.equal(rejected.result.status,'failed');assert.equal('code'in rejected.result&&rejected.result.code,'PROVIDER_FAILED');
  assert.equal(attempts,priorAttempts+1);assert.deepEqual(session.snapshot(),before);assert.equal(rejected.answer.calculation,undefined);
 }
 const denied=await executeNextTurn(waiting(),environment(9925,'Без капитализации.'),stopModel,h.value,async()=>{throw Error('DENIED');},noRead);
 assert.equal(denied.result.status,'failed');
 assert.equal(h.value.receipt.calls.length,0);
});


test('full local deposit contract uses the shared executor, saves inputs, and recalculates without provider or ledger reads',async()=>{
 const q='Рассчитай досрочное закрытие вклада по дневной модели: начальная сумма 1 рубль; дата открытия 2025-01-01; дата окончания 2025-01-12; дата закрытия 2025-01-11; база дней ACT/365; округление при капитализации и выплате; ставки 2025-01-01: 36,5%; пополнения нет; снятия нет; капитализация нет; условие закрытия сохраняются начисленные проценты; уже выплаченные проценты 0 рублей; комиссии 0 рублей; налог 0 рублей';
 const no=()=>assert.fail('provider or ledger access');
 let session=new PrototypeSession(scope);
 const first=await executeNextTurn(session,environment(9810,q),no,journal().value,async()=>{},no);
 assert.equal(first.result.status,'completed');
 assert.equal(first.answer.calculation?.kind,'deposit_contract_daily');
 assert.equal(first.result.understandingCalls,0);
 assert.equal(session.snapshot().history.at(-1)?.kind,'calculation');
 session=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(session.snapshot())));
 const second=await executeNextTurn(session,environment(9811,'А если комиссия 0,01 рубля?'),no,journal().value,async()=>{},no);
 assert.equal(second.result.status,'completed');
 assert.equal(second.result.understandingCalls,0);
 assert.equal(second.answer.calculation?.kind,'deposit_contract_daily');
 assert.match(second.answer.text,/К выплате при закрытии: 1,00 ₽/u);
 const next=await executeNextTurn(session,environment(9812,'Без ИИ. '+q),no,journal().value,async()=>{},no);
 assert.equal(next.result.status,'completed');assert.equal(next.result.understandingCalls,0);
 assert.match(next.answer.text,/К выплате при закрытии: 1,01 ₽/u);
});


test('local incomplete labelled deposit opens a durable clarification instead of discarding known conditions',async()=>{
 const q='Рассчитай досрочное закрытие вклада по месячной модели: начальная сумма 100000 рублей; срок 6 месяцев; ставки 1: 12%; пополнения нет; капитализация нет; прошло 2 месяца; условие закрытия сохраняются начисленные проценты';
 const no=()=>assert.fail('provider or ledger access');
 const session=new PrototypeSession(scope);
 const first=await executeNextTurn(session,environment(9813,q),no,journal().value,async()=>{},no);
 assert.equal(first.result.status,'waiting');
 assert.equal(first.result.understandingCalls,0);
 const snapshot=session.snapshot();assert.equal(snapshot.pending?.draft.kind,'calculation');
 assert.deepEqual(taskProjection(snapshot).pending?.missing,['paidInterestRubles','feesRubles','taxRubles']);
 assert.match(first.answer.text,/комиссии/u);
});
