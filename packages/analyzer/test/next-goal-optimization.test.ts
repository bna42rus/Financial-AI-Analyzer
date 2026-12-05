import {test} from 'node:test';
import assert from 'node:assert/strict';
import {goalBudgetQueries,buildGoalBudget,asksGoalOptimization} from '../src/next/goal-budget.ts';
import {expenseOptimization,expenseOptimizationText} from '../src/next/goal-optimization.ts';
import {mergeGoal} from '../src/next/goal-context.ts';
import type {Environment} from '../src/next/tasks.ts';
import type {WidgetResult} from '../../finance-core/src/overview.ts';
const env={date:'2026-12-05',global:{revision:1,filter:{},touched:{}},dataRevision:'d1',accessRevision:'a1',timezone:'Europe/Moscow'} as Environment;
function evidence(deficit=false){
 const queries=goalBudgetQueries(env,true)!;
 const values:Record<string,string[]>={income:deficit?['8500000','8500000','8500000']:['20000000','20000000','20000000'],expenses:['7000000','9000000','8000000'],loan_principal:['1000000','1000000','1000000'],unresolved:['0','0','0'],other_transfers_out:['0','0','0'],cash_out:['0','0','0'],operation_count:['10','12','9']};
 const results=queries.map(({query},i)=>{
  const v=values[query.metric]!,totals={[query.metric]:i<8?v.reduce((a,b)=>a+BigInt(b),0n).toString():v[i-8]!};
  const points=i<7?v.map((n,j)=>({key:['2026-09-01','2026-10-01','2026-11-01'][j],values:{[query.metric]:n}})):i===7?[]:[
    {key:'food',label:'Продукты',values:{expenses:String(BigInt(v[i-8]!)-BigInt(['2000000','2500000','3000000'][i-8]!)-(i===9?500000n:0n))}},
    {key:'cafe',label:'Еда вне дома',values:{expenses:['2000000','2500000','3000000'][i-8]!}},
    ...(i===9?[{key:'hobby',label:'Развлечения',values:{expenses:'500000'}}]:[])
  ];
  return {filter:query.filter,comparisonFilter:null,granularity:'month',totals,points,groupCount:points.length} as unknown as WidgetResult;
 });
 return buildGoalBudget(queries,results,env);
}
const draft=mergeGoal({purpose:null,edits:[]},'Хочу накопить 3500000 рублей, зарплата 200к, накоплено 50000 рублей, на жизнь 100000 рублей, сколько откладывать?');
test('category scenarios use a conservative recurring base and preserve goal and essential expenses',()=>{
 const e=evidence(),before=structuredClone(draft);
 assert.deepEqual(e.optimization?.recurring,[{label:'Еда вне дома',monthlyMinor:['2000000','2500000','3000000'],minimumMinor:'2000000'}]);
 assert.deepEqual(e.optimization?.observedOnly,[{label:'Развлечения',observedMonths:1}]);
 const p=expenseOptimization(draft,e);
 assert.deepEqual(p.scenarios.map(s=>[s.percent,s.savingMinor,s.availableMinor,s.months]),[[0,'0','10000000',35],[10,'200000','10200000',34],[20,'400000','10400000',34]]);
 assert.deepEqual(draft,before);
 assert.match(expenseOptimizationText(draft,e),/альтернативные сценарии/);
 assert.equal(expenseOptimization(draft,{...e,issues:['missing']}).scenarios.length,0);
 assert.equal(expenseOptimization({...draft,values:{...draft.values,monthlyLivingRubles:'1000'}},e).scenarios.length,0);
 assert.ok(asksGoalOptimization('На чем можно сэкономить?'));assert.ok(!asksGoalOptimization('Сократи расходы и удали операции'));
});
test('deficit is explicit; only a positive contribution may produce a goal term',()=>{
 const d={...draft,values:{...draft.values,monthlyIncomeRubles:'85000',monthlyLivingRubles:'100000'}};
 const p=expenseOptimization(d,evidence(true));
 assert.deepEqual(p.scenarios.map(s=>[s.availableMinor,s.months]),[['-1500000',null],['-1300000',null],['-1100000',null]]);
});
