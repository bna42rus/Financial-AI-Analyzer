import type {Budget} from '../../../packages/finance-core/src/budgets.ts';
import {budgetWindow,calendarDay,limitAt,budgetIndicator,calculateBudget} from '../../../packages/finance-core/src/budgets.ts';
import {createOperationSelector,queryOperations,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationsCatalog,OperationRow,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {canonicalFilter} from '../../../packages/analyzer/src/next/financial-equality.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import type {BudgetComparison,BudgetLimitChange} from '../../../packages/analyzer/src/next/budget-decisions.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import {ChangeError} from '../../../packages/analyzer/src/assistant-changes.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
type Dataset={catalog:OperationsCatalog;rows:OperationRow[]};
const money=(n:bigint|string)=>factDisplay(n.toString(),'money');
const named=(budgets:Budget[],name:string)=>{
 const matches=budgets.filter(b=>foldSource(b.name)===foldSource(name));
 if(matches.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 return matches[0]!;
};
const span=(w:{from:string;through:string})=>w.from+' — '+w.through;
const label=(b:Budget)=>sanitizeText(b.name);
const say=(text:string,ids:string[]=[])=>({text,dependencyIds:[...new Set(ids)]});
export function compareCategoryBudget(input:BudgetComparison,env:Environment,data:Dataset,budgets:Budget[],now:Date){
 const category=data.catalog.categories.find(c=>c.id===input.categoryId);
 const matches=budgets.filter(b=>foldSource(b.name)===foldSource(input.budget));
 if(!category||matches.length!==1)return say('Не удалось однозначно определить категорию и бюджет. Укажите точное название бюджета и полный путь категории.');
 const b=matches[0]!,today=calendarDay(now,b.definition.timezone),at=input.period.through??env.global.filter.through??today;
 if(at>today)return say('Будущий факт бюджета неизвестен; выберите завершённый или текущий период.');
 const actual=calculateBudget(b,data.rows,data.catalog,at);
 if(!b.enabled||b.dependencyStatus!=='ready'||!actual.indicator)return say('Выбранный бюджет отключён, требует настройки или не имеет действующего лимита; сопоставимый факт не подтверждён.');
 const period={from:input.period.from??env.global.filter.from??actual.period.from,through:input.period.through??env.global.filter.through??actual.period.through};
 if(period.from>period.through)return say('Границы отчёта несовместимы с периодом бюджета.');
 const global=env.global.filter;
 if(global.metric&&global.metric!=='expenses'&&global.metric!=='gross_expenses')return say('Текущий показатель не является расходами; снимите несовместимый фильтр.');
 const root=category.parentId??category.id;
 if(global.categoryIds&&!global.categoryIds.includes(root)||global.subcategoryIds&&category.parentId&&!global.subcategoryIds.includes(category.id))
  return say('Выбранная категория не входит в текущий фильтр; область не расширена.');
 const f:OperationsFilter={...global,...period,categoryIds:[root],...(category.parentId?{subcategoryIds:[category.id]}:{}),role:global.role??'expense',inclusion:global.inclusion??(global.includeExcluded?'any':'included')};
 const report=queryOperations(data.rows,data.catalog,{filter:f,sort:'date',direction:'asc',group:'none'}),sameBasis=global.metric==='gross_expenses'?'gross':'net';
 const categoryFact=sameBasis==='gross'?report.summary.grossExpensesMinor:report.summary.netExpensesMinor;
 const fact=actual.indicator.factMinor;
 const scopeOnly=(v:OperationsFilter)=>{const copy={...v};delete copy.from;delete copy.through;delete copy.metric;return copy;};
 const differences:string[]=[];
 if(period.from!==actual.period.from||period.through!==actual.period.through)differences.push('разные периоды');
 if(sameBasis!==b.definition.basis)differences.push('разная база: '+(sameBasis==='net'?'категория за вычетом возвратов':'категория до возвратов')+', '+(b.definition.basis==='net'?'бюджет за вычетом возвратов':'бюджет до возвратов'));
 if(canonicalFilter(scopeOnly(f))!==canonicalFilter(scopeOnly(actual.filter)))differences.push('различаются фильтры счетов, категорий, дат проводки, статуса или состава операций');
 const delta=BigInt(categoryFact)-BigInt(fact);
 const budgetRows=queryOperations(data.rows,data.catalog,{filter:actual.filter,sort:'date',direction:'asc',group:'none'}).operations;
 const why=differences.length?'Установленные различия условий: '+differences.join('; ')+'. Разность не распределяю по причинам без независимого сопоставления частей.':
  delta===0n?'При одинаковом периоде, фильтрах и базе факты совпадают.':'При одинаковых условиях обнаружено расхождение; требуется техническая сверка, причину не предполагаю.';
 const uncertainClock=(filter:OperationsFilter)=>{
  const {weekdays,timeFrom,timeThrough,...withoutClock}=filter;
  return !!(weekdays?.length||timeFrom||timeThrough)&&createOperationSelector(data.rows,data.catalog)(withoutClock).some(row=>!temporalInformationKnown(row,filter));
 };
 return {...say('Категория «'+sanitizeText(category.name)+'», '+span(period)+': '+money(categoryFact)+'. Бюджет «'+label(b)+'», '+span(actual.period)+': факт '+money(fact)+'. Разница (категория минус бюджет): '+money(delta)+'. '+why+
  ' По бюджету валовые расходы '+money(actual.summary.grossExpensesMinor)+', уменьшения '+money(actual.summary.expenseReductionsMinor)+', чистые расходы '+money(actual.summary.netExpensesMinor)+'. Лимит бюджета не является его фактом. Никаких изменений не сделано.',[...report.operations,...budgetRows].map(o=>o.id)),
  values:{...(report.operations.length&&!uncertainClock(f)?{category_expense_fact:categoryFact}:{}),...(budgetRows.length&&!uncertainClock(actual.filter)?{budget_expense_fact:fact}:{})}};
}
type Planned={budget:Budget;window:ReturnType<typeof budgetWindow>;before:bigint;after:bigint;description:string[]};
function planOne(b:Budget,applyFrom:'current'|'next',now:Date,data:Dataset|undefined,change:(before:bigint)=>bigint):Planned{
 const today=calendarDay(now,b.definition.timezone),current=budgetWindow(b.definition.period,today);
 if(!b.enabled||b.dependencyStatus!=='ready'||current.through<today)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const effective=applyFrom==='next'?current.next:current.from;
 if(!effective)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const window=budgetWindow(b.definition.period,effective),raw=limitAt(b.limits,window.from);
 if(raw===null)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const before=BigInt(raw),after=change(before);
 if(after<0n||after===before||after>9999999999999999n)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const description=['Бюджет «'+label(b)+'»: '+money(before)+' → '+money(after)+'.','Период применения: '+span(window)+'.'];
 if(applyFrom==='current'&&data){
  const actual=calculateBudget(b,data.rows,data.catalog,today);
  if(!actual.indicator)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const next=budgetIndicator(actual.indicator.factMinor,after.toString());
  description.push('Сохранённый факт: '+money(actual.indicator.factMinor)+'. Остаток лимита до: '+money(actual.indicator.remainingMinor)+', после: '+money(next.remainingMinor)+'. Превышение после: '+money(next.overMinor)+'.');
 }else if(applyFrom==='current')description.push('По сохранённому плану: изменение лимита, без неподтверждённого факта расходов.');
 else description.push('Будущие расходы неизвестны; показываю изменение лимита, а не прогноз факта.');
 return {budget:b,window,before,after,description};
}
export function budgetLimitProposal(change:BudgetLimitChange,budgets:Budget[],data:Dataset|undefined,now:Date,requestId:string):AssistantProposal{
 const amount=BigInt(change.amountMinor);
 const item=(p:Planned)=>({kind:'set_budget_limit' as const,id:p.budget.id,limitMinor:p.after.toString(),applyFrom:change.applyFrom});
 if(change.kind==='reduce_budget_limit'){
  const p=planOne(named(budgets,change.name),change.applyFrom,now,data,before=>{if(amount<0n||amount>=before)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');return amount;});
  return {version:'cashneuro-change-proposal/1',intent:item(p),sourceAnswerId:null,title:'Уменьшить лимит бюджета «'+label(p.budget)+'»',description:[...p.description,'Операции и лимит не изменены до подтверждения.']};
 }
 const a=named(budgets,change.fromName),b=named(budgets,change.toName);
 if(a.id===b.id||amount<=0n||a.definition.timezone!==b.definition.timezone)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const source=planOne(a,change.applyFrom,now,data,before=>before-amount),target=planOne(b,change.applyFrom,now,data,before=>before+amount);
 if(source.window.from!==target.window.from||source.window.through!==target.window.through)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 if(source.before+target.before!==source.after+target.after)throw new TypeError('BUDGET_LIMIT_SUM_MISMATCH');
 return {version:'cashneuro-change-proposal/1',intent:{kind:'compound',id:requestId,items:[item(source),item(target)]},sourceAnswerId:null,title:'Перераспределить лимиты двух бюджетов',description:[
  ...source.description,...target.description,'Сумма лимитов сохраняется: '+money(source.before+target.before)+'. Перенос: '+money(amount)+'.',
  'Бюджеты могут пересекаться по операциям; сумма лимитов не равна общим расходам. Перенос не меняет финансовые операции. Оба изменения будут применены только после единого подтверждения.'
 ]};
}
