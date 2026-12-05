import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import type {CompiledTask,Environment,State} from '../../../packages/analyzer/src/next/tasks.ts';
import {compileTask,PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Intent} from '../../../packages/analyzer/src/next/intent.ts';
import {parseUnderstanding} from '../../../packages/analyzer/src/next/workflow.ts';
import {understandingFamily} from './analyzer-next-contract.ts';
import type {CallReceipt,RunReceipt} from './assistant-workflow.ts';

export const nextModelDeadlineMs=110_000;

export type InterpretationFailure='invalid_wire'|'missing_evidence';
export function mayRecoverInterpretation(state:State,env:Environment){
 return !state.running&&!state.pending&&!state.failure&&['read','savings','loan','calculator'].includes(understandingFamily(env.question));
}

export function knownInvalidWire(call:CallReceipt|undefined){
 return call?.phase==='understand'&&call.state==='failed'&&!!call.usage&&
  call.transport?.code==='BENCH_RESPONSE_INVALID'&&['JSON','CONTENT'].includes(call.transport.responsePhase??'');
}

/** A failed decode is recoverable only for a recognized read/calculator
 * contract, with a known receipt. Ambiguity and writes are never retried. */
export function assessInterpretation(raw:unknown,state:State,env:Environment):{
 failure?:InterpretationFailure;prepared?:{intent:Intent;compiled:CompiledTask};eligible:boolean;
}{
 const eligible=mayRecoverInterpretation(state,env);
 let reply;
 try{reply=parseUnderstanding(raw,state,env.question);}
 catch(error){if(error instanceof TypeError)return {failure:'invalid_wire',eligible};throw error;}
 if(!reply.intent)return {eligible:false};
 try{return {prepared:{intent:reply.intent,compiled:compileTask(state,env,reply.intent)},eligible:false};}
 catch(error){
  if(error instanceof TypeError||error instanceof PreparationError){
   const code=error instanceof PreparationError?error.code:error.message;
   if(['TASK_EVIDENCE_MISSING','TASK_PERIOD_EVIDENCE_MISMATCH','TASK_ENTITY_MISSING'].includes(code))
    return {failure:'missing_evidence',eligible:eligible&&['read','calculate'].includes(reply.intent.action)};
   return {eligible:false};
  }
  throw error;
 }
}

export function confirmedTruncation(call:CallReceipt|undefined){
 return call?.phase==='understand'&&call.state==='failed'&&!!call.usage&&
  call.transport?.code==='BENCH_RESPONSE_INVALID'&&call.transport.responsePhase==='FINISH'&&call.transport.finishReason==='length';
}

export function requiresIndependentStrongInterpretation(question:string){
 const text=foldSource(question);
 // A known need for multiple financial sections can justify one
 // independent interpretation. Prioritize a complete local plan first.
 const ledgerGoals=[/расход|потрат|трат/u,/доход|поступлен/u,/возврат/u,/перевод/u,/остаток|баланс/u]
  .filter(signal=>signal.test(text)).length;
 const separate=/раздельно|по отдельности|отдельн\p{L}* (?:раздел|таблиц|итог)/u.test(text);
 if(separate&&ledgerGoals>=2&&/(?:и|а также|затем) /u.test(text)&&!/не указал|не помню|какие именно/u.test(text))return true;
 const signals=[/почему|объясни причин/u, /по дате (?:покупки|операции).+проводк|проводк.+по дате (?:покупки|операции)/u,
  /задай отдельно|сгруппируй отдельно|по отдельности|раздельно/u, /если.+то|либо.+иначе/u];
 return signals.filter(signal=>signal.test(text)).length>=3;
}

export function strongUnderstandingIndex(receipt:RunReceipt){
 return !receipt.route?null:receipt.route.reason==='complex_scope'?0:1;
}

export function nextReceiptPhases(receipt:RunReceipt){
 if(receipt.route?.reason==='semantic_contradiction')return ['understand','understand'];
 return strongUnderstandingIndex(receipt)===1?['understand','understand','check_changes']:['understand','check_changes'];
}

export function validNextReceiptRoute(receipt:RunReceipt){
 const phases=nextReceiptPhases(receipt),route=receipt.route;
 if(receipt.calls.length>phases.length||receipt.calls.some((call,i)=>call.phase!==phases[i]))return false;
 if(route?.reason==='invalid_interpretation'&&knownInvalidWire(receipt.calls[0]))return true;
 if(route?.reason==='semantic_contradiction'||route?.reason==='invalid_interpretation')return receipt.calls[0]?.state==='received'&&!!receipt.calls[0].usage;
 return route?.reason!=='confirmed_truncation'||confirmedTruncation(receipt.calls[0]);
}
