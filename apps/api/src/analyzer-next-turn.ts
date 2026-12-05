/** Ordinary turn assembly, shared by HTTP and synthetic acceptance. No DB
 * driver or acceptance oracle; callers provide guarded transaction callbacks. */
import {isDeepStrictEqual} from 'node:util';
import {nextModelCall} from './analyzer-next-model-call.ts';
import {asksToCheckPreviousTotal,previousMerchantReport,reviewNextUnderstanding} from './analyzer-next-review.ts';
import {presentNextResult} from './analyzer-next-presenter.ts';
import {nextUnderstandingCall} from './analyzer-next-understanding.ts';
import {contradictsIndependentProof,independentlyVerified,proveLocalTask,restoreBareUnderstanding} from './analyzer-next-verification.ts';
import {assessInterpretation,confirmedTruncation,knownInvalidWire,mayRecoverInterpretation,nextModelDeadlineMs,requiresIndependentStrongInterpretation,strongUnderstandingIndex} from './analyzer-next-routing.ts';
import {strongPilotUnderstanding} from './analyzer-next-strong-pilot.ts';
import {changeInspection,localChangeIntent} from '../../../packages/analyzer/src/next/local-change.ts';
import type {ChangeInspection} from '../../../packages/analyzer/src/next/local-change.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {localLoanIntent} from '../../../packages/analyzer/src/next/local-loan.ts';
import {localReportIntent} from '../../../packages/analyzer/src/next/local-report.ts';
import {localAnalysisIntent} from '../../../packages/analyzer/src/next/local-analysis.ts';
import {localSourceIntent} from '../../../packages/analyzer/src/next/local-source.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import {ChangeError} from '../../../packages/analyzer/src/assistant-changes.ts';
import type {NextChange} from '../../../packages/analyzer/src/next/change.ts';
import type {BudgetTaskRequest,BudgetReadExecution} from '../../../packages/analyzer/src/budget-read.ts';
import {localContextInformation,localResultExplanation,needsDailyDepositTerms,nextInformationText} from '../../../packages/analyzer/src/next/information.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import type {Intent,SimpleIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {requiredCalculatorFields} from '../../../packages/analyzer/src/next/calculation.ts';
import type {State} from '../../../packages/analyzer/src/next/tasks.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {TurnResult,PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Prepared,Environment,ReportRead,CompiledTask} from '../../../packages/analyzer/src/next/tasks.ts';
import type {FinancialSourceRequest,FinancialSourcesResult} from '../../../packages/analyzer/src/financial-sources.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import type {AssistantModel,AssistantJournal,NextModelRoute} from './assistant-workflow.ts';
import {resolveLedgerEvidence} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import type {LedgerEvidence} from '../../../packages/analyzer/src/next/ledger-evidence.ts';

// Interpret explicit instructions about this turn outside quoted labels.
// Keep the original question for source evidence and the durable request.
const modelName=String.raw`(?:ИИ|нейросет(?:ь|и)|искусственн(?:ый|ого) интеллект(?:а)?|языков(?:ую|ой) модел(?:ь|и))`;
const noAiDirective=new RegExp(String.raw`(?:^|(?<=[\s,;:.!?]))(?:без (?:обращения к )?${modelName}|не +(?:используй(?:те)? +${modelName}|обращай(?:ся|тесь) +к +(?:ИИ|нейросети|языковой модели)))(?=$|[\s,;:.!?])`,'giu');

function localOnlyQuestion(question:string):string|null{
 const visible=question.replace(/«[^»]*»|“[^”]*”|"[^"]*"|'[^']*'/gu,quote=>'#'.repeat(quote.length));
 const directives=[...visible.matchAll(noAiDirective)];
 if(!directives.length)return null;
 let text=question;
 for(const directive of directives.reverse())text=text.slice(0,directive.index)+text.slice(directive.index+directive[0].length);
 return text.replace(/^[\s,;:.!?]+|[\s,;:.!?]+$/gu,'').replace(/\s{2,}/gu,' ');
}

