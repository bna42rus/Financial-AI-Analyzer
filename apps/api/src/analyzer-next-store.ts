import {requireNewAnalyzerAllowance} from './customer-ai-budget.ts';
import {conversationPolicy,topicExcerpt} from '../../../packages/analyzer/src/agent/conversation-policy.ts';
import {readStagedExactWriter} from './analyzer-recognition-staging-exact-serving.ts';
import {financialPremiseClarificationVersion} from './analyzer-recognition-read-contract.ts';
import {contractOwner,contractPremiseReply} from './analyzer-recognition-contract-premise.ts';
import {isRecognitionMarketStage} from './analyzer-recognition-market-marker.ts';
import {isSpendableScenarioTitle,spendOwner} from './analyzer-recognition-spendable-basis.ts';
import {isStatedPairLane} from './analyzer-recognition-stated-profiles.ts';
import {recognitionRuleMatchPopulation,recognitionStructuredCataloguePreview,recognitionRelationProposalPreview,recognitionFixedProposalPreview,recognitionPreviewStep,recognitionProposalDraftOutput,recognitionProposalDraftPlaceholder,validRecognitionProposalPreviewScope} from './analyzer-recognition-read-contract.ts';
import {applicationOperationListProfile,isApplicationProtectedComparisonView,isRecognitionResultExplanationView,recognitionResultExplanationOwner,recognitionDepositCapitalizationChoice,recognitionLedgerOutputChoice,recognitionCoordinatedLedgerChoice,recognitionProtectedCategoryComparisonView,recognitionProtectedCategoryHistoryView,recognitionProtectedExpenseEntityComparisonView,recognitionUnifiedProtectedComparisonProfile,recognitionProtectedComparisonFreshTopic,readRecognitionLedgerRows} from './analyzer-recognition-read-contract.ts';
import {isApplicationOperationListExpected,ownedChoiceMarked,validOwnedChoiceExpected,allowedOwnedOperationListAnswer} from './analyzer-recognition-owned-choice.ts';
import type {RecognitionOwnedChoiceGrant,OwnedChoiceRecord,RecognitionOwnedChoiceParent} from './analyzer-recognition-owned-choice.ts';
import {hasLedgerRefresh,ledgerRefreshKeepsRecipe,ledgerRefreshSourceSpans} from './analyzer-recognition-ledger-refresh.ts';
import {isRecognitionGroupedPeriodEdit,recognitionGroupedPeriodEditAnswer,verifiesRecognitionGroupedPeriodEdit} from './analyzer-recognition-grouped-period-edit.ts';
import {hasLedgerMerchantRegroup,ledgerMerchantRegroupKeepsPopulation,ledgerMerchantRegroupSource} from './analyzer-recognition-ledger-regroup.ts';
import type {RecognitionMerchantPopulation} from './analyzer-recognition-ledger-regroup.ts';
import {purchaseAmountAdapterVersion,expenseCategoryAdapterVersion,recurringHistoryAdapterVersion} from './analyzer-recognition-read-contract.ts';
import {cancelInactiveRecognitionExpenseLoan,recognitionExpenseLoanFixtureScope,matchesRecognitionExpenseLoanFixture,recognitionExpenseLoanHasNoCommercialRows,
 recognitionExpenseFixtureVersion} from './analyzer-recognition-expense-loan-fixture.ts';
import {hasRecognitionHiddenExpensePercentage,isRecognitionExpenseCalculationVersion} from './analyzer-recognition-exact-expense-calculation.ts';
import type {RecognitionExpenseLoanFixture} from './analyzer-recognition-expense-loan-fixture.ts';
import type {bindRecognitionExpenseLoanSource} from './analyzer-recognition-expense-loan-source.ts';
import type {RecognitionExpenseLoanWindowReceipt} from './analyzer-recognition-expense-loan-window.ts';
import type {WireNormalization} from './analyzer-next-compact.ts';
/** Fenced request ownership across short transactions. Network work never
 * holds a connection from the shared pool. */
import {recognitionApplicationGoalBudgetEditView,recognitionApplicationGoalBudgetAdoptionView,recognitionApplicationGoalBudgetView,recognitionLoanPairComparisonView} from './analyzer-recognition-read-contract.ts';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import type {Pool,PoolClient} from 'pg';
import {object,uuid} from '../../../packages/finance-core/src/model.ts';
import {PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import type {TurnResult} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Answer,Quota} from '../../../packages/analyzer/src/types.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {globalSnapshot} from '../../../packages/analyzer/src/task-context.ts';
import {AssistantError,cleanAssistantQuestion,profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {preparePublishedRecognitionQuestion} from './analyzer-recognition-source-admission.ts';
import {sealNextSession,restoreNextSessionForStore,nextCheckpointVersion} from './analyzer-next-checkpoint.ts';
import {assistantWorkflowVersion} from './assistant-workflow.ts';
import type {AssistantJournal,CallReceipt,NextModelRoute,RunReceipt} from './assistant-workflow.ts';
import {checkedAssistantReceipt,checkedAgentReceipt} from './assistant-journal.ts';
import {agentSlot,parseAgentLimits,type AgentLimits} from '../../../packages/analyzer/src/agent/limits.ts';
import {advanceAgentSteps} from '../../../packages/analyzer/src/agent/progress.ts';
import {agentVersion} from '../../../packages/analyzer/src/agent/contracts.ts';
import {assistantCallStep,reserveAssistantCall,settleAssistantCall} from './assistant-db-accounting.ts';
import {nextReceiptPhases,strongDispatchIndex,understandingIndex,weakRecoveryRoute,validNextReceiptRoute} from './analyzer-next-routing.ts';
import {deepSeekStrongPilotProfile} from './benchmark-transport.ts';
import {recognitionHasNoCommercialRows} from './analyzer-recognition-commercial-guard.ts';
import {readSyntheticExactGrant,recognitionApplicationVersion,readRecognitionApplicationArchive,isRecognitionDeterministicRuntime,isSyntheticRecognitionCandidateRuntime,recognitionDeterministicRequestBinding,requireDeterministicRecognitionAccess}
 from './analyzer-recognition-deterministic-runtime.ts';
import type {RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {isRecognitionStagingApplicationRuntime,readRecognitionStagingApplicationOwner,readRecognitionStagingLedger,requireRecognitionStagingApplicationAccess,type RecognitionStagingApplicationRuntime} from './analyzer-recognition-staging-application-runtime.ts';
import {recognitionStagingNativeBinding,stageDialogueProtocol,bindRecognitionStagingDialogueGap,bindRecognitionStagingLedgerTotal} from './analyzer-recognition-staging-native.ts';
import {isAssistantProvider} from './analyzer-assistant-provider.ts';
import type {AssistantProvider,StrongNextProvider} from './analyzer-assistant-provider.ts';
import type {NextDiagnosticCode,NextReviewDecision} from './analyzer-next-turn.ts';
import type {NextReadCacheBasis} from './analyzer-next-read-cache.ts';
import type {DispatchBound} from '../../../packages/analyzer/src/cost.ts';
import {awaitDispatchAdmission,dispatchLimits,dispatchTransaction,assertDispatchTime} from './analyzer-dispatch-admission.ts';
import {prepareFinance} from './finance.ts';
import {nextPublicationSessionGuard} from './analyzer-next-session-latch.ts';
import {analyzerTaskContext} from './analyzer-task-store.ts';
import {analyzerCycle,analyzerQuota} from './analyzer.ts';
import {yandexCatalogWithNameEvidence} from './yandex-runtime.ts';
import {stableJSON} from './finance-history.ts';
import {HttpError} from './types.ts';
import type {RecognitionCertificate,RecognitionDispatch} from './analyzer-recognition-dispatch.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {recognitionWorkBudget,RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionFinalSlotBudget} from './analyzer-recognition-capacity.ts';
import type {RecognitionPendingCalculatorClarification,RecognitionCalculatorClarificationCompletion} from './analyzer-recognition-calculator-binding.ts';
import {decodeRecognitionSectionReportLabel,sectionReportLabelVersion} from './analyzer-recognition-section-report-label.ts';
import type {RecognitionSectionReportLabel} from './analyzer-recognition-section-report-label.ts';
import type {RecognitionSavedViewReceipt} from './analyzer-recognition-saved-view-receipt.ts';
import {isCashInspectionMode,isRecognitionSavingsEditVersion,recognitionLoanScheduleView,recognitionSavingsAdditionsEditVersion,
 recognitionSavingsEditTextLimit,recognitionSavingsTargetEditVersion,recognitionSectionChainEditVersion,recognitionSectionChainRestoreVersion}
 from './analyzer-recognition-read-contract.ts';
import type {RecognitionSavingsTargetEditAdmission} from './analyzer-recognition-savings-target-edit-admission.ts';
import type {SavedSavingsTargetEdit} from './analyzer-recognition-savings-target-edit-publication.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionCoordinatorPorts,RecognitionPlannedObligationC10} from './analyzer-recognition-turn.ts';
import type {SyntheticPlannedObligationCapability} from './analyzer-recognition-obligation-list-synthetic-capability.ts';
import {isRecognitionCheckpoint,isStrictCalculatorProtocol,isGoalConfirmationProtocol,clarificationFreshCalculatorVersion,clarificationCrossCalculatorVersion,isClarificationCalculatorOwner,validClarificationFreshCalculatorExpected,goalRateClarificationVersion,spendableIncomeClarificationVersion,goalNetIncomeClarificationVersion,loanRateCadenceClarificationVersion,nextStoreVersion,pgRevision,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope,savingsHorizonClarificationVersion} from './analyzer-recognition-read-contract.ts';
import type {Expected,RecognitionCheckpoint,RecognitionLedgerPeriodPair,RecognitionLedgerSumMetric} from './analyzer-recognition-read-contract.ts';

import {recognitionGoalAdvicePublicationVersion,recognitionGoalAdviceEditPublicationVersion,isGoalAdvicePublicationVersion,validGoalAdviceExpected,validGoalAdviceTransition} from './analyzer-recognition-read-contract.ts';
import type {GoalAdviceAdmission,GoalAdviceRecord} from './analyzer-recognition-goal-advice-c10.ts';
import type {RecognitionLoanTermsC10} from './analyzer-recognition-loan-terms-c10.ts';
import {hasExactRecognitionDepositEditScope,isRecognitionExactNativeEditVersion,isRecognitionLoanTermsVersion,loanTermsGapVersion,loanTwoConfirmationsVersion,recognitionDepositEditVersion,recognitionPercentageEditVersion,recognitionPercentageHistoryVersion} from './analyzer-recognition-read-contract.ts';
import {inspectProtectedLedgerViewStage,potentialProtectedLedgerView,protectedLedgerViewIsStandalone,protectedLedgerViewPlaceholder,recognitionProtectedLedgerDatabaseCurrent,permitsRecognitionProtectedLedgerProfile,validUnifiedRecognitionOrdinaryExpected,
 validUnifiedRecognitionProtectedFreshTopicExpected,validProtectedLedgerViewExpected} from './analyzer-recognition-protected-ledger-view.ts';
import type {PreparedProtectedLedgerView} from './analyzer-recognition-protected-ledger-view.ts';

export {nextStoreVersion,recognitionHasUnfilteredLedgerScope};

type NextRunResult=TurnResult|import('../../../packages/analyzer/src/agent/answer.ts').AgentTurnResult;
export type NextReply={id:string;answer:Answer;result:NextRunResult;quota:Quota};
export type NextTimings={version:'cashneuro-next-timings/2';understandMs:number;reviewMs:number;readMs:number;
 routeMs:number;prepareMs:number;verifyMs:number;executeMs:number;serverWallBeforeCommitMs:number;
 route:'server'|'primary'|'strong_direct'|'strong_escalated';routeReason?:NextModelRoute['reason'];reviewDecision:NextReviewDecision;conditionProof?:'source_goal_roles_v1'|'source_calculator_edits_v1'|'saved_pair_metric_v1'|'fresh_operand_terms_v1';reviewRisk?:import('./analyzer-condition-route.ts').ReviewRisk;
 readCache?:'hit'|'miss';firstFailure?:Exclude<NextDiagnosticCode,'bare_intent_v1'|WireNormalization>;retryFailure?:Exclude<NextDiagnosticCode,'bare_intent_v1'|WireNormalization>;normalization?:'bare_intent_v1';normalizations?:WireNormalization[];failureCode?:string;family?:string;
 calls:{phase:string;model:string;ms:number;bytes:number|null;reserved:boolean;contract?:string}[]};
export type NextExecution={memoryRecords?:import('../../../packages/analyzer/src/agent/scenario-record.ts').Recipe[];memoryOrder?:import('../../../packages/analyzer/src/agent/dialogue-memory.ts').VariantOrder;memoryCalculation?:import('../../../packages/analyzer/src/agent/dialogue-memory.ts').PlainCalculation;answer:Answer;result:NextRunResult;dependencyIds?:string[];timings?:NextTimings;agentTrace?:{windowBasis?:{asOf:string;from:string|null;through:string|null;otherConstraints:boolean};claimStats?:{accepted:number;rejected:number;serverAppended:number;format:string;review?:string[]};answerOrigin?:'model_partial'|'model'|'model_with_server_facts'|'server_conclusion'|'server_recovery'|'server_partial'|'clarification';pendingField?:string;reviewNotes?:{step:number;code:string;path:string}[];actionIssues?:{step:number;code:string;path:string;tool?:string}[];protocol:'cashneuro-agent/1';contextVersion:'agent-context/1'|'agent-context/2'|'agent-context/3';inputBasis?:{priorShownIncluded?:boolean;privateFactsDeclined?:boolean;privateWordsDeclined?:boolean;memoryPacking?:{step:number;wireBytes:number;total:number}[];memoryBytes?:number;scopeReason?:string;topic:'bound'|'candidate'|'none';topicSelected:boolean;optionalPlanBasis:boolean;personalReadsDeclined:boolean};promptSha256:string;tools:string[];modelCalls:number;toolActions:number;elapsedMs:number;nativeFacts?:{label:string;value:string;displayed?:true;unit:string;sourceKind:string;field?:string;coverage:string;parts?:import('../../../packages/analyzer/src/agent/facts.ts').AmountPart[]}[]}};
type NameSourceModule=typeof import('./analyzer-recognition-entity-source.ts');
type BindNames=NameSourceModule['bindRecognitionCatalogNames'];
type IssuedSource=ReturnType<NameSourceModule['issueRecognitionCatalogSource']>;
export type NextStoreContext={nativeAgentEvidence?:true;session:PrototypeSession;environment:Environment;calendar:{now:Date;timezone:string};journal:AssistantJournal;strong?:StrongNextProvider;
 /** Only stamped legacy claims may share deterministic read results between IDs. */
 readCacheBasis?:NextReadCacheBasis;
 // Optional recognition port is lazy: legacy turns do not pay for a second scan.
 readCanonicalNames(budget:Parameters<BindNames>[2]):Promise<ReturnType<BindNames>>;
 within<T>(action:(db:PoolClient)=>Promise<T>):Promise<T>};
const fail=(code:string):never=>{throw new HttpError(409,code);};
const maxStoredMessages=100;
// An old unstamped row can retain only its original unchanged-revision replay/claim
// when no message erasure has occurred since migration. This does not issue it
// an epoch, and is never sufficient for history or a continuation witness.
const canResumeErasure=(recorded:unknown,current:unknown)=>recorded===undefined?current==='0':typeof recorded==='string'&&recorded===current;
const integer=(value:unknown)=>{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0)fail('TASK_REVISION_INVALID');return value as number;};

type ScopedRehearsalModule=typeof import('./analyzer-recognition-scoped-concept-durable.ts');
 type ScopedRehearsalGrant=import('./analyzer-recognition-scoped-concept-durable.ts').RecognitionNativeScopedDurableGrant;
 type ScopedRehearsalWitness=import('./analyzer-recognition-scoped-concept-durable.ts').RecognitionDurableScopedConceptWitness;
 type ScopedPublicConceptGrant=import('./analyzer-recognition-scoped-public-concept.ts').RecognitionScopedPublicConceptGrant;
 type ScopedMonthlyCostModule=typeof import('./analyzer-synthetic-shared-monthly-cost.ts');
 type ScopedMonthlyCostGrant=Parameters<ScopedMonthlyCostModule['reserveWithSyntheticSharedMonthlyCost']>[1];
export type ScopedRehearsalObserver=(value:Readonly<{witness:ScopedRehearsalWitness;grant:ScopedPublicConceptGrant;source:RecognitionExtractionSource;basis:JsonObject;
 within:<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>}>)=>Promise<void>;

type StatedTurn=import('./analyzer-recognition-stated-application.ts').StatedTurn;
type RecognitionDispatchRuntime = Readonly<{
 certificate:RecognitionCertificate|null;credentials:unknown;fetcher?:typeof fetch;
 applicationSemantic?:RecognitionDeterministicRuntime;
 statedApplication?:{runtime:import('./analyzer-recognition-stated-application.ts').StatedApplicationRuntime;ticket:StatedTurn};
 scopedRehearsal?:Readonly<{grant:ScopedRehearsalGrant;observe:ScopedRehearsalObserver;monthlyCost?:ScopedMonthlyCostGrant}|
  {grant:ScopedRehearsalGrant;writeCompound:true;monthlyCost?:ScopedMonthlyCostGrant}>;
 /** Reader is always available. Only the isolated HTTP writer fixture may enable emission. */
 writeGoalAdvice?:true;
 writeGoalRateClarification?:true;
 writeGoalNetIncomeClarification?:true;
 writeFinancePremiseClarification?:true;
 writeSavingsHorizonClarification?:true;
 writeLoanRateCadenceClarification?:true;
 writeLoanTermsClarification?:true;
 writeProtectedLedgerViews?:true;
 writeCategoryComparisonView?:true;
 writeCategoryComparisonHistoryView?:true;
 writeExpenseEntityComparisonView?:true;
 writeUnifiedLedgerComparisonViews?:true;
 writeDepositCapitalizationEdit?:true;
 writePercentageBaseEdit?:true;
 allowFreshCalculatorTopic?:true;
 writeCashInspectionView?:true;
 writeLoanScheduleView?:true;
 writeDepositExplanationView?:true;
 writeOwnedChoiceClarification?:true;
 writeCoordinatedLedgerChoice?:true;
 writeGroupedLedgerPeriodEdit?:true;
 writeExplicitRelativeCivilComparison?:true;
 writeSectionChainEdit?:true;
 writeSectionChainRestore?:true;
 savingsTargetEditFixtureRequestId?:string;
 purchaseAmountFixture?:RecognitionExpenseLoanFixture;
 expenseCategoryFixture?:RecognitionExpenseLoanFixture;
 expenseLoanFixture?:RecognitionExpenseLoanFixture;
 plannedObligationFixtureRequestId?:string;
 plannedObligationFixture?:SyntheticPlannedObligationCapability;
 writePlannedObligationFixture?:true;
}>;

/** Source-proved C09 operations available on the explicitly composed local API.
 * The transport has no provider, fixture scope or credential. */
export const deterministicRecognitionOperations = Object.freeze({
 allowFreshCalculatorTopic:true,
 writeSavingsSchedule:true,
 writeDepositCapitalizationEdit:true,
 writePercentageBaseEdit:true,
 writeLoanTermsClarification:true,
 writeGoalAdvice:true,
 writeGoalRateClarification:true,
 writeGoalNetIncomeClarification:true,
 writeSavingsHorizonClarification:true,
 writeLoanRateCadenceClarification:true,
 writeCashInspectionView:true,
 writeLoanScheduleView:true,
 writeSectionChainEdit:true,
 writeSectionChainRestore:true,
} as const);
const deterministicRecognitionTransport = Object.freeze({
 certificate:null,credentials:undefined,...deterministicRecognitionOperations,writeFinancePremiseClarification:true,
} satisfies RecognitionDispatchRuntime);
const stagingDialogueTransport=Object.freeze({certificate:null,credentials:undefined,writeSavingsHorizonClarification:true,writeLoanRateCadenceClarification:true} satisfies RecognitionDispatchRuntime);
const stagingLedgerTransport=Object.freeze({certificate:null,credentials:undefined} satisfies RecognitionDispatchRuntime);
const stagingExactTransport=Object.freeze({certificate:null,credentials:undefined} satisfies RecognitionDispatchRuntime);
const stagingNativeTransport=Object.freeze({certificate:null,credentials:undefined} satisfies RecognitionDispatchRuntime);
type LedgerCalendarModule=typeof import('./analyzer-recognition-ledger-window.ts');
type ExactLedgerWindowRead=LedgerCalendarModule['readExactRecognitionCalendarWindow'];
type RecognitionLedgerWindows=import('./analyzer-recognition-ledger-window.ts').RecognitionLedgerWindows;
export type NextRecognitionStoreContext=Omit<NextStoreContext,'journal'|'strong'>&Readonly<{
 basis:Readonly<JsonObject>;
 /** Same authorized transaction/as-of as the ledger query; absent authority is not exact. */
 readExactLedgerCalendar?(
  db:Parameters<ExactLedgerWindowRead>[0],range:Parameters<ExactLedgerWindowRead>[2],
  dataset:Parameters<ExactLedgerWindowRead>[4],declared:Parameters<ExactLedgerWindowRead>[5],
 ):ReturnType<ExactLedgerWindowRead>;
 // In-process identity, not a serializable coordinator port payload.
 readRecognitionExtraction(budget:Parameters<BindNames>[2]):Promise<IssuedSource>;
 dispatchPrimary(quote:RecognitionDispatch):Promise<{value:string}>;
}>;
type NextExecute=(context:NextStoreContext,recognition?:Pick<NextRecognitionStoreContext,'basis'|'dispatchPrimary'|'readRecognitionExtraction'>)=>Promise<NextExecution>;
type NextAuthorize=(db:PoolClient)=>Promise<void>;
export type NextRecognitionStaged=Parameters<RecognitionCoordinatorPorts<never>['commit']>[1];
export type NextRecognitionPublicationReply={id:string;answer:Answer;quota:Quota;result:{
 version:typeof recognitionCheckpointVersion;status:'ok'|'partial'|'unavailable'|'planless';
 planDigest:string|null;replayed:boolean;asOfRevision:string;historical:boolean;understandingCalls:number;
}};
/** Exact prior ledger recipe metadata only, never a saved financial result
 * or a capability to bind a historical Ref. */
export type RecognitionLedgerHead=Readonly<{
 metric:RecognitionLedgerSumMetric;period:Readonly<{start:string;end:string}>;
 bankId?:import('./analyzer-recognition-read-contract.ts').RecognitionLedgerBank;
 merchantRegroup?:RecognitionMerchantPopulation;
 groupedDimension?:'category'|'merchant';
}>;
const issuedLedgerPairs=new WeakMap<RecognitionLedgerPeriodPair,RecognitionSourceFrame>();
export function isIssuedRecognitionLedgerPair(pair:RecognitionLedgerPeriodPair,frame:RecognitionSourceFrame){
 const f=issuedLedgerPairs.get(pair);
 return !!f&&f.requestId===frame.requestId&&f.sourceDigest===frame.sourceDigest&&f.basisDigest===frame.basisDigest;
}
const issuedLedgerHeads=new WeakMap<object,RecognitionSourceFrame>();
/** A persisted/copyable object is not continuation authority. This witness
 * is only usable within the same current extraction frame and guarded turn. */
export function isIssuedRecognitionLedgerHead(witness:unknown,frame:RecognitionSourceFrame):witness is RecognitionLedgerHead{
 if(!witness||typeof witness!=='object')return false;
 const issued=issuedLedgerHeads.get(witness);
 return !!issued&&issued.requestId===frame.requestId&&issued.sourceDigest===frame.sourceDigest&&issued.basisDigest===frame.basisDigest;
}
type QuarterRecipe=import('./analyzer-recognition-quarter-coverage.ts').QuarterRecipe;
const issuedQuarterHeads=new WeakMap<QuarterRecipe,RecognitionSourceFrame>();
export function isIssuedRecognitionQuarterHead(value:QuarterRecipe,frame:RecognitionSourceFrame){
 const f=issuedQuarterHeads.get(value);
 return !!f&&f.requestId===frame.requestId&&f.sourceDigest===frame.sourceDigest&&f.basisDigest===frame.basisDigest;
}
type CreditModeHead=import('./analyzer-recognition-loan-modes.ts').CreditModeHead;
const issuedCreditModeHeads=new WeakMap<object,RecognitionSourceFrame>();
export function isIssuedRecognitionCreditModeHead(witness:CreditModeHead,frame:RecognitionSourceFrame){
 const issued=issuedCreditModeHeads.get(witness);
 return !!issued&&issued.requestId===frame.requestId&&issued.sourceDigest===frame.sourceDigest&&issued.basisDigest===frame.basisDigest;
}
const issuedCalculatorContinuations=new WeakMap<object,RecognitionSourceFrame>();
export function isIssuedRecognitionCalculatorContinuation(value:unknown,frame:RecognitionSourceFrame):
 value is RecognitionCalculatorClarificationCompletion {
 if(!value||typeof value!=='object')return false;
 const issued=issuedCalculatorContinuations.get(value);
 return !!issued&&issued.requestId===frame.requestId&&issued.sourceDigest===frame.sourceDigest&&issued.basisDigest===frame.basisDigest;
}
type IndependentFreshCalculator=Readonly<{source:RecognitionExtractionSource;
 proof:Extract<ReturnType<typeof import('./analyzer-recognition-calculator-binding.ts')['bindRecognitionCalculatorNewTopic']>,{status:'proven'}>}>;
export type NextRecognitionPublicationContext=Omit<NextRecognitionStoreContext,'session'>&Readonly<{
 readonly independentFreshCalculator?:IndependentFreshCalculator;
 readonly goalAdvice?:GoalAdviceAdmission;
 readonly requiresSavedView:boolean;
 readonly readProtectedLedgerView?: (source:RecognitionExtractionSource,basis:JsonObject,budget:Parameters<BindNames>[2])=>Promise<PreparedProtectedLedgerView|null>;
 readonly loanTermsC10?:RecognitionLoanTermsC10;
 readonly ownedChoice?:RecognitionOwnedChoiceGrant;
 readonly depositEdit?:import('./analyzer-recognition-deposit-edit.ts').RecognitionDepositEdit|
  import('./analyzer-recognition-percentage-edit.ts').RecognitionPercentageEdit|
  import('./analyzer-recognition-percentage-history.ts').RecognitionHistoryDifference;
 readonly requiresSectionChainContinuation:boolean;
 readRecognitionSectionChainEdit(source:RecognitionExtractionSource,basis:JsonObject,budget:Parameters<BindNames>[2]):
  Promise<import('./analyzer-recognition-section-chain.ts').RecognitionSectionChain|null>;
 readonly recurringHistoryProof?:import('./analyzer-recognition-recurring-history-publication.ts').HistoricalRecurringAdmission;
 readonly expenseCategoryProof?:import('./analyzer-recognition-expense-category-publication.ts').ExpenseCategoryGrant;
 readonly purchaseAmountProof?:Readonly<{source:RecognitionExtractionSource;proof:import('./analyzer-recognition-purchase-amount.ts').RecognitionPurchaseAmountProof}>;
 readonly expenseLoanFixture?:Readonly<{source:RecognitionExtractionSource;proof:NonNullable<ReturnType<typeof bindRecognitionExpenseLoanSource>>;
  windows():RecognitionLedgerWindows}>;
 readonly savingsTargetEdit?:Readonly<{admission:RecognitionSavingsTargetEditAdmission;
  matchesNode(source:RecognitionExtractionSource,node:VerifiedRecognitionNode):boolean}>;
 readonly plannedObligationView?:RecognitionPlannedObligationC10<object>;
 readRecognitionSavedView(source:RecognitionExtractionSource,basis:JsonObject,budget:Parameters<BindNames>[2]):Promise<RecognitionSavedViewReceipt|null>;
 readRecognitionCalculatorContinuation():Promise<RecognitionCalculatorClarificationCompletion|null>;
 readonly requiresStrictCalculatorReply:boolean;
 /** Store-owned capacity permission, measured also when resuming an old lease. */
 readonly permitsGoalRateWriter?:boolean;
 readonly permitsGoalNetIncomeWriter?:boolean;
 readonly permitsFinancePremiseWriter?:boolean;
 readonly syntheticExactRefGrant?:import('./analyzer-recognition-deterministic-runtime.ts').SyntheticExactRefGrant;
 readonly permitsSavingsHorizonWriter:boolean;
 readonly permitsLoanRateCadenceWriter:boolean;
 readRecognitionLedgerHead():Promise<RecognitionLedgerHead|null>;
 readRecognitionLedgerPair?():Promise<RecognitionLedgerPeriodPair|null>;
 readRecognitionCreditModeHead():Promise<CreditModeHead|null>;
 readRecognitionQuarterHead?():Promise<QuarterRecipe|null>;
 commit(staged:NextRecognitionStaged,answer:Answer,dependencyIds:readonly string[],deadline:number,statementFileIds?:readonly string[],expenseLoanReceipt?:RecognitionExpenseLoanWindowReceipt):Promise<boolean>;
}>;
type PublicationExecute=(context:NextRecognitionPublicationContext)=>Promise<void>;
type PublishedResult={goalAdvice?:GoalAdviceRecord;proposalPreview?:import('./analyzer-recognition-proposal-output.ts').RecognitionPreviewRecord;ownedChoice?:OwnedChoiceRecord;reply:NextRecognitionPublicationReply;staged:NextRecognitionStaged;ledgerWindows?:RecognitionLedgerWindows;expenseLoanFixture?:RecognitionExpenseLoanWindowReceipt;savingsTargetEdit?:SavedSavingsTargetEdit;sectionReportLabel?:RecognitionSectionReportLabel};

export function runNextRequest(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,
 authorize:NextAuthorize,execute:(context:NextStoreContext)=>Promise<NextExecution>,agent?:AgentLimits):Promise<NextReply>{
 return runNextStore(pool,userId,value,provider,key,authorize,execute,undefined,undefined,undefined,undefined,agent);

}

/** Adapter for the recognition coordinator's storage/dispatch ports. Does not
 * select the public route or interpret historical checkpoints as new proof. */
export function runNextRecognitionRequest(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,
 authorize:NextAuthorize,transport:RecognitionDispatchRuntime,execute:(context:NextRecognitionStoreContext)=>Promise<NextExecution>):Promise<NextReply>{
 return runNextStore(pool,userId,value,provider,key,authorize,({session,environment,calendar,within,readCanonicalNames},recognition)=>{
  if(!recognition)fail('AI_CHAT_PROTOCOL_CHANGED');
  return execute({session,environment,calendar,within,readCanonicalNames,...recognition!});
 },transport);
}

/** The recognition coordinator runs against the admitted request, with no
 * PrototypeSession. Its commit port is the only result publication path. */
export function runNextRecognitionPublicationRequest(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,
 authorize:NextAuthorize,transport:RecognitionDispatchRuntime,execute:PublicationExecute):Promise<NextRecognitionPublicationReply>{
 return runNextStore(pool,userId,value,provider,key,authorize,undefined,transport,execute);
}

/** Purpose-bound local rehearsal. Never mounted by the server, never
 * publishes, and never enables a normal Recognition route. */
export async function runSyntheticScopedConceptDispatch(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,
 authorize:NextAuthorize,grant:ScopedRehearsalGrant,observe:ScopedRehearsalObserver,monthlyCost?:ScopedMonthlyCostGrant):Promise<void>{
 const request=object(value,['id','chatId','chatEpoch','generation','globalRevision','text']);
 const api=await import('./analyzer-recognition-scoped-concept-durable.ts');
 const scoped=api.readRecognitionNativeScopedDurableGrant(grant,pool,provider,userId,uuid(request.id));
 if(!scoped||!nextPublicationSessionGuard(authorize,userId))return fail('AI_CHAT_PROTOCOL_CHANGED');
 const cap=await import('./analyzer-synthetic-shared-monthly-cost.ts');
 if(monthlyCost!==undefined?!cap.matchesSyntheticSharedMonthlyCostGrant(monthlyCost,provider,pool,userId):
    cap.requiresSyntheticSharedMonthlyCost(provider,userId))return fail('AI_CHAT_PROTOCOL_CHANGED');
 // This placeholder is static and never a real credential. The only
 // transport is the grant-owned in-process scripted response (or refusal).
 try{
  await runNextStore(pool,userId,value,provider,key,authorize,undefined,{certificate:scoped.certificate,
   credentials:{apiKey:'synthetic-local-scoped-concept-no-credential'},fetcher:scoped.fetcher,
   scopedRehearsal:{grant,observe,...(monthlyCost!==undefined?{monthlyCost}:{})}},
   async()=>fail('ANALYZER_SCOPED_REHEARSAL_PUBLICATION_DENIED'));
 }catch(error){if(error instanceof HttpError&&error.code==='ANALYZER_SCOPED_REHEARSAL_COMPLETE')return;throw error;}
}

/** Separate signed writer purpose. This private entry is not installed
 * by an HTTP runtime. A D47 diagnostic request is never promoted. */
export async function runSyntheticScopedCompoundPublication(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,
 authorize:NextAuthorize,grant:ScopedRehearsalGrant):Promise<NextRecognitionPublicationReply>{
 const request=object(value,['id','chatId','chatEpoch','generation','globalRevision','text']);
 const api=await import('./analyzer-recognition-scoped-concept-durable.ts');
 const scoped=api.readRecognitionNativeScopedDurableGrant(grant,pool,provider,userId,uuid(request.id));
 if(!scoped||!nextPublicationSessionGuard(authorize,userId))return fail('AI_CHAT_PROTOCOL_CHANGED');
 return runNextStore(pool,userId,value,provider,key,authorize,undefined,{certificate:scoped.certificate,
  credentials:{apiKey:'synthetic-local-scoped-concept-no-credential'},fetcher:scoped.fetcher,scopedRehearsal:{grant,writeCompound:true}},
  async()=>fail('ANALYZER_SCOPED_REHEARSAL_PUBLICATION_DENIED'));
}

/** Separate local private writer. It cannot inherit the diagnostic's held
 * slot, execute a replay-only grant, or opt out of the shared native cap. */
export async function runSyntheticBudgetedScopedCompoundPublication(pool:Pool,userId:string,value:unknown,
 provider:AssistantProvider,key:Uint8Array,authorize:NextAuthorize,grant:ScopedRehearsalGrant,
 monthlyCost:ScopedMonthlyCostGrant):Promise<NextRecognitionPublicationReply>{
 const request=object(value,['id','chatId','chatEpoch','generation','globalRevision','text']);
 const [api,cap]=await Promise.all([import('./analyzer-recognition-scoped-concept-durable.ts'),
  import('./analyzer-synthetic-shared-monthly-cost.ts')]);
 const scoped=api.readRecognitionNativeScopedDurableGrant(grant,pool,provider,userId,uuid(request.id));
 if(!scoped||scoped.mode!=='allow'||!nextPublicationSessionGuard(authorize,userId)||
  !cap.isSyntheticBudgetedScopedCompoundCostGrant(monthlyCost,provider,pool,userId))return fail('AI_CHAT_PROTOCOL_CHANGED');
 return runNextStore(pool,userId,value,provider,key,authorize,undefined,{certificate:scoped.certificate,
  credentials:{apiKey:'synthetic-local-scoped-concept-no-credential'},fetcher:scoped.fetcher,scopedRehearsal:{grant,writeCompound:true,monthlyCost}},
  async()=>fail('ANALYZER_SCOPED_REHEARSAL_PUBLICATION_DENIED'));
}

/** Stock application writer, strictly offline: separate durable purpose and
 * actual SQL archive. An existing private rehearsal cannot be promoted. */
export async function runApplicationSemanticPublication(pool:Pool,userId:string,value:unknown,runtime:RecognitionDeterministicRuntime,
 key:Uint8Array,authorize:NextAuthorize):Promise<NextRecognitionPublicationReply>{
 const q=object(value,['id','chatId','chatEpoch','generation','globalRevision','text']),id=uuid(q.id);
 const api=await import('./analyzer-recognition-scoped-concept-durable.ts');
 const resource=(await import('./analyzer-recognition-application-semantic-runtime.ts')).applicationSemanticResource(runtime,pool,userId);
 const grant=resource&&api.issueApplicationScopedTurn(runtime,pool,userId,id,false);
 const t=resource&&grant&&api.readRecognitionNativeScopedDurableGrant(grant,pool,resource.provider,userId,id);
 if(!resource||!grant||!t||t.application!==runtime||!nextPublicationSessionGuard(authorize,userId))return fail('AI_CHAT_PROTOCOL_CHANGED');
 return runNextStore(pool,userId,value,resource.provider,key,authorize,undefined,{certificate:t.certificate,
  credentials:{apiKey:'local-offline-noncredential'},fetcher:t.fetcher,applicationSemantic:runtime,
  scopedRehearsal:{grant,writeCompound:true,monthlyCost:resource.monthly}},async()=>fail('AI_CHAT_PROTOCOL_CHANGED'));
}

export function runStagingNativeRecognitionPublicationRequest(pool:Pool,userId:string,value:unknown,runtime:RecognitionStagingApplicationRuntime,key:Uint8Array,
 authorize:NextAuthorize,execute:PublicationExecute,dialogue=false,ledger=false,exact=false):Promise<NextRecognitionPublicationReply>{
 return runNextStore(pool,userId,value,runtime,key,authorize,undefined,exact?stagingExactTransport:ledger?stagingLedgerTransport:dialogue?stagingDialogueTransport:stagingNativeTransport,execute);
}
export function runDeterministicRecognitionPublicationRequest(pool:Pool,userId:string,value:unknown,runtime:RecognitionDeterministicRuntime,key:Uint8Array,
 authorize:NextAuthorize,execute:PublicationExecute):Promise<NextRecognitionPublicationReply>{
 return runNextStore(pool,userId,value,runtime,key,authorize,undefined,deterministicRecognitionTransport,execute);
}

/** Explicit direct synthetic C10 proof; no subscriber, default route, HTTP
 * option, model or staging setting uses it. Scope MUST be a synthetic fixture. */
export async function runSyntheticRecurringHistoryPublication(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,
 authorize:NextAuthorize,fixture:RecognitionExpenseLoanFixture,before?:()=>Promise<void>,maxReplayAgeMs?:number):Promise<NextRecognitionPublicationReply>{
 if(!/^synthetic-recurrence-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(userId)||!isAssistantProvider(provider)||
   provider.pool!==pool||provider.environment!=='test'||!provider.policy.projectId.startsWith('test/'))
   return fail('AI_CHAT_PROTOCOL_CHANGED');
 const pinned=recognitionExpenseLoanFixtureScope(fixture);
 const cfg=(pool as Pool&{options?:{host?:string;database?:string;connectionString?:unknown;stream?:unknown;Client?:unknown}}).options;
 if(!pinned||cfg?.host!=='127.0.0.1'||!/^finance_security_test_[0-9a-f]{16}$/u.test(cfg.database??'')||
    cfg.connectionString!==undefined||cfg.stream!==undefined||cfg.Client!==undefined)return fail('AI_CHAT_PROTOCOL_CHANGED');
 // This direct test seam must not unwrap or downgrade a bound HTTP session.
 if(nextPublicationSessionGuard(authorize,userId))return fail('AI_CHAT_PROTOCOL_CHANGED');
 const originalAuthorize=authorize;
 authorize=async db=>{
  await originalAuthorize(db);
  const local=(await db.query("SELECT current_database() AS database, current_user AS role, host(inet_server_addr()) AS server, host(inet_client_addr()) AS client")).rows[0];
  if(local?.database!==cfg.database||local?.role!=='finance_api'||local.server!=='127.0.0.1'||local.client!=='127.0.0.1')
   return fail('AI_CHAT_PROTOCOL_CHANGED');
 };
 const {publishHistoricalRecurringFixture,recurringHistoryRetentionMs}=await import('./analyzer-recognition-recurring-history-publication.ts');
 // The direct fixture may shorten its replay window to exercise the exact
 // terminal PG clock. It cannot replace that clock or extend the normal cap.
 if(maxReplayAgeMs!==undefined&&(!Number.isSafeInteger(maxReplayAgeMs)||maxReplayAgeMs<1||maxReplayAgeMs>recurringHistoryRetentionMs))
  return fail('AI_CHAT_PROTOCOL_CHANGED');
 return runNextStore(pool,userId,value,provider,key,authorize,undefined,{certificate:null,credentials:undefined},context=>
  publishHistoricalRecurringFixture(context,before),pinned,maxReplayAgeMs);
}

function runNextStore(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,
 authorize:NextAuthorize,execute:NextExecute,transport?:RecognitionDispatchRuntime,publicationExecute?:undefined,recurringFixture?:undefined,recurringReplayMaxAgeMs?:undefined,agent?:AgentLimits):Promise<NextReply>;
function runNextStore(pool:Pool,userId:string,value:unknown,provider:AssistantProvider|RecognitionDeterministicRuntime|RecognitionStagingApplicationRuntime,key:Uint8Array,
 authorize:NextAuthorize,execute:undefined,transport:RecognitionDispatchRuntime,publicationExecute:PublicationExecute,recurringFixture?:RecognitionExpenseLoanFixture,recurringReplayMaxAgeMs?:number):Promise<NextRecognitionPublicationReply>;
async function runNextStore(pool:Pool,userId:string,value:unknown,authority:AssistantProvider|RecognitionDeterministicRuntime|RecognitionStagingApplicationRuntime,key:Uint8Array,
 authorize:NextAuthorize,execute:NextExecute|undefined,transport?:RecognitionDispatchRuntime,
 publicationExecute?:PublicationExecute,recurringFixture?:RecognitionExpenseLoanFixture,recurringReplayMaxAgeMs?:number,agent?:AgentLimits):Promise<NextReply|NextRecognitionPublicationReply>{
 const finalSession=nextPublicationSessionGuard(authorize,userId);
 const newAgent=agent?parseAgentLimits(agent):null;
 if(newAgent&&(!finalSession||transport||publicationExecute))throw new HttpError(403,'AGENT_SCOPE_DENIED');
 const provider=isAssistantProvider(authority)&&authority.pool===pool?authority:undefined;
 const deterministic=isRecognitionDeterministicRuntime(authority,pool)?authority:undefined;
 const stageNative=isRecognitionStagingApplicationRuntime(authority,pool)?authority:undefined;
 const stageDialogue=!!stageNative&&transport===stagingDialogueTransport;
 const stageLedger=!!stageNative&&transport===stagingLedgerTransport;
 const stageLedgerResource=stageLedger&&stageNative&&readRecognitionStagingLedger(stageNative,pool,userId);
 const stageExact=!!stageNative&&transport===stagingExactTransport;
 const exactResource=stageExact&&stageNative&&readStagedExactWriter(stageNative,pool,userId);
 const stageNativeBinding=stageExact?exactResource&&exactResource.binding:stageLedger?stageLedgerResource&&stageLedgerResource.binding:stageNative&&recognitionStagingNativeBinding(stageNative,pool,userId,stageDialogue);
 const checkExact=()=>!stageExact||!!exactResource&&!!stageNative&&readStagedExactWriter(stageNative,pool,userId)?.binding===exactResource.binding;
 const noModel=!!deterministic||!!stageNative;
 if(!provider&&(!publicationExecute||!(deterministic&&transport===deterministicRecognitionTransport||stageNative&&stageNativeBinding&&finalSession&&(transport===stagingNativeTransport||stageDialogue||stageLedger||stageExact))))throw new HttpError(503,'AI_UNAVAILABLE');
 const modelProvider=()=>provider??fail('ASSISTANT_CALL_LIMIT');
 const deterministicBinding=deterministic?recognitionDeterministicRequestBinding(deterministic):stageNativeBinding||undefined;
 const binding=deterministicBinding||provider!.binding;
 const b=object(value,['id','chatId','chatEpoch','generation','globalRevision','text']);
 const rawText=b.text;
 const body={id:uuid(b.id),chatId:uuid(b.chatId),chatEpoch:uuid(b.chatEpoch),generation:uuid(b.generation),globalRevision:integer(b.globalRevision),
  text:publicationExecute&&transport?await preparePublishedRecognitionQuestion(rawText):cleanAssistantQuestion(rawText)};
 if(!body.text)fail('EMPTY_QUERY');
 const recognitionOriginalPreserved=b.text===body.text;
 if(stageNative&&!recognitionOriginalPreserved)return fail('AI_CHAT_PROTOCOL_CHANGED');
 const scope={ownerId:userId,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation};
 const scopedApi:ScopedRehearsalModule|undefined=transport?.scopedRehearsal?await import('./analyzer-recognition-scoped-concept-durable.ts'):undefined;
 const scoped=transport?.scopedRehearsal&&provider?scopedApi?.readRecognitionNativeScopedDurableGrant(transport.scopedRehearsal.grant,pool,provider,userId,body.id):undefined;
 if(transport?.scopedRehearsal&&(!scoped||!finalSession||!publicationExecute||!recognitionOriginalPreserved||transport.certificate!==scoped.certificate||
    transport.fetcher!==scoped.fetcher||deterministic||recurringFixture))return fail('AI_CHAT_PROTOCOL_CHANGED');
 const branch=transport?.statedApplication,statedApi=branch&&await import('./analyzer-recognition-stated-application.ts');
 const stated=branch&&statedApi?.readStatedTurn(branch.ticket,branch.runtime,pool,userId,body.id);
 if(branch&&(!stated||!finalSession||!publicationExecute||!recognitionOriginalPreserved||recurringFixture||scoped||deterministic||!provider||
  stated.resource.provider!==provider||transport?.certificate!==stated.resource.certificate||transport.fetcher!==stated.fetcher||transport.applicationSemantic))return fail('AI_CHAT_PROTOCOL_CHANGED');
 const appModel=transport?.applicationSemantic;
 if(scoped?.application!==appModel)return fail('AI_CHAT_PROTOCOL_CHANGED');
 const appModule=appModel&&await import('./analyzer-recognition-application-semantic-runtime.ts');
 const modelResource=appModel&&appModule?.applicationSemanticResource(appModel,pool,userId);
 if(appModel&&(!modelResource||!scoped||!provider||provider!==modelResource.provider||!transport?.scopedRehearsal||
    !('writeCompound' in transport.scopedRehearsal)||transport.scopedRehearsal.monthlyCost!==modelResource.monthly))return fail('AI_CHAT_PROTOCOL_CHANGED');
 const scopedMonthlyCost=stated?.resource.monthly??(transport?.scopedRehearsal&&'monthlyCost' in transport.scopedRehearsal?
  transport.scopedRehearsal.monthlyCost:undefined);
 const monthlyApi=scopedMonthlyCost!==undefined?await import('./analyzer-synthetic-shared-monthly-cost.ts'):undefined;
 if(scopedMonthlyCost!==undefined&&(!monthlyApi||!scoped&&!stated||!provider||!finalSession||
   !monthlyApi.matchesSyntheticSharedMonthlyCostGrant(scopedMonthlyCost,provider,pool,userId)))
  return fail('AI_CHAT_PROTOCOL_CHANGED');
 const recognition=transport?{
  wire:await import('./analyzer-recognition-wire.ts'),dispatch:await import('./analyzer-recognition-dispatch.ts'),
  http:transport.certificate?await import('./assistant-transport.ts'):undefined,fetcher:transport.fetcher,credentials:transport.credentials,
  certificate:structuredClone(transport.certificate),
 }:null;
 // Compare exact authenticated payloads on replay without retaining
 // privacy-altering originals. Runtime/model spans address the same safe text.
 const publication=publicationExecute?await import('./analyzer-recognition-publication.ts'):undefined;
 const ledgerCalendar=publication?await import('./analyzer-recognition-ledger-window.ts'):undefined;
 const applicationArchive=readRecognitionApplicationArchive(deterministic,pool);
 const financePremiseWriter=!!(applicationArchive&&deterministic&&transport===deterministicRecognitionTransport&&transport.writeFinancePremiseClarification===true);
 if(deterministic?.version===recognitionApplicationVersion&&(!applicationArchive||!finalSession||!recognitionOriginalPreserved))return fail('AI_CHAT_PROTOCOL_CHANGED');
 const calendarTrust=modelResource?.archive??applicationArchive??(stageLedgerResource?stageLedgerResource.archive:undefined)??ledgerCalendar?.recognitionCalendarTrust(provider);
 const scopedWriter=!!scoped&&!!transport?.scopedRehearsal&&'writeCompound' in transport.scopedRehearsal;
 const scopedRecord=scopedWriter?await import('./analyzer-recognition-scoped-compound-publication-record.ts'):undefined;
 const scopedBudgetedWriter=scopedWriter&&scopedMonthlyCost!==undefined;
 if(scopedWriter&&!calendarTrust)return fail('DEPENDENCY_UNAVAILABLE');
 if(scopedBudgetedWriter&&(!monthlyApi||!provider||!finalSession||scoped.mode!=='allow'||
   !monthlyApi.isSyntheticBudgetedScopedCompoundCostGrant(scopedMonthlyCost,provider,pool,userId)))
  return fail('AI_CHAT_PROTOCOL_CHANGED');
 const readerModule=recognition?await import('./analyzer-recognition-publication-reader.ts'):undefined;
 const writesLoanTerms=!!publication&&transport?.writeLoanTermsClarification===true&&transport.certificate===null&&
  (!!deterministic||provider?.environment==='test'&&provider.policy.projectId.startsWith('test/'));
 const writesProtectedLedgerViews=!!publication&&!!finalSession&&transport?.certificate===null&&(!!applicationArchive||
  !deterministic&&transport.writeProtectedLedgerViews===true&&provider?.environment==='test'&&provider.policy.projectId.startsWith('test/'));
 const writesCategoryComparisonView=writesProtectedLedgerViews&&transport?.writeCategoryComparisonView===true&&
  recognitionOriginalPreserved&&!!calendarTrust;
 const writesCategoryComparisonHistoryView=writesProtectedLedgerViews&&transport?.writeCategoryComparisonHistoryView===true&&
  recognitionOriginalPreserved&&!!calendarTrust&&!writesCategoryComparisonView;
 const writesExpenseEntityComparisonView=writesProtectedLedgerViews&&transport?.writeExpenseEntityComparisonView===true&&
  recognitionOriginalPreserved&&!!calendarTrust&&!writesCategoryComparisonView&&!writesCategoryComparisonHistoryView;
 const writesUnifiedLedgerComparisonViews=writesProtectedLedgerViews&&(!!applicationArchive||transport?.writeUnifiedLedgerComparisonViews===true)&&
  recognitionOriginalPreserved&&!!calendarTrust&&!writesCategoryComparisonView&&!writesCategoryComparisonHistoryView&&!writesExpenseEntityComparisonView&&
  (!!applicationArchive||(await import('./analyzer-recognition-engine.ts')).isUnifiedRecognitionLedgerComparisonRuntime(transport))&&
  (await import('./analyzer-recognition-local-policy.ts')).matchesRecognitionLocalPool(pool);
 if(transport?.writeUnifiedLedgerComparisonViews&&!writesUnifiedLedgerComparisonViews)return fail('AI_CHAT_PROTOCOL_CHANGED');
 if(transport?.writeCategoryComparisonView&&!writesCategoryComparisonView)return fail('AI_CHAT_PROTOCOL_CHANGED');
 if(transport?.writeCategoryComparisonHistoryView&&!writesCategoryComparisonHistoryView)return fail('AI_CHAT_PROTOCOL_CHANGED');
 if(transport?.writeExpenseEntityComparisonView&&!writesExpenseEntityComparisonView)return fail('AI_CHAT_PROTOCOL_CHANGED');
 const permitsProtectedView=(expected:Expected)=>writesProtectedLedgerViews&&validProtectedLedgerViewExpected(expected)&&
  (!applicationArchive||isApplicationProtectedComparisonView(expected.protectedLedgerView))&&
  permitsRecognitionProtectedLedgerProfile(expected.protectedLedgerView,expected,writesUnifiedLedgerComparisonViews,
   writesCategoryComparisonView,writesCategoryComparisonHistoryView,writesExpenseEntityComparisonView,!!applicationArchive);
 const writesDepositEdit=!!publication&&transport?.writeDepositCapitalizationEdit===true&&transport.certificate===null&&
  (!!deterministic||provider?.environment==='test'&&provider.policy.projectId.startsWith('test/'));
 const writesPercentageEdit=!!publication&&transport?.writePercentageBaseEdit===true&&transport.certificate===null&&
  (!!deterministic||provider?.environment==='test'&&provider.policy.projectId.startsWith('test/'));
 const writesOwnedChoice=!!publication&&transport?.writeOwnedChoiceClarification===true&&transport.certificate===null&&
  provider?.environment==='test'&&provider.policy.projectId.startsWith('test/')&&!!finalSession;
 const writesCoordinatedLedgerChoice=writesOwnedChoice&&transport?.writeCoordinatedLedgerChoice===true&&!deterministic&&
  !writesProtectedLedgerViews&&recognitionOriginalPreserved;
 if(transport?.writeCoordinatedLedgerChoice&&!writesCoordinatedLedgerChoice)return fail('AI_CHAT_PROTOCOL_CHANGED');
 const writesApplicationList=!!applicationArchive&&!!finalSession&&!!publication&&recognitionOriginalPreserved&&transport?.certificate===null;
 const permitsOwnedChoice=(expected:Expected)=>validOwnedChoiceExpected(expected)&&(Object.hasOwn(expected,'applicationOperationList')?
  writesApplicationList&&isApplicationOperationListExpected(expected):writesOwnedChoice&&
  (expected.ownedChoiceVersion===recognitionCoordinatedLedgerChoice)===writesCoordinatedLedgerChoice);
 const writesGroupedPeriodEdit=!!publication&&transport?.writeGroupedLedgerPeriodEdit===true&&transport.certificate===null&&
  provider?.environment==='test'&&provider.policy.projectId.startsWith('test/')&&!!finalSession;
 const ownedChoiceApi=writesOwnedChoice||writesApplicationList?await import('./analyzer-recognition-owned-choice.ts'):undefined;
 const writesExplicitRelativeCivil=!deterministic&&provider?.environment==='test'&&
  transport?.writeExplicitRelativeCivilComparison===true&&transport.certificate===null;
 // Proposal preparation is a local C10 view only. It never uses the finance action/commit service.
 const canDraft=!!publication&&!!finalSession&&recognitionOriginalPreserved&&transport?.certificate===null&&!!calendarTrust&&
  !scoped&&!stated&&!recurringFixture&&!writesCoordinatedLedgerChoice&&(!!applicationArchive||writesOwnedChoice);
 const previewApi=canDraft&&body.text.length<=2400?await import('./analyzer-recognition-proposal-output.ts'):undefined;
 const previewOperand=previewApi?await import('./analyzer-recognition-proposal-operand.ts'):undefined;
 const catalogProof=previewApi?await import('./analyzer-recognition-proposal-catalog.ts'):undefined;
 const catalogDraft=catalogProof?.explicitRecognitionCatalogueChange(body.text),structuredCatalogue=applicationArchive?catalogProof?.recognitionStandaloneCatalogueCandidate(body.text):undefined;
 const fixedProof=previewApi?await import('./analyzer-recognition-selected-proposal.ts'):undefined;
 const fixedDraft=fixedProof?.explicitRecognitionFixedProposal(body.text),relationDraft=fixedDraft&&fixedProof?.selectedProposalRelation(fixedDraft);
 const wantsDraft=!!fixedDraft||!!catalogDraft||!!structuredCatalogue||!!previewOperand?.explicitRecognitionSelectionAssignment(body.text);
 const reader=readerModule?.recognitionPublicationReader(scope,key,calendarTrust,transport?.expenseLoanFixture,transport?.purchaseAmountFixture,noModel,writesLoanTerms,writesDepositEdit,transport?.expenseCategoryFixture,recurringFixture,writesPercentageEdit,deterministicBinding||undefined,writesOwnedChoice,writesGroupedPeriodEdit,writesExplicitRelativeCivil,writesProtectedLedgerViews,writesCoordinatedLedgerChoice,writesCategoryComparisonView,writesCategoryComparisonHistoryView,writesExpenseEntityComparisonView,writesUnifiedLedgerComparisonViews,stated?.resource);
 const depositModule=writesDepositEdit&&body.text.length<=96?
  await import('./analyzer-recognition-deposit-edit.ts'):undefined;
 // Conservative cheap filter before loading the separate C04 interpreter.
 const percentageModule=writesPercentageEdit&&body.text.length<=140&&body.text.includes('%')?
  await import('./analyzer-recognition-percentage-edit.ts'):undefined;
 const historyModule=writesPercentageEdit&&body.text.length<=140&&/результата/iu.test(body.text)?
  await import('./analyzer-recognition-percentage-history.ts'):undefined;
 const selectedExactEditVersion=historyModule?.potentialRecognitionPercentageHistory(body.text)?recognitionPercentageHistoryVersion:
  percentageModule?.potentialRecognitionPercentageEdit(body.text)?recognitionPercentageEditVersion:
  depositModule?.potentialRecognitionDepositEdit(body.text)?recognitionDepositEditVersion:undefined;
 const selectedDepositEdit=selectedExactEditVersion!==undefined;
 const exactEditProofLive=(proof:NonNullable<NextRecognitionPublicationContext['depositEdit']>,source:RecognitionExtractionSource)=>
  proof.mode==='percentage_history_difference'?historyModule?.recognitionPercentageHistoryLive(proof,source):
  proof.mode==='percentage_base_edit'?percentageModule?.recognitionPercentageEditLive(proof,source):depositModule?.recognitionDepositEditLive(proof,source);
 const selectedPlanned=!!publication&&transport?.plannedObligationFixtureRequestId===body.id;
 const writesApplicationSavingsEdit=!!applicationArchive&&!!finalSession&&transport?.certificate===null&&recognitionOriginalPreserved;
 const applicationEdit=writesApplicationSavingsEdit&&body.text.length<=recognitionSavingsEditTextLimit(recognitionSavingsAdditionsEditVersion)?
  (await import('./analyzer-recognition-savings-target-edit.ts')).recognitionSavingsEditVersionForText(body.text):undefined;
 let selectedEditVersion=applicationEdit??(!!publication&&provider?.environment==='test'&&transport?.certificate===null&&
  transport.savingsTargetEditFixtureRequestId===body.id?recognitionSavingsTargetEditVersion:undefined);
 let selectedEdit=selectedEditVersion!==undefined;
 let editLane=selectedEdit?
  (await import('./analyzer-recognition-savings-target-edit-admission.ts')).recognitionSavingsTargetEditAdmission(
   scope,key,applicationEdit?reader:undefined):undefined;
 // A text-only savings edit signal is not a subject grant. The common
 // current-goal editor takes precedence only after its exact signed head
 // selects that lane, or on a stamped exact /2 retry. Preserve old isolated
 // and ordinary calculator edits for every other subject.
 const overlappingGoalAdviceEdit=!!applicationEdit&&transport?.writeGoalAdvice===true&&transport?.savingsTargetEditFixtureRequestId!==body.id&&
  (await import('./analyzer-recognition-goal-multi-draft.ts')).potentialRecognitionGoalAdviceEdit(body.text);
 const releaseLegacyEditForGoalAdvice=()=>{selectedEditVersion=undefined;selectedEdit=false;editLane=undefined;};
 let editAdmission:RecognitionSavingsTargetEditAdmission|undefined;
 const plannedBridge=selectedPlanned?await import('./analyzer-recognition-obligation-list-bridge.ts'):undefined;
 const fixture=selectedPlanned?await import('./analyzer-recognition-obligation-list-synthetic-capability.ts'):undefined;
 const canReadPlanned=async(db:PoolClient,head?:RecognitionCheckpoint)=>!!readerModule?.recognitionPlannedObligationPublicationReady()&&
  !!fixture&&await fixture.verifySyntheticPlannedObligationCapability(transport?.plannedObligationFixture,pool,db,scope,body.id,head);
 const retainedPlannedRequest=async(db:PoolClient)=>readerModule?.recognitionPlannedObligationPublicationReady()?
  (await import('./analyzer-recognition-obligation-list-synthetic-capability.ts')).activeSyntheticPlannedObligationRequest(pool,db,scope):null;
 const cashViews=publicationExecute?await import('./analyzer-recognition-saved-view-receipt.ts'):undefined;
 const statements=publicationExecute?await import('./analyzer-recognition-statement-dependencies.ts'):undefined;
 const coordinator=publicationExecute?await import('./analyzer-recognition-turn.ts'):undefined;
 const displayPolicy=publicationExecute?await import('./analyzer-recognition-display-policy.ts'):undefined;
 const hashSource=()=>createHash('sha256').update(JSON.stringify(body.text)).digest('hex');
 const recurring=recurringFixture?await import('./analyzer-recognition-recurring-history.ts'):undefined;
 const recurringPublication=recurringFixture?await import('./analyzer-recognition-recurring-history-publication.ts'):undefined;
 if(recurringFixture&&(!publication||!matchesRecognitionExpenseLoanFixture(recurringFixture,scope,body.id,hashSource())))
  return fail('AI_REQUEST_CHANGED');
 let recurringAdmission:NextRecognitionPublicationContext['recurringHistoryProof'];
 const selectedAmount=transport?.purchaseAmountFixture?.requestId===body.id;
 if(selectedAmount&&(!publication||provider?.environment!=='test'||!provider.policy.projectId.startsWith('test/')||
  transport?.certificate!==null||!matchesRecognitionExpenseLoanFixture(transport.purchaseAmountFixture,scope,body.id,hashSource())))
  return fail('AI_REQUEST_CHANGED');
 let amountAdmission:NextRecognitionPublicationContext['purchaseAmountProof'];
 const selectedCategory=transport?.expenseCategoryFixture?.requestId===body.id;
 if(selectedCategory&&(!publication||provider?.environment!=='test'||!provider.policy.projectId.startsWith('test/')||
  transport?.certificate!==null||!matchesRecognitionExpenseLoanFixture(transport.expenseCategoryFixture,scope,body.id,hashSource())))
  return fail('AI_REQUEST_CHANGED');
 let categoryAdmission:NextRecognitionPublicationContext['expenseCategoryProof'];

 const selectedExpense=transport?.expenseLoanFixture?.requestId===body.id;
 const selectedExpenseVersion=selectedExpense?recognitionExpenseFixtureVersion(transport?.expenseLoanFixture):undefined;
 if(selectedExpense&&(!publication||!calendarTrust||provider?.environment!=='test'||!provider.policy.projectId.startsWith('test/')||
  transport?.certificate!==null||!matchesRecognitionExpenseLoanFixture(transport?.expenseLoanFixture,scope,body.id,hashSource())))
  return fail('AI_REQUEST_CHANGED');
 let expenseAdmission:Readonly<{source:RecognitionExtractionSource;proof:NonNullable<ReturnType<typeof bindRecognitionExpenseLoanSource>>}>|undefined;

 type AdmissionSource=Readonly<{frame:RecognitionSourceFrame;issued:IssuedSource;
  catalogSource:Awaited<ReturnType<typeof yandexCatalogWithNameEvidence>>;completion?:RecognitionCalculatorClarificationCompletion}>;
 let admissionSource:AdmissionSource|undefined;
 let independentFreshCalculator:IndependentFreshCalculator|undefined;
 let goalAdvice:GoalAdviceAdmission|undefined;
 let revokeGoalAdviceParents:(()=>void)|undefined;
 let depositEdit:NextRecognitionPublicationContext['depositEdit'];
 let plannedAdmission:Awaited<ReturnType<typeof import('./analyzer-recognition-obligation-list-bridge.ts')['prepareRecognitionPlannedObligationViewLocked']>>;
 let issuedCalculatorContinuation:RecognitionCalculatorClarificationCompletion|undefined;
 const extractCalculatorAtAdmission=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},
  anchorExact:string,periodExact:string,finalSlot=false,
  retained?:Readonly<{catalogSource:AdmissionSource['catalogSource'];budget:ReturnType<typeof recognitionWorkBudget>}>)=>{
  // Only the active scalar reply and the rare /2 admission-cap check need
  // extraction here. All normal turns retain lazy source issuance.
  const sourceModule=await import('./analyzer-recognition-entity-source.ts');
  const basis=reader!.recognitionBasis({request,expected,input,anchorExact,periodExact},true);
  const frame=Object.freeze({requestId:body.id,sourceDigest:hashSource(),basisDigest:recognition!.wire.recognitionDigest(basis)});
  const started=performance.now();
  const catalogSource=retained?.catalogSource??await yandexCatalogWithNameEvidence(db,userId);
  const allowance=retained?.budget??recognitionWorkBudget((finalSlot?performance.now():started)+5000,()=>performance.now());
  const capacity=finalSlot?recognitionFinalSlotBudget(allowance):undefined;
  const budget=capacity?.budget??allowance;
  const issued=Object.freeze(sourceModule.issueRecognitionCatalogSource(frame,body.text,catalogSource,budget));
  if(issued.status==='issued'){
   const extraction=await import('./analyzer-recognition-extraction-source.ts');
   revokeIssuedHandle=()=>extraction.retireRecognitionExtractionSource(issued.source);
  }
  return {frame,issued,catalogSource,basis,budget,capacity};
 };
 const prepareGoalAdviceAdmission=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string,
  previous?:NonNullable<Awaited<ReturnType<NonNullable<typeof reader>['readPublicationHead']>>>|null)=>{
  if(!applicationArchive||!deterministic||!publication||!finalSession||transport?.writeGoalAdvice!==true||!validGoalAdviceExpected(expected)||
   !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  if(a.issued.status!=='issued')return fail('ANALYZER_SOURCE_TEXT_UNAVAILABLE');
  const source=a.issued.source,api=await import('./analyzer-recognition-goal-multi-draft.ts'),c10=await import('./analyzer-recognition-goal-advice-c10.ts');
  let draft:NonNullable<ReturnType<typeof api.proveRecognitionGoalAdviceDraft>>|null;
  let parent:GoalAdviceAdmission['parent'];const edit=expected.goalAdviceTransition==='edit';
  if(expected.goalAdviceTargetDigest){
   if(!previous||!previous.stored.goalAdvice?.draft||!validGoalAdviceTransition(expected,previous.expected,!!previous.stored.goalAdvice.draft.missing.length)||
    previous.checkpoint.head!==expected.checkpointHead||previous.checkpoint.mac!==expected.checkpointMac||
    previous.expected.erasureRevision!==expected.erasureRevision||previous.expected.accessRevision!==expected.accessRevision||previous.expected.dataRevision!==expected.dataRevision||
    previous.expected.timezone!==expected.timezone||!isDeepStrictEqual(previous.inputGlobal,input.global)||
    expected.goalAdviceTargetDigest!==recognition!.wire.recognitionDigest(previous.stored.goalAdvice.draft))return fail('AI_STATE_CHANGED');
   if(!edit)await requireNetIncomeWindow(db,previous.recordedBasis);
   revokeGoalAdviceParents?.();const before=await reader!.reopenGoalAdvice(db,previous,a.budget);if(!before)return fail('AI_STATE_CHANGED');
   revokeGoalAdviceParents=before.retire;
   draft=edit?api.proposeRecognitionGoalAdviceEdit(before.draft,source,a.basis,a.budget):api.proposeRecognitionGoalAdviceReply(before.draft,source,a.basis,a.budget);
   if(!draft)return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
   parent={checkpoint:previous.checkpoint,digest:expected.goalAdviceTargetDigest};
  }else{
   if(previous)return fail('AI_STATE_CHANGED');
   draft=api.proveRecognitionGoalAdviceDraft(source,a.basis,a.budget);
   if(!draft){revokeIssuedHandle?.();revokeIssuedHandle=undefined;return false;}
  }
  if(!c10.goalAdviceTarget(draft,a.budget))return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
  if(draft.missing.length){
   if(await messageCount(db)>=maxStoredMessages-1)return fail('MESSAGE_LIMIT');
   if(!parent||edit)await requireNetIncomeWindow(db,a.basis);
  }
  if(!isGoalAdvicePublicationVersion(expected.goalAdviceVersion))return fail('AI_CHAT_PROTOCOL_CHANGED');
  goalAdvice={source,record:c10.goalAdviceRecord(draft,expected.goalAdviceVersion),...(parent?{parent}:{})};admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};return true;
 };
 const freshClarificationParent=(previous:NonNullable<Awaited<ReturnType<NonNullable<typeof reader>['readPublicationHead']>>>)=>
  reader!.calculatorGapFromPublication(previous)?.pending.owner??(reader!.loanTermsParent(previous)?'loan':isGoalAdvicePublicationVersion(previous.expected.goalAdviceVersion)&&previous.stored.goalAdvice?.draft.missing.length?'goal_budget_gap':null);
 const prepareFreshAfterClarification=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string,
  previous:NonNullable<Awaited<ReturnType<NonNullable<typeof reader>['readPublicationHead']>>>,admitted?:Readonly<{a:Awaited<ReturnType<typeof extractCalculatorAtAdmission>>;proof:IndependentFreshCalculator['proof']}>)=>{
  if(!applicationArchive||!deterministic||!publication||!finalSession||transport?.allowFreshCalculatorTopic!==true||!validClarificationFreshCalculatorExpected(expected)||
   previous.checkpoint.head!==expected.checkpointHead||previous.checkpoint.mac!==expected.checkpointMac||!freshClarificationParent(previous)||
   expected.clarificationFreshCalculator===clarificationCrossCalculatorVersion&&freshClarificationParent(previous)!==expected.clarificationFreshCalculatorFromOwner||
   previous.expected.erasureRevision!==expected.erasureRevision||previous.expected.accessRevision!==expected.accessRevision||previous.expected.dataRevision!==expected.dataRevision||
   previous.expected.timezone!==expected.timezone||!isDeepStrictEqual(previous.inputGlobal,input.global)||previous.hasDependencies||previous.callState||
   !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
  const a=admitted?.a??await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  if(a.issued.status!=='issued')return fail('ANALYZER_SOURCE_TEXT_UNAVAILABLE');
  const calculator=await import('./analyzer-recognition-calculator-binding.ts'),proof=admitted?.proof??calculator.bindRecognitionFreshAfterClarification(a.issued.source,a.basis,a.budget);
  if(proof.status!=='proven'||proof.frame!==a.issued.source.frame)return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
  independentFreshCalculator={source:a.issued.source,proof};admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
 };
 const readDraft=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string)=>{
  if(!wantsDraft||!previewApi||!previewOperand||!finalSession||!reader||!validRecognitionProposalPreviewScope(expected)||
     !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_CHAT_PROTOCOL_CHANGED');
  await finalSession(db);
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  if(a.issued.status!=='issued')return fail('ANALYZER_SOURCE_TEXT_UNAVAILABLE');
  try{
   const plan=await previewOperand.compileRecognitionProposalPreview(a.issued.source,a.basis,a.budget);
   if(!plan)return fail('ANALYZER_PROPOSAL_PREVIEW_UNAVAILABLE');
   const d=await previewApi.prepareRecognitionDraftOutput(db,reader,plan,a.issued.source,a.budget,authorize);
   if(!d)return fail('ANALYZER_PROPOSAL_PREVIEW_UNAVAILABLE');
   return d;
  }finally{(await import('./analyzer-recognition-extraction-source.ts')).retireRecognitionExtractionSource(a.issued.source);revokeIssuedHandle=undefined;}
 };
 let budgetedScopedAdmission:Readonly<{a:Awaited<ReturnType<typeof extractCalculatorAtAdmission>>;
  source:RecognitionExtractionSource;grant:ScopedPublicConceptGrant}>|undefined;
 const prepareBudgetedScopedCompoundSource=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string)=>{
  if(!scopedBudgetedWriter||expected.checkpointHead!==null||expected.checkpointMac!==null||!finalSession||!calendarTrust||!ledgerCalendar)
   return fail('AI_CHAT_PROTOCOL_CHANGED');
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  if(a.issued.status!=='issued')return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
  const source=a.issued.source;
  const [c04,writer]=await Promise.all([import('./analyzer-recognition-scoped-public-concept.ts'),
   import('./analyzer-recognition-explicit-expense-compound-writer-source.ts')]);
  const grant=c04.admitRecognitionScopedPublicConcept(source,a.basis,a.budget);
  if(!grant||!writer.readRecognitionExplicitExpenseCompoundWriterSource(grant,source,a.basis,a.budget))
   return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
  const physical=c04.readRecognitionScopedPublicConcept(grant,source,a.basis);
  const ownWindow=readRecognitionLedgerRows(physical?.native.node.conditions?.rows)?.period;
  if(!ownWindow||typeof ownWindow.start!=='string'||typeof ownWindow.end!=='string')return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
  const fullyCertified=await ledgerCalendar.readExactRecognitionCalendarWindow(db,{ownerId:userId,generation:scope.generation,
   timezone:expected.timezone,asOf:input.now},{from:ownWindow.start,through:new Date(Date.parse(ownWindow.end)-86_400_000).toISOString().slice(0,10)},calendarTrust);
  if(fullyCertified?.assessment.status!=='reconciled'||!fullyCertified.manifest.fileIds.length)return fail('DEPENDENCY_UNAVAILABLE');
  await finalSession(db);
  budgetedScopedAdmission=Object.freeze({a,source,grant});
  admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
 };
 let unifiedFreshTopic:Readonly<{source:RecognitionExtractionSource;node:VerifiedRecognitionNode}>|undefined;
 type FreshTopicParentCheck=NonNullable<typeof reader>['checkUnifiedFreshTopicParent'];
 const prepareUnifiedFreshTopic=async(db:PoolClient,expected:Expected,now:Parameters<FreshTopicParentCheck>[2],
  source:Awaited<ReturnType<typeof extractCalculatorAtAdmission>>,prior?:NonNullable<Parameters<FreshTopicParentCheck>[4]>)=>{
  if(!writesUnifiedLedgerComparisonViews||!validUnifiedRecognitionProtectedFreshTopicExpected(expected)||
     source.issued.status!=='issued'||!ledgerCalendar||!calendarTrust)return fail('AI_CHAT_PROTOCOL_CHANGED');
  const c04=await import('./analyzer-recognition-private-comparison-route.ts');
  const api=await import('./analyzer-recognition-fresh-ordinary-after-protected.ts');
  const selected=c04.selectRecognitionPrivateComparisonRoute(source.issued.source,source.basis,source.budget);
  const proof=api.readRecognitionFreshOrdinaryAfterProtected(source.issued.source,source.basis,selected,source.budget);
  if(!proof||typeof source.basis.asOf!=='string')return fail('AI_STATE_CHANGED');
  const period=readRecognitionLedgerRows(proof.proof.node.conditions?.rows)?.period;
  if(!period||typeof period.start!=='string'||typeof period.end!=='string')return fail('AI_STATE_CHANGED');
  await reader!.checkUnifiedFreshTopicParent(db,expected,now,source.budget,prior);
  // Deny initial incomplete coverage before creating a pending successor;
  // the actual native and terminal stages must still independently match it.
  const window=await ledgerCalendar.readExactRecognitionCalendarWindow(db,{ownerId:userId,generation:scope.generation,
   timezone:expected.timezone,asOf:source.basis.asOf}, {from:period.start,through:new Date(Date.parse(period.end)-86_400_000).toISOString().slice(0,10)},calendarTrust);
  if(window?.assessment.status!=='reconciled'||!window.manifest.fileIds.length)return fail('DEPENDENCY_UNAVAILABLE');
  unifiedFreshTopic=Object.freeze({source:source.issued.source,node:proof.proof.node});
  admissionSource={frame:source.frame,issued:source.issued,catalogSource:source.catalogSource};
 };
 const prepareDepositEditAdmission=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string,
   previous:NonNullable<Awaited<ReturnType<NonNullable<typeof reader>['readPublicationHead']>>>)=>{
  if(!selectedDepositEdit||!recognitionOriginalPreserved||expected.depositEdit!==selectedExactEditVersion)
   return fail('AI_CHAT_PROTOCOL_CHANGED');
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  const pin=expected.depositEdit===recognitionPercentageHistoryVersion?historyModule?.percentageHistoryPin(a.basis):
   expected.depositEdit===recognitionPercentageEditVersion?percentageModule?.percentageEditPin(a.basis):depositModule?.depositEditPin(a.basis);
  if(!pin||a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
  depositEdit=await reader!.prepareExactNativeEdit(db,pin,previous,a.issued.source,a.basis,a.budget,a.catalogSource)??undefined;
  if(!depositEdit)return fail('AI_STATE_CHANGED');
  admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
 };
 let ownedChoice:RecognitionOwnedChoiceGrant|undefined;
 let revokeChoiceParent:(()=>void)|undefined;
 const prepareOwnedChoiceAdmission=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string,
   parent?:RecognitionOwnedChoiceParent|null)=>{
  if(!ownedChoiceApi||!recognitionOriginalPreserved||!permitsOwnedChoice(expected)||
     expected.ownedChoiceMerchantGroups&&(!writesProtectedLedgerViews||!await recognitionProtectedLedgerDatabaseCurrent(db,userId))||
     !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  const extraction=await import('./analyzer-recognition-extraction-source.ts');
  if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
  if(!expected.ownedChoiceTargetDigest){
   if(parent)return fail('AI_STATE_CHANGED');
   const draft=await ownedChoiceApi.buildOwnedChoiceDraft(db,a.issued.source,a.basis,a.budget);
   if(!draft){extraction.retireRecognitionExtractionSource(a.issued.source);revokeIssuedHandle=undefined;return false;}
   ownedChoice=expected.ownedChoiceStandalone?ownedChoiceApi.issueOwnedLedgerStandalone(a.issued.source,draft):
    ownedChoiceApi.issueOwnedChoiceOpening(a.issued.source,draft);
  }else{
   if(!parent||parent.digest!==expected.ownedChoiceTargetDigest||!ownedChoiceApi.ownedChoiceLive(parent.question,await ownedChoiceApi.ownedChoiceClockUs(db)))
    return fail('AI_STATE_CHANGED');
   const sourceApi=await import('./analyzer-recognition-entity-source.ts');
   revokeChoiceParent?.();
   const original=sourceApi.issueRecognitionCatalogSource(parent.draft.frame,parent.text,a.catalogSource,a.budget);
   if(original.status!=='issued')return fail('AI_STATE_CHANGED');
   revokeChoiceParent=()=>extraction.retireRecognitionExtractionSource(original.source);
   ownedChoice=await ownedChoiceApi.issueOwnedChoiceReply(db,a.issued.source,a.basis,parent,original.source,a.budget)??undefined;
   if(!ownedChoice)return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
  }
  admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
  return true;
 };
 let loanTermsC10:RecognitionLoanTermsC10|undefined;
 let protectedLedgerAdmission:PreparedProtectedLedgerView|undefined;
 let revokeLoanTermsParent:(()=>void)|undefined;
 const prepareLoanTermsAdmission=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string,
   previous?:NonNullable<Awaited<ReturnType<NonNullable<typeof reader>['readPublicationHead']>>>|null)=>{
  if(!writesLoanTerms||!recognitionOriginalPreserved||!isRecognitionLoanTermsVersion(expected.loanTermsVersion))
   return fail('AI_CHAT_PROTOCOL_CHANGED');
  const mod=await import('./analyzer-recognition-loan-terms-gap.ts');
  const extraction=await import('./analyzer-recognition-extraction-source.ts');
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
  if(!expected.loanTermsTargetDigest){
   if(previous||expected.checkpointHead!==null||expected.checkpointMac!==null)return fail('AI_STATE_CHANGED');
   const opened=expected.loanTermsVersion===loanTwoConfirmationsVersion
    ?(await import('./analyzer-recognition-loan-two-confirmations.ts')).proveLoanTwoConfirmationsGap(a.issued.source,a.basis,a.budget)
    :mod.proveRecognitionLoanTermsGap(a.issued.source,a.basis,a.budget);
   const gap=opened&&('status' in opened?(opened.status==='loan_terms_gap'?opened.gap:null):opened);
   if(!gap){
    extraction.retireRecognitionExtractionSource(a.issued.source);revokeIssuedHandle=undefined;return false;
   }
   loanTermsC10={kind:'open',source:a.issued.source,gap};
  }else{
   const parent=previous&&reader!.loanTermsParent(previous);
   if(!parent||parent.gap.version!==expected.loanTermsVersion||parent.digest!==expected.loanTermsTargetDigest||parent.checkpoint.head!==expected.checkpointHead||
    parent.checkpoint.mac!==expected.checkpointMac||previous.expected.erasureRevision!==expected.erasureRevision||
    previous.expected.dataRevision!==expected.dataRevision||previous.expected.accessRevision!==expected.accessRevision||
    previous.expected.timezone!==expected.timezone||!isDeepStrictEqual(previous.inputGlobal,input.global))return fail('AI_STATE_CHANGED');
   const sourceModule=await import('./analyzer-recognition-entity-source.ts');
   revokeLoanTermsParent?.();
   const original=sourceModule.issueRecognitionCatalogSource(parent.gap.frame,parent.text,a.catalogSource,a.budget);
   if(original.status!=='issued')return fail('AI_STATE_CHANGED');
   revokeLoanTermsParent=()=>extraction.retireRecognitionExtractionSource(original.source);
   if(parent.gap.version===loanTwoConfirmationsVersion){
    const result=(await import('./analyzer-recognition-loan-two-confirmations.ts')).confirmLoanTwoDimensions(
     parent.gap,original.source,parent.basis,a.issued.source,a.basis,a.budget);
    if(!result)return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
    loanTermsC10={kind:'complete',source:a.issued.source,parent,original:original.source,result};
   }else{
    const reissued=mod.reissueRecognitionLoanTermsGapSource(parent.gap,original.source,parent.basis,a.budget);
    if(!reissued)return fail('AI_STATE_CHANGED');
    const p=mod.proposeRecognitionLoanTermsGapReply(reissued,parent.text.length,parent.basis,a.issued.source,a.basis,a.budget);
    if(p.status==='completion_proposed')loanTermsC10={kind:'complete',source:a.issued.source,parent,original:original.source,result:p.result};
    else if(p.status==='gap_information')loanTermsC10={kind:'information',branch:p.branch,source:a.issued.source,parent,original:original.source,gap:reissued};
    else if(p.status==='clarification_required'&&p.reason==='explicit_currency_required')
     loanTermsC10={kind:'currency',source:a.issued.source,parent,original:original.source,gap:reissued};
    else return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
   }
  }
  admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
  return true;
 };
 const prepareExpenseAdmission=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string)=>{
  if(!selectedExpense||!recognitionOriginalPreserved||expected.expenseLoanFixture!==selectedExpenseVersion||
   expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||expected.checkpointHead!==null||
   expected.checkpointMac!==null||expected.clarificationTargetDigest||expected.clarificationProtocol||
   expected.savingsTargetEdit||expected.plannedObligationView||expected.cashInspectionView||
   !await recognitionExpenseLoanHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  const {bindRecognitionExpenseLoanSource}=await import('./analyzer-recognition-expense-loan-source.ts');
  const proof=a.issued.status==='issued'&&bindRecognitionExpenseLoanSource(a.issued.source,a.basis,a.budget,transport?.expenseLoanFixture?.calculation??'loan');
  if(a.issued.status!=='issued'||!proof)return fail('AI_STATE_CHANGED');
  expenseAdmission={source:a.issued.source,proof};
  admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
 };
 const preparePlannedAdmission=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string)=>{
  if(!plannedBridge||!pgRevision(expected.erasureRevision)||!recognitionOriginalPreserved)return fail('AI_STATE_CHANGED');
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
  plannedAdmission=await plannedBridge.prepareRecognitionPlannedObligationViewLocked(db,scope,a.issued.source,a.basis,a.budget);
  if(!plannedAdmission?.comparison.edges.some(e=>e.role==='display'))return fail('AI_STATE_CHANGED');
  admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
 };
 const prepareEditAdmission=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string)=>{
  if(!editLane||!recognitionOriginalPreserved||expected.savingsTargetEdit!==selectedEditVersion||
   !pgRevision(expected.erasureRevision)||Object.hasOwn(expected,'clarificationTargetDigest')||
   Object.hasOwn(expected,'clarificationProtocol')||Object.hasOwn(expected,'plannedObligationView')||
   Object.hasOwn(expected,'cashInspectionView'))return fail('AI_STATE_CHANGED');
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
  editAdmission=await editLane.admitLocked(db,a.issued.source,a.basis,a.budget)??undefined;
  if(!editAdmission)return fail('AI_STATE_CHANGED');
  admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
 };
 const requireNetIncomeWindow=async(db:PoolClient,originalBasis:JsonObject)=>{
  const {goalNetIncomeConfirmationOpen}=await import('./analyzer-recognition-goal-income-time.ts');
  if(!await goalNetIncomeConfirmationOpen(db,originalBasis.asOf))return fail('AI_STATE_CHANGED');
 };
 const bindAdmittedCalculatorReply=async(db:PoolClient,gap:RecognitionPendingCalculatorClarification,originalLength:number,originalBasis:JsonObject,expected:Expected,
  input:{now:string;global?:unknown},anchorExact:string,periodExact:string,retained?:Awaited<ReturnType<typeof extractCalculatorAtAdmission>>):Promise<AdmissionSource>=>{
  const calculator=await import('./analyzer-recognition-calculator-binding.ts');
  const {frame,issued,catalogSource,basis,budget}=await extractCalculatorAtAdmission(db,expected,input,anchorExact,periodExact,false,retained);
  if(issued.status!=='issued'){
   if(isStrictCalculatorProtocol(gap.version))return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
   return {frame,issued,catalogSource};
  }
  if(stageDialogue&&!stageDialogueProtocol(gap.version))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(stageDialogue||isGoalConfirmationProtocol(gap.version))await requireNetIncomeWindow(db,originalBasis);
  if(gap.version===financialPremiseClarificationVersion&&!financePremiseWriter)return fail('AI_CHAT_PROTOCOL_CHANGED');
  const proposed=gap.version===goalRateClarificationVersion?calculator.proposeGoalRateCompletion(gap,originalLength,originalBasis,issued.source,basis,budget):(gap.version===goalNetIncomeClarificationVersion||gap.version===spendableIncomeClarificationVersion||gap.version===financialPremiseClarificationVersion)?
   calculator.proposeGoalNetIncomeCompletion(gap,originalLength,originalBasis,issued.source,basis,budget):
   gap.version===loanRateCadenceClarificationVersion?
   calculator.proposeRecognitionLoanRateCadenceCompletion(gap,originalLength,originalBasis,issued.source,basis,budget):
   gap.version===savingsHorizonClarificationVersion?
   calculator.proposeRecognitionSavingsHorizonCompletion(gap,originalLength,issued.source,basis,budget):
   calculator.proposeRecognitionCalculatorClarificationCompletion(gap,issued.source,basis,budget);
  if(proposed.status==='invalid_reply'||isStrictCalculatorProtocol(gap.version)&&proposed.status!=='completion_proposed')
   return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
  return {frame,issued,catalogSource,...(proposed.status==='completion_proposed'?{completion:proposed.completion}:{})};
 };
 const submitted=recognition?createHmac('sha256',key).update('recognition-input/1\0'+
  stableJSON({userId,...body,text:rawText})).digest('hex'):undefined;
 const request={version:nextStoreVersion,body,binding,...(recognition?{
  recognition:{protocol:recognition.dispatch.recognitionContract.transportVersion,submitted,
   ...(publication?{publication:recognitionCheckpointVersion}:{}),
   certificate:recognition.wire.recognitionDigest(recognition.certificate),
   ...(scoped?{scopedRehearsal:scopedApi!.recognitionDurableScopedConceptVersion}:{}) ,
   ...(modelResource&&appModule?{applicationSemantic:modelResource.profileDigest}:{}),
   ...(stated?{applicationStated:stated.resource.profileDigest}:{}),
   ...(scopedRecord?{scopedCompoundWriter:modelResource&&appModule?appModule.applicationSemanticPurpose:scopedBudgetedWriter?scopedRecord.recognitionBudgetedScopedCompoundWriterTestVersion:
    scopedRecord.recognitionScopedCompoundWriterTestVersion}:{}),
   ...(monthlyApi?{scopedMonthlyCost:monthlyApi.syntheticSharedMonthlyAiCostVersion}:{})},
 }:{})};
 const fingerprint=createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(request)).digest('hex');
 const token=randomUUID();
 const lockKey='assistant-run:'+userId+':'+body.id;
 let claimed=false;
 let sourceRetired=false,revokeIssuedHandle:(()=>void)|undefined;
 let revokeSectionChainParent:(()=>void)|undefined;
 const selectedSectionEdit=!!publication&&transport?.writeSectionChainEdit===true&&/^\s*в\s+разделе/iu.test(body.text)&&
  (await import('./analyzer-recognition-section-chain.ts')).potentialRecognitionSectionChainEdit(body.text);
 const selectedSectionRestore=!!publication&&transport?.writeSectionChainRestore===true&&body.text.length<=144&&/^\s*(?:вернись|возвращайся|верни)/iu.test(body.text)&&
  (await import('./analyzer-recognition-section-chain.ts')).potentialRecognitionSectionReportReturn(body.text);
 const prepareSectionEditAdmission=async(db:PoolClient,expected:Expected,input:{now:string;global?:unknown},anchor:string,period:string,
  active:RecognitionCheckpoint,prior:NonNullable<Awaited<ReturnType<NonNullable<typeof reader>['readPublicationHead']>>>)=>{
  const a=await extractCalculatorAtAdmission(db,expected,input,anchor,period);
  const proof=a.issued.status==='issued'&&await reader!.readSectionChainEdit(db,active,prior,a.issued.source,a.basis,a.budget,a.catalogSource);
  if(!proof||a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
  proof.close();admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
 };
 let issuedQuarterHead:QuarterRecipe|undefined;
 const retireQuarterHead=()=>{if(issuedQuarterHead)issuedQuarterHeads.delete(issuedQuarterHead);issuedQuarterHead=undefined;};
 let issuedCreditModeHead:CreditModeHead|undefined,creditModeHeadWasIssued=false;
 const retireCreditModeHead=()=>{if(issuedCreditModeHead)issuedCreditModeHeads.delete(issuedCreditModeHead);issuedCreditModeHead=undefined;};
 let issuedLedgerHead:RecognitionLedgerHead|undefined,ledgerHeadWasIssued=false;
 let issuedLedgerPair:RecognitionLedgerPeriodPair|undefined,ledgerPairWasIssued=false;
 const retireLedgerPair=()=>{if(issuedLedgerPair)issuedLedgerPairs.delete(issuedLedgerPair);issuedLedgerPair=undefined;};
 const retireLedgerHead=()=>{if(issuedLedgerHead)issuedLedgerHeads.delete(issuedLedgerHead);issuedLedgerHead=undefined;};
 const retireSource=()=>{
  sourceRetired=true;revokeIssuedHandle?.();revokeSectionChainParent?.();revokeLoanTermsParent?.();revokeChoiceParent?.();revokeGoalAdviceParents?.();retireLedgerHead();retireLedgerPair();retireCreditModeHead();retireQuarterHead();
  if(issuedCalculatorContinuation){issuedCalculatorContinuations.delete(issuedCalculatorContinuation);issuedCalculatorContinuation=undefined;}
 };
 const within=async<T>(action:(connection:PoolClient)=>Promise<T>):Promise<T>=>{
  const db=await pool.connect();
  let destroy=false;
  try{
   await db.query('BEGIN');
   await db.query("SELECT set_config('app.user_id',$1,true),set_config('jit','off',true),set_config('lock_timeout','5s',true),set_config('statement_timeout','12s',true)",[userId]);
   const result=await action(db);
   if(!checkExact()||applicationArchive&&readRecognitionApplicationArchive(deterministic,pool)!==applicationArchive||stageNative&&!readRecognitionStagingApplicationOwner(stageNative,pool,userId)||
    stageLedger&&(!stageNative||!isDeepStrictEqual(readRecognitionStagingLedger(stageNative,pool,userId)?.binding,deterministicBinding))||
    stated?.resource.stage&&branch&&statedApi?.statedApplicationResource(branch.runtime,pool,userId,stated.resource.lane)!==stated.resource)return fail('AI_STATE_CHANGED');
   await db.query('COMMIT');
   if(!checkExact())return fail('AI_STATE_CHANGED'); // no disclosure if the operator revoked during COMMIT
   return result;
  }catch(error){try{await db.query('ROLLBACK');}catch{destroy=true;}throw error;}
  finally{db.release(destroy);}
 };
 const own=(db:PoolClient)=>db.query(`SELECT *,anchor_at::text AS "anchorExact",period_start::text AS "periodExact",
  execution_until>clock_timestamp() AS "leaseActive" FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 FOR UPDATE`,[userId,body.id]);
 const messageCount=async(db:PoolClient)=>Number((await db.query('SELECT count(*) AS n FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2',
  [userId,body.chatId])).rows[0].n);
 const savedContext=async(db:PoolClient)=>{
  const row=(await db.query('SELECT conversation,chat_epoch,generation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[userId,body.chatId])).rows[0];
  if(row&&(row.chat_epoch!==scope.chatEpoch||row.generation!==scope.generation))fail('AI_STATE_CHANGED');
  if(row&&row.conversation?.version!==(publication?recognitionCheckpointVersion:nextCheckpointVersion))fail('AI_CHAT_PROTOCOL_CHANGED');
  if(publication&&row&&(!isRecognitionCheckpoint(row.conversation)))fail('AI_STATE_CHANGED');
  return row?.conversation??null;
 };
 let applicationOuterStoreReady=false;
 const current=async(db:PoolClient)=>{
  await authorize(db);
  if(stated&&branch){
   if(statedApi?.statedApplicationResource(branch.runtime,pool,userId,stated.resource.lane)!==stated.resource)return fail('AI_STATE_CHANGED');
   await statedApi!.requireStatedApplicationAccess(db,branch.runtime,pool,userId,authorize);
  }
  if(appModel){
   if(appModule?.applicationSemanticResource(appModel,pool,userId)!==modelResource)return fail('AI_STATE_CHANGED');
   await requireDeterministicRecognitionAccess(db,appModel,pool,userId);
   if(!applicationOuterStoreReady){
    const fence=await import('./analyzer-recognition-application-outer-claim.ts');
    if(!await fence.supportsApplicationOuterClaim(db))return fail('DEPENDENCY_UNAVAILABLE');
    applicationOuterStoreReady=true;
   }
  }
  if(writesUnifiedLedgerComparisonViews&&!await recognitionProtectedLedgerDatabaseCurrent(db,userId,
   applicationArchive?{archive:applicationArchive,binding:deterministicBinding}:undefined))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const workspace=await prepareFinance(db,userId);
  if(deterministic)await requireDeterministicRecognitionAccess(db,deterministic,pool,userId);
  if(stageNative){
   await requireRecognitionStagingApplicationAccess(db,stageNative,pool,userId,authorize);
   if(!checkExact()||stageLedger&&!isDeepStrictEqual(readRecognitionStagingLedger(stageNative,pool,userId)?.binding,deterministicBinding))return fail('AI_STATE_CHANGED');
  }
  const chat=(await db.query<{epoch:string;erasureRevision:string}>(
   'SELECT epoch,erasure_revision::text AS "erasureRevision" FROM finance.analyzer_chat c WHERE user_id=$1 AND id=$2 AND NOT EXISTS(SELECT FROM finance.diagnostic_chat_archive a WHERE (a.user_id,a.chat_id)=(c.user_id,c.id)) FOR SHARE OF c',
   [userId,body.chatId])).rows[0];
  if(!chat||chat.epoch!==body.chatEpoch||workspace.generation!==body.generation||!pgRevision(chat.erasureRevision))
   return fail('AI_STATE_CHANGED');
  const profile=(await db.query('SELECT timezone FROM finance.assistant_profile WHERE user_id=$1',[userId])).rows[0];
  if(!profile?.timezone)fail('ASSISTANT_TIMEZONE_REQUIRED');
  const access=(await db.query('SELECT epoch FROM identity.security_state WHERE user_id=$1',[userId])).rows[0];
  return {workspace,timezone:String(profile.timezone),accessRevision:String(access.epoch),erasureRevision:chat.erasureRevision};
 };
 // Legacy replay also needs the exact guarded server snapshot, not just its
 // revision. Recognition continues to use its own publication reader.
 const guardGlobal=async(db:PoolClient,expected:Expected,inputGlobal:unknown)=>{
  if(reader)return reader.guardGlobal(db,expected,inputGlobal);
  const row=(await db.query('SELECT revision,invalidated,snapshot,generation FROM finance.analyzer_globals WHERE user_id=$1 FOR SHARE',[userId])).rows[0];
  if(!row||row.invalidated||Number(row.revision)!==expected.globalRevision||row.generation!==scope.generation||
   !isDeepStrictEqual(row.snapshot,inputGlobal))return fail('AI_CONTEXT_CHANGED');
 };
 // A feature rollback must not strand an uncharged dead writer in the
 // only pending slot. Never touch a live lease, result, model call, expense
 // or unknown accounting state. This is a terminal update, not deletion.
 const cancelInactiveSavedView=async(db:PoolClient,id:string|null,
  stale?:{expected:Expected;anchor:string;start:string},lane:'cash'|'loan'|'section'|'section_restore'|'deposit_explanation'='cash')=>db.query<{id:string}>(`UPDATE finance.analyzer_task_request t
  SET state='cancelled',execution_token=NULL,execution_until=NULL WHERE t.user_id=$1 AND t.chat_id=$2 AND t.chat_epoch=$3
   AND t.generation=$4 AND ($5::uuid IS NULL OR t.id=$5) AND t.state='pending' AND t.reply IS NULL
   AND (t.execution_until IS NULL OR t.execution_until<=clock_timestamp())
   AND t.request->>'version'=$6 AND t.request->'recognition'->>'publication'=$7
   AND NOT (t.expected ? 'recurringHistoryAdapter')
   AND (t.expected ? 'depositExplanationView')=($11::text='deposit_explanation')
   AND CASE WHEN $11::text='deposit_explanation' THEN
    t.expected->>'depositExplanationView' IN ('deposit_result_plain','deposit_result_formula','loan_result_plain','loan_result_formula','loan_pair_comparison') AND NOT (t.expected ?| array[
     'cashInspectionView','loanScheduleView','sectionChainEdit','sectionChainRestore','plannedObligationView','savingsTargetEdit',
     'expenseLoanFixture','purchaseAmountAdapter','expenseCategoryAdapter','clarificationProtocol','clarificationTargetDigest','legacyReadSettingsRevision'])
   WHEN $11::text='section_restore' THEN
    t.expected->>'sectionChainRestore'='cashneuro-recognition-section-chain-restore/1' AND NOT (t.expected ?| array['cashInspectionView','sectionChainEdit',
     'loanScheduleView','plannedObligationView','savingsTargetEdit','expenseLoanFixture','purchaseAmountAdapter','expenseCategoryAdapter','clarificationProtocol','clarificationTargetDigest'])
   WHEN $11::text='section' THEN
    t.expected->>'sectionChainEdit'='cashneuro-recognition-section-chain-edit/1' AND NOT (t.expected ?| array['cashInspectionView','sectionChainRestore',
     'loanScheduleView','plannedObligationView','savingsTargetEdit','expenseLoanFixture','purchaseAmountAdapter','expenseCategoryAdapter','clarificationProtocol','clarificationTargetDigest'])
   WHEN $11::text='loan' THEN
    t.expected->>'loanScheduleView'='loan_payment_interest_chart' AND NOT (t.expected ?| array['cashInspectionView','sectionChainEdit','sectionChainRestore',
     'plannedObligationView','savingsTargetEdit','expenseLoanFixture','purchaseAmountAdapter','expenseCategoryAdapter','clarificationProtocol','clarificationTargetDigest'])
   ELSE t.expected->>'cashInspectionView' IN ('cash_shortage_days','cash_minimum_opening') AND NOT (t.expected ?| array['loanScheduleView','sectionChainEdit','sectionChainRestore']) END
   AND NOT (t.expected ? 'depositEdit')
   AND ($8::jsonb IS NULL OR NOT (t.expected @> $8::jsonb) OR t.anchor_at IS DISTINCT FROM $9::timestamptz OR t.period_start IS DISTINCT FROM $10::timestamptz)
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE (m.user_id,m.id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM finance.assistant_run r WHERE (r.user_id,r.request_id)=(t.user_id,t.id) AND NOT
    (r.workflow=$6 AND r.receipt ? 'fingerprint' AND jsonb_typeof(r.receipt->'fingerprint')='string' AND r.receipt=
     jsonb_build_object('fingerprint',r.receipt->'fingerprint','calls','[]'::jsonb)))
   AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
   RETURNING t.id`,
  [userId,body.chatId,body.chatEpoch,body.generation,id,nextStoreVersion,recognitionCheckpointVersion,
   stale?JSON.stringify({checkpointHead:stale.expected.checkpointHead,checkpointMac:stale.expected.checkpointMac,
    dataRevision:stale.expected.dataRevision,erasureRevision:stale.expected.erasureRevision,accessRevision:stale.expected.accessRevision,
    globalRevision:stale.expected.globalRevision,timezone:stale.expected.timezone}):null,stale?.anchor??null,stale?.start??null,lane]);
 const retireStaleEdit=async(db:PoolClient,id:string)=>{
  if(!publication||!recognition||(!writesApplicationSavingsEdit&&provider?.environment!=='test'))return false;
  const {retireStaleSavingsTargetEditLocked}=await import('./analyzer-recognition-savings-target-edit-pending.ts');
  return retireStaleSavingsTargetEditLocked(db,scope,id,key,
   !writesApplicationSavingsEdit&&transport?.savingsTargetEditFixtureRequestId===undefined,
   writesApplicationSavingsEdit?reader:undefined);
 };
 try{
  const claim=await within(async db=>{
   const locked=(await db.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked',[lockKey])).rows[0].locked;
   if(!locked)fail('AI_REQUEST_IN_PROGRESS');
   await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['analyzer-chat:'+userId+':'+body.chatId]);
   const now=await current(db);
   // An inspection-shaped question cannot silently replace the working
   // scenario with an unrelated planless result in this isolated test lane.
   if(depositModule?.ambiguousRecognitionDepositEditQuestion(body.text))
    return fail('ANALYZER_DEPOSIT_CONTINUATION_AMBIGUOUS');
   const old=(await own(db)).rows[0];
   // Exact marker presence is a fence, including null, unknown versions and
   // mixed lane stamps. Check before any lane interprets or mutates this ID.
   const markedRecurring=!!old?.expected&&Object.hasOwn(old.expected,'recurringHistoryAdapter');
   if(old&&(markedRecurring||recurringFixture)){
    if(!markedRecurring||old.chat_id!==scope.chatId||old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation)
     return fail('AI_REQUEST_CHANGED');
    if(!publication||!recurringFixture||!recurringPublication?.validSyntheticRecurringExpected(old.expected))
     return fail('AI_CHAT_PROTOCOL_CHANGED');
   }
   if(selectedPlanned&&!old&&(!await canReadPlanned(db)||transport?.writePlannedObligationFixture!==true))
    return fail('ANALYZER_PLANNED_OBLIGATION_READER_UNAVAILABLE');
   // Check the cancellation's chat lifetime, not just its global request ID.
   // Legacy late cancellations may already have a tombstone: a committed
   // reply remains authoritative, subject to all original access fences.
   const cancellation=(await db.query('SELECT chat_id,chat_epoch FROM finance.analyzer_task_cancel WHERE user_id=$1 AND request_id=$2',[userId,body.id])).rows[0];
   if(cancellation&&old?.state!=='completed')fail(cancellation.chat_id===body.chatId&&cancellation.chat_epoch===body.chatEpoch?'AI_REQUEST_CANCELLED':'AI_REQUEST_CHANGED');
   if(old){
    const markedFreshTopic=Object.hasOwn(old.expected,'protectedComparisonFreshTopic');
    if(markedFreshTopic&&(!writesUnifiedLedgerComparisonViews||!validUnifiedRecognitionProtectedFreshTopicExpected(old.expected))||
      Object.hasOwn(old.expected,'protectedComparisonProfile')&&!permitsProtectedView(old.expected)||
      writesUnifiedLedgerComparisonViews&&!applicationArchive&&!(Object.hasOwn(old.expected,'protectedLedgerView')?
       permitsProtectedView(old.expected):markedFreshTopic||validUnifiedRecognitionOrdinaryExpected(old.expected)))return fail('AI_CHAT_PROTOCOL_CHANGED');
    if((Object.hasOwn(old.expected,'goalAdviceVersion')||Object.hasOwn(old.expected,'goalAdviceTargetDigest')||Object.hasOwn(old.expected,'goalAdviceTransition'))&&(!deterministic||!applicationArchive||transport?.writeGoalAdvice!==true||!validGoalAdviceExpected(old.expected)))return fail('AI_CHAT_PROTOCOL_CHANGED');
    if(Object.hasOwn(old.expected,'clarificationFreshCalculator')&&(!applicationArchive||!deterministic||transport?.allowFreshCalculatorTopic!==true||!validClarificationFreshCalculatorExpected(old.expected)))return fail('AI_CHAT_PROTOCOL_CHANGED');
    const markedPlanned=!!old.expected&&Object.hasOwn(old.expected,'plannedObligationView');
    if((selectedPlanned||markedPlanned)&&(old.chat_id!==scope.chatId||old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation))
     return fail('AI_REQUEST_CHANGED');
    if(old.request.version!==nextStoreVersion||stableJSON(old.request.body)!==stableJSON(body)||
     old.request.recognition?.protocol!==request.recognition?.protocol||
     old.request.recognition?.publication!==request.recognition?.publication||
     old.request.recognition?.applicationStated!==request.recognition?.applicationStated||
     old.request.recognition?.scopedRehearsal!==request.recognition?.scopedRehearsal||
     old.request.recognition?.scopedCompoundWriter!==request.recognition?.scopedCompoundWriter||
     old.request.recognition?.scopedMonthlyCost!==request.recognition?.scopedMonthlyCost||
     old.request.recognition?.submitted!==request.recognition?.submitted)fail('AI_REQUEST_CHANGED');
    // Only an already committed answer can cross a release or catalog
    // change. Pending claims retain the exact dispatch authorization.
    if(old.state!=='completed'&&stableJSON(old.request)!==stableJSON(request))fail('AI_REQUEST_CHANGED');
    if(old.state==='pending'&&old.expected.agent&&old.expected.agentAuthority!=='action-owned/4')fail('AI_COST_RECONCILIATION_REQUIRED');
    if(scopedWriter&&old.state==='completed')return fail('ANALYZER_SCOPED_PRIVATE_READ_REQUIRED');
    const markedDepositEdit=!!old.expected&&Object.hasOwn(old.expected,'depositEdit');
    if(markedDepositEdit&&!hasExactRecognitionDepositEditScope(old.expected))return fail('AI_CHAT_PROTOCOL_CHANGED');
    const markedSectionEdit=!!old.expected&&Object.hasOwn(old.expected,'sectionChainEdit');
    const markedSectionRestore=!!old.expected&&Object.hasOwn(old.expected,'sectionChainRestore');
    if((markedSectionEdit||markedSectionRestore)&&(!publication||markedSectionEdit&&markedSectionRestore||
      (markedSectionEdit?old.expected.sectionChainEdit!==recognitionSectionChainEditVersion:
       old.expected.sectionChainRestore!==recognitionSectionChainRestoreVersion)||old.chat_id!==scope.chatId||
      old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation))return fail('AI_REQUEST_CHANGED');
    if((markedSectionEdit||markedSectionRestore)&&old.state==='pending'&&!(markedSectionEdit?selectedSectionEdit:selectedSectionRestore)){
     if(old.leaseActive)return fail('AI_REQUEST_IN_PROGRESS');
     if((await cancelInactiveSavedView(db,body.id,undefined,markedSectionEdit?'section':'section_restore')).rowCount!==1)
      return fail('AI_STATE_CHANGED');
     return {isolatedViewCancelled:true as const};
    }
    const markedEdit=!!old.expected&&Object.hasOwn(old.expected,'savingsTargetEdit');
    if(overlappingGoalAdviceEdit&&old.expected.goalAdviceVersion===recognitionGoalAdviceEditPublicationVersion&&old.expected.goalAdviceTransition==='edit'&&validGoalAdviceExpected(old.expected))
     releaseLegacyEditForGoalAdvice();
    if((selectedEdit&&!markedEdit)||markedEdit&&(!publication||!isRecognitionSavingsEditVersion(old.expected.savingsTargetEdit)||
       selectedEdit&&old.expected.savingsTargetEdit!==selectedEditVersion||
       old.chat_id!==scope.chatId||old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation))
     return fail('AI_REQUEST_CHANGED');
    if(old.state==='cancelled')fail('AI_REQUEST_CANCELLED');
    if(markedDepositEdit&&(old.expected.depositEdit!==selectedExactEditVersion||old.chat_id!==scope.chatId||
      old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation)||
      selectedDepositEdit&&!markedDepositEdit)return fail('AI_CHAT_PROTOCOL_CHANGED');
    const markedLoanTerms=!!old.expected&&(Object.hasOwn(old.expected,'loanTermsVersion')||Object.hasOwn(old.expected,'loanTermsTargetDigest'));
    if(markedLoanTerms&&(!writesLoanTerms||!isRecognitionLoanTermsVersion(old.expected.loanTermsVersion)))return fail('AI_CHAT_PROTOCOL_CHANGED');
    if(markedRecurring){
     // Only the exact checked synthetic fixture can retire its own expired
     // claim. Ordinary traffic can't cancel, resume, replay or reclassify it.
     if(old.state==='pending'){
      if(old.leaseActive)return fail('AI_REQUEST_IN_PROGRESS');
      if(!recognition||!await cancelInactiveRecognitionExpenseLoan(db,scope,old,nextStoreVersion,recognitionCheckpointVersion,
        recognition.dispatch.recognitionContract.transportVersion,key,'recurringHistoryAdapter'))return fail('AI_STATE_CHANGED');
      return {isolatedViewCancelled:true as const};
     }
     if(cancellation)return fail('AI_REQUEST_CANCELLED');
    }
    const markedCategory=!!old.expected&&Object.hasOwn(old.expected,'expenseCategoryAdapter');
    if(selectedCategory&&!markedCategory||markedCategory&&(!publication||old.expected.expenseCategoryAdapter!==expenseCategoryAdapterVersion||
      old.chat_id!==scope.chatId||old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation))return fail('AI_REQUEST_CHANGED');
    if(markedCategory&&old.state==='pending'){
     if(old.leaseActive)return fail('AI_REQUEST_IN_PROGRESS');
     if(!recognition||!await cancelInactiveRecognitionExpenseLoan(db,scope,old,nextStoreVersion,recognitionCheckpointVersion,
       recognition.dispatch.recognitionContract.transportVersion,key,'expenseCategoryAdapter'))return fail('AI_STATE_CHANGED');
     return {isolatedViewCancelled:true as const};
    }
    if(markedCategory&&(!selectedCategory||cancellation))return fail(cancellation?'AI_REQUEST_CANCELLED':'AI_CHAT_PROTOCOL_CHANGED');
    const markedAmount=!!old.expected&&Object.hasOwn(old.expected,'purchaseAmountAdapter');
    if(selectedAmount&&!markedAmount||markedAmount&&(!publication||old.expected.purchaseAmountAdapter!==purchaseAmountAdapterVersion||
      old.chat_id!==scope.chatId||old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation))
     return fail('AI_REQUEST_CHANGED');
    if(markedAmount&&old.state==='pending'){
     if(old.leaseActive)return fail('AI_REQUEST_IN_PROGRESS');
     if(!recognition||!await cancelInactiveRecognitionExpenseLoan(db,scope,old,nextStoreVersion,recognitionCheckpointVersion,
      recognition.dispatch.recognitionContract.transportVersion,key,'purchaseAmountAdapter'))return fail('AI_STATE_CHANGED');
     return {isolatedViewCancelled:true as const};
    }
    if(markedAmount&&(!selectedAmount||cancellation))return fail(cancellation?'AI_REQUEST_CANCELLED':'AI_CHAT_PROTOCOL_CHANGED');
    const markedExpense=!!old.expected&&Object.hasOwn(old.expected,'expenseLoanFixture');
    if(selectedExpense&&(!markedExpense||old.expected.expenseLoanFixture!==selectedExpenseVersion)||
      markedExpense&&(!publication||!isRecognitionExpenseCalculationVersion(old.expected.expenseLoanFixture)||
      old.chat_id!==scope.chatId||old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation))
     return fail('AI_REQUEST_CHANGED');
    if(markedExpense&&old.state==='pending'){
     if(old.leaseActive)return fail('AI_REQUEST_IN_PROGRESS');
     if(!recognition||!await cancelInactiveRecognitionExpenseLoan(db,scope,old,nextStoreVersion,recognitionCheckpointVersion,
       recognition.dispatch.recognitionContract.transportVersion,key))
      return fail('AI_STATE_CHANGED');
     return {isolatedViewCancelled:true as const};
    }
    if(markedExpense&&(!selectedExpense||cancellation))return fail(cancellation?'AI_REQUEST_CANCELLED':'AI_CHAT_PROTOCOL_CHANGED');

    if(markedEdit&&old.state==='pending'){
     if(old.leaseActive)return fail('AI_REQUEST_IN_PROGRESS');
     // A terminal update must commit before we return the stale-ID denial.
     if(await retireStaleEdit(db,body.id))return {isolatedViewCancelled:true as const};
     if(!selectedEdit)return fail('AI_STATE_CHANGED');
    }
    if(old.input.timezone!==now.timezone)fail('AI_CONTEXT_CHANGED');
    // Bind both completed replies and resumable claims to the original
    // access epoch before returning private data or taking a new lease.
    if(old.expected?.accessRevision!==now.accessRevision||
     !canResumeErasure(old.expected.erasureRevision,now.erasureRevision))fail('AI_STATE_CHANGED');
    // Every completed-ID return below is disclosure; pending recovery does
    // not take the final session lock or create a new authorization probe.
    if(finalSession&&old.state==='completed')await finalSession(db);
    if(Object.hasOwn(old.expected,'proposalPreview')||wantsDraft){
     if(!wantsDraft||!validRecognitionProposalPreviewScope(old.expected))return fail('AI_CHAT_PROTOCOL_CHANGED');
    }
    if((ownedChoiceMarked(old.expected)||writesCoordinatedLedgerChoice)&&!permitsOwnedChoice(old.expected))
     return fail('AI_CHAT_PROTOCOL_CHANGED');
    if((writesCategoryComparisonView||writesExpenseEntityComparisonView||old.expected.protectedLedgerView===recognitionProtectedExpenseEntityComparisonView||
        old.expected.protectedLedgerView===recognitionProtectedCategoryComparisonView||
        old.expected.protectedLedgerView===recognitionProtectedCategoryHistoryView)&&!permitsProtectedView(old.expected))
     return fail('AI_CHAT_PROTOCOL_CHANGED');
    if(old.state==='completed'&&deterministic&&(applicationArchive||isSyntheticRecognitionCandidateRuntime(deterministic)))
     await requireDeterministicRecognitionAccess(db,deterministic,pool,userId);
    if(old.state==='completed'&&stageNative){
     await requireRecognitionStagingApplicationAccess(db,stageNative,pool,userId,authorize);
     if(!checkExact()||stageLedger&&!isDeepStrictEqual(readRecognitionStagingLedger(stageNative,pool,userId)?.binding,deterministicBinding))return fail('AI_STATE_CHANGED');
    }
    if(markedPlanned){
     if(cancellation)return fail('AI_REQUEST_CANCELLED');
     if(!publication||old.expected.plannedObligationView!=='planned_obligation_list'||old.expected.recognitionScopeVersion!==1||
      Object.hasOwn(old.expected,'cashInspectionView')||Object.hasOwn(old.expected,'clarificationProtocol')||
      Object.hasOwn(old.expected,'clarificationTargetDigest'))return fail('AI_CHAT_PROTOCOL_CHANGED');
     if(old.state==='completed'){
      if(!await canReadPlanned(db)||!reader||!fixture)return fail('AI_CHAT_PROTOCOL_CHANGED');
      const {readRecognitionPlannedObligationReplayLocked}=await import('./analyzer-recognition-obligation-list-replay.ts');
      const visible=await readRecognitionPlannedObligationReplayLocked(db,scope,body.id,key,{
       certificateDigest:recognition!.wire.recognitionDigest(recognition!.certificate),binding:binding as unknown as JsonObject,
       recordedBasis:reader.recognitionBasis,
       restoreCurrent:(connection,owned,head)=>isDeepStrictEqual(owned,scope)?canReadPlanned(connection,head):Promise.resolve(false),
       acceptVerifiedCurrent:proof=>fixture.confirmSyntheticPlannedObligationReplay(transport?.plannedObligationFixture,pool,db,scope,body.id,proof),
      },recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
      if(!visible)return fail('AI_CHAT_PROTOCOL_CHANGED');
      return {row:old,now,plannedReplay:{id:body.id,answer:visible,quota:old.reply.quota,result:{...old.reply.result,replayed:true}} satisfies NextRecognitionPublicationReply};
     }
     if(old.state!=='pending')return fail('AI_STATE_CHANGED');
     if(old.leaseActive)return fail('AI_REQUEST_IN_PROGRESS');
     const exactFixture=await canReadPlanned(db);
     if(!exactFixture||transport?.writePlannedObligationFixture!==true){
      if(!exactFixture&&await retainedPlannedRequest(db)===body.id)return fail('AI_CHAT_PROTOCOL_CHANGED');
      const {cancelInactiveRecognitionPlannedObligationLocked}=await import('./analyzer-recognition-obligation-list-pending.ts');
      const closed=await cancelInactiveRecognitionPlannedObligationLocked(db,scope,{id:body.id,fingerprint});
      if(closed.length!==1||closed[0]!==body.id)return fail('AI_STATE_CHANGED');
      return {isolatedViewCancelled:true as const};
     }
     const clean=(await db.query(`SELECT NOT EXISTS(SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND id=$2)
      AND NOT EXISTS(SELECT 1 FROM finance.analyzer_obligation_dependency WHERE user_id=$1 AND message_id=$2)
      AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2)
      AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2)
      AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2)
      AND NOT EXISTS(SELECT 1 FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2
        AND (workflow IS DISTINCT FROM $3 OR receipt IS DISTINCT FROM $4::jsonb))
      AND NOT EXISTS(SELECT 1 FROM finance.assistant_conversation a WHERE a.user_id=$1 AND a.chat_id=$5
        AND a.conversation->>'head'=$2::text) AS clean`,
      [userId,body.id,nextStoreVersion,JSON.stringify({fingerprint,calls:[]}),scope.chatId])).rows[0];
     if(clean?.clean!==true)return fail('AI_STATE_CHANGED');
     if(old.expected.dataRevision!==now.workspace.revision||old.expected.erasureRevision!==now.erasureRevision)return fail('AI_STATE_CHANGED');
     await guardGlobal(db,old.expected,old.input.global);
     const oldHead=await savedContext(db),oldCycle=await analyzerCycle(db,userId);
     if((oldHead?.head??null)!==old.expected.checkpointHead||(oldHead?.mac??null)!==old.expected.checkpointMac||
      !oldCycle||oldCycle.anchorExact!==old.anchorExact||oldCycle.startExact!==old.periodExact)return fail('AI_STATE_CHANGED');
     await preparePlannedAdmission(db,old.expected,old.input,old.anchorExact,old.periodExact);
     const resumed=await db.query(`UPDATE finance.analyzer_task_request SET execution_token=$3,execution_until=clock_timestamp()+make_interval(secs=>$4)
      WHERE (user_id,id,chat_id,chat_epoch,generation)=($1,$2,$5,$6,$7)
       AND state='pending' AND reply IS NULL AND (execution_until IS NULL OR execution_until<=clock_timestamp())`,
      [userId,body.id,token,dispatchLimits.holdSeconds,scope.chatId,scope.chatEpoch,scope.generation]);
     if(resumed.rowCount!==1)return fail('AI_STATE_CHANGED');
     return {row:old,now};
    }
    if(selectedPlanned)return fail('AI_CHAT_PROTOCOL_CHANGED');
    if(!publication)await guardGlobal(db,old.expected,old.input.global);
    if(old.state==='completed'&&publication){
     const verified=await reader!.readPublication(db,old);
     if(!verified.currentPeriodComparisonPolicy||!verified.currentLedgerWindowPolicy)return fail('AI_STATE_CHANGED');
     const head=await savedContext(db);
     if(!head)fail('AI_STATE_CHANGED');
     if(verified.expected.proposalPreview){
      if(!previewApi||!finalSession||!reader||!wantsDraft)return fail('AI_CHAT_PROTOCOL_CHANGED');
      const deadline=performance.now()+5000;
      const answer=await previewApi.reopenRecognitionDraft(db,reader,verified,body.text,recognitionWorkBudget(deadline),authorize);
      if(!answer)return fail('AI_STATE_CHANGED');
      await finalSession(db,deadline);
      return {row:old,now,savedViewReplay:{...verified.stored.reply,answer,result:{...verified.stored.reply.result,replayed:true}}};
     }
     if(applicationArchive||stated||stageLedger){
      // Strict application readback: an old row is never evidence of
      // current access, active lineage, cycle or statement authorization.
      const currentCycle=await analyzerCycle(db,userId);
      if(!isDeepStrictEqual(verified.checkpoint,head)||old.expected.dataRevision!==now.workspace.revision||
       old.expected.erasureRevision!==now.erasureRevision||old.expected.accessRevision!==now.accessRevision||old.expected.timezone!==now.timezone||
       !currentCycle||old.anchorExact!==currentCycle.anchorExact||old.periodExact!==currentCycle.startExact)return fail('AI_STATE_CHANGED');
      await guardGlobal(db,old.expected,old.input.global);
     }
     if(head.head===old.id?!isDeepStrictEqual(head,verified.checkpoint):!await reader!.readPublicationHead(db,head))fail('AI_STATE_CHANGED');
     if(verified.expected.protectedComparisonFreshTopic===recognitionProtectedComparisonFreshTopic){
      if(!writesUnifiedLedgerComparisonViews||!finalSession)return fail('AI_CHAT_PROTOCOL_CHANGED');
      const deadline=performance.now()+5000;
      await reader!.recheckUnifiedFreshTopicReplay(db,head,verified,now,old.request.body.text,
       recognitionWorkBudget(deadline,()=>performance.now()));
      await finalSession(db,deadline);
      return {row:old,now};
     }
     if(verified.expected.depositEdit){
      const cycle=await analyzerCycle(db,userId);
      if(!cycle||cycle.startExact!==old.periodExact||cycle.anchorExact!==old.anchorExact||
       !isDeepStrictEqual(verified.checkpoint,head)||old.expected.dataRevision!==now.workspace.revision||
       old.expected.erasureRevision!==now.erasureRevision||old.expected.accessRevision!==now.accessRevision||
       old.expected.timezone!==now.timezone||!await reader!.exactNativeEditPredecessorLive(db,verified))return fail('AI_STATE_CHANGED');
      await guardGlobal(db,old.expected,old.input.global);
      return {row:old,now};
     }
     if(verified.expected.ownedChoiceVersion){
      const e=verified.expected;
      if(!permitsOwnedChoice(e)||!isDeepStrictEqual(verified.checkpoint,head)||e.dataRevision!==now.workspace.revision||
       e.erasureRevision!==now.erasureRevision||e.accessRevision!==now.accessRevision||e.timezone!==now.timezone||
       !await reader!.ownedChoiceDisclosureCurrent(db,verified))return fail('AI_STATE_CHANGED');
      await guardGlobal(db,e,verified.inputGlobal);
      return {row:old,now};
     }
     if(verified.expected.loanTermsVersion){
      const e=verified.expected;
      const keepsQuestion=e.loanTermsTargetDigest!==undefined&&verified.stored.staged.planDigest===null;
      const active=keepsQuestion?head.head===e.checkpointHead&&head.mac===e.checkpointMac:isDeepStrictEqual(head,verified.checkpoint);
      if(!active||e.dataRevision!==now.workspace.revision||e.erasureRevision!==now.erasureRevision||
       e.accessRevision!==now.accessRevision||e.timezone!==now.timezone||
       e.loanTermsTargetDigest&&!await reader!.loanTermsPredecessorLive(db,verified))return fail('AI_STATE_CHANGED');
      await guardGlobal(db,e,old.input.global);
      return {row:old,now};
     }
     if(verified.expected.recurringHistoryAdapter){
      const e=verified.expected;
      if(!isDeepStrictEqual(verified.checkpoint,head)||e.dataRevision!==now.workspace.revision||
       e.erasureRevision!==now.erasureRevision||e.accessRevision!==now.accessRevision||e.timezone!==now.timezone)return fail('AI_STATE_CHANGED');
      if(!verified.recurringAnswer||!recurringPublication)return fail('AI_STATE_CHANGED');
      // The reader's early time check only bounds expensive catalog/origin
      // work. Sample the authorized transaction's clock again after every
      // awaited replay proof, immediately before releasing the signed view.
      const terminal=(await db.query<{now:Date}>('SELECT clock_timestamp() AS now')).rows[0]?.now;
      if(!terminal||!recurringPublication.recurringHistoryWithinReplayWindow(Date.parse(verified.recordedAt),+terminal,recurringReplayMaxAgeMs))
       return fail('AI_STATE_CHANGED');
      const base=old.reply as NextRecognitionPublicationReply;
      return {row:old,now,recurringReplay:{...base,answer:verified.recurringAnswer,result:{...base.result,replayed:true}}};
     }
     if(isRecognitionGroupedPeriodEdit(verified.stored.staged)){
      const e=verified.expected;
      if(!writesGroupedPeriodEdit||!isDeepStrictEqual(verified.checkpoint,head)||e.dataRevision!==now.workspace.revision||
       e.erasureRevision!==now.erasureRevision||e.accessRevision!==now.accessRevision||e.timezone!==now.timezone)return fail('AI_STATE_CHANGED');
      await guardGlobal(db,e,old.input.global);
      return {row:old,now};
     }
     if(verified.expected.expenseCategoryAdapter){
      const e=verified.expected;
      if(!isDeepStrictEqual(head,verified.checkpoint)||e.dataRevision!==now.workspace.revision||e.erasureRevision!==now.erasureRevision||
         e.accessRevision!==now.accessRevision||e.timezone!==now.timezone)return fail('AI_STATE_CHANGED');
      await guardGlobal(db,e,old.input.global);
      return {row:old,now};
     }
     if(verified.expected.expenseLoanFixture||verified.expected.purchaseAmountAdapter){
      if(!head||!isDeepStrictEqual(head,verified.checkpoint)||old.expected.dataRevision!==now.workspace.revision||
       old.expected.erasureRevision!==now.erasureRevision)return fail('AI_STATE_CHANGED');
      await guardGlobal(db,old.expected,old.input.global);
      return {row:old,now};
     }
     if(verified.expected.sectionChainEdit||verified.expected.sectionChainRestore){
      if(!isDeepStrictEqual(verified.checkpoint,head)||old.expected.dataRevision!==now.workspace.revision||
       old.expected.erasureRevision!==now.erasureRevision)return fail('AI_STATE_CHANGED');
      if(!await reader!.sectionChainPredecessorLive(db,verified))return fail('AI_STATE_CHANGED');
      await guardGlobal(db,old.expected,old.input.global);
      return {row:old,now};
     }
     if(verified.expected.savingsTargetEdit){
      const answer=await reader!.savingsTargetEditAnswer(db,head,verified,now);
      return {row:old,now,editReplay:{...verified.stored.reply,answer,result:{...verified.stored.reply.result,replayed:true}}};
     }
     if(verified.expected.protectedLedgerView){
      if(!permitsProtectedView(verified.expected))return fail('AI_CHAT_PROTOCOL_CHANGED');
      const answer=await reader!.protectedLedgerViewAnswer(db,head,verified,now);
      await finalSession!(db,performance.now()+5000);
      return {row:old,now,savedViewReplay:{...verified.stored.reply,answer,result:{...verified.stored.reply.result,replayed:true}}};
     }
     if(verified.expected.cashInspectionView||verified.expected.loanScheduleView||verified.expected.depositExplanationView){
      const reopen=verified.expected.depositExplanationView?reader!.resultExplanationAnswer:
       verified.expected.loanScheduleView?reader!.loanScheduleAnswer:reader!.cashInspectionAnswer;
      const answer=await reopen(db,head,verified,now);
      if(verified.expected.depositExplanationView===recognitionLoanPairComparisonView){
       if(!finalSession)return fail('AI_STATE_CHANGED');
       await finalSession(db,performance.now()+5000);
      }
      return {row:old,now,savedViewReplay:{id:old.id as string,answer,quota:verified.stored.reply.quota,result:{
        version:recognitionCheckpointVersion,status:'planless',planDigest:null,replayed:true,
        asOfRevision:verified.expected.dataRevision,historical:false,understandingCalls:0}} satisfies NextRecognitionPublicationReply};
     }
     if(old.expected.dataRevision!==now.workspace.revision){
      // A stale-ID replay is display of an already committed answer, never a
      // new calculation, typed Ref, financial version, focus move or cache hit.
      // The old MAC, surviving source dependencies and exact scope were checked
      // above. Never manufacture a historical proof for pre-snapshot receipts.
      const view=await reader!.historicalDisplay(db,head.head,verified,now);
      return {row:old,now,historicalView:view};
     }
     await guardGlobal(db,old.expected,old.input.global);
    }else if(old.state==='completed'){
     // Preserve legacy detached disclosure after data-only updates only for
     // a receipt that records its original erasure authority. Never display
     // a future revision or guess the basis of an old unstamped historical row.
     const asOf=old.expected.dataRevision;
     if(!pgRevision(asOf)||!pgRevision(now.workspace.revision)||BigInt(asOf)>BigInt(now.workspace.revision)||
      asOf!==now.workspace.revision&&!pgRevision(old.expected.erasureRevision))return fail('AI_STATE_CHANGED');
     // Check the authoritative message and committed journal inside the
     // authorized transaction. Never resurrect a removed message from a
     // duplicate private copy, or trust a partial/inconsistent commit.
     const message=(await db.query('SELECT chat_id,question,answer,request FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[userId,body.id])).rows[0];
     const run=(await db.query('SELECT workflow,receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[userId,body.id])).rows[0];
     const originalFingerprint=createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(old.request)).digest('hex');
     if(!message||message.chat_id!==body.chatId||message.question!==body.text||!isDeepStrictEqual(message.request,body)||
       !old.reply||old.reply.id!==body.id||!isDeepStrictEqual(message.answer,old.reply.answer)||run?.workflow!==(old.expected.agent?agentVersion:nextStoreVersion))
      fail('AI_STATE_CHANGED');
     const committed=old.expected.agent?checkedAgentReceipt({version:agentVersion,receipt:run.receipt},originalFingerprint):checkedAssistantReceipt({version:assistantWorkflowVersion,receipt:run.receipt},originalFingerprint);
     const saved=committed.result as unknown as (NextReply&{timings?:NextTimings})|undefined;
     const seal=committed.conversation as unknown as {version?:string;mac?:string}|undefined;
     if(!saved||saved.result?.asOfRevision!==asOf||saved.answer?.generation!==scope.generation||saved.answer.revision!==asOf||
      !seal||seal.version!==nextCheckpointVersion||typeof seal.mac!=='string'||!/^[a-f0-9]{64}$/.test(seal.mac)||(old.expected.agent?!isDeepStrictEqual(old.expected.agent,committed.agent):!validNextReceiptRoute(committed)))fail('AI_STATE_CHANGED');
     const {timings:_timings,...reply}=saved!;
     if(!isDeepStrictEqual(reply,old.reply))fail('AI_STATE_CHANGED');
    }
    if(old.state==='pending'){
     if(old.leaseActive)fail('AI_REQUEST_IN_PROGRESS');
     if(old.expected.goalAdviceVersion===recognitionGoalAdvicePublicationVersion&&!old.expected.goalAdviceTargetDigest){
      if(!applicationArchive||!deterministic||!publication||!reader||!finalSession||transport?.writeGoalAdvice!==true||!validGoalAdviceExpected(old.expected)||
       old.reply!==null||old.chat_id!==scope.chatId||old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation||old.expected.dataRevision!==now.workspace.revision||
       old.expected.erasureRevision!==now.erasureRevision||old.expected.accessRevision!==now.accessRevision||old.expected.timezone!==now.timezone)return fail('AI_STATE_CHANGED');
      const time=await import('./analyzer-recognition-goal-income-time.ts');
      if(!await time.goalNetIncomeConfirmationOpen(db,old.input.now)){
       if(await savedContext(db)||await messageCount(db))return fail('AI_STATE_CHANGED');
       await reader.guardGlobal(db,old.expected,old.input.global);
       const cycle=await analyzerCycle(db,userId);if(!cycle||cycle.startExact!==old.periodExact||cycle.anchorExact!==old.anchorExact)return fail('AI_STATE_CHANGED');
       const pinned=await extractCalculatorAtAdmission(db,old.expected,old.input,old.anchorExact,old.periodExact);
       if(pinned.issued.status!=='issued')return fail('AI_STATE_CHANGED');
       const draft=(await import('./analyzer-recognition-goal-multi-draft.ts')).proveRecognitionGoalAdviceDraft(pinned.issued.source,pinned.basis,pinned.budget);
       if(!draft)return fail('AI_STATE_CHANGED');
       if(draft.missing.length){
        await finalSession(db);
        const api=await import('./analyzer-recognition-goal-income-retirement.ts');
        if(!await api.retireExpiredGoalAdviceOpeningLocked(db,scope,{id:body.id,request,expected:old.expected,storedInput:old.input,sourceBasis:pinned.basis,fingerprint}))return fail('AI_STATE_CHANGED');
        return {isolatedViewCancelled:true as const};
       }
      }
     }
     if(isGoalAdvicePublicationVersion(old.expected.goalAdviceVersion)&&old.expected.goalAdviceTargetDigest){
      if(!applicationArchive||!deterministic||!publication||!reader||!finalSession||transport?.writeGoalAdvice!==true||!validGoalAdviceExpected(old.expected)||
       old.reply!==null||old.chat_id!==scope.chatId||old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation||old.expected.dataRevision!==now.workspace.revision||
       old.expected.erasureRevision!==now.erasureRevision||old.expected.accessRevision!==now.accessRevision||old.expected.timezone!==now.timezone)return fail('AI_STATE_CHANGED');
      const active=await savedContext(db);
      if(!isRecognitionCheckpoint(active)||active.head!==old.expected.checkpointHead||active.mac!==old.expected.checkpointMac)return fail('AI_STATE_CHANGED');
      const previous=await reader.readPublicationHead(db,active),draft=previous?.stored.goalAdvice?.draft;
      if(!previous||!draft||!validGoalAdviceTransition(old.expected,previous.expected,!!draft.missing.length)||recognition!.wire.recognitionDigest(draft)!==old.expected.goalAdviceTargetDigest)return fail('AI_STATE_CHANGED');
      const time=await import('./analyzer-recognition-goal-income-time.ts'),edit=old.expected.goalAdviceTransition==='edit';
      if(!await time.goalNetIncomeConfirmationOpen(db,edit?old.input.now:previous.recordedBasis.asOf)){
       await reader.guardGlobal(db,old.expected,old.input.global);
       const cycle=await analyzerCycle(db,userId);
       if(!cycle||cycle.startExact!==old.periodExact||cycle.anchorExact!==old.anchorExact)return fail('AI_STATE_CHANGED');
       const pinned=await extractCalculatorAtAdmission(db,old.expected,old.input,old.anchorExact,old.periodExact);
       if(pinned.issued.status!=='issued')return fail('AI_STATE_CHANGED');
       const opened=await reader.reopenGoalAdvice(db,previous,pinned.budget);
       if(!opened)return fail('AI_STATE_CHANGED');
       try{
        const api=await import('./analyzer-recognition-goal-multi-draft.ts');
        const candidate=edit?api.proposeRecognitionGoalAdviceEdit(opened.draft,pinned.issued.source,pinned.basis,pinned.budget):api.proposeRecognitionGoalAdviceReply(opened.draft,pinned.issued.source,pinned.basis,pinned.budget);
        if(!candidate)return fail('AI_STATE_CHANGED');
        if(!edit||candidate.missing.length){
         await finalSession(db);
         const {retireExpiredGoalAdviceClaimLocked}=await import('./analyzer-recognition-goal-income-retirement.ts');
         if(!await retireExpiredGoalAdviceClaimLocked(db,scope,{id:body.id,request,expected:old.expected,storedInput:old.input,
          source:active,sourceBasis:edit?pinned.basis:previous.recordedBasis,digest:old.expected.goalAdviceTargetDigest,fingerprint}))return fail('AI_STATE_CHANGED');
         return {isolatedViewCancelled:true as const};
        }
       }finally{opened.retire();}
      }
     }
     if(isGoalConfirmationProtocol(old.expected.clarificationProtocol)){
      // A retry of exactly the authenticated submitted request, never a new
      // request, a different ID or a generic pending-lease cleanup. Only the
      // local no-model ordinary application profile can retire this claim.
      if(!applicationArchive||!deterministic||!publication||!reader||!finalSession||!(old.expected.clarificationProtocol===goalRateClarificationVersion?transport?.writeGoalRateClarification:old.expected.clarificationProtocol===financialPremiseClarificationVersion?financePremiseWriter:transport?.writeGoalNetIncomeClarification)||
       typeof old.expected.clarificationTargetDigest!=='string'||old.reply!==null||old.chat_id!==scope.chatId||
       old.chat_epoch!==scope.chatEpoch||old.generation!==scope.generation||old.expected.dataRevision!==now.workspace.revision||
       old.expected.erasureRevision!==now.erasureRevision||old.expected.accessRevision!==now.accessRevision||old.expected.timezone!==now.timezone)return fail('AI_STATE_CHANGED');
      const active=await savedContext(db);
      if(!isRecognitionCheckpoint(active)||active.head!==old.expected.checkpointHead||active.mac!==old.expected.checkpointMac)return fail('AI_STATE_CHANGED');
      const previous=await reader.readPublicationHead(db,active),original=previous&&reader.calculatorGapFromPublication(previous);
      if(!original||original.pending.version!==goalRateClarificationVersion&&(original.pending.version!==goalNetIncomeClarificationVersion&&original.pending.version!==spendableIncomeClarificationVersion&&original.pending.version!==financialPremiseClarificationVersion)||original.pending.version!==old.expected.clarificationProtocol||original.digest!==old.expected.clarificationTargetDigest)return fail('AI_STATE_CHANGED');
      const time=await import('./analyzer-recognition-goal-income-time.ts');
      if(!await time.goalNetIncomeConfirmationOpen(db,original.originalBasis.asOf)){
       await reader.guardGlobal(db,old.expected,old.input.global);
       const cycle=await analyzerCycle(db,userId);
       if(!cycle||cycle.startExact!==old.periodExact||cycle.anchorExact!==old.anchorExact)return fail('AI_STATE_CHANGED');
       const pinned=await extractCalculatorAtAdmission(db,old.expected,old.input,old.anchorExact,old.periodExact);
       if(pinned.issued.status!=='issued')return fail('AI_STATE_CHANGED');
       const calculator=await import('./analyzer-recognition-calculator-binding.ts');
       const rechecked=original.pending.version===goalRateClarificationVersion?calculator.proposeGoalRateCompletion(original.pending,original.originalLength,original.originalBasis,pinned.issued.source,pinned.basis,pinned.budget):calculator.proposeGoalNetIncomeCompletion(original.pending,original.originalLength,original.originalBasis,pinned.issued.source,pinned.basis,pinned.budget);
       if(rechecked.status!=='completion_proposed')return fail('AI_STATE_CHANGED');
       await finalSession(db);
       const {retireExpiredNetClaimLocked}=await import('./analyzer-recognition-goal-income-retirement.ts');
       const removed=await retireExpiredNetClaimLocked(db,scope,{id:body.id,request,expected:old.expected,storedInput:old.input,
        source:active,sourceBasis:original.originalBasis,digest:original.digest,fingerprint,protocol:original.pending.version});
       if(!removed)return fail('AI_STATE_CHANGED');
       return {isolatedViewCancelled:true as const};
      }
     }
     if(!recognition&&old.expected.legacyReadSettingsRevision!==undefined&&old.expected.legacyReadSettingsRevision!==now.workspace.config_revision)
      return fail('AI_STATE_CHANGED');
     if(publication&&old.expected.cashInspectionView!==undefined){
      if(!isCashInspectionMode(old.expected.cashInspectionView))return fail('AI_STATE_CHANGED');
      if(!transport?.writeCashInspectionView){
       if((await cancelInactiveSavedView(db,body.id)).rowCount!==1)return fail('AI_STATE_CHANGED');
       return {isolatedViewCancelled:true as const};
      }
     }
     if(Object.hasOwn(old.expected,'loanScheduleView')){
      if(!publication||old.expected.loanScheduleView!==recognitionLoanScheduleView)return fail('AI_STATE_CHANGED');
      if(!transport?.writeLoanScheduleView){
       if((await cancelInactiveSavedView(db,body.id,undefined,'loan')).rowCount!==1)return fail('AI_STATE_CHANGED');
       return {isolatedViewCancelled:true as const};
      }
     }
     if(Object.hasOwn(old.expected,'depositExplanationView')){
      if(!publication||!isRecognitionResultExplanationView(old.expected.depositExplanationView))return fail('AI_STATE_CHANGED');
      if(old.expected.depositExplanationView===recognitionLoanPairComparisonView?(!writesLoanTerms||!finalSession):!transport?.writeDepositExplanationView){
       if((await cancelInactiveSavedView(db,body.id,undefined,'deposit_explanation')).rowCount!==1)return fail('AI_STATE_CHANGED');
       return {isolatedViewCancelled:true as const};
      }
     }
     if(markedEdit)await prepareEditAdmission(db,old.expected,old.input,old.anchorExact,old.periodExact);
     if(Object.hasOwn(old.expected,'protectedLedgerView')&&!permitsProtectedView(old.expected))
      return fail('AI_CHAT_PROTOCOL_CHANGED');
     await db.query('UPDATE finance.analyzer_task_request SET execution_token=$3,execution_until=clock_timestamp()+make_interval(secs=>$4) WHERE user_id=$1 AND id=$2',[userId,body.id,token,dispatchLimits.holdSeconds]);
    }
    return {row:old,now};
   }
   // The legacy checkpoint authenticates an entire older session, not the
   // survival of its inputs. Keep its remaining history read-only instead of
   // restoring erased context under a new ID; the client suggests a new chat.
   if(!recognition&&now.erasureRevision!=='0')return fail('AI_CHAT_PROTOCOL_CHANGED');
   // The publication-only guard can admit validated original numeric
   // grouping; no transformed or redacted text can address original spans.
   if(recognition&&!recognitionOriginalPreserved)fail('ANALYZER_SOURCE_TEXT_UNAVAILABLE');
   if((await db.query('SELECT 1 FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 UNION ALL SELECT 1 FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2',[userId,body.id])).rowCount)fail('ACTION_REUSED');
   // The ordinary pending lookup also finds the isolated edit lane. Read
   // it before attempting to open a possibly erased or corrupt active head.
   const pendingRows=(await db.query<{id:string;planned:boolean;edit:boolean;expense:boolean;amount:boolean;category:boolean;recurring:boolean;loanView:boolean;depositView:boolean;depositViewKind:string|null;sectionEdit:boolean;sectionRestore:boolean;depositEdit:boolean;exactEditVersion:string|null}>(`SELECT id,expected ? 'plannedObligationView' AS planned,
    expected ? 'savingsTargetEdit' AS edit,expected ? 'expenseLoanFixture' AS expense,expected ? 'purchaseAmountAdapter' AS amount,expected ? 'expenseCategoryAdapter' AS category,expected ? 'recurringHistoryAdapter' AS recurring,expected ? 'loanScheduleView' AS "loanView",expected ? 'depositExplanationView' AS "depositView",expected->>'depositExplanationView' AS "depositViewKind",expected ? 'sectionChainEdit' AS "sectionEdit",expected ? 'sectionChainRestore' AS "sectionRestore",expected ? 'depositEdit' AS "depositEdit",expected->>'depositEdit' AS "exactEditVersion"
    FROM finance.analyzer_task_request WHERE user_id=$1 AND chat_id=$2 AND state='pending' LIMIT 2`,[userId,body.chatId])).rows;
   if(pendingRows.some(row=>row.recurring))return fail('AI_REQUEST_IN_PROGRESS');
   const solePending=pendingRows.length===1?pendingRows[0]:undefined;
   // An unrelated fresh POST is only a wakeup for this already owned stale
   // claim. Retire before trying to open a lost head, and do not execute the
   // fresh POST in the transaction that creates the retirement tombstone.
   if(reader&&finalSession&&solePending?.depositEdit&&isRecognitionExactNativeEditVersion(solePending.exactEditVersion)&&
     (solePending.exactEditVersion===recognitionDepositEditVersion?writesDepositEdit:writesPercentageEdit)){
    if(solePending.planned||solePending.edit||solePending.expense||solePending.amount||solePending.category||solePending.loanView||solePending.depositView||
     solePending.sectionEdit||solePending.sectionRestore)return fail('AI_REQUEST_IN_PROGRESS');
    const {retireStaleRecognitionDepositEditLocked}=await import('./analyzer-recognition-savings-target-edit-pending.ts');
    if(await retireStaleRecognitionDepositEditLocked(db,scope,solePending.id,key,{reader,triggerId:body.id,
     triggerGlobalRevision:body.globalRevision,originalBinding:binding,checkSession:finalSession,version:solePending.exactEditVersion}))return {isolatedViewCancelled:true as const};
    return fail('AI_REQUEST_IN_PROGRESS');
   }
   const pendingEdit=solePending?.edit&&!solePending.depositEdit&&!solePending.planned&&!solePending.expense&&!solePending.amount&&!solePending.category&&!solePending.loanView&&!solePending.depositView&&!solePending.sectionEdit&&!solePending.sectionRestore?solePending:null;
   const retiredEdit=pendingEdit?await retireStaleEdit(db,pendingEdit.id):false;
   const pendingExpense=solePending&&(Number(solePending.expense)+Number(solePending.amount)+Number(solePending.category)===1)&&!solePending.depositEdit&&
    !solePending.planned&&!solePending.edit&&!solePending.loanView&&!solePending.depositView&&!solePending.sectionEdit&&!solePending.sectionRestore?solePending:null;
   let retiredExpense=false;
   if(pendingExpense&&publication&&provider?.environment==='test'&&provider.policy.projectId.startsWith('test/')){
    // A follow-up or rollback can clear exactly one owned, inactive,
    // unpaid probe. Never take over, and never unblock around a live or
    // ambiguous owner. Both this and the final admission hold the chat lock.
    const r=(await db.query<{id:string;request:unknown}>(`SELECT id,request FROM finance.analyzer_task_request
      WHERE (user_id,id,chat_id,chat_epoch,generation)=($1,$2,$3,$4,$5) AND state='pending'
       AND (execution_until IS NULL OR execution_until<=clock_timestamp()) FOR UPDATE`,
      [userId,pendingExpense.id,scope.chatId,scope.chatEpoch,scope.generation])).rows[0];
    if(r&&recognition)retiredExpense=await cancelInactiveRecognitionExpenseLoan(db,scope,r,nextStoreVersion,recognitionCheckpointVersion,
      recognition.dispatch.recognitionContract.transportVersion,key,pendingExpense.category?'expenseCategoryAdapter':pendingExpense.amount?'purchaseAmountAdapter':'expenseLoanFixture');
   }
   const priorContext=await (async()=>{
    const global=await analyzerTaskContext(db,userId,{generation:body.generation});
    if(global.revision!==body.globalRevision||(await db.query('SELECT invalidated FROM finance.analyzer_globals WHERE user_id=$1',[userId])).rows[0].invalidated)fail('AI_CONTEXT_CHANGED');
    if(pendingEdit&&!retiredEdit||pendingExpense&&!retiredExpense)return fail('AI_REQUEST_IN_PROGRESS');
    const checkpoint=await savedContext(db),count=await messageCount(db);
    if(count>=maxStoredMessages)fail('MESSAGE_LIMIT');if(!checkpoint&&count)fail('AI_CHAT_PROTOCOL_CHANGED');
    // Only the current goal publication can arbitrate an overlapping text
    // signal. Read the owner-scoped marker as a discriminator, not as an
    // authority; the existing signed reader must authenticate it before
    // suppressing the ordinary edit lane. Old calculator edits still query
    // their subject only in their established admission path.
    let previous:NonNullable<Awaited<ReturnType<NonNullable<typeof reader>['readPublicationHead']>>>|null=null;
    if(checkpoint&&publication&&selectedEdit&&overlappingGoalAdviceEdit){
     const marker=(await db.query<{version:unknown}>(`SELECT expected->>'goalAdviceVersion' AS version FROM finance.analyzer_task_request
      WHERE (user_id,id,chat_id,chat_epoch,generation)=($1,$2,$3,$4,$5) AND state='completed'`,[userId,checkpoint.head,scope.chatId,scope.chatEpoch,scope.generation])).rows[0];
     if(isGoalAdvicePublicationVersion(marker?.version)){
      previous=await reader!.readPublicationHead(db,checkpoint,true);
      if(!previous||!previous.stored.goalAdvice||previous.expected.goalAdviceVersion!==marker.version)return fail('AI_STATE_CHANGED');
      releaseLegacyEditForGoalAdvice();
     }
    }
    if(checkpoint&&publication&&!selectedEdit&&!previous)previous=await reader!.readPublicationHead(db,checkpoint,true);
    if(checkpoint&&publication&&!selectedEdit&&!previous)fail('AI_STATE_CHANGED');
    const at=(await db.query('SELECT clock_timestamp() AS now')).rows[0].now as Date;
    const cycle=await analyzerCycle(db,userId);if(!cycle)fail('AI_BUDGET_PERIOD_REQUIRED');
    return {checkpoint,count,previous,global,at,cycle};
   })().catch(error=>{
    if((retiredEdit||retiredExpense)&&error instanceof HttpError&&error.status===409)
     return {denied:error.code==='AI_STATE_CHANGED'?'AI_CHAT_PROTOCOL_CHANGED':error.code};
    throw error;
   });
   // A bad current scope/head remains deny-only. Keep the expired stale edit
   // retired rather than rolling it back when this separate read cannot open.
   if('denied' in priorContext)return {retiredEditDenied:priorContext.denied!};
   const {checkpoint,count,previous,global,at,cycle}=priorContext;
   if(checkpoint&&!publication)restoreNextSessionForStore(scope,checkpoint,key,body.generation);
   const calendar=profileCalendar(at,now.timezone);
   const input={now:at.toISOString(),date:calendar.currentDate,timezone:now.timezone,global};
   const expected:Expected={...(newAgent?{agent:newAgent,agentAuthority:'action-owned/4' as const}:{}),checkpointMac:checkpoint?.mac??null,...(publication?{checkpointHead:checkpoint?.head??null,recognitionScopeVersion:1 as const}:{}),
    globalRevision:global.revision,dataRevision:now.workspace.revision,accessRevision:now.accessRevision,erasureRevision:now.erasureRevision,timezone:now.timezone,
    ...(!recognition&&pgRevision(now.workspace.config_revision)?{legacyReadSettingsRevision:now.workspace.config_revision}:{})};
   const gap=previous&&reader!.calculatorGapFromPublication(previous);
   if(scopedBudgetedWriter){
    if(checkpoint||count!==0||previous||gap)return fail('AI_CHAT_PROTOCOL_CHANGED');
    // Known unsupported/partial targets are rejected before creating a lease
    // or issuing a price quote. Neither the local-only route nor D51's
    // non-publishing diagnostic can borrow this scope.
    await prepareBudgetedScopedCompoundSource(db,expected,input,cycle.anchorExact,cycle.startExact);
   }
   const sameClarificationBasis=previous&&previous.expected.erasureRevision===expected.erasureRevision&&
    previous.expected.accessRevision===expected.accessRevision&&previous.expected.dataRevision===expected.dataRevision&&
    previous.expected.timezone===expected.timezone&&isDeepStrictEqual(previous.inputGlobal,input.global)&&
    recognitionHasUnfilteredLedgerScope(previous.recordedBasis);
   const requestedGoalBudget=!!(applicationArchive&&deterministic&&transport?.writeGoalAdvice===true&&writesUnifiedLedgerComparisonViews&&
    previous?.stored.goalAdvice&&isGoalAdvicePublicationVersion(previous.expected.goalAdviceVersion)&&
    (await import('./analyzer-recognition-goal-budget-candidate-source.ts')).potentialRecognitionGoalBudgetCandidate(body.text));
   const requestedGoalAdoption=!!(applicationArchive&&deterministic&&transport?.writeGoalAdvice===true&&writesUnifiedLedgerComparisonViews&&
    (await import('./analyzer-recognition-goal-budget-adoption.ts')).potentialRecognitionGoalBudgetAdoption(body.text));
   const requestedGoalEdit=!!(applicationArchive&&deterministic&&transport?.writeGoalAdvice===true&&writesUnifiedLedgerComparisonViews&&
    previous?.expected.protectedLedgerView===recognitionApplicationGoalBudgetAdoptionView&&
    (await import('./analyzer-recognition-goal-multi-draft.ts')).potentialRecognitionGoalAdviceEdit(body.text));
   if(requestedGoalEdit){
    const digest=previous&&reader!.currentGoalBudgetDigest(previous,true);
    if(!previous||!digest||!sameClarificationBasis||!checkpoint||gap||wantsDraft)return fail('AI_STATE_CHANGED');
    expected.protectedLedgerView=recognitionApplicationGoalBudgetEditView;expected.protectedComparisonProfile=recognitionUnifiedProtectedComparisonProfile;expected.goalBudgetParentDigest=digest;
   }else if(requestedGoalAdoption){
    const digest=previous&&reader!.currentGoalBudgetDigest(previous);
    if(!previous||!digest||!sameClarificationBasis||!checkpoint||gap||wantsDraft)return fail('AI_STATE_CHANGED');
    expected.protectedLedgerView=recognitionApplicationGoalBudgetAdoptionView;expected.protectedComparisonProfile=recognitionUnifiedProtectedComparisonProfile;expected.goalBudgetParentDigest=digest;
   }else if(requestedGoalBudget){
    if(!previous||!sameClarificationBasis||!checkpoint||gap||wantsDraft)return fail('AI_STATE_CHANGED');
    expected.protectedLedgerView=recognitionApplicationGoalBudgetView;expected.protectedComparisonProfile=recognitionUnifiedProtectedComparisonProfile;
    expected.goalBudgetParentDigest=recognition!.wire.recognitionDigest(previous.stored.goalAdvice!.draft);
   }else if(applicationArchive&&deterministic&&transport?.writeGoalAdvice===true){
    const sourceApi=await import('./analyzer-recognition-goal-multi-draft.ts');
    if(previous&&isGoalAdvicePublicationVersion(previous.expected.goalAdviceVersion)&&previous.stored.goalAdvice?.draft.missing.length&&!(await import('./analyzer-recognition-new-topic.ts')).potentialRecognitionNewTopic(body.text)){
     expected.goalAdviceVersion=previous.expected.goalAdviceVersion;expected.goalAdviceTargetDigest=recognition!.wire.recognitionDigest(previous.stored.goalAdvice.draft);
     if(expected.goalAdviceVersion===recognitionGoalAdviceEditPublicationVersion)expected.goalAdviceTransition='clarify';
     await prepareGoalAdviceAdmission(db,expected,input,cycle.anchorExact,cycle.startExact,previous);
    }else if(previous&&isGoalAdvicePublicationVersion(previous.expected.goalAdviceVersion)&&previous.stored.goalAdvice?.draft&&!previous.stored.goalAdvice.draft.missing.length&&sourceApi.potentialRecognitionGoalAdviceEdit(body.text)){
     expected.goalAdviceVersion=recognitionGoalAdviceEditPublicationVersion;expected.goalAdviceTransition='edit';expected.goalAdviceTargetDigest=recognition!.wire.recognitionDigest(previous.stored.goalAdvice.draft);
     await prepareGoalAdviceAdmission(db,expected,input,cycle.anchorExact,cycle.startExact,previous);
    }else if(!checkpoint&&count===0&&sourceApi.potentialRecognitionGoalAdviceOpening(body.text)){
     expected.goalAdviceVersion=recognitionGoalAdvicePublicationVersion;
     if(!await prepareGoalAdviceAdmission(db,expected,input,cycle.anchorExact,cycle.startExact))delete expected.goalAdviceVersion;
    }
   }
   const pendingFamily=previous&&freshClarificationParent(previous);
   let retainedScalarProbe:Awaited<ReturnType<typeof extractCalculatorAtAdmission>>|undefined;
   if(!requestedGoalEdit&&!requestedGoalBudget&&!requestedGoalAdoption&&applicationArchive&&deterministic&&transport?.allowFreshCalculatorTopic===true&&!expected.goalAdviceVersion&&previous&&isClarificationCalculatorOwner(pendingFamily)){
    const marker=(await import('./analyzer-recognition-new-topic.ts')).potentialRecognitionNewTopic(body.text);
    // Without a discourse reset only a wholly authored C04 calculator from a different owner can take focus.
    expected.clarificationFreshCalculator=marker?clarificationFreshCalculatorVersion:clarificationCrossCalculatorVersion;
    if(!marker)expected.clarificationFreshCalculatorFromOwner=pendingFamily;
    const probe=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
    const proof=probe.issued.status==='issued'&&(await import('./analyzer-recognition-calculator-binding.ts')).bindRecognitionFreshAfterClarification(probe.issued.source,probe.basis,probe.budget);
    if(proof&&proof.status==='proven')await prepareFreshAfterClarification(db,expected,input,cycle.anchorExact,cycle.startExact,previous,{a:probe,proof});
    else{
     revokeIssuedHandle?.();revokeIssuedHandle=undefined;
     if(marker)return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
     delete expected.clarificationFreshCalculator;delete expected.clarificationFreshCalculatorFromOwner;
     retainedScalarProbe=probe;
    }
   }
   if(selectedDepositEdit){
    if(!checkpoint||!previous||!sameClarificationBasis||gap||!pgRevision(expected.erasureRevision))
     return fail('AI_STATE_CHANGED');
    expected.depositEdit=selectedExactEditVersion;
    await prepareDepositEditAdmission(db,expected,input,cycle.anchorExact,cycle.startExact,previous);
   }
   if(wantsDraft){
    const structured=!!structuredCatalogue&&!checkpoint&&!previous&&count===0&&!gap;
    if(structured){expected.proposalPreview=recognitionStructuredCataloguePreview;
     if(structuredCatalogue.kind==='revise_rule_merchant'&&catalogProof?.explicitlyRequestsRuleMatchPopulation(body.text))expected.ruleMatchPopulation=recognitionRuleMatchPopulation;
    }
    else{
     if(!fixedDraft&&!catalogDraft&&!previewOperand?.explicitRecognitionSelectionAssignment(body.text)||!checkpoint||!previous||!sameClarificationBasis||gap||
      (relationDraft?!fixedProof?.isRelationSelectionParent(previous.expected):!previous.expected.ownedChoiceVersion||!permitsOwnedChoice(previous.expected)))
      return fail('ANALYZER_PROPOSAL_PREVIEW_UNAVAILABLE');
     expected.proposalPreview=relationDraft?recognitionRelationProposalPreview:fixedDraft?recognitionFixedProposalPreview:catalogDraft?catalogProof!.cataloguePreviewVersion(catalogDraft):recognitionProposalDraftOutput;
    }
    await readDraft(db,expected,input,cycle.anchorExact,cycle.startExact);
   }else if(previous?.expected.ownedChoiceVersion){
    if(!ownedChoiceApi||!checkpoint||!sameClarificationBasis||!permitsOwnedChoice(previous.expected))return fail('AI_STATE_CHANGED');
    const parent=reader!.ownedChoiceParent(previous);
    // A wholly stated fresh deposit does not consume any prior fields. It
    // may replace the active question even if its answer window has expired.
    if(previous.expected.ownedChoiceVersion===recognitionDepositCapitalizationChoice&&/вклад|депозит/iu.test(body.text)){
     const a=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
     if(a.issued.status==='issued'){
      const calculator=await import('./analyzer-recognition-calculator-binding.ts');
      const proof=calculator.bindRecognitionCalculatorQuery(a.issued.source,a.basis,a.budget);
      if(proof.status==='proven'&&proof.node.operation==='deposit'){
       independentFreshCalculator={source:a.issued.source,proof};
       admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
      }else{
       (await import('./analyzer-recognition-extraction-source.ts')).retireRecognitionExtractionSource(a.issued.source);
       revokeIssuedHandle=undefined;
      }
     }
    }
    if(!independentFreshCalculator){
     const continuesLedgerTotal=!parent&&writesProtectedLedgerViews&&reader!.protectedLedgerTotalOrigin(previous)&&
      (ledgerMerchantRegroupSource(body.text)||potentialProtectedLedgerView(body.text)==='merchant_report_total_operations')&&
      await recognitionProtectedLedgerDatabaseCurrent(db,userId);
     const continuesMerchantTotal=!parent&&writesProtectedLedgerViews&&previous.expected.ownedChoiceMerchantGroups===true&&
      potentialProtectedLedgerView(body.text)==='merchant_report_total_operations'&&
      await reader!.ownedChoiceDisclosureCurrent(db,previous)&&await recognitionProtectedLedgerDatabaseCurrent(db,userId);
     if(parent){
      expected.ownedChoiceVersion=parent.draft.version;expected.ownedChoiceTargetDigest=parent.digest;
      if(parent.draft.version===recognitionLedgerOutputChoice&&writesProtectedLedgerViews&&ledgerMerchantRegroupSource(body.text))
       expected.ownedChoiceMerchantGroups=true;
      if(!await prepareOwnedChoiceAdmission(db,expected,input,cycle.anchorExact,cycle.startExact,parent))return fail('AI_STATE_CHANGED');
     }else if(!continuesLedgerTotal&&!continuesMerchantTotal&&(!transport?.writeDepositExplanationView||
         !(await import('./analyzer-recognition-deposit-explanation.ts')).potentialRecognitionDepositExplanation(body.text))){
      return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
     }
    }
   }else if(writesCoordinatedLedgerChoice){
    // This isolated path is closed, not a cheap hint for the ordinary
    // recognizer. An unproved partition never runs either branch.
    if(!ownedChoiceApi||checkpoint||count!==0)return fail('AI_STATE_CHANGED');
    expected.ownedChoiceVersion=recognitionCoordinatedLedgerChoice;
    if(!await prepareOwnedChoiceAdmission(db,expected,input,cycle.anchorExact,cycle.startExact))return fail('AI_STATE_CHANGED');
   }else if(writesApplicationList&&!checkpoint&&count===0&&
    (await import('./analyzer-recognition-scoped-list-source.ts')).potentialApplicationScopedList(body.text)){
    // Defer this distinct source-bound predicate to the ordinary protected
    // admission below. Never issue the period-only /1 or proposal authority.
   }else if(writesApplicationList&&!checkpoint&&count===0&&
    /(?:^|\s)список\s+(?:(?:расходных|доходных)\s+)?операций(?:[\s,.!?]|$)/iu.test(body.text)){
    // A hint only: the whole issued source must separately prove list + metric + precisely one period.
    // In particular, do not silently discard a filter or interpret an unproved list as a total.
    expected.applicationOperationList=applicationOperationListProfile;
    expected.ownedChoiceVersion=recognitionLedgerOutputChoice;expected.ownedChoiceStandalone=true;
    if(!await prepareOwnedChoiceAdmission(db,expected,input,cycle.anchorExact,cycle.startExact))
     return fail('ANALYZER_OPERATION_LIST_SCOPE_REQUIRED');
   }else if(writesOwnedChoice&&ownedChoiceApi&&!checkpoint&&count===0){
    const candidate=ownedChoiceApi.potentialOwnedChoice(body.text);
    if(candidate){
     expected.ownedChoiceVersion=candidate;
     let admitted=false;
     if(candidate===recognitionLedgerOutputChoice&&/список/iu.test(body.text)){
      expected.ownedChoiceStandalone=true;
      admitted=await prepareOwnedChoiceAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
      if(!admitted)delete expected.ownedChoiceStandalone;
     }
     if(!admitted&&!await prepareOwnedChoiceAdmission(db,expected,input,cycle.anchorExact,cycle.startExact))delete expected.ownedChoiceVersion;
    }
   }
   if(previous?.expected.loanTermsVersion&&!expected.clarificationFreshCalculator){
    const target=reader!.loanTermsParent(previous);
    if(!writesLoanTerms||!sameClarificationBasis||!pgRevision(expected.erasureRevision))return fail('AI_STATE_CHANGED');
    if(target){
     expected.loanTermsVersion=target.gap.version;expected.loanTermsTargetDigest=target.digest;
     if(!await prepareLoanTermsAdmission(db,expected,input,cycle.anchorExact,cycle.startExact,previous))return fail('AI_STATE_CHANGED');
     if((loanTermsC10?.kind==='currency'||loanTermsC10?.kind==='information')&&count>=maxStoredMessages-1)return fail('MESSAGE_LIMIT');
    }else if(previous.stored.reply.answer.report?.sections.length===2&&
      (await import('./analyzer-recognition-loan-pair-view.ts')).potentialRecognitionLoanPairComparison(body.text)){
     if(!checkpoint||!recognitionOriginalPreserved||!finalSession||gap||Object.keys(expected).some(k=>!['checkpointHead','checkpointMac',
       'recognitionScopeVersion','erasureRevision','globalRevision','dataRevision','accessRevision','timezone'].includes(k)))
      return fail('AI_STATE_CHANGED');
     expected.depositExplanationView=recognitionLoanPairComparisonView;
     const a=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
     if(a.issued.status!=='issued'||!await reader!.prepareResultExplanationView(db,checkpoint,previous,a.issued.source,a.basis,a.budget))
      return fail('AI_STATE_CHANGED');
     admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
    }else{
     // A completed answer is not another gap. Only a wholly independent,
     // explicit new calculation can advance it. No previous money or term
     // may be used, even as a default. Incompatible text creates no claim.
     if(transport?.allowFreshCalculatorTopic!==true||!body.text.includes(':')||gap||!checkpoint||
      !previous.expected.loanTermsTargetDigest||previous.stored.reply.result.status!=='ok'||
      !previous.stored.staged.planDigest||!await reader!.loanTermsPredecessorLive(db,previous))return fail('AI_STATE_CHANGED');
     const a=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
     if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
     const fresh=await import('./analyzer-recognition-calculator-binding.ts');
     const proof=fresh.bindRecognitionCalculatorNewTopic(a.issued.source,a.basis,a.budget);
     if(proof.status!=='proven')return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
     independentFreshCalculator={source:a.issued.source,proof};
     admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
    }
   }else if(writesLoanTerms&&!checkpoint&&count===0&&!expected.goalAdviceVersion){
    const two=await import('./analyzer-recognition-loan-two-confirmations.ts');
    if(two.possibleLoanTwoConfirmations(body.text)){
     expected.loanTermsVersion=loanTwoConfirmationsVersion;
     if(!await prepareLoanTermsAdmission(db,expected,input,cycle.anchorExact,cycle.startExact))delete expected.loanTermsVersion;
    }
    if(!expected.loanTermsVersion&&(await import('./analyzer-recognition-calculator-binding.ts')).possibleRecognitionLoanTermsOpening(body.text)){
     expected.loanTermsVersion=loanTermsGapVersion;
     if(!await prepareLoanTermsAdmission(db,expected,input,cycle.anchorExact,cycle.startExact))delete expected.loanTermsVersion;
    }
   }
   if(recurringFixture){
    if(checkpoint||count!==0||gap||!recurring||!recurringPublication||!recognitionOriginalPreserved||
     !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_CHAT_PROTOCOL_CHANGED');
    expected.recurringHistoryAdapter=recurringHistoryAdapterVersion;
    if(!recurringPublication.validSyntheticRecurringExpected(expected))return fail('AI_CHAT_PROTOCOL_CHANGED');
    const a=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
    if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
    const grant=recurring.bindHistoricalRecurringGrant(a.issued.source,a.basis,a.budget);
    if(!grant)return fail('AI_STATE_CHANGED');
    const observed=await recurring.readHistoricalRecurringObservation(db,grant,a.budget);
    if('reason'in observed||!recurringPublication.historicalRecurringBody(observed.value,grant))return fail('DEPENDENCY_UNAVAILABLE');
    recurringAdmission={grant,observed};
    admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
   }
   if(selectedCategory){
    if(checkpoint||count!==0||gap||!recognitionOriginalPreserved)return fail('AI_CHAT_PROTOCOL_CHANGED');
    expected.expenseCategoryAdapter=expenseCategoryAdapterVersion;
    const a=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
    if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
    const {bindRecognitionExpenseCategoryGrant}=await import('./analyzer-recognition-expense-category-publication.ts');
    categoryAdmission=bindRecognitionExpenseCategoryGrant(a.issued.source,a.basis,a.budget)??undefined;
    if(!categoryAdmission)return fail('AI_STATE_CHANGED');
    admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
   }
   if(selectedAmount){
    if(checkpoint||count!==0||gap||!recognitionOriginalPreserved)return fail('AI_CHAT_PROTOCOL_CHANGED');
    expected.purchaseAmountAdapter=purchaseAmountAdapterVersion;
    const a=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
    if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
    const {bindRecognitionPurchaseAmount}=await import('./analyzer-recognition-purchase-amount.ts');
    const proof=bindRecognitionPurchaseAmount(a.issued.source,a.basis,a.budget);
    if(!proof||proof.status!=='proven'||!['purchase_list','purchase_sum'].includes(proof.view))return fail('AI_STATE_CHANGED');
    amountAdmission={source:a.issued.source,proof};
    admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
   }
   if(selectedExpense){
    if(checkpoint||count!==0||gap)return fail('AI_CHAT_PROTOCOL_CHANGED');
    expected.expenseLoanFixture=selectedExpenseVersion!;
    await prepareExpenseAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
   }
   if(selectedEdit){
    if(gap||!checkpoint)return fail('AI_STATE_CHANGED');
    expected.savingsTargetEdit=selectedEditVersion;
    await prepareEditAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
   }
   if(selectedPlanned){
    if(gap)return fail('AI_CHAT_PROTOCOL_CHANGED');
    expected.plannedObligationView='planned_obligation_list';
    await preparePlannedAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
   }
   // The accepted net monthly declaration belongs to one signed question.
   // The same or a new standalone monetary declaration under a different
   // request ID is not a request for a second budget or a new planless head.
   // A fully reformulated task is not a literal and remains eligible for its
   // normal routing; same-ID retries already followed signed replay above.
   if(!gap&&publication&&isGoalConfirmationProtocol(previous?.expected.clarificationProtocol)&&previous&&body.text.length<=256&&(body.text.includes(':')||previous.expected.clarificationProtocol===financialPremiseClarificationVersion)){
    const probe=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
    if(probe.issued.status==='issued'){
     const calculator=await import('./analyzer-recognition-calculator-binding.ts');
     try{const kind=previous.stored.reply.answer.calculation?.kind;
      if(previous.expected.clarificationProtocol===financialPremiseClarificationVersion&&contractOwner(kind)&&contractPremiseReply(kind,probe.issued.source,probe.budget)||
       (previous.expected.clarificationProtocol===goalNetIncomeClarificationVersion&&kind==='goal_budget_gap'||previous.expected.clarificationProtocol===spendableIncomeClarificationVersion&&spendOwner(kind))&&calculator.proveRecognitionGoalBudgetNetIncomeLiteral(probe.issued.source,probe.budget)||
       previous.expected.clarificationProtocol===goalRateClarificationVersion&&(kind==='savings_goal'||kind==='goal_term')&&calculator.goalRateAnswerLiteral(kind,probe.issued.source,probe.budget).status==='literal_proposal')
      return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');}
     finally{(await import('./analyzer-recognition-extraction-source.ts')).retireRecognitionExtractionSource(probe.issued.source);}
    }
   }
   if(gap&&!expected.clarificationFreshCalculator&&isStrictCalculatorProtocol(gap.pending.version)){
    // Reject a revoked target before it can fall through to ordinary topic
    // recognition or silently replace the still-authenticated question.
    if(!sameClarificationBasis||!pgRevision(expected.erasureRevision))return fail('AI_STATE_CHANGED');
    expected.clarificationProtocol=gap.pending.version;
   }
   if(gap&&!expected.clarificationFreshCalculator&&sameClarificationBasis){
    // Per-chat advisory and workspace locks are both held. The durable
    // challenge includes the exact active head, MAC and target digest.
    expected.clarificationTargetDigest=gap.digest;
    if(isStrictCalculatorProtocol(gap.pending.version)||body.text.includes(':'))
     admissionSource=await bindAdmittedCalculatorReply(db,gap.pending,gap.originalLength,gap.originalBasis,expected,input,cycle.anchorExact,cycle.startExact,retainedScalarProbe);
   }
   if(selectedSectionEdit||selectedSectionRestore){
    if(!checkpoint||!previous||!recognitionOriginalPreserved||gap||expected.clarificationTargetDigest||expected.clarificationProtocol||
     expected.plannedObligationView||expected.expenseLoanFixture||expected.purchaseAmountAdapter||expected.expenseCategoryAdapter||expected.savingsTargetEdit)
     return fail('AI_STATE_CHANGED');
    if(selectedSectionEdit)expected.sectionChainEdit=recognitionSectionChainEditVersion;
    else expected.sectionChainRestore=recognitionSectionChainRestoreVersion;
    await prepareSectionEditAdmission(db,expected,input,cycle.anchorExact,cycle.startExact,checkpoint,previous);
   }
   if(publication&&transport?.writeLoanScheduleView===true&&recognitionOriginalPreserved&&body.text.length<=256&&
     body.text.toLocaleLowerCase('ru').includes('график')){
    const {potentialRecognitionLoanScheduleView}=await import('./analyzer-recognition-loan-schedule-view-source.ts');
    if(potentialRecognitionLoanScheduleView(body.text)){
     if(!checkpoint||!previous||gap||expected.clarificationTargetDigest||expected.clarificationProtocol||
      expected.plannedObligationView||expected.expenseLoanFixture||expected.purchaseAmountAdapter||expected.expenseCategoryAdapter||expected.savingsTargetEdit||
      previous.expected.loanScheduleView||previous.stored.reply.answer.calculation?.kind!=='loan')return fail('AI_STATE_CHANGED');
     expected.loanScheduleView=recognitionLoanScheduleView;
     const a=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
     if(a.issued.status!=='issued'||!await reader!.prepareLoanScheduleView(db,checkpoint,previous,a.issued.source,a.basis,a.budget))
      return fail('AI_STATE_CHANGED');
     admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
    }
   }
   if(!selectedPlanned&&publication&&transport?.writeCashInspectionView===true){
    const {potentialRecognitionCashInspectionSource}=await import('./analyzer-recognition-cash-scenario-inspection.ts');
    // Only the *current verified* subject, not merely a nonempty chat, is a
    // reason to interpret an unqualified reserve as a manual continuation.
    // These scalar markers select admission, never authorize reading a value.
    // For a stale native/view candidate keep the full rejecting proof below;
    // never scan backwards to an older calculation.
    const manualTopic=!!previous&&(isCashInspectionMode(previous.expected.cashInspectionView)||
     previous.stored.reply.answer.calculation?.kind==='cash_schedule');
    const candidate=potentialRecognitionCashInspectionSource(body.text,manualTopic);
    if(candidate){
     if(!checkpoint||!previous||expected.clarificationTargetDigest||expected.clarificationProtocol)return fail('AI_STATE_CHANGED');
     expected.cashInspectionView=candidate;
     const a=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
     if(a.issued.status!=='issued'||!await reader!.prepareCashInspection(db,checkpoint,previous,a.issued.source,a.basis,a.budget))
      return fail('AI_STATE_CHANGED');
     admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
    }
   }
   if(publication&&transport?.writeDepositExplanationView===true&&recognitionOriginalPreserved&&body.text.length<=256){
    const {potentialRecognitionResultExplanation}=await import('./analyzer-recognition-explanation-intent.ts');
    const owner=recognitionResultExplanationOwner(previous?.expected.depositExplanationView)??
      (previous?.stored.reply.answer.calculation?.kind==='loan'?'loan':'deposit');
    const view=potentialRecognitionResultExplanation(body.text,owner);
    if(view){
     if(!checkpoint||!previous||gap||Object.keys(expected).some(k=>!['checkpointHead','checkpointMac','recognitionScopeVersion','erasureRevision',
       'globalRevision','dataRevision','accessRevision','timezone'].includes(k)))return fail('AI_STATE_CHANGED');
     expected.depositExplanationView=view;
     const a=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
     if(a.issued.status!=='issued'||!await reader!.prepareResultExplanationView(db,checkpoint,previous,a.issued.source,a.basis,a.budget))
      return fail('AI_STATE_CHANGED');
     admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
    }
   }
   // An editable first-turn admission error, not a signed pending question.
   // The role is unknowable from a catalog hit; no financial read or run is opened.
   if(writesProtectedLedgerViews&&!writesCategoryComparisonView&&!writesCategoryComparisonHistoryView&&!writesExpenseEntityComparisonView&&(!writesUnifiedLedgerComparisonViews||applicationArchive)&&recognitionOriginalPreserved&&!checkpoint&&!count&&!gap&&!Object.keys(global.filter).length&&
    (await import('./analyzer-recognition-named-category-share-source.ts')).needsRecognitionNamedShareRestatement(
     body.text,calendar.currentDate,now.timezone,recognitionWorkBudget(performance.now()+1000)))
    return fail('ANALYZER_SHARE_NAME_ROLE_REQUIRED');
   // The opt-in unified mode must prove one and only one complete route on
   // the whole immutable source. Never fall through to a different writer.
   let selectedUnifiedView:Expected['protectedLedgerView'],unifiedSource:Awaited<ReturnType<typeof extractCalculatorAtAdmission>>|undefined;
   // The application also owns existing native calculator/clarification
   // families. A comparison can only arise from a complete, unambiguous
   // catalogue proof. A failed comparison never falls into a different engine.
   if(!requestedGoalEdit&&!requestedGoalAdoption&&!requestedGoalBudget&&!wantsDraft&&writesUnifiedLedgerComparisonViews&&(!applicationArchive||previous?.expected.protectedLedgerView||
    previous?.expected.protectedComparisonFreshTopic||!gap&&validUnifiedRecognitionOrdinaryExpected(expected))){
    if(gap||previous?.expected.protectedComparisonFreshTopic||!validUnifiedRecognitionOrdinaryExpected(expected))
     return fail('AI_STATE_CHANGED');
    const probe=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
    if(probe.issued.status!=='issued')return fail('ANALYZER_SOURCE_TEXT_UNAVAILABLE');
    const routes=await import('./analyzer-recognition-private-comparison-route.ts');
    const selected=(applicationArchive?routes.selectRecognitionApplicationComparisonRoute:routes.selectRecognitionPrivateComparisonRoute)(
     probe.issued.source,probe.basis,probe.budget);
    if(selected.status==='deny'){
     if(applicationArchive&&(await import('./analyzer-recognition-application-causal-source.ts')).potentialApplicationCausalUnion(body.text))return fail('AI_STATE_CHANGED');
     if(applicationArchive&&((await import('./analyzer-recognition-scoped-list-source.ts')).potentialApplicationScopedList(body.text)||
      (await import('./analyzer-recognition-relation-selection-source.ts')).potentialApplicationRelationSelection(body.text)))return fail('ANALYZER_OPERATION_LIST_SCOPE_REQUIRED');
     if(!applicationArchive||previous?.expected.protectedLedgerView||selected.reason!=='out_of_closed_allowlist')
      return fail('AI_STATE_CHANGED');
     // Not a candidate for this family. Continue the existing same-engine
     // C04 proof on the same immutable source, never legacy/model dispatch.
     admissionSource={frame:probe.frame,issued:probe.issued,catalogSource:probe.catalogSource};
    }else if(previous?.expected.protectedLedgerView){
     if(!checkpoint||selected.status!=='ordinary'||previous.expected.protectedComparisonProfile!==recognitionUnifiedProtectedComparisonProfile)
      return fail('AI_STATE_CHANGED');
     const {readRecognitionFreshOrdinaryAfterProtected}=await import('./analyzer-recognition-fresh-ordinary-after-protected.ts');
     if(!readRecognitionFreshOrdinaryAfterProtected(probe.issued.source,probe.basis,selected,probe.budget))return fail('AI_STATE_CHANGED');
     revokeIssuedHandle?.();revokeIssuedHandle=undefined;
     expected.protectedComparisonFreshTopic=recognitionProtectedComparisonFreshTopic;
     const child=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact,false,probe);
     await prepareUnifiedFreshTopic(db,expected,now,child,previous);
    }else if(selected.status==='ordinary'||selected.status==='native_period_totals')admissionSource={frame:probe.frame,issued:probe.issued,catalogSource:probe.catalogSource};
    else{
     if(applicationArchive&&!isApplicationProtectedComparisonView(selected.view))return fail('AI_STATE_CHANGED');
     if(selected.phase!=='candidate_unstamped')return fail('AI_STATE_CHANGED');
     selectedUnifiedView=selected.view;
     revokeIssuedHandle?.();revokeIssuedHandle=undefined;
     expected.protectedLedgerView=selected.view;
     expected.protectedComparisonProfile=recognitionUnifiedProtectedComparisonProfile;
     // New source handle, same exact original and catalogue snapshot, no
     // second database catalog scan and no authority copied from the probe.
     unifiedSource=await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact,false,probe);
     if(unifiedSource.issued.status!=='issued')return fail('ANALYZER_SOURCE_TEXT_UNAVAILABLE');
     const final=(applicationArchive?routes.selectRecognitionApplicationComparisonRoute:routes.selectRecognitionPrivateComparisonRoute)(unifiedSource.issued.source,unifiedSource.basis,unifiedSource.budget);
     if(final.status!=='protected'||final.view!==selected.view||final.phase!=='source_matches_mode_stamp')return fail('AI_STATE_CHANGED');
    }
   }
   const candidateView=requestedGoalEdit?recognitionApplicationGoalBudgetEditView:requestedGoalAdoption?recognitionApplicationGoalBudgetAdoptionView:requestedGoalBudget?recognitionApplicationGoalBudgetView:writesUnifiedLedgerComparisonViews?selectedUnifiedView:
    writesExpenseEntityComparisonView?recognitionProtectedExpenseEntityComparisonView:
    writesCategoryComparisonView?recognitionProtectedCategoryComparisonView:
    writesCategoryComparisonHistoryView?(await import('./analyzer-recognition-exact-category-comparison-history-source.ts'))
     .potentialRecognitionExactCategoryComparisonHistorySource(body.text)?recognitionProtectedCategoryHistoryView:null:
    writesProtectedLedgerViews&&potentialProtectedLedgerView(body.text);
   const protectedView=candidateView==='merchant_report_total_operations'&&previous&&reader!.protectedLedgerTotalOrigin(previous)
    ?'ledger_total_operations':candidateView;
   if(protectedView){
    expected.protectedLedgerView=protectedView;
    if(!recognitionOriginalPreserved||!permitsProtectedView(expected)||gap||
     (protectedLedgerViewIsStandalone(protectedView)?!!checkpoint||count!==0:!checkpoint||!previous))return fail('AI_STATE_CHANGED');
    const a=unifiedSource??await extractCalculatorAtAdmission(db,expected,input,cycle.anchorExact,cycle.startExact);
    if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
    const opened=await reader!.prepareLedgerView(db,protectedView,a.issued.source,a.basis,previous,a.budget);
    if(!opened)return fail('DEPENDENCY_UNAVAILABLE');
    protectedLedgerAdmission=opened;
    admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
   }
   if(publication&&!protectedView&&!independentFreshCalculator&&!expected.goalAdviceVersion&&!expected.plannedObligationView&&!expected.cashInspectionView&&!expected.loanScheduleView&&!expected.depositExplanationView&&(transport?.writeSavingsHorizonClarification===true||transport?.writeLoanRateCadenceClarification===true||transport?.writeGoalNetIncomeClarification===true||transport?.writeGoalRateClarification===true)&&count===maxStoredMessages-1&&!expected.clarificationTargetDigest){
    // Do not admit a durable request which can never publish its question.
    // Only a proved strict gap is refused: a complete ordinary calculation
    // still gets the final slot. Reuse this exact source if it is admitted.
    const {frame,issued,catalogSource,basis,budget,capacity}=await extractCalculatorAtAdmission(db,expected,input,
     cycle.anchorExact,cycle.startExact,true);
    try{
     capacity!.check();
     if(issued.status!=='issued')return fail('ANALYZER_SOURCE_TEXT_UNAVAILABLE');
     const calculator=await import('./analyzer-recognition-calculator-binding.ts');
     const savings=transport?.writeSavingsHorizonClarification===true&&calculator.proveRecognitionSavingsHorizonSource(issued.source,basis,budget);
     const loan=transport?.writeLoanRateCadenceClarification===true&&calculator.proveRecognitionLoanRateCadenceSource(issued.source,basis,budget);
     const net=transport?.writeGoalNetIncomeClarification===true&&(issued.source.evidence.lexical.some(x=>x.kind==='parameter'&&x.key==='budget.monthlyIncome')||isSpendableScenarioTitle(issued.source.evidence.text)||financePremiseWriter&&calculator.potentialContractPremise(issued.source))&&calculator.proveGoalNetIncomeGap(issued.source,basis,budget,financePremiseWriter);
     capacity!.check(); // including limits caught by the scalar or whole-source binder
     const goalRate=transport?.writeGoalRateClarification&&issued.source.evidence.lexical.some(x=>x.kind==='parameter'&&x.key==='savings.annualRate')&&calculator.proveGoalRateGap(issued.source,basis,budget);
     capacity!.check();
     if(goalRate||net||savings&&savings.status==='savings_horizon_source_proof'||loan&&loan.status==='loan_rate_cadence_source_proof')return fail('MESSAGE_LIMIT');
    }catch(error){if(error instanceof RecognitionWorkLimit)return fail('ASSISTANT_TURN_DEADLINE');throw error;}
    admissionSource={frame,issued,catalogSource};
   }
   // Only a new request in the same authorized chat may retire an expired
   // claim that cannot execute against these revisions. Retain all paid
   // receipts and unknown holds. A still-valid pending request is resumable
   // and must not be silently displaced, even if its lease has expired.
   const retiredCash=publication?await cancelInactiveSavedView(db,null,transport?.writeCashInspectionView?
    {expected,anchor:cycle.anchorExact,start:cycle.startExact}:undefined):undefined;
   const loanPending=pendingRows.length===1&&pendingRows[0]?.loanView?pendingRows[0].id:null;
   const retiredLoan=publication&&loanPending?await cancelInactiveSavedView(db,loanPending,transport?.writeLoanScheduleView?
    {expected,anchor:cycle.anchorExact,start:cycle.startExact}:undefined,'loan'):undefined;
   const depositPending=solePending?.depositView?solePending.id:null;
   const retiredDepositView=publication&&depositPending?await cancelInactiveSavedView(db,depositPending,
    (solePending?.depositViewKind===recognitionLoanPairComparisonView?writesLoanTerms&&!!finalSession:transport?.writeDepositExplanationView)?
    {expected,anchor:cycle.anchorExact,start:cycle.startExact}:undefined,'deposit_explanation'):undefined;
   const sectionPending=pendingRows.length===1&&pendingRows[0]?.sectionEdit?pendingRows[0].id:null;
   const retiredSection=publication&&sectionPending?await cancelInactiveSavedView(db,sectionPending,transport?.writeSectionChainEdit?
    {expected,anchor:cycle.anchorExact,start:cycle.startExact}:undefined,'section'):undefined;
   const restorePending=pendingRows.length===1&&pendingRows[0]?.sectionRestore?pendingRows[0].id:null;
   const retiredRestore=publication&&restorePending?await cancelInactiveSavedView(db,restorePending,transport?.writeSectionChainRestore?
    {expected,anchor:cycle.anchorExact,start:cycle.startExact}:undefined,'section_restore'):undefined;
   const stale=await db.query<{id:string}>(`UPDATE finance.analyzer_task_request
    SET state='cancelled',execution_token=NULL,execution_until=NULL
    WHERE user_id=$1 AND chat_id=$2 AND chat_epoch=$3 AND generation=$4 AND state='pending'
     AND request->>'version'=$5 AND NOT (expected ?| array['cashInspectionView','loanScheduleView','depositExplanationView','sectionChainEdit','sectionChainRestore','plannedObligationView','savingsTargetEdit','expenseLoanFixture','purchaseAmountAdapter','expenseCategoryAdapter','recurringHistoryAdapter','depositEdit'])
     AND (execution_until IS NULL OR execution_until<=clock_timestamp())
     AND (expected->>'dataRevision' IS DISTINCT FROM $6::text OR expected->>'accessRevision' IS DISTINCT FROM $7::text
      OR expected->>'globalRevision' IS DISTINCT FROM $8::text OR expected->>'timezone' IS DISTINCT FROM $9::text
      OR expected->>'checkpointMac' IS DISTINCT FROM $10::text
      OR anchor_at IS DISTINCT FROM $11::timestamptz OR period_start IS DISTINCT FROM $12::timestamptz
      OR ($13::text IS NOT NULL AND ((expected ? 'erasureRevision' AND (expected->>'erasureRevision') IS DISTINCT FROM $13::text)
       OR ((NOT (expected ? 'erasureRevision')) AND $13::text<>'0')))
      OR ($14::jsonb IS NOT NULL AND input->'global' IS DISTINCT FROM $14::jsonb)
      OR ($15::text IS NOT NULL AND expected ? 'legacyReadSettingsRevision' AND (expected->>'legacyReadSettingsRevision') IS DISTINCT FROM $15::text))
    RETURNING id`,[userId,body.chatId,body.chatEpoch,body.generation,nextStoreVersion,expected.dataRevision,expected.accessRevision,
     String(expected.globalRevision),expected.timezone,expected.checkpointMac,cycle.anchorExact,cycle.startExact,expected.erasureRevision,
     publication?null:JSON.stringify(input.global),expected.legacyReadSettingsRevision??null]);
   if(stale.rows.length)await db.query("UPDATE commerce.analyzer_request SET state='completed',error_code='AI_REQUEST_CANCELLED',updated_at=clock_timestamp() WHERE user_id=$1 AND request_id=ANY($2::uuid[]) AND state='received'",[userId,stale.rows.map(r=>r.id)]);
   // The same chat lock guards both checks: only the explicitly retired
   // IDs are removed from the original pending lookup.
   const retiredIds=new Set([...stale.rows,...(retiredCash?.rows??[]),...(retiredLoan?.rows??[]),...(retiredDepositView?.rows??[]),...(retiredSection?.rows??[]),...(retiredRestore?.rows??[])].map(({id})=>id));
   if(retiredEdit&&pendingEdit)retiredIds.add(pendingEdit.id);
   if(retiredExpense&&pendingExpense)retiredIds.add(pendingExpense.id);
   const pending=pendingRows.filter(row=>!retiredIds.has(row.id));
   if(pending.length){
    const row=pending[0];
    if(pending.length!==1||!row?.planned||row.edit||row.expense||row.amount||row.category||row.recurring||row.depositEdit)return fail('AI_REQUEST_IN_PROGRESS');
    const {cancelInactiveRecognitionPlannedObligationLocked}=await import('./analyzer-recognition-obligation-list-pending.ts');
    const closed=await cancelInactiveRecognitionPlannedObligationLocked(db,scope,{retain:await retainedPlannedRequest(db),current:{
     expected,global:input.global,anchor:cycle.anchorExact,start:cycle.startExact}});
    if(closed.length!==1||closed[0]!==row.id)return fail('AI_REQUEST_IN_PROGRESS');
   }
   await requireNewAnalyzerAllowance(db,userId);
   const row=(await db.query(`INSERT INTO finance.analyzer_task_request(user_id,id,chat_id,chat_epoch,generation,request,input,expected,anchor_at,period_start,execution_token,execution_until)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,clock_timestamp()+make_interval(secs=>$12)) RETURNING *,anchor_at::text AS "anchorExact",period_start::text AS "periodExact"`,[userId,body.id,body.chatId,body.chatEpoch,body.generation,JSON.stringify(request),JSON.stringify(input),JSON.stringify(expected),cycle.anchorExact,cycle.startExact,token,dispatchLimits.holdSeconds])).rows[0];
   return {row,now};
  });
  if('isolatedViewCancelled' in claim)return fail('AI_REQUEST_CANCELLED');
  if('retiredEditDenied' in claim&&claim.retiredEditDenied)return fail(claim.retiredEditDenied);
  if('plannedReplay' in claim&&claim.plannedReplay)return claim.plannedReplay;
  if('editReplay' in claim&&claim.editReplay)return claim.editReplay;
  if('recurringReplay' in claim&&claim.recurringReplay)return claim.recurringReplay;
  if(claim.row.state==='completed'){
   if(claim.savedViewReplay)return claim.savedViewReplay;
   if(publication){
    const reply=structuredClone(claim.row.reply) as NextRecognitionPublicationReply;
    return {...reply,...(claim.historicalView?{answer:claim.historicalView}:{}),result:{...reply.result,
     historical:!!claim.historicalView,replayed:true,understandingCalls:0}};
   }
   if(!claim.now)return fail('AI_STATE_CHANGED');
   const reply=structuredClone(claim.row.reply) as NextReply;
   return {...reply,result:{...reply.result,replayed:true,understandingCalls:0,historical:reply.result.asOfRevision!==claim.now.workspace.revision}};
  }
  claimed=true;
  const expected=claim.row.expected as Expected;
  const agentPolicy=expected.agent?parseAgentLimits(expected.agent):undefined;
  if(agentPolicy&&(!newAgent||!isDeepStrictEqual(agentPolicy,newAgent)||!finalSession||recognition))fail('AGENT_CONFIGURATION_CHANGED');
  const workflow=agentPolicy?agentVersion:nextStoreVersion;
  const stepFor=(i:number)=>agentPolicy?agentSlot(i):assistantCallStep(i);
  const checkJournal=(v:unknown,fp:string)=>agentPolicy?checkedAgentReceipt({version:agentVersion,receipt:v},fp):checkedAssistantReceipt({version:assistantWorkflowVersion,receipt:v},fp);
  const allowedRoute=(r:RunReceipt)=>agentPolicy?isDeepStrictEqual(r.agent,agentPolicy)&&r.route===undefined&&r.calls.length<=agentPolicy.maxModelCalls&&r.calls.every(c=>c.phase==='agent_action'):validNextReceiptRoute(r);
  const requiresEdit=isRecognitionSavingsEditVersion(expected.savingsTargetEdit);
  if((expected.recurringHistoryAdapter===recurringHistoryAdapterVersion)!==!!recurringFixture||recurringFixture&&!recurringAdmission)return fail('AI_STATE_CHANGED');
  if((expected.expenseCategoryAdapter===expenseCategoryAdapterVersion)!==selectedCategory||selectedCategory&&!categoryAdmission)return fail('AI_STATE_CHANGED');
  if((expected.purchaseAmountAdapter===purchaseAmountAdapterVersion)!==selectedAmount||selectedAmount&&!amountAdmission)return fail('AI_STATE_CHANGED');
  const requiresExpense=isRecognitionExpenseCalculationVersion(expected.expenseLoanFixture);
  if(requiresExpense!==selectedExpense||requiresExpense&&!expenseAdmission)return fail('AI_STATE_CHANGED');

  if(requiresEdit!==selectedEdit||requiresEdit&&!editAdmission)return fail('AI_STATE_CHANGED');
  const requiresPlanned=expected.plannedObligationView==='planned_obligation_list';
  const requiresSectionChainEdit=expected.sectionChainEdit===recognitionSectionChainEditVersion;
  const requiresSectionChainRestore=expected.sectionChainRestore===recognitionSectionChainRestoreVersion;
  const requiresSectionChainContinuation=requiresSectionChainEdit||requiresSectionChainRestore;
  if(requiresSectionChainEdit!==selectedSectionEdit||requiresSectionChainRestore!==selectedSectionRestore||
   Object.hasOwn(expected,'sectionChainEdit')&&!requiresSectionChainEdit||Object.hasOwn(expected,'sectionChainRestore')&&!requiresSectionChainRestore||
   requiresSectionChainEdit&&requiresSectionChainRestore)return fail('AI_STATE_CHANGED');
  const requiresLoanScheduleView=expected.loanScheduleView===recognitionLoanScheduleView;
  const requiresCashInspectionView=isCashInspectionMode(expected.cashInspectionView);
  const requiresResultExplanationView=isRecognitionResultExplanationView(expected.depositExplanationView);
  const requiresSavedView=requiresLoanScheduleView||requiresCashInspectionView||requiresResultExplanationView;
  const protectedLedgerView=expected.protectedLedgerView;
  if((Object.hasOwn(expected,'protectedLedgerView')||Object.hasOwn(expected,'protectedComparisonProfile')||
      writesCategoryComparisonView||writesExpenseEntityComparisonView)&&!permitsProtectedView(expected))
   return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(expected,'depositExplanationView')&&(!requiresResultExplanationView||!publication||requiresCashInspectionView||requiresLoanScheduleView||
    requiresEdit||requiresExpense||requiresPlanned||selectedAmount||selectedCategory||expected.clarificationTargetDigest||expected.clarificationProtocol))
   return fail('AI_STATE_CHANGED');
  if(Object.hasOwn(expected,'loanScheduleView')&&(!requiresLoanScheduleView||requiresCashInspectionView||!publication||
    requiresEdit||requiresExpense||requiresPlanned||selectedAmount||selectedCategory||expected.clarificationTargetDigest||expected.clarificationProtocol))
   return fail('AI_STATE_CHANGED');
  const writesSavedView=requiresResultExplanationView?(expected.depositExplanationView===recognitionLoanPairComparisonView?
   writesLoanTerms&&!!finalSession:transport?.writeDepositExplanationView===true):
   requiresLoanScheduleView?transport?.writeLoanScheduleView===true:transport?.writeCashInspectionView===true;
  const expectedView=expected.depositExplanationView??expected.loanScheduleView??expected.cashInspectionView;
  const prepareSavedView=requiresResultExplanationView?reader?.prepareResultExplanationView:
   requiresLoanScheduleView?reader?.prepareLoanScheduleView:reader?.prepareCashInspection;
  const requiresOwnedChoice=ownedChoiceMarked(expected);
  if((requiresOwnedChoice||writesCoordinatedLedgerChoice)&&!permitsOwnedChoice(expected))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const requiresLoanTermsC10=isRecognitionLoanTermsVersion(expected.loanTermsVersion);
  const requiresStrictCalculatorReply=isStrictCalculatorProtocol(expected.clarificationProtocol);
  const requiresDepositEdit=isRecognitionExactNativeEditVersion(expected.depositEdit);
  if(Object.hasOwn(expected,'depositEdit')&&(!requiresDepositEdit||expected.depositEdit!==selectedExactEditVersion))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const requiresUnifiedFreshTopic=expected.protectedComparisonFreshTopic===recognitionProtectedComparisonFreshTopic;
  if(Object.hasOwn(expected,'protectedComparisonFreshTopic')&&
    (!writesUnifiedLedgerComparisonViews||!requiresUnifiedFreshTopic||!validUnifiedRecognitionProtectedFreshTopicExpected(expected)))
   return fail('AI_CHAT_PROTOCOL_CHANGED');
  const requiresFreshAfterClarification=expected.clarificationFreshCalculator===clarificationFreshCalculatorVersion||expected.clarificationFreshCalculator===clarificationCrossCalculatorVersion;
  if(Object.hasOwn(expected,'clarificationFreshCalculator')&&(!requiresFreshAfterClarification||!applicationArchive||transport?.allowFreshCalculatorTopic!==true||!validClarificationFreshCalculatorExpected(expected)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const requiresGoalAdvice=isGoalAdvicePublicationVersion(expected.goalAdviceVersion);
  if((Object.hasOwn(expected,'goalAdviceVersion')||Object.hasOwn(expected,'goalAdviceTargetDigest')||Object.hasOwn(expected,'goalAdviceTransition'))&&(!requiresGoalAdvice||!applicationArchive||transport?.writeGoalAdvice!==true||!validGoalAdviceExpected(expected)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const requiresExactClaim=requiresGoalAdvice||requiresFreshAfterClarification||wantsDraft||scopedBudgetedWriter||requiresUnifiedFreshTopic||requiresOwnedChoice||requiresResultExplanationView||requiresPlanned||requiresEdit||requiresExpense||requiresSectionChainContinuation||requiresLoanTermsC10||requiresDepositEdit||selectedCategory||!!recurringFixture||!!protectedLedgerView;
  const checkCurrent=async(db:PoolClient)=>{
   const now=await current(db),active=(await own(db)).rows[0];
   if(!active||active.state!=='pending')fail(active?.state==='cancelled'?'AI_REQUEST_CANCELLED':'AI_STATE_CHANGED');
   if(active.execution_token!==token||!active.leaseActive)fail('AI_REQUEST_IN_PROGRESS');
   if(requiresExactClaim&&(active.chat_id!==scope.chatId||active.chat_epoch!==scope.chatEpoch||active.generation!==scope.generation))
    return fail('AI_STATE_CHANGED');
   if(now.workspace.revision!==expected.dataRevision||now.accessRevision!==expected.accessRevision||now.timezone!==expected.timezone||
    !canResumeErasure(expected.erasureRevision,now.erasureRevision)||
    !recognition&&expected.legacyReadSettingsRevision!==undefined&&expected.legacyReadSettingsRevision!==now.workspace.config_revision)
    fail('AI_STATE_CHANGED');
   // The locked row is the authority for publication, not just the claim
   // snapshot in memory. An entire continued-report request and its signed
   // scope (including exact PostgreSQL cycle columns) must remain unchanged.
   if(requiresExactClaim&&(!isDeepStrictEqual(active.request,request)||!isDeepStrictEqual(active.expected,expected)||
    !isDeepStrictEqual(active.input,claim.row.input)||(requiresGoalAdvice||requiresFreshAfterClarification||wantsDraft||requiresSectionChainContinuation||requiresLoanTermsC10||requiresDepositEdit||selectedCategory||recurringFixture||protectedLedgerView||requiresUnifiedFreshTopic||scopedBudgetedWriter)&&
    (active.anchorExact!==claim.row.anchorExact||active.periodExact!==claim.row.periodExact)))return fail('AI_STATE_CHANGED');
   if(publication&&(!isDeepStrictEqual(active.input.global,claim.row.input.global)||
    (active.expected.recognitionScopeVersion!==expected.recognitionScopeVersion||
      active.expected.cashInspectionView!==expected.cashInspectionView||active.expected.loanScheduleView!==expected.loanScheduleView||
      active.expected.depositExplanationView!==expected.depositExplanationView||active.expected.sectionChainEdit!==expected.sectionChainEdit||active.expected.sectionChainRestore!==expected.sectionChainRestore||active.expected.plannedObligationView!==expected.plannedObligationView||
      active.expected.expenseCategoryAdapter!==expected.expenseCategoryAdapter||active.expected.purchaseAmountAdapter!==expected.purchaseAmountAdapter||active.expected.savingsTargetEdit!==expected.savingsTargetEdit||active.expected.expenseLoanFixture!==expected.expenseLoanFixture||
      active.expected.ownedChoiceVersion!==expected.ownedChoiceVersion||
      active.expected.ownedChoiceTargetDigest!==expected.ownedChoiceTargetDigest||
      active.expected.ownedChoiceStandalone!==expected.ownedChoiceStandalone||active.expected.applicationOperationList!==expected.applicationOperationList||
      active.expected.clarificationTargetDigest!==expected.clarificationTargetDigest||
      active.expected.clarificationProtocol!==expected.clarificationProtocol)))fail('AI_CONTEXT_CHANGED');
   await guardGlobal(db,expected,claim.row.input.global);
   const checkpoint=await savedContext(db);
   if((checkpoint?.mac??null)!==expected.checkpointMac||
    publication&&(checkpoint?.head??null)!==expected.checkpointHead)fail('AI_STATE_CHANGED');
   const cycle=await analyzerCycle(db,userId);if(cycle?.anchorExact!==claim.row.anchorExact||cycle?.startExact!==claim.row.periodExact)fail('AI_QUOTA_PERIOD_CHANGED');
   return now;
  };
  const guard=async(db:PoolClient)=>{
   if(recognition&&sourceRetired)fail('AI_STATE_CHANGED');
   try{return await checkCurrent(db);}catch(error){retireSource();throw error;}
  };
  const strong=recognition?undefined:modelProvider().strongForNextRequest?.();
  let scopedState:Readonly<{grant:ScopedPublicConceptGrant;source:RecognitionExtractionSource;basis:JsonObject;
   view:import('./analyzer-recognition-scoped-concept-durable.ts').RecognitionDurableScopedConceptQuote;
   commercialFingerprint:string;deadline:number}>|undefined;
  const initial=await within(async db=>{
   const now=await guard(db);
   const run=(await db.query('SELECT workflow,receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[userId,body.id])).rows[0];
   if(run&&run.workflow!==workflow)fail('AI_CHAT_PROTOCOL_CHANGED');
   const recovered:RunReceipt=run?checkJournal(run.receipt,fingerprint):{fingerprint,calls:[],...(agentPolicy?{agent:agentPolicy}:{})};
   if(scoped&&scopedApi){
    if(!finalSession||!recognition||!recognitionOriginalPreserved||(requiresSavedView||protectedLedgerView||requiresSectionChainContinuation||requiresPlanned||requiresEdit||requiresExpense||requiresDepositEdit||selectedCategory||requiresStrictCalculatorReply||requiresLoanTermsC10||requiresOwnedChoice))return fail('AI_CHAT_PROTOCOL_CHANGED');
    if(scoped.mode==='replay_only'&&recovered.calls.length!==1)return fail('AI_REQUEST_CHANGED');
    // Keep an ambiguous attempt fenced without even building a fresh quote.
    if(recovered.calls[0]?.state==='sent'||recovered.calls[0]?.state==='unknown')return fail('ASSISTANT_DELIVERY_UNKNOWN');
    const local=(await db.query(`SELECT current_database() AS database, current_user AS role,
      host(inet_server_addr()) AS server, host(inet_client_addr()) AS client`)).rows[0];
    if(local?.database!==scoped.database||local?.role!=='finance_api'||local.server!=='127.0.0.1'||local.client!=='127.0.0.1')
     return fail('AI_CHAT_PROTOCOL_CHANGED');
    await finalSession(db);
    if(scopedBudgetedWriter&&!budgetedScopedAdmission)
     await prepareBudgetedScopedCompoundSource(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact);
    const a=budgetedScopedAdmission?.a??await extractCalculatorAtAdmission(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact);
    if(a.issued.status!=='issued')return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
    const scopedSource=a.issued.source;
    const c04=await import('./analyzer-recognition-scoped-public-concept.ts');
    const grant=budgetedScopedAdmission?.grant??c04.admitRecognitionScopedPublicConcept(scopedSource,a.basis,a.budget);
    if(scopedBudgetedWriter){
     const writer=await import('./analyzer-recognition-explicit-expense-compound-writer-source.ts');
     if(!grant||!writer.readRecognitionExplicitExpenseCompoundWriterSource(grant,scopedSource,a.basis,a.budget))
      return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
    }
    const deadline=performance.now()+8000;
    const view=grant&&await scopedApi.quoteRecognitionDurableScopedConcept(grant,scopedSource,a.basis,fingerprint,scoped.certificate,deadline,async()=>{
     await guard(db);return true;
    });
    const commercialFingerprint=view&&scopedApi.recognitionDurableScopedCommerceFingerprint(view,scopedSource,a.basis);
    if(!grant||!view||!commercialFingerprint)return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
    scopedState=Object.freeze({grant,source:scopedSource,basis:a.basis,view,commercialFingerprint,deadline});
    admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
   }
   // A reusable response is evidence only when its matching commercial
   // row and immutable reservation record agree on the reported usage.
   // Unknown/sent slots may have been settled by a former owner, but
   // remain non-replayable without the actual recorded response.
   const rows=(await db.query(`SELECT r.step,r.fingerprint,r.provider,r.state,r.usage_state,r.input_tokens,r.output_tokens,r.model_version,
      c.state AS cost_state,c.quoted_model_version,c.quoted_input_tokens,c.quoted_output_tokens,
      c.reported_input_tokens,c.reported_output_tokens,c.reported_model_version
    FROM commerce.analyzer_request r LEFT JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step)
    WHERE r.user_id=$1 AND r.request_id=$2 ORDER BY r.step`,[userId,body.id])).rows;
   if(rows.length!==recovered.calls.length)fail('AI_COST_RECONCILIATION_REQUIRED');
   for(const [index,call] of recovered.calls.entries()){
    const row=rows[index];
    if(!row||row.step!==stepFor(index)||row.fingerprint!==(scopedState?.commercialFingerprint??fingerprint)||row.provider!==(agentPolicy?agentVersion:'cashneuro-analyzer-next/1')||!row.cost_state)fail('AI_COST_RECONCILIATION_REQUIRED');
    if(recognition&&call.state==='failed'&&call.code==='ASSISTANT_TURN_DEADLINE'&&
     (row.state!=='failed'||row.usage_state!=='not_sent'||row.cost_state!=='released'||call.usage))fail('AI_COST_RECONCILIATION_REQUIRED');
    if(call.usage){
     const u=call.usage;
     if(row.cost_state!=='settled'||row.usage_state!=='reported'||row.input_tokens!==u.inputTokens||row.output_tokens!==u.outputTokens||
      row.model_version!==u.modelVersion||row.reported_input_tokens!==u.inputTokens||row.reported_output_tokens!==u.outputTokens||
      row.reported_model_version!==u.modelVersion)fail('AI_COST_RECONCILIATION_REQUIRED');
     if(call.state==='received'&&(row.state!=='received'||row.quoted_model_version!==u.modelVersion||
       u.inputTokens>row.quoted_input_tokens||u.outputTokens>row.quoted_output_tokens))fail('AI_COST_RECONCILIATION_REQUIRED');
    }
   }
   const checkpoint=await savedContext(db);
   if(requiresGoalAdvice){
    if(recovered.calls.length||recovered.route||recovered.result||recovered.conversation||rows.length)return fail('AI_STATE_CHANGED');
    if(!goalAdvice){const parent=checkpoint?await reader!.readPublicationHead(db,checkpoint):null;
     if(!await prepareGoalAdviceAdmission(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact,parent))return fail('AI_STATE_CHANGED');}
   }
   if(requiresFreshAfterClarification){
    if(!checkpoint||recovered.calls.length||recovered.route||recovered.result||recovered.conversation||rows.length)return fail('AI_STATE_CHANGED');
    if(!independentFreshCalculator){const parent=await reader!.readPublicationHead(db,checkpoint);if(!parent)return fail('AI_STATE_CHANGED');
     await prepareFreshAfterClarification(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact,parent);}
   }
   if(requiresUnifiedFreshTopic){
    if(!checkpoint||recovered.calls.length||recovered.route||recovered.result||recovered.conversation||rows.length||
      !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
    if(!unifiedFreshTopic){
     const child=await extractCalculatorAtAdmission(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact);
     await prepareUnifiedFreshTopic(db,expected,now,child);
    }
   }
   if(noModel&&(recovered.calls.length||recovered.route||
      !await recognitionHasNoCommercialRows(db,userId,body.id)))return fail('AI_COST_RECONCILIATION_REQUIRED');
   if(requiresExpense&&(checkpoint||recovered.calls.length||recovered.route||recovered.result||recovered.conversation||rows.length||
     !await recognitionExpenseLoanHasNoCommercialRows(db,userId,body.id)))return fail('AI_STATE_CHANGED');
   if(requiresEdit&&(recovered.calls.length||recovered.route||recovered.conversation||recovered.result||rows.length))
    return fail('AI_STATE_CHANGED');
   if(requiresSectionChainContinuation){
    if(!checkpoint||recovered.calls.length||recovered.route||recovered.result||recovered.conversation||rows.length)return fail('AI_STATE_CHANGED');
    if(!admissionSource){
     const prior=await reader!.readPublicationHead(db,checkpoint);
     if(!prior)return fail('AI_STATE_CHANGED');
     await prepareSectionEditAdmission(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact,checkpoint,prior);
    }
   }
   if(requiresSavedView){
    if(!writesSavedView||!checkpoint||recovered.calls.length||recovered.conversation||recovered.result||
     recovered.route)return fail('AI_STATE_CHANGED');
    if(!admissionSource){
     const prior=await reader!.readPublicationHead(db,checkpoint);
     const a=await extractCalculatorAtAdmission(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact);
     if(!prior||a.issued.status!=='issued'||!await prepareSavedView!(db,checkpoint,prior,a.issued.source,a.basis,a.budget))
      return fail('AI_STATE_CHANGED');
     admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
    }
   }
   if(protectedLedgerView){
    if(recovered.calls.length||recovered.route||recovered.result||recovered.conversation||rows.length||
     (checkpoint?.head??null)!==expected.checkpointHead||(checkpoint?.mac??null)!==expected.checkpointMac||
     !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
    if(!protectedLedgerAdmission){
     const prior=checkpoint&&await reader!.readPublicationHead(db,checkpoint);
     if(checkpoint&&!prior)return fail('AI_STATE_CHANGED');
     const a=await extractCalculatorAtAdmission(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact);
     if(a.issued.status!=='issued')return fail('AI_STATE_CHANGED');
     const opened=await reader!.prepareLedgerView(db,protectedLedgerView,a.issued.source,a.basis,prior,a.budget);
     if(!opened)return fail('DEPENDENCY_UNAVAILABLE');
     protectedLedgerAdmission=opened;
     admissionSource={frame:a.frame,issued:a.issued,catalogSource:a.catalogSource};
    }
   }
   if(requiresDepositEdit){
    if(!checkpoint||recovered.calls.length||recovered.route||recovered.result||recovered.conversation||rows.length||
     !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
    if(!depositEdit){
     const prior=await reader!.readPublicationHead(db,checkpoint);
     if(!prior)return fail('AI_STATE_CHANGED');
     await prepareDepositEditAdmission(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact,prior);
    }
   }
   if(requiresOwnedChoice){
    if(!ownedChoiceApi||recovered.calls.length||recovered.route||recovered.result||recovered.conversation||rows.length||
     !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
    if(!admissionSource){
     const verified=checkpoint?await reader!.readPublicationHead(db,checkpoint):null;
     const parent=verified&&reader!.ownedChoiceParent(verified);
     if(!await prepareOwnedChoiceAdmission(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact,parent))
      return fail('AI_STATE_CHANGED');
    }
    if(!ownedChoice)return fail('AI_STATE_CHANGED');
   }
   if(requiresLoanTermsC10){
    if(!writesLoanTerms||recovered.calls.length||recovered.route||recovered.result||recovered.conversation||rows.length||
     !await recognitionExpenseLoanHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
    if(!admissionSource){
     const previous=checkpoint?await reader!.readPublicationHead(db,checkpoint):null;
     if(!await prepareLoanTermsAdmission(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact,previous))
      return fail('AI_STATE_CHANGED');
    }
    if(!loanTermsC10)return fail('AI_STATE_CHANGED');
   }
   if(expected.clarificationTargetDigest&&(requiresStrictCalculatorReply||body.text.includes(':'))&&!admissionSource){
    // Expired-owner recovery checks the same immutable target before
    // issuing another turn-scoped capability; completed IDs never enter.
    const previous=checkpoint?await reader!.readPublicationHead(db,checkpoint):null;
    const target=previous&&reader!.calculatorGapFromPublication(previous);
    if(!target||target.digest!==expected.clarificationTargetDigest||
      expected.clarificationProtocol!==(isStrictCalculatorProtocol(target.pending.version)?target.pending.version:undefined))return fail('AI_STATE_CHANGED');
    admissionSource=await bindAdmittedCalculatorReply(db,target.pending,target.originalLength,target.originalBasis,expected,
      claim.row.input,claim.row.anchorExact,claim.row.periodExact);
   }
   if(requiresStrictCalculatorReply&&!admissionSource?.completion)return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
   // Never re-enable /2 at the final slot from a new engine allowance or a
   // recovered older claim. No new durable field or /1 basis change.
   const writerRoom=!!publication&&!expected.clarificationTargetDigest&&
    (transport?.writeSavingsHorizonClarification===true||transport?.writeLoanRateCadenceClarification===true||transport?.writeGoalNetIncomeClarification===true||transport?.writeGoalRateClarification===true)&&
    await messageCount(db)<maxStoredMessages-1;
   const permitsSavingsHorizonWriter=writerRoom&&transport?.writeSavingsHorizonClarification===true;
   const permitsLoanRateCadenceWriter=writerRoom&&transport?.writeLoanRateCadenceClarification===true;
   let catalogSource=admissionSource?.catalogSource;
   if(!catalogSource){
    try{catalogSource=await yandexCatalogWithNameEvidence(db,userId);}
    catch(e){
     if(recognition||!(e instanceof HttpError)||e.code!=='AI_CATALOG_LIMIT')throw e;
     const {maybeEntityRead,boundedLedgerCatalog}=await import('./analyzer-ledger-entities.ts');
     const cs=checkpoint?restoreNextSessionForStore(scope,checkpoint,key,body.generation).snapshot():null;
     const original=cs?.ledgerEntityChoice?.options.some(o=>o.reply===body.text||o.label===body.text)||cs?.ledgerEntityChoice&&/^(?:вариант )?[1-3]$/iu.test(body.text)?cs?.ledgerEntityChoice?.question:body.text;
     if(!original||!maybeEntityRead(original)||cs?.running||cs?.pending||cs?.failure)throw e;
     catalogSource=await boundedLedgerCatalog(db,userId,original);
    }
   }
   return {checkpoint,catalogSource,
    receipt:recovered,permitsGoalRateWriter:writerRoom&&transport?.writeGoalRateClarification===true,permitsSavingsHorizonWriter,permitsLoanRateCadenceWriter,permitsFinancePremiseWriter:writerRoom&&financePremiseWriter,permitsGoalNetIncomeWriter:writerRoom&&transport?.writeGoalNetIncomeClarification===true};
  });
  const receipt=initial.receipt;
  const assertReceipt=()=>{
   if(!allowedRoute(receipt)||(requiresStrictCalculatorReply||requiresLoanTermsC10||requiresPlanned||requiresExpense||selectedCategory)&&receipt.calls.length||recognition&&(receipt.route||receipt.calls.length>1)||
    receipt.route&&(weakRecoveryRoute(receipt)?provider?.weakRecovery!==true||!!strong:!strong)||receipt.result||receipt.conversation)fail('ASSISTANT_JOURNAL_INVALID');
  };
  assertReceipt();
  // This is a current authenticated pending request with its durable
  // commercial/receipt pair already checked. Do not even quote the model
  // again when the only permitted send may already have reached it. Completed
  // publication replay returned earlier; received/failed slots are unchanged.
  if(recognition&&publication&&(receipt.calls[0]?.state==='sent'||receipt.calls[0]?.state==='unknown'))
   return fail('ASSISTANT_DELIVERY_UNKNOWN');
  // Compare the exact existing slots under their row lock before an
  // append/settlement. The SQL trigger prevents shrinking a journal and
  // editing a completed result, not rewriting an individual pending slot.
  const sameStoredSlots=async(db:PoolClient)=>{
   const prior=(await db.query('SELECT workflow,receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2 FOR UPDATE',[userId,body.id])).rows[0];
   return prior?prior.workflow===workflow&&prior.receipt?.fingerprint===fingerprint&&(!agentPolicy||isDeepStrictEqual(prior.receipt,receipt))&&
    !prior.receipt.result&&!prior.receipt.conversation&&isDeepStrictEqual(prior.receipt.calls,receipt.calls)&&
    (!publication||isDeepStrictEqual(prior.receipt,receipt)):receipt.calls.length===0;
  };
  const writeReceipt=async(db:PoolClient,candidate:RunReceipt,priorChecked=false)=>{
   if(!priorChecked&&!await sameStoredSlots(db))fail('AI_STATE_CHANGED');
   if(!allowedRoute(candidate)||Buffer.byteLength(JSON.stringify(candidate))>2097152)fail('ASSISTANT_JOURNAL_INVALID');
   checkJournal(candidate,fingerprint);
   if(agentPolicy){
    // Strict start trigger rejects INSERT of pre-filled calls even on conflict;
    // compare-and-update the locked existing row, insert only an empty start.
    const updated=await db.query('UPDATE finance.assistant_run SET receipt=$4 WHERE user_id=$1 AND request_id=$2 AND workflow=$3',[userId,body.id,workflow,JSON.stringify(candidate)]);
    if(!updated.rowCount){
     if(candidate.calls.length||candidate.result||candidate.conversation)fail('AI_STATE_CHANGED');
     await db.query('INSERT INTO finance.assistant_run(user_id,request_id,workflow,receipt) VALUES($1,$2,$3,$4)',[userId,body.id,workflow,JSON.stringify(candidate)]);
    }
    return;
   }
   await db.query(`INSERT INTO finance.assistant_run(user_id,request_id,workflow,receipt) VALUES($1,$2,$3,$4)
    ON CONFLICT(user_id,request_id) DO UPDATE SET receipt=EXCLUDED.receipt`,[userId,body.id,workflow,JSON.stringify(candidate)]);
  };
  const persist=()=>within(async db=>{await guard(db);await writeReceipt(db,receipt);});
  let activeQuote:RecognitionDispatch|undefined;
  const reserve=async(db:PoolClient,index:number,bound:DispatchBound)=>{
   await guard(db);
   assertReceipt();
   const strongIndex=strongDispatchIndex(receipt);
   if(index!==receipt.calls.length||index>=(agentPolicy?.maxModelCalls??nextReceiptPhases(receipt).length))fail('ASSISTANT_CALL_LIMIT');
   const policy=index===strongIndex?strong?.policy:modelProvider().policy;
   if(recognition&&(!activeQuote||index!==0||receipt.calls.length!==0))fail('ASSISTANT_CALL_LIMIT');
   const expectedBound=recognition?activeQuote?.bound:index===strongIndex?{modelVersion:deepSeekStrongPilotProfile.model,
    inputTokens:deepSeekStrongPilotProfile.inputTokens,outputTokens:deepSeekStrongPilotProfile.outputTokens}:modelProvider().model.bound;
   if(!policy||!isDeepStrictEqual(bound,expectedBound))return fail('ASSISTANT_MODEL_CHANGED');
   if(scopedState||stated||agentPolicy)await finalSession!(db);
   await reserveAssistantCall(db,userId,body.id,index,scopedState?.commercialFingerprint??fingerprint,bound,claim.row,modelProvider(),
    agentPolicy?agentVersion:'cashneuro-analyzer-next/1',policy,true,scopedMonthlyCost);
  };
  const journal:AssistantJournal={receipt,persist,
   ...(agentPolicy?{async recordToolStep(step:import('../../../packages/analyzer/src/agent/progress.ts').AgentStep){
    const steps=advanceAgentSteps(receipt.toolSteps??[],step,agentPolicy);
    await within(async db=>{await guard(db);await finalSession!(db);await writeReceipt(db,{...receipt,toolSteps:steps});});
    receipt.toolSteps=steps;
   }}:{}),
   reserve:(index,bound)=>within(db=>reserve(db,index,bound)),
   async settle(index,usage){const changed=await within(db=>settleAssistantCall(db,userId,body.id,index,usage,undefined,!!agentPolicy));if(changed)throw new AssistantError('ASSISTANT_PROVIDER_CHANGED');},
   async recordDispatch(index,bound,call,deadline){
    if(call.state!=='sent'||call.phase!==(agentPolicy?'agent_action':nextReceiptPhases(receipt)[index])||call.usage!==undefined||'value' in call||
     scopedState&&call.fingerprint!==scopedState.view.callFingerprint)fail('ASSISTANT_JOURNAL_INVALID');
    await awaitDispatchAdmission(modelProvider().policy.projectId,stopAt=>dispatchTransaction(pool,userId,stopAt,async db=>{
     await reserve(db,index,bound);
     assertDispatchTime(stopAt);
     await writeReceipt(db,{...receipt,calls:[...receipt.calls,call]});
    }),deadline,{owner:userId});
    receipt.calls.push(call);
   },
   async recordSettlement(index,call,disposition){
    const dispatched=receipt.calls[index];
    if(!dispatched||dispatched.state!=='sent'||call.state==='sent'||call.phase!==dispatched.phase||call.fingerprint!==dispatched.fingerprint||
     disposition!==undefined&&(!recognition||!activeQuote||index!==0||disposition!=='not_sent'||
      call.state!=='failed'||call.code!=='ASSISTANT_TURN_DEADLINE'||call.usage!==undefined||'value' in call))fail('ASSISTANT_JOURNAL_INVALID');
    const result=await within(async db=>{
     // Payment may settle even after cancellation, deletion or a successor
     // claim. Only the current owner can publish this model response.
     const owner=(await own(db)).rows[0];
     const violation=await settleAssistantCall(db,userId,body.id,index,call.usage,disposition,!!agentPolicy);
     let terminal=call;
     if(violation){
      const {transport:_transport,...known}=call;
      terminal={...known,state:'failed',code:'ASSISTANT_PROVIDER_CHANGED'};
     }
     if(!owner||owner.state!=='pending'||owner.execution_token!==token||!owner.leaseActive||!await sameStoredSlots(db))return {recorded:false,terminal,violation};
     const calls=receipt.calls.slice();calls[index]=terminal;
     await writeReceipt(db,{...receipt,calls},true);
     return {recorded:true,terminal,violation};
    }).catch(error=>{retireSource();throw error;});
    receipt.calls[index]=result.terminal;
    if(!result.recorded)retireSource();
    if(result.violation)throw new AssistantError('ASSISTANT_PROVIDER_CHANGED');
    if(!result.recorded)fail('AI_STATE_CHANGED');
   },
  };
  await persist();
  const environment:Environment={scope,requestId:body.id,question:body.text,date:claim.row.input.date,global:claim.row.input.global,dataRevision:expected.dataRevision,accessRevision:expected.accessRevision,catalog:initial.catalogSource.catalog,...(!recognition&&initial.catalogSource.ownedBankIds?{ownedBankIds:initial.catalogSource.ownedBankIds}:{}),...(initial.catalogSource.ledgerPartialRoles?{ledgerPartialRoles:initial.catalogSource.ledgerPartialRoles}:{}),timezone:expected.timezone};
  const contextWithin:NextStoreContext['within']=action=>within(async db=>{await guard(db);return action(db);});
  let nameEvidence:ReturnType<BindNames>|undefined,issuedSource=admissionSource?.issued,sourceFrame=admissionSource?.frame;
  const sourceDigest=recognition?hashSource():undefined;
  const basis=reader?.recognitionBasis(claim.row,!!publication);
  const basisDigest=basis&&recognition?.wire.recognitionDigest(basis);
  if(admissionSource){
   if(!basis||!basisDigest||admissionSource.frame.basisDigest!==basisDigest||admissionSource.frame.sourceDigest!==sourceDigest)
    return fail('AI_STATE_CHANGED');
   issuedCalculatorContinuation=admissionSource.completion;
   if(issuedCalculatorContinuation)issuedCalculatorContinuations.set(issuedCalculatorContinuation,admissionSource.frame);
  }
  const withExtraction=async<T>(budget:Parameters<BindNames>[2],
   use:(module:NameSourceModule,frame:RecognitionSourceFrame,issued:IssuedSource)=>T):Promise<T>=>{
   const module=await import('./analyzer-recognition-entity-source.ts');
   const {retireRecognitionExtractionSource}=await import('./analyzer-recognition-extraction-source.ts');
   const wire=recognition?.wire??await import('./analyzer-recognition-wire.ts');
   return contextWithin(async()=>{
    budget.tick();
    if(sourceRetired)fail('AI_STATE_CHANGED');
    // A cleaned/redacted original is never evidence for UTF-16 offsets in the
    // user's source. Do not retain or expose the unredacted input to fix this.
    if(!recognitionOriginalPreserved)fail('ANALYZER_SOURCE_CHANGED');
    sourceFrame??=Object.freeze({requestId:body.id,sourceDigest:sourceDigest??hashSource(),basisDigest:basisDigest??wire.recognitionDigest({
     scope,requestId:body.id,dataRevision:expected.dataRevision,accessRevision:expected.accessRevision,
    })});
    if(!issuedSource){
     issuedSource=Object.freeze(module.issueRecognitionCatalogSource(sourceFrame,body.text,initial.catalogSource,budget));
     if(issuedSource.status==='issued'){
      const handle=issuedSource.source;
      revokeIssuedHandle=()=>retireRecognitionExtractionSource(handle);
     }
    }
    return use(module,sourceFrame,issuedSource);
   }).catch(error=>{
    if(!(error instanceof RecognitionWorkLimit))retireSource();
    throw error;
   });
  };
  const readCanonicalNames:NextStoreContext['readCanonicalNames']=budget=>withExtraction(budget,(module,frame,issued)=>
   nameEvidence??=(issued.status==='issued'?module.bindRecognitionCatalogNames(issued.source,frame,budget):
    module.unresolvedRecognitionNames(frame,issued.reason)));
  const primary=recognition&&basis?(()=>{
   const {dispatch,certificate,http,credentials,fetcher}=recognition;
   return {basis,readRecognitionExtraction:(budget:Parameters<BindNames>[2])=>withExtraction(budget,(_module,_frame,issued)=>issued),
   async dispatchPrimary(quote:RecognitionDispatch){
    if(requiresSavedView||protectedLedgerView||requiresSectionChainContinuation||requiresPlanned||requiresEdit||requiresExpense||requiresDepositEdit||selectedCategory)return fail('AI_STATE_CHANGED');
    if(requiresStrictCalculatorReply||requiresLoanTermsC10)return fail('ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
    if(activeQuote)fail('ASSISTANT_CALL_LIMIT');
    if(!certificate||!http||(!fetcher&&!stated?.resource.stage)||quote.basis.requestId!==body.id||(stated&&isStatedPairLane(stated.resource.lane)
      ? typeof sourceDigest!=='string'||!branch||!statedApi?.statedPairQuoteForParent(branch.ticket,stated.resource,body.id,sourceDigest,quote)
      : quote.basis.sourceDigest!==sourceDigest)||quote.basis.basisDigest!==basisDigest||
     !isDeepStrictEqual(quote.certificate.price,modelProvider().policy.price)||quote.bound.modelVersion!==modelProvider().model.bound.modelVersion||
     quote.bound.inputTokens>modelProvider().model.bound.inputTokens||quote.bound.outputTokens>modelProvider().model.bound.outputTokens)return fail('ASSISTANT_MODEL_CHANGED');
    // Keep the existing journal and atomic reservation. No quote is trusted
    // merely because its fields are equal: enforce the issued exact bytes.
    dispatch.recognitionDispatchBody(quote,certificate!);
    await contextWithin(async()=>{});
    if(activeQuote)fail('ASSISTANT_CALL_LIMIT');
    activeQuote=quote;
    try{
     const result=stated?.resource.stage&&branch?await (await import('./analyzer-assistant-provider.ts')).callStagingRecognitionPrimary(modelProvider(),branch.ticket,quote,journal):
      await http.callRecognitionPrimary(credentials,fetcher!,certificate!,quote,journal,'allow');
     if(typeof result.value!=='string')return fail('ASSISTANT_RESPONSE_INVALID');
     return {value:result.value};
    }finally{
     try{
      // Accounting settles first, even on stale data. A transport/response
      // failure alone cannot revoke independently proven local evidence.
      // Keep the handle only after the actual guarded basis is rechecked.
      if(issuedSource?.status==='issued')await contextWithin(async()=>{});
     }finally{activeQuote=undefined;}
    }
   }};
  })():undefined;
  const finalizeUsage=async(db:PoolClient,countsAsAnswer:boolean)=>{
   if(countsAsAnswer){
    const billed=await db.query(`INSERT INTO commerce.analyzer_usage(user_id,request_id,anchor_at,period_start,units,input_tokens,output_tokens,provider,model,provider_version)
     SELECT user_id,request_id,anchor_at,period_start,1,(SELECT sum(input_tokens)::int FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2),(SELECT sum(output_tokens)::int FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2),provider,model,$3
     FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 AND step=$4 AND state='received' AND usage_state='reported'`,
    [userId,body.id,workflow,stepFor(agentPolicy?0:understandingIndex(receipt))]);if(billed.rowCount!==1)fail('AI_STATE_CHANGED');
   }
   await db.query("UPDATE commerce.analyzer_request SET state='completed',updated_at=clock_timestamp() WHERE user_id=$1 AND request_id=$2 AND state='received'",[userId,body.id]);
  };
  // Only callers past their own locked publication proof reach these
  // shared writes: ordinary coordinator-issued stage or the isolated nested
  // proof. This function grants no admission or execution authority.
  const persistRecognitionC10=async(db:PoolClient,p:Readonly<{
   answer:Answer;dependencies:readonly string[];statementFiles:readonly string[];
   deadline:number;status:NextRecognitionPublicationReply['result']['status'];planDigest:string|null;signedPlanDigest:string|null;
   bill:boolean|null;buildResult:(reply:NextRecognitionPublicationReply)=>PublishedResult|
    import('./analyzer-recognition-scoped-compound-publication-record.ts').RecognitionScopedCompoundPublishedResult;
   consumed?:RecognitionCheckpoint;expiresAtUs?:string;preservePending?:boolean;
  }>)=>{
   if(!publication||!recognition||!sourceDigest||!basisDigest||!statements||performance.now()>=p.deadline)return fail('AI_STATE_CHANGED');
   const {answer,dependencies,statementFiles}=p;
   // Compatibility metadata is display-only, never a legacy context handle.
   await db.query('INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,context,request) VALUES($1,$2,$3,$4,$5,NULL,$6)',
    [userId,body.id,body.chatId,body.text,JSON.stringify(answer),JSON.stringify(body)]);
   if(dependencies.length)await db.query('INSERT INTO finance.analyzer_dependency(user_id,message_id,transaction_id) SELECT $1,$2,unnest($3::uuid[])',[userId,body.id,dependencies]);
   if(statementFiles.length)await statements.persistRecognitionStatementDependencies(db,userId,body.id,statementFiles);
   const storedStatementFiles=await statements.readRecognitionStatementDependencies(db,userId,body.id);
   if(!isDeepStrictEqual([...storedStatementFiles].sort(),statementFiles))return fail('DEPENDENCY_UNAVAILABLE');
   if(p.bill!==null)await finalizeUsage(db,p.bill);
   const slot=receipt.calls[0];
   const next:NextRecognitionPublicationReply={id:body.id,answer,quota:await analyzerQuota(db,userId,true),result:{
    version:recognitionCheckpointVersion,status:p.status,planDigest:p.planDigest,replayed:false,asOfRevision:expected.dataRevision,
    historical:false,understandingCalls:slot&&!(slot.state==='failed'&&slot.code==='ASSISTANT_TURN_DEADLINE')?1:0,
   }};
   const result=p.buildResult(next);
   const signed=publication.prepareRecognitionPublication({requestId:body.id,requestFingerprint:fingerprint,sourceDigest,scope,basisDigest,
    planDigest:p.signedPlanDigest,resultDigest:recognition.wire.recognitionDigest(result),
    dependencyDigest:recognition.wire.recognitionDigest({transactions:dependencies,statementFiles})},key);
   const checkpoint:RecognitionCheckpoint={version:recognitionCheckpointVersion,head:body.id,mac:signed.mac};
   const complete={...receipt,result,conversation:{checkpoint,publication:signed}};
   if(Buffer.byteLength(JSON.stringify(complete))>2097152)fail('ASSISTANT_JOURNAL_TOO_LARGE');
   checkedAssistantReceipt({version:assistantWorkflowVersion,receipt:complete},fingerprint);
   const saved=await db.query('UPDATE finance.assistant_run SET receipt=$3 WHERE user_id=$1 AND request_id=$2',[userId,body.id,JSON.stringify(complete)]);
   if(saved.rowCount!==1)return fail('AI_STATE_CHANGED');
   // The immutable parent stays replayable as history but is never a capability again.
   if(p.consumed){
    const promoted=await db.query(`UPDATE finance.assistant_conversation SET conversation=$5
     WHERE user_id=$1 AND chat_id=$2 AND chat_epoch=$3 AND generation=$4 AND conversation=$6${p.expiresAtUs?
      ' AND (extract(epoch FROM clock_timestamp()) * 1000000)::bigint < $7::bigint':''}`,
     [userId,body.chatId,body.chatEpoch,body.generation,JSON.stringify(checkpoint),JSON.stringify(p.consumed),...(p.expiresAtUs?[p.expiresAtUs]:[])]);
    if(promoted.rowCount!==1)return fail('AI_STATE_CHANGED');
   }else if(!p.preservePending){
    await db.query(`INSERT INTO finance.assistant_conversation(user_id,chat_id,chat_epoch,generation,conversation) VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(user_id,chat_id) DO UPDATE SET conversation=EXCLUDED.conversation,generation=EXCLUDED.generation`,
     [userId,body.chatId,body.chatEpoch,body.generation,JSON.stringify(checkpoint)]);
   }
   const finished=await db.query(`UPDATE finance.analyzer_task_request SET state='completed',reply=$3,execution_token=NULL,execution_until=NULL
    WHERE user_id=$1 AND id=$2 AND state='pending' AND execution_token=$4 AND execution_until>clock_timestamp()`,
    [userId,body.id,JSON.stringify(next),token]);
   if(finished.rowCount!==1||performance.now()>=p.deadline)return fail('AI_STATE_CHANGED');
   await db.query('UPDATE finance.analyzer_chat SET modified_at=clock_timestamp() WHERE user_id=$1 AND id=$2',[userId,body.chatId]);
   return {next,result};
  };
  if(scoped){
   const state=scopedState;
   if(!state||!scopedApi||!recognition?.http||!finalSession||!transport?.scopedRehearsal||state.source.frame.basisDigest!==basisDigest)
    return fail('AI_CHAT_PROTOCOL_CHANGED');
   const issued=scopedApi.readRecognitionDurableScopedQuote(state.view,state.source,state.basis);
   if(!issued||!recognition.certificate||issued.quote===activeQuote||
      !isDeepStrictEqual(issued.quote.certificate,recognition.certificate)||issued.quote.bound.modelVersion!==modelProvider().model.bound.modelVersion||
      issued.quote.bound.inputTokens>modelProvider().model.bound.inputTokens||issued.quote.bound.outputTokens>modelProvider().model.bound.outputTokens||
      !isDeepStrictEqual(issued.quote.certificate.price,modelProvider().policy.price))return fail('ASSISTANT_MODEL_CHANGED');
   await contextWithin(async db=>{await finalSession(db);});
   if(modelResource&&receipt.calls.length===0&&!scopedApi.armApplicationScopedTurn(transport.scopedRehearsal.grant,state.view,state.source,state.basis))return fail('AI_CHAT_PROTOCOL_CHANGED');
   activeQuote=issued.quote;
   try{
    await recognition.http.callRecognitionPrimary(recognition.credentials,scoped.fetcher,recognition.certificate,issued.quote,journal,
     scoped.mode==='replay_only'||receipt.calls.length?'replay_only':'allow');
   }finally{activeQuote=undefined;}
   // Only the private writer can borrow this exact C10 transaction. Until
   // then, C08 and C09 perform their ordinary guarded read transactions.
   let lockedPublicationClient:PoolClient|undefined;
   const scopedWithin=<T>(fn:(db:PoolClient)=>Promise<T>)=>{
    const checked=async(db:PoolClient)=>{await finalSession(db);return fn(db);};
    return lockedPublicationClient?checked(lockedPublicationClient):contextWithin(checked);
   };
   const budget=recognitionWorkBudget(state.deadline,()=>performance.now());
   const witness=await scopedApi.issueRecognitionDurableScopedConcept(state.view,state.source,state.basis,
    transport.scopedRehearsal.grant,token,scopedWithin,budget);
   if(!witness)return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
   if(!scopedWriter){
    if(!('observe' in transport.scopedRehearsal))return fail('AI_CHAT_PROTOCOL_CHANGED');
    await transport.scopedRehearsal.observe({witness,grant:state.grant,source:state.source,basis:state.basis,within:scopedWithin});
    return fail('ANALYZER_SCOPED_REHEARSAL_COMPLETE');
   }
   if(!scopedRecord||!calendarTrust||!ledgerCalendar||!reader||expected.checkpointHead!==null||expected.checkpointMac!==null)
    return fail('AI_CHAT_PROTOCOL_CHANGED');
   const [c09,staging]=await Promise.all([import('./analyzer-recognition-scoped-compound-plan.ts'),
    import('./analyzer-recognition-scoped-compound-staged-projection.ts')]);
   const windowBasis={ownerId:userId,generation:scope.generation,timezone:expected.timezone,asOf:claim.row.input.now};
   const current=()=>scopedWithin(async()=>true);
   const plan=await c09.compileRecognitionDurablyScopedCompoundPlan(witness,state.grant,state.source,state.basis,current,budget);
   if(!plan)return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
   let claimedOuter=false;
   const nativeContext:Parameters<typeof c09.executeRecognitionDurablyScopedCompoundPlan>[1]={basis:state.basis,within:scopedWithin,
    readExactLedgerCalendar:(db,range,dataset,declared)=>ledgerCalendar.readExactRecognitionCalendarWindow(db,windowBasis,range,calendarTrust,dataset,declared)};
   const result=appModel?await c09.executeRecognitionApplicationCompoundPlan(plan,nativeContext,authorize,budget):
    await c09.executeRecognitionDurablyScopedCompoundPlan(plan,nativeContext,async actual=>{
     if(claimedOuter||actual!==plan)return false;claimedOuter=true;return current();
    },budget);
   const staged=result&&await staging.prepareRecognitionScopedCompoundStagedProjection(witness,state.grant,state.source,state.basis,plan,result,budget);
   if(!staged)return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
   const prior=staging.readRecognitionScopedCompoundStagedProjection(staged,state.source,state.basis);
   if(!prior)return fail('ANALYZER_SCOPED_REHEARSAL_UNPROVED');
   const signed=await dispatchTransaction(pool,userId,state.deadline,async db=>{
    await guard(db);
    if(await savedContext(db)||!await sameStoredSlots(db)||receipt.calls.length!==1||receipt.calls[0]?.state!=='received')
     return fail('AI_STATE_CHANGED');
    await finalSession(db,state.deadline);
    if(appModel&&!await scopedApi.currentApplicationScopedNativeWork(witness,plan.outerPlanDigest,db))return fail('AI_STATE_CHANGED');
    lockedPublicationClient=db;
    try{
     const fresh=await staging.recheckRecognitionScopedCompoundStagedProjection(staged,state.source,state.basis,budget);
     if(!fresh||fresh!==prior||fresh.marker.manifest.settlement.requestFingerprint!==fingerprint||
        fresh.marker.manifest.settlement.bindingDigest!==state.view.bindingDigest||
        fresh.marker.manifest.settlement.callFingerprint!==receipt.calls[0].fingerprint||
        !staging.matchesRecognitionScopedCompoundDependencyPins(fresh.marker.manifest,fresh.dependencies))
      return fail('DEPENDENCY_UNAVAILABLE');
     const {transactions:dependencies,statementFiles}=fresh.dependencies;
     await reader.checkDependencies(db,dependencies);
     // Serialize with the existing owner slot admission. The current scoped
     // assistant_0 hold already counts as one reserved entitlement.
     await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cloud-task-dispatch:'+userId]);
     const quota=await analyzerQuota(db,userId,true);
     if(!quota.available||quota.limit===null||!quota.reserved||quota.used+quota.reserved>quota.limit)return fail('AI_QUOTA_EXHAUSTED');
     const answer=scopedRecord.scopedCompoundPublicationPlaceholderAnswer(body.generation,expected.dataRevision,claim.row.input.now);
     // No generic checkpoint can ever disclose or continue this private nested result.
     const published=await persistRecognitionC10(db,{answer,dependencies,statementFiles,deadline:state.deadline,
      status:'ok',planDigest:fresh.marker.manifest.outerPlanDigest,signedPlanDigest:fresh.marker.manifest.outerPlanDigest,
      bill:true,preservePending:!modelResource,
      buildResult:reply=>({version:scopedRecord.recognitionScopedCompoundPublicationVersion,reply,marker:fresh.marker,presentation:fresh.presentation})});
     if(appModel&&appModule?.applicationSemanticResource(appModel,pool,userId)!==modelResource)return fail('AI_STATE_CHANGED');
     if(!('presentation' in published.result))return fail('AI_STATE_CHANGED');
     return published.result;
    }finally{lockedPublicationClient=undefined;}
   });
   return scopedRecord.presentPrivateScopedCompoundReply(signed,false);
  }
  if(expected.proposalPreview){
   if(!validRecognitionProposalPreviewScope(expected)||!wantsDraft||!reader||!previewApi||!finalSession||!basisDigest||
    !recognitionOriginalPreserved||receipt.calls.length||receipt.route||receipt.result||receipt.conversation)return fail('AI_CHAT_PROTOCOL_CHANGED');
   const deadline=performance.now()+7000;
   return await dispatchTransaction(pool,userId,deadline,async db=>{
    await guard(db);await finalSession(db,deadline);
    if(!await sameStoredSlots(db))return fail('AI_STATE_CHANGED');
    const d=await readDraft(db,expected,claim.row.input,claim.row.anchorExact,claim.row.periodExact);
    if(d.record.frame.sourceDigest!==sourceDigest||d.record.frame.basisDigest!==basisDigest)return fail('AI_STATE_CHANGED');
    const answer={...d.placeholder,generation:body.generation,revision:expected.dataRevision,computedAt:claim.row.input.now};
    const planDigest=d.record.planDigest;
    const {next}=await persistRecognitionC10(db,{answer,...d.lineage,status:'ok',planDigest,signedPlanDigest:planDigest,
     bill:null,preservePending:expected.proposalPreview!==recognitionStructuredCataloguePreview,deadline,buildResult:reply=>({reply,proposalPreview:d.record,
      staged:{outcomes:[{id:recognitionPreviewStep(d.record.version),status:'view_ready'}],planDigest,execution:null}})});
    // Forward only a presentation reconstructed from the durable, authenticated receipt, not the pre-save native draft.
    const committed=(await own(db)).rows[0];if(!committed)return fail('AI_STATE_CHANGED');
    const verified=await reader.readPublication(db,committed);
    const display=await previewApi.reopenRecognitionDraft(db,reader,verified,body.text,recognitionWorkBudget(deadline),authorize);
    if(!display)return fail('AI_STATE_CHANGED');
    await finalSession(db,deadline);return {...next,answer:display};
   });
  }
  if(publicationExecute){
   if(!publication||!primary||!recognition||!basis||!sourceDigest||!basisDigest)return fail('AI_CHAT_PROTOCOL_CHANGED');
   let reply:NextRecognitionPublicationReply|undefined,attempted=false;
   // Admission and C10 must agree on the same live authenticated recipe.
   // Re-reading only the receipt/HMAC would miss lost source authority.
   const currentRecognitionRecipeHead=async(db:PoolClient)=>{
    if(sourceRetired||!recognitionOriginalPreserved||!basis||basis.globalSnapshotDigest===undefined||
     !recognitionHasUnfilteredLedgerScope(basis))return null;
    const checkpoint=await savedContext(db);
    if(!checkpoint||checkpoint.head!==expected.checkpointHead||checkpoint.mac!==expected.checkpointMac)return null;
    const prior=await reader!.readPublicationHead(db,checkpoint);
    if(!prior||prior.callState&&prior.callState!=='received'||
     !recognitionHasUnfilteredLedgerScope(prior.recordedBasis)||typeof basis.erasureRevision!=='string'||
     basis.erasureRevision!==prior.recordedBasis.erasureRevision||
     prior.recordedBasis.globalSnapshotDigest!==basis.globalSnapshotDigest||
     prior.expected.accessRevision!==expected.accessRevision||
     prior.expected.timezone!==expected.timezone||!Number.isFinite(Date.parse(prior.recordedAt))||
     Date.parse(prior.recordedAt)>Date.parse(claim.row.input.now))return null;
    return prior;
   };
   const currentQuarterRecipe=async(db:PoolClient)=>{
    const prior=await currentRecognitionRecipeHead(db);
    if(!prior||prior.callState||!prior.currentLedgerWindowPolicy||prior.stored.reply.answer.mode!=='deterministic'||
     prior.stored.reply.result.understandingCalls!==0||prior.stored.reply.result.status!==prior.stored.staged.execution?.status)return null;
    const q=await import('./analyzer-recognition-quarter-coverage.ts');
    if(!q.sameQuarterReadBasis(prior.recordedBasis,basis))return null;
    return q.inspectQuarterCoverageExecution(prior.stored.staged.execution)?.recipe??null;
   };
   const readRecognitionQuarterHead=()=>contextWithin(async db=>{
    const fresh=await currentQuarterRecipe(db);
    if(!fresh){retireQuarterHead();return null;}
    if(!isDeepStrictEqual(issuedQuarterHead,fresh)){
     retireQuarterHead();issuedQuarterHead=Object.freeze(fresh);
     issuedQuarterHeads.set(issuedQuarterHead,Object.freeze({requestId:body.id,sourceDigest,basisDigest}));
    }
    return issuedQuarterHead??null;
   }).catch(error=>{retireQuarterHead();throw error;});
   const currentRecognitionCreditModeRecipe=async(db:PoolClient)=>{
    const prior=await currentRecognitionRecipeHead(db);
    if(!prior||prior.callState||!prior.hasDependencies||prior.expected.dataRevision!==expected.dataRevision||
      prior.recordedBasis.certificate!==recognition.wire.recognitionDigest(null)||
      (prior.stored.reply.result.status!=='partial'&&prior.stored.reply.result.status!=='ok')||prior.stored.reply.result.understandingCalls!==0||
      prior.stored.reply.answer.mode!=='deterministic')return null;
    const {creditModeHeadFromPublication}=await import('./analyzer-recognition-loan-modes.ts');
    return creditModeHeadFromPublication(prior.stored.staged,prior.recordedBasisDigest,prior.expected.dataRevision,
      prior.expected.accessRevision,prior.transactionDependencyDigest,prior.stored.reply.answer.text);
   };
   const readRecognitionCreditModeHead=()=>contextWithin(async db=>{
    const candidate=await currentRecognitionCreditModeRecipe(db);
    if(!candidate){retireCreditModeHead();return null;}
    if(!isDeepStrictEqual(candidate,issuedCreditModeHead)){
     retireCreditModeHead();issuedCreditModeHead=candidate;creditModeHeadWasIssued=true;
     issuedCreditModeHeads.set(candidate,Object.freeze({requestId:body.id,sourceDigest,basisDigest}));
    }
    return issuedCreditModeHead??null;
   }).catch(error=>{retireCreditModeHead();throw error;});
   const currentRecognitionLedgerPair=async(db:PoolClient)=>{
    const previous=await currentRecognitionRecipeHead(db);
    return previous&&basis?reader!.ledgerPeriodPair(db,previous,basis):null;
   };
   const readRecognitionLedgerPair=()=>contextWithin(async db=>{
    const fresh=await currentRecognitionLedgerPair(db);
    if(!fresh){retireLedgerPair();return null;}
    if(!isDeepStrictEqual(fresh,issuedLedgerPair)){
     retireLedgerPair();issuedLedgerPair=fresh;ledgerPairWasIssued=true;
     issuedLedgerPairs.set(fresh,Object.freeze({requestId:body.id,sourceDigest,basisDigest}));
    }
    return issuedLedgerPair??null;
   }).catch(error=>{retireLedgerPair();throw error;});
   const refreshRequested=!!ledgerRefreshSourceSpans(body.text);
   const merchantRegroupRequested=!!ledgerMerchantRegroupSource(body.text);
   const currentRecognitionLedgerRecipe=async(db:PoolClient)=>{
    const prior=await currentRecognitionRecipeHead(db);
    if(!prior)return null;
    // No earlier head or previous value is substituted. Even a partial
    // approved recipe requires fresh financial computation on the new turn.
    return merchantRegroupRequested?reader!.ledgerMerchantRegroupRecipeFromPublication(prior,basis):
     refreshRequested?reader!.ledgerRefreshRecipeFromPublication(prior,basis):
     reader!.ledgerRecipeFromPublication(prior)??(writesGroupedPeriodEdit?reader!.groupedPeriodRecipeFromPublication(prior,basis):null);
   };
   const readRecognitionLedgerHead=()=>contextWithin(async db=>{
    const candidate=await currentRecognitionLedgerRecipe(db);
    if(!candidate){retireLedgerHead();return null;}
    if(!isDeepStrictEqual(candidate,issuedLedgerHead)){
     retireLedgerHead();
     issuedLedgerHead=candidate;
     ledgerHeadWasIssued=true;
     issuedLedgerHeads.set(candidate,Object.freeze({requestId:body.id,sourceDigest,basisDigest}));
    }
    return issuedLedgerHead??null;
   }).catch(error=>{retireLedgerHead();throw error;});
   let issuedSectionEdit:import('./analyzer-recognition-section-chain.ts').RecognitionSectionChain|undefined;
   const reopenSectionEdit=async(db:PoolClient,source:RecognitionExtractionSource,signedBasis:JsonObject,budget:Parameters<BindNames>[2])=>{
    if(!requiresSectionChainContinuation||sourceRetired||!recognitionOriginalPreserved||issuedSource?.status!=='issued'||
     source!==issuedSource.source||!isDeepStrictEqual(signedBasis,basis))return null;
    const active=await savedContext(db);
    if(!active||active.head!==expected.checkpointHead||active.mac!==expected.checkpointMac)return null;
    const prior=await reader!.readPublicationHead(db,active);
    const opened=prior&&await reader!.readSectionChainEdit(db,active,prior,source,basis,budget,admissionSource?.catalogSource);
    return opened?{...opened,active}:null;
   };
   const readRecognitionSectionChainEdit:NextRecognitionPublicationContext['readRecognitionSectionChainEdit']=(source,b,budget)=>
    contextWithin(async db=>{
     const fresh=await reopenSectionEdit(db,source,b,budget);
     if(!fresh)return null;
     revokeSectionChainParent?.();revokeSectionChainParent=fresh.close;issuedSectionEdit=fresh.chain;
     return issuedSectionEdit;
    });
   let issuedSavedView:RecognitionSavedViewReceipt|undefined;
   const reopenSavedView=async(db:PoolClient,source:RecognitionExtractionSource,signedBasis:JsonObject,budget:Parameters<BindNames>[2])=>{
    if(!requiresSavedView||sourceRetired||!writesSavedView||!recognitionOriginalPreserved||
     issuedSource?.status!=='issued'||source!==issuedSource.source||!isDeepStrictEqual(signedBasis,basis))return null;
    const active=await savedContext(db);
    if(!active||active.head!==expected.checkpointHead||active.mac!==expected.checkpointMac)return null;
    const previous=await reader!.readPublicationHead(db,active);
    const p=previous&&await prepareSavedView!(db,active,previous,source,basis,budget);
    return p?{...p,active}:null;
   };
   const readRecognitionSavedView:NextRecognitionPublicationContext['readRecognitionSavedView']=(source,b,budget)=>
    contextWithin(async db=>{
     const fresh=await reopenSavedView(db,source,b,budget);
     return fresh?(issuedSavedView=fresh.receipt):null;
    });
   const ledgerWindowReads=new Map<string,RecognitionLedgerWindows[number]>();
   const calendarBasis={ownerId:userId,generation:scope.generation,timezone:expected.timezone,asOf:claim.row.input.now};
   const plannedObligationView:RecognitionPlannedObligationC10<object>|undefined=requiresPlanned?{
    async resolveAdmitted(frame,_ticket,_budget){
     return plannedAdmission&&plannedBridge?.isRecognitionPlannedObligationWitness(plannedAdmission.witness,{
      requestId:frame.requestId,sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest})?plannedAdmission.witness:null;
    },
    async publish(_ticket,staged,_placeholder,live,deadline){
     if(attempted||!plannedAdmission||receipt.calls.length||receipt.route||!await live())return false;
     attempted=true;
     const witness=plannedAdmission.witness;
     const {publishRecognitionPlannedObligationLocked}=await import('./analyzer-recognition-obligation-list-writer.ts');
     // Same turn deadline and lease guard, with no second wall-clock allowance.
     const committed=await dispatchTransaction(pool,userId,deadline,async db=>{
      await guard(db);
      if(!await canReadPlanned(db)||!await sameStoredSlots(db))return fail('AI_STATE_CHANGED');
      const head=await savedContext(db);
      if(finalSession)await finalSession(db,deadline);
      const prepared=await publishRecognitionPlannedObligationLocked(db,{scope,body,expected,checkpoint:head,recordedAt:claim.row.input.now,
       token,fingerprint,key,witness,basis,staged,deadline});
      if(!fixture?.expectSyntheticPlannedObligationCommit(transport?.plannedObligationFixture,pool,scope,body.id,prepared.checkpoint,fingerprint,token))
       return fail('AI_STATE_CHANGED');
      return prepared;
     });
     if(!fixture?.acknowledgeSyntheticPlannedObligationCommit(transport?.plannedObligationFixture,pool,scope,body.id,committed.checkpoint,token))
      return fail('AI_CHAT_PROTOCOL_CHANGED');
     const {renderRecognitionPlannedObligationList}=await import('./analyzer-recognition-obligation-list-display.ts');
     // No renderer output exists before COMMIT or enters FINANCE storage.
     reply={...committed.reply,answer:{...committed.reply.answer,text:renderRecognitionPlannedObligationList(committed.display)}};
     return true;
    },
   }:undefined;
   await publicationExecute({...primary,...(recurringAdmission?{recurringHistoryProof:recurringAdmission}:{}),...(selectedCategory&&categoryAdmission?{expenseCategoryProof:categoryAdmission}:{}),...(selectedAmount&&amountAdmission?{purchaseAmountProof:amountAdmission}:{}),...(requiresExpense&&expenseAdmission?{expenseLoanFixture:{...expenseAdmission,
    windows:()=>Object.freeze([...ledgerWindowReads.values()])}}:{}),calendar:{now:new Date(claim.row.input.now),timezone:expected.timezone},
    environment:structuredClone(environment),within:contextWithin,
    ...(requiresEdit&&editLane&&editAdmission?{savingsTargetEdit:{admission:editAdmission,
     matchesNode:(source:RecognitionExtractionSource,node:VerifiedRecognitionNode)=>!sourceRetired&&!!editAdmission&&
      issuedSource?.status==='issued'&&source===issuedSource.source&&!!editLane?.matchesNode(editAdmission,source,basis,node)}}:{}),
...(plannedObligationView?{plannedObligationView}:{}),readCanonicalNames,readRecognitionLedgerHead,readRecognitionLedgerPair,readRecognitionCreditModeHead,readRecognitionQuarterHead,requiresSavedView,readRecognitionSavedView,requiresSectionChainContinuation,readRecognitionSectionChainEdit,
    ...(calendarTrust?{async readExactLedgerCalendar(db,range,dataset,declared){
     const result=await ledgerCalendar!.readExactRecognitionCalendarWindow(db,calendarBasis,range,calendarTrust,dataset,declared);
     if(!result)return null;
     const key=ledgerCalendar!.recognitionLedgerWindowKey(range),prior=ledgerWindowReads.get(key);
     if(prior&&!isDeepStrictEqual(prior,result.manifest))return fail('AI_STATE_CHANGED');
     ledgerWindowReads.set(key,result.manifest);
     return result;
    }}:{}),
    ...(loanTermsC10?{loanTermsC10}:{}),
    ...(goalAdvice?{goalAdvice}:{}),
    ...(protectedLedgerView?{readProtectedLedgerView:(source,signedBasis)=>contextWithin(async()=>
     issuedSource?.status==='issued'&&issuedSource.source===source&&!sourceRetired&&isDeepStrictEqual(signedBasis,basis)?
      protectedLedgerAdmission??null:null)}:{}),
    ...(ownedChoice?{ownedChoice}:{}),
    ...(independentFreshCalculator?{independentFreshCalculator}:{}),
    ...(depositEdit?{depositEdit}:{}),
    syntheticExactRefGrant:exactResource?exactResource.grant:readSyntheticExactGrant(deterministic,userId),requiresStrictCalculatorReply,permitsGoalRateWriter:initial.permitsGoalRateWriter,permitsGoalNetIncomeWriter:initial.permitsGoalNetIncomeWriter,permitsFinancePremiseWriter:initial.permitsFinancePremiseWriter,permitsSavingsHorizonWriter:initial.permitsSavingsHorizonWriter,
    permitsLoanRateCadenceWriter:initial.permitsLoanRateCadenceWriter,
    readRecognitionCalculatorContinuation: async()=>!sourceRetired ? issuedCalculatorContinuation??null:null,
    async commit(rawStaged,rawAnswer,rawDependencies,deadline,rawStatementFiles=[],rawExpenseReceipt){
     if(attempted||requiresPlanned)return fail('AI_STATE_CHANGED');
     attempted=true;
     if(!Number.isFinite(deadline)||performance.now()>=deadline)return false;
     if(!coordinator!.isIssuedRecognitionStaged(rawStaged,{requestId:body.id,sourceDigest,basisDigest}))
      return fail('ANALYZER_PUBLICATION_EVIDENCE_INVALID');
     // Only this isolated signed branch has a proved local terminal refusal.
     // Finish its own no-send task, not the signed question or any competitor.
     if(writesCoordinatedLedgerChoice&&ownedChoice?.kind==='complete'&&ownedChoice.version===recognitionCoordinatedLedgerChoice&&
       (rawStaged.execution?.status==='partial'||rawStaged.execution?.status==='unavailable')){
      const grant=ownedChoice;
      const {recognitionLedgerOutputChoiceAnswer}=await import('./analyzer-recognition-ledger-operation-list.ts');
      const withheld=recognitionLedgerOutputChoiceAnswer(rawStaged,grant.selector,grant.selection);
      if(!withheld||!isDeepStrictEqual(withheld,rawAnswer)||grant.selection==='merchant_groups'||!finalSession||!ownedChoiceApi||
       issuedSource?.status!=='issued'||grant.source!==issuedSource.source||!ownedChoiceApi.isIssuedRecognitionOwnedChoice(grant)||
       receipt.calls.length||receipt.route||receipt.result||receipt.conversation)return fail('AI_STATE_CHANGED');
      await within(async db=>{
       await guard(db);
       const prior=await reader!.readPublicationHead(db,grant.parent.checkpoint),parent=prior&&reader!.ownedChoiceParent(prior);
       if(!parent||!isDeepStrictEqual(parent,grant.parent)||!await sameStoredSlots(db)||
        !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
       await finalSession(db,deadline);
       if(!ownedChoiceApi.ownedChoiceLive(parent.question,await ownedChoiceApi.ownedChoiceClockUs(db)))return fail('AI_STATE_CHANGED');
       const ended=await db.query(`UPDATE finance.analyzer_task_request t
        SET state='cancelled',execution_token=NULL,execution_until=NULL
        WHERE (t.user_id,t.id,t.execution_token,t.chat_id,t.chat_epoch,t.generation)=($1,$2,$3,$4,$5,$6)
         AND t.state='pending' AND t.reply IS NULL AND t.execution_until>clock_timestamp()
         AND t.expected->>'ownedChoiceVersion'=$7 AND t.expected->>'ownedChoiceTargetDigest'=$8
         AND EXISTS (SELECT 1 FROM finance.assistant_run r WHERE (r.user_id,r.request_id)=(t.user_id,t.id)
          AND r.workflow=$9 AND r.receipt=jsonb_build_object('fingerprint',$10::text,'calls','[]'::jsonb))
         AND NOT EXISTS (SELECT 1 FROM finance.analyzer_message m WHERE (m.user_id,m.id)=(t.user_id,t.id))`,
        [userId,body.id,token,scope.chatId,scope.chatEpoch,scope.generation,grant.version,parent.digest,nextStoreVersion,fingerprint]);
       if(ended.rowCount!==1)return fail('AI_STATE_CHANGED');
      });
      return false;
     }
     // An unresolved dispatched call takes precedence over answer validation.
     // A malformed or generic clarification must not mask this durable state;
     // the guarded final transaction also rechecks it before writing anything.
     const delivery=receipt.calls[0];
     if(delivery?.state==='sent'||delivery?.state==='unknown')return fail('ASSISTANT_DELIVERY_UNKNOWN');
     const staged=JSON.parse(JSON.stringify(rawStaged)) as NextRecognitionStaged;
     const answerInput=JSON.parse(JSON.stringify(rawAnswer)) as Answer;
     const marketModule=isRecognitionMarketStage(staged,answerInput.text)&&await import('./analyzer-recognition-market-publication.ts');
     const liveMarket=(now:Date|undefined)=>!marketModule||!!deterministicBinding&&!rawDependencies.length&&!rawStatementFiles.length&&!receipt.calls.length&&!receipt.route&&
      marketModule.verifiedMarketDisplay(deterministicBinding,userId,basis,staged,body.text,claim.row.input.now,now,answerInput);
     if(!liveMarket(new Date(claim.row.input.now)))return fail('AI_STATE_CHANGED');
     if(!allowedOwnedOperationListAnswer(answerInput,requiresOwnedChoice?ownedChoice:undefined))return fail('NEXT_RESULT_INVALID');
     const dependencies=[...new Set(rawDependencies.map(uuid))].sort();
     const statementFiles=[...new Set(rawStatementFiles.map(uuid))].sort();
     if(requiresExpense!==!!rawExpenseReceipt||rawExpenseReceipt&&rawExpenseReceipt.version!==expected.expenseLoanFixture||
        !requiresExpense&&hasRecognitionHiddenExpensePercentage(staged))return fail('NEXT_RESULT_INVALID');
     const expenseModule=requiresExpense?await import('./analyzer-recognition-expense-loan-window.ts'):undefined;
     const expenseFrame={requestId:body.id,sourceDigest,basisDigest};
     const observedWindows=[...ledgerWindowReads.values()];
     const expenseRange=expenseModule?.requireRecognitionExpenseLoanHiddenWindow(staged,expenseFrame,
      rawExpenseReceipt,observedWindows,dependencies,statementFiles);
     if(requiresExpense&&(!expenseRange||receipt.calls.length||receipt.route||
       !isDeepStrictEqual(answerInput,expenseModule!.recognitionExpenseLoanAnswer(staged,selectedExpenseVersion))))return fail('NEXT_RESULT_INVALID');
     if(selectedAmount){
      if(!amountAdmission||receipt.calls.length||receipt.route||!isDeepStrictEqual(answerInput,(await import('./analyzer-recognition-purchase-amount-display.ts')).purchaseAmountAnswer(staged,amountAdmission.proof.node,amountAdmission.proof.view)))
       return false;
     }
     const categoryModule=selectedCategory?await import('./analyzer-recognition-expense-category-publication.ts'):undefined;
     if(selectedCategory&&(!categoryAdmission||!categoryModule||receipt.calls.length||receipt.route||
       !categoryModule.expenseCategoryGrantCurrent(categoryAdmission,basis)||!categoryModule.verifiesRecognitionExpenseCategoryDependencies(staged,dependencies,statementFiles,basis)||
       !isDeepStrictEqual(answerInput,categoryModule.recognitionExpenseCategoryAnswer(staged,categoryAdmission))))return fail('NEXT_RESULT_INVALID');
     if(recurringFixture&&(!recurringAdmission||!recurringPublication||receipt.calls.length||receipt.route||
       !isDeepStrictEqual(dependencies,recurringAdmission.observed.transactions)||
       !isDeepStrictEqual(statementFiles,recurringAdmission.observed.statements)||
       !isDeepStrictEqual(answerInput,recurringPublication.historicalRecurringDisplay(staged,recurringAdmission.grant,recurringAdmission.observed)?.answer)))
       return fail('NEXT_RESULT_INVALID');
     if(hasLedgerRefresh(staged)&&(!refreshRequested||receipt.calls.length||receipt.route||!issuedLedgerHead||
      !ledgerRefreshKeepsRecipe(staged,issuedLedgerHead)))return fail('NEXT_RESULT_INVALID');
     if(isRecognitionGroupedPeriodEdit(staged)){
      const source=issuedSource?.status==='issued'?issuedSource.source:null;
      const binding=await import('./analyzer-recognition-ledger-binding.ts');
      const target=source&&binding.recognitionGroupedPeriodTarget(source,basis,recognitionWorkBudget(deadline,()=>performance.now()));
      if(!writesGroupedPeriodEdit||!source||!target||!isIssuedRecognitionLedgerHead(issuedLedgerHead,source.frame)||
       receipt.calls.length||receipt.route||!verifiesRecognitionGroupedPeriodEdit(staged,issuedLedgerHead,target,{
        basisDigest,dataRevision:expected.dataRevision,accessRevision:expected.accessRevision,registryHash:recognition.wire.recognitionWire.registryHash,
        transactionsDigest:recognition.wire.recognitionDigest(dependencies),hasDependencies:!!(dependencies.length||statementFiles.length)})||
       !isDeepStrictEqual(answerInput,recognitionGroupedPeriodEditAnswer(staged)))return fail('NEXT_RESULT_INVALID');
     }
     if(hasLedgerMerchantRegroup(staged)&&(!merchantRegroupRequested||receipt.calls.length||receipt.route||!issuedLedgerHead||
      !ledgerMerchantRegroupKeepsPopulation(staged,issuedLedgerHead,{transactionsDigest:recognition.wire.recognitionDigest(dependencies),
       statementFilesDigest:recognition.wire.recognitionDigest(statementFiles),hasDependencies:!!(dependencies.length||statementFiles.length)})))
      return fail('NEXT_RESULT_INVALID');
     const quarterPublication=staged.execution?.outputs.some(row=>row.id==='quarter-coverage-ledger');
     if(quarterPublication){
      const q=await import('./analyzer-recognition-quarter-coverage.ts');
      const pin=q.quarterCoverageParentPin(basis);
      const edit=pin&&issuedQuarterHead&&issuedSource?.status==='issued'&&isIssuedRecognitionQuarterHead(issuedQuarterHead,issuedSource.source.frame)?
       q.quarterScopeReplyFromCurrentParent(staged,issuedSource.source,basis,issuedQuarterHead,recognitionWorkBudget(deadline,()=>performance.now())):null;
      if(pin&&!edit||receipt.calls.length||receipt.route||
        !q.validatesQuarterCoveragePublication(staged,basis,body.text,dependencies,statementFiles,edit??undefined)||
        !isDeepStrictEqual(answerInput,q.quarterCoverageAnswer(staged.execution)))return fail('NEXT_RESULT_INVALID');
     }
     if(ledgerCalendar!.isRecognitionCertifiedCivilComparisonExecution(staged.execution)){
      const m=await import('./analyzer-recognition-matched-month.ts');
      const monthBody=m.certifiedCivilComparisonBody(staged.execution,basis,body.text);
      const fact=staged.execution?.outputs[0]?.outputs[0]?.fact;
      if(!monthBody||monthBody.explicit&&(!writesExplicitRelativeCivil||
         !m.verifiesExplicitRelativeCivilStaging(staged,basis,body.text))||receipt.calls.length||receipt.route||
       !isDeepStrictEqual(answerInput,m.recognitionCertifiedCivilComparisonAnswer(staged.execution,basis,body.text))||
       (monthBody.kind==='exact'?(fact?.quality!=='exact'||fact.provenance.dependencyDigest!==recognition.wire.recognitionDigest(dependencies)||
        fact.provenance.fileDigest!==recognition.wire.recognitionDigest(statementFiles)):(dependencies.length||statementFiles.length)))return fail('NEXT_RESULT_INVALID');
     }
     const requiredWindows=expenseRange?[expenseRange]:ledgerCalendar!.requiredRecognitionLedgerWindows(staged.execution);
     if(!requiredWindows)return fail('NEXT_RESULT_INVALID');
     const exactWindows=requiredWindows.map(r=>ledgerWindowReads.get(ledgerCalendar!.recognitionLedgerWindowKey(r)));
     if(exactWindows.some(m=>!m||m.fileIds.some(id=>!statementFiles.includes(id))))return fail('DEPENDENCY_UNAVAILABLE');
     const ledgerWindows=exactWindows.length?(exactWindows as RecognitionLedgerWindows):undefined;
     if(answerInput.purchaseExtrema&&!(await import('./analyzer-recognition-purchase-extrema.ts')).purchaseExtremaManifestMatches(staged.execution,ledgerWindows))return fail('DEPENDENCY_UNAVAILABLE');
     if(selectedAmount&&!(await import('./analyzer-recognition-purchase-amount-display.ts')).verifiesPurchaseAmountDependencies(
      staged,dependencies,statementFiles,ledgerWindows,basisDigest,expected.dataRevision,expected.accessRevision))
      return fail('DEPENDENCY_UNAVAILABLE');
     const protectedStage=inspectProtectedLedgerViewStage(staged,{requestId:body.id,sourceDigest,basisDigest});
     if(protectedStage.status==='invalid'||!!protectedLedgerView!==(protectedStage.status==='protected_view')||
      protectedStage.status!=='protected_view'&&answerInput.text===protectedLedgerViewPlaceholder)return fail('NEXT_RESULT_INVALID');
     if(protectedStage.status==='protected_view'&&(!protectedLedgerAdmission||receipt.calls.length||receipt.route||ledgerWindows||
      !isDeepStrictEqual(protectedStage.receipt,protectedLedgerAdmission.receipt)||
      !isDeepStrictEqual(dependencies,protectedLedgerAdmission.transactions)||!isDeepStrictEqual(statementFiles,protectedLedgerAdmission.statementFiles)||
      !isDeepStrictEqual(answerInput,{registryVersion,mode:'deterministic',text:protectedLedgerViewPlaceholder})))return fail('NEXT_RESULT_INVALID');
     const classified=protectedStage.status==='protected_view'?{status:'not_view' as const}:
      cashViews!.inspectRecognitionSavedViewStaging(staged,{requestId:body.id,sourceDigest,basisDigest});
     if(classified.status==='invalid'||requiresSavedView!==(classified.status==='marked_view')||
      (classified.status==='marked_view'&&(!issuedSavedView||!isDeepStrictEqual(issuedSavedView,classified.receipt)||
       classified.receipt.view!==expectedView||dependencies.length||statementFiles.length||receipt.calls.length||
       !isDeepStrictEqual(answerInput,{registryVersion,mode:'deterministic',text:cashViews!.recognitionSavedViewPlaceholder(classified.receipt.view)})))||
      (!requiresSavedView&&cashViews!.isRecognitionSavedViewPlaceholder(answerInput.text)))return fail('NEXT_RESULT_INVALID');
     if(!Array.isArray(staged.outcomes)||!staged.outcomes.length||staged.outcomes.some(o=>o.status==='command_ready')||
      (staged.planDigest===null)!==(staged.execution===null)||
      staged.execution!==null&&!['ok','partial','unavailable'].includes(staged.execution.status)||
      staged.execution!==null&&!staged.execution.outputs.length||
      staged.execution===null&&staged.outcomes.some(o=>o.status==='semantic_ready'||o.status==='interpreted_needs_compilation')||
      answerInput.registryVersion!==registryVersion||typeof answerInput.text!=='string'||!answerInput.text.trim()||answerInput.text.length>100000||
      !displayPolicy!.verifiesRecognitionDisplayMetadata(answerInput,staged.execution))return fail('NEXT_RESULT_INVALID');
     let savedEdit:ReturnType<typeof import('./analyzer-recognition-savings-target-edit-publication.ts')['stageSavingsTargetEditStorage']>=null;
     if(requiresEdit){
      if(!editAdmission||!editLane||issuedSource?.status!=='issued'||dependencies.length||statementFiles.length||
       ledgerWindows||receipt.calls.length||receipt.route||!editLane.matchesNode(editAdmission,issuedSource.source,basis,editAdmission.node))
       return fail('NEXT_RESULT_INVALID');
      const {stageSavingsTargetEditStorage}=await import('./analyzer-recognition-savings-target-edit-publication.ts');
      savedEdit=stageSavingsTargetEditStorage(editAdmission,staged,answerInput);
      if(!savedEdit)return fail('NEXT_RESULT_INVALID');
     }
     if(requiresDepositEdit){
      if(!depositEdit||issuedSource?.status!=='issued'||!exactEditProofLive(depositEdit,issuedSource.source)||
       dependencies.length||statementFiles.length||ledgerWindows||receipt.calls.length||receipt.route||
       !isDeepStrictEqual(Object.keys(answerInput).sort(),['calculation','mode','registryVersion','text']))
       return fail('NEXT_RESULT_INVALID');
      const budget=recognitionWorkBudget(deadline,()=>performance.now());
      if(depositEdit.mode==='percentage_history_difference'){
       const verified=historyModule?.percentageHistoryPreparedAnswer(depositEdit,issuedSource.source,staged,basisDigest,budget);
       if(!verified||!isDeepStrictEqual(verified,answerInput))return fail('NEXT_RESULT_INVALID');
      }else{
       const checked=depositEdit.mode==='percentage_base_edit'?percentageModule?.exactRecognitionPercentage(staged,answerInput,basisDigest,budget):
        depositModule?.exactRecognitionDeposit(staged,answerInput,basisDigest,false,budget);
       if(!checked||!isDeepStrictEqual(checked.node,depositEdit.node))return fail('NEXT_RESULT_INVALID');
      }
     }
     const pending=staged.outcomes.find(outcome=>outcome.pendingClarification)?.pendingClarification;
     if(requiresOwnedChoice){
      if(!ownedChoiceApi||!ownedChoice||issuedSource?.status!=='issued'||ownedChoice.source!==issuedSource.source||
       !ownedChoiceApi.isIssuedRecognitionOwnedChoice(ownedChoice)||receipt.calls.length||receipt.route||pending||
       (ownedChoice.kind==='open'?dependencies.length||statementFiles.length||ledgerWindows||
        !ownedChoiceApi.ownedChoiceOpeningMatches(staged,answerInput,ownedChoice.draft):
        !await ownedChoiceApi.ownedChoiceCompletionMatches(ownedChoice,staged,answerInput,basis,
         {transactions:dependencies,statementFiles,...(ledgerWindows?{windows:ledgerWindows}:{})},
         recognitionWorkBudget(deadline,()=>performance.now()))))return fail('NEXT_RESULT_INVALID');
     }else if(requiresGoalAdvice){
      const api=await import('./analyzer-recognition-goal-advice-c10.ts');
      if(!goalAdvice||receipt.calls.length||receipt.route||dependencies.length||statementFiles.length||ledgerWindows||!api.goalAdviceMatchesAdmission(goalAdvice,basis,expected)||
       !isDeepStrictEqual(answerInput,api.goalAdviceAnswerFromStage(goalAdvice.record.draft,staged,recognitionWorkBudget(deadline,()=>performance.now()))))return fail('NEXT_RESULT_INVALID');
     }else if(requiresLoanTermsC10){
      const terms=await import('./analyzer-recognition-loan-terms-c10.ts');
      if(!loanTermsC10||receipt.calls.length||receipt.route||dependencies.length||statementFiles.length||
         !isDeepStrictEqual(terms.matchLoanTermsAdmission(loanTermsC10,staged,basis,expected),answerInput))
       return fail('NEXT_RESULT_INVALID');
     }else if(pending||answerInput.mode==='clarification'){
      if(isRecognitionLoanTermsVersion(pending?.version))return fail('NEXT_RESULT_INVALID');
      const calculator=await import('./analyzer-recognition-calculator-binding.ts');
      if(!pending||staged.outcomes.length!==1||staged.outcomes[0]?.status!=='clarify'||staged.outcomes[0].nodes?.length||
       staged.planDigest!==null||staged.execution!==null||dependencies.length||statementFiles.length||receipt.calls.length||
       answerInput.mode!=='clarification'||answerInput.notice?.kind!=='clarification'||
       answerInput.notice.code!==calculator.recognitionCalculatorClarificationPrompt(pending).code||
       answerInput.calculation!==undefined||answerInput.sources!==undefined||answerInput.report!==undefined||
       !isDeepStrictEqual(pending.frame,{requestId:body.id,sourceDigest,basisDigest}))return fail('NEXT_RESULT_INVALID');
      const budget=recognitionWorkBudget(deadline,()=>performance.now());
      if(pending.version===financialPremiseClarificationVersion){
       // A correctly shaped question is not proof of the financial premise.
       // Rebuild it on the owner-bound source before committing the new C06.
       const actual=financePremiseWriter&&issuedSource?.status==='issued'&&!sourceRetired&&calculator.proveGoalNetIncomeGap(issuedSource.source,basis,budget,true);
       if(!actual||!isDeepStrictEqual(actual,pending))return fail('NEXT_RESULT_INVALID');
      }
      if(stageDialogue){
       // The staged writer is not the final authority: independently reproduce
       // the entire registered gap on the store-issued source, not a shaped draft.
       const derived=issuedSource?.status==='issued'&&!sourceRetired&&bindRecognitionStagingDialogueGap(issuedSource.source,basis,budget);
       if(!derived||!isDeepStrictEqual(derived,pending))return fail('NEXT_RESULT_INVALID');
      }
      if(isStrictCalculatorProtocol(pending.version)){
       const loan=pending.version===loanRateCadenceClarificationVersion,net=(pending.version===goalNetIncomeClarificationVersion||pending.version===spendableIncomeClarificationVersion||pending.version===financialPremiseClarificationVersion);
       if(!(pending.version===goalRateClarificationVersion?initial.permitsGoalRateWriter:pending.version===financialPremiseClarificationVersion?initial.permitsFinancePremiseWriter:net?initial.permitsGoalNetIncomeWriter:loan?initial.permitsLoanRateCadenceWriter:initial.permitsSavingsHorizonWriter)||expected.clarificationTargetDigest||expected.clarificationProtocol||
          expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||
          basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
          !isDeepStrictEqual(answerInput.notice,{kind:'clarification',code:calculator.recognitionCalculatorClarificationPrompt(pending).code})||
          answerInput.text!==calculator.recognitionCalculatorClarificationPrompt(pending).text||
          Object.keys(answerInput).some(key=>!['registryVersion','mode','notice','text'].includes(key))||
          !(pending.version===goalRateClarificationVersion?calculator.matchesGoalRateGap(pending,budget,body.text.length):net?calculator.matchesGoalNetIncomeGap(pending,budget,body.text.length):loan?calculator.matchesRecognitionLoanRateCadenceShape(pending,budget,body.text.length):
           calculator.matchesRecognitionSavingsHorizonClarificationShape(pending,budget,body.text.length)))return fail('NEXT_RESULT_INVALID');
      }else if(!calculator.matchesRecognitionCalculatorClarificationShape(pending,budget))return fail('NEXT_RESULT_INVALID');
     }
     if(issuedCalculatorContinuation&&(!sourceFrame||!isIssuedRecognitionCalculatorContinuation(issuedCalculatorContinuation,sourceFrame)||
        !expected.clarificationTargetDigest||staged.outcomes.length!==1||staged.outcomes[0]?.status!=='semantic_ready'||
        !isDeepStrictEqual(staged.outcomes[0].nodes,[issuedCalculatorContinuation.node])||
        !staged.planDigest||staged.execution?.status!=='ok'||dependencies.length||statementFiles.length||receipt.calls.length))
      return fail('NEXT_RESULT_INVALID');
     if(requiresStrictCalculatorReply){
      if(!issuedCalculatorContinuation||pending||receipt.calls.length||dependencies.length||statementFiles.length)
       return fail('NEXT_RESULT_INVALID');
      const output=staged.execution?.outputs.length===1&&staged.execution.outputs[0];
      const fact=output&&output.outputs.length===1&&output.outputs[0]?.fact;
      const owner=expected.clarificationProtocol===goalRateClarificationVersion?(['savings_goal','goal_term'].includes(issuedCalculatorContinuation.node.operation??'')?issuedCalculatorContinuation.node.operation:null):expected.clarificationProtocol===goalNetIncomeClarificationVersion?'goal_budget_gap':expected.clarificationProtocol===financialPremiseClarificationVersion?(contractOwner(issuedCalculatorContinuation.node.operation)?issuedCalculatorContinuation.node.operation:null):expected.clarificationProtocol===spendableIncomeClarificationVersion?(spendOwner(issuedCalculatorContinuation.node.operation)?issuedCalculatorContinuation.node.operation:null):expected.clarificationProtocol===loanRateCadenceClarificationVersion?'loan':'savings_goal';
      if(answerInput.mode!=='deterministic'||answerInput.calculation?.kind!==owner||
        !fact||fact.quality!=='exact'||fact.type!=='display_result'||fact.referenceEligible||
        fact.provenance.owner!==owner||!isDeepStrictEqual(fact.value,answerInput.calculation)||
        Object.keys(answerInput).some(key=>!['registryVersion','mode','text','calculation'].includes(key)))return fail('NEXT_RESULT_INVALID');
     }
     const legacyPreservePending=!!expected.clarificationTargetDigest&&!pending&&!staged.planDigest&&!issuedCalculatorContinuation;
     const preservePending=legacyPreservePending||loanTermsC10?.kind==='currency'||loanTermsC10?.kind==='information';
     const answer={...(savedEdit?savedEdit.answer:answerInput),...(recurringFixture&&recurringPublication?{text:recurringPublication.recurringHistoryPlaceholder}:{}),...(legacyPreservePending?{
      text:'Ответ не удалось связать с предыдущим уточнением. Укажите значение с той же подписью и единицей, что в вопросе.',
      notice:{kind:'error' as const,code:'ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE'},
     }:{}),generation:body.generation,revision:expected.dataRevision,computedAt:claim.row.input.now};
     reply=await dispatchTransaction(pool,userId,deadline,async db=>{
      const now=await guard(db);
      if(recurringFixture&&(!recurring||!recurringAdmission||issuedSource?.status!=='issued'||
       recurringAdmission.grant.source!==issuedSource.source||!recurring.historicalRecurringGrantCurrent(recurringAdmission.grant,basis)||
       !await recognitionHasNoCommercialRows(db,userId,body.id)||!await recurring.verifiesCurrentHistoricalRecurringOrigins(db,recurringAdmission.grant,
        dependencies,statementFiles,recurringAdmission.observed.lineageDigest,recognitionWorkBudget(deadline,()=>performance.now()))))
        return fail('DEPENDENCY_UNAVAILABLE');
      if(selectedCategory&&(!categoryModule||!categoryAdmission||issuedSource?.status!=='issued'||categoryAdmission.source!==issuedSource.source||
        !categoryModule.expenseCategoryGrantCurrent(categoryAdmission,basis)||!await categoryModule.activeRecognitionExpenseCategory(db,userId,categoryAdmission,staged,basis)||
        !await recognitionHasNoCommercialRows(db,userId,body.id)))return fail('AI_STATE_CHANGED');
      if(selectedAmount&&(!amountAdmission||issuedSource?.status!=='issued'||amountAdmission.source!==issuedSource.source||
       !await recognitionExpenseLoanHasNoCommercialRows(db,userId,body.id)))return fail('AI_STATE_CHANGED');
      if(requiresExpense){
       if(!expenseModule||!expenseRange||!rawExpenseReceipt||!expenseAdmission||issuedSource?.status!=='issued'||
        expenseAdmission.source!==issuedSource.source||!await recognitionExpenseLoanHasNoCommercialRows(db,userId,body.id)||
        !await expenseModule.verifiesRecognitionExpenseLoanHiddenWindow(db,{...calendarBasis,dataRevision:expected.dataRevision},
          staged,expenseFrame,rawExpenseReceipt,ledgerWindows,dependencies,statementFiles,calendarTrust,
          recognitionWorkBudget(deadline,()=>performance.now())))return fail('DEPENDENCY_UNAVAILABLE');
      }else if(ledgerWindows&&!await ledgerCalendar!.verifiesRecognitionLedgerWindows(db,calendarBasis,requiredWindows,ledgerWindows,calendarTrust))
       return fail('DEPENDENCY_UNAVAILABLE');
      // Check the admitted parent recipe with the same authority predicate,
      // not merely its still-valid checkpoint. Do not issue a replacement
      // witness at C10; computation already used the original admission.
      if(ledgerHeadWasIssued&&!issuedLedgerHead&&staged.planDigest!==null)return fail('AI_STATE_CHANGED');
      if(issuedLedgerHead){
       try{
        const current=await currentRecognitionLedgerRecipe(db);
        if(!current||!isDeepStrictEqual(current,issuedLedgerHead))return fail('AI_STATE_CHANGED');
       }catch(error){retireSource();throw error;}
      }
      if(ledgerPairWasIssued&&(!issuedLedgerPair||!isDeepStrictEqual(issuedLedgerPair,await currentRecognitionLedgerPair(db))))
       return fail('AI_STATE_CHANGED');
      if(quarterPublication&&expected.checkpointHead&&(!issuedQuarterHead||
        !isDeepStrictEqual(issuedQuarterHead,await currentQuarterRecipe(db))))return fail('AI_STATE_CHANGED');
      if(creditModeHeadWasIssued&&!issuedCreditModeHead&&staged.planDigest!==null)return fail('AI_STATE_CHANGED');
      if(issuedCreditModeHead){
       try{
        const current=await currentRecognitionCreditModeRecipe(db);
        if(!current||!isDeepStrictEqual(current,issuedCreditModeHead))return fail('AI_STATE_CHANGED');
       }catch(error){retireSource();throw error;}
      }
      let sectionReportLabel:RecognitionSectionReportLabel|null=null;
      let consumed:RecognitionCheckpoint|undefined,visibleSavedPresentation:Readonly<Pick<Answer,'text'|'calculation'|'presentation'|'report'>>|undefined;
      let goalAdviceParentBasis:JsonObject|undefined;
      let goalBudgetClockPins:readonly string[]|null=null;
      if(requiresGoalAdvice){
       const api=await import('./analyzer-recognition-goal-advice-c10.ts'),draftApi=await import('./analyzer-recognition-goal-multi-draft.ts');
       if(!finalSession||!goalAdvice||issuedSource?.status!=='issued'||goalAdvice.source!==issuedSource.source||!api.goalAdviceMatchesAdmission(goalAdvice,basis,expected)||
        !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
       const active=await savedContext(db);
       if(goalAdvice.record.draft.missing.length&&await messageCount(db)>=maxStoredMessages-1)return fail('MESSAGE_LIMIT');
       if(goalAdvice.parent){
        const previous=active&&await reader!.readPublicationHead(db,active),before=previous&&await reader!.reopenGoalAdvice(db,previous,recognitionWorkBudget(deadline,()=>performance.now()));
        if(!active||!previous||!before||!isDeepStrictEqual(active,goalAdvice.parent.checkpoint))return fail('AI_STATE_CHANGED');
        try{
         const edit=expected.goalAdviceTransition==='edit',work=recognitionWorkBudget(deadline,()=>performance.now());
         const candidate=edit?draftApi.proposeRecognitionGoalAdviceEdit(before.draft,goalAdvice.source,basis,work):draftApi.proposeRecognitionGoalAdviceReply(before.draft,goalAdvice.source,basis,work);
         if(!isDeepStrictEqual(before.draft,previous.stored.goalAdvice?.draft)||recognition!.wire.recognitionDigest(before.draft)!==goalAdvice.parent.digest||!validGoalAdviceTransition(expected,previous.expected,!!before.draft.missing.length)||
          !isDeepStrictEqual(candidate,goalAdvice.record.draft))return fail('AI_STATE_CHANGED');
         if(!edit){goalAdviceParentBasis=previous.recordedBasis;await requireNetIncomeWindow(db,previous.recordedBasis);}
         consumed=active;
        }finally{before.retire();}
       }else{
        if(active||!isDeepStrictEqual(draftApi.proveRecognitionGoalAdviceDraft(goalAdvice.source,basis,recognitionWorkBudget(deadline,()=>performance.now())),goalAdvice.record.draft))return fail('AI_STATE_CHANGED');
       }
      }
      if(requiresFreshAfterClarification){
       const proof=independentFreshCalculator?.proof,head=await savedContext(db),parent=head&&await reader!.readPublicationHead(db,head);
       if(!finalSession||!proof||issuedSource?.status!=='issued'||independentFreshCalculator!.source!==issuedSource.source||!head||!parent||!freshClarificationParent(parent)||
        expected.clarificationFreshCalculator===clarificationCrossCalculatorVersion&&freshClarificationParent(parent)!==expected.clarificationFreshCalculatorFromOwner||
        head.head!==expected.checkpointHead||head.mac!==expected.checkpointMac||pending||receipt.calls.length||receipt.route||dependencies.length||statementFiles.length||
        !staged.planDigest||staged.execution?.status!=='ok'||answerInput.mode!=='deterministic'||answerInput.calculation?.kind!==proof.node.operation||
        !isDeepStrictEqual(staged.outcomes,[{id:'request',status:'semantic_ready',nodes:[proof.node]}])||!await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
       consumed=head;
      }
      if(requiresUnifiedFreshTopic){
       if(!finalSession||!unifiedFreshTopic||issuedSource?.status!=='issued'||unifiedFreshTopic.source!==issuedSource.source||sourceRetired||
        receipt.calls.length||receipt.route||!ledgerWindows||ledgerWindows.length!==1||!staged.planDigest||staged.execution?.status!=='ok'||
        preservePending||answerInput.mode!=='deterministic'||answerInput.followUp!==undefined||answerInput.report!==undefined||
        answerInput.calculation!==undefined||!isDeepStrictEqual(staged.outcomes,[{id:'request',status:'semantic_ready',nodes:[unifiedFreshTopic.node]}])||
        !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
       consumed=await reader!.checkUnifiedFreshTopicParent(db,expected,now,recognitionWorkBudget(deadline,()=>performance.now()));
       await finalSession(db,deadline);
      }
      if(requiresEdit){
       const live=editLane&&editAdmission&&issuedSource?.status==='issued'&&
        await editLane.recheckLocked(db,editAdmission,issuedSource.source,basis,recognitionWorkBudget(deadline,()=>performance.now()));
       if(!live||!savedEdit)return fail('AI_STATE_CHANGED');
       consumed=live;
      }
      if(requiresSectionChainContinuation){
       const live=issuedSource?.status==='issued'&&await reopenSectionEdit(db,issuedSource.source,basis,
        recognitionWorkBudget(deadline,()=>performance.now()));
       if(!live)return fail('AI_STATE_CHANGED');
       try{
        if(!issuedSectionEdit)return fail('AI_STATE_CHANGED');
        const proven=live.chain;
        if(!isDeepStrictEqual(proven.nodes,issuedSectionEdit.nodes)||!isDeepStrictEqual(proven.links,issuedSectionEdit.links)||
         !isDeepStrictEqual(staged.outcomes,proven.nodes.map(n=>({id:n.id,status:'semantic_ready',nodes:[n]})))||
         !staged.planDigest||!staged.execution||!['ok','partial'].includes(staged.execution.status)||
         dependencies.length||statementFiles.length||receipt.calls.length||answerInput.mode!=='deterministic'||
         answerInput.proposal!==undefined||answerInput.report?.version!=='cashneuro-report/1')return fail('AI_STATE_CHANGED');
        consumed=live.active;
        if(requiresSectionChainEdit){
         // The signed edge keeps the precise preceding report. Returning to
         // the opening version follows the bounded authenticated chain.
         sectionReportLabel=decodeRecognitionSectionReportLabel({version:sectionReportLabelVersion,label:'t1',authorizedBy:body.id,
          origin:live.origin,originPlanDigest:live.originPlanDigest},body.id,live.active);
         if(!sectionReportLabel)return fail('AI_STATE_CHANGED');
        }
       }finally{live.close();}
      }
      if(requiresSavedView){
       if(requiresResultExplanationView&&(receipt.calls.length||receipt.route||!await recognitionHasNoCommercialRows(db,userId,body.id)))
        return fail('AI_STATE_CHANGED');
       const source=issuedSource?.status==='issued'&&issuedSource.source;
       const fresh=source&&await reopenSavedView(db,source,basis,recognitionWorkBudget(deadline,()=>performance.now()));
       if(!fresh||!issuedSavedView||!isDeepStrictEqual(fresh.receipt,issuedSavedView))return fail('AI_STATE_CHANGED');
       consumed=fresh.active;visibleSavedPresentation=fresh.presentation;
      }
      if(protectedLedgerView){
       if(!protectedLedgerAdmission||issuedSource?.status!=='issued'||sourceRetired||
        !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
       const active=await savedContext(db);
       if(!isDeepStrictEqual(active,protectedLedgerAdmission.receipt.parent))return fail('AI_STATE_CHANGED');
       const parent=active&&await reader!.readPublicationHead(db,active);
       if(active&&!parent)return fail('AI_STATE_CHANGED');
       const fresh=await reader!.prepareLedgerView(db,protectedLedgerView,issuedSource.source,basis,parent,
        recognitionWorkBudget(deadline,()=>performance.now()));
       if(!fresh||!isDeepStrictEqual(fresh,protectedLedgerAdmission))return fail('DEPENDENCY_UNAVAILABLE');
       if(protectedLedgerView===recognitionApplicationGoalBudgetView||protectedLedgerView===recognitionApplicationGoalBudgetAdoptionView){
        goalBudgetClockPins=reader!.currentGoalBudgetClockPins(fresh);
        if(!goalBudgetClockPins)return fail('AI_STATE_CHANGED');
       }
       consumed=active??undefined;visibleSavedPresentation={text:fresh.text};
      }
      if(requiresDepositEdit){
       if(!depositEdit||issuedSource?.status!=='issued'||!exactEditProofLive(depositEdit,issuedSource.source)||
        !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
       const active=await savedContext(db);
       if(!active||!isDeepStrictEqual(active,depositEdit.parent.pin))return fail('AI_STATE_CHANGED');
       const prior=await reader!.readPublicationHead(db,active);
       const budget=recognitionWorkBudget(deadline,()=>performance.now());
       if(depositEdit.mode==='percentage_history_difference'){
        const fresh=prior&&await reader!.percentageHistoryParent(db,active,prior,basis,budget);
        if(!fresh||!historyModule||historyModule.historyDifferenceCannotRelease(depositEdit,issuedSource.source,fresh,staged,answerInput,basisDigest,budget))
         return fail('AI_STATE_CHANGED');
       }else{
        const fresh=prior&&await reader!.exactNativeEditParent(db,active,prior,basis,budget);
        const edit=fresh&&(depositEdit.mode==='percentage_base_edit'?
         percentageModule?.percentageEditDelta(fresh.node,depositEdit.node.parameters?.['scenario.percent'],true):
         depositModule?.depositEditDelta(fresh.node));
        if(!fresh||fresh.planDigest!==depositEdit.parent.planDigest||!isDeepStrictEqual(edit,depositEdit.node))return fail('AI_STATE_CHANGED');
       }
       consumed=active;
      }
      let ownedChoiceRecord:OwnedChoiceRecord|undefined;
      if(requiresOwnedChoice){
       if(!ownedChoiceApi||!ownedChoice||!ownedChoiceApi.isIssuedRecognitionOwnedChoice(ownedChoice)||
        !await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
       const active=await savedContext(db);
       if(ownedChoice.kind==='open'){
        if(active||await messageCount(db)>=maxStoredMessages-1)return fail('AI_STATE_CHANGED');
       }else if(ownedChoice.kind==='standalone_ledger_rows'){
        if(active||expected.ownedChoiceStandalone!==true)return fail('AI_STATE_CHANGED');
        const budget=recognitionWorkBudget(deadline,()=>performance.now());
        const sourceApi=await import('./analyzer-recognition-entity-source.ts');
        const next=sourceApi.issueRecognitionCatalogSource(ownedChoice.source.frame,body.text,
         await yandexCatalogWithNameEvidence(db,userId),budget);
        if(next.status!=='issued')return fail('AI_STATE_CHANGED');
        const {retireRecognitionExtractionSource}=await import('./analyzer-recognition-extraction-source.ts');
        try{
         const draft=await ownedChoiceApi.buildOwnedChoiceDraft(db,next.source,basis,budget);
         if(!draft||!isDeepStrictEqual(draft,ownedChoice.draft)||!await ownedChoiceApi.ownedChoiceCompletionMatches(
          ownedChoiceApi.issueOwnedLedgerStandalone(next.source,draft),staged,answerInput,basis,
          {transactions:dependencies,statementFiles,...(ledgerWindows?{windows:ledgerWindows}:{})},budget))return fail('AI_STATE_CHANGED');
         ownedChoiceRecord={version:ownedChoiceApi.ownedLedgerStandaloneVersion,draft:ownedChoice.draft};
        }finally{retireRecognitionExtractionSource(next.source);}
       }else{
        const previous=active&&await reader!.readPublicationHead(db,active);
        const parent=previous&&reader!.ownedChoiceParent(previous);
        if(!active||!parent||!isDeepStrictEqual(parent,ownedChoice.parent)||!isDeepStrictEqual(active,ownedChoiceApi.ownedChoicePin(expected)))
         return fail('AI_STATE_CHANGED');
        const budget=recognitionWorkBudget(deadline,()=>performance.now());
        const catalog=await yandexCatalogWithNameEvidence(db,userId);
        const sourceApi=await import('./analyzer-recognition-entity-source.ts');
        const {retireRecognitionExtractionSource}=await import('./analyzer-recognition-extraction-source.ts');
        const original=sourceApi.issueRecognitionCatalogSource(parent.draft.frame,parent.text,catalog,budget);
        if(original.status!=='issued')return fail('AI_STATE_CHANGED');
        try{
         const next=sourceApi.issueRecognitionCatalogSource(ownedChoice.source.frame,body.text,catalog,budget);
         if(next.status!=='issued')return fail('AI_STATE_CHANGED');
         try{
          const checked=await ownedChoiceApi.issueOwnedChoiceReply(db,next.source,basis,parent,original.source,budget);
          if(checked?.kind!=='complete'||checked.selection!==ownedChoice.selection||checked.version!==ownedChoice.version||
           !await ownedChoiceApi.ownedChoiceCompletionMatches(checked,staged,answerInput,basis,
            {transactions:dependencies,statementFiles,...(ledgerWindows?{windows:ledgerWindows}:{})},budget))
           return fail('AI_STATE_CHANGED');
         }finally{retireRecognitionExtractionSource(next.source);}
        }finally{retireRecognitionExtractionSource(original.source);}
        consumed=active;
       }
      }
      if(requiresLoanTermsC10){
       const terms=await import('./analyzer-recognition-loan-terms-c10.ts');
       if(!loanTermsC10||!terms.loanTermsCurrent(loanTermsC10)||issuedSource?.status!=='issued'||
        loanTermsC10.source!==issuedSource.source||!await recognitionExpenseLoanHasNoCommercialRows(db,userId,body.id))
         return fail('AI_STATE_CHANGED');
       const head=await savedContext(db);
       if(loanTermsC10.kind==='open'){
        if(head||await messageCount(db)>=maxStoredMessages-1)return fail('AI_STATE_CHANGED');
       }else{
        const previous=head&&await reader!.readPublicationHead(db,head);
        const parent=previous&&reader!.loanTermsParent(previous);
        if(!head||!isDeepStrictEqual(parent,loanTermsC10.parent)||!isDeepStrictEqual(head,terms.loanTermsParentPin(expected)))
         return fail('AI_STATE_CHANGED');
        if(loanTermsC10.kind==='complete'){
         if(parent.gap.version===loanTwoConfirmationsVersion){
          const two=await import('./analyzer-recognition-loan-two-confirmations.ts');
          const confirmed=two.confirmLoanTwoDimensions(parent.gap,loanTermsC10.original,parent.basis,
           loanTermsC10.source,basis,recognitionWorkBudget(deadline,()=>performance.now()));
          if(!confirmed||!isDeepStrictEqual(confirmed,loanTermsC10.result))return fail('AI_STATE_CHANGED');
         }
         consumed=head;
        }
        else if(await messageCount(db)>=maxStoredMessages-1)return fail('MESSAGE_LIMIT');
       }
      }
      if(issuedCalculatorContinuation||legacyPreservePending){
       const head=await savedContext(db);
       const prior=head?await reader!.readPublicationHead(db,head):null;
       const target=prior&&reader!.calculatorGapFromPublication(prior);
       if(!head||!target||target.digest!==expected.clarificationTargetDigest||head.head!==expected.checkpointHead||head.mac!==expected.checkpointMac||
        expected.clarificationProtocol!==(isStrictCalculatorProtocol(target.pending.version)?target.pending.version:undefined))return fail('AI_STATE_CHANGED');
       if(stageDialogue||isGoalConfirmationProtocol(target.pending.version))await requireNetIncomeWindow(db,target.originalBasis);
       if(issuedCalculatorContinuation)consumed=target.checkpoint;
      }
      if(performance.now()>=deadline)return fail('ASSISTANT_TURN_DEADLINE');
      if(noModel&&(receipt.calls.length||receipt.route||!await recognitionHasNoCommercialRows(db,userId,body.id)))
       return fail('AI_COST_RECONCILIATION_REQUIRED');
      if(!await sameStoredSlots(db))return fail('AI_STATE_CHANGED');
      const slot=receipt.calls[0];
      // The ambiguous dispatch marker and its hold are authoritative. Never
      // turn this technical failure into a successful planless clarification.
      if(slot?.state==='sent'||slot?.state==='unknown')return fail('ASSISTANT_DELIVERY_UNKNOWN');
      await reader!.checkDependencies(db,dependencies);
      if(isStrictCalculatorProtocol(pending?.version)){
       // Do not publish a question at the transcript cap: its one valid
       // answer must still have a slot. Invalid /2 replies create no rows.
       if(await messageCount(db)>=maxStoredMessages-1)return fail('MESSAGE_LIMIT');
      }
      if(finalSession)await finalSession(db,deadline);
      if(goalBudgetClockPins)for(const asOf of goalBudgetClockPins)await requireNetIncomeWindow(db,{asOf});
      if(goalAdviceParentBasis)await requireNetIncomeWindow(db,goalAdviceParentBasis);
      else if(goalAdvice?.record.draft.missing.length)await requireNetIncomeWindow(db,basis);
      if(marketModule&&!liveMarket((await db.query<{now:Date}>('SELECT clock_timestamp() AS now')).rows[0]?.now))return fail('AI_STATE_CHANGED');
      // Use the database clock after the final session fence, immediately
      // before writing the authenticated publication, not arrival time.
      if(requiresOwnedChoice&&!ownedChoiceRecord){
       if(!ownedChoiceApi||!ownedChoice||ownedChoice.kind==='standalone_ledger_rows')return fail('AI_STATE_CHANGED');
       const atUs=await ownedChoiceApi.ownedChoiceClockUs(db);
       if(ownedChoice.kind==='open')ownedChoiceRecord=ownedChoiceApi.ownedChoiceQuestion(ownedChoice.draft,atUs);
       else{
        const {parent,source,version,selection}=ownedChoice;
        if(!consumed||!isDeepStrictEqual(consumed,parent.checkpoint)||!ownedChoiceApi.ownedChoiceLive(parent.question,atUs))
         return fail('AI_STATE_CHANGED');
        ownedChoiceRecord={version:ownedChoiceApi.ownedChoiceResolutionVersionFor(version,selection==='merchant_groups'),choiceVersion:version,
          frame:source.frame,parent:consumed,targetDigest:parent.digest,selection,resolvedAtUs:atUs};
       }
      }
      const executionStatus=(staged.execution?.status??'planless') as NextRecognitionPublicationReply['result']['status'];
      const status=executionStatus==='ok'&&staged.outcomes.some(o=>o.status!=='semantic_ready'&&o.status!=='interpreted_needs_compilation')
       ?'partial':executionStatus;
      if(requiresOwnedChoice!==!!ownedChoiceRecord)return fail('AI_STATE_CHANGED');
      if(stated&&(!finalSession||!statedApi||!branch||receipt.calls.length!==1||slot?.state!=='received'||!slot.usage||status!=='ok'||dependencies.length||statementFiles.length||
       !await statedApi.verifyStatedCost(db,stated.resource,body.id,fingerprint,receipt.calls,false)||
       (stated.resource.stage||stated.resource.lane==='proposal_single'||stated.resource.lane==='registry_proposal_single')&&(!basis||!basisDigest||!sourceDigest||!await statedApi.recheckStatedCalculation(db,stated.resource,{requestId:body.id,basisDigest,sourceDigest},basis,body.text,answer,slot))))return fail('AI_STATE_CHANGED');
      if(stated)await finalSession!(db,deadline);
      const {next}=await persistRecognitionC10(db,{answer,dependencies,statementFiles,deadline,status:savedEdit?'planless':status,
       planDigest:savedEdit?null:staged.planDigest,signedPlanDigest:(savedEdit?.stage??staged).planDigest,consumed,preservePending,
       expiresAtUs:ownedChoice?.kind==='complete'?ownedChoice.parent.question.expiresAtUs:undefined,
       bill:marketModule||requiresOwnedChoice||requiresLoanTermsC10||requiresDepositEdit||recurringFixture||protectedLedgerView||requiresUnifiedFreshTopic?null:
        slot?.state==='received'&&(status==='ok'||status==='partial'),
       buildResult:next=>({reply:next,staged:savedEdit?.stage??staged,...(ledgerWindows?{ledgerWindows}:{}),
        ...(ownedChoiceRecord?{ownedChoice:ownedChoiceRecord}:{}),...(goalAdvice?{goalAdvice:goalAdvice.record}:{}),
        ...(savedEdit?{savingsTargetEdit:savedEdit.receipt}:{}),...(sectionReportLabel?{sectionReportLabel}:{}),
        ...(rawExpenseReceipt?{expenseLoanFixture:rawExpenseReceipt}:{})}),
      });
      if(stated&&branch){
       if(!statedApi||statedApi.statedApplicationResource(branch.runtime,pool,userId,stated.resource.lane)!==stated.resource||
        !await statedApi.verifyStatedCost(db,stated.resource,body.id,fingerprint,receipt.calls,true))return fail('AI_STATE_CHANGED');
       await statedApi!.requireStatedApplicationAccess(db,branch.runtime,pool,userId,authorize);await finalSession!(db,deadline);
      }
      // Candidate authority can expire/revoke while writing; rollback all C10
      // effects rather than releasing an already retired synthetic answer.
      if(stageNative){
       const exactAnswer=answer.mode==='deterministic'&&status==='ok';
       const exactQuestion=stageDialogue&&stageDialogueProtocol(pending?.version)&&!expected.checkpointHead&&!expected.clarificationTargetDigest&&answer.mode==='clarification'&&status==='planless';
       if(!finalSession||receipt.calls.length) return fail('AI_STATE_CHANGED');
       if(stageExact){
        const src=issuedSource?.status==='issued'&&!sourceRetired?issuedSource.source:null;
        const sch=await import('./analyzer-recognition-section-chain.ts');
        const verified=src&&exactResource&&checkExact()&&sch.proveRecognitionSectionChain(src,basis,recognitionWorkBudget(deadline,()=>performance.now()),exactResource.grant);
        if(!verified||!sch.isOperatorExactChain(verified)||!exactAnswer||dependencies.length||statementFiles.length||receipt.route||
          staged.execution?.status!=='ok'||staged.execution.metrics.invocations!==2||staged.execution.metrics.materializations!==1||
          !isDeepStrictEqual(staged.outcomes.flatMap(o=>o.nodes??[]),verified.nodes)||answer.calculation||answer.report?.sections.length!==2||
          !answer.report.sections.every(s=>s.calculation&&!s.error&&!s.answer)||!await recognitionHasNoCommercialRows(db,userId,body.id))return fail('AI_STATE_CHANGED');
       }else if(stageLedger){
        const derived=issuedSource?.status==='issued'&&!sourceRetired&&bindRecognitionStagingLedgerTotal(issuedSource.source,basis,recognitionWorkBudget(deadline,()=>performance.now()));
        const fact=staged.execution?.outputs.length===1&&staged.execution.outputs[0]?.outputs.length===1&&staged.execution.outputs[0]?.outputs[0]?.fact;
        if(!exactAnswer||!derived||!isDeepStrictEqual(staged.outcomes.flatMap(o=>o.nodes??[]),[derived.node])||
          !fact||fact.quality!=='exact'||!ledgerWindows||ledgerWindows.length!==1||!statementFiles.length||
          !isDeepStrictEqual(readRecognitionStagingLedger(stageNative,pool,userId)?.binding,deterministicBinding))return fail('DEPENDENCY_UNAVAILABLE');
       }else if(dependencies.length||statementFiles.length||(!exactQuestion&&(!exactAnswer||stageDialogue&&(!issuedCalculatorContinuation||!requiresStrictCalculatorReply))))return fail('AI_STATE_CHANGED');
       await requireRecognitionStagingApplicationAccess(db,stageNative,pool,userId,authorize);await finalSession(db,deadline);
      }
      if(deterministic&&(applicationArchive||isSyntheticRecognitionCandidateRuntime(deterministic))){
       await requireDeterministicRecognitionAccess(db,deterministic,pool,userId);
       if(performance.now()>=deadline)return fail('AI_STATE_CHANGED');
      }
      return savedEdit?{...next,answer:{...answerInput,generation:body.generation,revision:expected.dataRevision,computedAt:claim.row.input.now},
       result:{...next.result,status,planDigest:staged.planDigest}}:
       // The transaction/receipt/message above always use the fixed placeholder.
       // Release the freshly authenticated parent display only in this reply.
       visibleSavedPresentation?{...next,answer:{...answer,...visibleSavedPresentation}}:
        recurringFixture?{...next,answer:{...answer,text:answerInput.text}}:next;
     });
     return true;
    },
   });
   return reply??fail('ANALYZER_PUBLICATION_REQUIRED');
  }
  if(!execute)return fail('AI_CHAT_PROTOCOL_CHANGED');
  const session=initial.checkpoint?restoreNextSessionForStore(scope,initial.checkpoint,key,body.generation):new PrototypeSession(scope);
  const readCacheBasis=!recognition&&pgRevision(expected.legacyReadSettingsRevision)&&pgRevision(expected.erasureRevision)?
   Object.freeze({settingsRevision:expected.legacyReadSettingsRevision,erasureRevision:expected.erasureRevision}):undefined;
  const beforeExplicit=agentPolicy?session.snapshot():null;
  const nativeEvidence=agentPolicy&&(await import('./analyzer-native-agent-grant.ts')).nativeAgentGrant(provider);
  const execution=structuredClone(await execute({...(nativeEvidence?{nativeAgentEvidence:true as const}:{}),session,environment:structuredClone(environment),calendar:{now:new Date(claim.row.input.now),timezone:expected.timezone},journal,strong,within:nativeEvidence?(fn=>contextWithin(async db=>{await (await import('./analyzer-native-agent-grant.ts')).nativeToolCheck(provider,db);return fn(db);})):contextWithin,readCanonicalNames,readCacheBasis},primary));
  if(!('advice' in execution.result)){
   const current=conversationPolicy(environment.question),prev=beforeExplicit?.agentLast??beforeExplicit?.localUserTopic;
   const denied=current.deny||!!prev?.privateReadsDeclined&&!current.reset&&!(beforeExplicit?.agentLast?.privateReadTurnOnly&&execution.result.status==='completed'&&execution.result.outcome.kind==='read'&&!journal.receipt.calls.length);
   // Do not preserve an agent memo as the active calculator, report or binding.
   // Only the most recent user-authored topic may be offered on a later
   // unbound agent turn. The result and all numeric inputs stay private.
   session.clearAgentTurn(agentPolicy&&execution.result.status==='completed'?{...(!journal.receipt.calls.length&&execution.result.understandingCalls===0&&['loan','calculation'].includes(execution.result.outcome.kind)?{nativeCalculatorInputs:true as const}:{}),requestId:body.id,question:topicExcerpt(environment.question),date:environment.date,dataRevision:environment.dataRevision,accessRevision:environment.accessRevision,globalRevision:environment.global.revision,privateReadsDeclined:denied}:undefined);
  }
  let records:NextExecution['memoryRecords'];
  if(agentPolicy){
   const {chatPolicy,memoryTurn,publishedResult,localPublishedResult,plainCalculation}=await import('../../../packages/analyzer/src/agent/dialogue-memory.ts');
   const s=session.snapshot(),m=s.agentLast,p=chatPolicy(environment.question),t=s.history.at(-1);
   const {verifiedNativeScenario,verifiedNativeRecords,nativePublishedRecords,recipeDigest}=await import('./analyzer-agent-recall.ts');
   const {recipePreview,lastOutputs}=await import('../../../packages/analyzer/src/agent/scenario-record.ts');
   const calc=execution.memoryCalculation??(s.localUserTopic?.nativeCalculatorInputs&&t?.requestId===body.id&&!execution.dependencyIds?.length?verifiedNativeScenario(t,environment):undefined);
   const pure=s.localUserTopic?.nativeCalculatorInputs&&t?.requestId===body.id&&!execution.dependencyIds?.length;
   records=!p.forbid&&(!s.chatMemoryDeclined||p.allow)?execution.memoryRecords??(!('advice' in execution.result)&&execution.result.status==='completed'&&!execution.result.historical&&['calculation','loan','loan_comparison','deposit_comparison','calculation_comparison','composed_report'].includes(execution.result.outcome.kind)?nativePublishedRecords(execution.answer,environment,pure?verifiedNativeRecords(t,environment):[]):undefined):undefined;
   const cards=records?.map((r,slot)=>({slot,kind:r.args.kind,digest:recipeDigest(r),restricted:r.restricted,...(r.order?{order:r.order}:{}),fieldCount:Object.keys(r.fields).length,preview:r.restricted?undefined:recipePreview(r),lastOutputs:r.restricted?undefined:lastOutputs(r)}));
   const published=m?.requestId===body.id?publishedResult(m.facts??[],m.publishedRefs??[],m.publishedParts):localPublishedResult(execution.answer);
   const pending=m?.requestId===body.id&&m.field||execution.answer.entityChoices?.length?{...(m?.requestId===body.id&&m.field?{field:m.field}:{}),...(execution.answer.entityChoices?.length?{choices:execution.answer.entityChoices.slice(0,3).map(x=>topicExcerpt(x.label,48))}:{})}:undefined;
   session.rememberChatContext({...(pending?{pending}:{}),...(cards?.length?{cards}:{}),...(published?{published}:{}),...memoryTurn(environment,execution.answer.text,calc??(records?.length===1&&!records[0]!.restricted&&Object.values(records[0]!.fields).every(p=>p.role==='user'||p.role==='native')?plainCalculation(records[0]!.args):undefined),m?.requestId===body.id?[...m.known]:[]),...(calc&&execution.memoryOrder?{order:execution.memoryOrder}:{})},p.forbid,p.allow);
  }
  const checkpoint=sealNextSession(session,key),result=execution.result;
  if(result.asOfRevision!==expected.dataRevision||result.status==='discarded')fail('AI_STATE_CHANGED');
  const advice='advice' in result&&result.advice;
  const memo=advice?session.snapshot().agentLast:null;
  if(advice&&(!agentPolicy||!memo||memo.requestId!==body.id||memo.answer!==execution.answer.text||execution.answer.advice?.version!==agentVersion))fail('NEXT_RESULT_INVALID');
  if(!advice&&execution.answer.advice)fail('NEXT_RESULT_INVALID');
  const completed=result.status==='completed'?result.outcome:null;
  if(completed){
   const snapshot=session.snapshot();
   const storedId=completed.kind==='agent_answer'?memo?.requestId:completed.kind==='source'?snapshot.lastSource?.requestId:snapshot.history.at(-1)?.requestId;
   if(storedId!==body.id)fail('AI_STATE_CHANGED');
   if(completed.kind==='monthly_report'&&!isDeepStrictEqual(execution.answer,completed.answer))fail('NEXT_RESULT_INVALID');
   if(completed.kind==='savings_review'&&(execution.answer.text!==completed.review.text||execution.answer.mode!=='deterministic'||!isDeepStrictEqual(execution.dependencyIds??[],completed.review.dependencyIds)))fail('NEXT_RESULT_INVALID');
  }
  if(execution.answer.registryVersion!==registryVersion||typeof execution.answer.text!=='string'||execution.answer.text.length>100000||
   !isDeepStrictEqual(execution.answer.proposal,completed?.kind==='proposal'?completed.proposal:undefined)||
   !isDeepStrictEqual(execution.answer.sources,completed?.kind==='source'?completed.result:undefined))fail('NEXT_RESULT_INVALID');
  return await within(async db=>{
   await guard(db);
   const persisted=(await db.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[userId,body.id])).rows[0]?.receipt;
   if(!isDeepStrictEqual(persisted,receipt))fail('AI_STATE_CHANGED');
   if(finalSession)await finalSession(db);
   const answer={...execution.answer,generation:body.generation,revision:expected.dataRevision,computedAt:claim.row.input.now};
   // The model cannot construct the proposal. Repeat the original native
   // resolver and authority checks in the final publication transaction; a
   // recovered successful tool record is only evidence that it was requested.
   if(advice&&beforeExplicit&&['completed','partial'].includes(result.status)&&receipt.toolSteps?.some(s=>{
    const v=(s.payload as {result?:{toolId?:string;status?:string}}|undefined)?.result;
    return s.effect==='propose'&&s.state==='done'&&v?.toolId==='proposal.prepare'&&v.status==='ok';
   })){
    const {explicitAdvisoryProposal}=await import('./analyzer-agent-explicit-proposal.ts'),offer=explicitAdvisoryProposal(environment,beforeExplicit);
    if(!offer)throw new Error('AGENT_PROPOSAL_AUTHORITY_CHANGED');
    const {prepareAssistantChange}=await import('./assistant-changes.ts');
    answer.proposal=await prepareAssistantChange(db,userId,body.id,offer.change,offer.sourceAnswerId,body.chatId);
   }

   await db.query('INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,context,request,scenario_records) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[userId,body.id,body.chatId,body.text,JSON.stringify(answer),answer.query?JSON.stringify(answer.query):null,JSON.stringify(body),records?.length?JSON.stringify(records):null]);
   const dependencies=[...new Set((execution.dependencyIds??[]).map(uuid))];
   if(dependencies.length){
    const owned=await db.query('SELECT id FROM finance.transaction WHERE user_id=$1 AND id=ANY($2::uuid[])',[userId,dependencies]);if(owned.rowCount!==dependencies.length)fail('DEPENDENCY_UNAVAILABLE');
    await db.query('INSERT INTO finance.analyzer_dependency(user_id,message_id,transaction_id) SELECT $1,$2,unnest($3::uuid[])',[userId,body.id,dependencies]);
   }
   await db.query(`INSERT INTO finance.assistant_conversation(user_id,chat_id,chat_epoch,generation,conversation) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(user_id,chat_id) DO UPDATE SET conversation=EXCLUDED.conversation,generation=EXCLUDED.generation`,[userId,body.chatId,body.chatEpoch,body.generation,JSON.stringify(checkpoint)]);
   await finalizeUsage(db,receipt.calls.length>0&&(result.status==='completed'||result.status==='explanation'||advice&&result.status==='partial'&&!!memo?.facts?.length));
   const reply:NextReply={id:body.id,answer,result,quota:await analyzerQuota(db,userId,true)};
   const completeReceipt={...receipt,result:{...reply,...(execution.timings||advice&&execution.agentTrace?{timings:{...execution.timings,...(advice&&execution.agentTrace?{agent:execution.agentTrace}:{})}}:{})},conversation:{version:nextCheckpointVersion,mac:checkpoint.mac}};
   if(Buffer.byteLength(JSON.stringify(completeReceipt))>2097152)fail('ASSISTANT_JOURNAL_TOO_LARGE');
   checkJournal(completeReceipt,fingerprint);
   await db.query('UPDATE finance.assistant_run SET receipt=$3 WHERE user_id=$1 AND request_id=$2',[userId,body.id,JSON.stringify(completeReceipt)]);
   await db.query("UPDATE finance.analyzer_task_request SET state='completed',reply=$3,execution_token=NULL,execution_until=NULL WHERE user_id=$1 AND id=$2 AND state='pending'",[userId,body.id,JSON.stringify(reply)]);
   await db.query('UPDATE finance.analyzer_chat SET modified_at=clock_timestamp() WHERE user_id=$1 AND id=$2',[userId,body.chatId]);
   return reply;
  });
 }finally{
  retireSource();
  if(claimed)await within(db=>db.query(`UPDATE finance.analyzer_task_request
   SET execution_token=NULL,execution_until=NULL
   WHERE (user_id,id,execution_token,chat_id,chat_epoch,generation)=($1,$2,$3,$4,$5,$6)`,
   [userId,body.id,token,scope.chatId,scope.chatEpoch,scope.generation])).catch(()=>{/* The lease expires if cleanup cannot use the DB. */});
 }
}
