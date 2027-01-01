/** Historical budget diagnostic over the existing reconciled ledger.
 * No assumed coverage, no external data, no model arithmetic or writes. */
import type {WidgetResult} from '../../../finance-core/src/overview.ts';
import {statementCoverageText,assessStatementCoverage,statementCoverageAssessmentText} from '../../../finance-core/src/statement-coverage.ts';
import type {StatementCoverage,StatementCoverageAssessment} from '../../../finance-core/src/statement-coverage.ts';
import type {Query} from '../registry.ts';
import type {Environment,ReportRead} from './tasks.ts';
import {foldSource} from './source-literals.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {reviewableExpenseCategory} from '../analysis.ts';
import {fullCalendarMonths} from '../../../finance-core/src/monthly-flow-evidence.ts';
import {dateFact} from '../../../finance-core/src/model.ts';

const metrics=['income','expenses','loan_principal','unresolved','other_transfers_out','cash_out','operation_count'] as const;
type Metric=typeof metrics[number];
const budgetBasis='disjoint-loan-parts/1' as const;
const extraPrincipalRoles=['neutral','unresolved'] as const;
export type BudgetMonth={month:string;incomeMinor:string;expensesMinor:string;principalMinor:string;outflowMinor:string;remainingMinor:string;operationCount:string;unresolvedMinor:string;otherTransfersMinor:string;cashOutMinor:string};
export type BudgetReviewCategory={label:string;monthlyMinor:string[];minimumMinor:string};
export type BudgetOptimizationEvidence={recurring:BudgetReviewCategory[];observedOnly:{label:string;observedMonths:number}[];truncated:boolean;allRecurring?:Array<BudgetReviewCategory&{key:string}>;allObserved?:Array<{key:string;label:string;observedMonths:number}>;allTruncated?:boolean;protectedLoanCategories?:Array<{key:string;label:string}>;loanProtectionIncomplete?:boolean};
export type GoalBudgetStress={minimumIncomeMinor:string;maximumOutflowMinor:string;conservativeRemainingMinor:string;medianOutflowMinor:string;peakAboveMedianMinor:string;reserveScenarios:{months:number;targetMinor:string}[]};
export type GoalBudgetEvidence={calculationBasis?:typeof budgetBasis;stress?:GoalBudgetStress;statementCoverage?:StatementCoverage;coverageAssessment?:StatementCoverageAssessment;monthlyCoverage?:StatementCoverageAssessment[];optimization?:BudgetOptimizationEvidence;grossExpensesMinor?:string;expenseReductionsMinor?:string;from:string;through:string;months:BudgetMonth[];categories:{label:string;amountMinor:string}[];averageIncomeMinor:string;averageOutflowMinor:string;averageRemainingMinor:string;minimumRemainingMinor:string;maximumOutflowMinor:string;eligible:boolean;issues:string[];dataRevision:string;accessRevision:string;globalRevision:number;date:string;timezone:string|null};
export function asksGoalBudget(question:string){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:(?:пожалуйста|да)[, ]+)?(?:(?:сам|самостоятельно) (?:рассчитай|рассчитайте|определи|определите|посчитай|посчитайте)(?: (?:мой )?бюджет|,? сколько (?:я )?могу откладывать|,? сколько (?:мне )?нужно оставлять на жизнь)?|(?:проанализируй|проанализируйте|посмотри|посмотрите|учти|учтите|используй|используйте) (?:мои |мои фактические |фактические )?(?:расходы|операции|доходы и расходы)(?: (?:и (?:рассчитай|определи|посчитай) (?:мой )?бюджет|для (?:расчета|плана) накоплений))?|(?:рассчитай|определи|посчитай) (?:мой )?бюджет (?:по (?:моим )?(?:операциям|расходам)|самостоятельно)|(?:по моим|по фактическим|по сохраненным) (?:расходам|операциям))$/u.test(q);
}
export function asksGoalOptimization(question:string){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:(?:пожалуйста|да)[, ]+)?(?:(?:как|где|на чем) (?:мне |я могу |можно )?(?:сократить|уменьшить|оптимизировать) (?:мои )?расходы|на чем (?:можно |мне )?сэкономить|(?:предложи|предложите) (?:варианты|способы) (?:экономии|сокращения расходов|оптимизации расходов)|(?:оптимизируй|оптимизируйте|сократи|сократите) (?:мои )?расходы|(?:рассчитай|посчитай) (?:варианты |сценарии )?экономии(?: на расходах)?)$/u.test(q);
}
export function genericBudgetDelegation(question:string){
 return /^(?:(?:пожалуйста|да)[, ]+)?(?:сам|самостоятельно) (?:рассчитай|рассчитайте|определи|определите|посчитай|посчитайте)[.!?]*$/u.test(foldSource(question));
}
export function acceptsGoalBudget(question:string){
 return /^(?:используй|используйте|возьми|возьмите|прими|примите) (?:этот|рассчитанный|предложенный) бюджет(?: на жизнь)?[.!?]*$/u.test(foldSource(question));
}
function iso(d:Date){const day=d.toISOString().slice(0,10);dateFact({precision:'day',date:day});return day;}
/** Exactly the three completed months preceding the scenario date, using
 * calendar arithmetic which also preserves years below 100. */
