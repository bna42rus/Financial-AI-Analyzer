import {nativeGoalBudgetRecognitionPresentation,nativeLoanText,nativeScenarioAssumptionLines,nativeScenarioMetricsText} from '../../../packages/analyzer/src/native-calculation-text';
import type {Answer} from '../../../packages/analyzer/src/types';

/** Remove only the duplicated generated summary of a known exact calculator.
 * If the server included any other notice, preserve its full text. This is
 * called only for current Recognition messages, never legacy or history. */
export function recognitionNativeLead(a:Answer):{text:string;showAssumptionsInDetails:boolean;alreadyVisibleAssumptions?:readonly string[];verifiedGoalBudget?:true}|null{
 const v=a.calculation;
 if(a.mode!=='deterministic'||!v||a.report||a.notice||a.sources||a.proposal||a.result||a.query||a.analysis||a.widget||a.presentation)return null;
 if(v.kind==='goal_budget_gap'&&'metrics'in v){
  const view=nativeGoalBudgetRecognitionPresentation(v);
  if(view&&a.text===view.text)return {text:view.lead,showAssumptionsInDetails:true,verifiedGoalBudget:true};
 }
 if((v.kind==='savings_goal'||v.kind==='goal_term'||v.kind==='cash_schedule')&&'metrics'in v&&v.assumptions.length){
  const assumptions=v.assumptions.join(' ');
  if(a.text===nativeScenarioMetricsText(v)+' '+assumptions)
   return {text:assumptions,showAssumptionsInDetails:false};
  // A rich read-only view may use a different headline and already display
  // just one native caution. Preserve every byte of that contextual lead.
  // Suppress only full generated lines already readable there, not the
  // remaining assumptions or any financial values in the native details.
  if(v.kind==='cash_schedule'){
   const lead=' '+a.text+' ';
   const alreadyVisibleAssumptions=nativeScenarioAssumptionLines(v).filter(line=>lead.includes(' '+line+' '));
   if(alreadyVisibleAssumptions.length)return {text:a.text,showAssumptionsInDetails:true,alreadyVisibleAssumptions};
  }
 }
 if(v.kind==='loan'&&!v.input.prepayments?.length&&!v.input.rateChanges?.length&&a.text===nativeLoanText(v)){
  const method=v.input.payment==='annuity'?'Аннуитетный':'Дифференцированный';
  return {text:`Расчётная модель кредита. ${method} платёж, срок ${v.months} мес. Это не официальный график банка.`,showAssumptionsInDetails:true};
 }
 return null;
}
