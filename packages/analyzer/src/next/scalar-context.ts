/** The same typed role resolution is used for local answers and compilation.
 * Context values are server-owned and are never accepted from a model. */
import {calculatorCapabilities} from '../calculators.ts';
import {calculationMissing} from './calculation.ts';
import {scalarCorrectionSignal} from './clarification-scalars.ts';
import {resolveContextEdits,structuredEditSignal,matchesContextEdits} from './local-calculators.ts';
import type {ContextEditResolution} from './local-calculators.ts';
import {intentVersion} from './intent.ts';
import type {CalculationParameters,Intent,Binding} from './intent.ts';
import {compositionPendingTarget} from './tasks.ts';
import type {State} from './tasks.ts';
import {explicitNewCompositionTask} from './independent-composition.ts';
import {expressionRevisionSignal} from './financial-expression.ts';
type Context={calculator:CalculationParameters['calculator'];input:Record<string,unknown>;missing:string[];fields:string[];binding:Binding;pending:boolean};
function fields(calculator:string){return Object.keys(calculatorCapabilities.find(c=>c.kind===calculator)?.schema.properties??{}).filter(f=>f!=='kind');}
export function scalarContext(state:State,question:string):Context|null{
 if(state.running||explicitNewCompositionTask(question))return null;
 const pending=state.pending;
 if(pending){
  const draft=pending.draft,part=draft.kind==='composed_report'?compositionPendingTarget(draft):null;
  const section=part?.section;
  if(draft.kind==='loan'||section?.kind==='pending_loan'||section?.kind==='bound_loan'){
   if(draft.kind==='loan'&&draft.unresolvedFields?.length)return null;
   const input=(draft.kind==='loan'?draft.input:section&&'input'in section?section.input:{}) as Record<string,unknown>;
   const bound=section?.kind==='bound_loan'?section.bindings.map(b=>b.field):[];
   return {calculator:'loan',input,fields:fields('loan').filter(f=>!bound.includes(f)),missing:part?.missing??['principalRubles','annualRatePercent','months'].filter(f=>input[f]===undefined),binding:{mode:'answer',clarification:pending.handle,option:null},pending:true};
  }
  if(draft.kind==='calculation'||section?.kind==='bound_calculation'){
   const source=draft.kind==='calculation'?draft:section;
   if(!source||source.kind!=='bound_calculation'&&source.kind!=='calculation')return null;
   const bound=section?.kind==='bound_calculation'?section.bindings.map(b=>b.field):[];
   if(source.input.registrySelection!==undefined)return null;
   return {calculator:source.calculator,input:source.input,fields:fields(source.calculator).filter(f=>!bound.includes(f)),missing:part?.missing??[...calculationMissing(source.calculator,source.input),...(draft.kind==='calculation'?draft.unresolvedFields??[]:[])],binding:{mode:'answer',clarification:pending.handle,option:null},pending:true};
  }
  return null;
 }
 if(state.failure||!scalarCorrectionSignal(question)&&!structuredEditSignal(question)&&!expressionRevisionSignal(question))return null;
 const active=state.history.find(t=>t.handle===state.active);
 if(active?.kind==='loan'&&!active.goal&&!active.unresolvedFields?.length)return {calculator:'loan',input:active.input as Record<string,unknown>,fields:fields('loan'),missing:[],binding:{mode:'continue',conditions:'pin'},pending:false};
 if(active?.kind==='calculation'&&!active.goal&&!active.obligationSource&&!active.unresolvedFields?.length)return {calculator:active.calculator,input:active.input,fields:fields(active.calculator),missing:[],binding:{mode:'continue',conditions:'pin'},pending:false};
 return null;
}
export function scalarContextResolution(state:State,question:string):{context:Context;resolution:ContextEditResolution}|null{
 const context=scalarContext(state,question);
 return context?{context,resolution:resolveContextEdits(context.calculator,question,context.fields,context.missing,context.input)}:null;
}
export function scalarContextIntent(state:State,question:string):Intent|null{
 const parsed=scalarContextResolution(state,question);
 if(!parsed||parsed.resolution.kind!=='resolved')return null;
 const {context,resolution}=parsed;
 return {version:intentVersion,action:'calculate',binding:context.binding,presentation:{format:'auto',detail:'normal'},parameters:{calculator:context.calculator,edits:resolution.edits} as CalculationParameters};
}
/** A model cannot replace a complete independently decoded answer by a new
 * task, omit a scalar, or choose one of two incompatible assignments. */
export function preservesScalarContext(state:State,question:string,intent:Intent){
 const parsed=scalarContextResolution(state,question);
 if(intent.action==='clarify')return true;
 if(!parsed)return !structuredEditSignal(question)||intent.action==='report'&&!!intent.parameters.revision;
 if(parsed.resolution.kind==='unrecognized')return true;
 if(parsed.resolution.kind==='conflict')return false;
 const {context,resolution}=parsed,b=intent.binding;
 return intent.action==='calculate'&&intent.parameters.calculator===context.calculator&&
  (context.binding.mode==='answer'?b.mode==='answer'&&b.clarification===context.binding.clarification&&b.option===null:b.mode==='continue'&&b.conditions==='pin')&&
  matchesContextEdits(resolution.edits,intent.parameters.edits);
}