function recentGoalMonths(date:string){
 dateFact({precision:'day',date});
 const start=new Date(date+'T00:00:00Z');start.setUTCDate(1);
 return [3,2,1].map(offset=>{
  const from=new Date(start);from.setUTCMonth(start.getUTCMonth()-offset);
  const through=new Date(from);through.setUTCMonth(from.getUTCMonth()+1,0);
  return {from:iso(from),through:iso(through)};
 });
}
type ClosedWindow={from:string;through:string};
function budgetMonths(date:string,period?:ClosedWindow){
 if(!period)return recentGoalMonths(date);
 if(fullCalendarMonths(period)!==3||period.through>=date.slice(0,7)+'-01')throw new TypeError('TASK_GOAL_BUDGET_PERIOD_INVALID');
 const after=new Date(period.through+'T00:00:00Z');after.setUTCDate(after.getUTCDate()+1);
 return recentGoalMonths(iso(after));
}
export function goalBudgetQueries(env:Environment,optimize=false,period?:ClosedWindow):ReportRead[]|null{
 // A selected account/category is not a whole household budget. Never
 // silently widen a restricted scope. Date range alone may be replaced
 // by the explicitly offered recent complete-month window.
 if(Object.keys(env.global.filter).some(key=>!['from','through'].includes(key)))return null;
 const windows=budgetMonths(env.date,period);
 const filter={from:windows[0]!.from,through:windows[2]!.through};
 const presentation={format:'auto',detail:'normal'} as const;
 const base:ReportRead[]=[...metrics.map(metric=>({query:{name:'query_finances',metric,grouping:'time',comparison:'none',filter:metric==='loan_principal'?{...filter,roles:[...extraPrincipalRoles]}:filter,options:{granularity:'month'}} as Query,presentation})),
  {query:{name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter,options:{topN:10}} as Query,presentation}];
 base[0]!.query.options={granularity:'month',purpose:'recurring',regularOnly:true};
 if(optimize){
  for(let i=0;i<3;i++)base.push({query:{name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter:{...windows[i]!},options:{topN:50}},presentation});
  // Whole categories containing any observed loan-payment part are protected.
  // Even an oddly classified loan payment cannot become discretionary savings.
  base.push({query:{name:'query_finances',metric:'loan_payments',grouping:'category',comparison:'none',filter,options:{topN:50}},presentation});
 }
 base.push({query:{name:'query_finances',metric:'gross_expenses',grouping:'none',comparison:'none',filter,options:{purpose:'recurring',regularOnly:true}},presentation});
 return base;
}
const sum=(values:bigint[])=>values.reduce((a,b)=>a+b,0n);
const min=(values:bigint[])=>values.reduce((a,b)=>a<b?a:b);
const max=(values:bigint[])=>values.reduce((a,b)=>a>b?a:b);
const integer=(n:unknown):bigint=>{if(typeof n!=='string'||! /^-?(?:0|[1-9]\d*)$/u.test(n))throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');return BigInt(n);};
const fmt=(n:string|bigint)=>{const a=BigInt(n),v=a<0n?-a:a;return (a<0n?'−':'')+(v/100n).toLocaleString('ru-RU')+(v%100n?','+(v%100n).toString().padStart(2,'0'):'')+' ₽';};
export function buildGoalBudget(queries:ReportRead[],results:WidgetResult[],env:Pick<Environment,'date'|'dataRevision'|'accessRevision'|'timezone'>&{global:{revision:number}},period?:ClosedWindow):GoalBudgetEvidence{
 if(![metrics.length+1,metrics.length+2,metrics.length+6].includes(queries.length)||results.length!==queries.length)throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
 const from=queries[0]!.query.filter.from!,through=queries[0]!.query.filter.through!;
 let windows:ReturnType<typeof recentGoalMonths>;
 try{windows=budgetMonths(env.date,period);}catch{throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');}
 if(from!==windows[0]!.from||through!==windows[2]!.through)throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
 const starts=windows.map(w=>w.from);
 const rangeMatches=(query:Query,range:{from:string;through:string})=>query.filter.from===range.from&&query.filter.through===range.through&&Object.keys(query.filter).every(k=>k==='from'||k==='through');
 const principalScope=(filter:Query['filter'])=>filter.from===from&&filter.through===through&&Object.keys(filter).length===3&&filter.roles?.length===extraPrincipalRoles.length&&extraPrincipalRoles.every(role=>filter.roles?.includes(role));
 const series=new Map<Metric,Map<string,bigint>>();
 for(const [index,metric]of metrics.entries()){
  const query=queries[index]!.query,r=results[index]!;
  if(query.metric!==metric||query.grouping!=='time'||query.comparison!=='none'||query.options?.granularity!=='month'||!(metric==='loan_principal'?principalScope(query.filter)&&principalScope(r.filter):rangeMatches(query,{from,through})&&r.filter.from===from&&r.filter.through===through)||r.comparisonFilter!==null||r.granularity!=='month'&&r.points.length)throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
  const points=new Map<string,bigint>();
  for(const p of r.points){
   if(!starts.includes(p.key)||points.has(p.key))throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
   points.set(p.key,integer(p.values[metric]));
  }
  if(sum([...points.values()])!==integer(r.totals[metric]))throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
  series.set(metric,points);
 }
 const months=starts.map(month=>{
  const get=(metric:Metric)=>series.get(metric)!.get(month)??0n;
  const income=get('income'),expenses=get('expenses'),principal=get('loan_principal'),outflow=expenses+principal;
  return {month,incomeMinor:income.toString(),expensesMinor:expenses.toString(),principalMinor:principal.toString(),outflowMinor:outflow.toString(),remainingMinor:(income-outflow).toString(),operationCount:get('operation_count').toString(),unresolvedMinor:get('unresolved').toString(),otherTransfersMinor:get('other_transfers_out').toString(),cashOutMinor:get('cash_out').toString()};
 });
 const cat=results[metrics.length]!,categoryQuery=queries[metrics.length]!.query;
 if(categoryQuery.metric!=='expenses'||categoryQuery.grouping!=='category'||categoryQuery.comparison!=='none'||!rangeMatches(categoryQuery,{from,through})||cat.filter.from!==from||cat.filter.through!==through||cat.comparisonFilter!==null||integer(cat.totals.expenses)!==sum(months.map(m=>BigInt(m.expensesMinor))))throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
 const categories=cat.points.filter(p=>integer(p.values.expenses)>0n).slice(0,5).map(p=>({label:p.label,amountMinor:integer(p.values.expenses).toString()}));
 let grossExpensesMinor:string|undefined,expenseReductionsMinor:string|undefined;
 if(queries.length>metrics.length+1){
  const recurringRead=queries.at(-1)!.query,recurringResult=results.at(-1)!;
  if(recurringRead.metric!=='gross_expenses'||recurringRead.grouping!=='none'||recurringRead.options?.purpose!=='recurring'||recurringRead.comparison!=='none'||!rangeMatches(recurringRead,{from,through})||recurringResult.filter.from!==from||recurringResult.filter.through!==through||recurringResult.comparisonFilter!==null||queries[0]!.query.options?.purpose!=='recurring')throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
  const gross=integer(recurringResult.totals.gross_expenses),net=sum(months.map(m=>BigInt(m.expensesMinor)));
  if(gross<0n||gross<net)throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
  grossExpensesMinor=gross.toString();expenseReductionsMinor=(gross-net).toString();
 }
 let optimization:BudgetOptimizationEvidence|undefined;
 if(queries.length===metrics.length+6){
  const loanIndex=metrics.length+4,loanQuery=queries[loanIndex]!.query,loanResult=results[loanIndex]!;
  if(loanQuery.metric!=='loan_payments'||loanQuery.grouping!=='category'||loanQuery.comparison!=='none'||!rangeMatches(loanQuery,{from,through})||!rangeMatches({...loanQuery,filter:loanResult.filter},{from,through})||loanResult.comparisonFilter!==null||!Number.isSafeInteger(loanResult.groupCount)||loanResult.groupCount<loanResult.points.length)throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
  const protectedLoanCategories:Array<{key:string;label:string}>=[],loanKeys=new Set<string>();
  let groupedLoans=0n;
  for(const p of loanResult.points){
   const amount=integer(p.values.loan_payments);
   if(amount<0n||loanKeys.has(p.key))throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
   loanKeys.add(p.key);groupedLoans+=amount;
   if(amount>0n)protectedLoanCategories.push({key:p.key,label:p.label});
  }
  const loanTotal=integer(loanResult.totals.loan_payments),loanProtectionIncomplete=loanResult.groupCount>loanResult.points.length;
  if(loanTotal<groupedLoans||!loanProtectionIncomplete&&loanTotal!==groupedLoans)throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
  const protectedKeys=new Set(protectedLoanCategories.map(c=>c.key));
  const groups=new Map<string,{label:string;amounts:(bigint|null)[]}>();
  let truncated=false;
  for(let i=0;i<3;i++){
   const query=queries[metrics.length+1+i]!.query,r=results[metrics.length+1+i]!,month=months[i]!;
   if(query.metric!=='expenses'||query.grouping!=='category'||query.comparison!=='none'||!rangeMatches(query,windows[i]!)||r.filter.from!==query.filter.from||r.filter.through!==query.filter.through||r.comparisonFilter!==null||integer(r.totals.expenses)!==BigInt(month.expensesMinor))throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
   const keys=new Set<string>();
   if(r.groupCount<r.points.length||r.groupCount===r.points.length&&sum(r.points.map(p=>integer(p.values.expenses)))!==BigInt(month.expensesMinor))throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
   if(r.groupCount>r.points.length)truncated=true;
   for(const p of r.points){
    if(keys.has(p.key))throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
    keys.add(p.key);
    const amount=integer(p.values.expenses);
    const group=groups.get(p.key)??{label:p.label,amounts:[null,null,null]};
    if(group.label!==p.label)throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
    group.amounts[i]=amount;groups.set(p.key,group);
   }
  }
  const recurring:BudgetReviewCategory[]=[],observedOnly:BudgetOptimizationEvidence['observedOnly']=[];
  const allRecurring:NonNullable<BudgetOptimizationEvidence['allRecurring']>=[],allObserved:NonNullable<BudgetOptimizationEvidence['allObserved']>=[];
  for(const [key,g] of groups){
   const observed=g.amounts.filter((a):a is bigint=>a!==null&&a>0n);
   if(observed.length===3){const category={label:g.label,monthlyMinor:observed.map(String),minimumMinor:min(observed).toString()};allRecurring.push({key,...category});if(!protectedKeys.has(key)&&reviewableExpenseCategory(g.label))recurring.push(category);}
   else if(observed.length){allObserved.push({key,label:g.label,observedMonths:observed.length});if(reviewableExpenseCategory(g.label))observedOnly.push({label:g.label,observedMonths:observed.length});}
  }
  recurring.sort((a,b)=>BigInt(a.minimumMinor)>BigInt(b.minimumMinor)?-1:BigInt(a.minimumMinor)<BigInt(b.minimumMinor)?1:a.label.localeCompare(b.label,'ru'));
  optimization={recurring:recurring.slice(0,5),observedOnly:observedOnly.slice(0,5),allRecurring,allObserved,allTruncated:truncated,truncated:truncated||recurring.length>5||observedOnly.length>5,protectedLoanCategories,loanProtectionIncomplete};
 }
 const issues:string[]=[];
 if(months.some(m=>BigInt(m.expensesMinor)<0n||BigInt(m.outflowMinor)<0n))issues.push('Возвраты превышают учтённые расходы хотя бы в одном месяце; погашение тела кредита не скрывает отрицательные чистые расходы.');
 if(months.some(m=>BigInt(m.unresolvedMinor)>0n))issues.push('Есть операции с неопределённым финансовым смыслом.');
 if(months.some(m=>BigInt(m.otherTransfersMinor)>0n||BigInt(m.cashOutMinor)>0n))issues.push('Есть внешние исходящие переводы или снятия наличных; их назначение и фактические расходы нужно проверить.');
 const incomes=months.map(m=>BigInt(m.incomeMinor)),outflows=months.map(m=>BigInt(m.outflowMinor)),remaining=months.map(m=>BigInt(m.remainingMinor));
 const coverage=results[0]!.statementCoverage;
 if(coverage&&(coverage.version!=='statement-coverage/1'||coverage.from!==from||coverage.through!==through))throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');
 // Preserve the existing user-confirmed scenario route, but never let
 // observed positive cashflow substitute for coverage evidence.
 let coverageAssessment:StatementCoverageAssessment,monthlyCoverage:StatementCoverageAssessment[];
 try{
  coverageAssessment=assessStatementCoverage(coverage,{from,through});
  monthlyCoverage=windows.map(window=>assessStatementCoverage(coverage,window));
 }catch{throw new TypeError('TASK_GOAL_BUDGET_RESULT_INVALID');}
 // Separate a reconciled zero from missing data or an internally
 // contradictory aggregation. A real zero is still not stable income.
 if(months.some((m,i)=>BigInt(m.operationCount)<=0n&&(monthlyCoverage[i]?.status!=='reconciled'||[m.incomeMinor,m.expensesMinor,m.principalMinor,m.unresolvedMinor,m.otherTransfersMinor,m.cashOutMinor].some(n=>BigInt(n)!==0n))))issues.push('В одном или нескольких месяцах нет подтверждённых операций или итоги противоречат их количеству; нулевые расходы не доказаны.');
 if(months.some((m,i)=>BigInt(m.incomeMinor)<0n||BigInt(m.incomeMinor)===0n&&monthlyCoverage[i]?.status!=='reconciled'))issues.push('Не во всех месяцах есть учтённый положительный доход; нулевой доход без сверки не подтверждён.');
 const positiveOutflows=outflows.every(n=>n>=0n),peak=max(outflows),medianOutflow=[...outflows].sort((a,b)=>a<b?-1:a>b?1:0)[1]!;
 const stress:GoalBudgetStress|undefined=positiveOutflows&&incomes.every(n=>n>=0n)&&issues.length===0?{
  minimumIncomeMinor:String(min(incomes)),maximumOutflowMinor:String(peak),conservativeRemainingMinor:String(min(incomes)-peak),medianOutflowMinor:String(medianOutflow),peakAboveMedianMinor:String(peak-medianOutflow),
  reserveScenarios:[1,3,6].map(months=>({months,targetMinor:String(peak*BigInt(months))}))
 }:undefined;
 const evidence={calculationBasis:budgetBasis,from,through,months,categories,coverageAssessment,monthlyCoverage,...(stress?{stress}:{}),...(coverage?{statementCoverage:coverage}:{}),...(grossExpensesMinor!==undefined?{grossExpensesMinor,expenseReductionsMinor}:{}),...(optimization?{optimization}:{}),averageIncomeMinor:(sum(incomes)/3n).toString(),averageOutflowMinor:(sum(outflows)/3n).toString(),averageRemainingMinor:(sum(remaining)/3n).toString(),minimumRemainingMinor:min(remaining).toString(),maximumOutflowMinor:max(outflows).toString(),eligible:issues.length===0&&min(remaining)>0n&&max(outflows)>0n,issues,dataRevision:env.dataRevision,accessRevision:env.accessRevision,globalRevision:env.global.revision,date:env.date,timezone:env.timezone??null};
 return evidence;
}
export function goalBudgetFresh(e:GoalBudgetEvidence,env:Environment){return e.calculationBasis===budgetBasis&&e.dataRevision===env.dataRevision&&e.accessRevision===env.accessRevision&&e.globalRevision===env.global.revision&&e.date===env.date&&e.timezone===(env.timezone??null);}
export function goalBudgetRubles(e:GoalBudgetEvidence){const n=BigInt(e.maximumOutflowMinor);return (n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');}
export function goalBudgetQualityText(e:GoalBudgetEvidence){
 const counts=e.months.map(m=>BigInt(m.operationCount)),incomes=e.months.map(m=>BigInt(m.incomeMinor)),outflows=e.months.map(m=>BigInt(m.outflowMinor)),principal=e.months.map(m=>BigInt(m.principalMinor));
 const ordered=[...outflows].sort((a,b)=>a<b?-1:a>b?1:0),median=ordered[1]!,peak=max(outflows),excess=peak-median;
 const lines=[
  'Наблюдаемое покрытие: '+counts.filter(n=>n>0n).length+' из 3 месяцев с операциями, всего '+sum(counts).toString()+'. По месяцам: '+e.months.map((m,i)=>m.month.slice(0,7)+' — '+counts[i]!.toString()).join('; ')+'. Наличие операций не доказывает полноту выписок, особенно по неучтённым счетам и наличным.',
  e.statementCoverage?statementCoverageText(e.statementCoverage):'Периоды выписок не проверены; покрытие по счетам неизвестно.',
  e.coverageAssessment?statementCoverageAssessmentText(e.coverageAssessment):'',
  e.monthlyCoverage?'Сверка по месяцам: '+e.monthlyCoverage.map(a=>a.from.slice(0,7)+' — '+(a.status==='reconciled'?'заявленные интервалы сверены':a.status==='partial'?'частичное покрытие':'покрытие не подтверждено')).join('; ')+'.':'',
  e.months.some((m,i)=>m.incomeMinor==='0'&&e.monthlyCoverage?.[i]?.status==='reconciled')?'В сверенном периоде есть месяц без учтённого дохода. Ноль сохранён в стресс-сценарии; стабильный положительный доход не предполагается.':'',
  'Диапазон учтённых доходов: '+fmt(min(incomes))+' — '+fmt(max(incomes))+' в месяц. Диапазон расходов с телом кредита: '+fmt(min(outflows))+' — '+fmt(peak)+'. Медианный месяц по расходам: '+fmt(median)+'.',
  excess>0n?'Самый затратный месяц выше медианы на '+fmt(excess)+'. Это сигнал проверить крупные или нерегулярные расходы, но не доказательство, что разницу можно исключить из бюджета.':'',
  max(principal)>0n?'Дополнительно учтённое погашение тела кредита (вне доходов и расходов): '+fmt(sum(principal))+' за период; максимальная месячная сумма '+fmt(max(principal))+'. Эти платежи не считаются свободными средствами.':'',
  e.grossExpensesMinor!==undefined&&e.expenseReductionsMinor!==undefined?'Расходные списания до возвратов и возмещений: '+fmt(e.grossExpensesMinor)+'. Уменьшения расходов: '+fmt(e.expenseReductionsMinor)+'. Для бюджета использованы чистые расходы; возмещения не прибавлены повторно к доходу.':''
 ];
 return lines.filter(Boolean).join('\n\n');
}
export function goalBudgetText(e:GoalBudgetEvidence,knownIncome?:string,knownLiving?:string){
 const monthly=e.months.map(m=>m.month.slice(0,7)+': доход '+fmt(m.incomeMinor)+', расходы и тело кредита '+fmt(m.outflowMinor)+', остаток '+fmt(m.remainingMinor)+'.').join('\n');
 const deficit=e.months.filter(m=>BigInt(m.remainingMinor)<0n);
 const parts=['Диагностика по сохранённым операциям за '+e.from+' — '+e.through+'.',monthly,goalBudgetQualityText(e),
  'Среднемесячный учтённый доход: '+fmt(e.averageIncomeMinor)+'. Среднемесячные расходы с погашением тела кредита: '+fmt(e.averageOutflowMinor)+'. Средний остаток: '+fmt(e.averageRemainingMinor)+', минимальный: '+fmt(e.minimumRemainingMinor)+'.',
  deficit.length?'В '+deficit.length+' из 3 месяцев расходы превышали учтённый доход. Сначала проверьте причины дефицита.':'Исторический остаток меняется от месяца к месяцу; он не гарантирует будущую доступную сумму.',
  e.categories.length?'Крупнейшие учтённые категории за период: '+e.categories.map(c=>c.label+' — '+fmt(c.amountMinor)).join('; ')+'. Проверьте, какие из них можно сократить; обязательные расходы не считаю автоматически сокращаемыми.':'',
  e.stress?'Стресс-сценарий по наблюдениям (минимальный месячный доход и максимальные расходы с телом кредита, даже если они были в разные месяцы): '+(BigInt(e.stress.conservativeRemainingMinor)<0n?'дефицит '+fmt(-BigInt(e.stress.conservativeRemainingMinor)):'остаток '+fmt(e.stress.conservativeRemainingMinor))+' в месяц. Это не прогноз вероятности и не подтверждение доступных денег.':'',
  e.stress?'Условные варианты резерва на 1, 3 и 6 месяцев максимальных наблюдаемых расходов: '+e.stress.reserveScenarios.map(s=>s.months+' мес. — '+fmt(s.targetMinor)).join('; ')+'. Не прибавлены к ежемесячным расходам: для фактической цели резерва нужны подтверждённые обязательства, уже доступный ликвидный запас и выбранный горизонт.':'',
  'Трёх месяцев недостаточно для вывода о годовой сезонности; разовые, ежегодные и нерегулярные расходы нужно учитывать отдельно.',
  ...e.issues,'Внутренние переводы не прибавлены к доходам и расходам. Тело кредита, уже включённое в расходы или вычтенное из доходов, повторно не прибавляется. Дополнительно учтены только подтверждённые части тела кредита вне этих показателей. Неучтённые счета, наличные, будущие обязательства и полнота импорта не подтверждаются этим отчётом.'];
 if(knownLiving!==undefined)parts.push('Ваш ранее заданный бюджет на жизнь сохранён; расчёт его не меняет.');
 else if(e.eligible&&knownIncome!==undefined&&BigInt(calculatorRublesMinor(knownIncome))>BigInt(e.maximumOutflowMinor))parts.push('Осторожный сценарий'+(e.coverageAssessment?.status==='reconciled'?' по сверенным заявленным интервалам':' по имеющимся операциям, без подтверждения полного бюджета')+': оставить на жизнь '+fmt(e.maximumOutflowMinor)+' в месяц (максимум учтённых расходов за три месяца). При указанном доходе остаток составит '+fmt(BigInt(calculatorRublesMinor(knownIncome))-BigInt(e.maximumOutflowMinor))+'. Только если вы самостоятельно подтвердили, что эта сумма покрывает все обязательства, резерв и расходы вне импорта, напишите «используй рассчитанный бюджет». Это принятие условного сценария, а не подтверждение полноты выписок.');
 else parts.push('Укажите подтверждённую сумму на жизнь и обязательства в месяц. Не буду автоматически считать исторический остаток свободными деньгами.');
 parts.push('Исходная цель накопления сохранена.');
 return parts.filter(Boolean).join('\n\n');
}

/** The approved historical budget is a scenario tied to its source revisions. */
export function confirmedGoalBudgetSource(e:GoalBudgetEvidence,amountRubles:string){return {calculationBasis:budgetBasis,from:e.from,through:e.through,dataRevision:e.dataRevision,accessRevision:e.accessRevision,globalRevision:e.globalRevision,date:e.date,timezone:e.timezone,amountRubles,coverage:e.coverageAssessment?.status??'unverified'};}
export function confirmedGoalBudgetFresh(source:{calculationBasis?:string;dataRevision:string;accessRevision?:string;globalRevision?:number;date?:string;timezone?:string|null},env:Environment){return source.calculationBasis===budgetBasis&&source.dataRevision===env.dataRevision&&source.accessRevision===env.accessRevision&&source.globalRevision===env.global.revision&&source.date===env.date&&source.timezone===(env.timezone??null);}
