import type {PoolClient} from 'pg';
import type {BudgetReadRequest,BudgetReadExecution,BudgetView} from '../../../packages/analyzer/src/budget-read.ts';
import {evaluateBudgetRead,budgetHistoricalWindows,budgetSeasonalWindows,budgetForecastQuality} from '../../../packages/analyzer/src/budget-evaluation.ts';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
import {operationsDataset} from './operations.ts';
import {budgetRows} from './budgets.ts';
import {readStatementCoverage} from './import-statement-coverage.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
import type {DayRange,CalendarBasis,StatementCoverage} from '../../../packages/finance-core/src/statement-coverage.ts';

export async function readAnalyzerBudgets(db:PoolClient,userId:string,request:BudgetReadRequest,now:Date,view:BudgetView='actual'):Promise<BudgetReadExecution>{
 const data=await operationsDataset(db,userId),all=await budgetRows(db,userId);
 const result=evaluateBudgetRead(data,all,request,now,view);
 // Bounded public-in-tenant metadata checks, shared by budgets with the
 // same dates/basis. The whole known-account scope is deliberately
 // conservative even for a category-specific budget.
 if(view==='forecast'||view==='weekly'){
  const cache=new Map<string,StatementCoverage|undefined>(),key=(r:DayRange,b:CalendarBasis)=>JSON.stringify([r.from,r.through,b]);
  const ensure=async(r:DayRange,b:CalendarBasis)=>{
   const k=key(r,b);if(cache.has(k)||cache.size>=16)return;
   const days=(Date.parse(r.through+'T00:00:00Z')-Date.parse(r.from+'T00:00:00Z'))/86400000+1;
   if(days<1||days>366)return;
   cache.set(k,await readStatementCoverage(db,userId,data,r,b));
  };
  for(const item of result.value.items){
   if(!item.enabled||!item.indicator)continue;
   const budget=all.find(b=>b.id===item.id);if(!budget)continue;
   const date=request.date??calendarDay(now,budget.definition.timezone),basis='operation' as const;
   if(date<item.period.from||date>item.period.through)continue;
   await ensure({from:item.period.from,through:date},basis);
   const current=cache.get(key({from:item.period.from,through:date},basis));
   if(view==='forecast'&&current&&current.accounts.length>0&&!current.limited&&current.accounts.every(a=>a.coveredDays===current.days))for(const w of [...budgetHistoricalWindows(budget,item.period.from),...budgetSeasonalWindows(budget,item.period.from)])await ensure(w,basis);
   const evidence=budgetForecastQuality(budget,data,item.period,date,view,(r,b)=>cache.get(key(r,b)),item.indicator.limitMinor);
   item.scenarioQuality=evidence.quality;
   result.dependencyIds.push(...evidence.dependencies);
  }
  result.value.notice+=' Прогноз условный; статус покрытия и исторический стресс-сценарий указываются отдельно. Лимит бюджета не является банковским остатком.';
 }
 return {...result,dependencyIds:connectedDependencies([...new Set(result.dependencyIds)],data.links)};
}
