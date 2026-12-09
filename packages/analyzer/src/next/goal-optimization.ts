import {requiredFinancialMetric as metric} from '../financial-metrics.ts';
/** Scenario calculations, not a budget mutation or promised savings. */
import {calculateFinancial,calculatorRublesMinor} from '../calculators.ts';
import {disposableIncome} from './goal-context.ts';
import type {GoalDraft} from './goal-context.ts';
import {goalBudgetFresh,confirmedGoalBudgetSource} from './goal-budget.ts';
import type {GoalBudgetEvidence} from './goal-budget.ts';
import type {Environment} from './tasks.ts';
import {foldSource} from './source-literals.ts';
import type {AnalysisResult} from '../analysis.ts';
import {categoryOptimizationRequest,categoryNameMatches,reductionBasisPoints} from './goal-optimization-language.ts';
import type {CategoryReduction} from './goal-optimization-language.ts';
export {categoryOptimizationRequest} from './goal-optimization-language.ts';
export type {CategoryReduction} from './goal-optimization-language.ts';
const m=(s:string)=>BigInt(calculatorRublesMinor(s));
const rub=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
const fmt=(n:bigint)=>{const a=n<0n?-n:n;return (n<0n?'−':'')+(a/100n).toLocaleString('ru-RU')+(a%100n?','+(a%100n).toString().padStart(2,'0'):'')+' ₽';};
export function optimizationChoice(question:string):10|20|null{
 const match=/^(?:выбираю|прими|примите|применяй|примени|примените|используй|используйте) (?:вариант|сценарий) экономии (10|20)\s*%[.!?]*$/u.exec(foldSource(question));
 return match?Number(match[1]) as 10|20:null;
}
/** The same parser is used by proof-first routing and the task compiler.
 * Contextual edits are offered as a fresh preview, not as consent to apply. */
