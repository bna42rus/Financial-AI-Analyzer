import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {MonthlyFinancialReport} from '../../../packages/analyzer/src/next/monthly-financial-report.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {sectionFacts,factDisplay} from '../../../packages/analyzer/src/report.ts';
import type {ReportSection,ReportResult} from '../../../packages/analyzer/src/report.ts';
import {evaluateBudgetRead} from '../../../packages/analyzer/src/budget-evaluation.ts';
import {budgetWindow} from '../../../packages/finance-core/src/budgets.ts';
import type {Budget} from '../../../packages/finance-core/src/budgets.ts';
import {queryOperations} from '../../../packages/finance-core/src/operations.ts';
import type {operationsDataset} from './operations.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
type Dataset=Awaited<ReturnType<typeof operationsDataset>>;
type Read=(query:Query)=>Promise<{answer:Answer;dependencyIds?:string[]}>;
const money=(n:string)=>factDisplay(n,'money');
/** No cross-section sum: budgets overlap ledger expenses, and loan payments
 * overlap the expense section according to the account's effective loan mode. */
export async function buildMonthlyFinancialReport(request:Extract<MonthlyFinancialReport,{kind:'month'}>,env:Environment,data:Dataset,budgets:Budget[],now:Date,read:Read){
 const {from,through,observedThrough}=request,sections:ReportSection[]=[],deps=new Set<string>();
 const {metric:_metric,from:_from,through:_through,...scope}=env.global.filter;
 const filter={...scope,from,through:observedThrough};
 const base=(metric:Query['metric']):Query=>({name:'query_finances',metric,grouping:'none',comparison:'none',filter});
 const partial=observedThrough!==through,period=from+' — '+observedThrough;
 const lines=['Единый отчёт: '+period+(partial?' (неполный месяц; факт по текущую дату).':'.')];
 const append=async(index:number,label:string,metric:Query['metric'])=>{
  const r=await read(base(metric));
  if(!r.answer.query||!r.answer.analysis||r.answer.analysis.value===null){sections.push({index,label,error:{code:'TASK_REPORT_SECTION_UNAVAILABLE',text:'Показатель недоступен; нулём не заменён.'}});lines.push(label+': данные недоступны.');return;}
  for(const id of r.dependencyIds??[])deps.add(id);
  sections.push({index,label,answer:r.answer,asOf:observedThrough});lines.push(label+': '+money(r.answer.analysis.value)+'. Операций: '+r.answer.analysis.count+'.');
 };
 await append(1,'Расходы', 'expenses');
 const matching=budgets.filter(b=>{const w=budgetWindow(b.definition.period,from);return w.from===from&&w.through===through;});
 const bounded=matching.map(b=>partial?{...b,definition:{...b.definition,period:{kind:'fixed' as const,from,through:observedThrough}}}:b);
 const result=evaluateBudgetRead(data,bounded,{date:observedThrough},now,'actual');
 for(const id of result.dependencyIds)deps.add(id);
 result.value.notice+=' Включены только бюджеты с исходным окном '+from+' — '+through+'. Бюджеты используют собственную область; суммы не складываются с общими расходами. '+(partial?'Факт ограничен текущей датой; лимит за весь месяц сохранён.':'');
 sections.push({index:2,label:'Бюджеты',budgets:result.value,asOf:observedThrough});
 lines.push(matching.length?'Бюджеты за выбранный месяц: '+result.value.items.map(b=>sanitizeText(b.name)+' ('+(b.basis==='gross'?'до возвратов':'за вычетом возвратов')+'): '+(b.enabled&&b.indicator?money(b.indicator.usedMinor)+' из '+money(b.indicator.limitMinor):'показатель недоступен или бюджет отключён')).join('; ')+'.':'Бюджеты: нет сохранённых бюджетов с точно совпадающим месячным окном.');
 await append(3,'Выплаты по кредитам','loan_payments');
 const loanRows=queryOperations(data.operations,data.state,{filter:{...filter,metric:'loan_payments'},sort:'date',direction:'asc',group:'none'}).operations;
 const modes=[...new Set(loanRows.map(o=>data.state.accounts.find(a=>a.id===o.accountId)?.loanMode??data.state.loanMode))].sort();
 lines.push('Режим учёта расходов по кредитам: '+(modes.length?modes.map(m=>m==='cashflow'?'денежный':'экономический').join(' и '):'в выбранном периоде нет наблюдаемых кредитных платежей')+'. Сумма выплат — наблюдаемый денежный поток, а не расчёт будущего графика или остаток долга. Если операций нет, это не доказывает отсутствие кредитов.');
 const limitation='Бюджеты используют собственные фильтры и базу учёта. Расходы, бюджеты и кредитные выплаты пересекаются: не складывайте их. Полнота выписок не подтверждена. Ни операции, ни настройки не изменены.';
 lines.push(limitation);
 const report:ReportResult={version:'cashneuro-report/1',sections,facts:sections.flatMap(sectionFacts),narrative:[{kind:'limitation',text:limitation}]};
 const answer:Answer={registryVersion,mode:'deterministic',text:lines.join('\n\n'),report};
 return {answer,dependencyIds:connectedDependencies([...deps],data.links)};
}
