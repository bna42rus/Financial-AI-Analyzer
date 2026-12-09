import {test} from 'node:test';
import assert from 'node:assert/strict';
import {goalBudgetQueries,buildGoalBudget,goalBudgetText,goalBudgetQualityText,asksGoalBudget,goalBudgetFresh,confirmedGoalBudgetFresh,confirmedGoalBudgetSource} from '../src/next/goal-budget.ts';
import {emptyState,prepareTask,executeTask,finishTask} from '../src/next/tasks.ts';
import type {Environment} from '../src/next/tasks.ts';
import {intentVersion} from '../src/next/intent.ts';
import {id,scope,catalog,rows,account} from './fixtures/next-finances.ts';
import {evaluateBudgetRead,budgetForecastQuality} from '../src/budget-evaluation.ts';
import type {Budget} from '../../finance-core/src/budgets.ts';
import type {WidgetResult} from '../../finance-core/src/overview.ts';
import {statementCoverage} from '../../finance-core/src/statement-coverage.ts';
const env={date:'2026-12-05',global:{revision:1,filter:{},touched:{}},dataRevision:'d1',accessRevision:'a1',timezone:'Europe/Moscow'} as Environment;
test('historical budget uses three full months, net expenses plus principal, and no inferred coverage',()=>{
 const queries=goalBudgetQueries(env)!;
 assert.deepEqual(queries[2]!.query.filter.roles,['neutral','unresolved']);
 assert.equal(queries[0]!.query.filter.from,'2026-09-01');assert.equal(queries[0]!.query.filter.through,'2026-11-30');
 const values:Record<string,string[]>={income:['20000000','20000000','20000000'],expenses:['7000000','9000000','8000000'],loan_principal:['1000000','1000000','1000000'],unresolved:['0','0','0'],other_transfers_out:['0','0','0'],cash_out:['0','0','0'],operation_count:['10','12','9'],gross_expenses:['7500000','9200000','8300000']};
 const make=()=>queries.map(({query},i)=>{const v=values[query.metric]!,totals={[query.metric]:v.reduce((a,b)=>a+BigInt(b),0n).toString()};return {filter:query.filter,comparisonFilter:null,granularity:'month',operationCount:31,totals,points:i===7?[{key:'a',label:'Продукты',values:{expenses:'10000000'}}]:v.map((n,j)=>({key:['2026-09-01','2026-10-01','2026-11-01'][j],values:{[query.metric]:n}}))} as unknown as WidgetResult;});
 const evidence=buildGoalBudget(queries,make(),env);assert.equal(evidence.averageOutflowMinor,'9000000');assert.equal(evidence.maximumOutflowMinor,'10000000');assert.equal(evidence.minimumRemainingMinor,'10000000');assert.equal(evidence.eligible,true);
 assert.deepEqual(evidence.stress,{minimumIncomeMinor:'20000000',maximumOutflowMinor:'10000000',conservativeRemainingMinor:'10000000',medianOutflowMinor:'9000000',peakAboveMedianMinor:'1000000',reserveScenarios:[{months:1,targetMinor:'10000000'},{months:3,targetMinor:'30000000'},{months:6,targetMinor:'60000000'}]});
 assert.match(goalBudgetText(evidence,'200000'),/Условные варианты резерва/);
 assert.equal(evidence.coverageAssessment?.status,'unverified');
 assert.equal(goalBudgetFresh({...evidence,calculationBasis:undefined},env),false);
 const source=confirmedGoalBudgetSource(evidence,'100000.00');
 assert.equal(confirmedGoalBudgetFresh(source,env),true);
 assert.equal(confirmedGoalBudgetFresh({...source,calculationBasis:undefined},env),false);
 const lostRole=structuredClone(make());delete lostRole[2]!.filter.roles;
 assert.throws(()=>buildGoalBudget(goalBudgetQueries(env)!,lostRole,env),/TASK_GOAL_BUDGET_RESULT_INVALID/);
 assert.ok(evidence.monthlyCoverage?.every(a=>a.status==='unverified'));
 const range={from:'2026-09-01',through:'2026-11-30'};
 const results=make();
 results[0]!.statementCoverage=statementCoverage(range,[{id:'a',name:'Счёт'}],[{accountId:'a',fileId:'f',from:'2026-09-01',through:'2026-10-31',reconciled:true}]);
 const partial=buildGoalBudget(queries,results,env);
 assert.equal(partial.coverageAssessment?.status,'partial');
 assert.deepEqual(partial.monthlyCoverage?.map(a=>a.status),['reconciled','reconciled','unverified']);
 assert.match(goalBudgetText(partial,'200000'),/без подтверждения полного бюджета/);
 assert.equal(partial.eligible,true); // Explicit conditional user approval, not full coverage.
 results[0]!.statementCoverage.accounts[0]!.coveredDays=91;
 assert.throws(()=>buildGoalBudget(queries,results,env),/TASK_GOAL_BUDGET_RESULT_INVALID/);
 assert.equal(queries.length,9);assert.equal(queries[0]!.query.options?.purpose,'recurring');assert.equal(queries.at(-1)!.query.metric,'gross_expenses');assert.equal(evidence.grossExpensesMinor,'25000000');assert.equal(evidence.expenseReductionsMinor,'1000000');
 const quality=goalBudgetQualityText(evidence);assert.match(quality,/3 из 3 месяцев с операциями, всего 31/);assert.match(quality,/не доказывает полноту выписок/);assert.match(quality,/Медианный месяц по расходам/);assert.match(quality,/не доказательство/);
 assert.match(goalBudgetText(evidence,'200000'),/используй рассчитанный бюджет/);assert.equal(goalBudgetFresh(evidence,{...env,dataRevision:'d2'}),false);
 values.gross_expenses=['1','1','1'];assert.throws(()=>buildGoalBudget(queries,make(),env),/TASK_GOAL_BUDGET_RESULT_INVALID/);values.gross_expenses=['7500000','9200000','8300000'];
 values.unresolved=['0','100','0'];assert.equal(buildGoalBudget(queries,make(),env).eligible,false);
 assert.equal(buildGoalBudget(queries,make(),env).stress,undefined);
 values.unresolved=['0','0','0'];values.expenses=['-100','9000000','8000000'];
 const refunded=buildGoalBudget(queries,make(),env);assert.equal(refunded.eligible,false);assert.equal(refunded.stress,undefined);
 assert.ok(refunded.issues.some(x=>x.includes('Возвраты превышают')));
 values.expenses=['7000000','9000000','8000000'];
 const changed=structuredClone(queries);changed[1]!.query.filter={...changed[1]!.query.filter,accountIds:[account]};
 assert.throws(()=>buildGoalBudget(changed,make(),env),/TASK_GOAL_BUDGET_RESULT_INVALID/);
 const incorrect=structuredClone(queries);incorrect[0]!.query.grouping='category';
 assert.throws(()=>buildGoalBudget(incorrect,make(),env),/TASK_GOAL_BUDGET_RESULT_INVALID/);
 assert.throws(()=>buildGoalBudget(queries,make(),{...env,date:'2027-01-01'}),/TASK_GOAL_BUDGET_RESULT_INVALID/);
 values.unresolved=['0','0','0'];values.operation_count=['0','12','9'];assert.equal(buildGoalBudget(queries,make(),env).eligible,false);
 values.income=['0','20000000','20000000'];values.expenses=['0','9000000','8000000'];values.loan_principal=['0','1000000','1000000'];values.gross_expenses=['0','9200000','8300000'];
 const missing=make();assert.equal(buildGoalBudget(queries,missing,env).stress,undefined);
 const verified=make();verified[0]!.statementCoverage=statementCoverage(range,[{id:'a',name:'Счёт'}],[{...range,accountId:'a',fileId:'f',reconciled:true}]);
 const zero=buildGoalBudget(queries,verified,env);assert.equal(zero.issues.length,0);assert.equal(zero.eligible,false);assert.equal(zero.stress?.minimumIncomeMinor,'0');assert.equal(zero.stress?.conservativeRemainingMinor,'-10000000');assert.match(goalBudgetQualityText(zero),/месяц без учтённого дохода/);
 values.expenses=['1','9000000','8000000'];const impossible=make();impossible[0]!.statementCoverage=verified[0]!.statementCoverage;assert.equal(buildGoalBudget(queries,impossible,env).stress,undefined);
 assert.equal(goalBudgetQueries({...env,global:{...env.global,filter:{search:'test'}}}),null);
 assert.ok(asksGoalBudget('Проанализируй мои расходы'));assert.ok(!asksGoalBudget('Проанализируй мои расходы и удали операции'));
});