export function categoryOptimizationForDraft(question:string,draft:GoalDraft):CategoryReduction[]|null{
 const explicit=categoryOptimizationRequest(question);
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const existing=draft.optimizationSelection;
 if(!existing?.length)return explicit;
 const prefix=/^(?:а(?: теперь)?|тогда|теперь|добавь(?:те)?|еще)\s+(?!если(?:\s|$)|что(?:\s|$)|можно(?:\s|$))(.+)$/u.exec(q);
 if(!prefix)return explicit;
 const rest=prefix[1]!,changes=categoryOptimizationRequest(rest)??categoryOptimizationRequest('сократи '+rest);
 if(!changes)return explicit;
 const o=draft.budgetCandidate?.optimization;
 const observed=[...(o?.allRecurring??[]),...(o?.allObserved??[])];
 const key=(label:string)=>{const matches=categoryNameMatches(label,observed);return matches.length===1?matches[0]!.key:null;};
 const merged=structuredClone(existing);
 const edited=new Set<string>();
 for(const change of changes){
  const k=key(change.label),identity=k===null?'label:'+change.label:'id:'+k;
  if(edited.has(identity))return null;
  edited.add(identity);
  const hits=merged.flatMap((entry,i)=>entry.label===change.label||k!==null&&key(entry.label)===k?[i]:[]);
  if(hits.length>1)return null;
  if(hits.length===1)merged[hits[0]!]=change;else merged.push(change);
  if(merged.length>5)return null;
 }
 return merged;
}
export function acceptsCategoryOptimization(question:string,draft?:GoalDraft){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 if(/^(?:примени|примените|используй|используйте|выбираю) (?:выбранный|рассчитанный) сценарий экономии$/u.test(q))return true;
 return !!draft?.optimizationSelection?.length&&/^(?:(?:да|хорошо|ок|окей)[, ]+)?(?:(?:примени(?:те)?|применяй(?:те)?|учти(?:те)?|используй(?:те)?|возьми(?:те)?) (?:эту экономию|этот сценарий экономии|этот вариант экономии|эти сокращения)(?: в (?:мой )?план(?: накоплений)?)?|пересчитай(?:те)? (?:мой )?план(?: накоплений)? с этой экономией)$/u.test(q);
}
export function optimizationBasis(draft:GoalDraft){
 const v=draft.values;
 return JSON.stringify([v.targetRubles,v.initialRubles,v.monthlyIncomeRubles,v.incomeBasis,draft.netIncome?.amountRubles,v.monthlyLivingRubles,v.months,v.annualRatePercent,!!draft.ambiguousTerms,draft.budgetSource?.optimizationPercent,draft.budgetSource?.optimizationCategories,draft.optimizationSelection]);
}
export function adoptOptimization(draft:GoalDraft,percent:10|20,env:Environment){
 const candidate=draft.budgetCandidate;
 if(draft.optimizationSelection||!candidate||!goalBudgetFresh(candidate,env)||draft.optimizationBasis!==optimizationBasis(draft))throw new TypeError('TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED');
 const selected=expenseOptimization(draft,candidate).scenarios.find(s=>s.percent===percent);
 if(!selected||BigInt(selected.savingMinor)<=0n)throw new TypeError('TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED');
 const amount=rub(BigInt(selected.budgetMinor));
 draft.values.monthlyLivingRubles=amount;draft.evidence.monthlyLivingRubles=env.question;
 draft.budgetSource={...confirmedGoalBudgetSource(candidate,amount),optimizationPercent:percent};
 delete draft.budgetCandidate;delete draft.optimizationBasis;
}
export type OptimizationScenario={percent:0|10|20;savingMinor:string;budgetMinor:string;availableMinor:string;months:number|null;deadlineShortfallMinor:string|null};
type OptimizationAmounts=Omit<OptimizationScenario,'percent'>;
export function expenseOptimization(draft:GoalDraft,e:GoalBudgetEvidence):{scenarios:OptimizationScenario[];reason?:string}{
 const o=e.optimization,income=disposableIncome(draft),v=draft.values;
 if(draft.budgetSource?.optimizationPercent||draft.budgetSource?.optimizationCategories)return {scenarios:[],reason:'Бюджет уже рассчитан с сокращением расходов. Чтобы не вычитать экономию повторно, сначала укажите новый исходный бюджет на жизнь.'};
 if(o?.loanProtectionIncomplete)return {scenarios:[],reason:'Разбивка кредитных платежей по категориям неполная; нельзя подтвердить, какие расходы безопасно сокращать.'};
 if(!o?.recurring.length)return {scenarios:[],reason:'Не найдено достаточно повторяющихся потенциально сокращаемых категорий.'};
 if(e.issues.length)return {scenarios:[],reason:'Сначала нужно проверить неполные или неопределённые данные: общий эффект для бюджета пока не доказан.'};
 if(income===undefined||v.incomeBasis==='gross'&&!draft.netIncome)return {scenarios:[],reason:'Для влияния на бюджет нужен ежемесячный доход на руки.'};
 if(draft.ambiguousTerms)return {scenarios:[],reason:'Сначала нужно уточнить принадлежность ставки и срока.'};
 const baseline=v.monthlyLivingRubles===undefined?BigInt(e.maximumOutflowMinor):m(v.monthlyLivingRubles);
 const base=o.recurring.reduce((s,c)=>s+BigInt(c.minimumMinor),0n);
 if(!optimizationBudgetCompatible(e,baseline,base))return {scenarios:[],reason:'Исторические категории и наблюдавшееся погашение тела кредита не согласуются с указанным бюджетом на жизнь. Уточните его состав; платежи по телу кредита не сокращаются.'};
 const scenarios:OptimizationScenario[]=[];
 for(const percent of [0,10,20] as const){
  // Floor each amount independently; alternatives never added together.
  const saving=o.recurring.reduce((s,c)=>s+BigInt(c.minimumMinor)*BigInt(percent)/100n,0n);
  scenarios.push({percent,...optimizationAmounts(draft,baseline,saving,income)});
 }
 return {scenarios};
}
/** Selected category amounts and loan principal are disjoint roles in
 * the ledger. Conservatively reserve the largest observed principal payment
 * before permitting savings against either default or selected categories. */
