/** Describe the actual open clarification, using the same typed draft
 * rather than reinterpreting a meta-question as a new calculation. */
import type {State} from './tasks.ts';
import {compositionPendingTarget} from './tasks.ts';
import {requiredCalculatorFields} from './calculation.ts';
import {foldSource} from './source-literals.ts';
const labels:Record<string,string>={targetRubles:'сумма, которую нужно накопить',initialRubles:'уже имеющиеся накопления',principalRubles:'исходная сумма',monthlyIncomeRubles:'доход в месяц',monthlyExpensesRubles:'расходы в месяц',monthlyAdditionRubles:'ежемесячное пополнение',months:'срок расчёта',annualRatePercent:'годовая ставка',capitalization:'условие капитализации',payment:'тип платежа',metric:'показатель отчёта',reserveMonths:'срок резерва',priceRubles:'цена покупки',downPaymentRubles:'первоначальный взнос',availableRubles:'доступная сумма',monthlyPaymentRubles:'ежемесячный платёж'};
const descriptions:Record<string,string>={targetRubles:'Это итоговая сумма цели, а не уже накопленные деньги.',initialRubles:'Это деньги, которые уже есть к началу накопления. Целевую сумму менять не нужно.',monthlyExpensesRubles:'Это расходы, которые нужно сохранить в ежемесячном бюджете.',monthlyIncomeRubles:'Это доступный регулярный доход за месяц.',monthlyAdditionRubles:'Это сумма, которую планируете добавлять каждый месяц.',capitalization:'Это условие, будут ли начисленные проценты прибавляться к сумме вклада.',metric:'Это показатель, который нужно посчитать по уже указанной выборке.'};
export function pendingQuestionText(question:string,state:State):string|null{
 const pending=state.pending;if(!pending||state.running)return null;
 const q=foldSource(question).replace(/[.!?]+$/u,'').trim();
 const rate=/^(?:(?:а )?(?:какую|какая) (?:годовую )?ставку|(?:а )?(?:годовую )?ставку чего|(?:а )?(?:годовая )?ставка чего|(?:что значит|что означает|зачем нужна|зачем вам|почему нужна) (?:годовая |годовую )?ставк(?:а|у|и))$/u.test(q);
 const term=/^(?:(?:а )?срок чего|(?:какой|какого) срок(?:а)?|(?:зачем нужен|почему нужен|что значит) срок(?: в месяцах)?)$/u.test(q);
 const capital=/^(?:(?:а )?(?:какую|какая) (?:начальную|накопленную) сумму|(?:а )?(?:начальная|накопленная) сумма чего|что значит (?:начальная|накопленная) сумма)$/u.test(q);
 const generic=/^(?:какие (?:именно )?(?:данные|условия|параметры) (?:еще )?нужны(?: и почему (?:ты|вы) без них не мож(?:ешь|ете) ответить точно)?|что (?:еще )?(?:нужно|уточнить)|зачем (?:это|эти данные|это уточнение)|почему (?:это|эти данные) нужны|я не понимаю (?:вопрос|уточнение))$/u.test(q);
 if(!rate&&!term&&!capital&&!generic)return null;
 if(pending.draft.kind==='goal'){
  if(rate)return 'Для базового плана накопления ставка не обязательна. Если сравнивать вклад, речь о годовой доходности накоплений, а не о ставке ипотеки. Уже заданные условия сохранены.';
  if(term)return 'Срок накопления и срок будущего кредита — разные условия. Для базового плана можно определить срок из доступной ежемесячной суммы. Уже заданные условия сохранены.';
  return 'Сохраняю вашу цель, уже известные накопления, доход и бюджет. Уточните только недостающие условия из предыдущего вопроса.';
 }
 const target=pending.draft.kind==='composed_report'?compositionPendingTarget(pending.draft):null;
 const d=target?.section.kind==='pending_loan'||target?.section.kind==='bound_loan'?{kind:'loan' as const,input:target.section.input}:
  target?.section.kind==='bound_calculation'?{kind:'calculation' as const,calculator:target.section.calculator,input:target.section.input}:
  target?.section.kind==='pending_read'?target.section.draft:pending.draft;
 const kind=d.kind==='loan'?'loan':d.kind==='calculation'?d.calculator:d.kind;
 const missing=target?.missing??(d.kind==='loan'?['principalRubles','annualRatePercent','months'].filter(field=>(d.input as Record<string,unknown>)[field]===undefined):
  d.kind==='calculation'?requiredCalculatorFields(d.calculator).filter(field=>d.input[field]===undefined):d.kind==='read'?['metric']:[]);
 const saving=['savings_goal','goal_term','savings_schedule','deposit','savings_rate_change','deposit_early_close'].includes(kind);
 const credit=kind==='loan'||kind==='secured_loan'||kind==='loan_capacity'||kind==='loan_term'||kind==='refinance';
 const rateFields=missing.filter(field=>/RatePercent$/.test(field));
 let explanation:string|undefined;
 if(rate&&rateFields.length){
  explanation=saving?'Речь о предполагаемой годовой доходности накоплений, например по вкладу, а не о ставке будущей ипотеки. Для условного расчёта без процентов можно указать 0%.':
   credit?'Речь о годовой процентной ставке по кредиту, по которой начисляются проценты. Это не сумма платежа и не полная стоимость кредита.':'Речь о процентной ставке, указанной в условиях этого расчёта.';
 }
 if(term&&missing.includes('months'))explanation=saving?'Это срок накопления или размещения денег, не срок будущего кредита.':credit?'Это срок возврата кредита.':'Это период, за который нужно выполнить расчёт.';
 if(capital){const field=missing.find(field=>field==='initialRubles'||field==='principalRubles');if(field)explanation=field==='initialRubles'?descriptions.initialRubles:credit?'Это сумма самого кредита, не ежемесячный платёж.':'Это сумма денег на начало расчёта.';}
 if(!explanation&&!generic)return null;
 if(!explanation&&!missing.length)return null;
 const named=missing.map(field=>labels[field]??'недостающее условие').join(', ');
 const detail=generic&&missing.length===1?descriptions[missing[0]!]:undefined;
 return [explanation??detail, named?'Осталось уточнить: '+named+'.':null,generic&&credit?'Без этих условий нельзя точно определить платежи и проценты.':null,'Уже заданные условия сохранены.'].filter(Boolean).join(' ');
}