test('confirmed historical budget applies only to the same current goal and revision',async()=>{
 const base:Environment={...env,scope,catalog,requestId:id(201),question:'Хочу накопить 3500000 рублей, зарплата 200к, сколько откладывать? Накоплено 50000 рублей'};
 const goal=(binding:unknown,edits:unknown[]=[])=>({version:intentVersion,action:'goal',binding,presentation:{format:'auto',detail:'normal'},parameters:{purpose:null,edits}});
 const opened=prepareTask(emptyState(scope),base,goal({mode:'new'}));
 assert.equal(opened.status,'waiting');
 const answer=(s:typeof opened.state)=>({mode:'answer',clarification:s.pending!.handle,option:null});
 const reading={...base,requestId:id(202),question:'Проанализируй мои расходы'};
 const p=prepareTask(opened.state,reading,goal(answer(opened.state)));
 if(p.status!=='ready'||p.task.kind!=='read_report')assert.fail('read');
 const values:Record<string,string[]>={income:['20000000','20000000','20000000'],expenses:['7000000','9000000','8000000'],loan_principal:['1000000','1000000','1000000'],unresolved:['0','0','0'],other_transfers_out:['0','0','0'],cash_out:['0','0','0'],operation_count:['10','12','9'],gross_expenses:['7500000','9200000','8300000']};
 const results=p.task.queries.map(({query},i)=>{const v=values[query.metric]!,totals={[query.metric]:v.reduce((a,b)=>a+BigInt(b),0n).toString()};return {filter:query.filter,comparisonFilter:null,granularity:'month',operationCount:31,totals,points:i===7?[{key:'a',label:'Продукты',values:{expenses:'10000000'}}]:v.map((n,j)=>({key:['2026-09-01','2026-10-01','2026-11-01'][j],values:{[query.metric]:n}}))} as unknown as WidgetResult;});
 const outcome=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('expected report read'),readReport:async()=>results});
 const done=finishTask(p.state,reading,p.task,outcome).state;
 assert.equal(done.history.at(-1)?.requestId,reading.requestId);
 if(done.pending?.draft.kind!=='goal')assert.fail('retained goal');
 assert.equal(done.pending.draft.values.monthlyLivingRubles,undefined);
 assert.ok(done.pending.draft.budgetCandidate?.eligible);
 const confirm={...base,requestId:id(203),question:'Используй рассчитанный бюджет'};
 assert.throws(()=>prepareTask(done,{...confirm,dataRevision:'d2'},goal(answer(done))),/TASK_GOAL_BUDGET_CONFIRMATION_REQUIRED/);
 assert.throws(()=>prepareTask(done,{...confirm,accessRevision:'a2'},goal(answer(done))),/TASK_GOAL_BUDGET_CONFIRMATION_REQUIRED/);
 const confirmed=prepareTask(done,confirm,goal(answer(done)));
 if(confirmed.status!=='ready'||confirmed.task.kind!=='calculation')assert.fail('accepted calculation');
 assert.equal(confirmed.task.goal?.draft.budgetSource?.amountRubles,'100000.00');
 assert.equal(confirmed.task.goal?.draft.values.targetRubles,'3500000.00');
 const result=await executeTask(confirmed.task,{guard:async()=>{},read:async()=>assert.fail('no second read')});
 if(result.kind!=='calculation'||!('metrics' in result.result))assert.fail('calculation');
 assert.equal(result.result.metrics[1]!.value,'10000000');assert.equal(result.result.metrics[2]!.value,'35');
 const completed=finishTask(confirmed.state,confirm,confirmed.task,result).state;
 const stale=prepareTask(completed,{...confirm,requestId:id(204),dataRevision:'d2',question:'Сравни способы накопления'},goal({mode:'continue',conditions:'pin'}));
 assert.equal(stale.status,'waiting');if(stale.status!=='waiting'||stale.state.pending?.draft.kind!=='goal')assert.fail('stale budget');
 assert.equal(stale.state.pending.draft.values.monthlyLivingRubles,undefined);assert.equal(stale.state.pending.draft.values.targetRubles,'3500000.00');
});


