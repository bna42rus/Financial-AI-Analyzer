import type { RegistrySlot } from './analyzer-recognition-slots.ts';

/** Explicit lossless policies for registered, already-owned hypothetical
 * product roles. These never retag the source unit or infer a missing value. */
export const exactDecimalYearTermPolicy='exact_decimal_year_term_to_months_v1' as const;
export const abbreviatedMoneyScalePolicy='explicit_single_money_scale_v1' as const;
export const depositMonthlyCadenceFromRolePolicy='explicit_deposit_month_cadence_from_role_label_v1' as const;
export const cashBufferExpenseCadencePolicy='explicit_cash_buffer_monthly_expense_role_v1' as const;
export const registeredMonthlyFinanceRolePolicy='registered_manual_monthly_finance_role_v1' as const;
// Semantic field names, not utterances. Each must also match the complete
// dictionary token of the same role and a single registered monthly RUB slot.
// Loan/card instalments carry the separate explicit payment-unit contract;
// these and any income, total or one-off charge do not inherit this policy.
const manualMonthlyLabels:ReadonlyMap<string,ReadonlySet<string>>=new Map([
 ['budget.monthlyExpenses',new Set(['ежемесячные расходы','траты в месяц'])],
 ['insurance.monthly',new Set(['ежемесячная страховка','страховка в месяц'])],
]);
export const isRegisteredMonthlyFinanceRole=(role:string)=>manualMonthlyLabels.has(role);
export const ownsRegisteredMonthlyFinanceLabel=(role:string,label:string)=>manualMonthlyLabels.get(role)?.has(label)===true;
const annualPenaltyRatePolicy='explicit_missed_payment_annual_penalty_v1' as const;
export type RecognitionLiteralNormalization='whole_year_term_to_months'|typeof exactDecimalYearTermPolicy|typeof abbreviatedMoneyScalePolicy|'explicit_zero_fixed_loan_rate_invariant'|
 'explicit_zero_fixed_savings_goal_rate_invariant'|'explicit_zero_goal_term_rate_invariant'|'explicit_zero_savings_schedule_rate_invariant'|'explicit_zero_bonus_goal_rate_invariant'|
 'explicit_goal_month_cadence_from_role_label'|typeof depositMonthlyCadenceFromRolePolicy|typeof annualPenaltyRatePolicy|typeof cashBufferExpenseCadencePolicy|typeof registeredMonthlyFinanceRolePolicy;
export type RecognitionLiteralNormalizationScope='registered_calendar_term'|'complete_nominal_fixed_product';
type Value=Readonly<{canonical:string;normalization:RecognitionLiteralNormalization}>;

/** B316: year is a unit of a modelled duration, not a calendar date, elapsed
 * days or a leap-year policy. The active R18/R22 scalar is an exact decimal;
 * keep its denominator and require exact divisibility, never nearest month.
 * Only normalized bounded digit strings arrive from the source scanner. */
function exactDecimalYearTerm(decimal:string):string|null{
 const match=/^([0-9]{1,64})\.([0-9]{1,64})$(?![\s\S])/u.exec(decimal);
 if(!match||decimal.length>65)return null; // R18 maximum 64 digits plus decimal point.
 const frac=match[2]!, numerator=BigInt(match[1]!+frac)*12n, denominator=10n**BigInt(frac.length);
 return numerator>0n&&numerator%denominator===0n?String(numerator/denominator):null;
}

export function registeredRecognitionLiteralNormalization(input:Readonly<{
 executionKey:string;variant:string;role:string;slot:RegistrySlot;sourceUnit:string;decimal:string;consumedScale:boolean;
 scope:RecognitionLiteralNormalizationScope;
}>):Value|null{
 const {executionKey,variant,role,slot,sourceUnit,decimal,consumedScale,scope}=input;
 if(variant!=='registered'||role!==slot.role||consumedScale)return null;
 // This native penalty calculation already divides an annual simple rate
 // by the stated day basis. The registry's scalar has no encoded cadence.
 if(executionKey==='exec:compute:loan:missed_payment_budget'&&role==='scenario.penaltyRate'&&
    slot.type==='percentage'&&slot.unit==='percent'&&slot.cadence==='specified_by_slot'&&sourceUnit==='percent_per_year')
  return {canonical:decimal,normalization:annualPenaltyRatePolicy};
 // Both policies target the same registered fixed-month roles. Preserve
 // the older whole-year proof verbatim for historical C06 receipts.
 if(sourceUnit==='year'&&slot.type==='integer'&&slot.unit==='month'&&
    ((executionKey==='exec:compute:loan:loan'&&role==='loan.months')||
     (executionKey==='exec:compute:deposit:deposit'&&role==='deposit.months')||
     (executionKey==='exec:compute:savings:savings_goal'&&role==='savings.months'))){
  if(/^[1-9][0-9]{0,2}$/u.test(decimal))
    return {canonical:String(BigInt(decimal)*12n),normalization:'whole_year_term_to_months'};
  const canonical=exactDecimalYearTerm(decimal);
  if(canonical!==null)return {canonical,normalization:exactDecimalYearTermPolicy};
 }
 // A rate's literal zero maps to zero under every positive period conversion
 // in the separately admitted fixed-rate native owners. The raw source is still bare percentage,
 // never alleged to say "per year". No equivalent default for nonzero, a
 // different product/rate, fee, change in percent points, or missing rate.
 if(scope==='complete_nominal_fixed_product'&&sourceUnit==='percent'&&slot.type==='percentage'&&slot.unit==='percent_per_year'&&
    slot.cadence==='year'&&/^0(?:\.0+)?$/u.test(decimal)){
  if(executionKey==='exec:compute:loan:loan'&&role==='loan.annualRate')
    return {canonical:'0',normalization:'explicit_zero_fixed_loan_rate_invariant'};
  // The fixed-horizon savings_goal uses the same zero-rate monthly
  // recurrence with no bank contract, fees or varying rate. Zero interest
  // is cadence-invariant; the source itself remains bare percent.
  if(executionKey==='exec:compute:savings:savings_goal'&&role==='savings.annualRate')
    return {canonical:'0',normalization:'explicit_zero_fixed_savings_goal_rate_invariant'};
  // The goal_term leaf stops after its first achieved month instead of
  // requiring a fixed horizon. Converting exact zero still produces zero
  // interest in every evaluated month and cannot move that stopping point.
  if(executionKey==='exec:compute:savings:goal_term'&&role==='savings.annualRate')
    return {canonical:'0',normalization:'explicit_zero_goal_term_rate_invariant'};
  // The explicitly dated-within-the-model contribution schedule uses
  // the same fixed monthly accrual; zero never contributes interest.
  if(executionKey==='exec:compute:savings:bonus_goal'&&role==='savings.annualRate')
    return {canonical:'0',normalization:'explicit_zero_bonus_goal_rate_invariant'};
  if(executionKey==='exec:compute:savings:savings_schedule'&&role==='savings.annualRate')
    return {canonical:'0',normalization:'explicit_zero_savings_schedule_rate_invariant'};
 }
 return null;
}
