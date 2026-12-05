import {test} from 'node:test';
import assert from 'node:assert/strict';
import {goalBudgetQueries,buildGoalBudget,goalBudgetText,asksGoalBudget,goalBudgetFresh} from '../src/next/goal-budget.ts';
import type {Environment} from '../src/next/tasks.ts';
import type {WidgetResult} from '../../finance-core/src/overview.ts';
const env={date:'2026-12-05',global:{revision:1,filter:{},touched:{}},dataRevision:'d1',accessRevision:'a1',timezone:'Europe/Moscow'} as Environment;
test('historical budget uses three full months, net expenses plus principal, and no inferred coverage',()=>{
 const queries=goalBudgetQueries(env)!;
 assert.equal(queries[0]!.query.filter.from,'2026-09-01');assert.equal(queries[0]!.query.filter.through,'2026-11-30');
 const values:Record<string,string[]>={income:['20000000','20000000','20000000'],expenses:['7000000','9000000','8000000'],loan_principal:['1000000','1000000','1000000'],unresolved:['0','0','0'],other_transfers_out:['0','0','0'],cash_out:['0','0','0'],operation_count:['10','12','9']};
 const make=()=>queries.map(({query},i)=>{const v=values[query.metric]!,totals={[query.metric]:v.reduce((a,b)=>a+BigInt(b),0n).toString()};return {filter:query.filter,comparisonFilter:null,granularity:'month',totals,points:i===7?[{key:'a',label:'Продукты',values:{expenses:'10000000'}}]:v.map((n,j)=>({key:['2026-09-01','2026-10-01','2026-11-01'][j],values:{[query.metric]:n}}))} as unknown as WidgetResult;});
 const evidence=buildGoalBudget(queries,make(),env);assert.equal(evidence.averageOutflowMinor,'9000000');assert.equal(evidence.maximumOutflowMinor,'10000000');assert.equal(evidence.minimumRemainingMinor,'10000000');assert.equal(evidence.eligible,true);
 assert.match(goalBudgetText(evidence,'200000'),/используй рассчитанный бюджет/);assert.equal(goalBudgetFresh(evidence,{...env,dataRevision:'d2'}),false);
 values.unresolved=['0','100','0'];assert.equal(buildGoalBudget(queries,make(),env).eligible,false);
 values.unresolved=['0','0','0'];values.operation_count=['0','12','9'];assert.equal(buildGoalBudget(queries,make(),env).eligible,false);
 assert.equal(goalBudgetQueries({...env,global:{...env.global,filter:{search:'test'}}}),null);
 assert.ok(asksGoalBudget('Проанализируй мои расходы'));assert.ok(!asksGoalBudget('Проанализируй мои расходы и удали операции'));
});
