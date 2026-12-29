import {flashModel} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {semanticExpressionSignal,expressionDraft} from '../../../packages/analyzer/src/next/financial-expression.ts';
import {purchaseModelSignal} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import type {CompiledTask,Environment,State} from '../../../packages/analyzer/src/next/tasks.ts';
import {compileTask,PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Intent} from '../../../packages/analyzer/src/next/intent.ts';
import {parseUnderstanding} from '../../../packages/analyzer/src/next/workflow.ts';
import {sharedReportEvidence,sharedReportVerified} from './analyzer-next-report-proof.ts';
import {understandingFamily} from './analyzer-next-contract.ts';
import {explicitNewTaskBody,runtimeReportClauses,compositionReference,explicitFinancialAction} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {actionableClause} from './analyzer-next-clause.ts';
import type {CallReceipt,RunReceipt} from './assistant-workflow.ts';
import {quotedCategoryUnion} from '../../../packages/analyzer/src/next/row-selection.ts';

export const nextModelDeadlineMs=110_000;

export type InterpretationFailure='invalid_wire'|'missing_evidence';
export type InterpretationDetail='period_evidence'|'entity_missing'|'entity_ambiguous'|'composition_coverage'|'amount_evidence';
export function mayRecoverInterpretation(state:State,env:Environment){
 if(state.running||state.failure||state.pending&&explicitNewTaskBody(env.question)===null)return false;
 const question=explicitNewTaskBody(env.question)??env.question;
 if(writeRequestSignal(question))return false;
 if(quotedCategoryUnion(question))return true;
 if(purchaseModelSignal(question)||state.purchaseContext&&/покуп|чек|расчет|аналитик|сравни|оставь|период|категори|только/u.test(foldSource(question)))return true;
 if(sharedReportEvidence(question,env.date)||['read','savings','loan','calculator','budget','source','comparison'].includes(understandingFamily(question)))return true;
 if(readOnlyCompositionEvidence(question))return true;
 const text=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:что показывают|что видно по|что можно узнать из) (?:сохраненн\p{L}* )?операци\p{L}* по (?:расходам|доходам|возвратам) за [^.;!?]+$/u.test(text)&&
  !/(?:\s(?:или|и|кроме|затем|заодно|но)\s|почему|объясни|измени|удали|запусти)/u.test(text);
}

export function knownInvalidWire(call:CallReceipt|undefined){
 return call?.phase==='understand'&&call.state==='failed'&&!!call.usage&&call.code==='ASSISTANT_RESPONSE_INVALID'&&
  call.transport?.code==='BENCH_RESPONSE_INVALID'&&['JSON','CONTENT'].includes(call.transport.responsePhase??'');
}

/** A failed decode is recoverable only for a recognized read/calculator
 * contract, with a known receipt. Ambiguity and writes are never retried. */
export function assessInterpretation(raw:unknown,state:State,env:Environment):{
 failure?:InterpretationFailure;detail?:InterpretationDetail;prepared?:{intent:Intent;compiled:CompiledTask};eligible:boolean;
}{
 const eligible=mayRecoverInterpretation(state,env);
 let reply;
 try{reply=parseUnderstanding(raw,state,env.question);}
 catch(error){if(error instanceof TypeError)return {failure:'invalid_wire',eligible};throw error;}
 if(!reply.intent)return {eligible:false};
 try{
  const compiled=compileTask(state,env,reply.intent);
  const graph=readOnlyCompositionEvidence(explicitNewTaskBody(env.question)??env.question);
  if(graph&&reply.intent.action!=='clarify'&&['read','calculate','report'].includes(reply.intent.action)&&
   (reply.intent.action!=='report'||compiled.preparation.status==='unsupported'&&['TASK_COMPOSITION_SCOPE_UNRESOLVED','TASK_COMPOSITION_DEPENDENCY_REQUIRED','TASK_COMPOSITION_INPUT_REQUIRED'].includes(compiled.preparation.code)))return {failure:'missing_evidence',detail:'composition_coverage',eligible};
  if(sharedReportEvidence(env.question,env.date)&&!sharedReportVerified(state,env,compiled))
   return {failure:'missing_evidence',detail:'composition_coverage',eligible};
  return {prepared:{intent:reply.intent,compiled},eligible:false};
 }
 catch(error){
  if(error instanceof TypeError||error instanceof PreparationError){
   const code=error instanceof PreparationError?error.code:error.message;
   if(['TASK_EVIDENCE_MISSING','TASK_PERIOD_EVIDENCE_MISMATCH'].includes(code))
    return {failure:'missing_evidence',...(code==='TASK_PERIOD_EVIDENCE_MISMATCH'?{detail:'period_evidence' as const}:{}),eligible:eligible&&readOnlyRecoveryAction(reply.intent)};
   if(code==='TASK_ENTITY_MISSING')return {detail:'entity_missing',eligible:false};
   if(code==='TASK_ENTITY_AMBIGUOUS')return {detail:'entity_ambiguous',eligible:false};
   if(code==='TASK_AMOUNT_LITERAL_REQUIRED')return {detail:'amount_evidence',eligible:false};
   return {eligible:false};
  }
  throw error;
 }
}