function optimizationBudgetCompatible(e:GoalBudgetEvidence,baseline:bigint,categoryBase:bigint){
 const principal=e.months.reduce((n,month)=>BigInt(month.principalMinor)>n?BigInt(month.principalMinor):n,0n);
 return baseline>0n&&categoryBase>=0n&&categoryBase+principal<=baseline;
}
function optimizationAmounts(draft:GoalDraft,baseline:bigint,saving:bigint,income:string):OptimizationAmounts{
 const v=draft.values;
  const living=baseline-saving,available=m(income)-living;
  let months:number|null=null,deadlineShortfallMinor:string|null=null;
  if(v.targetRubles!==undefined&&v.initialRubles!==undefined){
   try{
    if(v.months!==undefined){
     const result=calculateFinancial({kind:'savings_goal',targetRubles:v.targetRubles,initialRubles:v.initialRubles,annualRatePercent:v.annualRatePercent??'0',months:v.months});
     if('metrics' in result&&result.kind==='savings_goal'){
      const gap=BigInt(metric(result,'monthly_addition'))-available;
      deadlineShortfallMinor=(gap>0n?gap:0n).toString();
     }
    }
    if(m(v.initialRubles)>=m(v.targetRubles))months=0;
    else if(available>0n){
     const result=calculateFinancial({kind:'goal_term',targetRubles:v.targetRubles,initialRubles:v.initialRubles,annualRatePercent:v.annualRatePercent??'0',monthlyAdditionRubles:rub(available)});
     if('metrics' in result&&result.kind==='goal_term'&&BigInt(metric(result,'ending'))>=m(v.targetRubles))months=Number(metric(result,'months'));
    }
   }catch{/* An unreachable goal is not assigned a fictitious duration. */}
  }
  return {savingMinor:saving.toString(),budgetMinor:living.toString(),availableMinor:available.toString(),months,deadlineShortfallMinor};
}
export function categoryExpenseOptimization(draft:GoalDraft,e:GoalBudgetEvidence):{categories:Array<CategoryReduction&{key:string;observedMinimumMinor:string;savingMinor:string}>;base:OptimizationAmounts;scenario:OptimizationAmounts}|{reason:string}{
 const selection=draft.optimizationSelection,o=e.optimization,income=disposableIncome(draft),v=draft.values;
 if(!selection?.length||!o?.allRecurring)return {reason:'Для выбранных категорий нужна новая проверка помесячных расходов.'};
 if(o.loanProtectionIncomplete)return {reason:'Разбивка кредитных платежей по категориям неполная; сокращение пока не рассчитано.'};
 if(o.allTruncated)return {reason:'Помесячная разбивка категорий усечена. Нельзя подтвердить однозначность выбранных категорий без полной разбивки.'};
 if(draft.budgetSource?.optimizationPercent||draft.budgetSource?.optimizationCategories)return {reason:'Бюджет уже рассчитан с сокращением расходов; сначала задайте новый исходный бюджет, чтобы не вычитать экономию дважды.'};
 if(e.issues.length)return {reason:'Неопределённые или неполные данные не позволяют принять общую экономию; сначала проверьте операции.'};
 if(income===undefined||v.incomeBasis==='gross'&&!draft.netIncome||draft.ambiguousTerms)return {reason:'Для оценки общего бюджета нужен доход на руки и однозначные условия цели.'};
 const categories:Array<CategoryReduction&{key:string;observedMinimumMinor:string;savingMinor:string}>=[];
 let basis=0n,saving=0n;
 for(const requested of selection){
  const matches=categoryNameMatches(requested.label,[...o.allRecurring,...(o.allObserved??[])]);
  if(matches.length>1)return {reason:'Для «'+requested.label+'» подходят несколько категорий: '+matches.map(c=>'«'+c.label+'»').join(', ')+'. Укажите точное название нужной категории и процент.'};
  if(categoryNameMatches(requested.label,o.protectedLoanCategories??[]).length||matches.some(c=>o.protectedLoanCategories?.some(p=>p.key===c.key)))return {reason:'Категория «'+requested.label+'» содержит кредитные платежи. Она защищена от сокращения; отдельно уточните расходы без кредитных обязательств.'};
  const item=matches.length===1?o.allRecurring.find(c=>c.key===matches[0]!.key):undefined;
  if(!item||categories.some(c=>c.key===item.key))return {reason:'Категория «'+requested.label+'» не определена однозначно, повторяется либо не имеет положительных расходов во всех трёх месяцах. Не буду считать отсутствующие наблюдения нулём или гарантированной экономией.'};
  const minimum=BigInt(item.minimumMinor),reduction=minimum*reductionBasisPoints(requested.percent)/10000n;
  basis+=minimum;saving+=reduction;
  categories.push({label:item.label,percent:requested.percent,key:item.key,observedMinimumMinor:item.minimumMinor,savingMinor:reduction.toString()});
 }
 const baseline=v.monthlyLivingRubles===undefined?BigInt(e.maximumOutflowMinor):m(v.monthlyLivingRubles);
 if(!optimizationBudgetCompatible(e,baseline,basis)||saving<=0n||saving>basis)return {reason:'Выбранная экономия не согласуется с исходным бюджетом или уменьшает его ниже наблюдавшихся платежей по телу кредита. Уточните бюджет и сумму сокращения.'};
 return {categories,base:optimizationAmounts(draft,baseline,0n,income),scenario:optimizationAmounts(draft,baseline,saving,income)};
}
export function categoryExpenseOptimizationText(draft:GoalDraft,e:GoalBudgetEvidence){
 const result=categoryExpenseOptimization(draft,e);
 if('reason' in result)return 'Сценарий по выбранным категориям не рассчитан. '+result.reason+' Исходный бюджет не изменён.';
 const amount=(s:OptimizationAmounts)=>{const a=BigInt(s.availableMinor);return 'бюджет '+fmt(BigInt(s.budgetMinor))+'/мес., '+(a<0n?'дефицит '+fmt(-a)+'/мес.':'остаток '+fmt(a)+'/мес.')+(s.months===null?'':', срок накопления '+s.months+' мес.')+(s.deadlineShortfallMinor===null?'':', недостаёт для срока '+fmt(BigInt(s.deadlineShortfallMinor))+'/мес.')+'.';};
 return ['Сценарий сокращения выбранных вами категорий.',...result.categories.map(c=>c.label+': осторожная база '+fmt(BigInt(c.observedMinimumMinor))+'/мес., снижение на '+c.percent+'%, условная экономия '+fmt(BigInt(c.savingMinor))+'/мес.'),'Без изменений: '+amount(result.base),'С выбранными сокращениями: экономия '+fmt(BigInt(result.scenario.savingMinor))+'/мес., '+amount(result.scenario),'Это условный план, не гарантированная экономия: подтвердите, что категории входят в ваш бюджет и сокращение выполнимо без нарушения обязательств. Тело кредита не сокращается этим сценарием. Ни операции, ни исходный бюджет не изменены. Чтобы применить только к плану накоплений, скажите, например, «учти эту экономию». Можно также изменить отдельный процент или добавить категорию.'].join('\n\n');
}
export function adoptCategoryOptimization(draft:GoalDraft,env:Environment){
 const candidate=draft.budgetCandidate;
 if(!candidate||!goalBudgetFresh(candidate,env)||draft.optimizationBasis!==optimizationBasis(draft))throw new TypeError('TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED');
 const result=categoryExpenseOptimization(draft,candidate);
 if('reason' in result||BigInt(result.scenario.savingMinor)<=0n)throw new TypeError('TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED');
 const amount=rub(BigInt(result.scenario.budgetMinor));
 draft.values.monthlyLivingRubles=amount;draft.evidence.monthlyLivingRubles=env.question;
 draft.budgetSource={...confirmedGoalBudgetSource(candidate,amount),optimizationCategories:result.categories.map(({label,percent})=>({label,percent}))};
 delete draft.budgetCandidate;delete draft.optimizationBasis;delete draft.optimizationSelection;
}
export function expenseOptimizationText(draft:GoalDraft,e:GoalBudgetEvidence){
 const o=e.optimization;if(!o)return '';
 const parts=['Варианты оптимизации расходов'];
 if(o.protectedLoanCategories?.length)parts.push('Категории с кредитными платежами защищены от сокращения: '+o.protectedLoanCategories.map(c=>c.label).join('; ')+'.');
 for(const c of o.recurring){
  const n=BigInt(c.minimumMinor);
  parts.push(c.label+': положительные расходы во всех трёх месяцах ('+c.monthlyMinor.map(x=>fmt(BigInt(x))).join(' / ')+'). Осторожная база — '+fmt(n)+' в месяц. Сценарий −10%: '+fmt(n/10n)+'; −20%: '+fmt(n/5n)+'.');
 }
 if(o.observedOnly.length)parts.push('Непостоянные или недостаточно наблюдаемые категории: '+o.observedOnly.map(c=>c.label+' ('+c.observedMonths+' из 3 месяцев)').join('; ')+'. Не включены в регулярную экономию.');
 if(o.truncated)parts.push('Показана ограниченная выборка категорий; не все расходы проверены.');
 const plan=expenseOptimization(draft,e);
 if(plan.reason)parts.push(plan.reason);
 if(plan.scenarios.length){
  parts.push('Условное сравнение: '+(draft.values.monthlyLivingRubles!==undefined?'если эти категории входят в ваш указанный бюджет на жизнь':'при бюджете на жизнь, равном максимальным учтённым расходам за три месяца')+'. '+(!draft.netIncome&&draft.values.incomeBasis!=='net'?'Предполагается, что указанный доход — на руки. ':'')+'Ставка накоплений '+(draft.values.annualRatePercent??'0')+'% годовых — условие сценария.');
  for(const s of plan.scenarios){
   const a=BigInt(s.availableMinor);
   parts.push((s.percent===0?'Без сокращения':'Сокращение выбранных категорий на '+s.percent+'%')+': экономия '+fmt(BigInt(s.savingMinor))+'/мес., бюджет на жизнь '+fmt(BigInt(s.budgetMinor))+'/мес., '+(a<0n?'дефицит '+fmt(-a)+'/мес.':'остаток '+fmt(a)+'/мес.')+(s.months===null?'':', срок накопления '+s.months+' мес.')+(s.deadlineShortfallMinor===null?'':', недостаёт для заданного срока '+fmt(BigInt(s.deadlineShortfallMinor))+'/мес.')+'.');
  }
  parts.push('10% и 20% — альтернативные сценарии, а не суммируемые меры. Если категории входят в ваш бюджет и сокращение выполнимо, напишите «примени сценарий экономии 10%» или «примени сценарий экономии 20%». Будет изменено только условие расчёта, а не операции или финансовые обязательства.');
 }
 parts.push('Повторяемость категории не доказывает обязательность или необязательность отдельных платежей. Проверьте покупки, подписки и обязательства. Ни операции, ни исходный бюджет не изменены.');
 return parts.join('\n\n');
}

