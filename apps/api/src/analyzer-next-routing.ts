import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import type {CallReceipt,RunReceipt} from './assistant-workflow.ts';

export function confirmedTruncation(call:CallReceipt|undefined){
 return call?.phase==='understand'&&call.state==='failed'&&!!call.usage&&
  call.transport?.code==='BENCH_RESPONSE_INVALID'&&call.transport.responsePhase==='FINISH'&&call.transport.finishReason==='length';
}

export function requiresIndependentStrongInterpretation(question:string){
 const text=foldSource(question);
 // Count different sources of complexity, not length or the number of dates.
 const signals=[/почему|объясни причин/u, /по дате (?:покупки|операции).+проводк|проводк.+по дате (?:покупки|операции)/u,
  /задай отдельно|сгруппируй отдельно|по отдельности|раздельно/u, /если.+то|либо.+иначе/u];
 return signals.filter(signal=>signal.test(text)).length>=3;
}

export function nextReceiptPhases(receipt:RunReceipt){
 return receipt.route?.reason==='confirmed_truncation'?['understand','understand','check_changes']:['understand','check_changes'];
}

export function validNextReceiptRoute(receipt:RunReceipt){
 const phases=nextReceiptPhases(receipt),route=receipt.route;
 if(receipt.calls.length>phases.length||receipt.calls.some((call,i)=>call.phase!==phases[i]))return false;
 return route?.reason!=='confirmed_truncation'||confirmedTruncation(receipt.calls[0]);
}
