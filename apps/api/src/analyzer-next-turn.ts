import {provedSavedComparison} from '../../../packages/analyzer/src/next/saved-scenario-comparison.ts';
import {conditionRoute,type ReviewRisk} from './analyzer-condition-route.ts';
import {provedGoalOpening} from '../../../packages/analyzer/src/next/goal-condition-proof.ts';
import {bindFreshScenarioReply} from './analyzer-next-scenario-projection.ts';
import {mentionedLedgerNames,ledgerContextSignal,proveCompleteLedger,proveSpecializedLedger} from './analyzer-ledger-entities.ts';
import {gapText,hasPromptPolicy,normalizeDelta,readGap,resolveGap,type Gap} from './analyzer-prompt-policy.ts';
import {compactUnderstandingProtocol,normalizeUnderstandingWire,weakRepairInstruction} from './analyzer-next-compact.ts';
import type {WireIssue,WireNormalization} from './analyzer-next-compact.ts';
import type {InterpretationDetail} from './analyzer-next-routing.ts';
import {isMonthlyRateContinuation} from '../../../packages/analyzer/src/next/contextual-rate.ts';
import {canonicalQuery} from '../../../packages/analyzer/src/next/financial-equality.ts';
import {reportExclusionLiteral,resolveReportExclusion} from '../../../packages/analyzer/src/next/aggregate-read.ts';
import {localReadRefresh,readRefreshSummary,readRefreshRequest} from '../../../packages/analyzer/src/next/read-refresh.ts';
import type {ReadTask} from '../../../packages/analyzer/src/next/tasks.ts';
import {freshScenarioSignal,freshScenarioRequest,unlabelledScenarioFrame,localFreshScenarioIntent} from '../../../packages/analyzer/src/next/fresh-scenarios.ts';
import {scenarioPlan} from '../../../packages/analyzer/src/next/scenario-alternatives.ts';
import {compatibleSwitchRequest,compatibleSwitchPlan,localCompatibleSwitch} from '../../../packages/analyzer/src/next/compatible-calculation.ts';
import {scalarContextIntent,scalarContextResolution} from '../../../packages/analyzer/src/next/scalar-context.ts';
import {localReportRevision,reportReplacementSignal,reportRevisionSignal,revisionReportHandle,selectedRevisionGraph} from '../../../packages/analyzer/src/next/composition-revision.ts';
import {needsSourceComposition} from '../../../packages/analyzer/src/next/education-composition.ts';
/** Ordinary turn assembly, shared by HTTP and synthetic acceptance. No DB
 * driver or acceptance oracle; callers provide guarded transaction callbacks. */
import {isDeepStrictEqual} from 'node:util';
import {nextModelCall,nextCallFingerprint} from './analyzer-next-model-call.ts';
import {asksToCheckPreviousTotal,previousMerchantReport,reviewNextUnderstanding} from './analyzer-next-review.ts';
import {presentNextResult} from './analyzer-next-presenter.ts';
import {nextUnderstandingCall,weakUnderstandingCall} from './analyzer-next-understanding.ts';
import {certifyStandaloneAmountRead,contradictsIndependentProof,independentlyVerified,proveLocalComposition,proveLocalTask,restoreBareUnderstanding,proveIndependentReadComposition,independentlyVerifiedComposition} from './analyzer-next-verification.ts';
import {assessInterpretation,confirmedTruncation,knownInvalidWire,knownInvalidReviewWire,mayRecoverInterpretation,nextModelDeadlineMs,requiresIndependentStrongInterpretation,strongUnderstandingIndex,understandingIndex,weakRecoveryRoute,recoveryResultAllowed} from './analyzer-next-routing.ts';
import {sharedReportEvidence,sharedReportVerified,proveSharedReadReport} from './analyzer-next-report-proof.ts';
import {strongPilotUnderstanding} from './analyzer-next-strong-pilot.ts';
import {changeInspection,localChangeIntent} from '../../../packages/analyzer/src/next/local-change.ts';
import type {ChangeInspection} from '../../../packages/analyzer/src/next/local-change.ts';
import {purchaseAnalyticsRequest,localPurchaseContinuation,localSplitPurchaseSubject,localScopedHistorySubject} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import {compileTask,PreparationError,resolvePurchaseContext} from '../../../packages/analyzer/src/next/tasks.ts';
import {eventExpenseDialogue} from '../../../packages/analyzer/src/next/event-expense-dialogue.ts';
import {localCalculatorIntent,localCalculatorClarification,localNaturalBudgetScenario,localExplicitCalculatorIntent,structuredEditSignal} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {localLoanIntent,localComposedLoanClarification} from '../../../packages/analyzer/src/next/local-loan.ts';
import {localLoanGroupIntent} from '../../../packages/analyzer/src/next/loan-group.ts';
import {localReportIntent,resolveNamedReportFrame,localComposedReadClarification} from '../../../packages/analyzer/src/next/local-report.ts';
import {localAnalysisIntent} from '../../../packages/analyzer/src/next/local-analysis.ts';
import {bankProductLookupQuestion,bankLookupOutOfScopeText} from '../../../packages/analyzer/src/next/market-only-scope.ts';
import {localSourceIntent} from '../../../packages/analyzer/src/next/local-source.ts';
import {ledgerNamedEvidenceSignal,ledgerOperationFrame,maybeEntityRead,priorReadFilter,planLedgerEntities,bindLedgerRead,type ExtraEntities,type EntityOffer} from './analyzer-ledger-entities.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {conceptDialogue} from '../../../packages/analyzer/src/next/concept-dialogue.ts';
import {courtesyText} from '../../../packages/analyzer/src/next/courtesy.ts';
import {runtimeDependencySignal,explicitNewCompositionTask,runtimeExplicitGraphSignal,maxCompositionSections,longReportClauses} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {reviewableExplicitGraph} from '../../../packages/analyzer/src/next/explicit-dependencies.ts';
import {compositionReadError} from '../../../packages/analyzer/src/next/composition-errors.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import {ChangeError} from '../../../packages/analyzer/src/assistant-changes.ts';
import type {NextChange} from '../../../packages/analyzer/src/next/change.ts';
import type {BudgetTaskRequest,BudgetReadExecution} from '../../../packages/analyzer/src/budget-read.ts';
import {classificationDialogRequest} from '../../../packages/analyzer/src/next/classification-dialog.ts';
import type {ClassificationDialogRequest} from '../../../packages/analyzer/src/next/classification-dialog.ts';
import {localLedgerEvidenceIntent} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import {localScopedSelectionIntent,parseScopedSelection,resolveScopedSelection,scopedReadPatch,applyScopedReadPatch,newScopedReadContext,isContextualScopedRead,isOrdinaryScopedContext} from '../../../packages/analyzer/src/next/scoped-selection.ts';
import {explicitFinancialDecision,evaluateExplicitFinancialDecision} from '../../../packages/analyzer/src/next/explicit-financial-decisions.ts';
import {categoryCorrection} from '../../../packages/analyzer/src/next/category-correction.ts';
import {localMonthlyReportPlan} from '../../../packages/analyzer/src/next/monthly-financial-report.ts';
import {localOnlyQuestion} from '../../../packages/analyzer/src/next/local-only.ts';
import {localExplicitDecisionProof} from '../../../packages/analyzer/src/next/explicit-decision-proof.ts';
import {localDepositContractProof} from '../../../packages/analyzer/src/next/deposit-contract-proof.ts';
import {advancedDepositRequest,presentAdvancedDepositClose} from '../../../packages/analyzer/src/next/advanced-deposit-close.ts';
import type {MonthlyFinancialReport} from '../../../packages/analyzer/src/next/monthly-financial-report.ts';
import {localSavingsReviewPlan,savingsPlanSnapshot} from '../../../packages/analyzer/src/next/savings-followup.ts';
import type {SavingsFollowup,SavingsReviewResult,SavingsReviewPrior} from '../../../packages/analyzer/src/next/savings-followup.ts';
import {localContextInformation,localResultExplanation,needsDailyDepositTerms,nextInformationText} from '../../../packages/analyzer/src/next/information.ts';
import type {Intent} from '../../../packages/analyzer/src/next/intent.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {simpleGoalOpening,goalLocalEdits,goalRequestSignal} from '../../../packages/analyzer/src/next/goal-context.ts';
import type {State} from '../../../packages/analyzer/src/next/tasks.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {TurnResult,PrototypeSession,Provider,Services} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Prepared,Environment,ReportRead,CompiledTask} from '../../../packages/analyzer/src/next/tasks.ts';
import type {FinancialSourceRequest,FinancialSourcesResult} from '../../../packages/analyzer/src/financial-sources.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import type {AssistantModel,AssistantJournal,CompletionInput,NextModelRoute} from './assistant-workflow.ts';
import {resolveLedgerEvidence} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import type {LedgerEvidence} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import {obligationDialogRequest} from './analyzer-obligation-dialog.ts';
import type {ObligationDialogResult} from './analyzer-obligation-dialog.ts';
import {resolveRegistryReadSubject} from '../../../packages/analyzer/src/next/registry-read.ts';
import type {RegistryReadRequest} from '../../../packages/analyzer/src/next/registry-read.ts';
import {registryReferenceSignal} from '../../../packages/analyzer/src/obligations.ts';

// Interpret explicit instructions about this turn outside quoted labels.
// Keep the original question for source evidence and the durable request.

/** A bare quantitative reference has no subject in a fresh conversation.
 * Never intercept a contextual continuation, pending field or source result. */
function missingQuantitativeSubject(state:State,question:string){
 if(state.history.length||state.active||state.pending||state.running||state.failure||state.lastSource||state.purchaseContext||state.eventExpenseDraft||state.scopedReadContext)return false;
 const phrase=foldSource(question).replace(/[.!?…]+$/u,'').trimEnd();
 return /^(?:(?:а |и )?сколько(?: всего| в итоге| получилось| получится)?|на сколько|каков итог|какой итог|какая сумма)$/u.test(phrase);
}