/** Existing recurring detector supplies the evidence. Do not extrapolate
 * unconfirmed income or combine merchant-level and category-level savings. */
export function goalRecurringText(income:AnalysisResult|undefined,expenses:AnalysisResult|undefined){
 if(!income||!expenses||!income.recurring||!expenses.recurring)return '';
 if(income.recurringFlows&&expenses.recurringFlows){
  const kinds={salary_candidate:'кандидат в зарплатный поток',income_candidate:'поступления',subscription_candidate:'кандидат в подписку',utility_candidate:'коммунальные платежи',debt_candidate:'кредитные/страховые списания',expense_candidate:'прочие списания'};
  const cadences={weekly:'еженедельно',fixed_days:'фиксированный интервал',monthly:'ежемесячно',twice_monthly:'дважды в месяц',quarterly:'ежеквартально',annual:'ежегодно',annual_candidate:'две годовые отметки',irregular:'нерегулярно/недостаточно наблюдений'};
  const describe=(f:NonNullable<AnalysisResult['recurringFlows']>['flows'][number])=>f.label+' ('+f.categoryLabel+'; '+kinds[f.kind]+'): '+cadences[f.cadence]+', '+f.count+' операций, диапазон '+fmt(BigInt(f.minimumMinor))+' — '+fmt(BigInt(f.maximumMinor))+(f.observedMonthlyMinimumMinor!==undefined&&f.observedMonthlyMaximumMinor!==undefined?', наблюдаемый месячный диапазон '+fmt(BigInt(f.observedMonthlyMinimumMinor))+' — '+fmt(BigInt(f.observedMonthlyMaximumMinor)):'')+(f.monthlyEstimateMinor!==undefined?', условный месячный ориентир '+fmt(BigInt(f.monthlyEstimateMinor)):'')+(f.nextDate?', условная следующая дата '+f.nextDate:'')+(f.status==='overdue_or_stale'?', ожидаемый интервал уже истёк':'');
  const incoming=income.recurringFlows.flows.filter(f=>f.status==='observed_pattern'),outgoing=expenses.recurringFlows.flows.filter(f=>f.status==='observed_pattern');
  const irregular=[...income.recurringFlows.flows,...expenses.recurringFlows.flows].filter(f=>f.status!=='observed_pattern');
  return ['Проверка регулярности поступлений и списаний',
   incoming.length?'Наблюдаемые регулярные поступления: '+incoming.slice(0,5).map(describe).join('; ')+'.':'Достаточных признаков регулярных поступлений нет; это не доказывает отсутствия зарплаты.',
   outgoing.length?'Наблюдаемые регулярные списания: '+outgoing.slice(0,8).map(describe).join('; ')+'.':'Достаточных признаков регулярных списаний нет.',
   irregular.length?'Нестабильные или устаревшие наблюдения: '+irregular.slice(0,5).map(describe).join('; ')+'. Не включены в прогноз обязательств.':'',
   income.recurringFlows.limited||expenses.recurringFlows.limited?'Выборка потоков ограничена; полный перечень не подтверждён.':'',
   'Неопределённые получатели, возможные дубли и операции без надёжной даты исключены из распознавания регулярности. Повторяемость и категория не доказывают обязательность, действующую подписку или гарантированный доход. Не складываю эти ориентиры с уже учтённым бюджетом и не вычитаю их повторно.'].filter(Boolean).join('\n\n');
 }
 const regularIncome=income.recurring.filter(p=>p.regular&&p.count>=3&&BigInt(p.typicalMinor)>0n).slice(0,5);
 const regularExpenses=expenses.recurring.filter(p=>p.regular&&p.count>=3&&BigInt(p.typicalMinor)>0n);
 const subscriptions=regularExpenses.filter(p=>p.category==='subscriptions');
 const utilities=regularExpenses.filter(p=>p.category==='utilities');
 const others=regularExpenses.filter(p=>p.category!=='subscriptions'&&p.category!=='utilities');
 const describe=(p:typeof regularExpenses[number])=>p.merchant+' — '+p.count+' списаний, типичная сумма '+fmt(BigInt(p.typicalMinor))+(p.estimate?', оценка '+fmt(BigInt(p.estimate.monthlyMinor))+'/мес.':'');
 return [
  'Проверка регулярности поступлений и списаний',
  regularIncome.length?'Повторяющиеся поступления: '+regularIncome.map(p=>p.merchant+' — '+p.count+' поступлений, типичная сумма '+fmt(BigInt(p.typicalMinor))).join('; ')+'. Это наблюдение по операциям, не гарантия будущего дохода.':'Достаточных признаков регулярных поступлений в показанной выборке нет. Это не доказывает отсутствия зарплаты.',
  subscriptions.length?'Проверьте, нужны ли вам повторяющиеся подписки: '+subscriptions.slice(0,5).map(describe).join('; ')+'.':'Среди показанных устойчиво повторяющихся списаний не выявлено подтверждённых по категории кандидатов в подписки.',
  utilities.length?'Повторяющиеся коммунальные платежи — кандидаты в обязательные расходы: '+utilities.slice(0,5).map(describe).join('; ')+'. Не включаю их автоматически в экономию.':'',
  others.length?'Другие повторяющиеся списания для проверки обязательств: '+others.slice(0,5).map(describe).join('; ')+'.':'',
  expenses.maximum!==null&&BigInt(expenses.maximum)>0n?'Крупнейшее расходное списание: '+fmt(BigInt(expenses.maximum))+'. Стоит проверить его назначение и повторяемость; один размер платежа не доказывает, что расход разовый.':'',
  'Повторные покупки и платежи не обязательно являются подписками. Отмена, активность услуг и будущие суммы не подтверждены. Возможную экономию по получателям не складываю с экономией по категориям.'
 ].filter(Boolean).join('\n\n');
}