/** A bare quantitative reference has no subject in a fresh conversation.
 * Never intercept a contextual continuation, pending field or source result. */
function missingQuantitativeSubject(state:State,question:string){
 if(state.history.length||state.active||state.pending||state.running||state.failure||state.lastSource)return false;
 const phrase=foldSource(question).replace(/[.!?…]+$/u,'').trimEnd();
 return /^(?:(?:а |и )?сколько(?: всего| в итоге| получилось| получится)?|на сколько|каков итог|какой итог|какая сумма)$/u.test(phrase);
}

function depositClarification(state:State,question:string):SimpleIntent|null{
 const pending=state.pending;
 if(!pending||pending.draft.kind!=='calculation'||pending.draft.calculator!=='deposit')return null;
 const draft=pending.draft;
 const missing=requiredCalculatorFields('deposit').filter(field=>draft.input[field]===undefined);
 if(draft.unresolvedFields?.length||missing.length!==1||missing[0]!=='capitalization')return null;
 // Resolve only a whole, explicit answer to this exact pending condition.
 const phrase=question.trim().toLocaleLowerCase('ru-RU').replace(/\s+/gu,' ').replace(/[.!?]+$/u,'').trimEnd();
 if(phrase!=='с капитализацией'&&phrase!=='без капитализации')return null;
 return {version:intentVersion,action:'calculate',binding:{mode:'answer',clarification:pending.handle,option:null},
  parameters:{calculator:'deposit',edits:[{field:'capitalization',op:'set',value:phrase==='с капитализацией',quote:question.trim()}]},
  presentation:{format:'auto',detail:'normal'}};
}

/** Same ordinary engine for HTTP and synthetic acceptance. The caller owns
 * authorization/read transactions; expectations are never execution services. */
