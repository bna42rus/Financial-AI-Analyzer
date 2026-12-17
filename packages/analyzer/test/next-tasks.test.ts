import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateWidget,parseWidget} from '../../finance-core/src/overview.ts';
import {emptyState,prepareTask,executeTask,finishTask,taskProjection} from '../src/next/tasks.ts';
import type {State,Environment,Prepared,Preparation} from '../src/next/tasks.ts';
import {intentVersion} from '../src/next/intent.ts';
import {localReportIntent,analyticalReadSpec} from '../src/next/local-report.ts';
import {explicitDependencyIntent} from '../src/next/explicit-dependencies.ts';
import {resolveStructuredEdits,localCalculatorIntent} from '../src/next/local-calculators.ts';
import {localLoanIntent} from '../src/next/local-loan.ts';
import {scalarContextIntent} from '../src/next/scalar-context.ts';
import {localReportRevision} from '../src/next/composition-revision.ts';
import {scenarioPlan,scenarioKey,scenarioRequest,savedScenarioInputs} from '../src/next/scenario-alternatives.ts';
import {compatibleCalculationPairs,compatibleSwitchRequest,compatibleSwitchPlan,localCompatibleSwitch,validatesCompatibleSwitch,fullSwitchEvidence} from '../src/next/compatible-calculation.ts';
import {calculatorCapabilities,calculateFinancial} from '../src/calculators.ts';
import {freshScenarioRequest,localFreshScenarioIntent,freshScenarioCandidate,scenarioCriteriaFromPhrase,freshScenarioSignal} from '../src/next/fresh-scenarios.ts';
import {compareScenarioResults,compareScenarioObjectives} from '../src/next/scenario-comparability.ts';

import {id,scope,account,food,taxi,catalog,rows} from './fixtures/next-finances.ts';
const envelope=(action:string,parameters:unknown,binding:unknown={mode:'new'},format='auto')=>({version:intentVersion,action,binding,parameters,presentation:{format,detail:'normal'}});
const keep={mode:'continue',conditions:'merge_ui'},pin={mode:'continue',conditions:'pin'};
const read=(metric:string|null='expenses',conditions:unknown[]=[],binding:unknown={mode:'new'},grouping:string|null=null)=>envelope('read',{metric,grouping,comparison:null,conditions,options:{}},binding);
const loan=(edits:unknown[],binding:unknown={mode:'new'},format='auto')=>envelope('calculate',{calculator:'loan',edits},binding,format);
const set=(field:string,value:unknown,quote:string)=>({field,op:'set',value,quote});
const initial=()=>loan([set('principalRubles','120000','120000'),set('annualRatePercent','12','12%'),set('months',12,'12 месяцев')]);
function harness(){
 let state=emptyState(scope),sequence=200,readCount=0,guardCount=0;
 const env:Environment={scope,requestId:id(sequence),question:'условия',date:'2026-11-25',global:{revision:0,filter:{accountIds:[account]},touched:{}},dataRevision:'r1',accessRevision:'a1',catalog};
 const services={async guard(){guardCount++;},async read(query:any){readCount++;return calculateWidget(parseWidget({id:id(900),name:'Учебная выборка',metrics:[query.metric],grouping:query.grouping,filter:query.filter,comparison:query.comparison==='custom'?{kind:'custom',...query.options?.comparisonPeriod}:{kind:query.comparison},chart:'table',topN:50}),rows,catalog,{},new Date(env.date+'T12:00:00Z'),'Europe/Moscow',true);}};
 return {env,services,get state(){return state;},get reads(){return readCount;},get guards(){return guardCount;},
  prepare(question:string,intent:unknown):Preparation{env.question=question;env.requestId=id(++sequence);const p=prepareTask(state,env,intent);state=p.state;return p;},
  finish(task:Prepared,outcome:any){const result=finishTask(state,env,task,outcome);state=result.state;return result;},
  async turn(question:string,intent:unknown){const p=this.prepare(question,intent);if(p.status!=='ready')return {preparation:p,outcome:null};const outcome=await executeTask(p.task,services);this.finish(p.task,outcome);return {preparation:p,outcome};}
 };
}
function ready(p:Preparation):Prepared{assert.equal(p.status,'ready');if(p.status!=='ready')throw Error(p.status);return p.task;}

