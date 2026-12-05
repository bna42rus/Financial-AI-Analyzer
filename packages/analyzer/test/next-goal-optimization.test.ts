import {test} from 'node:test';
import assert from 'node:assert/strict';
import {goalBudgetQueries,buildGoalBudget,asksGoalOptimization} from '../src/next/goal-budget.ts';
import {expenseOptimization,expenseOptimizationText,goalRecurringText,optimizationChoice,optimizationBasis,adoptOptimization,categoryOptimizationRequest,categoryExpenseOptimization,adoptCategoryOptimization,categoryExpenseOptimizationText} from '../src/next/goal-optimization.ts';
import {mergeGoal} from '../src/next/goal-context.ts';
import type {Environment} from '../src/next/tasks.ts';
import type {WidgetResult} from '../../finance-core/src/overview.ts';
const env={date:'2026-12-05',global:{revision:1,filter:{},touched:{}},dataRevision:'d1',accessRevision:'a1',timezone:'Europe/Moscow'} as Environment;
function evidence(deficit=false){
 const queries=goalBudgetQueries(env,true)!;
 const values:Record<string,string[]>={income:deficit?['8500000','8500000','8500000']:['20000000','20000000','20000000'],expenses:['7000000','9000000','8000000'],loan_principal:['1000000','1000000','1000000'],unresolved:['0','0','0'],other_transfers_out:['0','0','0'],cash_out:['0','0','0'],operation_count:['10','12','9'],gross_expenses:['7000000','9000000','8000000']};
 const results=queries.map(({query},i)=>{
  const v=values[query.metric]!,totals={[query.metric]:i<8||i===11?v.reduce((a,b)=>a+BigInt(b),0n).toString():v[i-8]!};
  const points=i<7?v.map((n,j)=>({key:['2026-09-01','2026-10-01','2026-11-01'][j],values:{[query.metric]:n}})):i===7||i===11?[]:[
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

test('recurring summaries distinguish subscriptions from other payments and do not add savings twice',()=>{
 const base={version:'cashneuro-analysis/1',statistic:'sum',unit:'money',value:'0',sum:'0',count:3,mean:null,median:null,minimum:null,maximum:null,notes:[]} as const;
 const recurring={merchant:'Учебный сервис',count:3,totalMinor:'150000',typicalMinor:'50000',firstDate:'2026-09-15',lastDate:'2026-11-15',intervalDays:30,regular:true,filter:{},estimate:{monthlyMinor:'50000',yearlyMinor:'600000'},category:'subscriptions' as const};
 const income={...base,notes:[],recurring:[{...recurring,merchant:'Работодатель',category:undefined,estimate:undefined}]};
 const expenses={...base,notes:[],recurring:[recurring,{...recurring,merchant:'Обязательный платеж',category:undefined},{...recurring,merchant:'Разовая покупка',count:1,regular:false}]};
 const text=goalRecurringText(income,expenses);
 assert.match(text,/Работодатель/);assert.match(text,/Учебный сервис/);assert.match(text,/Обязательный платеж/);assert.doesNotMatch(text,/Разовая покупка/);assert.match(text,/не складываю/);
});

test('explicit optimization selection is single-use, checks goal inputs and revision, and does not mutate operations',()=>{
 const d=structuredClone(draft);d.budgetCandidate=evidence();d.optimizationBasis=optimizationBasis(d);
 assert.equal(optimizationChoice('Примени сценарий экономии 10%'),10);
 assert.equal(optimizationChoice('Примени сценарий экономии 10% и удали операции'),null);
 assert.throws(()=>adoptOptimization(structuredClone(d),10,{...env,dataRevision:'d2'}),/TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED/);
 const changed=structuredClone(d);changed.values.monthlyLivingRubles='90000';
 assert.throws(()=>adoptOptimization(changed,10,env),/TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED/);
 adoptOptimization(d,10,{...env,question:'Примени сценарий экономии 10%'});
 assert.equal(d.values.monthlyLivingRubles,'98000.00');assert.equal(d.budgetSource?.optimizationPercent,10);
 assert.equal(d.values.targetRubles,'3500000.00');assert.equal(d.budgetCandidate,undefined);
 assert.throws(()=>adoptOptimization(d,10,env),/TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED/);
 assert.equal(expenseOptimization(d,evidence()).scenarios.length,0);
});

test('user-selected categories use exact observed labels and individual percentages, not the default allowlist',()=>{
 const d=structuredClone(draft),e=evidence();
 d.budgetCandidate=e;
 d.optimizationSelection=categoryOptimizationRequest('Сократи категорию «Продукты» на 15%; категорию «Еда вне дома» на 10%')!;
 assert.deepEqual(d.optimizationSelection,[{label:'продукты',percent:15},{label:'еда вне дома',percent:10}]);
 d.optimizationBasis=optimizationBasis(d);
 const p=categoryExpenseOptimization(d,e);if('reason' in p)assert.fail(p.reason);
 assert.equal(p.scenario.savingMinor,'950000');assert.equal(p.scenario.budgetMinor,'9050000');assert.equal(p.scenario.availableMinor,'10950000');assert.equal(p.categories[0]!.observedMinimumMinor,'5000000');
 assert.equal(d.values.monthlyLivingRubles,'100000.00');assert.match(categoryExpenseOptimizationText(d,e),/ни исходный бюджет не изменены/iu);
 assert.throws(()=>adoptOptimization(structuredClone(d),10,env),/CONFIRMATION_REQUIRED/);
 assert.throws(()=>adoptCategoryOptimization(structuredClone(d),{...env,dataRevision:'d2'}),/CONFIRMATION_REQUIRED/);
 adoptCategoryOptimization(d,{...env,question:'Примени выбранный сценарий экономии'});
 assert.equal(d.values.monthlyLivingRubles,'90500.00');assert.equal(d.budgetSource?.optimizationCategories?.length,2);assert.equal(d.optimizationSelection,undefined);
 assert.throws(()=>adoptCategoryOptimization(d,env),/CONFIRMATION_REQUIRED/);
 assert.equal(expenseOptimization(d,e).scenarios.length,0);
});
test('custom optimization refuses missing, duplicate, non-recurring and ambiguous labels or mixed actions',()=>{
 assert.equal(categoryOptimizationRequest('Сократи категорию «Продукты» на 101%'),null);
 assert.equal(categoryOptimizationRequest('Сократи категорию «Продукты» на 15% и удали операции'),null);
 assert.equal(categoryOptimizationRequest('Сократи категорию «Продукты» на 15%; категорию продукты на 10%'),null);
 const d=structuredClone(draft),e=evidence();
 for(const label of ['развлечения','несуществующая категория']){
  d.optimizationSelection=[{label,percent:10}];assert.ok('reason' in categoryExpenseOptimization(d,e));
 }
 d.optimizationSelection=[{label:'продукты',percent:15}];
 const duplicate=structuredClone(e);duplicate.optimization!.allRecurring!.push({...duplicate.optimization!.allRecurring!.find(x=>x.key==='food')!,key:'another'});
 assert.ok('reason' in categoryExpenseOptimization(d,duplicate));
 assert.ok('reason' in categoryExpenseOptimization(d,{...e,optimization:{...e.optimization!,allTruncated:true}}));
});