type ReadExecution={answer:Answer;dependencyIds?:string[]};
export type NextDiagnosticCode='bare_intent_v1'|'invalid_wire'|'missing_evidence'|'confirmed_truncation'|'semantic_contradiction'|'review_invalid'|'review_reject';
export type NextReviewDecision='not_reached'|'local_grammar'|'server_proof'|'model_review';
export async function executeNextTurn(session:PrototypeSession,env:Environment,getModel:()=>AssistantModel,journal:AssistantJournal,authorize:()=>Promise<void>,readTool:(query:Query,task:Prepared,modelVersion:string|null)=>Promise<ReadExecution>,dispatch:'allow'|'replay_only'='allow',additional?:{strong?:()=>AssistantModel;diagnose?:(code:NextDiagnosticCode)=>void;deadline?:number;observe?:(stage:'route'|'prepare'|'verify'|'execute',ms:number)=>void;reviewDecision?:(decision:NextReviewDecision)=>void;ledgerEvidence?:(request:LedgerEvidence)=>Promise<{text:string;dependencyIds:string[]}>;budgets?:(request:BudgetTaskRequest)=>Promise<BudgetReadExecution>;propose?:(change:NextChange,sourceAnswerId:string|null)=>Promise<{proposal:AssistantProposal;dependencyIds:string[]}>;readReport?:(queries:ReportRead[],modelVersion:string|null)=>Promise<ReadExecution[]>;source?:(request:FinancialSourceRequest)=>Promise<FinancialSourcesResult>;inspect?:(inspection:ChangeInspection,sourceAnswerId:string|null)=>Promise<{text:string;dependencyIds:string[]}>}){
  const routeStarted=performance.now();
  const deadline=additional?.deadline??routeStarted+nextModelDeadlineMs;
  const recordRoutingTime=()=>additional?.observe?.('route',performance.now()-routeStarted);
  const localOnly=localOnlyQuestion(env.question);
  const localText=localOnly??env.question;
  const hasRoute=!!(journal.receipt.calls.length||journal.receipt.route);
  if(!hasRoute&&needsDailyDepositTerms(localText)){
   recordRoutingTime();
   await authorize();
   const code='TASK_DEPOSIT_DAILY_INPUT_REQUIRED';
   const result:TurnResult={status:'ambiguous',code,replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   const answer:Answer={registryVersion,mode:'clarification',notice:{kind:'clarification',code},text:'Для точного расчёта нужны даты открытия и закрытия, даты пополнений и правила банка для ежедневного начисления, капитализации и округления. Укажите эти условия. По месячной модели можно дать только отдельную оценку.'};
   return {result,answer};
  }
  const independent=hasRoute?null:nextInformationText(localText);
  const state=independent||hasRoute?null:session.snapshot();
  const information=independent??(state?localContextInformation(localText,state):null);
  if(information){
   recordRoutingTime();
   await authorize();
   const result:TurnResult={status:'explanation',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false,preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
   const answer:Answer={registryVersion,mode:'ai',text:information};return {result,answer};
  }
  // Explicit no-AI policy retains its existing unsupported response.
  if(state&&localOnly===null&&missingQuantitativeSubject(state,localText)){
   recordRoutingTime();
   await authorize();
   additional?.reviewDecision?.('local_grammar');
   const result:TurnResult={status:'ambiguous',code:'MEANING_UNCLEAR',replayed:false,
    understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  const inspection=state&&additional?.inspect?changeInspection(localText):null;
  if(inspection){
   recordRoutingTime();
   await authorize();
   const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
   const active=state!.history.find(task=>task.handle===state!.active);
   try{
    const inspected=await additional!.inspect!(inspection,active?.kind==='read'||active?.kind==='proposal'&&inspection.kind==='proposal_impact'?active.requestId:null);
    await authorize();
    const result:TurnResult={...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
    const answer:Answer={registryVersion,mode:'deterministic',text:inspected.text};
    return {result,answer,dependencyIds:inspected.dependencyIds};
   }catch(error){
    if(!(error instanceof ChangeError))throw error;
    const result:TurnResult={...base,status:'failed',code:error.code};
    return {result,answer:presentNextResult(result,undefined)};
   }
  }
  const clarification=state?depositClarification(state,localText):null;
  const directLocal=clarification??(state?localSourceIntent(localText,state)??localResultExplanation(localText,state)??localAnalysisIntent(localText,state,env.date)??localReportIntent({...env,question:localText},state)??localLoanIntent(localText,state)??localCalculatorIntent(localText,state)??localChangeIntent(localText,state,env.catalog):null);
  const localProof=state&&!directLocal?proveLocalTask(state,{...env,question:localText}):null;
  const local=directLocal??localProof?.intent;
  recordRoutingTime();
  if(localOnly!==null&&!local){
   await authorize();
   const code='TASK_NO_AI_UNSUPPORTED';
   const result:TurnResult={status:'unsupported',preparation:{status:'unsupported',code},replayed:false,
    understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  let model:AssistantModel|undefined;
  const weakModel=()=>model??=getModel();
  let selectedPreparation:{intent:Intent;compiled:CompiledTask}|undefined=
   localProof?{intent:localProof.intent,compiled:localProof.compiled}:undefined;
  let proof:ReturnType<typeof proveLocalTask>|undefined=state?localProof:undefined;
  const serverProof=()=>{if(proof===undefined)proof=proveLocalTask(session.snapshot(),env);return proof?.proof??null;};
  const normalize=(raw:unknown)=>{
   if(!raw||typeof raw!=='object'||!Object.hasOwn(raw,'action'))return raw;
   const normalized=restoreBareUnderstanding(raw,session.snapshot(),env,serverProof());
   if(!normalized)return raw;
   selectedPreparation={intent:normalized.reply.intent,compiled:normalized.compiled};
   additional?.diagnose?.('bare_intent_v1');
   return normalized.reply;
  };
  let interpretedBy:string|null=null;
  const recordRoute=async(reason:NextModelRoute['reason'])=>{
   await authorize();
   journal.receipt.route=reason==='invalid_interpretation'?{version:'cashneuro-next-model-route/3',reason}:reason==='semantic_contradiction'?{version:'cashneuro-next-model-route/2',reason}:
    {version:'cashneuro-next-model-route/1',reason};
   await journal.persist();
  };
  const previousState=asksToCheckPreviousTotal(env.question)?state??session.snapshot():null;
  let prepared:Prepared|undefined,read:ReadExecution|undefined,report:ReadExecution[]|undefined,budgets:BudgetReadExecution|undefined,proposalDependencies:string[]|undefined;
  const result=await session.run(env,{async understand(input){
   if(local)return {relevance:'financial',intent:local};
   const strong=additional?.strong;
   if(strong&&!input.context.pending&&!hasRoute&&dispatch==='allow'&&requiresIndependentStrongInterpretation(input.question))await recordRoute('complex_scope');
   if(!journal.receipt.route){
    let weak;
    try{
     const chosen=weakModel();
     interpretedBy=chosen.bound.modelVersion;
     weak=await nextModelCall(chosen,journal,nextUnderstandingCall(input,journal.receipt.calls[0]),0,dispatch,false,deadline);
    }
    catch(error){
     if(!strong||input.context.pending||dispatch!=='allow')throw error;
     if(confirmedTruncation(journal.receipt.calls[0])){
      additional?.diagnose?.('confirmed_truncation');
      await recordRoute('confirmed_truncation');
     }else if(knownInvalidWire(journal.receipt.calls[0])&&mayRecoverInterpretation(session.snapshot(),env)){
      additional?.diagnose?.('invalid_wire');
      await recordRoute('invalid_interpretation');
     }else throw error;
    }
    if(weak){
     const normalized=normalize(weak.value);
     const snapshot=session.snapshot();
     const assessed=assessInterpretation(normalized,snapshot,env);
     if(assessed.failure)additional?.diagnose?.(assessed.failure);
     if(assessed.prepared&&!selectedPreparation)selectedPreparation=assessed.prepared;
     if(!strong||dispatch!=='allow'||journal.receipt.calls[1])return normalized;
     if(assessed.failure&&assessed.eligible)await recordRoute('invalid_interpretation');
     else if(contradictsIndependentProof(normalized,snapshot,env,serverProof())){
      additional?.diagnose?.('semantic_contradiction');
      await recordRoute('semantic_contradiction');
     }else return normalized;
    }
   }
   if(!strong)throw new AssistantError('ASSISTANT_MODEL_CHANGED');
   if(journal.receipt.route?.reason==='semantic_contradiction'&&
      !contradictsIndependentProof(journal.receipt.calls[0]?.value,session.snapshot(),env,serverProof()))throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
   if(journal.receipt.route?.reason==='invalid_interpretation'){
    const snapshot=session.snapshot(),first=journal.receipt.calls[0];
    const assessed=knownInvalidWire(first)?{failure:'invalid_wire' as const,eligible:mayRecoverInterpretation(snapshot,env)}:
     assessInterpretation(first?.value,snapshot,env);
    if(!assessed.failure||!assessed.eligible)throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
    additional?.diagnose?.(assessed.failure);
   }
   const index=strongUnderstandingIndex(journal.receipt)!;
   const selected=strong();
   selectedPreparation=undefined;
   interpretedBy=selected.bound.modelVersion;
   return normalize((await nextModelCall(selected,journal,strongPilotUnderstanding(input,journal.receipt.calls[index]),index,dispatch,false,deadline)).value);
  }},{
   current:()=>env,authorize,
   reusePreparation:(intent,_state,current)=>current.dataRevision===env.dataRevision&&current.accessRevision===env.accessRevision&&
     current.question===env.question&&isDeepStrictEqual(intent,selectedPreparation?.intent)?selectedPreparation?.compiled:undefined,
   observe:additional?.observe,
   review:async(input,reply,compiled)=>{
    if(local){additional?.reviewDecision?.('local_grammar');return true;}
    const verifyStarted=performance.now();
    const snapshot=session.snapshot();
    if(journal.receipt.route?.reason==='invalid_interpretation'){
    const snapshot=session.snapshot(),first=journal.receipt.calls[0];
    const assessed=knownInvalidWire(first)?{failure:'invalid_wire' as const,eligible:mayRecoverInterpretation(snapshot,env)}:
     assessInterpretation(first?.value,snapshot,env);
    if(!assessed.failure||!assessed.eligible)throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
    additional?.diagnose?.(assessed.failure);
   }
   const index=strongUnderstandingIndex(journal.receipt)===1?2:1;
    const existingReview=journal.receipt.calls[index];
    const verified=independentlyVerified(snapshot,env,compiled,serverProof());
    additional?.observe?.('verify',performance.now()-verifyStarted);
    if(verified&&!existingReview){additional?.reviewDecision?.('server_proof');return true;}
    if(journal.receipt.route?.reason==='semantic_contradiction')return false;
    additional?.reviewDecision?.('model_review');
    try{
     const accepted=await reviewNextUnderstanding(input,reply,snapshot,env,weakModel(),journal,dispatch,compiled,index,deadline);
     if(accepted)return true;
     additional?.diagnose?.('review_reject');
    }catch(error){
     if(!(error instanceof TypeError)||error.message!=='NEXT_REVIEW_EVIDENCE_INVALID')throw error;
     additional?.diagnose?.('review_invalid');
     if(!verified)throw error;
    }
    if(!verified)return false;
    additional?.reviewDecision?.('server_proof');return true;
   },
   tools:{guard:async task=>{await authorize();prepared=task;},read:async(query,task)=>{
    read=await readTool(query,task,interpretedBy);
    return read.answer.result!;
   },readReport:additional?.readReport?async queries=>{
    report=await additional.readReport!(queries,interpretedBy);
    return report.map(entry=>entry.answer.result!);
   }:undefined,budgets:additional?.budgets?async request=>{budgets=await additional.budgets!(request);return budgets.value;}:undefined,
    propose:additional?.propose?async (change,source)=>{
     const prepared=await additional.propose!(change,source);proposalDependencies=prepared.dependencyIds;
     return prepared.proposal;
    }:undefined,source:additional?.source},

  });
  if(result.status==='explanation'&&result.preparation.status==='explanation'){
   const subject=result.preparation.subject;
   if(subject.kind!=='concept'&&subject.kind!=='result'&&additional?.ledgerEvidence){
    const inspected=await additional.ledgerEvidence(resolveLedgerEvidence(subject,env));
    await authorize();
    return {result,answer:{registryVersion,mode:local?'deterministic' as const:'ai' as const,text:inspected.text},dependencyIds:inspected.dependencyIds};
   }
  }
  const answer=presentNextResult(result,prepared,read?.answer,report?.map(entry=>entry.answer),env.question);
  if(previousState&&prepared?.kind==='read'&&result.status==='completed'&&result.outcome.kind==='read'){
   const previous=previousMerchantReport(prepared,previousState),metric=prepared.node.query.metric;
   const before=previous?.result.totals[metric],after=result.outcome.result.totals[metric];
   if(before!==undefined&&after!==undefined)answer.text+=' '+(before===after?'Итог совпадает с предыдущей сводкой.':'Итог отличается от сохранённой сводки.');
  }
  if(prepared)answer.presentation=prepared.presentation;
  if(local&&answer.mode==='ai')answer.mode='deterministic';
  const recordedUnderstands=journal.receipt.route&&journal.receipt.calls.filter(call=>call.phase==='understand').length;
  return {result:local?{...result,understandingCalls:0}:recordedUnderstands&&!result.replayed?
   {...result,understandingCalls:recordedUnderstands}:result,answer,
   dependencyIds:result.status==='completed'&&report?report.flatMap(entry=>entry.dependencyIds??[]):read?.dependencyIds??budgets?.dependencyIds??proposalDependencies,
   localClarification:clarification!==null};
}
