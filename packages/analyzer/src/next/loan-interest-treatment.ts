/** Loan interest treatment is not deposit capitalization. An ordinary
 * amortization schedule cannot stand in for capitalized unpaid interest. */
import {foldSource} from './source-literals.ts';
export const interestTreatmentField='loan_interest_treatment';
const loan=/(?<!\p{L})(?:кредит\p{L}*|ипотек\p{L}*|заем\p{L}*|займ\p{L}*)(?!\p{L})/u;
const deposit=/(?<!\p{L})(?:вклад\p{L}*|депозит\p{L}*)(?!\p{L})/u;
const capital=/(?<!\p{L})капитализац\p{L}*(?!\p{L})/u;
export function ordinaryLoanTreatment(question:string){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:(?:обычный|стандартный) кредит(?: без капитализации)?|без капитализации(?: процентов)?|проценты (?:плачу|выплачиваю|погашаю) ежемесячно|имею в виду обычный кредит)$/u.test(q);
}
export function ambiguousLoanTreatment(question:string,contextual=false){
 const q=foldSource(question).replace(/«[^»]*»|"[^"]*"|'[^']*'/gu,' ');
 if(deposit.test(q)||!capital.test(q)||!loan.test(q)&&!contextual||ordinaryLoanTreatment(question))return false;
 if(/(?<!\p{L})без капитализац\p{L}*/u.test(q)&&!/(?<!\p{L})с (?:ежемесячной )?капитализац/u.test(q))return false;
 return true;
}
export function stripLoanCapitalization(question:string){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 if(!ambiguousLoanTreatment(q))return null;
 const suffix=/\s+с (?:ежемесячной )?капитализацией(?: процентов)?$/u;
 return suffix.test(q)?q.replace(suffix,''):null;
}
export const interestTreatmentMessage='Уточните, что означает капитализация в вашем кредите: обычные ежемесячные платежи с погашением процентов или прибавление невыплаченных процентов к основному долгу? Для второго варианта нужны условия договора и период капитализации; обычный кредитный график его не заменяет.';
export function loanCapitalizationExplanation(question:string){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 if(/^(?:(?:а )?что (?:такое|значит)|что означает|объясни(?: простыми словами)?) капитализаци[яю] (?:процентов )?(?:по |в )?(?:кредит[аеу]|ипотек[ие])$/u.test(q))
  return 'Капитализация процентов по кредиту означает, что начисленные, но не выплаченные проценты прибавляются к основному долгу. Следующие проценты могут начисляться на увеличенную сумму. Это не то же самое, что обычный аннуитетный платёж или капитализация вклада. Для точного графика нужны правила договора.';
 return null;
}
export function unpaidInterestAnswer(question:string){
 return /^(?:проценты (?:прибавляются|добавляются|присоединяются) к (?:основному )?долгу|(?:невыплаченные|неуплаченные|начисленные) проценты капитализируются|капитализация невыплаченных процентов)$/u.test(foldSource(question).replace(/[.!?]+$/u,''));
}