test('historical budget selects three actual completed calendar months across year and leap boundaries',()=>{
 for(const [date,from,through] of [
  ['2027-01-01','2026-10-01','2026-12-31'],
  ['2024-03-20','2023-12-01','2024-02-29'],
  ['0099-03-01','0098-12-01','0099-02-28']
 ]){
  const q=goalBudgetQueries({...env,date:date!},true)!;
  assert.equal(q[0]!.query.filter.from,from);assert.equal(q[0]!.query.filter.through,through);
  assert.equal(q[8]!.query.filter.from,from);assert.equal(q[10]!.query.filter.through,through);
 }
 assert.throws(()=>goalBudgetQueries({...env,date:'2026-02-30'}));
});
test('forecast and weekly estimates use the same as-of facts and dependencies, excluding later operations',()=>{
 const b:Budget={id:id(90),name:'Бюджет',enabled:true,definition:{filter:{accountIds:[account]},basis:'net',period:{kind:'fixed',from:'2025-10-01',through:'2025-10-31'},timezone:'Europe/Moscow'},limits:[{from:'2025-10-01',limitMinor:'31000'}],dependencyStatus:'ready',revision:'0'};
 const data={state:{...catalog,generation:'g1',revision:'d1'},operations:rows},now=new Date('2025-11-01T12:00:00Z');
 const forecast=evaluateBudgetRead(data,[b],{date:'2025-10-10'},now,'forecast');
 const item=forecast.value.items[0]!;
 assert.deepEqual(item.period,{from:'2025-10-01',through:'2025-10-31',next:null});
 assert.equal(item.filter.through,'2025-10-10');
 assert.equal(item.indicator!.usedMinor,'15000');assert.equal(item.summary.netExpensesMinor,'15000');
 assert.deepEqual(item.projection,{asOf:'2025-10-10',observedMinor:'15000',elapsedDays:10,periodDays:31,projectedMinor:'46500',overMinor:'15500'});
 assert.deepEqual(forecast.dependencyIds,[rows[2]!.id]);
 const weekly=evaluateBudgetRead(data,[b],{date:'2025-10-10'},now,'weekly');
 assert.equal(weekly.value.items[0]!.weeklyMinor,'5333');
 assert.equal(weekly.value.items[0]!.indicator!.remainingMinor,'16000');
 assert.deepEqual(weekly.dependencyIds,forecast.dependencyIds);
 const actual=evaluateBudgetRead(data,[b],{date:'2025-10-10'},now);
 assert.equal(actual.value.items[0]!.indicator!.usedMinor,'16800');
 assert.equal(actual.dependencyIds.length,2);
 const before=evaluateBudgetRead(data,[b],{date:'2025-09-30'},now,'forecast');
 assert.equal(before.value.items[0]!.indicator!.usedMinor,'0');
 assert.equal(before.value.items[0]!.projection,undefined);assert.deepEqual(before.dependencyIds,[]);
 assert.throws(()=>budgetForecastQuality(b,data,item.period,'2025-09-30','forecast',()=>undefined,'31000'),/BUDGET_FORECAST_RANGE_INVALID/);
 const end=evaluateBudgetRead(data,[b],{date:'2025-10-31'},now,'weekly');
 assert.equal(end.value.items[0]!.weeklyMinor,undefined);
 assert.equal(end.value.items[0]!.indicator!.usedMinor,'16800');
});
