import {assertClosedSchema} from './closed-schema.ts';
import {budgetScopedReadSchema} from './budget-read.ts';
import {canonicalFilter} from './next/financial-equality.ts';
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

function budgetScenario(budget:Budget,actual:ReturnType<typeof calculateBudget>,date:string,view:BudgetView){
 if(!budget.enabled||!actual.indicator||date<actual.period.from||date>actual.period.through)return {};
 if(view!=='forecast'&&view!=='weekly')return {};
 // The indicator, summary and dependency filter already share the
 // same as-of cutoff. Do not query or count later operations again.
 const observed=actual;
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
 assertClosedSchema(request,budgetScopedReadSchema);if(request.date)dateFact({precision:'day',date:request.date});
 const fold=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru').trim();
 if(all.length>500)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 let chosen=request.names?[...new Set(request.names.map(fold))].map(name=>{
  const matches=all.filter(b=>fold(b.name)===name);
  if(matches.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  return matches[0]!;
 }):all;
 if(request.relatedMonth){
  if(chosen.length!==1||request.names?.length!==1||!request.date||request.date.slice(0,7)!==request.relatedMonth)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const reference=chosen[0]!,from=request.relatedMonth+'-01';
  const next=new Date(from+'T00:00:00Z');next.setUTCMonth(next.getUTCMonth()+1,0);const through=next.toISOString().slice(0,10);
  // Match actual saved definitions, not month tokens embedded in a name.
  // Different accounts, categories, bases, timezones or overlapping choices
  // are not silently substituted. An explicitly selected recurring budget
  // already covering the requested month stays selected.
  const covers=(b:Budget)=>{const w=budgetWindow(b.definition.period,request.date!);return w.from===from&&w.through===through;};
  if(!covers(reference)){
   const sameScope=all.filter(b=>b.enabled&&b.dependencyStatus==='ready'&&b.definition.basis===reference.definition.basis&&b.definition.timezone===reference.definition.timezone&&canonicalFilter(b.definition.filter)===canonicalFilter(reference.definition.filter)&&covers(b));
   if(sameScope.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
   chosen=sameScope;
  }
 }
 const dependencies=new Set<string>(),items=[];
 for(const b of chosen){
  const today=calendarDay(now,b.definition.timezone),date=request.date??today;
  if(date>today)throw new TypeError('BUDGET_FUTURE_ACTUAL_REQUIRES_SCENARIO');
  const period=budgetWindow(b.definition.period,date),asOfView=view==='forecast'||view==='weekly';
  // Ordinary actual reports retain the full budget window. Forecasts and
  // weekly estimates use only facts known through their requested date,
  // even when the ledger now contains later transactions in that window.
  const beforeStart=asOfView&&date<period.from;
  const observedBudget=asOfView&&date>=period.from&&date<period.through?{...b,definition:{...b.definition,period:{kind:'fixed' as const,from:period.from,through:date}}}:b;
  const result={...calculateBudget(observedBudget,beforeStart?[]:data.operations,data.state,date),period};
  if((request.overrunOnly||view==='exceeded')&&!result.indicator?.exceeded)continue;
  if(!beforeStart)for(const o of queryOperations(data.operations,data.state,{filter:result.filter,sort:'date',direction:'asc',group:'none'}).operations)dependencies.add(o.id);
  const upcomingLimit=[...b.limits].filter(v=>v.from>result.period.from).sort((a,b)=>a.from.localeCompare(b.from))[0];
  items.push({id:b.id,name:b.name,enabled:b.enabled,dependencyStatus:b.dependencyStatus,basis:b.definition.basis,
   ...(upcomingLimit?{upcomingLimit}:{}),...result,...budgetScenario(b,result,date,view)});
 }
 const limitation=view==='forecast'?' Оценка учитывает сохранённые операции по указанную дату включительно и предполагает тот же средний темп до конца периода. Неполная история и разовые платежи могут изменить результат.':
  view==='weekly'?' Недельный ориентир учитывает операции по расчётную дату включительно и распределяет остаток лимита на последующие дни. Сумма округляется вниз; это не подтверждение доступного банковского остатка.':' Показан факт из сохранённых операций.';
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
/** Same calendar season in each of the preceding three years. */
export function budgetSeasonalWindows(budget:Budget,from:string):DayRange[]{
 const p=budget.definition.period;
 if(p.kind!=='month'&&p.kind!=='quarter'&&!(p.kind==='custom_month'&&p.everyMonths<12&&12%p.everyMonths===0))return [];
 const year=Number(from.slice(0,4));if(year<=3)return [];
 const windows:DayRange[]=[];
 for(let offset=3;offset>=1;offset--){
  const targetYear=year-offset,month=Number(from.slice(5,7)),d=new Date(0);
  // Last day of the corresponding month is after its (possibly clamped) anchor.
  d.setUTCFullYear(targetYear,month,0);
  const w=budgetWindow(p,d.toISOString().slice(0,10));
  if(w.from.slice(0,7)!==String(targetYear).padStart(4,'0')+from.slice(4,7)||w.through>=from||day(w.through)-day(w.from)+1>366)return [];
  windows.push({from:w.from,through:w.through});
 }
 return windows;
}
export function budgetForecastQuality(budget:Budget,data:Dataset,period:DayRange,asOf:string,view:BudgetView,readCoverage:(range:DayRange,basis:CalendarBasis)=>StatementCoverage|undefined,limitMinor:string):{quality:BudgetForecastQuality;dependencies:string[]}{
 dateFact({precision:'day',date:asOf});dateFact({precision:'day',date:period.from});dateFact({precision:'day',date:period.through});
 if(period.from>period.through||asOf<period.from)throw new TypeError('BUDGET_FORECAST_RANGE_INVALID');
 const through=asOf<period.through?asOf:period.through,range={from:period.from,through};
 const basis='operation' as const;
 const assess=(w:DayRange)=>{
  if(day(w.through)-day(w.from)+1>366)return {status:'unverified' as const,knownAccounts:0,reconciledAccounts:0};
  return assessStatementCoverage(readCoverage(w,basis),w,basis);
 };
 const current=assess(range),dependencies=new Set<string>();
 const quality:BudgetForecastQuality={from:range.from,through:range.through,status:current.status,knownAccounts:current.knownAccounts,reconciledAccounts:current.reconciledAccounts,
  notice:current.status==='reconciled'?'Заявленные интервалы по известным счетам сверены; полнота семейного бюджета и будущие обязательства не подтверждены.':'Покрытие прошедшей части периода не подтверждено полностью. Темп расходов и недельный остаток — условные оценки по имеющимся операциям, не доказательство отсутствия перерасхода или свободных денег.'};
 if(view!=='forecast')return {quality,dependencies:[]};
 const currentEvidence=readCoverage(range,basis);
 // A different account set or contradictory statement balances cannot prove comparability.
 const scope=(c:StatementCoverage|undefined)=>JSON.stringify(c?.accounts.map(a=>a.accountId).sort());
 const complete=(w:DayRange)=>{
  const c=readCoverage(w,basis);
  return current.status==='reconciled'&&assess(w).status==='reconciled'&&scope(c)===scope(currentEvidence)&&
   !c?.accounts.some(a=>a.balanceConflictFiles)&&!currentEvidence?.accounts.some(a=>a.balanceConflictFiles);
 };
 const windows=budgetHistoricalWindows(budget,period.from),seasons=budgetSeasonalWindows(budget,period.from);
 const recentReady=windows.length===3&&windows.every(complete),seasonReady=seasons.length===3&&seasons.every(complete);
 if(!recentReady)quality.notice+=' Сопоставимый исторический стресс-сценарий не рассчитан: нужны три предыдущих полностью сверенных периода того же типа и сверенная прошедшая часть текущего периода на одном наборе счетов.';
 if(seasons.length&&!seasonReady)quality.notice+=' Сезонный сценарий не рассчитан: нужны три сверенных аналогичных календарных периода за предыдущие годы и текущий период на том же наборе счетов.';
 if(!recentReady&&!seasonReady)return {quality,dependencies:[]};
 const summarize=(w:DayRange)=>{
  const r=calculateBudget({...budget,definition:{...budget.definition,period:{kind:'fixed',...w}}},data.operations,data.state,w.through);
  for(const o of queryOperations(data.operations,data.state,{filter:r.filter,sort:'date',direction:'asc',group:'none'}).operations)dependencies.add(o.id);
  const n=BigInt(budget.definition.basis==='gross'?r.summary.grossExpensesMinor:r.summary.netExpensesMinor);
  return {...w,usedMinor:String(n>0n?n:0n)};
 };
 const currentResult=summarize(range);
 const observed=BigInt(currentResult.usedMinor),limit=BigInt(limitMinor);
 const floor=(v:bigint)=>observed>v?observed:v;
 const over=(v:bigint)=>v>limit?v-limit:0n;
 const compare=(w:DayRange[])=>{
  const periods=w.map(summarize),values=periods.map(p=>BigInt(p.usedMinor)).sort((a,b)=>a<b?-1:a>b?1:0);
  const peak=values[2]!,stress=floor(peak);
  return {periods,values,minimumMinor:String(values[0]),maximumMinor:String(peak),stressMinor:String(stress),overMinor:String(over(stress))};
 };
 if(recentReady){
  const {values,...historical}=compare(windows);quality.historical=historical;
  quality.notice+=' Исторический сценарий — максимум из текущих уже учтённых расходов и максимума трёх сопоставимых периодов; расходы не суммируются повторно.';
 }
 if(seasonReady){
  const {values,...seasonal}=compare(seasons),median=values[1]!;
  quality.seasonal={...seasonal,medianMinor:String(median),typicalScenarioMinor:String(floor(median))};
  quality.notice+=' Сезонный сценарий: три аналогичных календарных периода предыдущих лет; типичный итог — медиана, стресс — максимум, оба не ниже текущих учтённых расходов. Это номинальные суммы, не доказательство сезонности и не прогноз цен, доходов или новых обязательств.';
 }
 return {quality,dependencies:[...dependencies]};
}
