import {hasMonthlyRateBasis} from './contextual-rate.ts';
import {expressionMissing,expressionPatch,sourceGroundedExpressionEdits} from './financial-expression.ts';
import {isExtendedDecisionKind,verifyExtendedDecisionEdit} from './extended-financial-decisions.ts';
import {resolveScalarClarification,sameScalar} from './clarification-scalars.ts';
/** Shared non-loan draft contract, backed by the existing closed calculators. */
import {isExplicitDecisionKind,verifyExplicitDecisionEdit} from './explicit-decision-calculator.ts';
import {isDepositContractKind,contractMissing,verifyDepositContractEdit} from '../deposit-contract-calculator.ts';
import {calculatorCapabilities,defaultDepositMonthlyAdditionRubles,parseCalculatorInput} from '../calculators.ts';
import type {CalculatorInput,CalculatorResult,LoanInput} from '../calculators.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {checkRegistrySelection} from '../obligations.ts';
import type {RegistrySelection} from '../cashflow-calendar.ts';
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
export function calculatorDraft(params:CalculationParameters,question:string,previous?:CalculationDraft,proofQuestion=question){
 if(params.calculator==='deposit'&&hasMonthlyRateBasis(proofQuestion))
  throw new TypeError('TASK_ANNUAL_RATE_BASIS_REQUIRED');
 if(params.calculator==='loan')throw new TypeError('TASK_CALCULATOR_UNSUPPORTED');
 if(previous&&previous.calculator!==params.calculator)throw new TypeError('TASK_CONTEXT_INCOMPATIBLE');
 const draft:CalculationDraft={kind:'calculation',calculator:params.calculator,input:structuredClone(previous?.input??{})};
 if(params.calculator==='financial_expression'&&params.edits.length){
  const patch=expressionPatch(proofQuestion,draft.input);
  const local=patch.kind==='resolved'&&patch.edits.length===params.edits.length&&patch.edits.every(p=>params.edits.some(e=>e.op==='set'&&e.field===p.field&&JSON.stringify(e.value)===JSON.stringify(p.value)));
  if(!local&&(patch.kind!=='unrecognized'||!sourceGroundedExpressionEdits(proofQuestion,draft.input,params.edits)))throw new TypeError('TASK_EVIDENCE_MISSING');
 }
 const extended=isExtendedDecisionKind(params.calculator);
 const fields=Object.keys(calculatorCapabilities.find(c=>c.kind===params.calculator)?.schema.properties??{}).filter(f=>f!=='kind');
 const scalarProof=extended&&params.edits.length?resolveScalarClarification(question,fields,[...calculationMissing(draft.calculator,draft.input),...previous?.unresolvedFields??[]],draft.input,draft.calculator):null;
 if(scalarProof?.kind==='conflict')throw new TypeError('TASK_EVIDENCE_MISSING');
 if(scalarProof?.kind==='resolved'&&(scalarProof.edits.length!==params.edits.length||scalarProof.edits.some(p=>!params.edits.some(e=>e.op==='set'&&e.field===p.field&&sameScalar(p.field,p.value,e.value)))))throw new TypeError('TASK_EVIDENCE_MISSING');
 for(const edit of params.edits){if(edit.op==='clear')delete draft.input[edit.field];else{
  if(!sourceOccurrences(edit.quote,question).length)throw new TypeError('TASK_EVIDENCE_MISSING');
  if(extended&&scalarProof?.kind!=='resolved')verifyExtendedDecisionEdit(edit.field,edit.value,edit.quote);
  if(isExplicitDecisionKind(params.calculator))verifyExplicitDecisionEdit(edit.field,edit.value,edit.quote);
  if(isDepositContractKind(params.calculator))verifyDepositContractEdit(params.calculator,edit.field,edit.value,edit.quote);
  if(params.calculator==='cashflow_calendar'&&edit.field==='registrySelection')checkRegistrySelection(edit.value as RegistrySelection,edit.quote,question);
  draft.input[edit.field]=structuredClone(edit.value);
 }}
 if(isDepositContractKind(draft.calculator)&&params.edits.some(edit=>edit.field==='closePolicy'&&edit.op==='set'&&edit.value==='preserve')){
  if(params.edits.some(edit=>['closeRatePercent','closeCapitalization'].includes(edit.field)&&edit.op==='set'))throw new TypeError('TASK_EVIDENCE_MISSING');
  delete draft.input.closeRatePercent;delete draft.input.closeCapitalization;
 }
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
 if(draft.calculator==='cashflow_calendar'&&draft.input.registrySelection!==undefined&&draft.input.planCoverage===undefined)draft.input.planCoverage='partial';
 const missing=calculationMissing(draft.calculator,draft.input);
 if(missing.length||draft.input.registrySelection!==undefined)return {draft,missing,input:null};
 try{
  const input=parseCalculatorInput({...draft.input,kind:draft.calculator});
  if(input.kind==='loan')throw new TypeError('TASK_CALCULATOR_UNSUPPORTED');
  return {draft,missing:[],input};
 }catch(error){
  if(error instanceof TypeError&&error.message==='CALCULATOR_TAX_YEAR_UNVERIFIED'){draft.unresolvedFields=['taxYear'];return {draft,missing:['taxYear'],input:null};}
  draft.unresolvedFields=['calculation_conditions'];return {draft,missing:['calculation_conditions'],input:null};
 }
}

export function calculationMissing(kind:GeneralCalculatorKind,input:Record<string,unknown>){return [...requiredCalculatorFields(kind).filter(field=>input[field]===undefined&&!(kind==='cashflow_calendar'&&field==='entries'&&input.registrySelection!==undefined&&input.scheduleAnchors===undefined)),...(isDepositContractKind(kind)?contractMissing(input):[]),...(kind==='financial_expression'?expressionMissing(input):[])];}
