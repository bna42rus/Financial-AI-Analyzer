import type { RegistrySlot } from './analyzer-recognition-slots.ts';

/** Explicit lossless policies for registered, already-owned hypothetical
 * product roles. These never retag the source unit or infer a missing value. */
export type RecognitionLiteralNormalization='whole_year_term_to_months'|'explicit_zero_fixed_loan_rate_invariant'|
 'explicit_zero_fixed_savings_goal_rate_invariant'|'explicit_zero_goal_term_rate_invariant'|
 'explicit_goal_month_cadence_from_role_label';
export type RecognitionLiteralNormalizationScope='registered_calendar_term'|'complete_nominal_fixed_product';
type Value=Readonly<{canonical:string;normalization:RecognitionLiteralNormalization}>;

export function registeredRecognitionLiteralNormalization(input:Readonly<{
 executionKey:string;variant:string;role:string;slot:RegistrySlot;sourceUnit:string;decimal:string;consumedScale:boolean;
 scope:RecognitionLiteralNormalizationScope;
}>):Value|null{
 const {executionKey,variant,role,slot,sourceUnit,decimal,consumedScale,scope}=input;
 if(variant!=='registered'||role!==slot.role||consumedScale)return null;
 // Fixed whole years in the registered equal-month model are a duration,
 // not an interval to derive from dates, or an arbitrary monthly row index.
 if(sourceUnit==='year'&&slot.type==='integer'&&slot.unit==='month'&&
    ((executionKey==='exec:compute:loan:loan'&&role==='loan.months')||
     (executionKey==='exec:compute:deposit:deposit'&&role==='deposit.months')||
     (executionKey==='exec:compute:savings:savings_goal'&&role==='savings.months'))){
  if(!/^[1-9][0-9]{0,2}$/u.test(decimal))return null;
  return {canonical:String(BigInt(decimal)*12n),normalization:'whole_year_term_to_months'};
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
 }
 return null;
}