function creativeOnly(question:string){
 const text=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:напиши|придумай|сочини) (?:(?:стихотворение|стих|сказку|рассказ) (?:про|о) \p{L}{2,30}|рифму к слову [«"“]\p{L}{2,30}[»"”])$/u.test(text);
}

/** Same ordinary engine for HTTP and synthetic acceptance. The caller owns
 * authorization/read transactions; expectations are never execution services. */
type ReadExecution={answer:Answer;dependencyIds?:string[]};
/** The executor and the answer/dependency collector classify the exact same
 * deterministic read. Failed sections never expose facts or dependency IDs. */
function keepCompositionRead(entry:ReadExecution):boolean{
 if(!entry.answer.query||!entry.answer.result)throw new TypeError('NEXT_RESULT_INVALID');
 return compositionReadError(entry.answer.query,entry.answer.result)===null;
}
type GraphRun=Parameters<import('../../../packages/analyzer/src/next/tasks.ts').GraphReadSnapshot>[0];
export type NextDiagnosticCode=WireNormalization|WireIssue|InterpretationDetail|'bare_intent_v1'|'invalid_wire'|'missing_evidence'|'confirmed_truncation'|'semantic_contradiction'|'review_invalid'|'review_reject';
export type NextReviewDecision='not_reached'|'local_grammar'|'server_proof'|'model_review';
export class FinancialAgentHandoff extends Error{
 constructor(readonly local:Intent|undefined,readonly scopedIntent:Intent|undefined,readonly unresolvedScope=false,readonly lookupReason?:import('./analyzer-ledger-entities.ts').LookupReason){super('FINANCIAL_AGENT_HANDOFF');}
}
export async function executeNextTurn(session:PrototypeSession,env:Environment,getModel:()=>AssistantModel,journal:AssistantJournal,authorize:()=>Promise<void>,readTool:(query:Query,task:Prepared,modelVersion:string|null)=>Promise<ReadExecution>,dispatch:'allow'|'replay_only'='allow',additional?:{wantsAgent?:(local:Intent|undefined,whole:boolean)=>boolean;ordinaryAbstention?:true;conditionProof?:(rule:'source_goal_roles_v1'|'source_calculator_edits_v1'|'saved_pair_metric_v1'|'fresh_operand_terms_v1')=>void;reviewRisk?:(r:ReviewRisk)=>void;entityNames?:(question:string)=>Promise<ExtraEntities>;refreshEvidence?:(previous:ReadTask,currentDependencyIds:string[])=>Promise<string>;classification?:(request:ClassificationDialogRequest)=>Promise<{text:string;dependencyIds:string[]}>;strong?:()=>AssistantModel;weakReady?:boolean;weakRecovery?:boolean;diagnose?:(code:NextDiagnosticCode,stage?:'retry')=>void;deadline?:number;observe?:(stage:'route'|'prepare'|'verify'|'execute',ms:number)=>void;reviewDecision?:(decision:NextReviewDecision)=>void;ledgerEvidence?:(request:LedgerEvidence)=>Promise<{text:string;dependencyIds:string[];scopedContextAccepted?:true}>;savingsFollowup?:(request:SavingsFollowup,prior:SavingsReviewPrior|null)=>Promise<SavingsReviewResult>;monthlyReport?:(request:Extract<MonthlyFinancialReport,{kind:'month'}>,global:Environment['global'])=>Promise<{answer:Answer;dependencyIds:string[]}>;budgets?:(request:BudgetTaskRequest)=>Promise<BudgetReadExecution>;propose?:(change:NextChange,sourceAnswerId:string|null)=>Promise<{proposal:AssistantProposal;dependencyIds:string[]}>;readReport?:(queries:ReportRead[],modelVersion:string|null,goalBudget:boolean|undefined,parentBound:boolean)=>Promise<ReadExecution[]>;readGraph?:(run:GraphRun,modelVersion:string|null,onRead:(entry:ReadExecution)=>void,onEvidence:(ids:readonly string[])=>void)=>ReturnType<GraphRun>;source?:(request:FinancialSourceRequest,freshBankTerms?:true)=>Promise<FinancialSourcesResult>;inspect?:(inspection:ChangeInspection,sourceAnswerId:string|null)=>Promise<{text:string;dependencyIds:string[]}>;obligations?:(request:NonNullable<ReturnType<typeof obligationDialogRequest>>)=>Promise<ObligationDialogResult>;registryRead?:(request:RegistryReadRequest)=>Promise<ObligationDialogResult>}){
  env={...env,marketSourcesOnly:true};
  const routeStarted=performance.now();
  const deadline=additional?.deadline??routeStarted+nextModelDeadlineMs;
  const recordRoutingTime=()=>additional?.observe?.('route',performance.now()-routeStarted);
  const freshCheckpoint=session.snapshot(),saved=freshCheckpoint.ledgerEntityChoice;
  let affirmed:EntityOffer[]=[];
  const ask=(code:string,text:string,options:EntityOffer[]=[]):{result:TurnResult;answer:Answer;localClarification:true;dependencyIds:string[]}=>{
   const result:TurnResult={status:'ambiguous',code,replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,localClarification:true,dependencyIds:[],answer:{registryVersion,mode:'clarification' as const,text,notice:{kind:'clarification' as const,code},...(options.length?{entityChoices:options.map(({label,reply})=>({label,reply}))}:{})}};
  };
  const pendingGap=freshCheckpoint.semanticGap;
  let resumed:{field:string;known:{field:string;quote:string}[]}|undefined;
  if(pendingGap){
   const resolved=resolveGap(pendingGap,pendingGap.question,env.question,env.date);
   const startsNew=/^(?:новый|новая|отмена|забудь|покажи|выведи|посчитай|рассчитай|сравни|объясни|поясни|создай|удали|добавь|исправь|сделай|почему|сколько|что такое|как|доходы|расходы)(?:[ :]|$)/iu.test(env.question.trim())||env.question===pendingGap.question;
   const isReply=resolved!==null||(!journal.receipt.agent&&!startsNew)||/^уточнение\s*:/iu.test(env.question)||/^(?:да|нет|не знаю|не понял)$/iu.test(env.question.trim());
   if(isReply){
    await authorize();
    if(pendingGap.until<Date.now()||pendingGap.revision!==env.dataRevision||pendingGap.access!==env.accessRevision||pendingGap.global!==env.global.revision||pendingGap.date!==env.date||freshCheckpoint.pending||freshCheckpoint.running){
     session.clearSemanticGap();return ask('TASK_CLARIFICATION_STALE','Изменилась область запроса или истёк срок уточнения. Повторите исходный вопрос.');
    }
    if(!resolved){const out=ask('TASK_CLARIFICATION_REQUIRED',gapText(pendingGap,pendingGap.question)+' Дополните исходный текст, если короткого ответа недостаточно.');out.answer.clarificationDraft={question:pendingGap.question,quote:pendingGap.quote};return out;}
    resumed={field:pendingGap.field,known:pendingGap.known};env={...env,question:resolved};
   }
   session.clearSemanticGap();
  }
  const typedOption=saved&&/^(?:вариант )?[1-3]$/iu.test(env.question.trim())?saved.options[Number(env.question.trim().slice(-1))-1]:saved?.options.find(o=>foldSource(o.label)===foldSource(env.question));
  if(typedOption||/^Выбираю вариант [1-3] · [a-p]{32}$/iu.test(env.question)){
   await authorize();
   const option=typedOption??saved?.options.find(o=>o.reply===env.question);
   if(!saved||!option||saved.until<Date.now()||saved.revision!==env.dataRevision||saved.global!==env.global.revision||saved.access!==env.accessRevision||saved.date!==env.date||freshCheckpoint.pending||freshCheckpoint.running){
    return ask('TASK_ENTITY_CHOICE_STALE','Выбор устарел или не был предложен для этого вопроса. Повторите исходный запрос.');
   }
   affirmed=[...saved.selected,option];env={...env,question:saved.question};session.clearLedgerEntityChoice();
  }else if(saved&&!journal.receipt.agent&&foldSource(env.question).split(' ').length<=3&&!maybeEntityRead(env.question)&&!/^(?:новый|новая|отмена|забудь|покажи|посчитай|сравни|объясни|сделай|измени|почему)(?: |$)/u.test(foldSource(env.question))){
   await authorize();
   if(saved.until<Date.now()||saved.revision!==env.dataRevision||saved.global!==env.global.revision||saved.access!==env.accessRevision||saved.date!==env.date){session.clearLedgerEntityChoice();return ask('TASK_ENTITY_CHOICE_STALE','Выбор устарел. Повторите исходный запрос на актуальных данных.');}
   return ask('TASK_ENTITY_CHOICE_REQUIRED','Не выбрана ни одна запись. Выберите предложенный вариант или повторите весь вопрос с точным названием.',saved.options);
  }else if(saved)session.clearLedgerEntityChoice();
  const localOnly=localOnlyQuestion(env.question);
  const localText=localOnly??env.question;
  // A source-span affordance must not suppress a complete existing local grammar.
  const hasRoute=!journal.receipt.agent&&!!(journal.receipt.calls.length||journal.receipt.route);
  const initialState=hasRoute?null:session.snapshot();
  // Only an ordinary standalone ledger read or a closed report frame is eligible. No proposal, loan, implicit edit, or
  // signed recognition/statement route is converted into a different task.
  let extra:ExtraEntities|undefined;
  const names=async()=>extra??=await additional!.entityNames!(localText);
  const namedOperation=!hasRoute&&localText===env.question?ledgerOperationFrame(localText,env.date):null;
  const roleScope=namedOperation!=='no_entity_operands'&&additional?.entityNames&&!freshCheckpoint.pending&&!freshCheckpoint.running&&!freshCheckpoint.failure&&(namedOperation||maybeEntityRead(localText)||ledgerNamedEvidenceSignal(localText))&&
   localText===env.question?planLedgerEntities(env,await names(),affirmed,hasRoute,namedOperation):null;
  if(roleScope?.status==='ready'&&roleScope.envelope?.mode==='continue'&&initialState&&
   priorReadFilter(initialState,env)&&initialState.localUserTopic&&initialState.history.some(h=>h.kind==='read'&&h.handle===initialState.active&&h.requestId===initialState.localUserTopic!.requestId)){
   // The native compiler replaces only the named condition families and pins the
   // rest to this exact previous task. Do not manufacture a mutable global filter.
   roleScope.intent={...roleScope.intent,binding:{mode:'continue',conditions:'pin'}};
  }
  if(roleScope?.status==='ask'){
   await authorize();recordRoutingTime();
   // An unmatched mention is NOT itself a request to read financial records.
   // Preserve the actual deterministic choice UI for multiple owned matches.
   // Otherwise an available agent receives the original message with no read
   // grant. This cannot expose a wider scope or create a synthetic choice.
   if(!roleScope.options.length&&!affirmed.length&&localOnly===null&&additional?.wantsAgent?.(undefined,false))throw new FinancialAgentHandoff(undefined,undefined,true,roleScope.reason);
   if(roleScope.options.length)session.rememberLedgerEntityChoice({question:env.question,request:env.requestId,revision:env.dataRevision,access:env.accessRevision,global:env.global.revision,date:env.date,until:Date.now()+900000,selected:affirmed,options:roleScope.options});
   return ask('TASK_ENTITY_CHOICE_REQUIRED',roleScope.text,roleScope.options);
  }
  if(env.ledgerPartialRoles?.length&&(!roleScope||roleScope.status!=='ready'||!roleScope.complete)){await authorize();if(!affirmed.length&&localOnly===null&&additional?.wantsAgent?.(undefined,false))throw new FinancialAgentHandoff(undefined,undefined,true,'incomplete_catalog');return ask('TASK_ENTITY_CATALOG_SCOPE_REQUIRED','Справочник слишком велик для такого запроса. Укажите тип и полное название нужной записи; расчёт по неполной выборке не выполнен.');}
  if(affirmed.length&&!roleScope){await authorize();return ask('TASK_ENTITY_CHOICE_STALE','Условия изменились. Повторите исходный запрос.');}
  const scoped=roleScope?.status==='ready'?roleScope:null;
  if(roleScope)env={...env,readEntityBindings:roleScope.bindings};
  if(initialState&&bankProductLookupQuestion(localText,initialState)){
   // This detector is a product boundary, not proof the entire turn asks for a bank search.
   if(localOnly===null&&additional?.wantsAgent?.(undefined,false))throw new FinancialAgentHandoff(undefined,undefined,true);
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const result:TurnResult={status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null},replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:{registryVersion,mode:'deterministic' as const,text:bankLookupOutOfScopeText},dependencyIds:[]};
  }
  const exclusion=initialState&&reportExclusionLiteral(localText);
  if(initialState&&exclusion&&additional?.ledgerEvidence){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
   try{
    const request=resolveReportExclusion(exclusion,initialState,{...env,question:localText});
    const inspected=await additional.ledgerEvidence({kind:'scoped_selection',...request});await authorize();
    const result:TurnResult={...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
    return {result,answer:{registryVersion,mode:'deterministic' as const,text:inspected.text},dependencyIds:inspected.dependencyIds};
   }catch(error){
    if(!(error instanceof TypeError)||!/^TASK_|^INVALID_/.test(error.message))throw error;
    const result:TurnResult={...base,status:'ambiguous',code:'MEANING_UNCLEAR'};
    return {result,answer:{registryVersion,mode:'clarification' as const,text:'Сначала покажите исходный отчёт чистых расходов на актуальных данных с точным периодом. Исключить можно только одну однозначно найденную целую покупку; возвраты и остальные условия сохраняются.'}};
   }
  }
  const savedScope=initialState?.scopedReadContext;
  const scopedPrior=savedScope&&isOrdinaryScopedContext(savedScope)?savedScope:null;
  const scopedReady=initialState&&!initialState.pending&&!initialState.running&&!initialState.failure&&additional?.ledgerEvidence;
  const scopedParsed=scopedReady?parseScopedSelection(localText):null;
  const scopedFresh=scopedParsed?.mode==='expense_union'||scopedParsed?.mode==='spending_partition'||scopedParsed?.mode==='spending_target'||scopedParsed?.mode==='spending_alternatives';
  const scopedPatch=scopedReady&&scopedPrior&&!scopedFresh?scopedReadPatch(localText,scopedPrior,env.date):null;
  if(scopedReady&&(scopedFresh||scopedPatch&&scopedPrior)){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
   try{
    const localEnv={...env,question:localText};
    const request=scopedFresh?resolveScopedSelection({kind:'scoped_selection',questionQuote:localText},localEnv):applyScopedReadPatch(scopedPrior!,scopedPatch!,localEnv);
    if(!isContextualScopedRead(request))throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
    if(scopedPatch?.kind==='partition_read_only'){
     const result:TurnResult={...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
     return {result,answer:{registryVersion,mode:'deterministic' as const,text:'Категории и правила в приложении не изменены. Разделение действует только в текущем расчёте.'},dependencyIds:[]};
    }
    const inspected=await additional!.ledgerEvidence!(request);
    await authorize();
    if(inspected.scopedContextAccepted)session.rememberScopedReadContext(newScopedReadContext(request,localEnv));
    const result:TurnResult={...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
    return {result,answer:{registryVersion,mode:'deterministic' as const,text:inspected.text},dependencyIds:inspected.dependencyIds};
   }catch(error){
    if(!(error instanceof TypeError)||!/^TASK_|^INVALID_/.test(error.message))throw error;
    const result:TurnResult={...base,status:'ambiguous',code:'MEANING_UNCLEAR'};
    const text=error.message==='TASK_SCOPED_UNION_STALE'?'Изменилась область финансовых данных. Повторите полный запрос с нужными категориями и банками; прежняя выборка не расширена.':'Не удалось однозначно изменить связанные условия. Укажите точную категорию, группу, банк или период; прежние условия сохранены.';
    return {result,answer:{registryVersion,mode:'clarification' as const,text}};
   }
  }
  if(scopedPrior&&!courtesyText(localText)){await authorize();session.clearScopedReadContext();}
  const contractProof=initialState?localDepositContractProof(env.question,initialState):null;
  const advancedDeposit=!contractProof&&initialState&&!initialState.running&&!initialState.pending?advancedDepositRequest(localText,initialState):null;
  if(advancedDeposit){
   recordRoutingTime();await authorize();const output=presentAdvancedDepositClose(advancedDeposit.kind==='missing'?advancedDeposit:{kind:'missing',reason:'Условия договора не удалось безопасно перенести в расчёт.'});await authorize();additional?.reviewDecision?.('local_grammar');
   const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
   const result:TurnResult=output.clarification?{...base,status:'ambiguous',code:'MEANING_UNCLEAR'}:{...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
   const answer:Answer={registryVersion,mode:output.clarification?'clarification':'deterministic',text:output.text};return {result,answer};
  }
  const monthly=initialState&&additional?.monthlyReport?localMonthlyReportPlan(env,initialState):null;
  if(monthly){
   recordRoutingTime();
   let dependencyIds:string[]|undefined;
   const result=await session.runLocal(env,monthly.intent,{
    current:()=>env,authorize,observe:additional?.observe,reviewLocal:async()=>{additional?.reviewDecision?.('local_grammar');return true;},
    tools:{guard:async()=>{await authorize();},read:async()=>{throw new TypeError('TASK_RESULT_KIND_MISMATCH');},
     monthlyReport:async (request,global)=>{const output=await additional!.monthlyReport!(request,global);dependencyIds=output.dependencyIds;
      if(monthly.scopeChanged)output.answer.text='Отчёт пересчитан с текущими фильтрами интерфейса; прежний отчёт сохранён отдельно. '+output.answer.text;
      return output.answer;}}
   });
   return {result,answer:presentNextResult(result,undefined),dependencyIds:result.status==='completed'?dependencyIds:undefined};
  }
  const decisionProof=initialState?localExplicitDecisionProof(env.question,initialState):null;
  const decision=!decisionProof&&initialState&&!initialState.running&&!initialState.pending?explicitFinancialDecision(localText):null;
  if(decision){
   recordRoutingTime();await authorize();const output=evaluateExplicitFinancialDecision(decision);await authorize();additional?.reviewDecision?.('local_grammar');
   const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
   const result:TurnResult=output.clarification?{...base,status:'ambiguous',code:'MEANING_UNCLEAR'}:{...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
   const answer:Answer={registryVersion,mode:output.clarification?'clarification':'deterministic',text:output.text};return {result,answer};
  }
  const savings=initialState&&additional?.savingsFollowup?localSavingsReviewPlan(env,initialState):null;
  if(savings){
   recordRoutingTime();
   const captured:{review?:SavingsReviewResult}={};
   const result=await session.runLocal(env,savings.intent,{
    current:()=>env,authorize,observe:additional?.observe,reviewLocal:async()=>{additional?.reviewDecision?.('local_grammar');return true;},
    tools:{guard:async()=>{await authorize();},read:async()=>{throw new TypeError('TASK_RESULT_KIND_MISMATCH');},
     savingsReview:async (request,prior)=>{const output=await additional!.savingsFollowup!(request,prior);captured.review=output;return output;}}
   });
   if(result.status==='ambiguous'&&result.code==='TASK_SAVINGS_REVIEW_INPUT_REQUIRED'&&captured.review?.clarification){const answer:Answer={registryVersion,mode:'clarification',text:captured.review.text};return {result,answer};}
   return {result,answer:presentNextResult(result,undefined),dependencyIds:result.status==='completed'&&result.outcome.kind==='savings_review'?result.outcome.review.dependencyIds:undefined};
  }
  const correction=initialState?categoryCorrection(localText,initialState,env):null;
  if(correction&&'clarification'in correction){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const result:TurnResult={status:'ambiguous',code:'MEANING_UNCLEAR',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   const answer:Answer={registryVersion,mode:'clarification',text:correction.clarification};return {result,answer};
  }
   const refreshLocal=initialState?localReadRefresh(localText,initialState):null;
   const refreshPrior=refreshLocal?initialState?.history.find((t):t is ReadTask=>t.kind==='read'&&t.handle===initialState.active):undefined;
  const explicitCalculatorLocal=initialState&&!initialState.running&&!initialState.failure&&(!initialState.pending||explicitNewCompositionTask(localText))?(contractProof?.intent??decisionProof?.intent??localExplicitCalculatorIntent(localText)):null;
  const dependent=!explicitCalculatorLocal&&runtimeDependencySignal(localText);
  const extended=explicitCalculatorLocal?null:longReportClauses(localText);
  const registryTask=!explicitCalculatorLocal&&registryReferenceSignal(localText);
  const replacing=reportReplacementSignal(localText)&&!!selectedRevisionGraph(session.snapshot(),revisionReportHandle(env.question));
  const explicitGraph=!explicitCalculatorLocal&&!replacing&&runtimeExplicitGraphSignal(localText);
  const revisionTask=!refreshLocal&&!explicitCalculatorLocal&&!explicitGraph&&(reportRevisionSignal(env.question)||reportRevisionSignal(env.question,true)&&!!selectedRevisionGraph(session.snapshot(),revisionReportHandle(env.question)));
  const classification=!hasRoute&&!explicitCalculatorLocal&&!dependent&&!registryTask&&!revisionTask&&!initialState?.running&&additional?.classification?classificationDialogRequest(localText,env.date):null;
   if(classification){
    recordRoutingTime();await authorize();
    const inspected=await additional!.classification!(classification);await authorize();additional?.reviewDecision?.('local_grammar');
    const result:TurnResult={status:'explanation',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false,preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
    const answer:Answer={registryVersion,mode:'deterministic',text:inspected.text};
    return {result,answer,dependencyIds:inspected.dependencyIds};
   }
   const obligationRequest=!hasRoute&&!explicitCalculatorLocal&&!revisionTask&&!needsSourceComposition(localText)&&additional?.obligations?obligationDialogRequest(localText):null;
  const savedObligations=obligationRequest?await additional!.obligations!(obligationRequest):null;
  if(savedObligations?.kind==='information'){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
   const result:TurnResult=savedObligations.clarification?{...base,status:'ambiguous',code:'MEANING_UNCLEAR'}:{...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
   const answer:Answer={registryVersion,mode:savedObligations.clarification?'clarification':'deterministic',text:savedObligations.text};return {result,answer,dependencyIds:savedObligations.dependencyIds};
  }
  if(initialState&&!initialState.pending&&!initialState.running&&!initialState.failure&&isMonthlyRateContinuation(localText)){
   const active=initialState.history.find(task=>task.handle===initialState.active);
   if(active?.kind==='loan'||active?.kind==='calculation'&&active.calculator==='deposit'){
    recordRoutingTime();await authorize();
    const result:TurnResult={status:'ambiguous',code:'TASK_ANNUAL_RATE_BASIS_REQUIRED',replayed:false,
     understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
    return {result,answer:presentNextResult(result,undefined)};
   }
  }
  if(!hasRoute&&!explicitCalculatorLocal&&!dependent&&needsDailyDepositTerms(localText)){
   recordRoutingTime();
   await authorize();
   const code='TASK_DEPOSIT_DAILY_INPUT_REQUIRED';
   const result:TurnResult={status:'ambiguous',code,replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   const answer:Answer={registryVersion,mode:'clarification',notice:{kind:'clarification',code},text:'Для точного расчёта нужны даты открытия и закрытия, даты пополнений и правила банка для ежедневного начисления, капитализации и округления. Укажите эти условия. По месячной модели можно дать только отдельную оценку.'};
   return {result,answer};
  }
  const snapshot=initialState;
  const educational=snapshot&&!explicitCalculatorLocal&&!dependent&&!registryTask&&!revisionTask?conceptDialogue(localText,snapshot.education):null;
  const independent=educational?.text??(hasRoute||explicitCalculatorLocal||dependent||registryTask||revisionTask?null:nextInformationText(localText));
  const state=independent||hasRoute?null:snapshot;
  const information=independent??(state&&!explicitCalculatorLocal&&!dependent&&!revisionTask?localContextInformation(localText,state):null);
  if(information){
   recordRoutingTime();
   await authorize();
   const result:TurnResult={status:'explanation',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false,preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
   if(educational)session.rememberEducation(educational.context);
   else if(!courtesyText(localText))session.rememberEducation();
   if(!courtesyText(localText))session.clearPurchaseContext();
   const answer:Answer={registryVersion,mode:'ai',text:information};return {result,answer};
  }
  if(state&&!explicitCalculatorLocal&&localOnly===null&&creativeOnly(localText)){
   recordRoutingTime();
   await authorize();
   additional?.reviewDecision?.('local_grammar');
   const result:TurnResult={status:'unrelated',code:'FINANCE_ONLY',replayed:false,
    understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  // Explicit no-AI policy retains its existing unsupported response.
  if(state&&!explicitCalculatorLocal&&localOnly===null&&missingQuantitativeSubject(state,localText)){
   recordRoutingTime();
   await authorize();
   additional?.reviewDecision?.('local_grammar');
   const result:TurnResult={status:'ambiguous',code:'MEANING_UNCLEAR',replayed:false,
    understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  const purchaseReady=state&&!explicitCalculatorLocal&&!dependent&&!revisionTask&&!explicitGraph&&!state.pending&&!state.running&&additional?.inspect;
  const eventDraft=state?.eventExpenseDraft;
  const event= purchaseReady?eventExpenseDialogue(localText,env.date,eventDraft):null;
  if(event&&eventDraft&&(eventDraft.generation!==env.scope.generation||eventDraft.accessRevision!==env.accessRevision||eventDraft.globalRevision!==env.global.revision)){
   recordRoutingTime();await authorize();session.clearPurchaseContext();additional?.reviewDecision?.('local_grammar');
   const result:TurnResult={status:'ambiguous',code:'TASK_PURCHASE_CONTEXT_CLARIFICATION',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   const answer:Answer={registryVersion,mode:'clarification',text:'После уточнения изменилась область финансовых данных. Повторите запрос сравнения с датой события и длительностью; прежняя выборка не расширена.'};return {result,answer};
  }
  if(event?.kind==='waiting'){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   session.rememberEventExpenseDraft({...event.fields,generation:env.scope.generation,accessRevision:env.accessRevision,globalRevision:env.global.revision});
   const result:TurnResult={status:'ambiguous',code:'TASK_PURCHASE_CONTEXT_CLARIFICATION',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   const answer:Answer={registryVersion,mode:'clarification',text:event.text};return {result,answer};
  }
  const purchaseInitial=purchaseReady?(event?.kind==='ready'?event.request:purchaseAnalyticsRequest(localText,env.date)??localSplitPurchaseSubject(localText,env.date)??localScopedHistorySubject(localText,env.date)):null;
  const purchaseFollow=purchaseReady&&!purchaseInitial&&state?.purchaseContext?localPurchaseContinuation(localText,state.purchaseContext,env.date):null;
  if(purchaseReady&&(purchaseInitial||purchaseFollow)){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
   try{
    const context=resolvePurchaseContext(state!,{...env,question:localText},purchaseInitial??purchaseFollow!);
    const inspected=await additional!.inspect!({...context.request,scopeFilter:context.filter},null);
    await authorize();session.rememberPurchaseContext(context);
    const result:TurnResult={...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
    return {result,answer:{registryVersion,mode:'deterministic' as const,text:inspected.text},dependencyIds:inspected.dependencyIds};
   }catch(error){
    if(!(error instanceof TypeError)||!/^TASK_|^INVALID_/.test(error.message))throw error;
    const code='TASK_PURCHASE_CONTEXT_CLARIFICATION';
    const result:TurnResult={...base,status:'ambiguous',code};
    const text=error.message==='TASK_PURCHASE_PERIOD_CHOICE'?'Уточните, какой период изменить или с каким периодом сравнить. Остальные условия сохранены.':error.message==='TASK_ENTITY_MISSING'||error.message==='TASK_ENTITY_AMBIGUOUS'?'Не удалось однозначно определить категорию или счёт. Укажите точное название. Остальные условия сохранены.':'Не удалось однозначно применить условия к предыдущему расчёту. Уточните запрос; прежние условия не изменены.';
    return {result,answer:{registryVersion,mode:'clarification' as const,text}};
   }
  }
  const inspection=state&&!explicitCalculatorLocal&&!dependent&&additional?.inspect?changeInspection(localText):null;
  if(inspection){
   recordRoutingTime();
   await authorize();
   const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
   const active=state!.history.find(task=>task.handle===state!.active);
   try{
    const usesProposal=inspection.kind==='proposal_impact'||inspection.kind==='rule_candidates';
    const inspected=await additional!.inspect!(inspection,active?.kind==='read'||active?.kind==='proposal'&&usesProposal?active.requestId:null);
    await authorize();session.clearPurchaseContext();
    const result:TurnResult={...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
    const answer:Answer={registryVersion,mode:'deterministic',text:inspected.text};
    return {result,answer,dependencyIds:inspected.dependencyIds};
   }catch(error){
    if(!(error instanceof ChangeError))throw error;
    const result:TurnResult={...base,status:'failed',code:error.code};
    return {result,answer:presentNextResult(result,undefined)};
   }
  }
  const fresh=!!state&&!explicitCalculatorLocal&&freshScenarioSignal(env.question);
  const freshLocal=state&&fresh?localFreshScenarioIntent(state,env.question):null;
  const scenario=state&&!explicitCalculatorLocal&&!fresh?scenarioPlan(state,env.question):null;
  if(scenario?.kind==='conflict'||fresh&&(!freshScenarioRequest(env.question)&&!unlabelledScenarioFrame(env.question)||state?.pending||state?.running)){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const result:TurnResult={status:'failed',code:'TASK_SCENARIO_ALTERNATIVE_CONFLICT',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  const scenarioLocal=freshLocal??scenario?.intent;
  const switchRequest=!hasRoute&&!explicitCalculatorLocal&&state?compatibleSwitchRequest(localText):null;
  const switchPlan=switchRequest&&state?compatibleSwitchPlan(state,localText):null;
  if(switchRequest&&(!switchPlan||switchPlan.resolution.kind==='conflict')){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const code='TASK_CALCULATOR_SWITCH_CONFLICT';const result:TurnResult={status:'failed',code,replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  const switchLocal=switchPlan&&state?localCompatibleSwitch(state,localText):null;
  const scalarResolution=!explicitCalculatorLocal&&!fresh&&!scenarioLocal&&!hasRoute&&!revisionTask&&!registryTask&&state?scalarContextResolution(state,localText):null;
  if(scalarResolution?.resolution.kind==='conflict'||state&&!hasRoute&&!scenarioLocal&&!revisionTask&&structuredEditSignal(localText)&&!scalarResolution){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const code='TASK_CLARIFICATION_FIELD_CONFLICT';
   const result:TurnResult={status:'failed',code,replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  const revisionLocal=revisionTask&&state?localReportRevision(state,env.question):null;
  if(!fresh&&!scenarioLocal&&revisionTask&&state&&!revisionLocal&&!state.pending&&!selectedRevisionGraph(state,revisionReportHandle(env.question))){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const code='TASK_COMPOSITION_REVISION_UNAVAILABLE';
   const result:TurnResult={status:'unsupported',preparation:{status:'unsupported',code},replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  const pendingGoal=state?.pending?.draft.kind==='goal'&&!explicitNewCompositionTask(localText)?state.pending:null;
  const activeGoal=state&&!state.pending&&!explicitNewCompositionTask(localText)?state.history.find(task=>task.handle===state.active):undefined;
  const goalEdits=pendingGoal?.draft.kind==='goal'?goalLocalEdits(localText,pendingGoal.draft):
   activeGoal&&'goal' in activeGoal&&activeGoal.goal?goalLocalEdits(localText,activeGoal.goal):null;
  const opening=state&&!hasRoute&&!state.pending&&!state.failure&&!state.running&&!dependent&&!explicitGraph?(simpleGoalOpening(localText)??provedGoalOpening(localText)):null;
  const goalLocal:Intent|null=opening?{version:intentVersion,action:'goal',binding:{mode:'new'},parameters:opening,presentation:{format:'auto',detail:'normal'}}:goalEdits?{version:intentVersion,action:'goal',binding:pendingGoal?{mode:'answer',clarification:pendingGoal.handle,option:null}:{mode:'continue',conditions:'pin'},parameters:goalEdits,presentation:{format:'auto',detail:'normal'}}:null;
  const pendingComposition=!!pendingGoal||state?.pending?.draft.kind==='composed_report'&&!explicitNewCompositionTask(localText);
  const clarification=state&&!dependent?(localCalculatorClarification(localText,state)??localComposedLoanClarification(localText,state)??localComposedReadClarification(localText,state)):null;
  const scopedLocal=state&&!fresh&&!scenarioLocal&&!revisionTask&&!registryTask&&!pendingComposition&&!dependent&&!explicitGraph&&!state.pending&&!state.running&&!state.failure?localScopedSelectionIntent(localText):null;
  const composed=state&&!explicitCalculatorLocal&&!scopedLocal&&!fresh&&!scenarioLocal&&!revisionTask&&!pendingComposition&&(!dependent||explicitGraph)&&!clarification?
   proveLocalComposition(state,{...env,question:localText})??(additional?.readReport?
    proveIndependentReadComposition(state,{...env,question:localText})??
    (!additional.strong?proveSharedReadReport(state,{...env,question:localText}):null):null):null;
  if(extended&&extended.length>maxCompositionSections&&!hasRoute){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const code='TASK_COMPOSITION_LIMIT';const result:TurnResult={status:'unsupported',preparation:{status:'unsupported',code},replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  if(explicitGraph&&!composed&&!hasRoute&&!reviewableExplicitGraph(localText)){
   recordRoutingTime();await authorize();additional?.reviewDecision?.('local_grammar');
   const code='TASK_COMPOSITION_BINDING_UNSUPPORTED';const result:TurnResult={status:'unsupported',preparation:{status:'unsupported',code},replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  // A complete explicit budget scenario supplies all of its own financial
  // roles; do not let the broad goal detector discard it. Pending tasks,
  // saved model routes and explicit dependency/registry requests keep priority.
  const budgetLocal=explicitCalculatorLocal??(state&&!fresh&&!scenarioLocal&&!revisionTask&&!registryTask&&!dependent&&!explicitGraph&&!state.pending&&!state.running&&!state.failure?localNaturalBudgetScenario(localText):null);
  const directLocal=fresh?scenarioLocal:scenarioLocal??budgetLocal??goalLocal??scopedLocal??composed?.intent??clarification??(state&&!dependent?localLoanGroupIntent(localText,state):null)??(state&&!pendingComposition&&!dependent?localSourceIntent(localText,state,true)??localLedgerEvidenceIntent(localText)??localResultExplanation(localText,state)??localAnalysisIntent(localText,state,env.date)??localReportIntent({...env,question:localText},state)??localLoanIntent(localText,state)??localCalculatorIntent(localText,state)??scalarContextIntent(state,localText)??localChangeIntent(localText,state,env.catalog):null);
  const localProof=state&&!fresh&&!revisionTask&&!pendingComposition&&!dependent&&!directLocal?proveLocalTask(state,{...env,question:localText}):null;
  const priorLocal=correction&&'intent'in correction?correction.intent:refreshLocal??explicitCalculatorLocal??(fresh?freshLocal??undefined:scenarioLocal??(switchRequest?switchLocal??undefined:revisionTask?revisionLocal??undefined:savedObligations?.kind==='calculation'?savedObligations.intent:registryTask?undefined:(!pendingGoal&&!goalRequestSignal(localText)||goalLocal||budgetLocal||scopedLocal)?directLocal??localProof?.intent:undefined));
  if(roleScope?.status==='operands'&&namedOperation&&namedOperation!=='no_entity_operands'){
   const expected=resolveNamedReportFrame(namedOperation,env);
   if(!expected||!isDeepStrictEqual(priorLocal,expected)){
    await authorize();recordRoutingTime();
    return ask('TASK_READ_SCOPE_CONFLICT','Не удалось подтвердить выбранные записи для каждого раздела расчёта. Проверьте названия и типы записей.');
   }
  }
  // Never run an unverified local read that might have ignored explicitly identified names.
  const preferComplete=scoped?.complete&&!hasRoute&&(!priorLocal||priorLocal.action==='read')&&
    (scoped.ownMeasure||!!scoped.envelope||affirmed.length||priorLocal?.action==='read'||!freshCheckpoint.active&&!freshCheckpoint.history.length||!freshCheckpoint.pending&&/^(?:покажи|посчитай|выведи|расходы|доходы|траты)\s/iu.test(localText));
  const complete=preferComplete&&scoped?proveCompleteLedger(scoped,env,session.snapshot()):null;
  if(preferComplete&&!complete){await authorize();if(localOnly===null&&additional?.wantsAgent?.(undefined,false))throw new FinancialAgentHandoff(undefined,undefined,true,scoped?.envelope?'prior_scope_not_bound':'unclear_combination');return ask('TASK_READ_SCOPE_CONFLICT','Не удалось подтвердить все условия запроса одновременно. Проверьте период, область и границы суммы; более широкую выборку не считал.');}
  const specialized=scoped&&!scoped.complete&&!hasRoute?proveSpecializedLedger(scoped,env,session.snapshot()):null;
  const authoritative=specialized&&isDeepStrictEqual(priorLocal,specialized.source)?specialized:null;
  const local=complete&&scoped?scoped.intent:scoped&&!scoped.complete&&priorLocal?.action==='read'?authoritative?.intent:priorLocal;
  // Local execution needs an attested complete read, a full calculator/composition
  // grammar, or an exact reply to the current pending operation. A candidate
  // alone cannot close a mixed request. Incomplete scopes have NO read grant.
  const whole=!!local&&!!(complete||authoritative||composed||localProof?.proof||explicitCalculatorLocal||
   (local.action==='calculate'||local.action==='read')&&isDeepStrictEqual(local,proveLocalTask(session.snapshot(),env)?.intent)||
   local===refreshLocal||local===revisionLocal||local===switchLocal||local===clarification||
   local.action==='propose'||local.binding.mode==='answer'&&freshCheckpoint.pending);
  if(localOnly===null&&additional?.wantsAgent?.(local??undefined,whole)){
   throw new FinancialAgentHandoff(undefined,complete&&scoped?scoped.intent:authoritative?.intent,!!scoped&&!complete&&!authoritative);
  }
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
   complete&&scoped?{intent:scoped.intent,compiled:complete}:authoritative??(composed?{intent:composed.intent,compiled:composed.compiled}:localProof?{intent:localProof.intent,compiled:localProof.compiled}:undefined);
  let proof:ReturnType<typeof proveLocalTask>|undefined=state?localProof:undefined;
  const serverProof=()=>{if(specialized)return specialized.proof;if(proof===undefined)proof=proveLocalTask(session.snapshot(),env);return proof?.proof??null;};
  const normalize=(raw:unknown)=>{
   if(!raw||typeof raw!=='object'||!Object.hasOwn(raw,'action'))return raw;
   const normalized=restoreBareUnderstanding(raw,session.snapshot(),env,serverProof());
   if(!normalized)return raw;
   selectedPreparation={intent:normalized.reply.intent,compiled:normalized.compiled};
   additional?.diagnose?.('bare_intent_v1');
   return normalized.reply;
  };
  let policyReply=false,abstained=false,gap:Gap|null=null;
  let compactInterpretation=false,amountProof:Prepared|null=null;
  const checkedAmount=(v:unknown)=>{
   if(scoped){
    let verified;
    try{verified=bindLedgerRead(v,scoped,env,session.snapshot(),policyReply);}catch(e){throw new PreparationError(e instanceof Error&&e.message==='TASK_AMOUNT_LITERAL_REQUIRED'?e.message:'TASK_READ_SCOPE_CONFLICT');}
    if(verified&&!scoped.complete)v=verified;
    else if(verified){const c=compileTask(session.snapshot(),env,scoped.intent);if(c.preparation.status!=='ready'||c.preparation.task.kind!=='read')throw new PreparationError('TASK_READ_SCOPE_CONFLICT');
     amountProof=c.preparation.task;selectedPreparation={intent:scoped.intent,compiled:c};return verified;}
    // For this independently proved read an unrelated/malformed model never acquires
    // permission for a different action. Let non-financial/ambiguous replies abstain.
    if((scoped.complete||policyReply&&!verified)&&v&&typeof v==='object'&&'relevance' in v&&v.relevance==='financial')throw new PreparationError('TASK_READ_SCOPE_CONFLICT');
   }
   const attested=certifyStandaloneAmountRead(v,session.snapshot(),env);
   if(attested==='conflict')throw new PreparationError('TASK_AMOUNT_LITERAL_REQUIRED');
   amountProof=attested?.proof??null;
   if(attested?.changed)additional?.diagnose?.('source_amount_bound_v1');
   return attested?.value??v;
  };
  const normalizeReply=(raw:unknown,call:CompletionInput):{value:unknown;issue?:WireIssue}=>{
   raw=bindFreshScenarioReply(raw,call,env.question);
   policyReply=hasPromptPolicy(call);
   if(policyReply){
    const fixed=(call.input as {interpretation?:{responseContract?:string}}).interpretation?.responseContract;
    if(fixed){
     const rel=raw&&typeof raw==='object'&&'relevance' in raw?raw.relevance:null;
     // A provider's explicit refusal is not an executable response format. Preserve the
     // ordinary no-charge user clarification instead of sending it to a paid reviewer.
     const refusal=additional?.ordinaryAbstention===true&&isDeepStrictEqual(raw,{relevance:'ambiguous',intent:null});
     if(fixed==='ledger_delta'&&rel!=='ledger_delta'&&rel!=='clarify'&&!refusal||fixed==='full'&&rel==='ledger_delta')throw new PreparationError('TASK_READ_SCOPE_CONFLICT');
    }
    try{
     if(raw&&typeof raw==='object'&&'relevance' in raw&&raw.relevance==='ledger_delta'){
      const branches=(call.schema as {anyOf?:{properties?:{relevance?:{enum?:string[]}}}[]}).anyOf;
      if(!branches?.some(b=>b.properties?.relevance?.enum?.includes('ledger_delta')))throw Error('TASK_READ_SCOPE_CONFLICT');
      raw=normalizeDelta(raw,scoped?.locked??[],env.question);
     }
    }catch{throw new PreparationError('TASK_READ_SCOPE_CONFLICT');}
    try{gap=readGap(raw,env.question,scoped?.locked??[]);}catch{throw new PreparationError('TASK_CLARIFICATION_EVIDENCE_INVALID');}
    // The historical connected pilot explicitly verifies ambiguous/null with a
    // reviewer. Only the ordinary account runtime opts into the newer terminal
    // policy for this *unstructured* legacy envelope. A typed gap is disjoint.
    abstained=!!gap||additional?.ordinaryAbstention===true&&isDeepStrictEqual(raw,{relevance:'ambiguous',intent:null});
    if(abstained&&!gap){
     const unresolvedPeriod=fixed==='ledger_delta'&&!scoped?.locked.some(f=>f.field==='period')&&/(?<!\p{L})(?:за|в) (?:тот|этот) период(?!\p{L})/iu.exec(env.question)?.[0];
     gap=unresolvedPeriod?{field:'period',quote:unresolvedPeriod,known:[]}:{field:'task',quote:null,known:[]};
    }
    if(abstained)return {value:{relevance:'ambiguous',intent:null}};
   }
   compactInterpretation=call.protocol===compactUnderstandingProtocol;
   if(!compactInterpretation)return {value:checkedAmount(normalize(raw))};
   const result=normalizeUnderstandingWire(raw,env);
   for(const change of result.normalizations)additional?.diagnose?.(change);
   return {issue:result.issue,value:result.issue?null:checkedAmount(normalize(result.value))};
  };
  let policyGap:Gap|null=null;
  let interpretedBy:string|null=null;
  const recordRoute=async(reason:NextModelRoute['reason'])=>{
   if(performance.now()>=deadline)throw new AssistantError('ASSISTANT_TURN_DEADLINE');
   await authorize();
   if(performance.now()>=deadline)throw new AssistantError('ASSISTANT_TURN_DEADLINE');
   journal.receipt.route=reason==='weak_invalid_interpretation'||reason==='weak_truncation'||reason==='weak_semantic_contradiction'?{version:'cashneuro-next-model-route/5',reason}:reason==='invalid_review'?{version:'cashneuro-next-model-route/4',reason}:
    reason==='invalid_interpretation'?{version:'cashneuro-next-model-route/3',reason}:reason==='semantic_contradiction'?{version:'cashneuro-next-model-route/2',reason}:
    {version:'cashneuro-next-model-route/1',reason};
   await journal.persist();
  };
  const previousState=asksToCheckPreviousTotal(env.question)?state??session.snapshot():null;
  let prepared:Prepared|undefined,read:ReadExecution|undefined,report:ReadExecution[]|undefined,budgets:BudgetReadExecution|undefined,proposalDependencies:string[]|undefined,openExplanation:string|undefined;
  const specialDependencies=new Set<string>();
  const provider:Provider={async understand(input){
   const strong=additional?.strong;
   const weakReady=additional?.weakReady!==false;
    const repair=!strong&&weakReady&&additional?.weakRecovery===true;
   const candidates=additional?.entityNames&&ledgerContextSignal(env.question)?mentionedLedgerNames(env,await names()).filter(c=>!scoped?.locked.some(f=>f.field===c.field&&f.value===c.label)):[];
   const currentState=session.snapshot();
   const evidence=currentState.pending||currentState.running||currentState.failure?null:sharedReportEvidence(env.question,env.date);
   const proofOnly=!!evidence||!weakReady&&(!!serverProof()||!!proveIndependentReadComposition(currentState,env)||!!proveLocalComposition(currentState,env));
   const independentReport=evidence&&(evidence.keys.length>2||evidence.grouping!=='none');
   const freshBoundary=explicitNewCompositionTask(env.question);
   if(!weakReady&&!hasRoute&&(!strong||!proofOnly))throw new AssistantError('ASSISTANT_MODEL_UNAVAILABLE');
   if(strong&&(weakReady||proofOnly)&&(!input.context.pending||freshBoundary)&&!hasRoute&&dispatch==='allow'&&(!weakReady&&proofOnly||independentReport||!proofOnly&&requiresIndependentStrongInterpretation(input.question)))await recordRoute('complex_scope');
   if(!journal.receipt.route||journal.receipt.route.reason==='invalid_review'){
    const replayingReviewRecovery=journal.receipt.route?.reason==='invalid_review';
    const call=weakUnderstandingCall(input,journal.receipt.calls[0],repair,scoped?.hints,scoped?.locked,resumed,candidates);
    let weak;
    try{
     const chosen=weakModel();
     interpretedBy=chosen.bound.modelVersion;
     weak=await nextModelCall(chosen,journal,call,0,dispatch,false,deadline);
    }
    catch(error){
     if(replayingReviewRecovery||(!strong&&!repair)||input.context.pending&&!freshBoundary||dispatch!=='allow'||!weakReady&&!proofOnly)throw error;
     if(confirmedTruncation(journal.receipt.calls[0])&&mayRecoverInterpretation(session.snapshot(),env)){
      additional?.diagnose?.('confirmed_truncation');
      await recordRoute(repair?'weak_truncation':'confirmed_truncation');
     }else if(knownInvalidWire(journal.receipt.calls[0])&&mayRecoverInterpretation(session.snapshot(),env)){
      additional?.diagnose?.('invalid_wire');
      await recordRoute(repair?'weak_invalid_interpretation':'invalid_interpretation');
     }else throw error;
    }
    if(weak){
     const {value:normalized,issue}=normalizeReply(weak.value,call);
     if(abstained&&!journal.receipt.route&&journal.receipt.calls.length===1)return normalized;
     const snapshot=session.snapshot();
     const assessed=assessInterpretation(normalized,snapshot,env);
     const diagnostic=issue??assessed.detail??assessed.failure;
     if(diagnostic)additional?.diagnose?.(diagnostic);
     if(assessed.prepared&&!selectedPreparation)selectedPreparation=assessed.prepared;
     if(replayingReviewRecovery||(!strong&&!repair)||dispatch!=='allow'||journal.receipt.calls[1])return normalized;
     if(assessed.failure&&assessed.eligible)await recordRoute(repair?'weak_invalid_interpretation':'invalid_interpretation');
     else if((!repair||mayRecoverInterpretation(snapshot,env))&&contradictsIndependentProof(normalized,snapshot,env,serverProof(),compactInterpretation)){
      additional?.diagnose?.('semantic_contradiction');
      await recordRoute(repair?'weak_semantic_contradiction':'semantic_contradiction');
     }else return normalized;
    }
   }
   if(weakRecoveryRoute(journal.receipt)){
     if(!repair)throw new AssistantError('ASSISTANT_MODEL_CHANGED');
     const snapshot=session.snapshot(),first=journal.receipt.calls[0],reason=journal.receipt.route?.reason;
     if(!first||!mayRecoverInterpretation(snapshot,env))throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
     const original=weakUnderstandingCall(input,first,true,scoped?.hints,scoped?.locked,resumed,candidates);
     if(first.fingerprint!==nextCallFingerprint(original))throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
     if(reason==='weak_truncation'&&!confirmedTruncation(first))throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
     const firstReply=normalizeReply(first.value,original);
     const failed=reason==='weak_invalid_interpretation'&&!knownInvalidWire(first)?assessInterpretation(firstReply.value,snapshot,env):undefined;
     if(failed){
      if(!failed.failure||!failed.eligible)throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
     }
     if(reason==='weak_semantic_contradiction'&&!contradictsIndependentProof(firstReply.value,snapshot,env,serverProof(),compactInterpretation))
      throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
     // Reinterpret the original input. Never trust or forward the failed model output.
     const call={...original,prompt:original.prompt+(original.protocol===compactUnderstandingProtocol?weakRepairInstruction(reason,firstReply.issue??failed?.detail??failed?.failure):'\nПовторный независимый разбор: предыдущий ответ не прошёл проверку. Верни только полный допустимый JSON. Проверь каждое действие, период, условие, связи и точные цитаты. Не выдумывай недостающие данные; используй предусмотренное уточнение.')};
     selectedPreparation=undefined;
     const chosen=weakModel();interpretedBy=chosen.bound.modelVersion;
     const {value,issue}=normalizeReply((await nextModelCall(chosen,journal,call,1,dispatch,false,deadline)).value,call);
     const assessed=assessInterpretation(value,snapshot,env);
     const diagnostic=issue??assessed.detail??assessed.failure;
     if(diagnostic)additional?.diagnose?.(diagnostic,'retry');
     if(assessed.failure)throw new AssistantError('TASK_EVIDENCE_MISSING');
     if(assessed.prepared)selectedPreparation=assessed.prepared;
     return value;
    }
    if(!strong)throw new AssistantError('ASSISTANT_MODEL_CHANGED');
   // A saved recovery route must still describe the exact original
   // request. The failed slot is not replayed through nextModelCall here.
   const recovery=journal.receipt.route?.reason;
   if(recovery&&recovery!=='complex_scope'&&recovery!=='invalid_review'){
    const first=journal.receipt.calls[0];
    if(!first||first.fingerprint!==nextCallFingerprint(weakUnderstandingCall(input,first,false,scoped?.hints,scoped?.locked,resumed,candidates))&&first.fingerprint!==nextCallFingerprint(nextUnderstandingCall(input,first)))throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
    if(recovery==='confirmed_truncation'&&(!confirmedTruncation(first)||!mayRecoverInterpretation(session.snapshot(),env)))throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
   }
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
   const strongCall=strongPilotUnderstanding(input,journal.receipt.calls[index]);
   const strongValue=(await nextModelCall(selected,journal,strongCall,index,dispatch,false,deadline)).value;
   return checkedAmount(normalize(bindFreshScenarioReply(strongValue,strongCall,env.question)));
  }};
  const services:Services={
   current:()=>env,authorize,
   reusePreparation:(intent,_state,current)=>current.dataRevision===env.dataRevision&&current.accessRevision===env.accessRevision&&
     current.question===env.question&&isDeepStrictEqual(intent,selectedPreparation?.intent)?selectedPreparation?.compiled:undefined,
   observe:additional?.observe,
   review:async(input,reply,compiled)=>{
    // An authenticated, non-executing abstention needs no paid opinion. An
    // old/unknown receipt with a review already sent must finish that exact path.
    if(abstained&&reply.relevance==='ambiguous'&&reply.intent===null&&compiled===null&&!journal.receipt.route&&journal.receipt.calls.length===1){
     additional?.reviewDecision?.('server_proof');return true;
    }
    const verifyStarted=performance.now();
    const snapshot=session.snapshot();
    // A recovered interpretation must not switch into mutation or interface
    // actions even if a later reviewer would accept it.
    if((weakRecoveryRoute(journal.receipt)||['confirmed_truncation','invalid_interpretation','semantic_contradiction'].includes(journal.receipt.route?.reason??''))&&!recoveryResultAllowed(reply.intent,compiled))return false;
    if(journal.receipt.route?.reason==='invalid_interpretation'){
    const snapshot=session.snapshot(),first=journal.receipt.calls[0];
    const assessed=knownInvalidWire(first)?{failure:'invalid_wire' as const,eligible:mayRecoverInterpretation(snapshot,env)}:
     assessInterpretation(first?.value,snapshot,env);
    if(!assessed.failure||!assessed.eligible)throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
    additional?.diagnose?.(assessed.failure);
   }
   const index=understandingIndex(journal.receipt)===1?2:1;
    const existingReview=journal.receipt.calls[index];
    const recovering=journal.receipt.route?.reason==='invalid_review';
    const completeProof=serverProof()??amountProof;
    const verified=independentlyVerified(snapshot,env,compiled,completeProof,compactInterpretation||!!amountProof)||sharedReportVerified(snapshot,env,compiled)||independentlyVerifiedComposition(snapshot,env,compiled);
    additional?.observe?.('verify',performance.now()-verifyStarted);
    if(verified&&!existingReview){additional?.reviewDecision?.('server_proof');return true;}
    if(journal.receipt.route?.reason==='semantic_contradiction'||journal.receipt.route?.reason==='weak_semantic_contradiction'||additional?.weakReady===false)return false;
    if(!existingReview&&sharedReportEvidence(env.question,env.date)){
     additional?.diagnose?.('missing_evidence');return false;
    }
    if(additional?.ordinaryAbstention&&!existingReview&&!journal.receipt.route){
     const choice=conditionRoute(env.question,snapshot,reply,compiled);
     if(choice.kind==='proved'){additional.conditionProof?.(choice.rule);additional.reviewDecision?.('server_proof');return true;}
     if(choice.kind==='clarify'){policyGap={field:choice.field,quote:choice.quote,known:[]};additional.reviewDecision?.('server_proof');return false;}
     additional.reviewRisk?.(choice.reason);
    }
    additional?.reviewDecision?.('model_review');
    let accepted=false;
    try{
     accepted=await reviewNextUnderstanding(input,reply,snapshot,env,weakModel(),journal,dispatch,compiled,index,deadline,'ordinary',text=>{openExplanation=text;});
    }catch(error){
     const failed=journal.receipt.calls[index],initial=journal.receipt.calls[0];
     const malformedVerdict=error instanceof TypeError&&error.message==='NEXT_REVIEW_EVIDENCE_INVALID'&&
      failed?.state==='received'&&!!failed.usage;
     const malformedTransport=error instanceof AssistantError&&['ASSISTANT_MODEL_ERROR','ASSISTANT_RESPONSE_INVALID'].includes(error.code)&&knownInvalidReviewWire(failed);
     if(!malformedVerdict&&!malformedTransport)throw error;
     additional?.diagnose?.('review_invalid');
     if(verified){
      if(recovering)throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
      additional?.reviewDecision?.('server_proof');return true;
     }
     // No usable first verdict: an independently admitted model may
     // replace the review, never override a valid negative verdict.
     // Known contradictory proof, writes, ambiguity, pending state and
     // a previous strong interpretation cannot enter this route.
     const p=compiled?.preparation,provider=additional?.strong;
     if(!provider||index!==1||journal.receipt.route&&!recovering||
       (!recovering&&(dispatch!=='allow'||journal.receipt.calls.length!==2||performance.now()>=deadline))||
       completeProof||sharedReportEvidence(env.question,env.date)||snapshot.pending||snapshot.running||snapshot.failure||
       !(p?.status==='ready'&&['read','calculation','loan','read_report','composed_report'].includes(p.task.kind)&&reply.intent&&['read','calculate','report'].includes(reply.intent.action)||p?.status==='explanation'&&['purchase_analysis','aggregate_read','specialized_read','cohort_edit'].includes(p.subject.kind)&&reply.intent?.action==='explain'&&reply.intent.parameters.subject.kind===p.subject.kind)||
       initial?.state!=='received'||!initial.usage||failed?.usage?.modelVersion!==initial.usage.modelVersion){
      if(recovering)throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
      throw error;
     }
     const selected=provider();
     if(selected.bound.modelVersion===initial.usage.modelVersion)throw new AssistantError('ASSISTANT_MODEL_CHANGED');
     if(!recovering)await recordRoute('invalid_review');
     // Keep interpretedBy = the initial model. The new reviewer owns
     // slot 2 and its actual charge, not the executed interpretation.
     return reviewNextUnderstanding(input,reply,snapshot,env,selected,journal,dispatch,compiled,2,deadline,'strong_recovery');
    }
    if(recovering)throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
    if(accepted)return true;
    additional?.diagnose?.('review_reject');
    if(!verified)return false;
    additional?.reviewDecision?.('server_proof');return true;
   },
   tools:{guard:async task=>{await authorize();prepared=task;},read:async(query,task)=>{
    read=await readTool(query,task,interpretedBy);
    return read.answer.result!;
   },readSavings:(query,result)=>{
    const captured=prepared?.kind==='composed_report'?report?.find(entry=>entry.answer.query&&canonicalQuery(entry.answer.query)===canonicalQuery(query)&&isDeepStrictEqual(entry.answer.result,result)):read;
    if(!captured?.answer.query||canonicalQuery(captured.answer.query)!==canonicalQuery(query)||!isDeepStrictEqual(captured.answer.result,result))throw new TypeError('TASK_RESULT_KIND_MISMATCH');
    return savingsPlanSnapshot(captured.answer.analysis?.savings);
   },readReport:additional?.readReport?async (queries,goalBudget)=>{
    const entries=await additional.readReport!(queries,interpretedBy,goalBudget,prepared?.parent!=null);
    report=prepared?.kind==='composed_report'?entries.filter(keepCompositionRead):entries;
    return entries.map(entry=>entry.answer.result!);
   }:undefined,readGraph:additional?.readGraph?async run=>{report=[];return additional.readGraph!(run,interpretedBy,entry=>{if(keepCompositionRead(entry))report!.push(entry);},ids=>{for(const id of ids)specialDependencies.add(id);});}:undefined,budgets:additional?.budgets?async request=>{budgets=await additional.budgets!(request);return budgets.value;}:undefined,
    propose:additional?.propose?async (change,source)=>{
     const prepared=await additional.propose!(change,source);proposalDependencies=prepared.dependencyIds;
     return prepared.proposal;
    }:undefined,source:additional?.source,
   monthlyReport:additional?.monthlyReport?async (request,global)=>{const r=await additional.monthlyReport!(request,global);for(const id of r.dependencyIds)specialDependencies.add(id);return r.answer;}:undefined,
   savingsReview:additional?.savingsFollowup?async (request,prior)=>{const r=await additional.savingsFollowup!(request,prior);for(const id of r.dependencyIds)specialDependencies.add(id);return r;}:undefined},
  };
  const preExecutionState=session.snapshot();
  const execution=local?await session.runLocal(env,local,{...services,reviewLocal:async(_reply,compiled)=>{
   if(composed&&!isDeepStrictEqual(compiled,composed.compiled))return false;
   if(state&&local.action==='compare'&&provedSavedComparison(localText,state,local,compiled?.preparation.status==='ready'?compiled.preparation.task:null))additional?.conditionProof?.('saved_pair_metric_v1');
   if(freshLocal&&local===freshLocal&&local.action==='report'&&compiled?.preparation.status==='ready'&&compiled.preparation.task.kind==='composed_report'&&compiled.preparation.task.alternatives)additional?.conditionProof?.('fresh_operand_terms_v1');
   if(local.action==='goal'&&local.binding.mode==='new'&&opening&&provedGoalOpening(localText))additional?.conditionProof?.('source_goal_roles_v1');
   if(local.action==='calculate'&&local.binding.mode==='continue'&&local.parameters.edits.length&&compiled?.preparation.status==='ready')additional?.conditionProof?.('source_calculator_edits_v1');
   additional?.reviewDecision?.('local_grammar');return true;
  }}):await session.run(env,provider,services);
  const withheld=policyGap as Gap|null;
  const result:TurnResult=withheld&&execution.status==='failed'&&execution.code==='SEMANTIC_REVIEW_REJECTED'?
   {status:'ambiguous',code:'TASK_CLARIFICATION_REQUIRED',replayed:execution.replayed,understandingCalls:execution.understandingCalls,asOfRevision:execution.asOfRevision,historical:execution.historical}:execution;
  if(withheld){abstained=true;gap=withheld;}
  const savedGap=gap as Gap|null;
  if(result.status==='ambiguous'&&abstained&&savedGap&&!session.snapshot().pending&&!session.snapshot().running){
   await authorize();
   const known=[...(scoped?.locked??[]).map(({field,quote})=>({field,quote})),...savedGap.known];
   session.rememberSemanticGap({...savedGap,known,question:env.question,revision:env.dataRevision,access:env.accessRevision,global:env.global.revision,date:env.date,until:Date.now()+900000});
   return {result,localClarification:false,dependencyIds:[],answer:{registryVersion,mode:'clarification' as const,text:gapText(savedGap,env.question),clarificationDraft:{question:env.question,quote:savedGap.quote},notice:{kind:'clarification' as const,code:'TASK_CLARIFICATION_REQUIRED'}}};
  }
  if(result.status==='explanation'&&result.preparation.status==='explanation'){
   const subject=result.preparation.subject;
   if(subject.kind==='purchase_analysis'){
    if(!additional?.inspect)throw new TypeError('TASK_CONTEXT_INCOMPATIBLE');
    const context=resolvePurchaseContext(session.snapshot(),env,subject);
    const inspected=await additional.inspect({...context.request,scopeFilter:context.filter},null);
    await authorize();session.rememberPurchaseContext(context);
    return {result,answer:{registryVersion,mode:local?'deterministic' as const:'ai' as const,text:inspected.text},dependencyIds:inspected.dependencyIds};
   }
   if(subject.kind==='registry'){
    if(!additional?.registryRead)throw new TypeError('TASK_OBLIGATION_SELECTION_UNRESOLVED');
    const inspected=await additional.registryRead(resolveRegistryReadSubject(subject,env.question,env.date));await authorize();
    if(inspected.kind!=='information')throw new TypeError('NEXT_RESULT_INVALID');
    return {result,answer:{registryVersion,mode:inspected.clarification?'clarification' as const:'deterministic' as const,text:inspected.text},dependencyIds:inspected.dependencyIds};
   }
   if(subject.kind!=='concept'&&subject.kind!=='result'&&additional?.ledgerEvidence){
    const request=resolveLedgerEvidence(subject,env,preExecutionState);
    const inspected=await additional.ledgerEvidence(request);
    await authorize();
    if(request.kind==='scoped_selection'){
     if(request.mode==='cohort_refund_share')session.rememberScopedReadContext(newScopedReadContext(request,env));
     else if(subject.kind==='specialized_read'&&isContextualScopedRead(request)&&inspected.scopedContextAccepted)session.rememberScopedReadContext(newScopedReadContext(request,env));
    }
    return {result,answer:{registryVersion,mode:local?'deterministic' as const:'ai' as const,text:inspected.text},dependencyIds:inspected.dependencyIds};
   }
  }
  const pendingDraft=result.status==='waiting'?session.snapshot().pending?.draft:undefined;
  const pendingCalculator=pendingDraft?.kind==='calculation'?pendingDraft.calculator:undefined;
  const answer:Answer=openExplanation&&result.status==='explanation'?{registryVersion,mode:'ai',text:openExplanation}:presentNextResult(result,prepared,read?.answer,report?.map(entry=>entry.answer),env.question,pendingCalculator);
  if(previousState&&prepared?.kind==='read'&&result.status==='completed'&&result.outcome.kind==='read'){
   const previous=previousMerchantReport(prepared,previousState),metric=prepared.node.query.metric;
   const before=previous?.result.totals[metric],after=result.outcome.result.totals[metric];
   if(before!==undefined&&after!==undefined)answer.text+=' '+(before===after?'Итог совпадает с предыдущей сводкой.':'Итог отличается от сохранённой сводки.');
  }
  if(prepared?.kind==='read'&&result.status==='completed'&&result.outcome.kind==='read'){
   // An independently reviewed model may express the same replay as an
   // ordinary read with a pinned binding. Detect the executed semantics.
   const prior=refreshPrior??preExecutionState.history.find((t):t is ReadTask=>t.kind==='read'&&t.handle===prepared!.parent);
   if(prior&&canonicalQuery(prior.node.query)===canonicalQuery(prepared.node.query)&&(refreshLocal||prior.dataRevision!==env.dataRevision)){
    if(readRefreshRequest(localText)?.kind==='open_unresolved')answer.text='Откройте в операциях точную выборку неопределённых операций из предыдущего отчёта. Период и условия сохранены; другие операции не добавлены. '+answer.text;
    else answer.text=readRefreshSummary(prior,prepared.node.query,result.outcome.result)+answer.text+' '+
     (additional?.refreshEvidence?await additional.refreshEvidence(prior,read?.dependencyIds??[]):'Причина изменения по одному сравнению итогов не доказана.');
    await authorize();
   }
  }
  const sourceNotice=(source:import('../../../packages/analyzer/src/obligations.ts').RegistrySource)=>'Сценарий по сохранённым обязательствам: '+(source.selectedCount===undefined?'':source.selectedCount+' потоков; ')+(source.settlementMode==='actual'?'учтены подтверждённые фактические платежи; ':'')+(source.staleLinks?'Устаревшие связи не учтены: '+source.staleLinks+'. ':'')+'Реестр и банковские операции не изменены. ';
  let obligationDependencies:string[]|undefined;
  if(result.status==='completed'&&result.outcome.kind==='calculation'&&result.outcome.result.input.kind==='cashflow_calendar'){
   if(prepared?.kind==='calculation'&&prepared.obligationSource){
    obligationDependencies=prepared.obligationSource.dependencyIds;answer.text=sourceNotice(prepared.obligationSource)+answer.text;
   }else if(savedObligations?.kind==='calculation'){
    answer.text=savedObligations.text+' '+answer.text;obligationDependencies=savedObligations.dependencyIds;
    session.rememberObligationSource(env.requestId,{revision:env.dataRevision,dependencyIds:obligationDependencies});
   }
  }else if(result.status==='completed'&&result.outcome.kind==='composed_report'&&prepared?.kind==='composed_report'){
   const sources=prepared.sections.flatMap((s,i)=>(s.kind==='calculation'||s.kind==='bound_calculation')&&s.obligationSource&&result.outcome.kind==='composed_report'&&result.outcome.sections[i]?.kind!=='error'?[s.obligationSource]:[]);
   if(sources.length){obligationDependencies=sources.flatMap(s=>s.dependencyIds);answer.text=sources.map(sourceNotice).join('')+answer.text;}
  }
  if(result.status==='completed'&&prepared?.kind==='composed_report'&&prepared.revisionInfo){
   const info=prepared.revisionInfo;
   answer.text=(info.mode==='edit'?'Изменены условия разделов: '+info.edited.join(', ')+'. ':'Повторный расчёт составного отчёта. ')+(info.affected.length?'Затронутые разделы: '+info.affected.join(', ')+'. ':'')+(info.refreshed?'Использованы актуальные финансовые данные; все разделы проверены заново. ':'Остальные исходные условия сохранены; результаты проверены заново. ')+answer.text;
  }
  if(prepared)answer.presentation=prepared.presentation;
  if(local&&answer.mode==='ai')answer.mode='deterministic';
  const recordedUnderstands=journal.receipt.route&&journal.receipt.calls.filter(call=>call.phase==='understand').length;
  const unavailable=result.status==='completed'&&result.outcome.kind==='read_report'?new Set(result.outcome.unavailable?.map(entry=>entry.index)):undefined;
  if(result.status==='completed'&&result.outcome.kind==='composed_report')for(const section of result.outcome.sections)if(section.kind==='savings_review')for(const id of section.review.dependencyIds)specialDependencies.add(id);
   if(result.status==='completed'&&specialDependencies.size)obligationDependencies=[...new Set([...(obligationDependencies??[]),...specialDependencies])];
  return {result:local?result:recordedUnderstands&&!result.replayed?
   {...result,understandingCalls:recordedUnderstands}:result,answer,
   dependencyIds:obligationDependencies===undefined?(result.status==='completed'&&report?report.flatMap((entry,i)=>unavailable?.has(i+1)?[]:entry.dependencyIds??[]):read?.dependencyIds??budgets?.dependencyIds??proposalDependencies):[...new Set([...obligationDependencies,...(report?.flatMap(entry=>entry.dependencyIds??[])??[])])],
   localClarification:clarification!==null};
}
