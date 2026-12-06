import {assertClosedSchema} from './closed-schema.ts';
import {budgetReadSchema} from './budget-read.ts';
import type {BudgetReadRequest,BudgetReadExecution,BudgetView,BudgetForecastQuality} from './budget-read.ts';
import {calculateBudget,calendarDay,budgetWindow} from '../../finance-core/src/budgets.ts';
import type {Budget} from '../../finance-core/src/budgets.ts';
import {dateFact} from '../../finance-core/src/model.ts';
import {queryOperations} from '../../finance-core/src/operations.ts';
import type {OperationRow,OperationsCatalog} from '../../finance-core/src/operations.ts';
import {ChangeError} from './assistant-changes.ts';
import {assessStatementCoverage} from '../../finance-core/src/statement-coverage.ts';
import type {DayRange,StatementCoverage,CalendarBasis} from '../../finance-core/src/statement-coverage.ts';

type Dataset={state:OperationsCatalog&{generation:string;revision:string};operations:OperationRow[]};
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

export function evaluateBudgetRead(data:Dataset,all:Budget[],request:BudgetReadRequest,now:Date,view:BudgetView='actual'):BudgetReadExecution{
 assertClosedSchema(request,budgetReadSchema);if(request.date)dateFact({precision:'day',date:request.date});
 const fold=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru').trim();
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
  items.push({id:b.id,name:b.name,enabled:b.enabled,dependencyStatus:b.dependencyStatus,basis:b.definition.basis,
   ...(upcomingLimit?{upcomingLimit}:{}),...result,...budgetScenario(b,data,result,date,view)});
 }
 const limitation=view==='forecast'?' Оценка учитывает сохранённые операции по указанную дату включительно и предполагает тот же средний темп до конца периода. Неполная история и разовые платежи могут изменить результат.':
  view==='weekly'?' Недельный ориентир распределяет доступный остаток на дни после расчётной даты. Сумма округляется вниз.':' Показан факт из сохранённых операций.';
 return {value:{version:'cashneuro-budget-read/1',generation:data.state.generation,revision:data.state.revision,...(view==='actual'?{}:{view}),items,
  notice:'Каждый бюджет использует свой период, часовой пояс и фильтры. Расходы пересекающихся бюджетов не складываются.'+limitation},
  dependencyIds:[...dependencies]};
}

/** Distinct coverage for each period; missing observations are not zeros.
 * A historical stress alternative is based only on three complete, reconciled
 * comparable periods, never on a partial period or an arbitrary fixed range. */
export function budgetHistoricalWindows(budget:Budget,from:string):DayRange[]{
 if(budget.definition.period.kind==='fixed')return [];
 const windows:DayRange[]=[];
 let cursor=from;
 for(let i=0;i<3;i++){
  const prev=new Date((day(cursor)-1)*86400000).toISOString().slice(0,10);
  const w=budgetWindow(budget.definition.period,prev);
  if(w.through>=cursor||day(w.through)-day(w.from)+1>366)return [];
  windows.unshift({from:w.from,through:w.through});cursor=w.from;
 }
 return windows;
}
export function budgetForecastQuality(budget:Budget,data:Dataset,period:DayRange,asOf:string,view:BudgetView,readCoverage:(range:DayRange,basis:CalendarBasis)=>StatementCoverage|undefined,limitMinor:string):{quality:BudgetForecastQuality;dependencies:string[]}{
 const through=asOf<period.through?asOf:period.through,range={from:period.from,through};
 const basis=budget.definition.filter.calendarBasis??'operation';
 const assess=(w:DayRange)=>{
  if(day(w.through)-day(w.from)+1>366)return {status:'unverified' as const,knownAccounts:0,reconciledAccounts:0};
  return assessStatementCoverage(readCoverage(w,basis),w,basis);
 };
 const current=assess(range),dependencies=new Set<string>();
 const quality:BudgetForecastQuality={from:range.from,through:range.through,status:current.status,knownAccounts:current.knownAccounts,reconciledAccounts:current.reconciledAccounts,
  notice:current.status==='reconciled'?'Заявленные интервалы по известным счетам сверены; полнота семейного бюджета и будущие обязательства не подтверждены.':'Покрытие прошедшей части периода не подтверждено полностью. Темп расходов и недельный остаток — условные оценки по имеющимся операциям, не доказательство отсутствия перерасхода или свободных денег.'};
 if(view!=='forecast')return {quality,dependencies:[]};
 const windows=budgetHistoricalWindows(budget,period.from);
 if(windows.length!==3||current.status!=='reconciled'||windows.some(w=>assess(w).status!=='reconciled')){
  quality.notice+=' Сопоставимый исторический стресс-сценарий не рассчитан: нужны три предыдущих полностью сверенных периода того же типа и сверенная прошедшая часть текущего периода.';return {quality,dependencies:[]};
 }
 const periods=windows.map(w=>{
  const r=calculateBudget({...budget,definition:{...budget.definition,period:{kind:'fixed',...w}}},data.operations,data.state,w.through);
  for(const o of queryOperations(data.operations,data.state,{filter:r.filter,sort:'date',direction:'asc',group:'none'}).operations)dependencies.add(o.id);
  const n=BigInt(budget.definition.basis==='gross'?r.summary.grossExpensesMinor:r.summary.netExpensesMinor);
  return {...w,usedMinor:String(n>0n?n:0n)};
 });
 const currentResult=calculateBudget({...budget,definition:{...budget.definition,period:{kind:'fixed',...range}}},data.operations,data.state,range.through);
 const observed=BigInt(budget.definition.basis==='gross'?currentResult.summary.grossExpensesMinor:currentResult.summary.netExpensesMinor),values=periods.map(p=>BigInt(p.usedMinor)).sort((a,b)=>a<b?-1:a>b?1:0);
 const peak=values.at(-1)!,stress=observed>peak?observed:peak,limit=BigInt(limitMinor);
 quality.historical={periods,minimumMinor:String(values[0]),maximumMinor:String(peak),stressMinor:String(stress),overMinor:String(stress>limit?stress-limit:0n)};
 quality.notice+=' Исторический сценарий — максимум из текущих уже учтённых расходов и максимума трёх сопоставимых периодов; расходы не суммируются повторно. Не предсказывает сезонность, цены или новые обязательства.';
 return {quality,dependencies:[...dependencies]};
}