export function confirmedTruncation(call:CallReceipt|undefined){
 return call?.phase==='understand'&&call.state==='failed'&&!!call.usage&&call.code==='ASSISTANT_RESPONSE_INVALID'&&
  call.transport?.code==='BENCH_RESPONSE_INVALID'&&call.transport.responsePhase==='FINISH'&&call.transport.finishReason==='length';
}

export function requiresIndependentStrongInterpretation(question:string){
 if(writeRequestSignal(question))return false;
 if(semanticExpressionSignal(question)&&!expressionDraft(question)&&/(?:если|иначе|порог|сверх|превыш)/u.test(foldSource(question)))return true;
 const text=foldSource(question).replace(/«[^»]*»|"[^"]*"|“[^”]*”/gu,' ');
 if(/не (?:указал|помню)|какие именно/u.test(text))return false;
 const structural=readOnlyCompositionEvidence(explicitNewTaskBody(question)??question);
 // The complete clause structure selects sufficiently complex graphs.
 if(structural&&(structural.clauses.length>3||structural.dependent&&structural.clauses.length>2))return true;
 // Separate requested sections are a compositional read. A date-basis
 // explanation is complex only when a second, grouped output is requested.
 const ledgerGoals=[/расход|потрат|трат/u,/доход|поступлен/u,/возврат/u,/перевод/u,/остаток|баланс/u]
  .filter(signal=>signal.test(text)).length;
 const separate=/раздельно|по отдельности|отдельн\p{L}* (?:раздел|таблиц|итог)/u.test(text);
 if(separate&&ledgerGoals>=2&&/(?<!\p{L})(?:и|а также|затем) /u.test(text))return true;
 const basis=/по дат(?:е|ам) (?:покупки|операции).+проводк|проводк.+по дат(?:е|ам) (?:покупки|операции)/u.test(text);
 const explanation=/почему|объясни причин/u.test(text);
 const groupedOutput=/сгруппируй отдельно|выведи отдельн\p{L}* (?:раздел|таблиц|итог)/u.test(text);
 return basis&&explanation&&groupedOutput;
}

/** Known malformed response is distinct from a refusal, unknown delivery,
 * changed provider or a valid negative verdict. */
export function knownInvalidReviewWire(call:CallReceipt|undefined){
 return call?.phase==='check_changes'&&call.state==='failed'&&!!call.usage&&
  call.code==='ASSISTANT_RESPONSE_INVALID'&&call.transport?.code==='BENCH_RESPONSE_INVALID'&&
  (['JSON','CONTENT'].includes(call.transport.responsePhase??'')||
   call.transport.responsePhase==='FINISH'&&call.transport.finishReason==='length');
}

export function weakRecoveryRoute(receipt:RunReceipt){return receipt.route?.version==='cashneuro-next-model-route/5';}
export function understandingIndex(receipt:RunReceipt):0|1{return weakRecoveryRoute(receipt)?1:strongUnderstandingIndex(receipt)??0;}
export function strongUnderstandingIndex(receipt:RunReceipt):0|1|null{
 return !receipt.route||weakRecoveryRoute(receipt)||receipt.route.reason==='invalid_review'?null:receipt.route.reason==='complex_scope'?0:1;
}
/** Provider reservation and plan attribution are separate. A reviewer
 * does not become the interpreter of the executed financial plan. */
export function strongDispatchIndex(receipt:RunReceipt){
 return receipt.route?.reason==='invalid_review'?2:strongUnderstandingIndex(receipt);
}

export function nextReceiptPhases(receipt:RunReceipt){
 if(weakRecoveryRoute(receipt))return receipt.route?.reason==='weak_semantic_contradiction'?['understand','understand']:['understand','understand','check_changes'];
 if(receipt.route?.reason==='invalid_review')return ['understand','check_changes','check_changes'];
 if(receipt.route?.reason==='semantic_contradiction')return ['understand','understand'];
 return strongUnderstandingIndex(receipt)===1?['understand','understand','check_changes']:['understand','check_changes'];
}

