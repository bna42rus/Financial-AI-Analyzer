/** Scenario calculations, not a budget mutation or promised savings. */
import {calculateFinancial,calculatorRublesMinor} from '../calculators.ts';
import {disposableIncome} from './goal-context.ts';
import type {GoalDraft} from './goal-context.ts';
import {goalBudgetFresh} from './goal-budget.ts';
import type {GoalBudgetEvidence} from './goal-budget.ts';
import type {Environment} from './tasks.ts';
import {foldSource} from './source-literals.ts';
import type {AnalysisResult} from '../analysis.ts';
const m=(s:string)=>BigInt(calculatorRublesMinor(s));
const rub=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
const fmt=(n:bigint)=>{const a=n<0n?-n:n;return (n<0n?'−':'')+(a/100n).toLocaleString('ru-RU')+(a%100n?','+(a%100n).toString().padStart(2,'0'):'')+' ₽';};
export function optimizationChoice(question:string):10|20|null{
 const match=/^(?:выбираю|прими|примите|применяй|примени|примените|используй|используйте) (?:вариант|сценарий) экономии (10|20)\s*%[.!?]*$/u.exec(foldSource(question));
 return match?Number(match[1]) as 10|20:null;
}
export function optimizationBasis(draft:GoalDraft){
 const v=draft.values;
 return JSON.stringify([v.targetRubles,v.initialRubles,v.monthlyIncomeRubles,v.incomeBasis,draft.netIncome?.amountRubles,v.monthlyLivingRubles,v.months,v.annualRatePercent,!!draft.ambiguousTerms,draft.budgetSource?.optimizationPercent]);
}
export function adoptOptimization(draft:GoalDraft,percent:10|20,env:Environment){
 const candidate=draft.budgetCandidate;
 if(!candidate||!goalBudgetFresh(candidate,env)||draft.optimizationBasis!==optimizationBasis(draft))throw new TypeError('TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED');
 const selected=expenseOptimization(draft,candidate).scenarios.find(s=>s.percent===percent);
 if(!selected||BigInt(selected.savingMinor)<=0n)throw new TypeError('TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED');
 const amount=rub(BigInt(selected.budgetMinor));
 draft.values.monthlyLivingRubles=amount;draft.evidence.monthlyLivingRubles=env.question;
 draft.budgetSource={from:candidate.from,through:candidate.through,dataRevision:candidate.dataRevision,amountRubles:amount,optimizationPercent:percent};
 delete draft.budgetCandidate;delete draft.optimizationBasis;
}
export type OptimizationScenario={percent:0|10|20;savingMinor:string;budgetMinor:string;availableMinor:string;months:number|null;deadlineShortfallMinor:string|null};
export function expenseOptimization(draft:GoalDraft,e:GoalBudgetEvidence):{scenarios:OptimizationScenario[];reason?:string}{
 const o=e.optimization,income=disposableIncome(draft),v=draft.values;
 if(draft.budgetSource?.optimizationPercent)return {scenarios:[],reason:'Бюджет уже рассчитан с сокращением расходов. Чтобы не вычитать экономию повторно, сначала укажите новый исходный бюджет на жизнь.'};
 if(!o?.recurring.length)return {scenarios:[],reason:'Не найдено достаточно повторяющихся потенциально сокращаемых категорий.'};
 if(e.issues.length)return {scenarios:[],reason:'Сначала нужно проверить неполные или неопределённые данные: общий эффект для бюджета пока не доказан.'};
 if(income===undefined||v.incomeBasis==='gross'&&!draft.netIncome)return {scenarios:[],reason:'Для влияния на бюджет нужен ежемесячный доход на руки.'};
 if(draft.ambiguousTerms)return {scenarios:[],reason:'Сначала нужно уточнить принадлежность ставки и срока.'};
 const baseline=v.monthlyLivingRubles===undefined?BigInt(e.maximumOutflowMinor):m(v.monthlyLivingRubles);
 const base=o.recurring.reduce((s,c)=>s+BigInt(c.minimumMinor),0n);
 if(baseline<=0n||base>baseline)return {scenarios:[],reason:'Исторические категории не согласуются с указанным бюджетом на жизнь. Уточните его состав.'};
 const scenarios:OptimizationScenario[]=[];
 for(const percent of [0,10,20] as const){
  // Floor each amount independently; alternatives never added together.
  const saving=o.recurring.reduce((s,c)=>s+BigInt(c.minimumMinor)*BigInt(percent)/100n,0n);
  const living=baseline-saving,available=m(income)-living;
  let months:number|null=null,deadlineShortfallMinor:string|null=null;
  if(v.targetRubles!==undefined&&v.initialRubles!==undefined){
   try{
    if(v.months!==undefined){
     const result=calculateFinancial({kind:'savings_goal',targetRubles:v.targetRubles,initialRubles:v.initialRubles,annualRatePercent:v.annualRatePercent??'0',months:v.months});
     if('metrics' in result&&result.kind==='savings_goal'){
      const gap=BigInt(result.metrics[1]!.value)-available;
      deadlineShortfallMinor=(gap>0n?gap:0n).toString();
     }
    }
    if(m(v.initialRubles)>=m(v.targetRubles))months=0;
    else if(available>0n){
     const result=calculateFinancial({kind:'goal_term',targetRubles:v.targetRubles,initialRubles:v.initialRubles,annualRatePercent:v.annualRatePercent??'0',monthlyAdditionRubles:rub(available)});
     if('metrics' in result&&result.kind==='goal_term'&&BigInt(result.metrics[3]!.value)>=m(v.targetRubles))months=Number(result.metrics[2]!.value);
    }
   }catch{/* An unreachable goal is not assigned a fictitious duration. */}
  }
  scenarios.push({percent,savingMinor:saving.toString(),budgetMinor:living.toString(),availableMinor:available.toString(),months,deadlineShortfallMinor});
 }
 return {scenarios};
}
export function expenseOptimizationText(draft:GoalDraft,e:GoalBudgetEvidence){
 const o=e.optimization;if(!o)return '';
 const parts=['Варианты оптимизации расходов'];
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
 const regularIncome=income.recurring.filter(p=>p.regular&&p.count>=3&&BigInt(p.typicalMinor)>0n).slice(0,5);
 const regularExpenses=expenses.recurring.filter(p=>p.regular&&p.count>=3&&BigInt(p.typicalMinor)>0n);
 const subscriptions=regularExpenses.filter(p=>p.category==='subscriptions');
 const others=regularExpenses.filter(p=>p.category!=='subscriptions');
 const describe=(p:typeof regularExpenses[number])=>p.merchant+' — '+p.count+' списаний, типичная сумма '+fmt(BigInt(p.typicalMinor))+(p.estimate?', оценка '+fmt(BigInt(p.estimate.monthlyMinor))+'/мес.':'');
 return [
  'Проверка регулярности поступлений и списаний',
  regularIncome.length?'Повторяющиеся поступления: '+regularIncome.map(p=>p.merchant+' — '+p.count+' поступлений, типичная сумма '+fmt(BigInt(p.typicalMinor))).join('; ')+'. Это наблюдение по операциям, не гарантия будущего дохода.':'Достаточных признаков регулярных поступлений в показанной выборке нет. Это не доказывает отсутствия зарплаты.',
  subscriptions.length?'Проверьте, нужны ли вам повторяющиеся подписки: '+subscriptions.slice(0,5).map(describe).join('; ')+'.':'Среди показанных устойчиво повторяющихся списаний не выявлено подтверждённых по категории кандидатов в подписки.',
  others.length?'Другие повторяющиеся списания для проверки обязательств: '+others.slice(0,5).map(describe).join('; ')+'.':'',
  'Повторные покупки и платежи не обязательно являются подписками. Отмена, активность услуг и будущие суммы не подтверждены. Возможную экономию по получателям не складываю с экономией по категориям.'
 ].filter(Boolean).join('\n\n');
}