test('a change during authorization cannot alter the prepared read or publish its result',async()=>{
 const h=harness();
 const p=structuredClone(ready(h.prepare('Расходы за октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'октябрь 2025'}]))));
 assert.equal(p.kind,'read');
 if(p.kind!=='read')throw Error('expected read');
 let authorized!:()=>void;
 const wait=new Promise<void>(resolve=>{authorized=resolve;});
 const work=executeTask(p,{
  guard:async()=>wait,
  read:async query=>{
   assert.deepEqual(query.filter.accountIds,[account]);
   assert.equal(query.filter.from,'2025-10-01');
   return h.services.read(query);
  },
 });
 p.node.query.filter.accountIds=[];
 p.node.query.filter.from='2025-09-01';
 authorized();
 await assert.rejects(work,/TASK_RESULT_KIND_MISMATCH/);
 assert.equal(h.reads,1);
 assert.equal(h.state.history.length,0);
});

test('expense chain preserves prior year, grouping and accounts; comparison rereads current data',async()=>{
 const h=harness();await h.turn('Расходы за октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'октябрь 2025'}]));
 await h.turn('А по категориям?',read(null,[],keep,'category'));
 await h.turn('А сентябрь?',read(null,[{field:'period',op:'set',expression:'сентябрь'}],keep));
 const task=h.state.history.at(-1)!;assert.equal(task.kind,'read');if(task.kind!=='read')return;
 assert.deepEqual(task.node.query.filter,{accountIds:[account],from:'2025-09-01',through:'2025-09-30'});assert.equal(task.node.query.grouping,'category');
 assert.equal(h.reads,3);h.env.dataRevision='r2';
 const result=await h.turn('Сравни эти месяцы. Где расходы выросли сильнее?',envelope('compare',{scenarios:['t3','t2'],criterion:'value',objective:'max'},keep));
 assert.equal(h.reads,4);assert.equal(result.outcome?.kind,'read');if(result.outcome?.kind!=='read')return;
 assert.equal(result.outcome.result.totals.expenses,'16800');assert.equal(result.outcome.result.previousTotals.expenses,'12000');
 const differences=result.outcome.result.points.map(p=>({label:p.label,delta:BigInt(p.values.expenses??'0')-BigInt(p.previous.expenses??'0')}));
 assert.equal(differences.sort((a,b)=>a.delta>b.delta?-1:1)[0]?.label,'Продукты');
 assert.equal(h.state.history.at(-1)?.dataRevision,'r2');
});
test('the explicit saved-report reference selects the last two reports and preserves the scope guard',async()=>{
 for(const category of [null,'Такси']){
  const h=harness();
  await h.turn('Расходы за октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'октябрь 2025'}]));
  await h.turn('Расходы за сентябрь 2025'+(category?' в категории «Такси»':''),read('expenses',[
   {field:'period',op:'set',expression:'сентябрь 2025'},...(category?[{field:'categories',op:'set',expression:category}]:[]),
  ]));
  const question='Сопоставьте последние два сохранённых отчёта';
  const plan=localReportIntent({...h.env,question},h.state);
  assert.equal(plan?.action,'compare');
  if(plan?.action!=='compare')assert.fail();
  assert.deepEqual(plan.parameters.scenarios,['t1','t2']);
  assert.equal(localReportIntent({...h.env,question:question+' по продуктам и такси'},h.state),null);
  if(category)assert.throws(()=>h.prepare(question,plan),/TASK_COMPARISON_SCOPE_MISMATCH/);
  else assert.equal(ready(h.prepare(question,plan)).kind,'read');
 }
});
test('explanation keeps pending loan; a short answer resumes exactly that clarification',async()=>{
 const h=harness();const first=await h.turn('120000 на 12 месяцев',loan([set('principalRubles','120000','120000'),set('months',12,'12 месяцев')]));
 assert.equal(first.preparation.status,'waiting');assert.equal(h.state.history.length,0);const before=structuredClone(h.state);
 await h.turn('Что такое ставка?',envelope('explain',{subject:{kind:'concept',question:'Что такое ставка?'}},keep));assert.deepEqual(h.state,before);
 const result=await h.turn('12%',loan([set('annualRatePercent','12','12%')],{mode:'answer',clarification:h.state.pending!.handle,option:null}));
 assert.equal(result.outcome?.kind,'loan');if(result.outcome?.kind!=='loan')return;
 assert.equal(result.outcome.results.length,2);assert.equal(result.outcome.results[1]?.interestMinor,'780000');assert.equal(h.reads,0);
});
test('loan chain: explain, typo choice, switch, both at new rate, cheaper and complete payment chart',async()=>{
 const h=harness();await h.turn('120000, 12%, 12 месяцев',initial());
 const original=structuredClone(h.state);await h.turn('В чём разница и как узнать свой тип?',envelope('explain',{subject:{kind:'concept',question:'В чём разница и как узнать свой тип?'}},keep));assert.deepEqual(h.state,original);
 await h.turn('дифференцированный',loan([set('payment','differentiated','дифференцированный')],keep));
 await h.turn('а ануитентный',loan([set('payment','annuity','ануитентный')],keep));
 await h.turn('А 25% для обоих?',loan([set('annualRatePercent','25','25%'),{field:'payment',op:'clear'}],keep));
 const latest=h.state.history.at(-1)!;assert.equal(latest.kind,'loan');if(latest.kind!=='loan')return;
 assert.equal(latest.results.length,2);for(const r of latest.results){assert.equal(r.input.principalRubles,'120000');assert.equal(r.input.months,12);assert.equal(r.input.annualRatePercent,'25');}
 const comparison=await h.turn('Что выгоднее в итоге?',envelope('compare',{scenarios:[latest.handle+'_v1',latest.handle+'_v2'],criterion:'interest',objective:'min'},keep));
 assert.equal(comparison.outcome?.kind,'loan_comparison');if(comparison.outcome?.kind!=='loan_comparison')return;
 assert.deepEqual(comparison.outcome.winnerIndexes,[1]);assert.ok(BigInt(comparison.outcome.deltasFromFirstMinor[1]!)<0n);
 const chart=await h.turn('Покажи платежи вместе с основным долгом и процентами',loan([],pin,'chart'));
 assert.equal(chart.preparation.status,'ready');if(chart.preparation.status!=='ready'||chart.outcome?.kind!=='loan')return;
 assert.equal(chart.preparation.task.presentation.format,'chart');
 for(const r of chart.outcome.results){assert.equal(r.rows.length,12);for(const row of r.rows)assert.equal(BigInt(row.paymentMinor),BigInt(row.principalMinor)+BigInt(row.interestMinor));}
 assert.equal(h.reads,0);
});
test('UI fields merge individually; explicit message beats UI; pinned conditions remain pinned',async()=>{
 const h=harness();await h.turn('Октябрь 2025, Продукты',read('expenses',[{field:'period',op:'set',expression:'Октябрь 2025'},{field:'categories',op:'set',expression:'Продукты'}]));
 h.env.global={revision:1,filter:{from:'2026-11-01',through:'2026-11-25',accountIds:[account]},touched:{period:1}};
 await h.turn('С теми же условиями',read(null,[],pin));
 let t=h.state.history.at(-1)!;assert.equal(t.kind,'read');if(t.kind!=='read')return;
 assert.equal(t.node.query.filter.from,'2025-10-01');assert.deepEqual(t.node.query.filter.categoryIds,[food]);
 h.env.global={...h.env.global,revision:2,filter:{...h.env.global.filter,from:'2026-09-01',through:'2026-09-30'},touched:{period:2}};
 await h.turn('Но октябрь 2024',read(null,[{field:'period',op:'set',expression:'октябрь 2024'}],keep));
 t=h.state.history.at(-1)!;if(t.kind!=='read')return;assert.equal(t.node.query.filter.from,'2024-10-01');assert.deepEqual(t.node.query.filter.categoryIds,[food]);
});
test('touched UI returning to its old value still replaces an explicit historical condition',async()=>{
 const h=harness();h.env.global={revision:0,filter:{from:'2026-11-01',through:'2026-11-25'},touched:{}};
 await h.turn('Октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'Октябрь 2025'}]));
 h.env.global={...h.env.global,revision:2,touched:{period:2}};
 const p=h.prepare('По категориям',read(null,[],keep,'category')),t=ready(p);if(t.kind!=='read')return;
 assert.equal(t.node.query.filter.from,'2026-11-01');
});
test('new income task resets loan context; unrelated UI filters never enter a hypothetical loan',async()=>{
 const h=harness();h.env.global={revision:1,filter:{from:'2026-10-01',through:'2026-10-31',categoryIds:[taxi]},touched:{period:1,categories:1}};
 await h.turn('120000, 12%, 12 месяцев',initial());
 const loanTask=h.state.history[0]!;assert.equal(loanTask.kind,'loan');assert.ok(!JSON.stringify(loanTask).includes(taxi));
 const p=h.prepare('Новая тема, доходы за сентябрь 2025',read('income',[{field:'period',op:'set',expression:'сентябрь 2025'}]));const t=ready(p);
 assert.equal(t.kind,'read');if(t.kind!=='read')return;assert.equal(t.node.query.metric,'income');assert.equal(t.node.parent,null);assert.equal(t.node.query.filter.from,'2025-09-01');
});
test('missing metric preserves explicit period and grouping across clarification',async()=>{
 const h=harness();const p=h.prepare('Октябрь 2025 по категориям',read(null,[{field:'period',op:'set',expression:'Октябрь 2025'}],{mode:'new'},'category'));
 assert.equal(p.status,'waiting');const next=h.prepare('Расходы',read('expenses',[],{mode:'answer',clarification:h.state.pending!.handle,option:null}));
 const t=ready(next);if(t.kind!=='read')return;assert.equal(t.node.query.filter.from,'2025-10-01');assert.equal(t.node.query.grouping,'category');
});
test('unknown or duplicate entity and unsupported condition never disappear silently',()=>{
 const h=harness();h.env.catalog={...catalog,categories:[...catalog.categories,{...catalog.categories[0]!,id:id(99)}]};
 assert.throws(()=>h.prepare('Продукты',read('expenses',[{field:'categories',op:'set',expression:'Продукты'}])),/TASK_ENTITY_AMBIGUOUS/);
 assert.throws(()=>h.prepare('несуществующий',read('expenses',[{field:'categories',op:'set',expression:'несуществующий'}])),/TASK_ENTITY_MISSING/);
 assert.throws(()=>h.prepare('Правило',read('expenses',[{field:'rule',op:'set',expression:'Правило'}])),/TASK_CONDITION_ADAPTER_MISSING/);
 assert.equal(h.state.history.length,0);assert.equal(h.reads,0);
});
test('invalid term does not silently remove prepayments; zero rate stays a real value',async()=>{
 const h=harness();await h.turn('120000, 12%, 12 месяцев',initial());
 await h.turn('10000 в шестом месяце',loan([set('prepayments',[{month:6,amountRubles:'10000',strategy:'reduce_term'}],'10000 в шестом месяце')],keep));
 const p=h.prepare('На 3 месяца',loan([set('months',3,'3 месяца')],keep));assert.equal(p.status,'waiting');assert.equal(h.state.pending?.draft.kind,'loan');
 const pending=h.state.pending!;if(pending.draft.kind!=='loan')return;assert.equal(pending.draft.input.prepayments?.[0]?.month,6);
 const fixed=await h.turn('Без досрочки, ставка 0%',loan([{field:'prepayments',op:'clear'},set('annualRatePercent','0','0%')],{mode:'answer',clarification:pending.handle,option:null}));
 assert.equal(fixed.outcome?.kind,'loan');if(fixed.outcome?.kind!=='loan')return;assert.equal(fixed.outcome.results[0]?.interestMinor,'0');
});
test('foreign scope, unknown alias, forged quote and reused request fail before tools',async()=>{
 const h=harness();await h.turn('120000, 12%, 12 месяцев',initial());
 for(const key of ['ownerId','chatId','chatEpoch','generation'] as const){const altered={...scope,[key]:key==='ownerId'?'another-owner':id(999)};assert.throws(()=>prepareTask(h.state,{...h.env,scope:altered,requestId:id(700)},initial()),/TASK_SCOPE_MISMATCH/);}
 assert.throws(()=>h.prepare('То же',loan([],{mode:'reference',handle:'t999',conditions:'pin'})),/TASK_REFERENCE_INVALID/);
 assert.throws(()=>h.prepare('Другая сумма',loan([set('principalRubles','500000','Не было в вопросе')],keep)),/TASK_EVIDENCE_MISSING/);
 assert.throws(()=>prepareTask(h.state,{...h.env,requestId:h.state.history[0]!.requestId},initial()),/TASK_REQUEST_REUSED/);assert.equal(h.reads,0);
});
test('failed execution restores the previous pending loan and active selection with a fresh handle, not a result',async()=>{
 const h=harness();
 const initialQuestion='Кредит 120000 рублей на 12 месяцев';
 const opened=h.prepare(initialQuestion,loan([set('principalRubles','120000','120000 рублей'),set('months',12,'12 месяцев')]));
 assert.equal(opened.status,'waiting');const before=structuredClone(h.state.pending!);
 const prepared=ready(h.prepare('12%',loan([set('annualRatePercent','12','12%')],{mode:'answer',clarification:before.handle,option:null})));
 h.finish(prepared,{kind:'failed',code:'TOOL_FAILED'});
 assert.deepEqual(h.state.pending?.draft,before.draft);assert.notEqual(h.state.pending?.handle,before.handle);
 assert.equal(h.state.history.length,0);assert.equal(h.state.failure,null);
 const next=ready(h.prepare('0%',loan([set('annualRatePercent','0','0%')],{mode:'answer',clarification:h.state.pending!.handle,option:null})));
 h.env.accessRevision='a2';h.finish(next,{kind:'failed',code:'ACCESS_DENIED'});
 assert.equal(h.state.pending,null);assert.equal(h.state.history.length,0);assert.equal(h.state.failure,'ACCESS_DENIED');
});
test('failed read preserves a previously committed selection and does not create a result',async()=>{
 const h=harness();await h.turn('Расходы за октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'октябрь 2025'}]));
 const before=h.state.active;
 const next=ready(h.prepare('Доходы за сентябрь 2025',read('income',[{field:'period',op:'set',expression:'сентябрь 2025'}])));
 h.finish(next,{kind:'failed',code:'TOOL_FAILED'});assert.equal(h.state.active,before);assert.equal(h.state.history.length,1);assert.equal(h.state.failure,null);
});

test('late completion and data/access revision changes cannot become a successful active result',async()=>{
 const h=harness();const old=ready(h.prepare('120000, 12%, 12 месяцев',initial()));const oldResult=await executeTask(old,h.services);
 const newer=ready(h.prepare('Сентябрь 2025',read('expenses',[{field:'period',op:'set',expression:'Сентябрь 2025'}])));
 const current=structuredClone(h.state);assert.equal(h.finish(old,oldResult).applied,false);assert.deepEqual(h.state,current);
 const result=await executeTask(newer,h.services);h.env.dataRevision='r2';h.finish(newer,result);assert.equal(h.state.failure,'TASK_RESULT_STALE');assert.equal(h.state.history.length,0);
 const next=ready(h.prepare('120000, 12%, 12 месяцев',initial()));const nextResult=await executeTask(next,h.services);h.env.accessRevision='a2';h.finish(next,nextResult);assert.equal(h.state.history.length,0);
});
test('guard failure makes no read; failed result never registers a successful task',async()=>{
 const h=harness();const p=ready(h.prepare('Октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'Октябрь 2025'}])));
 await assert.rejects(executeTask(p,{...h.services,async guard(){throw Error('ACCESS_DENIED');}}),/ACCESS_DENIED/);assert.equal(h.reads,0);
 h.finish(p,{kind:'failed',code:'ACCESS_DENIED'});assert.equal(h.state.history.length,0);assert.equal(h.state.pending,null);
});
test('model projection contains no owner, account, operation or category identifiers',async()=>{
 const h=harness();await h.turn('Октябрь 2025 Продукты',read('expenses',[{field:'period',op:'set',expression:'Октябрь 2025'},{field:'categories',op:'set',expression:'Продукты'}]));
 const projection=JSON.stringify(taskProjection(h.state));for(const secret of [scope.ownerId,scope.chatId,account,food,rows[0]!.id])assert.ok(!projection.includes(secret));
});

test('comparison remains explainable; differing scenarios require an explicit field or variant choice',async()=>{
 const h=harness();await h.turn('120000, 12%, 12 месяцев',initial());
 await h.turn('24 месяца',loan([set('months',24,'24 месяца')],keep));
 await h.turn('Сравни переплату',envelope('compare',{scenarios:['t1_v1','t2_v1'],criterion:'interest',objective:'min'},keep));
 const handle=h.state.active!;const explained=await h.turn('Объясни сравнение',envelope('explain',{subject:{kind:'result',handle}},keep));
 assert.equal(explained.preparation.status,'explanation');if(explained.preparation.status!=='explanation')return;
 assert.equal(explained.preparation.historical?.kind,'loan');
 const ambiguous=h.prepare('Аннуитетный',loan([set('payment','annuity','Аннуитетный')],keep));assert.equal(ambiguous.status,'waiting');if(ambiguous.status!=='waiting')return;assert.deepEqual(ambiguous.missing,['months']);
 const chosen=h.prepare('Второй вариант',loan([],{mode:'reference',handle:handle+'_v2',conditions:'pin'}));
 const task=ready(chosen);if(task.kind!=='loan')return;assert.equal(task.inputs[0]?.months,24);
});
test('fixed operation boundary cannot expand to newly selected unrelated operations',async()=>{
 const h=harness();h.env.global={revision:0,filter:{operationIds:[rows[0]!.id,rows[1]!.id]},touched:{}};
 await h.turn('Сентябрь 2025',read('expenses',[{field:'period',op:'set',expression:'Сентябрь 2025'}]));
 h.env.global={revision:1,filter:{operationIds:[rows[0]!.id,rows[2]!.id]},touched:{}};
 await h.turn('Те же условия',read(null,[],pin));const stored=h.state.history.at(-1)!;if(stored.kind!=='read')return;
 assert.deepEqual(stored.node.query.filter.operationIds,[rows[0]!.id]);assert.deepEqual(stored.node.fixedOperationIds,[rows[0]!.id,rows[1]!.id]);
});
test('stale UI revision is rejected even when conditions are pinned',async()=>{
 const h=harness();h.env.global={revision:3,filter:{},touched:{}};await h.turn('Октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'Октябрь 2025'}]));
 h.env.global={revision:2,filter:{},touched:{}};assert.throws(()=>h.prepare('Те же условия',read(null,[],pin)),/TASK_GLOBAL_VERSION_INVALID/);
});
test('invalid comparison and unsupported action stop before a financial tool call',()=>{
 const h=harness();const intent=read('expenses',[{field:'period',op:'set',expression:'октябрь 2025'}]);
 (intent.parameters as any).comparison='custom';assert.throws(()=>h.prepare('октябрь 2025',intent),/TASK_COMPARISON_PERIOD_REQUIRED/);
 const unsupported=h.prepare('Сделай компактнее',envelope('interface',{command:'compact'}));assert.equal(unsupported.status,'unsupported');assert.equal(h.reads,0);
});

test('compatible calculator graph declares source coverage and preserves only compatible contractual conditions',()=>{
 for(const edge of compatibleCalculationPairs){
  const from=calculatorCapabilities.find(c=>c.kind===edge.from)!;
  const to=calculatorCapabilities.find(c=>c.kind===edge.to)!;
  assert.ok(from&&to);
  assert.equal(new Set([...edge.fields,...edge.omit]).size,edge.fields.length+edge.omit.length);
  for(const field of from.requiredFields)assert.ok([...edge.fields,...edge.omit].includes(field),edge.from+' '+field);
  for(const field of edge.fields)assert.ok(Object.hasOwn(to.schema.properties,field),edge.to+' '+field);
 }
 const state=emptyState(scope);
 const draft=(calculator:'deposit'|'deposit_net'|'deposit_early_close',input:Record<string,unknown>):State=>({...state,pending:{handle:'c1',parent:null,draft:{kind:'calculation',calculator,input}}});
 const terms={principalRubles:'100000',annualRatePercent:'12',months:12,capitalization:true};
 const early='При тех же условиях рассчитай досрочное закрытие вклада';
 const net='Рассчитайте чистый доход по вкладу на тех же условиях';
 assert.equal(compatibleSwitchRequest('С теми же условиями рассчитай расходы'),null);
 for(const name of ['constructor','__proto__','toString'])assert.equal(compatibleSwitchRequest('С теми же условиями рассчитай '+name),null);
 assert.equal(compatibleSwitchRequest('А теперь рассчитай досрочное расторжение вклада с теми же условиями')?.target,'deposit_early_close');
 assert.equal(compatibleSwitchRequest('Сохрани общие условия и рассчитай срок накопления')?.target,'goal_term');
 assert.deepEqual(compatibleSwitchPlan(draft('deposit',terms),early)?.input,terms);
 assert.deepEqual(compatibleSwitchPlan(draft('deposit',terms),early)?.missing,['elapsedMonths','earlyRatePercent','earlyCapitalization','feesRubles']);
 for(const input of [{...terms,monthlyAdditionRubles:'1'},{...terms,rateChanges:[{month:2,annualRatePercent:'3'}]},{...terms,additionalUnmodeledCondition:true}]){
  assert.equal(compatibleSwitchPlan(draft('deposit',input),early),null);
  if('rateChanges'in input||'additionalUnmodeledCondition'in input)assert.equal(compatibleSwitchPlan(draft('deposit',input),net),null);
 }
 assert.equal(compatibleSwitchPlan(draft('deposit_net',{...terms,feesRubles:'100',taxRubles:'200'}),early),null);
 assert.deepEqual(compatibleSwitchPlan(draft('deposit_net',{...terms,monthlyAdditionRubles:'0.00',feesRubles:'100',taxRubles:'200'}),early)?.input,terms);
 const oldEarly={...terms,elapsedMonths:6,earlyRatePercent:'0',earlyCapitalization:false,feesRubles:'700'};
 const back=compatibleSwitchPlan(draft('deposit_early_close',oldEarly),net);
 assert.deepEqual(back?.input,{...terms,monthlyAdditionRubles:'0'});
 assert.deepEqual(back?.missing,['feesRubles','taxRubles']);
 const q=early+': прошло 6 месяцев, ставка при закрытии 0%, капитализация при закрытии нет, комиссии 100 рублей';
 const local=localCompatibleSwitch(draft('deposit',terms),q);
 assert.equal(local?.action,'calculate');
 assert.equal(local?.action==='calculate'&&local.parameters.edits.length,4);
 const p=compatibleSwitchPlan(draft('deposit',terms),q);
 assert.ok(p&&local?.action==='calculate'&&validatesCompatibleSwitch(p,local,q));
});
test('reviewed compatible transition requires complete distinct source evidence',()=>{
 assert.ok(fullSwitchEvidence('комиссия составляет 100 рублей, налог 200 рублей',['налог 200 рублей','комиссия составляет 100 рублей']));
 assert.ok(fullSwitchEvidence('оба расхода по 100 рублей',['оба расхода по 100 рублей','оба расхода по 100 рублей']));
 for(const [body,quotes] of [
  ['комиссия 100 рублей и покажи расходы',['комиссия 100 рублей']],
  ['комиссия 100 рублей, налог 200 рублей',['100 рублей','200 рублей']],
  ['комиссия 100 рублей, налог 100 рублей',['100 рублей']],
  ['комиссия 100 рублей',['комиссия 100 рублей','100 рублей']],
  ['100,50',['100','50']],
 ] as [string,string[]][])assert.equal(fullSwitchEvidence(body,quotes),false,body);
});

test('general hypothetical alternatives branch independently, revise one/all and select a stable variant',async()=>{
 const h=harness(),p=(q:string)=>{const plan=scenarioPlan(h.state,q);assert.ok(plan&&plan.kind!=='conflict',q);return plan.intent;};
 const q0='Вклад 100000 рублей, 12%, 12 месяцев, капитализация';
 await h.turn(q0,envelope('calculate',{calculator:'deposit',edits:[set('principalRubles','100000','100000'),set('annualRatePercent','12','12%'),set('months',12,'12 месяцев'),set('capitalization',true,'капитализация')]}));
 const q='Сравни варианты: ставка 0%, срок 12 месяцев; ставка 12%, срок 24 месяца';
 const original=structuredClone(h.state),intent=p(q);
 assert.throws(()=>h.prepare(q,envelope('calculate',{calculator:'deposit',edits:[]},pin)),/TASK_SCENARIO_ALTERNATIVE_CONFLICT/);
 assert.deepEqual(h.state,original);
 const result=await h.turn(q,intent);
 assert.equal(result.outcome?.kind,'composed_report');
 if(result.outcome?.kind!=='composed_report')assert.fail('expected alternatives');
 assert.deepEqual(result.outcome.sections.map(s=>s.kind==='calculation'&&s.result.input.kind==='deposit'?[s.result.input.annualRatePercent,s.result.input.months]:null),[['0',12],['12',24]]);
 const first=h.state.history.at(-1)!;assert.equal(first.kind,'composed_report');
 const inputs=savedScenarioInputs(first)!;assert.equal(inputs.length,2);
 const rev='Пересчитай вариант 2: ставка 6%, срок 18 месяцев';
 await h.turn(rev,p(rev));
 assert.deepEqual(savedScenarioInputs(h.state.history.at(-1)!)?.map(i=>i.kind==='deposit'?[i.annualRatePercent,i.months]:null),[['0',12],['6',18]]);
 assert.deepEqual(savedScenarioInputs(first),inputs);
 const all='Пересчитай все варианты: пополнение 1000 рублей';
 await h.turn(all,p(all));
 assert.deepEqual(savedScenarioInputs(h.state.history.at(-1)!)?.map(i=>i.kind==='deposit'?i.monthlyAdditionRubles:null),['1000','1000']);
 const pick='Выбери вариант 2';
 await h.turn(pick,p(pick));
 const chosen=h.state.history.at(-1)!;assert.equal(chosen.kind,'calculation');
 if(chosen.kind==='calculation')assert.equal(chosen.input.months,18);
 assert.equal(h.reads,0);
});
test('scenario alternatives reject conflicts, duplicates and incompatible sources instead of guessing',async()=>{
 const h=harness();
 await h.turn('100000 на 12 месяцев под 10%',loan([set('principalRubles','100000','100000'),set('annualRatePercent','10','10%'),set('months',12,'12 месяцев')]));
 assert.equal(scenarioPlan(h.state,'Сравни варианты: ставка 10%; ставка 20%')?.kind,'conflict'); // two payment types require selection
 const pick='Выбери второй вариант',selection=scenarioPlan(h.state,pick);
 assert.ok(selection?.kind==='selection');
 await h.turn(pick,selection.intent);
 const before=structuredClone(h.state);
 for(const q of ['Сравни варианты: ставка 10%; ставка 10,00%','Сравни варианты: ставка 12% и удали операции; ставка 13%','Сравни варианты: ставка вклада 10%; ставка 12%','Сравни варианты: вариант 2: ставка 10%; вариант 1: ставка 20%','Выбери вариант 8'])assert.equal(scenarioPlan(h.state,q)?.kind,'conflict',q);
 assert.deepEqual(h.state,before);
 const branch='Сравни варианты: ставка 0%, срок 12 месяцев; ставка 0%, срок 24 месяца';
 const plan=scenarioPlan(h.state,branch);assert.ok(plan?.kind==='group');
 const answer=await h.turn(branch,plan.intent);assert.equal(answer.outcome?.kind,'composed_report');
 if(answer.outcome?.kind==='composed_report')assert.deepEqual(answer.outcome.sections.map(s=>s.kind==='loan'?s.results[0]!.totalPaidMinor:null),['10000000','10000000']);
 assert.equal(scenarioKey({kind:'deposit',principalRubles:'1000',annualRatePercent:'10',months:12,capitalization:true}),scenarioKey({kind:'deposit',principalRubles:'1000.00',annualRatePercent:'10.0',months:12,capitalization:true,monthlyAdditionRubles:'0.00'}));
 assert.equal(scenarioRequest('Сравни последние два отчета'),null);
});
test('comparison of saved same-formula pure scenarios is registry-driven, not a five-tool whitelist',async()=>{
 const h=harness();
 for(const n of [10,20])await h.turn('1000 рублей '+n+'%',envelope('calculate',{calculator:'percentage',edits:[set('baseRubles','1000','1000'),set('percent',String(n),n+'%')]}));
 const comparison=await h.turn('Сравни два расчета доли',envelope('compare',{scenarios:['t1','t2'],criterion:'value',objective:'max'}));
 assert.equal(comparison.outcome?.kind,'calculation_comparison');
 if(comparison.outcome?.kind==='calculation_comparison')assert.deepEqual(comparison.outcome.results.map(r=>'metrics'in r?r.metrics[1]!.value:null),['10000','20000']);
 const selection=scenarioPlan(h.state,'Выбери вариант 1');assert.ok(selection?.kind==='selection');
 const chosen=await h.turn('Выбери вариант 1',selection.intent);
 assert.equal(chosen.outcome?.kind,'calculation');
 if(chosen.outcome?.kind==='calculation')assert.equal(chosen.outcome.result.input.kind,'percentage');
});

test('labelled alternatives accept multiple changes in several explicitly selected variants and preserve other variants',async()=>{
 const h=harness(),p=(q:string)=>{const plan=scenarioPlan(h.state,q);assert.ok(plan&&plan.kind!=='conflict',q);return plan.intent;};
 await h.turn('1000 рублей 10%',envelope('calculate',{calculator:'percentage',edits:[set('baseRubles','1000','1000'),set('percent','10','10%')]}));
 const q='Сравни три сценария: вариант 1: процент 10%; исходная сумма 1000 рублей; вариант 2: процент 20%; вариант 3: процент 30%';
 await h.turn(q,p(q));
 const edit='Пересчитай варианты: вариант 1: процент 15%; исходная сумма 2000 рублей; вариант 3: процент 40%';
 const answer=await h.turn(edit,p(edit));
 assert.equal(answer.outcome?.kind,'composed_report');
 if(answer.outcome?.kind==='composed_report')assert.deepEqual(answer.outcome.sections.map(s=>s.kind==='calculation'&&'metrics'in s.result?s.result.metrics[1]!.value:null),['30000','20000','40000']);
 const before=structuredClone(h.state);
 for(const q of ['Пересчитай варианты: вариант 1: процент 10%; вариант 1: процент 12%','Пересчитай варианты: вариант 1: процент 10%; вариант 4: процент 12%','Пересчитай варианты: вариант 1: процент 10%; вариант 2: процент 12% и удали операции'])assert.equal(scenarioPlan(h.state,q)?.kind,'conflict',q);
 assert.deepEqual(h.state,before);
});
test('failed alternatives do not supersede the previous result and can be revised as a whole',async()=>{
 const h=harness(),p=(q:string)=>{const plan=scenarioPlan(h.state,q);assert.ok(plan&&plan.kind!=='conflict',q);return plan.intent;};
 await h.turn('120000 рублей 0%, 10000 рублей',envelope('calculate',{calculator:'loan_term',edits:[set('principalRubles','120000','120000'),set('annualRatePercent','0','0%'),set('monthlyPaymentRubles','10000','10000')]}));
 const q='Сравни варианты: ставка 120%; ставка 150%',prepared=ready(h.prepare(q,p(q)));
 await assert.rejects(executeTask(prepared,h.services),/CALCULATOR_PAYMENT_BELOW_INTEREST/);
 h.finish(prepared,{kind:'failed',code:'CALCULATOR_PAYMENT_BELOW_INTEREST'});
 assert.equal(h.state.active,'t1');assert.equal(h.state.history.length,1);assert.equal(h.state.failedComposition?.graph.alternatives,true);
 const rev='Пересчитай все варианты: ежемесячный платеж 20000 рублей';
 const repaired=await h.turn(rev,p(rev));
 assert.equal(repaired.outcome?.kind,'composed_report');
 assert.equal(h.state.failedComposition,undefined);
});

test('fresh heterogeneous alternatives preserve common funding and calculate without an earlier task',async()=>{
 const h=harness(),q='Сравни новые варианты по итоговой сумме: общие условия: начальная сумма 100000 рублей, срок 12 месяцев; вариант 1: Вклад: ставка 0%; капитализация да; пополнение 0 рублей; вариант 2: График накоплений: ставка 12%; пополнения в конце месяца нет';
 // The shared field compiler is separate from the local schedule syntax.
 const request=freshScenarioRequest(q);assert.ok(request);assert.equal(request.parts.length,2);
 const explicit='Сравни новые варианты по итоговой сумме: общие условия: начальная сумма 100000 рублей, срок 12 месяцев; вариант 1: Вклад: ставка 0%; капитализация да; пополнение 0 рублей; вариант 2: Чистый доход по вкладу: ставка 0%; капитализация да; пополнение 0 рублей; комиссии 0 рублей; налог 0 рублей';
 const plan=localFreshScenarioIntent(h.state,explicit);assert.ok(plan);
 const r=await h.turn(explicit,plan);assert.equal(r.outcome?.kind,'composed_report');
 if(r.outcome?.kind!=='composed_report')assert.fail('expected group');
 const stored=h.state.history.at(-1)!;assert.equal(stored.kind,'composed_report');
 assert.deepEqual(savedScenarioInputs(stored)?.map(i=>[i.kind,'principalRubles'in i?i.principalRubles:null,'months'in i?i.months:null]),[['deposit','100000',12],['deposit_net','100000',12]]);
 const pick=scenarioPlan(h.state,'Выбери вариант 2');assert.ok(pick?.kind==='selection');
 const selected=await h.turn('Выбери вариант 2',pick.intent);assert.equal(selected.outcome?.kind,'calculation');
 assert.equal(h.reads,0);
});
test('fresh source coverage is exact and common funding cannot be overwritten by a model',async()=>{
 const h=harness(),q='Сравни новые варианты: общие условия: начальная сумма 100000 рублей, срок 12 месяцев; вариант 1: Вклад: ставка 0%; капитализация да; вариант 2: Вклад: ставка 12%; капитализация да';
 const plan=localFreshScenarioIntent(h.state,q);assert.ok(plan?.action==='report');
 const missing=structuredClone(plan);missing.parameters.steps.pop();
 assert.equal(h.prepare(q,missing).status,'unsupported');
 const changed=structuredClone(plan);const first=changed.parameters.steps[0]!.intent;
 assert.equal(first.action,'calculate');if(first.action!=='calculate')assert.fail();
 (first.parameters.edits as any[]).push(set('principalRubles','200000','ставка 0%'));
 assert.equal(h.prepare(q,changed).status,'unsupported');
 const wrong=structuredClone(plan);wrong.parameters.steps[0]!.sourceQuote=wrong.parameters.steps[1]!.sourceQuote;
 assert.equal(h.prepare(q,wrong).status,'unsupported');
 assert.equal(h.state.history.length,0);
 assert.equal(freshScenarioRequest('Сравни новые варианты: вариант 1: вклад; вариант 3: кредит'),null);
});
test('typed comparison requires funding schedule, tax basis and metric semantics; preserves ties and negative net results',()=>{
 const deposit=calculateFinancial({kind:'deposit',principalRubles:'100000',annualRatePercent:'0',months:12,capitalization:true,monthlyAdditionRubles:'0'});
 const savings=calculateFinancial({kind:'savings_schedule',initialRubles:'100000',annualRatePercent:'12',months:12,additions:[]});
 const r=compareScenarioResults([deposit,savings],'ending');assert.equal(r.kind,'ranked');
 if(r.kind==='ranked'){assert.deepEqual(r.values,['10000000','11268251']);assert.deepEqual(r.winners,[2]);assert.equal(r.spread,'1268251');}
 const unequal=calculateFinancial({kind:'savings_schedule',initialRubles:'100000',annualRatePercent:'12',months:12,additions:[{month:1,amountRubles:'1000'}]});
 assert.equal(compareScenarioResults([deposit,unequal],'ending').kind,'incomparable');
 const net=calculateFinancial({kind:'deposit_net',principalRubles:'100000',annualRatePercent:'0',months:12,capitalization:true,monthlyAdditionRubles:'0',feesRubles:'100',taxRubles:'0'});
 assert.equal(compareScenarioResults([deposit,net],'ending').kind,'incomparable');
 const cash=calculateFinancial({kind:'portfolio_cashflow',initialRubles:'100000',changePercent:'0',feesRubles:'0',months:12,monthlyAdditionRubles:'0',annualFeePercent:'0',cashflow:{instrument:'cash'}});
 const n=compareScenarioResults([net,cash],'net_result');assert.equal(n.kind,'ranked');
 if(n.kind==='ranked'){assert.deepEqual(n.values,['-10000','0']);assert.deepEqual(n.winners,[2]);}
 const tie=compareScenarioResults([deposit,deposit],'ending');assert.equal(tie.kind,'ranked');if(tie.kind==='ranked')assert.deepEqual(tie.winners,[1,2]);
 assert.equal(compareScenarioResults([deposit,null],'ending').kind,'incomparable');
});
test('mixed saved alternatives edit separately and preserve source group',async()=>{
 const h=harness();
 await h.turn('1000 рублей 10%',envelope('calculate',{calculator:'percentage',edits:[set('baseRubles','1000','1000'),set('percent','10','10%')]}));
 await h.turn('1000 рублей 0% 12 месяцев капитализация',envelope('calculate',{calculator:'deposit',edits:[set('principalRubles','1000','1000'),set('annualRatePercent','0','0%'),set('months',12,'12 месяцев'),set('capitalization',true,'капитализация')]}));
 const q='Сравни последние два расчета',p=scenarioPlan(h.state,q);assert.ok(p?.kind==='group');await h.turn(q,p.intent);
 const prior=h.state.history.at(-1)!;
 const edit='Пересчитай вариант 2: ставка 12%, срок 24 месяца',change=scenarioPlan(h.state,edit);assert.ok(change?.kind==='group');
 await h.turn(edit,change.intent);
 assert.deepEqual(savedScenarioInputs(h.state.history.at(-1)!)?.map(i=>i.kind),['percentage','deposit']);
 assert.equal(savedScenarioInputs(prior)?.[1]?.kind,'deposit');assert.equal((savedScenarioInputs(prior)?.[1] as any).months,12);
});

test('fresh alternatives ask missing terms by variant, then retain all explicit conditions',async()=>{
 const h=harness(),q='Сравни новые варианты: вариант 1: Вклад: сумма 100000 рублей; ставка 0%; капитализация да; вариант 2: Вклад: сумма 100000 рублей; ставка 12%; срок 12 месяцев; капитализация да';
 const p=localFreshScenarioIntent(h.state,q);assert.ok(p);
 const waiting=h.prepare(q,p);assert.equal(waiting.status,'waiting');
 if(waiting.status!=='waiting')assert.fail('expected a missing term');
 assert.deepEqual(waiting.composition,{step:1,count:2,calculator:'deposit'});
 assert.deepEqual(waiting.missing,['months']);
 const answer=await h.turn('12 месяцев',envelope('calculate',{calculator:'deposit',edits:[set('months',12,'12 месяцев')]},{mode:'answer',clarification:h.state.pending!.handle,option:null}));
 assert.equal(answer.outcome?.kind,'composed_report');
 const inputs=savedScenarioInputs(h.state.history.at(-1)!);
 assert.equal(inputs?.length,2);
 assert.deepEqual(inputs?.map(i=>i.kind==='deposit'?[i.annualRatePercent,i.months]:null),[['0',12],['12',12]]);
 const rank=scenarioPlan(h.state,'Сравни эти варианты по начисленным процентам');assert.ok(rank?.kind==='group');
 assert.equal(rank.criterion,'gross_income');
 const ranked=await h.turn('Сравни эти варианты по начисленным процентам',rank.intent);
 assert.equal(ranked.outcome?.kind,'composed_report');
 assert.equal(h.state.history.at(-1)?.kind,'composed_report');
 const saved=h.state.history.at(-1)!;if(saved.kind==='composed_report')assert.equal(saved.graph?.scenarioCriterion,'gross_income');
 const change=scenarioPlan(h.state,'Пересчитай вариант 2: ставка 6%');assert.ok(change?.kind==='group');assert.equal(change.criterion,'gross_income');
 assert.equal(h.reads,0);
});
test('fresh loan alternative asks for one payment type rather than silently multiplying alternatives',async()=>{
 const h=harness(),q='Сравни новые варианты: вариант 1: Кредит: сумма 120000 рублей; ставка 0%; срок 12 месяцев; вариант 2: Кредит: сумма 120000 рублей; ставка 12%; срок 12 месяцев; схема аннуитетная';
 const p=localFreshScenarioIntent(h.state,q);assert.ok(p);
 const waiting=h.prepare(q,p);assert.equal(waiting.status,'waiting');
 if(waiting.status!=='waiting')assert.fail();
 assert.deepEqual(waiting.missing,['payment']);
 const a=await h.turn('аннуитетный',loan([set('payment','annuity','аннуитетный')],{mode:'answer',clarification:h.state.pending!.handle,option:null}));
 assert.equal(a.outcome?.kind,'composed_report');
 if(a.outcome?.kind==='composed_report')assert.deepEqual(a.outcome.sections.map(s=>s.kind==='loan'?s.results.length:0),[1,1]);
 assert.equal(h.reads,0);
});
test('rank requests on heterogeneous saved inputs preserve the selected economic objective',async()=>{
 const h=harness();
 await h.turn('120000 рублей 0% 12 месяцев аннуитет',loan([set('principalRubles','120000','120000'),set('annualRatePercent','0','0%'),set('months',12,'12 месяцев'),set('payment','annuity','аннуитет')]));
 await h.turn('120000 рублей 0% ежемесячный платеж 10000 рублей',envelope('calculate',{calculator:'loan_term',edits:[set('principalRubles','120000','120000'),set('annualRatePercent','0','0%'),set('monthlyPaymentRubles','10000','10000')]}));
 const q='Сравни последние два расчета по общей сумме выплат',p=scenarioPlan(h.state,q);assert.ok(p?.kind==='group');
 assert.equal(p.criterion,'total_paid');
 const r=await h.turn(q,p.intent);assert.equal(r.outcome?.kind,'composed_report');
 if(r.outcome?.kind==='composed_report'){
  const c=compareScenarioResults(r.outcome.sections.map(s=>s.kind==='loan'?s.results[0]!:s.kind==='calculation'?s.result:null),'total_paid');
  assert.equal(c.kind,'ranked');if(c.kind==='ranked')assert.deepEqual(c.winners,[1,2]);
 }
});

test('unnumbered alternatives preserve exact source coverage; omitted conditions, partial boundaries and swapped spans fail',async()=>{
 const h=harness(),q='Сравни новые варианты по итоговой сумме и начисленным процентам: Вклад 100000 рублей под 0% на 12 месяцев с капитализацией или Вклад 100000 рублей под 12% на 12 месяцев с капитализацией';
 const p=localFreshScenarioIntent(h.state,q);assert.ok(p?.action==='report');
 assert.deepEqual(scenarioCriteriaFromPhrase('по итоговой сумме и начисленным процентам'),['ending','gross_income']);
 assert.equal(scenarioCriteriaFromPhrase('по сроку погашения и по неведомому критерию'),null);
 assert.equal(scenarioCriteriaFromPhrase('по итоговой сумме и по итоговой сумме'),null);
 const bad=structuredClone(p);bad.parameters.steps[1]!.sourceQuote='Вклад 100000 рублей под 12%';
 assert.equal(freshScenarioCandidate(q,bad.parameters.steps),null);
 assert.equal(h.prepare(q,bad).status,'unsupported');
 const swapped=structuredClone(p);swapped.parameters.steps.reverse();
 assert.equal(h.prepare(q,swapped).status,'unsupported');
 const r=await h.turn(q,p);assert.equal(r.outcome?.kind,'composed_report');
 const stored=h.state.history.at(-1)!;assert.equal(stored.kind,'composed_report');
 if(stored.kind==='composed_report')assert.deepEqual(stored.graph?.scenarioCriterion,['ending','gross_income']);
 const edit=scenarioPlan(h.state,'Пересчитай вариант 2: ставка 6%');assert.ok(edit?.kind==='group');assert.deepEqual(edit.criterion,['ending','gross_income']);
});
test('goal tradeoffs preserve both objectives; no weighting and no false overall winner',()=>{
 const make=(months:number)=>calculateFinancial({kind:'savings_goal',targetRubles:'120000',initialRubles:'0',annualRatePercent:'0',months});
 const a=make(12),b=make(24),c=calculateFinancial({kind:'savings_goal',targetRubles:'120000',initialRubles:'0',annualRatePercent:'12',months:24});
 assert.equal(compareScenarioResults([a,b],'goal_months').kind,'incomparable');
 const comparison=compareScenarioObjectives([a,b,c],['goal_months','goal_contribution']);
 assert.deepEqual(comparison.frontier,[1,3]);assert.deepEqual(comparison.dominated,[{variant:2,by:[3]}]);
 assert.equal(compareScenarioObjectives([a,b,null],['goal_months','goal_contribution']).frontier,null);
 const other=calculateFinancial({kind:'savings_goal',targetRubles:'130000',initialRubles:'0',annualRatePercent:'0',months:24});
 assert.equal(compareScenarioObjectives([a,other],['goal_months','goal_contribution']).frontier,null);
});
test('portfolio real result and conditional capital shortfall use verified paths, not probability',()=>{
 const portfolio=(changePercent:string,inflationPercent?:string)=>calculateFinancial({kind:'portfolio_cashflow',initialRubles:'100000',changePercent,feesRubles:'0',months:12,monthlyAdditionRubles:'0',annualFeePercent:'0',cashflow:{instrument:'portfolio',taxRatePercent:'0',...(inflationPercent===undefined?{}:{inflationPercent})}});
 const gain=portfolio('12','6'),loss=portfolio('-12','6');
 const c=compareScenarioObjectives([gain,loss],['real_result','capital_shortfall']);
 assert.deepEqual(c.frontier,[1]);
 const risk=compareScenarioResults([gain,loss],'capital_shortfall');assert.equal(risk.kind,'ranked');if(risk.kind==='ranked'){assert.equal(risk.values[0],'0');assert.ok(BigInt(risk.values[1]!)>0n);}
 assert.equal(compareScenarioObjectives([gain,portfolio('-12')],['real_result','capital_shortfall']).frontier,null);
 assert.equal(compareScenarioObjectives([gain,portfolio('-12','5')],['real_result','capital_shortfall']).frontier,null);
});
test('loan compromise compares exact monthly payment including prepayments without equating different durations',()=>{
 const a=calculateFinancial({kind:'loan',principalRubles:'120000',annualRatePercent:'12',months:12,payment:'annuity'});
 const b=calculateFinancial({kind:'loan',principalRubles:'120000',annualRatePercent:'12',months:24,payment:'annuity'});
 assert.equal(compareScenarioResults([a,b],'total_paid').kind,'incomparable');
 const c=compareScenarioObjectives([a,b],['loan_months','peak_payment','total_paid']);assert.deepEqual(c.frontier,[1,2]);
 assert.equal(compareScenarioObjectives([a,b],['loan_months','peak_payment','real_result']).frontier,null);
});

test('direct comparison without a colon preserves legacy contextual alternatives and rejects unknown criteria',async()=>{
 const h=harness();
 assert.equal(freshScenarioSignal('Сравни вклад и инвестиции'),false);
 assert.equal(freshScenarioSignal('Сравни вклад и облигации: сумма 100000 рублей'),false);
 assert.equal(freshScenarioSignal('Сравни новые варианты: ставка вклада 12%; ставка вклада 15%'),false);
 assert.equal(freshScenarioSignal('Сравни финансовые решения по неизвестному критерию: вклад или кредит'),true);
 const q='Сравни вклад 100000 рублей под 0% на 12 месяцев с капитализацией и вклад 100000 рублей под 12% на 12 месяцев с капитализацией';
 const p=localFreshScenarioIntent(h.state,q);assert.ok(p?.action==='report');const result=await h.turn(q,p);
 assert.equal(result.outcome?.kind,'composed_report');
 assert.equal(h.reads,0);
});
test('cashflow comparison proves conservative liquidity with exact dates and declared coverage, not bank balance',()=>{
 const make=(expense:string,planCoverage:'declared_complete'|'partial'='declared_complete',reserveRubles='10000')=>calculateFinancial({kind:'cashflow_calendar',initialRubles:'50000',asOf:'2026-12-01',through:'2026-12-31',reserveRubles,planCoverage,entries:[{label:'Платеж',kind:'mandatory',certainty:'confirmed',amountRubles:expense,firstDate:'2026-12-05',repeat:'once'},{label:'Возможный доход',kind:'income',certainty:'conditional',amountRubles:'50000',firstDate:'2026-12-05',repeat:'once'}]});
 const a=make('45000'),b=make('30000');
 const c=compareScenarioObjectives([a,b],['liquidity_gap','liquid_reserve']);
 assert.deepEqual(c.frontier,[2]);
 const [gap,free]=c.criteria.map(v=>v.comparison);
 assert.equal(gap?.kind,'ranked');if(gap?.kind==='ranked')assert.deepEqual(gap.values,['500000','0']);
 assert.equal(free?.kind,'ranked');if(free?.kind==='ranked')assert.deepEqual(free.values,['0','1000000']);
 assert.equal(compareScenarioObjectives([a,make('30000','partial')],['liquidity_gap','liquid_reserve']).frontier,null);
 assert.equal(compareScenarioResults([a,make('30000','declared_complete','20000')],'liquidity_gap').kind,'incomparable');
});
test('goal attainment is zero when the initial balance already meets the goal, not the planning horizon',()=>{
 const a=calculateFinancial({kind:'savings_goal',targetRubles:'100000',initialRubles:'120000',annualRatePercent:'0',months:12});
 const b=calculateFinancial({kind:'savings_goal',targetRubles:'100000',initialRubles:'120000',annualRatePercent:'0',months:24});
 const comparison=compareScenarioObjectives([a,b],['goal_months','goal_contribution']);
 assert.deepEqual(comparison.frontier,[1,2]);
 for(const axis of comparison.criteria){assert.equal(axis.comparison.kind,'ranked');if(axis.comparison.kind==='ranked')assert.deepEqual(axis.comparison.values,['0','0']);}
});

test('scenario membership changes preserve source snapshots, order, criterion and exact historic selection',async()=>{
 const h=harness(),q='Сравни новые варианты по итоговой сумме: вариант 1: Вклад: сумма 100000 рублей; ставка 0%; срок 12 месяцев; капитализация да; вариант 2: Вклад: сумма 100000 рублей; ставка 12%; срок 12 месяцев; капитализация да';
 await h.turn(q,localFreshScenarioIntent(h.state,q));
 const original=h.state.history.at(-1)!;
 const add='Добавь вариант на основе варианта 1: ставка 6%',p=scenarioPlan(h.state,add);assert.ok(p?.kind==='group');
 assert.equal(p.inputs.length,3);assert.equal(p.criterion,'ending');
 await h.turn(add,p.intent);
 const remove='Исключи вариант 2 из сравнения',r=scenarioPlan(h.state,remove);assert.ok(r?.kind==='group');
 assert.deepEqual(r.inputs.map(i=>i.kind==='deposit'?i.annualRatePercent:null),['0','6']);
 await h.turn(remove,r.intent);
 assert.equal(scenarioPlan(h.state,'Исключи вариант 1')?.kind,'conflict');
 assert.equal(scenarioPlan(h.state,'Добавь вариант на основе варианта 1: ставка 6%')?.kind,'conflict');
 const pick=scenarioPlan(h.state,'Выбери вариант 2');assert.ok(pick?.kind==='selection');await h.turn('Выбери вариант 2',pick.intent);
 const restore='Вернись к сравнению t1',back=scenarioPlan(h.state,restore);assert.ok(back?.kind==='group');await h.turn(restore,back.intent);
 assert.deepEqual(savedScenarioInputs(h.state.history.at(-1)!),savedScenarioInputs(original));
 assert.equal(savedScenarioInputs(original)?.length,2);assert.equal(h.reads,0);
 const extra='Добавь новый вариант: Вклад 100000 рублей под 9% на 12 месяцев с капитализацией';
 const another=scenarioPlan(h.state,extra);assert.ok(another?.kind==='group');await h.turn(extra,another.intent);
 assert.equal(savedScenarioInputs(h.state.history.at(-1)!)?.length,3);
});
test('structured list patch uses the same item reader, keeps unrelated entries and rejects out-of-range operations',async()=>{
 const h=harness(),q='График накоплений: начальная сумма 100000 рублей; ставка 0%; срок 12 месяцев; пополнения в конце месяца 1: 1000 рублей / 3: 3000 рублей';
 const start=envelope('calculate',{calculator:'savings_schedule',edits:[set('initialRubles','100000','100000 рублей'),set('annualRatePercent','0','0%'),set('months',12,'12 месяцев'),set('additions',[{month:1,amountRubles:'1000'},{month:3,amountRubles:'3000'}],'1: 1000 рублей / 3: 3000 рублей')]});
 await h.turn(q,start);
 const edit='Замени элемент 2 в списке пополнения в конце месяца: 3: 5000 рублей';
 const p=scalarContextIntent(h.state,edit);assert.ok(p?.action==='calculate');
 const spoof=structuredClone(p);(spoof.parameters.edits[0] as any).value=[{month:3,amountRubles:'5000'}];
 assert.throws(()=>h.prepare(edit,spoof),/TASK_CLARIFICATION_FIELD_CONFLICT/);
 const outcome=await h.turn(edit,p);assert.equal(outcome.outcome?.kind,'calculation');
 if(outcome.outcome?.kind==='calculation')assert.deepEqual((outcome.outcome.result.input as any).additions,[{month:1,amountRubles:'1000'},{month:3,amountRubles:'5000'}]);
 const remove='Удали элемент 1 из списка пополнения в конце месяца';const rp=scalarContextIntent(h.state,remove);assert.ok(rp);await h.turn(remove,rp);
 const active=h.state.history.at(-1)!;assert.equal(active.kind,'calculation');if(active.kind==='calculation')assert.deepEqual(active.input.additions,[{month:3,amountRubles:'5000'}]);
 assert.equal(scalarContextIntent(h.state,'Удали элемент 9 из списка пополнения в конце месяца'),null);
});
test('portfolio nested settings update one explicit field and retain instrument and other assumptions',()=>{
 const old={instrument:'portfolio',taxRatePercent:'13',inflationPercent:'6',couponTreatment:'reinvest',coupons:[{month:3,amountRubles:'500'}]};
 const p=resolveStructuredEdits('portfolio_cashflow','Измени настройки условия выплат: инфляция: 8%',{cashflow:old},['cashflow']);
 assert.equal(p.kind,'resolved');if(p.kind==='resolved')assert.deepEqual(p.edits[0]?.value,{...old,inflationPercent:'8'});
 assert.equal(resolveStructuredEdits('portfolio_cashflow','Измени настройки условия выплат: инфляция: 8%',{cashflow:old},[]).kind,'conflict');
 assert.equal(resolveStructuredEdits('portfolio_cashflow','Измени настройки условия выплат: вклад',{cashflow:old},['cashflow']).kind,'conflict');
});
test('structured variant patches and independent membership preserve multiple criteria and old inputs',async()=>{
 const h=harness(),q='Сравни новые варианты: вариант 1: График накоплений: начальная сумма 100000 рублей; ставка 0%; срок 12 месяцев; пополнения в конце месяца 1: 1000 рублей / 3: 3000 рублей; вариант 2: График накоплений: начальная сумма 100000 рублей; ставка 6%; срок 12 месяцев; пополнения в конце месяца 1: 1000 рублей / 3: 3000 рублей';
 const initial=localFreshScenarioIntent(h.state,q);assert.ok(initial);await h.turn(q,initial);
 const before=h.state.history.at(-1)!;
 const edit='Пересчитай вариант 2: замени элемент 2 в списке пополнения в конце месяца: 3: 5000 рублей',p=scenarioPlan(h.state,edit);assert.ok(p?.kind==='group');
 await h.turn(edit,p.intent);
 const inputs=savedScenarioInputs(h.state.history.at(-1)!);
 assert.deepEqual(inputs?.map(i=>i.kind==='savings_schedule'?i.additions:null),[[{month:1,amountRubles:'1000'},{month:3,amountRubles:'3000'}],[{month:1,amountRubles:'1000'},{month:3,amountRubles:'5000'}]]);
 assert.deepEqual(savedScenarioInputs(before)?.map(i=>i.kind==='savings_schedule'?i.additions[1]?.amountRubles:null),['3000','3000']);
});
test('explicit restore can abandon a pending draft only when requested, unknown correction can use reviewed graph revision',async()=>{
 const h=harness(),q='Сравни новые варианты: вариант 1: Вклад: сумма 100000 рублей; ставка 0%; срок 12 месяцев; капитализация да; вариант 2: Вклад: сумма 100000 рублей; ставка 12%; срок 12 месяцев; капитализация да';
 await h.turn(q,localFreshScenarioIntent(h.state,q));
 const free='Пересчитай вариант 2: банк начислит шесть процентов годовых вместо прежней ставки';
 assert.equal(scenarioPlan(h.state,free),null);
 const candidate=envelope('report',{revision:'edit',steps:[{key:'v2',sourceQuote:free,after:[],bindings:[],intent:envelope('calculate',{calculator:'deposit',edits:[set('annualRatePercent','6','шесть процентов годовых')]})}]},pin);
 const revised=await h.turn(free,candidate);assert.equal(revised.outcome?.kind,'composed_report');
 await h.turn('Новый расчет: кредит 120000 рублей',loan([set('principalRubles','120000','120000 рублей')]));
 assert.ok(h.state.pending);assert.equal(scenarioPlan(h.state,'Вернись к сравнению t1')?.kind,'conflict');
 const restore='Отмени уточнение и вернись к сравнению t1',p=scenarioPlan(h.state,restore);assert.ok(p?.kind==='group');await h.turn(restore,p.intent);
 assert.equal(h.state.pending,null);assert.equal(h.state.history.at(-1)?.kind,'composed_report');
});

test('nested investment schedule patch leaves the other coupons, shocks and settings untouched',()=>{
 const old={instrument:'portfolio',taxRatePercent:'13',inflationPercent:'6',couponTreatment:'reinvest',returnBasis:'price',coupons:[{month:1,amountRubles:'500'},{month:3,amountRubles:'900'}],priceShocks:[{month:2,changePercent:'-10'}]};
 const a=resolveStructuredEdits('portfolio_cashflow','Добавь в список купоны в условиях выплат: 5: 100 рублей / 6: 200 рублей',{cashflow:old},['cashflow']);
 assert.equal(a.kind,'resolved');if(a.kind==='resolved')assert.deepEqual(a.edits[0]?.value,{...old,coupons:[...old.coupons,{month:5,amountRubles:'100'},{month:6,amountRubles:'200'}]});
 const b=resolveStructuredEdits('portfolio_cashflow','Удали элемент 2 из списка купоны в условиях выплат',{cashflow:old},['cashflow']);assert.equal(b.kind,'resolved');
 if(b.kind==='resolved')assert.deepEqual(b.edits[0]?.value,{...old,coupons:[old.coupons[0]]});
 const c=resolveStructuredEdits('portfolio_cashflow','Замени список изменения цены в условиях выплат: нет',{cashflow:old},['cashflow']);assert.equal(c.kind,'resolved');
 if(c.kind==='resolved')assert.deepEqual(c.edits[0]?.value,{...old,priceShocks:[]});
 assert.equal(resolveStructuredEdits('portfolio_cashflow','Замени список инфляция в условиях выплат: нет',{cashflow:old},['cashflow']).kind,'conflict');
});
test('pending alternatives permit a proven structural correction without losing the outstanding field',async()=>{
 const h=harness(),q='Сравни новые варианты: вариант 1: График накоплений: начальная сумма 100000 рублей; ставка 0%; пополнения в конце месяца 1: 1000 рублей / 3: 3000 рублей; вариант 2: Вклад: сумма 100000 рублей; ставка 12%; срок 12 месяцев; капитализация да';
 const start=localFreshScenarioIntent(h.state,q);assert.ok(start);
 const waiting=h.prepare(q,start);assert.equal(waiting.status,'waiting');if(waiting.status!=='waiting')assert.fail();
 assert.deepEqual(waiting.missing,['months']);
 const before=structuredClone(h.state);
 const edit='Замени элемент 2 в списке пополнения в конце месяца: 3: 5000 рублей',p=scalarContextIntent(h.state,edit);
 assert.ok(p?.action==='calculate');
 const spoof=structuredClone(p);(spoof.parameters.edits[0] as any).value=[{month:3,amountRubles:'5000'}];
 assert.equal(h.prepare(edit,spoof).status,'unsupported');assert.deepEqual(h.state,before);
 const changed=h.prepare(edit,p);assert.equal(changed.status,'waiting');
 if(changed.status==='waiting')assert.deepEqual(changed.missing,['months']);
 const term='12 месяцев',answer=scalarContextIntent(h.state,term);assert.ok(answer);
 const final=await h.turn(term,answer);assert.equal(final.outcome?.kind,'composed_report');
 const inputs=savedScenarioInputs(h.state.history.at(-1)!);
 assert.deepEqual(inputs?.map(i=>i.kind==='savings_schedule'?i.additions:i.kind),[[{month:1,amountRubles:'1000'},{month:3,amountRubles:'5000'}],'deposit']);
});
test('structural graph revision recalculates dependent facts and preserves untouched section inputs',async()=>{
 const h=harness(),first='Рассчитай график накоплений: начальная сумма 100000 рублей; ставка 0%; срок 12 месяцев; пополнения в конце месяца 1: 1000 рублей / 3: 3000 рублей',second='Рассчитай 10% от полученной суммы.';
 const q=first+'; '+second;
 const plan=envelope('report',{steps:[
  {key:'savings',sourceQuote:first,after:[],bindings:[],intent:envelope('calculate',{calculator:'savings_schedule',edits:[set('initialRubles','100000','100000 рублей'),set('annualRatePercent','0','0%'),set('months',12,'12 месяцев'),set('additions',[{month:1,amountRubles:'1000'},{month:3,amountRubles:'3000'}],'1: 1000 рублей / 3: 3000 рублей')]})},
  {key:'share',sourceQuote:second,after:['savings'],bindings:[{field:'baseRubles',step:'savings',fact:'ending'}],intent:envelope('calculate',{calculator:'percentage',edits:[set('percent','10','10%')]})}
 ]});
 const start=await h.turn(q,plan);assert.equal(start.outcome?.kind,'composed_report');
 if(start.outcome?.kind==='composed_report'){const s=start.outcome.sections[1];assert.ok(s?.kind==='bound_calculation');assert.equal((s.result as any).metrics[1].value,'1040000');}
 const before=h.state.history.at(-1)!;
 const edit='В разделе 1: добавь в список пополнения в конце месяца: 5: 6000 рублей',p=localReportRevision(h.state,edit);assert.ok(p?.action==='report');
 const prepared=ready(h.prepare(edit,p));assert.ok(prepared.kind==='composed_report');assert.deepEqual(prepared.revisionInfo?.affected,[1,2]);
 const outcome=await executeTask(prepared,h.services);h.finish(prepared,outcome);assert.equal(outcome.kind,'composed_report');
 if(outcome.kind==='composed_report'){const s=outcome.sections[1];assert.ok(s?.kind==='bound_calculation');assert.equal((s.result as any).metrics[1].value,'1100000');}
 assert.equal(before.kind,'composed_report');
 if(before.kind==='composed_report'){const s=before.graph?.sections[0];assert.ok(s?.kind==='calculation'&&s.input.kind==='savings_schedule');assert.equal(s.input.additions.length,2);}
 const forbidden='В разделе 2: исходная сумма 200000 рублей';assert.equal(localReportRevision(h.state,forbidden),null);
 assert.equal(h.reads,0);
});

test('structured patches cannot create an incompatible draft or target a non-calculation context',async()=>{
 const h=harness(),q='Удали элемент 1 из списка пополнения в конце месяца';
 assert.throws(()=>h.prepare(q,envelope('calculate',{calculator:'savings_schedule',edits:[]})),/TASK_CLARIFICATION_FIELD_CONFLICT/);
 assert.equal(h.state.history.length,0);
 const input={initialRubles:'100000',annualRatePercent:'0',months:12,additions:[{month:1,amountRubles:'1000'},{month:3,amountRubles:'3000'}]};
 assert.equal(resolveStructuredEdits('savings_schedule','Добавь в список пополнения в конце месяца: 3: 5000 рублей',input,['additions']).kind,'conflict');
 assert.equal(resolveStructuredEdits('savings_schedule','Добавь в список пополнения в конце месяца: 13: 5000 рублей',input,['additions']).kind,'conflict');
 const good=resolveStructuredEdits('savings_schedule','Замени список пополнения в конце месяца: 2: 1000 рублей',input,['additions']);
 assert.equal(good.kind,'resolved');if(good.kind==='resolved')assert.deepEqual(good.edits[0]?.value,[{month:2,amountRubles:'1000'}]);
});

test('atomic mixed structured changes validate the final horizon and preserve all unrelated assumptions',async()=>{
 const h=harness(),q='График накоплений: начальная сумма 100000 рублей; ставка 0%; срок 12 месяцев; пополнения в конце месяца 1: 1000 рублей / 3: 3000 рублей';
 await h.turn(q,envelope('calculate',{calculator:'savings_schedule',edits:[set('initialRubles','100000','100000 рублей'),set('annualRatePercent','0','0%'),set('months',12,'12 месяцев'),set('additions',[{month:1,amountRubles:'1000'},{month:3,amountRubles:'3000'}],'1: 1000 рублей / 3: 3000 рублей')]}));
 const change='Добавь в список пополнения в конце месяца: 15: 5000 рублей; измени срок на 18 месяцев; затем замени элемент 2 в списке пополнения в конце месяца: 3: 6000 рублей';
 const plan=scalarContextIntent(h.state,change);assert.ok(plan?.action==='calculate');
 const before=structuredClone(h.state);
 const bad='Добавь в список пополнения в конце месяца: 15: 5000 рублей; измени срок на 18 месяцев; удали операции';
 assert.equal(scalarContextIntent(h.state,bad),null);
 assert.throws(()=>h.prepare(bad,plan),/TASK_CLARIFICATION_FIELD_CONFLICT/);assert.deepEqual(h.state,before);
 const result=await h.turn(change,plan);assert.ok(result.outcome?.kind==='calculation');
 assert.equal(result.outcome.result.input.kind,'savings_schedule');
 if(result.outcome.result.input.kind==='savings_schedule'){assert.equal(result.outcome.result.input.months,18);assert.deepEqual(result.outcome.result.input.additions,[{month:1,amountRubles:'1000'},{month:3,amountRubles:'6000'},{month:15,amountRubles:'5000'}]);}
});
test('reviewed multi-variant revisions preserve exact coverage and reject dropping a known or conflicting edit',async()=>{
 const h=harness(),q='Сравни новые варианты: вариант 1: Вклад: сумма 100000 рублей; ставка 0%; срок 12 месяцев; капитализация да; вариант 2: Вклад: сумма 100000 рублей; ставка 12%; срок 12 месяцев; капитализация да';
 await h.turn(q,localFreshScenarioIntent(h.state,q));
 const a='Пересчитай варианты: вариант 1: ставка 6%',b='вариант 2: банк начислит девять процентов годовых вместо прежней ставки',question=a+'; '+b;
 assert.equal(scenarioPlan(h.state,question),null);
 const step=(key:string,sourceQuote:string,rate:string,quote:string)=>({key,sourceQuote,after:[],bindings:[],intent:envelope('calculate',{calculator:'deposit',edits:[set('annualRatePercent',rate,quote)]})});
 const candidate=envelope('report',{revision:'edit',steps:[step('v1',a,'6','6%'),step('v2',b,'9','девять процентов годовых')]},pin);
 const before=structuredClone(h.state);
 const missing=structuredClone(candidate) as any;missing.parameters.steps.pop();
 assert.equal(h.prepare(question,missing).status,'unsupported');assert.deepEqual(h.state,before);
 const wrong=structuredClone(candidate) as any;wrong.parameters.steps[0].intent.parameters.edits[0].value='7';
 assert.equal(h.prepare(question,wrong).status,'unsupported');assert.deepEqual(h.state,before);
 const result=await h.turn(question,candidate);assert.equal(result.outcome?.kind,'composed_report');
 assert.deepEqual(savedScenarioInputs(h.state.history.at(-1)!)?.map(i=>i.kind==='deposit'?i.annualRatePercent:null),['6','9']);
 assert.equal(scenarioPlan(h.state,'Пересчитай варианты: вариант 1: ставка 6% или 7%; вариант 2: банк начислит девять процентов годовых')?.kind,'conflict');
});

test('explicit typed multi-level calculation graph proves every source, field and independent action',async()=>{
 const h=harness(),q='Вклад 100000 рублей под 0% на 12 месяцев с капитализацией. График накоплений: начальная сумма из раздела 1 (итог вклада), ставка 0%, срок 12 месяцев, пополнения в конце месяца 1: 2000 рублей. Процент от суммы: сумма из раздела 2 (итог накоплений), процент 10%.';
 const plan=explicitDependencyIntent(h.state,{...h.env,question:q});assert.ok(plan);
 const before=structuredClone(h.state),wrong=structuredClone(plan);
 const forged=structuredClone(plan) as any;forged.parameters.steps[1].bindings[0].explicitCapital=true;
 assert.throws(()=>h.prepare(q,forged),/INTENT_PROTOTYPE_INVALID/);assert.deepEqual(h.state,before);
 wrong.parameters.steps[2]!.bindings[0]!.step='s1';wrong.parameters.steps[2]!.after=['s1'];
 assert.equal(h.prepare(q,wrong).status,'unsupported');assert.deepEqual(h.state,before);
 const result=await h.turn(q,plan);assert.ok(result.outcome?.kind==='composed_report');
 const [a,b,c]=result.outcome.sections;
 assert.ok(a?.kind==='calculation'&&b?.kind==='bound_calculation'&&c?.kind==='bound_calculation');
 assert.equal((b.result as any).metrics[2].value,'10200000');
 assert.equal((c.result as any).metrics[1].value,'1020000');
 const edit='В разделе 1: сумма вклада 200000 рублей',p=localReportRevision(h.state,edit);assert.ok(p);
 const revised=ready(h.prepare(edit,p));assert.ok(revised.kind==='composed_report');assert.deepEqual(revised.revisionInfo?.affected,[1,2,3]);
 const next=await executeTask(revised,h.services);h.finish(revised,next);
 assert.ok(next.kind==='composed_report'&&next.sections[2]?.kind==='bound_calculation');assert.equal((next.sections[2].result as any).metrics[1].value,'2020000');
 const back='Вернись к отчёту t1',restore=localReportRevision(h.state,back);assert.ok(restore);
 const restored=await h.turn(back,restore);assert.ok(restored.outcome?.kind==='composed_report'&&restored.outcome.sections[2]?.kind==='bound_calculation');
 assert.equal((restored.outcome.sections[2].result as any).metrics[1].value,'1020000');
 assert.equal(h.reads,0);
});
test('explicit dependencies reject forward references, missing actions and mismatched financial fact roles',()=>{
 const h=harness(),first='Вклад 100000 рублей под 0% на 12 месяцев с капитализацией.';
 for(const second of ['Процент от суммы: сумма из раздела 2 (итог), процент 10%.','Процент от суммы: сумма из раздела 1 (несуществующий факт), процент 10%.','Процент от суммы: сумма из раздела 1 (итог), процент 10% и удали операции.']){
  assert.equal(explicitDependencyIntent(h.state,{...h.env,question:first+' '+second}),null);
 }
 const q='Расходы за октябрь 2025. Финансовая подушка: ежемесячные расходы из раздела 1 (среднемесячные доходы), запас 3 месяца, доступно 0 рублей.';
 assert.equal(explicitDependencyIntent(h.state,{...h.env,question:q}),null);
 const unsafe='Расходы за октябрь 2025. График накоплений: начальная сумма из раздела 1 (сумма по операциям), ставка 0%, срок 12 месяцев, пополнения в конце месяца 1: 100 рублей.';
 const plan=explicitDependencyIntent(h.state,{...h.env,question:unsafe});assert.ok(plan);
 assert.equal(h.prepare(unsafe,plan).status,'unsupported');
});

test('unrelated ledger mutations in any selected variant are not downgraded to a semantic correction',async()=>{
 const h=harness(),q='Сравни новые варианты: вариант 1: Вклад: сумма 100000 рублей; ставка 0%; срок 12 месяцев; капитализация да; вариант 2: Вклад: сумма 100000 рублей; ставка 12%; срок 12 месяцев; капитализация да';
 await h.turn(q,localFreshScenarioIntent(h.state,q));
 for(const action of ['удали операции','исключи эти транзакции','назначь выбранные категории','измени правило','покажи расходы за октябрь']){
  assert.equal(scenarioPlan(h.state,'Пересчитай варианты: вариант 1: ставка 6%; вариант 2: ставка 9% и '+action)?.kind,'conflict',action);
 }
});


test('financial completion rejects altered ordered results and inputs without repeating a successful execution',async()=>{
 const h=harness(),p=ready(h.prepare('120000, 12%, 12 месяцев',initial()));
 const out=await executeTask(p,h.services);
 if(out.kind!=='loan')assert.fail('loan');
 const before=structuredClone(h.state);
 const original=out.results[0]!.rows[0]!.paymentMinor;
 out.results[0]!.rows[0]!.paymentMinor='1';
 assert.throws(()=>h.finish(p,out),/TASK_RESULT_KIND_MISMATCH/);assert.deepEqual(h.state,before);
 out.results[0]!.rows[0]!.paymentMinor=original;
 out.results.reverse();
 assert.throws(()=>h.finish(p,out),/TASK_RESULT_KIND_MISMATCH/);assert.deepEqual(h.state,before);
 out.results.reverse();
 assert.ok(h.finish(p,out).applied);
});


test('metric-only clarification cannot be reclassified as a new task or mutate the saved query',async()=>{
 const h=harness();
 assert.equal(h.prepare('Октябрь 2025 по категориям',read(null,[{field:'period',op:'set',expression:'Октябрь 2025'}],{mode:'new'},'category')).status,'waiting');
 const answer={mode:'answer',clarification:h.state.pending!.handle,option:null};
 const saved=structuredClone(h.state);
 const malicious=[
  read('income',[],answer),
  read('expenses',[],{mode:'new'}),
  read('expenses',[{field:'accounts',op:'clear'}],answer),
  read('expenses',[],answer,'operation'),
  {...read('expenses',[],answer),parameters:{...read('expenses',[],answer).parameters,options:{topN:1}}},
 ];
 for(const candidate of malicious){
  assert.throws(()=>h.prepare('Расходы',candidate),/TASK_CLARIFICATION_FIELD_CONFLICT/);
  assert.deepEqual(h.state,saved);
 }
 await h.turn('Расходы',read('expenses',[],answer));
 const result=h.state.history.at(-1)!;
 assert.equal(result.kind,'read');if(result.kind!=='read')return;
 assert.deepEqual(result.node.query.filter,{accountIds:[account],from:'2025-10-01',through:'2025-10-31'});
 assert.equal(result.node.query.grouping,'category');
});
test('pending fixed operation selection cannot widen when UI selection changes before metric answer',async()=>{
 const h=harness(),a=rows[0]!.id,b=rows[1]!.id,c=rows[2]!.id;
 h.env.global={revision:0,filter:{operationIds:[a,b]},touched:{}};
 assert.equal(h.prepare('Октябрь 2025',read(null,[{field:'period',op:'set',expression:'Октябрь 2025'}])).status,'waiting');
 h.env.global={revision:1,filter:{operationIds:[a,c]},touched:{}};
 await h.turn('Расходы',read('expenses',[],{mode:'answer',clarification:h.state.pending!.handle,option:null}));
 const first=h.state.history.at(-1)!;assert.equal(first.kind,'read');if(first.kind!=='read')return;
 assert.deepEqual(first.node.query.filter.operationIds,[a]);assert.deepEqual(first.node.fixedOperationIds,[a]);
 h.env.global={revision:2,filter:{},touched:{}};
 await h.turn('Те же условия',read(null,[],pin));
 const second=h.state.history.at(-1)!;assert.equal(second.kind,'read');if(second.kind==='read')assert.deepEqual(second.node.query.filter.operationIds,[a]);
});
test('pinned read adopts newly imposed fixed selection and never expands after it is cleared',async()=>{
 const h=harness(),a=rows[0]!.id,b=rows[1]!.id;
 await h.turn('Октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'Октябрь 2025'}]));
 h.env.global={revision:1,filter:{accountIds:[account],operationIds:[a,b]},touched:{}};
 await h.turn('Те же условия',read(null,[],pin));
 const first=h.state.history.at(-1)!;assert.equal(first.kind,'read');if(first.kind!=='read')return;
 assert.deepEqual(first.node.fixedOperationIds,[a,b]);
 h.env.global={revision:2,filter:{accountIds:[account]},touched:{}};
 await h.turn('Те же условия',read(null,[],pin));
 const second=h.state.history.at(-1)!;assert.equal(second.kind,'read');if(second.kind==='read')assert.deepEqual(second.node.query.filter.operationIds,[a,b]);
});
test('explicit fresh task markers isolate local and reviewed report paths, retaining history',async()=>{
 for(const marker of ['Новый вопрос:','Начнем новый вопрос:','Новая тема,','Новая задача:','Отдельная задача:','Новый расчёт:']){
  const h=harness();
  await h.turn('Октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'Октябрь 2025'}],{mode:'new'},'category'));
  const question=marker+' Покажи доходы за сентябрь 2026';
  const env={...h.env,question};
  const candidate=localReportIntent(env,h.state);assert.ok(candidate,marker);assert.equal(candidate.binding.mode,'new');
  const before=structuredClone(h.state);
  assert.throws(()=>h.prepare(question,read('income',[{field:'period',op:'set',expression:'сентябрь 2026'}],keep)),/TASK_CONTEXT_DECISION_CONFLICT/);
  assert.deepEqual(h.state,before);
  await h.turn(question,candidate);
  const latest=h.state.history.at(-1)!;assert.equal(h.state.history.length,2);
  if(latest.kind!=='read')assert.fail('read');
  assert.equal(latest.node.parent,null);assert.equal(latest.node.query.metric,'income');assert.equal(latest.node.query.grouping,'none');
  assert.equal(latest.node.query.filter.from,'2026-09-01');
  assert.equal(h.state.history[0]?.handle,'t1');
 }
});
test('explicit new task abandons pending calculation only after valid preparation',async()=>{
 const h=harness();
 assert.equal(h.prepare('Кредит на 12 месяцев',loan([set('months',12,'12 месяцев')])).status,'waiting');
 const saved=structuredClone(h.state);
 assert.throws(()=>h.prepare('Новый вопрос: доходы',read('income',[],keep)),/TASK_CONTEXT_DECISION_CONFLICT/);
 assert.deepEqual(h.state,saved);
 await h.turn('Новый вопрос: доходы за сентябрь 2026',read('income',[{field:'period',op:'set',expression:'сентябрь 2026'}]));
 assert.equal(h.state.pending,null);assert.equal(h.state.history.length,1);assert.equal(h.state.history[0]?.kind,'read');
});

test('fresh task parsing keeps source-only semantic proofs while isolating local loan and calculator context',async()=>{
 const h=harness();
 await h.turn('120000, 12%, 12 месяцев',initial());
 const q='Отдельная задача: 10% от 100000 рублей';
 const candidate=localCalculatorIntent(q,h.state);assert.ok(candidate);assert.equal(candidate.binding.mode,'new');
 const first=await h.turn(q,candidate);
 assert.equal(first.outcome?.kind,'calculation');if(first.outcome?.kind==='calculation')assert.equal(first.outcome.result.input.kind,'percentage');
 const q2='Новый расчёт: кредит 60000 рублей под 0% на 6 месяцев';
 const next=localLoanIntent(q2,h.state)??localCalculatorIntent(q2,h.state);assert.ok(next);assert.equal(next.binding.mode,'new');
 const second=await h.turn(q2,next);
 assert.equal(second.outcome?.kind,'loan');if(second.outcome?.kind==='loan')assert.ok(second.outcome.results.every(r=>r.principalMinor==='6000000'&&r.months===6));
 const p=ready(h.prepare('Новая тема: сколько расходов за октябрь 2025',read('gross_expenses',[{field:'period',op:'set',expression:'октябрь 2025'}])));
 if(p.kind!=='read')assert.fail('read');
 assert.equal(p.node.query.metric,'expenses');assert.equal(p.node.parent,null);
});

// Regression: exact cardinality is a typed source parameter, not a hard-coded top three.
test('category-share cardinality is source-bound across ordinary forms and validated by the compiler',()=>{
 for(const [phrase,n] of [['Какая доля расходов приходится на одну крупнейшую категорию',1],['Покажи долю одной крупнейшей категории в общих расходах',1],['Какая доля расходов приходится на 2 крупнейшие категории',2],['Какая доля расходов приходится на три крупнейшие категории',3],['Посчитай долю пяти крупнейших категорий во всех расходах',5],['Покажи долю 12 крупнейших категорий в общих расходах',12],['Какая доля расходов приходится на 50 крупнейших категорий',50]] as const){
  const h=harness(),question=phrase+' за октябрь 2026',env={...h.env,question};
  const spec=analyticalReadSpec(question,env.date);assert.equal(spec?.parameters.options.topN,n,question);
  const intent=localReportIntent(env,h.state);assert.equal(intent?.action,'read',question);if(intent?.action!=='read')assert.fail(question);
  const wrong=structuredClone(intent);wrong.parameters.options.topN=n===2?3:2;
  const prepared=ready(h.prepare(question,intent));assert.equal(prepared.kind,'read');if(prepared.kind!=='read')assert.fail();
  assert.equal(prepared.node.query.options?.analysisMode,'top_category_share');assert.equal(prepared.node.query.options?.topN,n);
  const other=harness();assert.throws(()=>other.prepare(question,wrong),/TASK_ANALYSIS_SCOPE_CONFLICT/);
 }
 for(const phrase of ['Какая доля расходов приходится на 0 крупнейших категорий','Какая доля расходов приходится на 51 крупнейшую категорию','Не показывай долю 3 крупнейших категорий в общих расходах','Какая доля расходов приходится на 2 крупнейшие категории без такси'])assert.equal(analyticalReadSpec(phrase,'2026-11-25'),null,phrase);
});
test('gross expense terminology resolves independently of preceding net-expense state',async()=>{
 const h=harness();await h.turn('Расходы за октябрь 2025',read('expenses',[{field:'period',op:'set',expression:'октябрь 2025'}]));
 for(const phrase of ['Покажи валовые расходы за ноябрь 2025','Покажи расходы до возвратов за ноябрь 2025','Покажи расходы без вычета возвратов за ноябрь 2025']){
  const intent=localReportIntent({...h.env,question:phrase},h.state);assert.equal(intent?.action,'read',phrase);if(intent?.action!=='read')assert.fail(phrase);
  assert.equal(intent.binding.mode,'new');assert.equal(intent.parameters.metric,'gross_expenses');
 }
});

test('market-only compiler rejects a commercial source and preserves normal manual calculation',async()=>{
 const h=harness();h.env.marketSourcesOnly=true;
 const before=h.state;
 const bank=h.prepare('Покажи предложения по вкладам в Сбере',envelope('source',{kind:'bank_offers',product:'deposit',banks:['sber']}));
 assert.equal(bank.status,'unsupported');
 if(bank.status==='unsupported')assert.equal(bank.code,'TASK_BANK_PRODUCT_LOOKUP_OUT_OF_SCOPE');
 assert.deepEqual(h.state,before);
 const result=await h.turn('Кредит 120000 рублей под 12% на 12 месяцев',initial());
 assert.equal(result.outcome?.kind,'loan');
});