export function validNextReceiptRoute(receipt:RunReceipt){
 const phases=nextReceiptPhases(receipt),route=receipt.route;
 if(route){
  const version=route.reason==='complex_scope'||route.reason==='confirmed_truncation'?'cashneuro-next-model-route/1':
   route.reason==='semantic_contradiction'?'cashneuro-next-model-route/2':route.reason==='invalid_interpretation'?'cashneuro-next-model-route/3':
   route.reason==='invalid_review'?'cashneuro-next-model-route/4':
   ['weak_invalid_interpretation','weak_truncation','weak_semantic_contradiction'].includes(route.reason)?'cashneuro-next-model-route/5':null;
  if(!version||route.version!==version)return false;
 }
 if(receipt.calls.length>phases.length||receipt.calls.some((call,i)=>call.phase!==phases[i]))return false;
 // Every review requires an actual received interpretation. A sent or
 // failed understanding cannot authorize a reviewer slot on recovery.
 const interpretation=understandingIndex(receipt);
 if(receipt.calls.some((c,i)=>c.phase==='check_changes'&&(i<=interpretation||
   receipt.calls[interpretation]?.state!=='received'||!receipt.calls[interpretation]?.usage)))return false;
 if(route?.reason==='invalid_review'){
  const [first,review]=receipt.calls;
  // Receipt shape is necessary, not sufficient. The turn rechecks the
  // original review fingerprint and source evidence before slot 2.
  return route.version==='cashneuro-next-model-route/4'&&first?.state==='received'&&!!first.usage&&
   !!review?.usage&&review.usage.modelVersion===first.usage.modelVersion&&
   (review.state==='received'||knownInvalidReviewWire(review));
 }
 if(weakRecoveryRoute(receipt)){
  const [first,second,review]=receipt.calls;
  if(!first?.usage||!['openai/gpt-oss-120b',flashModel].includes(first.usage.modelVersion??'')||[second,review].some(c=>c?.usage&&c.usage.modelVersion!==first.usage?.modelVersion&&!(c.state==='failed'&&c.code==='ASSISTANT_PROVIDER_CHANGED')))return false;
  if(route?.reason==='weak_truncation')return confirmedTruncation(first);
  return route?.reason==='weak_invalid_interpretation'&&knownInvalidWire(first)||first.state==='received';
 }
 if(route?.reason==='invalid_interpretation'&&knownInvalidWire(receipt.calls[0]))return true;
 if(route?.reason==='semantic_contradiction'||route?.reason==='invalid_interpretation')return receipt.calls[0]?.state==='received'&&!!receipt.calls[0].usage;
 return route?.reason!=='confirmed_truncation'||confirmedTruncation(receipt.calls[0]);
}

/** Each clause must independently carry a recognized non-mutating goal.
 * A transport retry is permission to interpret again, not to execute.
 * Ambiguous mixed actions and writes remain outside this recovery route. */
export function readOnlyCompositionEvidence(question:string){
 const clauses=runtimeReportClauses(question);
 if(!clauses)return null;
 const goals=clauses.map(clause=>{
  const q=foldSource(actionableClause(clause)).replace(/«[^»]*»|"[^"]*"|“[^”]*”|'[^']*'/gu,' ');
  if(writeRequestSignal(q))return null;
  const family=understandingFamily(clause);
  if(['read','loan','savings','calculator'].includes(family))return family;
  if(/^(?:(?:посчитай|рассчитай)\s+)?\d+(?:[.,]\d{1,2})?\s*%\s+от\s+\d/u.test(q))return 'calculator';
  if(explicitFinancialAction(clause)&&compositionReference(clause)&&/(?:рассчитай|посчитай|вычисли|покажи|выведи|найди)/u.test(q))return 'dependency';
  return null;
 });
 return goals.every(g=>g!==null)?{clauses,goals,dependent:clauses.slice(1).some(compositionReference)}:null;
}

function writeRequestSignal(question:string){
 const q=foldSource(question).replace(/«[^»]*»|"[^"]*"|“[^”]*”|'[^']*'/gu,' ');
 return /(?<!\p{L})(?:удал(?:и|ите|ить)|измен(?:и|ите|ить)|исключ(?:и|ите|ить)|созда(?:й|йте|ть)|сохран(?:и|ите|ить)|запуст(?:и|ите|ить)|подтверд(?:и|ите|ить)|перевед(?:и|ите)|перевести|оплат(?:и|ите|ить)|добав(?:ь|ьте|ить)|переимену(?:й|йте)|исправ(?:ь|ьте|ить)|отмет(?:ь|ьте|ить))(?!\p{L})/u.test(q);
}
function readOnlyRecoveryAction(intent:Intent){return ['read','calculate','report','compare','budgets','source','clarify'].includes(intent.action)||intent.action==='explain'&&intent.parameters.subject.kind==='purchase_analysis';}
export function recoveryResultAllowed(intent:Intent|null,compiled:CompiledTask|null){
 if(!intent)return compiled===null;
 if(!readOnlyRecoveryAction(intent)||!compiled)return false;
 const p=compiled.preparation;
 if(p.status==='ready')return ['read','calculation','loan','read_report','composed_report','loan_comparison','deposit_comparison','calculation_comparison','budgets','source'].includes(p.task.kind);
 if(p.status==='waiting')return ['read','loan','calculation','composed_report'].includes(p.state.pending?.draft.kind??'');
 return p.status==='unsupported'||p.status==='explanation'&&p.subject.kind==='purchase_analysis'&&intent.action==='explain'&&intent.parameters.subject.kind==='purchase_analysis';
}
