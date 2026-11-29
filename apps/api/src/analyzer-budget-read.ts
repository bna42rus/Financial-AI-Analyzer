import type {PoolClient} from 'pg';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {budgetReadSchema} from '../../../packages/analyzer/src/budget-read.ts';
import type {BudgetReadRequest,BudgetReadExecution,BudgetView} from '../../../packages/analyzer/src/budget-read.ts';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
import {calculateBudget,calendarDay} from '../../../packages/finance-core/src/budgets.ts';
import type {Budget} from '../../../packages/finance-core/src/budgets.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {queryOperations} from '../../../packages/finance-core/src/operations.ts';
import {operationsDataset} from './operations.ts';
import {budgetRows} from './budgets.ts';
import {ChangeError} from '../../../packages/analyzer/src/assistant-changes.ts';

type Dataset=Awaited<ReturnType<typeof operationsDataset>>;
const day=(date:string)=>Date.parse(date+'T00:00:00Z')/86400000;

function budgetScenario(budget:Budget,data:Dataset,actual:ReturnType<typeof calculateBudget>,date:string,view:BudgetView){
 if(!budget.enabled||!actual.indicator||date<actual.period.from||date>actual.period.through)return {};
 if(view!=='forecast'&&view!=='weekly')return {};
 const observed=calculateBudget({...budget,definition:{...budget.definition,period:{kind:'fixed',from:actual.period.from,through:date}}},data.operations,data.state,date);
 const elapsedDays=day(date)-day(actual.period.from)+1;
 const periodDays=day(actual.period.through)-day(actual.period.from)+1;
 const used=BigInt(observed.indicator!.usedMinor);
 const limit=BigInt(actual.indicator.limitMinor);
 if(view==='weekly'){
  const remainingDays=periodDays-elapsedDays;
  const remaining=limit>used?limit-used:0n;
  if(remainingDays===0)return {};
  return {weeklyMinor:(remaining*BigInt(Math.min(7,remainingDays))/BigInt(remainingDays)).toString()};
 }
 if(!observed.operationCount)return {};
 const elapsed=BigInt(elapsedDays),projected=(used*BigInt(periodDays)+elapsed/2n)/elapsed;
 return {projection:{asOf:date,observedMinor:used.toString(),elapsedDays,periodDays,projectedMinor:projected.toString(),
  overMinor:(projected>limit?projected-limit:0n).toString()}};
}

export async function readAnalyzerBudgets(db:PoolClient,userId:string,request:BudgetReadRequest,now:Date,view:BudgetView='actual'):Promise<BudgetReadExecution>{
 assertClosedSchema(request,budgetReadSchema);if(request.date)dateFact({precision:'day',date:request.date});
 const data=await operationsDataset(db,userId),all=await budgetRows(db,userId),fold=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru').trim();
 if(all.length>500)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const chosen=request.names?[...new Set(request.names.map(fold))].map(name=>{
  const matches=all.filter(b=>fold(b.name)===name);
  if(matches.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  return matches[0]!;
 }):all;
 const dependencies=new Set<string>(),items=[];
 for(const b of chosen){
  const today=calendarDay(now,b.definition.timezone),date=request.date??today;
  if(date>today)throw new TypeError('BUDGET_FUTURE_ACTUAL_REQUIRES_SCENARIO');
  const result=calculateBudget(b,data.operations,data.state,date);
  if((request.overrunOnly||view==='exceeded')&&!result.indicator?.exceeded)continue;
  for(const o of queryOperations(data.operations,data.state,{filter:result.filter,sort:'date',direction:'asc',group:'none'}).operations)dependencies.add(o.id);
  const upcomingLimit=[...b.limits].filter(v=>v.from>result.period.from).sort((a,b)=>a.from.localeCompare(b.from))[0];
  items.push({id:b.id,name:b.name,enabled:b.enabled,dependencyStatus:b.dependencyStatus,...(upcomingLimit?{upcomingLimit}:{}),...result,...budgetScenario(b,data,result,date,view)});
 }
 const links=dependencies.size?(await db.query('SELECT source_id,target_id FROM finance.link WHERE user_id=$1',[userId])).rows:[];
 const limitation=view==='forecast'?' Оценка учитывает сохранённые операции по указанную дату включительно и предполагает тот же средний темп до конца периода. Неполная история и разовые платежи могут изменить результат.':
  view==='weekly'?' Недельный ориентир распределяет доступный остаток на дни после расчётной даты. Сумма округляется вниз.':' Показан факт из сохранённых операций.';
 return {value:{version:'cashneuro-budget-read/1',generation:data.state.generation,revision:data.state.revision,...(view==='actual'?{}:{view}),items,
  notice:'Каждый бюджет использует свой период, часовой пояс и фильтры. Расходы пересекающихся бюджетов не складываются.'+limitation},
  dependencyIds:connectedDependencies([...dependencies],links)};
}
