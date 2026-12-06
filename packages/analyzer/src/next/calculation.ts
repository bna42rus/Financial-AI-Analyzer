/** Shared non-loan draft contract, backed by the existing closed calculators. */
import {calculatorCapabilities,defaultDepositMonthlyAdditionRubles,parseCalculatorInput} from '../calculators.ts';
import type {CalculatorInput,CalculatorResult,LoanInput} from '../calculators.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import type {CalculationParameters} from './intent.ts';

export type GeneralCalculatorInput=Exclude<CalculatorInput,LoanInput>;
export type GeneralCalculatorKind=GeneralCalculatorInput['kind'];
export type GeneralCalculatorResult=Exclude<CalculatorResult,Extract<CalculatorResult,{kind:'loan'}>>;
export type CalculationDraft={kind:'calculation';calculator:GeneralCalculatorKind;input:Record<string,unknown>;unresolvedFields?:string[]};
export function requiredCalculatorFields(kind:GeneralCalculatorKind):string[]{
 const capability=calculatorCapabilities.find(entry=>entry.kind===kind);
 if(!capability)throw new TypeError('TASK_CALCULATOR_UNSUPPORTED');
 return capability.requiredFields;
}
export function explicitlyWithoutDepositContributions(question:string){
 return /^(?:(?:а )?(?:если |теперь )|пересчитай(?: вклад)?(?:, если)? )?(?:без (?:(?:ежемесячных|дополнительных) )?пополнений|пополнений (?:нет|не будет)|не пополня(?:ть|й)(?: вклад)?)(?:[,.] (?:остальные условия (?:те же|оставь|сохрани)|остальное (?:оставь|не меняй)))?[.!?]*$/u.test(foldSource(question));
}
export function calculatorDraft(params:CalculationParameters,question:string,previous?:CalculationDraft){
 if(params.calculator==='loan')throw new TypeError('TASK_CALCULATOR_UNSUPPORTED');
 if(previous&&previous.calculator!==params.calculator)throw new TypeError('TASK_CONTEXT_INCOMPATIBLE');
 const draft:CalculationDraft={kind:'calculation',calculator:params.calculator,input:structuredClone(previous?.input??{})};
 for(const edit of params.edits){if(edit.op==='clear')delete draft.input[edit.field];else{
  if(!sourceOccurrences(edit.quote,question).length)throw new TypeError('TASK_EVIDENCE_MISSING');
  draft.input[edit.field]=structuredClone(edit.value);
 }}
 // A self-contained change to a saved deposit supplies zero even if the
 // model omits the optional field. Compound requests still require review.
 if(params.calculator==='deposit'&&previous&&!params.edits.some(edit=>edit.field==='monthlyAdditionRubles')&&
    explicitlyWithoutDepositContributions(question))
  draft.input.monthlyAdditionRubles=defaultDepositMonthlyAdditionRubles;
 if(params.calculator==='tax_by_rules'&&!params.edits.some(edit=>edit.field==='rounding')){
  const source=foldSource(question);
  const rounding=/(?:^|[.!?] )(?:(?:итог|налог) )?округл(?:и|ите|ить|яй) до (копейки|копеек|рубля|рублей)(?=[.!?]|$)/u.exec(source);
  if(rounding&&source.match(/округл/gu)?.length===1)draft.input.rounding=rounding[1]!.startsWith('копе')?'kopeck':'ruble';
 }
 // Explicit periodic schedule provides the coupon plan; an empty list
 // means no additional irregular payments, not an assumption of no coupons.
 if(draft.calculator==='bond_cashflow'&&draft.input.couponSchedule!==undefined&&draft.input.coupons===undefined)draft.input.coupons=[];
 const missing=requiredCalculatorFields(draft.calculator).filter(field=>draft.input[field]===undefined);
 if(missing.length)return {draft,missing,input:null};
 try{
  const input=parseCalculatorInput({...draft.input,kind:draft.calculator});
  if(input.kind==='loan')throw new TypeError('TASK_CALCULATOR_UNSUPPORTED');
  return {draft,missing:[],input};
 }catch(error){
  if(error instanceof TypeError&&error.message==='CALCULATOR_TAX_YEAR_UNVERIFIED'){draft.unresolvedFields=['taxYear'];return {draft,missing:['taxYear'],input:null};}
  draft.unresolvedFields=['calculation_conditions'];return {draft,missing:['calculation_conditions'],input:null};
 }
}
