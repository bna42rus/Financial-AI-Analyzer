import {currentStagedExactBinding,stagedExactServingVersion,validStagedExactDisplay,type StagedExactBinding} from './analyzer-recognition-staging-exact-serving.ts';
import {financialPremiseClarificationVersion} from './analyzer-recognition-read-contract.ts';
import {isRecognitionMarketStage} from './analyzer-recognition-market-marker.ts';
import {recognitionGoalBudgetCandidateProfile} from './analyzer-recognition-goal-budget-observation.ts';
import {recognitionCausalSourceUnionProfile} from './analyzer-recognition-causal-source-union.ts';
import {recognitionApplicationGoalBudgetEditView,recognitionApplicationGoalBudgetAdoptionView,recognitionApplicationGoalBudgetView,recognitionApplicationRelationSelectionView} from './analyzer-recognition-read-contract.ts';
import type {RelationSelectionKind} from './analyzer-recognition-relation-selection-source.ts';
import {recognitionRuleMatchPopulation,recognitionStructuredCataloguePreview,recognitionStructuredCataloguePlaceholder,isCataloguePreviewVersion,recognitionPreviewStep,recognitionProposalDraftOutput,recognitionProposalDraftPlaceholder,validRecognitionProposalPreviewScope} from './analyzer-recognition-read-contract.ts';
import {recognitionGoalAdvicePublicationVersion,isGoalAdvicePublicationVersion,validGoalAdviceExpected,validGoalAdviceTransition} from './analyzer-recognition-read-contract.ts';
import type {GoalAdviceRecord} from './analyzer-recognition-goal-advice-c10.ts';
import type {GoalAdviceDraft} from './analyzer-recognition-goal-multi-draft.ts';
import {recognitionGoalMultiDraftVersion,recognitionGoalMultiEditVersion} from './analyzer-recognition-goal-multi-draft.ts';
import {currentFormulaMoneyPublication} from './analyzer-recognition-formula-publication-policy.ts';
import {cadenceInvariantDepositRate,stagedSectionDeposit,unspecifiedArchivedSectionDeposit} from './analyzer-recognition-section-deposit-cadence.ts';
import {isRecognitionGroupedPeriodEdit,recognitionGroupedPeriodEditAnswer,verifiesRecognitionGroupedPeriodEdit} from './analyzer-recognition-grouped-period-edit.ts';
import {isApplicationProtectedComparisonView,isRecognitionLoanTermsVersion,loanTermsGapVersion,loanTwoConfirmationsVersion,recognitionLedgerOutputChoice,recognitionCoordinatedLedgerChoice,recognitionProtectedCategoryHistoryView,recognitionProtectedComparisonFreshTopic,recognitionUnifiedProtectedComparisonProfile} from './analyzer-recognition-read-contract.ts';
import {inspectProtectedLedgerViewStage,prepareProtectedLedgerView,protectedLedgerViewPlaceholder,
 recognitionProtectedLedgerDatabaseCurrent,protectedViewAllowsNoTransactions,validProtectedLedgerViewExpected,permitsRecognitionProtectedLedgerProfile,
 validUnifiedRecognitionOrdinaryExpected,validUnifiedRecognitionProtectedFreshTopicExpected} from './analyzer-recognition-protected-ledger-view.ts';
import type {PreparedProtectedLedgerView,ProtectedLedgerTotalOrigin,ProtectedLedgerViewReceipt} from './analyzer-recognition-protected-ledger-view.ts';
import {recognitionLedgerTotalMetadata,matchesRecognitionLedgerTotalMetadata} from './analyzer-recognition-ledger-display.ts';
import {hasLedgerRefresh,ledgerRefreshDepthLimit,ledgerRefreshKeepsRecipe,ledgerRefreshParentPin,ledgerRefreshSameReadBasis,ledgerRefreshSourceSpans,recognitionLedgerRefreshAnswer} from './analyzer-recognition-ledger-refresh.ts';
import {hasLedgerMerchantRegroup,ledgerCategoryRegroupParent,ledgerMerchantPopulation,ledgerMerchantRegroupKeepsBasis,ledgerMerchantRegroupKeepsPopulation,ledgerMerchantRegroupSource,ledgerMerchantRegroupWholeReport,verifiedStandaloneLedgerGroupParent} from './analyzer-recognition-ledger-regroup.ts';
import {isRecognitionApplicationArchiveBinding,deterministicRecognitionBinding} from './analyzer-recognition-deterministic-runtime.ts';
import type {StagingLedgerRecognitionBinding} from './analyzer-recognition-staging-application-runtime.ts';
import type {StagingNativeRecognitionBinding} from './analyzer-recognition-staging-native.ts';
import type {RecognitionDeterministicBinding} from './analyzer-recognition-deterministic-runtime.ts';
import {recognitionHasNoCommercialRows} from './analyzer-recognition-commercial-guard.ts';
import {purchaseAmountAdapterVersion,recognitionDepositEditVersion,recognitionPercentageEditVersion,recognitionPercentageHistoryVersion,isRecognitionExactNativeEditVersion,expenseCategoryAdapterVersion,recurringHistoryAdapterVersion} from './analyzer-recognition-read-contract.ts';
import {matchesRecognitionExpenseLoanFixture,recognitionExpenseLoanHasNoCommercialRows,
 recognitionExpenseFixtureVersion} from './analyzer-recognition-expense-loan-fixture.ts';
import {hasRecognitionHiddenExpensePercentage,isRecognitionExpenseCalculationVersion} from './analyzer-recognition-exact-expense-calculation.ts';
import type {RecognitionExpenseLoanFixture} from './analyzer-recognition-expense-loan-fixture.ts';
import type {RecognitionExpenseLoanWindowReceipt} from './analyzer-recognition-expense-loan-window.ts';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import type {PoolClient} from 'pg';
import {analyzerCycle} from './analyzer.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {globalSnapshot} from '../../../packages/analyzer/src/task-context.ts';
import {assistantWorkflowVersion} from './assistant-workflow.ts';
import {checkedAssistantReceipt} from './assistant-journal.ts';
import {stableJSON} from './finance-history.ts';
import {HttpError} from './types.ts';
import {recognitionContract} from './analyzer-recognition-dispatch.ts';
import {recognitionWire,recognitionDigest,freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {matchesRecognitionPublication} from './analyzer-recognition-publication.ts';
import {inspectRecognitionSavedViewStaging,isRecognitionSavedViewPlaceholder,recognitionSavedViewPlaceholder,recognitionSavedViewVersion} from './analyzer-recognition-saved-view-receipt.ts';
import type {RecognitionSavedViewReceipt} from './analyzer-recognition-saved-view-receipt.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {currentRecognitionCashScheduleParent} from './analyzer-recognition-native-view-parent.ts';
import {proveRecognitionCashInspectionSource,isIssuedRecognitionCashInspectionSource,projectRecognitionCashInspection} from './analyzer-recognition-cash-scenario-inspection.ts';
import {isIssuedRecognitionExtractionSource,retireRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {issueRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import {yandexCatalogWithNameEvidence} from './yandex-runtime.ts';
import {isCashInspectionMode,isRecognitionResultExplanationView,isRecognitionLoanExplanationView,recognitionResultExplanationOwner,recognitionLoanPairComparisonView,recognitionLoanScheduleView,recognitionSectionChainEditVersion,recognitionSectionChainRestoreVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionPublicationReceipt} from './analyzer-recognition-publication.ts';
import {readRecognitionStatementDependencies} from './analyzer-recognition-statement-dependencies.ts';
import {historicalRecognitionTextDisplay} from './analyzer-recognition-historical-display.ts';
import {hasCurrentRecognitionPeriodComparisonPolicy,hasUnfilteredRecognitionComparisonOperand} from './analyzer-recognition-period-comparison-policy.ts';
import {currentRecognitionDailyCalendar} from './analyzer-recognition-ledger-daily.ts';
import {requiredRecognitionLedgerWindows,isRecognitionCertifiedCivilComparisonExecution,verifiesRecognitionLedgerWindows} from './analyzer-recognition-ledger-window.ts';
import type {RecognitionLedgerWindows} from './analyzer-recognition-ledger-window.ts';
import {isRecognitionCheckpoint,isRecognitionLedgerSumMetric,readRecognitionLedgerRows,isStrictCalculatorProtocol,isGoalConfirmationProtocol,validClarificationFreshCalculatorExpected,goalRateClarificationVersion,goalRateClarificationNotice,goalNetIncomeClarificationVersion,spendableIncomeClarificationVersion,goalNetIncomeClarificationNotice,loanRateCadenceClarificationNotice,loanRateCadenceClarificationVersion,nextStoreVersion,pgRevision,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope,savingsHorizonClarificationNotice} from './analyzer-recognition-read-contract.ts';
import type {Expected,RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import type {NextRecognitionPublicationReply,NextRecognitionStaged,RecognitionLedgerHead} from './analyzer-next-store.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {matchesGoalRateGap,proveGoalRateGap,proposeGoalRateCompletion,matchesGoalNetIncomeGap,proveGoalNetIncomeGap,proposeGoalNetIncomeCompletion,matchesRecognitionLoanRateCadenceShape,matchesRecognitionSavingsHorizonClarificationShape,recognitionCalculatorClarificationPrompt} from './analyzer-recognition-calculator-binding.ts';
import {isRecognitionSavingsEditVersion,savingsHorizonClarificationVersion} from './analyzer-recognition-read-contract.ts';
import {decodeSavedSavingsTargetEdit,projectSavedSavingsTargetEdit}
 from './analyzer-recognition-savings-target-edit-publication.ts';
import type {SavedSavingsTargetEdit} from './analyzer-recognition-savings-target-edit-publication.ts';
import {prepareRecognitionSavingsTargetEdit,proveRecognitionSavingsEditSource} from './analyzer-recognition-savings-target-edit.ts';
import {decodeRecognitionSectionReportLabel} from './analyzer-recognition-section-report-label.ts';
import type {RecognitionSectionReportLabel} from './analyzer-recognition-section-report-label.ts';
import {recognitionWorkBudget,RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';

import {inspectRecognitionPlannedObligationStaging,recognitionPlannedObligationIntent,recognitionPlannedObligationPlaceholder} from './analyzer-recognition-obligation-list-receipt.ts';

// Deliberate stop until the separate current-only, edge-authenticating reader
// AND an independent source-erasure/restore gate are wired. This is not a
// persisted, request-controlled or test fixture signal.
export function recognitionPlannedObligationPublicationReady():boolean { return false; }

const fail=(code:string):never=>{throw new HttpError(409,code);};
import {isApplicationOperationListExpected,ownedChoiceMarked,validOwnedChoiceExpected,readOwnedChoiceRecord,ownedChoiceOpeningMatches,ownedChoiceClockUs,ownedChoiceLive,
 issueOwnedChoiceReply,ownedChoiceCompletionMatches,isOwnedChoiceQuestion,ownedChoiceResolutionReceiptVersion,ownedChoiceMerchantResolutionReceiptVersion,ownedLedgerStandaloneVersion,
 buildOwnedChoiceDraft,issueOwnedLedgerStandalone} from './analyzer-recognition-owned-choice.ts';
import {coordinatedLedgerChoiceQuestionNotice} from './analyzer-recognition-coordinated-ledger-choice-record.ts';
import type {OwnedChoiceRecord,RecognitionOwnedChoiceParent,OwnedChoiceExecutionProof,OwnedChoiceResolution,OwnedLedgerStandalone} from './analyzer-recognition-owned-choice.ts';
type PublishedResult={goalAdvice?:GoalAdviceRecord;proposalPreview?:import('./analyzer-recognition-proposal-output.ts').RecognitionPreviewRecord;ownedChoice?:OwnedChoiceRecord;reply:NextRecognitionPublicationReply;staged:NextRecognitionStaged;ledgerWindows?:RecognitionLedgerWindows;expenseLoanFixture?:RecognitionExpenseLoanWindowReceipt;savingsTargetEdit?:SavedSavingsTargetEdit;sectionReportLabel?:RecognitionSectionReportLabel};
import {loanGapInformationBranch,loanGapInformationNotice} from './analyzer-recognition-loan-terms-information.ts';
import {validLoanTermsExpected,loanTermsAnswerFromStage,loanTermsParentPin} from './analyzer-recognition-loan-terms-c10.ts';
type LoanTermsParent=import('./analyzer-recognition-loan-terms-c10.ts').RecognitionLoanTermsParent;
type Scope=Readonly<{ownerId:string;chatId:string;chatEpoch:string;generation:string}>;

// Called after HMAC verification, before any consumer (including same-ID
// replay and transcript) treats a signed /2 envelope as a result or makes a
// legacy nullable target decision. HMAC authenticates storage, not shape.
function assertValidSignedStrictClarification(stored:PublishedResult, frame:Readonly<{requestId:string;sourceDigest:string;basisDigest:string}>,
 originalLength:number,basis:JsonObject,scopeVersion:Expected['recognitionScopeVersion'],callCount:number,hasDependencies:boolean){
 const {reply,staged}=stored;
 const outcomes=Array.isArray(staged.outcomes)?staged.outcomes:[];
 const notice=reply.answer.notice;
 if(notice?.code!==goalRateClarificationNotice&&notice?.code!==goalNetIncomeClarificationNotice&&notice?.code!==savingsHorizonClarificationNotice&&notice?.code!==loanRateCadenceClarificationNotice&&
  !outcomes.some(branch=>isStrictCalculatorProtocol(branch?.pendingClarification?.version)))return;
 const branch=outcomes.length===1?outcomes[0]:undefined;
 const pending=branch?.pendingClarification;
 const budget=recognitionWorkBudget(performance.now()+1000,()=>performance.now());
 if(!branch||branch.id!=='request'||branch.status!=='clarify'||!Array.isArray(branch.nodes)||branch.nodes.length||
  Object.keys(branch).length!==4||!pending||!isDeepStrictEqual(pending.frame,frame)||
  staged.execution!==null||staged.planDigest!==null||stored.ledgerWindows!==undefined||callCount||hasDependencies||
  scopeVersion!==1||!pgRevision(basis.erasureRevision)||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
  basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined||
  reply.answer.generation!==basis.generation||reply.answer.revision!==basis.dataRevision||reply.answer.computedAt!==basis.asOf||
  reply.result.status!=='planless'||reply.result.understandingCalls!==0||reply.answer.mode!=='clarification'||
  !(pending.version===goalRateClarificationVersion?matchesGoalRateGap(pending,budget,originalLength):(pending.version===goalNetIncomeClarificationVersion||pending.version===spendableIncomeClarificationVersion||pending.version===financialPremiseClarificationVersion)?matchesGoalNetIncomeGap(pending,budget,originalLength):pending.version===loanRateCadenceClarificationVersion?matchesRecognitionLoanRateCadenceShape(pending,budget,originalLength):
    matchesRecognitionSavingsHorizonClarificationShape(pending,budget,originalLength)))return fail('AI_STATE_CHANGED');
 const {code,text}=recognitionCalculatorClarificationPrompt(pending);
 if(!isDeepStrictEqual(notice,{kind:'clarification',code})||reply.answer.text!==text||Object.keys(reply.answer).some(key=>
  !['registryVersion','mode','notice','text','generation','revision','computedAt'].includes(key)))return fail('AI_STATE_CHANGED');
}
// A data-free view envelope must not smuggle financial payload inside an
// otherwise legitimate quota or an unrelated top-level field.
function exactSavedViewQuota(q:PublishedResult['reply']['quota']){
 if(!q||typeof q!=='object')return false;
 if(!q.available)return isDeepStrictEqual(q,{available:false,limit:null,used:0,remaining:null,periodStart:null,resetAt:null,warning:null});
 const nat=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
 const iso=(v:unknown)=>typeof v==='string'&&v.length===24&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 if(q.available!==true||!nat(q.limit)||!nat(q.used)||!nat(q.reserved)||!iso(q.periodStart)||!iso(q.resetAt)||(q.periodStart as string)>=(q.resetAt as string))return false;
 const occupied=q.used+q.reserved,warning=occupied>=q.limit?100:occupied*100>=q.limit*95?95:occupied*100>=q.limit*80?80:null;
 return isDeepStrictEqual(q,{available:true,limit:q.limit,used:q.used,reserved:q.reserved,remaining:Math.max(0,q.limit-occupied),
   periodStart:q.periodStart,resetAt:q.resetAt,warning});
}
// A revision alone cannot authorize an unfiltered financial read. New
// publication receipts sign the exact server-held filter AND all touch stamps.
// Only a neutral C04 source scope is eligible here; non-empty/unknown filters
// must remain blocked until the ledger adapter implements their exact predicate.
export function snapshotProof(raw:unknown,revision:number) {
 const g=globalSnapshot(raw);
 if(g.revision!==revision||!isDeepStrictEqual(raw,g))return fail('AI_CONTEXT_CHANGED');
 return {globalSnapshotDigest:createHash('sha256').update('cashneuro-global-snapshot/1\0'+stableJSON(g)).digest('hex'),
  globalScope:Object.keys(g.filter).length===0?'unfiltered':'restricted'} as const;
}

/** Reads only. Both callers must be inside an authorized transaction with
 * the workspace lock already held. No lease, model, quota or focus writes. */
const authenticatedPublicationHandles=new WeakSet<object>();
/** The historical producer accepts only an object minted after signed C10,
 * not detached JSON, a cached copy, or an optimistic source claim. */
export function isAuthenticatedRecognitionPublication(value:unknown){
 return !!value&&typeof value==='object'&&authenticatedPublicationHandles.has(value);
}

const authorizedOwnedMerchantGroups=new WeakSet<object>();
export function isAuthorizedOwnedMerchantGroupPublication(value:unknown){
 return !!value&&typeof value==='object'&&authorizedOwnedMerchantGroups.has(value);
}
type CategoryHistoryMember=Readonly<{checkpoint:RecognitionCheckpoint;period:RecognitionLedgerHead['period'];node:VerifiedRecognitionNode;
 planDigest:string;manifestDigest:string;displayDigest:string;transactionsDigest:string;statementFilesDigest:string}>;
export type RecognitionAuthorizedCategoryHistoryPair=Readonly<{members:readonly [CategoryHistoryMember,CategoryHistoryMember];accountsDigest:string}>;
const categoryHistoryAuthorities=new WeakMap<RecognitionAuthorizedCategoryHistoryPair,{db:PoolClient;source:RecognitionExtractionSource;basis:JsonObject}>();
/** Match only live nominal C10 authority. A plain object or a digest
 * cannot authorize a recomputation; the handle never leaves its prepared read. */
export function readAuthorizedRecognitionCategoryHistoryPair(proof:RecognitionAuthorizedCategoryHistoryPair,db:PoolClient,
 source:RecognitionExtractionSource,basis:JsonObject){
 const current=categoryHistoryAuthorities.get(proof);
 return current?.db===db&&current.source===source&&current.basis===basis&&isIssuedRecognitionExtractionSource(source)?proof:null;
}
export function recognitionPublicationReader(scope:Scope,key:Uint8Array,calendarTrust?:Parameters<typeof verifiesRecognitionLedgerWindows>[4],expenseFixture?:RecognitionExpenseLoanFixture,amountFixture?:RecognitionExpenseLoanFixture,deterministic=false,loanTermsEnabled=false,depositEditEnabled=false,categoryFixture?:RecognitionExpenseLoanFixture,recurringFixture?:RecognitionExpenseLoanFixture,percentageEditEnabled=deterministic,activeDeterministicBinding:RecognitionDeterministicBinding|StagingNativeRecognitionBinding|StagingLedgerRecognitionBinding|StagedExactBinding=deterministicRecognitionBinding,ownedChoiceEnabled=false,groupedPeriodEditEnabled=false,explicitRelativeCivilEnabled=false,protectedLedgerViewsEnabled=false,coordinatedLedgerChoiceEnabled=false,categoryComparisonViewEnabled=false,categoryHistoryViewEnabled=false,expenseEntityComparisonViewEnabled=false,unifiedComparisonViewsEnabled=false,stated?:import('./analyzer-recognition-stated-application.ts').StatedResource){
 const userId=scope.ownerId;
 // The application may reopen only its own signed /3, /4 or /5 comparison records. A copied
 // binding, test-provider mode or another source profile cannot grant access.
 const applicationComparison=()=>deterministic&&unifiedComparisonViewsEnabled&&
  isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust);
 // Original view text is a private reader-local attachment to the exact authenticated
 // envelope, not a financial capability or a new conversation input.
 const contributionSources=new WeakMap<object,{frame:RecognitionSourceFrame;text:string}>();
 const depositSources=new WeakMap<object,string>();
 const percentageSources=new WeakMap<object,string>();
 const cashSources=new WeakMap<object,{receipt:RecognitionSavedViewReceipt;text:string}>();
 const protectedLedgerSources=new WeakMap<object,{receipt:ProtectedLedgerViewReceipt;text:string}>();
 const categoryMonthSources=new WeakMap<object,{frame:RecognitionSourceFrame;text:string}>();
 const supportsCategoryHistory=categoryHistoryViewEnabled||unifiedComparisonViewsEnabled;
 const loanSources=new WeakMap<object,{receipt:RecognitionSavedViewReceipt;text:string}>();
 const resultExplanationSources=new WeakMap<object,{receipt:RecognitionSavedViewReceipt;text:string}>();
 const nativeLoanExplanationSources=new WeakMap<object,{frame:RecognitionSourceFrame;text:string}>();
 const netTexts=new WeakMap<object,{frame:RecognitionSourceFrame;text:string}>();
 const cadenceTexts=new WeakMap<object,{frame:RecognitionSourceFrame;text:string}>();
 const loanTermsParents=new WeakMap<object,LoanTermsParent>();
 const ownedChoiceParents=new WeakMap<object,RecognitionOwnedChoiceParent>();
 const ownedChoiceChildren=new WeakMap<object,{record:OwnedChoiceResolution|OwnedLedgerStandalone;text:string;proof:OwnedChoiceExecutionProof}>();
 const verifiedOwnedChoiceChildren=new WeakSet<object>();
 const zeroRateOnlyRoots=new WeakSet<object>();
 const goalAdviceTexts=new WeakMap<object,{frame:RecognitionSourceFrame;text:string}>();
 const editSources=new WeakMap<object,{receipt:SavedSavingsTargetEdit;text:string}>();
 const recognitionBasis=(row:{request:{recognition?:{certificate?:string}};expected:Expected;input:{now:string;global?:unknown};anchorExact:string;periodExact:string},publication:boolean)=>{
  if(!row.request.recognition?.certificate)return fail('AI_STATE_CHANGED');
  const expected=row.expected;
  if(Object.hasOwn(expected,'goalBudgetParentDigest')&&(!publication||expected.protectedLedgerView!==recognitionApplicationGoalBudgetView&&expected.protectedLedgerView!==recognitionApplicationGoalBudgetAdoptionView&&expected.protectedLedgerView!==recognitionApplicationGoalBudgetEditView||!validProtectedLedgerViewExpected(expected)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if((Object.hasOwn(expected,'goalAdviceVersion')||Object.hasOwn(expected,'goalAdviceTargetDigest')||Object.hasOwn(expected,'goalAdviceTransition'))&&(!publication||!deterministic||!isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust)||!validGoalAdviceExpected(expected)||row.request.recognition.certificate!==recognitionDigest(null)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(expected,'ruleMatchPopulation')&&(!validRecognitionProposalPreviewScope(expected)||!deterministic||!isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(expected,'proposalPreview')&&(!publication||!validRecognitionProposalPreviewScope(expected)||
     row.request.recognition.certificate!==recognitionDigest(null)||!(ownedChoiceEnabled||deterministic&&isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust))))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if((Object.hasOwn(expected,'protectedLedgerView')||Object.hasOwn(expected,'protectedComparisonProfile'))&&(!publication||!protectedLedgerViewsEnabled||deterministic&&(!applicationComparison()||!isApplicationProtectedComparisonView(expected.protectedLedgerView))||
   !permitsRecognitionProtectedLedgerProfile(expected.protectedLedgerView,expected,unifiedComparisonViewsEnabled,
    categoryComparisonViewEnabled,categoryHistoryViewEnabled,expenseEntityComparisonViewEnabled,applicationComparison())||
   !validProtectedLedgerViewExpected(expected)||row.request.recognition.certificate!==recognitionDigest(null)))
   return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(expected,'clarificationFreshCalculator')&&(!publication||!validClarificationFreshCalculatorExpected(expected)||
   row.request.recognition.certificate!==recognitionDigest(null)||!deterministic||!isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(expected,'protectedComparisonFreshTopic')&&(!publication||!unifiedComparisonViewsEnabled||deterministic&&!applicationComparison()||
   !validUnifiedRecognitionProtectedFreshTopicExpected(expected)||row.request.recognition.certificate!==recognitionDigest(null)))
   return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(expected,'recurringHistoryAdapter')&&(!publication||!recurringFixture||
   expected.recurringHistoryAdapter!==recurringHistoryAdapterVersion))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(expected,'depositEdit')&&(!publication||!isRecognitionExactNativeEditVersion(expected.depositEdit)||
   (expected.depositEdit===recognitionDepositEditVersion?!depositEditEnabled:!percentageEditEnabled)||
   expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||!expected.checkpointHead||!expected.checkpointMac||
   row.request.recognition.certificate!==recognitionDigest(null)||
   Object.keys(expected).some(k=>!['depositEdit','checkpointHead','checkpointMac','recognitionScopeVersion','erasureRevision',
    'globalRevision','dataRevision','accessRevision','timezone'].includes(k))))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const hasChoice=ownedChoiceMarked(expected);
  if(hasChoice&&(!publication||!validOwnedChoiceExpected(expected)||
     (Object.hasOwn(expected,'applicationOperationList')?
       !deterministic||!isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust)||!isApplicationOperationListExpected(expected):
       !ownedChoiceEnabled||deterministic)||
     expected.ownedChoiceMerchantGroups&&!protectedLedgerViewsEnabled||
     expected.ownedChoiceVersion===recognitionCoordinatedLedgerChoice&&(!coordinatedLedgerChoiceEnabled||deterministic)||
     row.request.recognition.certificate!==recognitionDigest(null)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const hasTerms=Object.hasOwn(expected,'loanTermsVersion')||Object.hasOwn(expected,'loanTermsTargetDigest');
  if(hasTerms&&(!loanTermsEnabled||!validLoanTermsExpected(expected,publication)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(expected,'expenseCategoryAdapter')&&(!publication||!categoryFixture||expected.expenseCategoryAdapter!==expenseCategoryAdapterVersion||
   expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||expected.checkpointHead!==null||expected.checkpointMac!==null||
   ['expenseLoanFixture','purchaseAmountAdapter','savingsTargetEdit','plannedObligationView','cashInspectionView','loanScheduleView','sectionChainEdit',
    'sectionChainRestore','depositEdit','loanTermsVersion','loanTermsTargetDigest','clarificationTargetDigest','clarificationProtocol','legacyReadSettingsRevision'].some(k=>Object.hasOwn(expected,k))))
   return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(expected,'purchaseAmountAdapter')&&(!publication||expected.purchaseAmountAdapter!==purchaseAmountAdapterVersion||
   expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||expected.checkpointHead!==null||expected.checkpointMac!==null||
   ['expenseLoanFixture','savingsTargetEdit','plannedObligationView','cashInspectionView','clarificationTargetDigest','clarificationProtocol'].some(k=>Object.hasOwn(expected,k))))
   return fail('AI_STATE_CHANGED');
  if(Object.hasOwn(expected,'expenseLoanFixture')&&(!publication||!isRecognitionExpenseCalculationVersion(expected.expenseLoanFixture)||
   expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||expected.checkpointHead!==null||expected.checkpointMac!==null||
   ['savingsTargetEdit','plannedObligationView','cashInspectionView','clarificationTargetDigest','clarificationProtocol'].some(k=>Object.hasOwn(expected,k))))
   return fail('AI_STATE_CHANGED');
  if(Object.hasOwn(expected,'savingsTargetEdit')&&(!publication||!isRecognitionSavingsEditVersion(expected.savingsTargetEdit)||
   expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||!expected.checkpointHead||!expected.checkpointMac||
   Object.hasOwn(expected,'plannedObligationView')||Object.hasOwn(expected,'cashInspectionView')||
   Object.hasOwn(expected,'clarificationTargetDigest')||Object.hasOwn(expected,'clarificationProtocol')))return fail('AI_STATE_CHANGED');
  if(Object.hasOwn(expected,'plannedObligationView')&&(!publication||expected.plannedObligationView!==recognitionPlannedObligationIntent||
    expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||Object.hasOwn(expected,'cashInspectionView')||
    Object.hasOwn(expected,'clarificationTargetDigest')||Object.hasOwn(expected,'clarificationProtocol')))return fail('AI_STATE_CHANGED');
  const editMarked=Object.hasOwn(expected,'sectionChainEdit'),restoreMarked=Object.hasOwn(expected,'sectionChainRestore');
  if((editMarked||restoreMarked)&&(!publication||editMarked&&restoreMarked||
   (editMarked?expected.sectionChainEdit!==recognitionSectionChainEditVersion:expected.sectionChainRestore!==recognitionSectionChainRestoreVersion)||
   expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||!expected.checkpointHead||!expected.checkpointMac||
   ['purchaseAmountAdapter','expenseLoanFixture','cashInspectionView','loanScheduleView','savingsTargetEdit','plannedObligationView',
    'clarificationTargetDigest','clarificationProtocol','legacyReadSettingsRevision'].some(k=>Object.hasOwn(expected,k))))
   return fail('AI_STATE_CHANGED');
  if(Object.hasOwn(expected,'loanScheduleView')&&(!publication||expected.loanScheduleView!==recognitionLoanScheduleView||
    expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||!expected.checkpointHead||!expected.checkpointMac||
    ['purchaseAmountAdapter','expenseLoanFixture','cashInspectionView','savingsTargetEdit','plannedObligationView',
     'clarificationTargetDigest','clarificationProtocol','legacyReadSettingsRevision'].some(k=>Object.hasOwn(expected,k))))
   return fail('AI_STATE_CHANGED');
  if(Object.hasOwn(expected,'depositExplanationView')&&(!publication||!isRecognitionResultExplanationView(expected.depositExplanationView)||
    (expected.depositExplanationView===recognitionLoanPairComparisonView&&!loanTermsEnabled)||
    row.request.recognition.certificate!==recognitionDigest(null)||expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||
    !expected.checkpointHead||!expected.checkpointMac||Object.keys(expected).some(k=>!['depositExplanationView','checkpointHead','checkpointMac',
     'recognitionScopeVersion','erasureRevision','globalRevision','dataRevision','accessRevision','timezone'].includes(k))))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(expected.cashInspectionView!==undefined&&(!publication||!isCashInspectionMode(expected.cashInspectionView)||
    expected.recognitionScopeVersion!==1||!pgRevision(expected.erasureRevision)||!expected.checkpointHead||!expected.checkpointMac||
    expected.clarificationTargetDigest!==undefined||expected.clarificationProtocol!==undefined)||expected.recognitionScopeVersion!==undefined&&expected.recognitionScopeVersion!==1||
   expected.clarificationProtocol!==undefined&&(!publication||!isStrictCalculatorProtocol(expected.clarificationProtocol)||
    !expected.clarificationTargetDigest||!expected.checkpointHead||!expected.checkpointMac))return fail('AI_STATE_CHANGED');
  return freezeRecognitionValue<JsonObject>({
   ...scope,registryVersion:recognitionContract.registryVersion,registryHash:recognitionWire.registryHash,
   semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,promptHash:recognitionWire.promptHash,
   policyVersion:recognitionWire.bytePolicy.version,checkpointMac:expected.checkpointMac,
   ...(publication?{checkpointHead:expected.checkpointHead??null}:{}),
   ...(expected.goalAdviceVersion?{goalAdviceVersion:expected.goalAdviceVersion,...(expected.goalAdviceTransition?{goalAdviceTransition:expected.goalAdviceTransition}:{}),...(expected.goalAdviceTargetDigest?{clarificationProtocol:expected.goalAdviceTransition==='edit'?recognitionGoalMultiEditVersion:recognitionGoalMultiDraftVersion,clarificationTargetDigest:expected.goalAdviceTargetDigest}:{})}:{}),
   ...(expected.proposalPreview?{proposalPreview:expected.proposalPreview}:{}),...(expected.ruleMatchPopulation?{ruleMatchPopulation:expected.ruleMatchPopulation}:{}),
   ...(expected.plannedObligationView?{plannedObligationView:expected.plannedObligationView}:{}),
   ...(expected.cashInspectionView?{cashInspectionView:expected.cashInspectionView}:{}),
   ...(expected.sectionChainRestore?{sectionChainRestore:expected.sectionChainRestore}:{}),
   ...(expected.sectionChainEdit?{sectionChainEdit:expected.sectionChainEdit}:{}),
   ...(expected.depositEdit?{depositEdit:expected.depositEdit}:{}),
   ...(expected.loanScheduleView?{loanScheduleView:expected.loanScheduleView}:{}),
   ...(expected.depositExplanationView?{depositExplanationView:expected.depositExplanationView}:{}),
   ...(expected.savingsTargetEdit?{savingsTargetEdit:expected.savingsTargetEdit}:{}),
   ...(expected.recurringHistoryAdapter?{recurringHistoryAdapter:expected.recurringHistoryAdapter}:{}),
   ...(expected.expenseCategoryAdapter?{expenseCategoryAdapter:expected.expenseCategoryAdapter}:{}),
   ...(expected.purchaseAmountAdapter?{purchaseAmountAdapter:expected.purchaseAmountAdapter}:{}),
   ...(expected.expenseLoanFixture?{expenseLoanFixture:expected.expenseLoanFixture}:{}),
   ...(hasChoice?{ownedChoiceVersion:expected.ownedChoiceVersion!,
     ...(expected.ownedChoiceTargetDigest?{ownedChoiceTargetDigest:expected.ownedChoiceTargetDigest}:{}),
     ...(expected.ownedChoiceStandalone?{ownedChoiceStandalone:true}:{}),
     ...(expected.applicationOperationList?{applicationOperationList:expected.applicationOperationList}:{}),
     ...(expected.ownedChoiceMerchantGroups?{ownedChoiceMerchantGroups:true}:{})}:{}),
   ...(hasTerms?{loanTermsVersion:expected.loanTermsVersion!}:{}),
   ...(expected.protectedLedgerView?{protectedLedgerView:expected.protectedLedgerView}:{}),
   ...(expected.protectedLedgerView===recognitionApplicationGoalBudgetAdoptionView||expected.protectedLedgerView===recognitionApplicationGoalBudgetEditView?{goalBudgetParentDigest:expected.goalBudgetParentDigest!}:{}),
   ...(expected.protectedLedgerView===recognitionApplicationGoalBudgetView?{goalBudgetCandidateProfile:recognitionGoalBudgetCandidateProfile,causalSourceUnionProfile:recognitionCausalSourceUnionProfile,goalBudgetParentDigest:expected.goalBudgetParentDigest!}:{}),
   ...(expected.protectedComparisonProfile?{protectedComparisonProfile:expected.protectedComparisonProfile}:{}),
   ...(expected.clarificationFreshCalculator?{clarificationFreshCalculator:expected.clarificationFreshCalculator,...(expected.clarificationFreshCalculatorFromOwner?{clarificationFreshCalculatorFromOwner:expected.clarificationFreshCalculatorFromOwner}:{})}:{}),
   ...(expected.protectedComparisonFreshTopic?{protectedComparisonFreshTopic:expected.protectedComparisonFreshTopic}:{}),
   ...(hasTerms&&expected.loanTermsTargetDigest?{clarificationProtocol:expected.loanTermsVersion!,clarificationTargetDigest:expected.loanTermsTargetDigest}:{}),
   ...(publication&&expected.clarificationTargetDigest?{clarificationTargetDigest:expected.clarificationTargetDigest}:{}),
   ...(publication&&expected.clarificationProtocol?{clarificationProtocol:expected.clarificationProtocol}:{}),
   ...(publication&&expected.recognitionScopeVersion===1?snapshotProof(row.input.global,expected.globalRevision):{}),
   ...(publication&&expected.erasureRevision!==undefined?{erasureRevision:expected.erasureRevision}:{}),
   dataRevision:expected.dataRevision,accessRevision:expected.accessRevision,globalRevision:expected.globalRevision,
   timezone:expected.timezone,asOf:String(row.input.now),anchorAt:String(row.anchorExact),periodStart:String(row.periodExact),
   certificate:row.request.recognition.certificate,
  });
 };
 // Called while the authenticated workspace is locked. Original snapshots are
 // never accepted as current state, including on a completed-ID replay.
 const guardGlobal=async(db:PoolClient,expected:Expected,inputGlobal:unknown)=>{
  const row=(await db.query('SELECT revision,invalidated,snapshot,generation FROM finance.analyzer_globals WHERE user_id=$1 FOR SHARE',[userId])).rows[0];
  if(!row||row.invalidated||Number(row.revision)!==expected.globalRevision)return fail('AI_CONTEXT_CHANGED');
   if(row.generation!==scope.generation||!isDeepStrictEqual(row.snapshot,inputGlobal))return fail('AI_CONTEXT_CHANGED');
   // New receipts compute the digest once for their immutable claim. No
   // repeated normalization/hash of large filters inside the read fence.
   if(expected.recognitionScopeVersion!==1&&(expected.recognitionScopeVersion!==undefined||
    (expected.globalRevision===0&&!isDeepStrictEqual(globalSnapshot(inputGlobal).filter,{}))))return fail('AI_CONTEXT_CHANGED');
 };
 const checkDependencies=async(db:PoolClient,dependencies:readonly string[])=>{
  if(!dependencies.length)return;
  const owned=await db.query('SELECT id FROM finance.transaction WHERE user_id=$1 AND id=ANY($2::uuid[]) FOR KEY SHARE',[userId,dependencies]);
  if(owned.rowCount!==dependencies.length)fail('DEPENDENCY_UNAVAILABLE');
 };
 const quarterSources=new WeakMap<object,{text:string;frame:RecognitionSourceFrame}>();
 const ledgerRefreshRows=new WeakSet<object>(),ledgerRefreshDepths=new WeakMap<object,number>();

 const readRawPublication=async(db:PoolClient,row:{
  id:string;chat_id:string;chat_epoch:string;generation:string;state:string;
  request:{body:{id:string;text:string};binding?:unknown;recognition?:{publication?:string;certificate?:string;applicationStated?:string}};
  expected:Expected;input:{now:string;global?:unknown};anchorExact:string;periodExact:string;reply:unknown;
 })=>{
  if(row.state!=='completed'||row.request.recognition?.publication!==recognitionCheckpointVersion||
   row.chat_id!==scope.chatId||row.chat_epoch!==scope.chatEpoch||row.generation!==scope.generation||row.request.body.id!==row.id)return fail('AI_STATE_CHANGED');
  if(row.request.recognition?.applicationStated!==undefined||stated){
   if(!stated||stated.ownerId!==scope.ownerId||stated.profileDigest!==row.request.recognition?.applicationStated||
    !isDeepStrictEqual(row.request.binding,stated.provider.binding)||row.request.recognition?.certificate!==recognitionDigest(stated.certificate)||
    !isDeepStrictEqual(row.expected.checkpointHead,null)||!isDeepStrictEqual(row.expected.checkpointMac,null))return fail('AI_CHAT_PROTOCOL_CHANGED');
  }
  if(activeDeterministicBinding?.deterministicRecognition===stagedExactServingVersion&&
    (!currentStagedExactBinding(activeDeterministicBinding,userId)||!validStagedExactDisplay(row.reply)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const markedDeterministic=!!row.request.binding&&typeof row.request.binding==='object'&&Object.hasOwn(row.request.binding,'deterministicRecognition');
  if(markedDeterministic!==deterministic||deterministic&&(!isDeepStrictEqual(row.request.binding,activeDeterministicBinding)||
    row.request.recognition?.certificate!==recognitionDigest(null)))return fail('AI_CHAT_PROTOCOL_CHANGED');
  if(Object.hasOwn(row.expected,'plannedObligationView'))return fail('AI_STATE_CHANGED');
  const rowText=(row.reply as {answer?:{text?:unknown}}|null)?.answer?.text;
  if(rowText===recognitionPlannedObligationPlaceholder)return fail('AI_STATE_CHANGED');
  const [message,run]=[
   (await db.query('SELECT chat_id,question,answer,request,context,action_id FROM finance.analyzer_message WHERE user_id=$1 AND id=$2 FOR KEY SHARE',[userId,row.id])).rows[0],
   (await db.query('SELECT workflow,receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[userId,row.id])).rows[0],
  ];
  if(!message||message.chat_id!==scope.chatId||message.question!==row.request.body.text||message.action_id!==null||run?.workflow!==nextStoreVersion||
   !isDeepStrictEqual(message.request,row.request.body))return fail('AI_STATE_CHANGED');
  const requestFingerprint=createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(row.request)).digest('hex');
  const checked=checkedAssistantReceipt({version:assistantWorkflowVersion,receipt:run.receipt},requestFingerprint);
  const stored=checked.result as unknown as PublishedResult|undefined;
  const markerFrame={requestId:row.id,sourceDigest:'',basisDigest:''};
  if(message.answer?.text===recognitionPlannedObligationPlaceholder||
    inspectRecognitionPlannedObligationStaging(stored?.staged,markerFrame,undefined,stored?.reply?.answer?.text).status!=='not_planned_obligation')
   return fail('AI_STATE_CHANGED');
  const authenticated=checked.conversation as unknown as {checkpoint:RecognitionCheckpoint;publication:RecognitionPublicationReceipt}|undefined;
  if(checked.route||checked.calls.length>1||!stored?.staged||!authenticated||!isRecognitionCheckpoint(authenticated.checkpoint)||
   authenticated.checkpoint.head!==row.id||authenticated.checkpoint.mac!==authenticated.publication?.mac||
   stored.reply?.id!==row.id||stored.reply?.result.version!==recognitionCheckpointVersion||stored.reply.result.replayed||
   stored.reply.result.asOfRevision!==row.expected.dataRevision||stored.reply.result.planDigest!==stored.staged.planDigest||
   !isDeepStrictEqual(stored.reply,row.reply)||!isDeepStrictEqual(stored.reply.answer,message.answer)||
   message.context!==null)return fail('AI_STATE_CHANGED');
  if(deterministic&&(checked.calls.length||!await recognitionHasNoCommercialRows(db,userId,row.id)))return fail('AI_STATE_CHANGED');
  const deps=(await db.query<{transaction_id:string}>('SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[userId,row.id])).rows.map(d=>d.transaction_id);
  await checkDependencies(db,deps);
  const statementFiles=await readRecognitionStatementDependencies(db,userId,row.id);
  const recordedBasis=recognitionBasis(row,true);
  const recordedBasisDigest=recognitionDigest(recordedBasis);
  const recordedSourceDigest=createHash('sha256').update(JSON.stringify(row.request.body.text)).digest('hex');
  if(!matchesRecognitionPublication(authenticated.publication,{requestId:row.id,requestFingerprint,
   sourceDigest:recordedSourceDigest,scope,
   basisDigest:recordedBasisDigest,planDigest:stored.staged.planDigest,
   resultDigest:recognitionDigest(stored),
   dependencyDigest:recognitionDigest({transactions:deps,statementFiles:[...statementFiles].sort()})},key))return fail('AI_STATE_CHANGED');
  const market=isRecognitionMarketStage(stored.staged,stored.reply.answer.text)&&await import('./analyzer-recognition-market-publication.ts');
  if(market&&
   (!deterministic||checked.calls.length||checked.route||deps.length||statementFiles.length||
    !market.verifiedMarketDisplay(activeDeterministicBinding,userId,recordedBasis,stored.staged,row.request.body.text,row.input.now,
     (await db.query<{now:Date}>('SELECT clock_timestamp() AS now')).rows[0]?.now,stored.reply.answer,
      {generation:scope.generation,revision:row.expected.dataRevision,computedAt:row.input.now})))return fail('AI_STATE_CHANGED');
  const proposal=stored.proposalPreview;
  const previewSubtype=Object.hasOwn(row.expected,'proposalPreview')||Object.hasOwn(stored,'proposalPreview')||(stored.reply.answer.text===recognitionProposalDraftPlaceholder||stored.reply.answer.text===recognitionStructuredCataloguePlaceholder);
  if(previewSubtype){
   // Shared view_ready is not enough to enter either family. Only a wholly
   // authenticated exact child is interpreted outside the saved-view/1 verifier.
   const structured=row.expected.proposalPreview===recognitionStructuredCataloguePreview;
   const pd=stored.staged.planDigest,hash=(v:unknown)=>typeof v==='string'&&v.length===64&&/^[0-9a-f]{64}$/u.test(v);
   if(!validRecognitionProposalPreviewScope(row.expected)||!proposal||checked.calls.length||Object.keys(stored).length!==3||
    Object.keys(checked).length!==4||!exactSavedViewQuota(stored.reply.quota)||(row.expected.ruleMatchPopulation===recognitionRuleMatchPopulation?deps.length>1000||statementFiles.length!==0:isCataloguePreviewVersion(proposal.version)?deps.length!==0||statementFiles.length!==0:!deps.length||!statementFiles.length)||
    !await recognitionHasNoCommercialRows(db,userId,row.id)||!hash(pd)||proposal.version!==row.expected.proposalPreview||
    proposal.disposition!==(structured?'requires_confirmation':'not_applicable')||!hash(proposal.populationDigest)||!hash(proposal.proposalDigest)||!hash(proposal.displayDigest)||
    !isDeepStrictEqual(Object.keys(proposal).sort(),['displayDigest','disposition','frame','parent','planDigest','populationDigest','proposalDigest','version'])||
    !isDeepStrictEqual(proposal.frame,{requestId:row.id,sourceDigest:recordedSourceDigest,basisDigest:recordedBasisDigest})||
    !isDeepStrictEqual(proposal.parent,structured?null:{version:recognitionCheckpointVersion,head:row.expected.checkpointHead,mac:row.expected.checkpointMac})||
    proposal.planDigest!==pd||!isDeepStrictEqual(stored.staged,{outcomes:[{id:recognitionPreviewStep(proposal.version),status:'view_ready'}],planDigest:pd,execution:null})||
    !isDeepStrictEqual(stored.reply.answer,{registryVersion,mode:'deterministic',text:structured?recognitionStructuredCataloguePlaceholder:recognitionProposalDraftPlaceholder,generation:scope.generation,
     revision:row.expected.dataRevision,computedAt:row.input.now})||
    !isDeepStrictEqual(stored.reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest:pd,replayed:false,
     asOfRevision:row.expected.dataRevision,historical:false,understandingCalls:0}))return fail('AI_STATE_CHANGED');
  }
  if(!currentFormulaMoneyPublication(stored.staged))return fail('AI_STATE_CHANGED');
  const recordedFrame={requestId:row.id,sourceDigest:recordedSourceDigest,basisDigest:recordedBasisDigest};
  const hasDependencies=deps.length!==0||statementFiles.length!==0;
  if(stated&&(hasDependencies||stored.reply.answer.mode!=='ai'||stored.reply.result.status!=='ok'||stored.reply.result.understandingCalls!==1||
   !stored.reply.result.planDigest||!await (await import('./analyzer-recognition-stated-application.ts')).verifyStatedCost(db,stated,row.id,requestFingerprint,checked.calls,true)||
   !await (await import('./analyzer-recognition-stated-application.ts')).recheckStatedCalculation(db,stated,recordedFrame,recordedBasis,row.request.body.text,stored.reply.answer,checked.calls[0])))return fail('AI_STATE_CHANGED');
  if(row.expected.depositEdit){
   if(hasDependencies||checked.calls.length||checked.route||Object.keys(stored).length!==2||
      !await recognitionHasNoCommercialRows(db,userId,row.id))return fail('AI_STATE_CHANGED');
   const budget=recognitionWorkBudget(performance.now()+1000,()=>performance.now());
   if(row.expected.depositEdit===recognitionDepositEditVersion){
    const api=await import('./analyzer-recognition-deposit-edit.ts');
    if(!api.potentialRecognitionDepositEdit(row.request.body.text)||
     !api.exactRecognitionDepositReply(stored.staged,stored.reply,recordedBasis,recordedBasisDigest,false,budget))return fail('AI_STATE_CHANGED');
   }else if(row.expected.depositEdit===recognitionPercentageEditVersion){
    const api=await import('./analyzer-recognition-percentage-edit.ts');
    if(!api.potentialRecognitionPercentageEdit(row.request.body.text)||
     !api.exactRecognitionPercentageReply(stored.staged,stored.reply,recordedBasis,recordedBasisDigest,budget))return fail('AI_STATE_CHANGED');
   }else{
    const api=await import('./analyzer-recognition-percentage-history.ts');
    if(!api.potentialRecognitionPercentageHistory(row.request.body.text)||stored.reply.answer.calculation?.kind!=='custom_formula_money'||
     stored.staged.execution?.status!=='ok'||stored.reply.result.understandingCalls!==0)return fail('AI_STATE_CHANGED');
   }
  }
  if((row.expected.sectionChainEdit||row.expected.sectionChainRestore)&&(!recognitionHasUnfilteredLedgerScope(recordedBasis)||hasDependencies||checked.calls.length||
   !stored.staged.planDigest||!stored.staged.execution||!['ok','partial'].includes(stored.staged.execution.status)||
   stored.reply.answer.mode!=='deterministic'||stored.reply.answer.report?.version!=='cashneuro-report/1'||
   stored.reply.answer.proposal!==undefined))return fail('AI_STATE_CHANGED');
  let sectionReportLabel:RecognitionSectionReportLabel|null=null;
  if(Object.hasOwn(stored,'sectionReportLabel')){
   const origin={version:recognitionCheckpointVersion,head:row.expected.checkpointHead,mac:row.expected.checkpointMac};
   if(row.expected.sectionChainEdit!==recognitionSectionChainEditVersion||!isRecognitionCheckpoint(origin)||
      !(sectionReportLabel=decodeRecognitionSectionReportLabel(stored.sectionReportLabel,row.id,origin)))return fail('AI_STATE_CHANGED');
  }
  const protectedView=inspectProtectedLedgerViewStage(stored.staged,recordedFrame);
  if(protectedView.status==='invalid'||(protectedView.status==='protected_view')!==Object.hasOwn(row.expected,'protectedLedgerView')||
   protectedView.status==='not_protected_view'&&stored.reply.answer.text===protectedLedgerViewPlaceholder)return fail('AI_STATE_CHANGED');
  if(protectedView.status==='protected_view'){
   const r=protectedView.receipt,expected=row.expected;
   if(r.view!==expected.protectedLedgerView||expected.checkpointHead!==(r.parent?.head??null)||expected.checkpointMac!==(r.parent?.mac??null)||
    recordedBasis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(recordedBasis)||
    (!deps.length&&!protectedViewAllowsNoTransactions(r.view))||!statementFiles.length||r.transactionsDigest!==recognitionDigest(deps)||
    r.statementFilesDigest!==recognitionDigest([...statementFiles].sort())||stored.ledgerWindows||checked.calls.length||
    Object.keys(stored).length!==2||!exactSavedViewQuota(stored.reply.quota)||!await recognitionHasNoCommercialRows(db,userId,row.id)||
    !isDeepStrictEqual(stored.reply.answer,{registryVersion,mode:'deterministic',text:protectedLedgerViewPlaceholder,
     generation:scope.generation,revision:expected.dataRevision,computedAt:row.input.now})||
    !isDeepStrictEqual(stored.reply.result,{version:recognitionCheckpointVersion,status:'planless',planDigest:null,
     replayed:false,asOfRevision:expected.dataRevision,historical:false,understandingCalls:0}))return fail('AI_STATE_CHANGED');
  }
  const marked=previewSubtype||protectedView.status==='protected_view'?{status:'not_view' as const}:inspectRecognitionSavedViewStaging(stored.staged,recordedFrame);
  const savedKind=row.expected.depositExplanationView??row.expected.loanScheduleView??
   (isCashInspectionMode(row.expected.cashInspectionView)?row.expected.cashInspectionView:null);
  if(marked.status!=='not_view'||row.expected.cashInspectionView!==undefined||row.expected.loanScheduleView!==undefined||
   row.expected.depositExplanationView!==undefined||
   isRecognitionSavedViewPlaceholder(stored.reply.answer.text)){
   const {reply}=stored,q=reply.quota;
   if(marked.status!=='marked_view'||!savedKind||marked.receipt.view!==savedKind||
    recordedBasis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(recordedBasis)||
    hasDependencies||checked.calls.length||Object.keys(stored).length!==2||Object.keys(checked).length!==4||
    isRecognitionResultExplanationView(savedKind)&&!await recognitionHasNoCommercialRows(db,userId,row.id)||
    Object.keys(authenticated).length!==2||!isDeepStrictEqual(reply,{id:row.id,quota:q,
     answer:{registryVersion,mode:'deterministic',text:recognitionSavedViewPlaceholder(savedKind),generation:scope.generation,
      revision:row.expected.dataRevision,computedAt:row.input.now},
     result:{version:recognitionCheckpointVersion,status:'planless',planDigest:null,replayed:false,asOfRevision:row.expected.dataRevision,
      historical:false,understandingCalls:0}})||!exactSavedViewQuota(q))return fail('AI_STATE_CHANGED');
  }
  let savedEdit:SavedSavingsTargetEdit|null=null;
  if(Object.hasOwn(row.expected,'savingsTargetEdit')||Object.hasOwn(stored,'savingsTargetEdit')){
   if(!isRecognitionSavingsEditVersion(row.expected.savingsTargetEdit)||marked.status!=='not_view'||hasDependencies||
     checked.calls.length||Object.keys(stored).length!==3||Object.keys(checked).length!==4||Object.keys(authenticated).length!==2||
     !exactSavedViewQuota(stored.reply.quota)||recordedBasis.certificate!==recognitionDigest(null)||
     recordedBasis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(recordedBasis))return fail('AI_STATE_CHANGED');
   savedEdit=decodeSavedSavingsTargetEdit(stored.savingsTargetEdit,stored.staged,stored.reply,recordedBasis,recordedFrame,stored.reply.quota);
   if(!savedEdit)return fail('AI_STATE_CHANGED');
  }
  assertValidSignedStrictClarification(stored,recordedFrame,
   row.request.body.text.length,recordedBasis,row.expected.recognitionScopeVersion,checked.calls.length,hasDependencies);
  const markedGoal=Object.hasOwn(row.expected,'goalAdviceVersion');
  if(markedGoal!==Object.hasOwn(stored,'goalAdvice')||!markedGoal&&stored.reply.answer.notice?.code==='ANALYZER_GOAL_MULTI_FIELDS_REQUIRED')return fail('AI_STATE_CHANGED');
  if(markedGoal){
   const record=stored.goalAdvice;
   if(!record||record.version!==row.expected.goalAdviceVersion||Object.keys(record).length!==2||record.draft?.version!==recognitionGoalMultiDraftVersion||
    !isDeepStrictEqual(record.draft.frame,recordedFrame)||!Array.isArray(record.draft.missing)||!Number.isSafeInteger(record.draft.turns)||record.draft.turns<1||record.draft.turns>8||
    hasDependencies||checked.calls.length||checked.route||stored.ledgerWindows||Object.keys(stored).length!==3||!exactSavedViewQuota(stored.reply.quota)||
    recordedBasis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(recordedBasis)||!await recognitionHasNoCommercialRows(db,userId,row.id))return fail('AI_STATE_CHANGED');
   await guardGlobal(db,row.expected,row.input.global);
   const cycle=await analyzerCycle(db,userId);if(!cycle||cycle.anchorExact!==recordedBasis.anchorAt||cycle.startExact!==recordedBasis.periodStart)return fail('AI_STATE_CHANGED');
  }
  const markedChoice=ownedChoiceMarked(row.expected);
  if(markedChoice!==Object.hasOwn(stored,'ownedChoice')||!markedChoice&&
   (stored.reply.answer.notice?.code==='ANALYZER_DEPOSIT_CAPITALIZATION_FREQUENCY_REQUIRED'||
    stored.reply.answer.notice?.code==='ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED'||
    stored.reply.answer.notice?.code===coordinatedLedgerChoiceQuestionNotice||Object.hasOwn(stored.reply.answer,'operationList')))
   return fail('AI_STATE_CHANGED');
  let choice:OwnedChoiceRecord|null=null;
  if(markedChoice){
   if(row.expected.ownedChoiceVersion===recognitionCoordinatedLedgerChoice&&
      !await recognitionProtectedLedgerDatabaseCurrent(db,userId))return fail('AI_CHAT_PROTOCOL_CHANGED');
   choice=readOwnedChoiceRecord(stored.ownedChoice,row.expected,recordedFrame,row.request.body.text.length,
    recognitionWorkBudget(performance.now()+1000,()=>performance.now()));
   if(!choice||(!ownedChoiceEnabled&&!isApplicationOperationListExpected(row.expected))||checked.calls.length||checked.route||stored.reply.result.understandingCalls!==0||
    !recognitionHasUnfilteredLedgerScope(recordedBasis)||!exactSavedViewQuota(stored.reply.quota)||
    Object.keys(stored).some(k=>!['reply','staged','ownedChoice','ledgerWindows'].includes(k))||
    !await recognitionHasNoCommercialRows(db,userId,row.id))return fail('AI_STATE_CHANGED');
   const {generation,revision,computedAt,...bare}=stored.reply.answer;
   if(generation!==scope.generation||revision!==row.expected.dataRevision||computedAt!==row.input.now||
    isOwnedChoiceQuestion(choice)&&(hasDependencies||stored.ledgerWindows||stored.reply.result.status!=='planless'||
    !ownedChoiceOpeningMatches(stored.staged,bare,choice.draft)))return fail('AI_STATE_CHANGED');
   await guardGlobal(db,row.expected,row.input.global);
   const cycle=await analyzerCycle(db,userId);
   if(!cycle||cycle.anchorExact!==recordedBasis.anchorAt||cycle.startExact!==recordedBasis.periodStart)return fail('AI_STATE_CHANGED');
  }
  const markedTerms=Object.hasOwn(row.expected,'loanTermsVersion');
  const anyTerms=stored.staged.outcomes.some(o=>isRecognitionLoanTermsVersion(o.pendingClarification?.version))||
   stored.reply.answer.notice?.code==='ANALYZER_LOAN_CURRENCY_REQUIRED'||stored.reply.answer.notice?.code==='ANALYZER_LOAN_TERMS_REQUIRED'||
   stored.reply.answer.notice?.code==='ANALYZER_LOAN_CURRENCY_AND_RATE_CADENCE_REQUIRED';
  if(anyTerms&&!markedTerms)return fail('AI_STATE_CHANGED');
  let termsOpen:LoanTermsParent['gap']|null=null;
  if(markedTerms){
   if(!loanTermsEnabled||hasDependencies||checked.calls.length||checked.route||stored.ledgerWindows||
    Object.keys(stored).length!==2||!exactSavedViewQuota(stored.reply.quota)||
    recordedBasis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(recordedBasis)||
    recordedBasis.certificate!==recognitionDigest(null)||!await recognitionExpenseLoanHasNoCommercialRows(db,userId,row.id))
    return fail('AI_STATE_CHANGED');
   const shown=loanTermsAnswerFromStage(stored.staged,recordedFrame,row.expected,row.request.body.text);
   if(!shown||!isDeepStrictEqual(stored.reply.answer,{...shown.answer,generation:scope.generation,
    revision:row.expected.dataRevision,computedAt:row.input.now})||!isDeepStrictEqual(stored.reply.result,
     {version:recognitionCheckpointVersion,status:shown.kind==='complete'?'ok':'planless',planDigest:stored.staged.planDigest,
       replayed:false,asOfRevision:row.expected.dataRevision,historical:false,understandingCalls:0}))return fail('AI_STATE_CHANGED');
   if(shown.kind==='open')termsOpen=shown.pending;
   await guardGlobal(db,row.expected,row.input.global);
   const cycle=await analyzerCycle(db,userId);
   if(!cycle||cycle.anchorExact!==recordedBasis.anchorAt||cycle.startExact!==recordedBasis.periodStart)return fail('AI_STATE_CHANGED');
  }
  // The recurring view never participates in ordinary transcript reads,
  // generalized history, or later graph links. The direct exact fixture is
  // required, even for an authenticated checkpoint.
  const hasRecurring=stored.staged.outcomes.some(o=>o.nodes?.some(n=>n.id==='historical-recurring'))||
   !!stored.staged.execution?.outputs.some(root=>root.outputs.some(o=>o.fact.quality!=='unavailable'&&
    o.fact.provenance.locator==='ledger.recurring_history_observed/1'));
  if(hasRecurring!==Object.hasOwn(row.expected,'recurringHistoryAdapter'))return fail('AI_STATE_CHANGED');
  let recurringAnswer:Answer|undefined;
  if(hasRecurring){
   const m=await import('./analyzer-recognition-recurring-history-publication.ts');
   if(!matchesRecognitionExpenseLoanFixture(recurringFixture,scope,row.id,recordedSourceDigest)||
    !m.validSyntheticRecurringExpected(row.expected)||!deps.length||checked.calls.length||checked.route||stored.ledgerWindows||
    Object.keys(stored).length!==2||stored.reply.result.historical||stored.reply.result.understandingCalls!==0||
    stored.reply.result.status!=='partial'||recordedBasis.certificate!==recognitionDigest(null)||
    !await recognitionHasNoCommercialRows(db,userId,row.id))return fail('AI_STATE_CHANGED');
   await guardGlobal(db,row.expected,row.input.global);
   const cycle=await analyzerCycle(db,userId);
   if(!cycle||cycle.anchorExact!==recordedBasis.anchorAt||cycle.startExact!==recordedBasis.periodStart)return fail('AI_STATE_CHANGED');
   const now=(await db.query<{now:Date}>('SELECT clock_timestamp() AS now')).rows[0]?.now;
   const recorded=Date.parse(row.input.now);
   if(!now||!m.recurringHistoryWithinReplayWindow(recorded,+now))return fail('AI_STATE_CHANGED');
   const recurring=await import('./analyzer-recognition-recurring-history.ts');
   const b=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
   const refreshed=issueRecognitionCatalogSource(recordedFrame,row.request.body.text,await yandexCatalogWithNameEvidence(db,userId),b);
   if(refreshed.status!=='issued')return fail('AI_STATE_CHANGED');
   try{
    const grant=recurring.bindHistoricalRecurringGrant(refreshed.source,recordedBasis,b);
    const inverse=grant&&m.historicalRecurringDisplay(stored.staged,grant);
    if(!grant||!inverse||!await recurring.verifiesCurrentHistoricalRecurringOrigins(db,grant,deps,[...statementFiles].sort(),inverse.lineageDigest,b)||
     !isDeepStrictEqual(stored.reply.answer,{...inverse.answer,text:m.recurringHistoryPlaceholder,generation:scope.generation,
      revision:row.expected.dataRevision,computedAt:row.input.now}))return fail('AI_STATE_CHANGED');
    recurringAnswer={...stored.reply.answer,text:inverse.answer.text};
   }finally{retireRecognitionExtractionSource(refreshed.source);}
  }
  const hasCategory=stored.staged.outcomes.some(o=>o.nodes?.some(n=>n.id==='ledger-expense-category'||n.id==='ledger-category-children'||n.id==='ledger-category-origin'||n.id==='ledger-operation-dates'||n.id==='ledger-refund-origin'))||
    !!stored.staged.execution?.outputs.some(r=>r.outputs.some(o=>o.fact.quality!=='unavailable'&&(o.fact.provenance.locator==='ledger.expense_category_observation/1'||o.fact.provenance.locator==='ledger.expense_category_observation/2'||o.fact.provenance.locator==='ledger.expense_subcategory_observation/1'||o.fact.provenance.locator==='ledger.expense_subcategory_breakdown/1'||o.fact.provenance.locator==='ledger_subject.category_children/1'||o.fact.provenance.locator==='ledger_subject.category_origin/1'||o.fact.provenance.locator==='ledger_subject.operation_dates/1'||o.fact.provenance.locator==='ledger_subject.refund_origin/1')));
  if(hasCategory!==Object.hasOwn(row.expected,'expenseCategoryAdapter'))return fail('AI_STATE_CHANGED');
  if(hasCategory){
   if(!matchesRecognitionExpenseLoanFixture(categoryFixture,scope,row.id,recordedSourceDigest)||checked.calls.length||
    stored.ledgerWindows||Object.keys(stored).length!==2||stored.reply.result.historical||stored.reply.result.understandingCalls!==0||
    stored.reply.result.status!==stored.staged.execution?.status||recordedBasis.certificate!==recognitionDigest(null)||
    !await recognitionHasNoCommercialRows(db,userId,row.id))return fail('AI_STATE_CHANGED');
   await guardGlobal(db,row.expected,row.input.global);
   const cycle=await analyzerCycle(db,userId);
   if(!cycle||cycle.anchorExact!==recordedBasis.anchorAt||cycle.startExact!==recordedBasis.periodStart)return fail('AI_STATE_CHANGED');
   const m=await import('./analyzer-recognition-expense-category-publication.ts');
   const b=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
   const refreshed=issueRecognitionCatalogSource(recordedFrame,row.request.body.text,await yandexCatalogWithNameEvidence(db,userId),b);
   if(refreshed.status!=='issued')return fail('AI_STATE_CHANGED');
   try{
    const exact=m.bindRecognitionExpenseCategoryGrant(refreshed.source,recordedBasis,b);
    const inverse=exact&&m.recognitionExpenseCategoryAnswer(stored.staged,exact);
    if(!exact||!await m.activeRecognitionExpenseCategory(db,userId,exact,stored.staged,recordedBasis)||!inverse||
     !m.verifiesRecognitionExpenseCategoryDependencies(stored.staged,deps,[...statementFiles].sort(),recordedBasis)||
     !isDeepStrictEqual(stored.reply.answer,{...inverse,generation:scope.generation,revision:row.expected.dataRevision,computedAt:row.input.now}))
     return fail('AI_STATE_CHANGED');
   }finally{retireRecognitionExtractionSource(refreshed.source);}
  }
  const hasAmount=stored.staged.outcomes.some(o=>o.nodes?.some(n=>n.id==='ledger-purchase-amount'))||
   !!stored.staged.execution?.outputs.some(r=>r.outputs.some(o=>o.fact.quality!=='unavailable'&&o.fact.provenance.locator==='ledger.operation_amount_display/1'));
  if(hasAmount!==Object.hasOwn(row.expected,'purchaseAmountAdapter'))return fail('AI_STATE_CHANGED');
  if(hasAmount){
   if(!matchesRecognitionExpenseLoanFixture(amountFixture,scope,row.id,recordedSourceDigest)||checked.calls.length||
    recordedBasis.certificate!==recognitionDigest(null)||recordedBasis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(recordedBasis))
    return fail('AI_STATE_CHANGED');
   const {purchaseAmountAnswer,verifiesPurchaseAmountDependencies}=await import('./analyzer-recognition-purchase-amount-display.ts');
   const inverse=purchaseAmountAnswer(stored.staged);
   if(!verifiesPurchaseAmountDependencies(stored.staged,deps,statementFiles,stored.ledgerWindows,recordedBasisDigest,
    row.expected.dataRevision,row.expected.accessRevision)||!await recognitionExpenseLoanHasNoCommercialRows(db,userId,row.id))return fail('AI_STATE_CHANGED');
   if(!inverse||!isDeepStrictEqual(stored.reply.answer,{...inverse,generation:scope.generation,revision:row.expected.dataRevision,computedAt:row.input.now}))
    return fail('AI_STATE_CHANGED');
   await guardGlobal(db,row.expected,row.input.global);
   const cycle=await analyzerCycle(db,userId);
   if(!cycle||cycle.anchorExact!==recordedBasis.anchorAt||cycle.startExact!==recordedBasis.periodStart)return fail('AI_STATE_CHANGED');
  }
  const requiresExpense=Object.hasOwn(row.expected,'expenseLoanFixture');
  if(requiresExpense!==Object.hasOwn(stored,'expenseLoanFixture')||
    !requiresExpense&&hasRecognitionHiddenExpensePercentage(stored.staged))return fail('AI_STATE_CHANGED');
  let authorizedExpense=false;
  if(requiresExpense){
   if(row.expected.expenseLoanFixture!==recognitionExpenseFixtureVersion(expenseFixture)||marked.status!=='not_view'||savedEdit||
    recordedBasis.certificate!==recognitionDigest(null)||recordedBasis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(recordedBasis)||
    checked.calls.length||Object.keys(stored).length!==4||Object.keys(checked).length!==4||Object.keys(authenticated).length!==2||
    stored.expenseLoanFixture?.version!==row.expected.expenseLoanFixture||!exactSavedViewQuota(stored.reply.quota)||
    !matchesRecognitionExpenseLoanFixture(expenseFixture,scope,row.id,recordedSourceDigest)||
    !await recognitionExpenseLoanHasNoCommercialRows(db,userId,row.id))return fail('AI_STATE_CHANGED');
   await guardGlobal(db,row.expected,row.input.global);
   const cycle=await analyzerCycle(db,userId);
   if(!cycle||cycle.anchorExact!==recordedBasis.anchorAt||cycle.startExact!==recordedBasis.periodStart)return fail('AI_STATE_CHANGED');
   const expense=await import('./analyzer-recognition-expense-loan-window.ts');
   const inverse=expense.recognitionExpenseLoanAnswer(stored.staged,stored.expenseLoanFixture!.version);
   if(!inverse||!isDeepStrictEqual(stored.reply.answer,{...inverse,generation:scope.generation,
    revision:row.expected.dataRevision,computedAt:row.input.now})||!isDeepStrictEqual(stored.reply.result,
     {version:recognitionCheckpointVersion,status:'ok',planDigest:stored.staged.planDigest,replayed:false,
      asOfRevision:row.expected.dataRevision,historical:false,understandingCalls:0}))return fail('AI_STATE_CHANGED');
   try{
    authorizedExpense=await expense.verifiesRecognitionExpenseLoanHiddenWindow(db,
     {ownerId:userId,generation:scope.generation,timezone:row.expected.timezone,asOf:row.input.now,dataRevision:row.expected.dataRevision},
     stored.staged,recordedFrame,stored.expenseLoanFixture!,stored.ledgerWindows,deps,statementFiles,calendarTrust,
     recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
   }catch(error){if(error instanceof RecognitionWorkLimit)return fail('AI_STATE_CHANGED');throw error;}
   if(!authorizedExpense)return fail('AI_STATE_CHANGED');
  }
  const requiredWindows=requiresExpense?null:requiredRecognitionLedgerWindows(stored.staged.execution);
  const statementSet=new Set(statementFiles);
  const windows=stored.ledgerWindows;
  if(stored.reply.answer.purchaseExtrema&&!(await import('./analyzer-recognition-purchase-extrema.ts')).purchaseExtremaManifestMatches(stored.staged.execution,windows))return fail('AI_STATE_CHANGED');
  if(stored.staged.execution?.outputs.some(row=>row.id.startsWith('joint-purchase-period-comparison-'))&&
    !(await import('./analyzer-recognition-joint-purchases.ts')).purchaseComparisonManifestMatches(stored.staged.execution,windows))return fail('AI_STATE_CHANGED');
  const scopedWindows=windows===undefined||Array.isArray(windows)&&windows.every(m=>m&&Array.isArray(m.fileIds)&&m.fileIds.every((id:unknown)=>typeof id==='string'&&statementSet.has(id)));
  const currentLedgerWindowPolicy=requiresExpense?authorizedExpense:
   scopedWindows&&currentRecognitionDailyCalendar(stored.staged.execution,row.expected.timezone)&&
   await verifiesRecognitionLedgerWindows(db,
   {ownerId:userId,generation:scope.generation,timezone:row.expected.timezone,asOf:row.input.now},requiredWindows,windows,calendarTrust);
  if(isRecognitionCertifiedCivilComparisonExecution(stored.staged.execution)){
   const m=await import('./analyzer-recognition-matched-month.ts');
   const body=m.certifiedCivilComparisonBody(stored.staged.execution,recordedBasis,row.request.body.text);
   const answer=m.recognitionCertifiedCivilComparisonAnswer(stored.staged.execution,recordedBasis,row.request.body.text);
   const fact=stored.staged.execution?.outputs[0]?.outputs[0]?.fact;
   if(!body||!answer||body.explicit&&(!explicitRelativeCivilEnabled||deterministic||recordedBasis.certificate!==recognitionDigest(null)||
      !m.verifiesExplicitRelativeCivilStaging(stored.staged,recordedBasis,row.request.body.text))||
    !currentLedgerWindowPolicy||checked.calls.length||checked.route||stored.reply.result.understandingCalls!==0||
    (body.kind==='exact'?(fact?.quality!=='exact'||fact.provenance.dependencyDigest!==recognitionDigest(deps)||
     fact.provenance.fileDigest!==recognitionDigest([...statementFiles].sort())):hasDependencies)||
    !isDeepStrictEqual(stored.reply.answer,{...answer,generation:scope.generation,revision:row.expected.dataRevision,computedAt:row.input.now}))
     return fail('AI_STATE_CHANGED');
  }
  const quarterPublication=stored.staged.execution?.outputs.some(root=>root.id==='quarter-coverage-ledger');
  if(quarterPublication){
   const q=await import('./analyzer-recognition-quarter-coverage.ts'),view=q.quarterCoverageAnswer(stored.staged.execution);
   if(!view||!currentLedgerWindowPolicy||checked.calls.length||checked.route||stored.reply.result.understandingCalls!==0||
      !q.validatesQuarterCoveragePublication(stored.staged,recordedBasis,row.request.body.text,deps,statementFiles)||
      !isDeepStrictEqual(stored.reply.answer,{...view,generation:scope.generation,revision:row.expected.dataRevision,computedAt:row.input.now}))
    return fail('AI_STATE_CHANGED');
  }
  const refreshed=hasLedgerRefresh(stored.staged);
  if(refreshed){
   const answer=recognitionLedgerRefreshAnswer(stored.staged.execution);
   if(!answer||!currentLedgerWindowPolicy||checked.calls.length||checked.route||stored.reply.result.understandingCalls!==0||
    stored.reply.result.status!==stored.staged.execution?.status||!ledgerRefreshSourceSpans(row.request.body.text)||
    !ledgerRefreshParentPin(recordedBasis)||
    !isDeepStrictEqual(stored.reply.answer,{...answer,generation:scope.generation,revision:row.expected.dataRevision,computedAt:row.input.now}))
    return fail('AI_STATE_CHANGED');
  }
  if(stored.staged.execution?.outputs.some(root=>root.id.startsWith('daily-mean-comparison-'))){
   const {recognitionDailyComparisonAnswer,verifiesRecognitionDailyComparisonStaging}=await import('./analyzer-recognition-ledger-daily-comparison.ts');
   const expected=recognitionDailyComparisonAnswer(stored.staged.execution);
   if(!expected||!verifiesRecognitionDailyComparisonStaging(stored.staged)||deterministic||!currentLedgerWindowPolicy||
    checked.calls.length||checked.route||stored.reply.result.understandingCalls!==0||stored.reply.result.status!==stored.staged.execution.status||
    recordedBasis.certificate!==recognitionDigest(null)||recordedBasis.checkpointHead!==null||recordedBasis.checkpointMac!==null||
    !recognitionHasUnfilteredLedgerScope(recordedBasis)||
    !isDeepStrictEqual(stored.reply.answer,{...expected,generation:scope.generation,revision:row.expected.dataRevision,computedAt:row.input.now}))
     return fail('AI_STATE_CHANGED');
  }
  const scopedMulti=stored.staged.execution?.outputs.find(root=>root.id.startsWith('shared-ledger-period-')||root.id.startsWith('joint-purchase-period-')||root.id.startsWith('weekpart-ledger-'));
  if(scopedMulti){
   const expected=scopedMulti.id.startsWith('weekpart-ledger-')?
    (await import('./analyzer-recognition-weekpart.ts')).recognitionWeekpartAnswer(stored.staged.execution,row.expected.timezone):
    scopedMulti.id.startsWith('shared-ledger-period-')?
    (await import('./analyzer-recognition-shared-ledger-period.ts')).recognitionSharedLedgerPeriodAnswer(stored.staged.execution):
    (await import('./analyzer-recognition-joint-purchases.ts')).recognitionJointPurchasePeriodAnswer(stored.staged.execution);
   if(!expected||!currentLedgerWindowPolicy||checked.calls.length||stored.reply.result.understandingCalls!==0||
      recordedBasis.checkpointHead!==null||recordedBasis.checkpointMac!==null||!recognitionHasUnfilteredLedgerScope(recordedBasis)||
      !isDeepStrictEqual(stored.reply.answer,{...expected,generation:scope.generation,revision:row.expected.dataRevision,computedAt:row.input.now}))
    return fail('AI_STATE_CHANGED');
  }
  if(row.expected.clarificationFreshCalculator){
   const b=recognitionWorkBudget(performance.now()+2000,()=>performance.now());
   const {bindRecognitionFreshAfterClarification}=await import('./analyzer-recognition-calculator-binding.ts');
   const exact=issueRecognitionCatalogSource(recordedFrame,row.request.body.text,await yandexCatalogWithNameEvidence(db,userId),b);
   if(exact.status!=='issued')return fail('AI_STATE_CHANGED');
   try{
    const proof=bindRecognitionFreshAfterClarification(exact.source,recordedBasis,b);
    if(proof.status!=='proven'||checked.calls.length||checked.route||hasDependencies||stored.reply.result.understandingCalls!==0||stored.reply.result.status!=='ok'||
     !stored.staged.planDigest||stored.staged.execution?.status!=='ok'||stored.reply.answer.mode!=='deterministic'||
     !isDeepStrictEqual(stored.staged.outcomes,[{id:'request',status:'semantic_ready',nodes:[proof.node]}])||stored.reply.answer.calculation?.kind!==proof.node.operation)return fail('AI_STATE_CHANGED');
    const {invokeRecognitionCalculatorDisplay}=await import('./analyzer-recognition-calculators.ts');
    const {recognitionExecutionKey}=await import('./analyzer-recognition-catalogue.ts');
    const value=invokeRecognitionCalculatorDisplay(recognitionExecutionKey(proof.node),proof.node.variant!,proof.node.parameters!,b);
    if(!isDeepStrictEqual(stored.reply.answer.calculation,value.result))return fail('AI_STATE_CHANGED');
   }finally{retireRecognitionExtractionSource(exact.source);}
  }
  const verified={checkpoint:authenticated.checkpoint,stored,recordedBasisDigest,recordedSourceDigest,
   recordedSourceLength:row.request.body.text.length,recordedBasis,expected:row.expected,currentLedgerWindowPolicy,sectionReportLabel,recurringAnswer,
   recordedAt:row.input.now,inputGlobal:row.input.global,hasDependencies,
   transactionDependencyDigest:recognitionDigest(deps),statementDependencyDigest:recognitionDigest([...statementFiles].sort()),callState:checked.calls[0]?.state,
   currentPeriodComparisonPolicy:hasCurrentRecognitionPeriodComparisonPolicy(stored.staged.execution)} as const;
  if(markedGoal)goalAdviceTexts.set(verified,{frame:recordedFrame,text:row.request.body.text});
  if(quarterPublication)quarterSources.set(verified,{text:row.request.body.text,frame:recordedFrame});
  if(protectedView.status==='protected_view')protectedLedgerSources.set(verified,{receipt:protectedView.receipt,text:row.request.body.text});
  if(supportsCategoryHistory&&(!deterministic||applicationComparison())&&!checked.calls.length&&!checked.route&&stored.reply.result.status==='ok'&&
    stored.reply.answer.categoryGroups?.metric==='expenses'&&stored.staged.execution?.outputs.length===1&&currentLedgerWindowPolicy)
   categoryMonthSources.set(verified,{text:row.request.body.text,frame:recordedFrame});
  if(refreshed)ledgerRefreshRows.add(verified);
  if(marked.status==='marked_view')(marked.receipt.view===recognitionLoanScheduleView?loanSources:
   isRecognitionResultExplanationView(marked.receipt.view)?resultExplanationSources:cashSources)
   .set(verified,{receipt:marked.receipt,text:row.request.body.text});
  if(isGoalConfirmationProtocol(row.expected.clarificationProtocol)||isGoalConfirmationProtocol(stored.staged.outcomes[0]?.pendingClarification?.version))
   netTexts.set(verified,{frame:recordedFrame,text:row.request.body.text});
  if(row.expected.clarificationProtocol===loanRateCadenceClarificationVersion||
   (Array.isArray(stored.staged.outcomes)&&stored.staged.outcomes.length===1&&
    stored.staged.outcomes[0]?.pendingClarification?.version===loanRateCadenceClarificationVersion))
   cadenceTexts.set(verified,{frame:recordedFrame,text:row.request.body.text});
  if(choice){
   if(isOwnedChoiceQuestion(choice))ownedChoiceParents.set(verified,{question:choice,draft:choice.draft,digest:recognitionDigest(choice),
    basis:recordedBasis,text:row.request.body.text,checkpoint:authenticated.checkpoint});
   else ownedChoiceChildren.set(verified,{record:choice,text:row.request.body.text,
    proof:{transactions:deps,statementFiles:[...statementFiles].sort(),...(stored.ledgerWindows?{windows:stored.ledgerWindows}:{})}});
  }
  if(termsOpen)loanTermsParents.set(verified,{gap:termsOpen,digest:recognitionDigest(termsOpen),basis:recordedBasis,
    text:row.request.body.text,checkpoint:authenticated.checkpoint});
  if(stored.reply.answer.calculation?.kind==='savings_goal'||stored.reply.answer.calculation?.kind==='goal_term'||stored.staged.outcomes[0]?.pendingClarification?.version===savingsHorizonClarificationVersion||
   stored.staged.outcomes[0]?.pendingClarification?.version===goalRateClarificationVersion)
   contributionSources.set(verified,{frame:recordedFrame,text:row.request.body.text});
  if(savedEdit)editSources.set(verified,{receipt:savedEdit,text:row.request.body.text});
  if(stored.reply.answer.calculation?.kind==='loan'&&stored.staged.execution?.status==='ok')
   nativeLoanExplanationSources.set(verified,{frame:recordedFrame,text:row.request.body.text});
  if(depositEditEnabled&&!row.expected.depositEdit&&stored.reply.answer.calculation?.kind==='deposit'&&recordedBasis.checkpointHead===null)
   depositSources.set(verified,row.request.body.text);
  if(percentageEditEnabled&&stored.reply.answer.calculation?.kind==='percentage'&&
    (!row.expected.depositEdit&&recordedBasis.checkpointHead===null||row.expected.depositEdit===recognitionPercentageEditVersion))
   percentageSources.set(verified,row.request.body.text);
  if(!row.expected.sectionChainEdit&&!row.expected.sectionChainRestore&&stored.reply.answer.report?.version==='cashneuro-report/1'){
   const deposit=stagedSectionDeposit(stored.staged);
   if(deposit&&unspecifiedArchivedSectionDeposit(row.request.body.text)){
    if(!cadenceInvariantDepositRate(deposit['deposit.annualRate']))return fail('AI_STATE_CHANGED');
    zeroRateOnlyRoots.add(verified);
   }
  }
  authenticatedPublicationHandles.add(verified);
  return verified;
 };
 // Shared, pure receipt interpretation. It authenticates no storage and
 // issues no witness: callers must have re-read the authenticated publication
 // and scoped dependencies in their own current transaction. Both showing
 // old text and reusing a recipe require the same exact visible ledger root.
 const ownedLedgerTotalCurrent=(prior:Awaited<ReturnType<typeof readRawPublication>>)=>{
  const record=ownedChoiceChildren.get(prior)?.record;
  return protectedLedgerViewsEnabled&&ownedChoiceEnabled&&verifiedOwnedChoiceChildren.has(prior)&&
   record?.version===ownedChoiceResolutionReceiptVersion&&record.choiceVersion===recognitionLedgerOutputChoice&&record.selection==='total';
 };
 const ledgerRecipeFromPublication=(prior:Awaited<ReturnType<typeof readPublication>>,allowOwnedLedgerTotal=false):RecognitionLedgerHead|null=>{
  if(prior.expected.ownedChoiceVersion&&(!allowOwnedLedgerTotal||!ownedLedgerTotalCurrent(prior))||
   prior.expected.purchaseAmountAdapter||prior.expected.expenseCategoryAdapter||prior.expected.recurringHistoryAdapter)return null;
  const {staged,reply}=prior.stored;
  const execution=staged.execution;
  const status=execution?.status;
  if((status!=='ok'&&status!=='partial')||status==='ok'&&!prior.currentLedgerWindowPolicy||
   reply.result.status!==status||!staged.planDigest||staged.outcomes.length!==1||
   !execution||execution.outputs.length!==1||execution.nodeStates.length!==1)return null;
  const [branch]=staged.outcomes,[root]=execution.outputs,[nodeState]=execution.nodeStates;
  const node=branch?.nodes?.length===1?branch.nodes[0]:undefined;
  const selected=root?.outputs.length===1?root.outputs[0]:undefined;
  const fact=selected?.fact;
  if(branch?.status!=='semantic_ready'||!node||node.action!=='compute'||node.subject!=='report'||node.operation!=='sum'||
   node.proof!=='true'||node.visible!==true||node.internal||node.blocked||node.variant||
   !isDeepStrictEqual(node.requestedOutputs,['report.total'])||root?.status!==status||root.id!==node.id||
   !isDeepStrictEqual(nodeState,[node.id,status])||selected?.key!=='report.total'||!fact||
   (fact.quality!=='exact'&&fact.quality!=='partial')||fact.quality!==(status==='ok'?'exact':'partial')||
   fact.type!=='money'||fact.role!=='money'||fact.producer!==node.id||fact.output!=='report.total'||
   fact.basisDigest!==prior.recordedBasisDigest)return null;
  const p=fact.provenance,metric=p.metric,period=p.period,rows=readRecognitionLedgerRows(node.conditions?.rows);
  if(!rows||rows.bank!==p.bankId||!isDeepStrictEqual(rows.period,period)||Object.keys(node.conditions??{}).length!==1||
   fact.referenceEligible!==(status==='ok'&&!rows.bank))return null;
  if(!isRecognitionLedgerSumMetric(metric)||!period||typeof period!=='object'||Array.isArray(period)||
   typeof period.start!=='string'||typeof period.end!=='string'||period.start>=period.end||
   p.source!=='workspace_ledger'||p.scope!=='known_workspace_accounts'||p.flow!=='period_total'||p.unit!=='RUB'||
   p.owner!=='ledger'||p.basisDigest!==prior.recordedBasisDigest||p.planDigest!==staged.planDigest||
   p.registryHash!==recognitionWire.registryHash||p.stepId!==node.id||
   p.dataRevision!==prior.expected.dataRevision||p.accessRevision!==prior.expected.accessRevision||
   p.dependencyDigest!==prior.transactionDependencyDigest||
   !isDeepStrictEqual(node.parameters,{'analysis.metric':metric}))return null;
  const coverage=p.coverage;
  if(!coverage||typeof coverage!=='object'||Array.isArray(coverage)||coverage.from!==period.start||
   (status==='ok'?coverage.status!=='reconciled':coverage.status!=='partial'&&coverage.status!=='unverified'))return null;
  try{
   dateFact({precision:'day',date:period.start});dateFact({precision:'day',date:period.end});
   if(coverage.through!==new Date(Date.parse(period.end)-86_400_000).toISOString().slice(0,10))return null;
  }catch{return null;}
  return Object.freeze({metric,period:Object.freeze({start:period.start,end:period.end}),...(rows.bank?{bankId:rows.bank}:{})});
 };
 const ledgerMerchantRegroupRecipeFromPublication=(prior:Awaited<ReturnType<typeof readRawPublication>>,basis:JsonObject):RecognitionLedgerHead|null=>{
  if(prior.callState||prior.stored.reply.result.understandingCalls!==0||prior.stored.reply.answer.mode!=='deterministic'||
   !prior.currentLedgerWindowPolicy||ledgerRefreshRows.has(prior)||!ledgerMerchantRegroupKeepsBasis(prior.recordedBasis,basis)||
   prior.checkpoint.head!==basis.checkpointHead||prior.checkpoint.mac!==basis.checkpointMac)return null;
  const recipe=ledgerRecipeFromPublication(prior,true);
  if(!recipe){
   // Non-deterministic publication here is the explicitly mounted,
   // certificate-free Recognition HTTP test path, not the ordinary analyzer.
   if(deterministic||prior.recordedBasis.checkpointHead!==null||prior.recordedBasis.checkpointMac!==null)return null;
   return ledgerCategoryRegroupParent(prior.stored.staged,prior.stored.reply.answer,prior.stored.reply.result.status,{
    basisDigest:prior.recordedBasisDigest,generation:scope.generation,dataRevision:prior.expected.dataRevision,
    accessRevision:prior.expected.accessRevision,computedAt:prior.recordedAt,registryHash:recognitionWire.registryHash,
    transactionsDigest:prior.transactionDependencyDigest,statementFilesDigest:prior.statementDependencyDigest});
  }
  if(recipe.bankId||recipe.metric!=='income'&&recipe.metric!=='expenses')return null;
  const fact=prior.stored.staged.execution?.outputs[0]?.outputs[0]?.fact;
  if(!fact||fact.quality==='unavailable')return null;
  const analysis=fact.provenance.totalAnalysis,coverage=fact.provenance.coverage;
  if(!analysis||typeof analysis!=='object'||Array.isArray(analysis)||analysis.statistic!=='sum'||analysis.unit!=='money'||
   analysis.sum!==fact.value||!coverage||typeof coverage!=='object'||Array.isArray(coverage))return null;
  const population=ledgerMerchantPopulation(fact.quality,coverage.status,fact.value,analysis.count);
  return population?Object.freeze({...recipe,merchantRegroup:Object.freeze({partitionDigest:population,
   transactionsDigest:prior.transactionDependencyDigest,statementFilesDigest:prior.statementDependencyDigest})}):null;
 };
 const groupedPeriodRecipeFromPublication=(prior:Awaited<ReturnType<typeof readRawPublication>>,basis:JsonObject):RecognitionLedgerHead|null=>{
  if(deterministic||!groupedPeriodEditEnabled||prior.callState||prior.stored.reply.result.understandingCalls!==0||
   prior.stored.reply.result.status!=='ok'||!prior.currentLedgerWindowPolicy||!prior.currentPeriodComparisonPolicy||
   prior.recordedBasis.checkpointHead!==null||prior.recordedBasis.checkpointMac!==null||
   prior.recordedBasis.certificate!==recognitionDigest(null)||
   !ledgerMerchantRegroupKeepsBasis(prior.recordedBasis,basis)||
   prior.checkpoint.head!==basis.checkpointHead||prior.checkpoint.mac!==basis.checkpointMac||
   isRecognitionGroupedPeriodEdit(prior.stored.staged))return null;
  const {staged,reply}=prior.stored,dim=staged.outcomes[0]?.nodes?.[0]?.parameters?.['analysis.grouping'];
  if(dim!=='category'&&dim!=='merchant')return null;
  const checked=verifiedStandaloneLedgerGroupParent(staged,reply.answer,reply.result.status,{
   basisDigest:prior.recordedBasisDigest,generation:scope.generation,dataRevision:prior.expected.dataRevision,
   accessRevision:prior.expected.accessRevision,computedAt:prior.recordedAt,registryHash:recognitionWire.registryHash,
   transactionsDigest:prior.transactionDependencyDigest,statementFilesDigest:prior.statementDependencyDigest},dim);
  return checked?Object.freeze({metric:checked.metric,period:checked.period,groupedDimension:dim}):null;
 };
 const ledgerRefreshRecipeFromPublication=(prior:Awaited<ReturnType<typeof readPublication>>,basis:JsonObject):RecognitionLedgerHead|null=>{
  if(prior.callState||prior.stored.reply.result.understandingCalls!==0||
   prior.stored.reply.answer.mode!=='deterministic'||!prior.currentLedgerWindowPolicy||
   !ledgerRefreshSameReadBasis(prior.recordedBasis,basis))return null;
  if(ledgerRefreshRows.has(prior)&&(!ledgerRefreshDepths.has(prior)||ledgerRefreshDepths.get(prior)!>=ledgerRefreshDepthLimit))return null;
  return ledgerRecipeFromPublication(prior);
 };
 /** Interpret exactly one already authenticated planless question. Returned
  * data are only a target to be re-reserved in the current authorization
  * transaction, never a capability that the caller can execute alone. */
 const calculatorGapFromPublication=(prior:Awaited<ReturnType<typeof readPublication>>)=>{
  const {staged,reply}=prior.stored;
  const branch=staged.outcomes.length===1?staged.outcomes[0]:undefined;
  const pending=branch?.pendingClarification;
  if(pending?.version===loanTermsGapVersion||pending?.version===loanTwoConfirmationsVersion)return null;
  if(!pending||prior.callState||prior.hasDependencies||branch?.status!=='clarify'||branch.nodes?.length||
   staged.execution!==null||staged.planDigest!==null||reply.result.status!=='planless'||reply.result.understandingCalls!==0||
   reply.answer.mode!=='clarification'||reply.answer.notice?.kind!=='clarification'||
   !isDeepStrictEqual(pending.frame,{requestId:prior.checkpoint.head,sourceDigest:prior.recordedSourceDigest,basisDigest:prior.recordedBasisDigest}))
   return null;
  if(!isStrictCalculatorProtocol(pending.version)&&pending.version!=='cashneuro-recognition-scalar-gap/1')return fail('AI_STATE_CHANGED');
  return {pending,digest:recognitionDigest(pending),checkpoint:prior.checkpoint,originalLength:prior.recordedSourceLength,originalBasis:prior.recordedBasis};
 };
 const readAtCheckpoint=async(db:PoolClient,checkpoint:RecognitionCheckpoint,forNewRequest:boolean,raw:boolean):Promise<Awaited<ReturnType<typeof readRawPublication>>|null>=>{
  const head=(await db.query(`SELECT *,anchor_at::text AS "anchorExact",period_start::text AS "periodExact"
   FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2`,[userId,checkpoint.head])).rows[0];
  if(!head)return null;
  // The already loaded active row is enough to tell a new request to
  // start a new chat. It does not disclose or authenticate a result.
  if(forNewRequest&&head.chat_id===scope.chatId&&head.chat_epoch===scope.chatEpoch&&head.generation===scope.generation&&
   head.state==='completed'&&head.request?.body?.id===checkpoint.head&&head.request.recognition?.publication===recognitionCheckpointVersion&&
   (head.expected?.recurringHistoryAdapter===recurringHistoryAdapterVersion||head.expected?.expenseCategoryAdapter===expenseCategoryAdapterVersion||head.expected?.purchaseAmountAdapter===purchaseAmountAdapterVersion||isRecognitionExpenseCalculationVersion(head.expected?.expenseLoanFixture)||
    head.expected?.plannedObligationView===recognitionPlannedObligationIntent&&head.reply?.answer?.text===recognitionPlannedObligationPlaceholder))
   return fail('AI_CHAT_PROTOCOL_CHANGED');
  const result=raw?await readRawPublication(db,head):await readPublication(db,head);
  return isDeepStrictEqual(result.checkpoint,checkpoint)?result:null;
 };


 // The externally callable reader always applies replay policy. A raw opening is
 // private to the strictly bounded operand interpreter below.
 const readPublicationHead=async(db:PoolClient,checkpoint:RecognitionCheckpoint,forNewRequest=false):Promise<Awaited<ReturnType<typeof readPublication>>|null>=>{
  const result=await readAtCheckpoint(db,checkpoint,forNewRequest,false);
  // A subtraction descendant cannot be a new scope if either a typed parent
  // or its original literal-base ancestor can no longer be reopened.
  if(result?.expected.depositEdit===recognitionPercentageHistoryVersion&&!await exactNativeEditPredecessorLive(db,result))return null;
  return result;
 };
 /** Internal selection only. An authenticated C10 digest or invalidation closure alone is not
  * the observed population. Re-run the exact same native C09 scan under the current, locked
  * owner/chat/session/archive and compare every signed witness before handing out row IDs. */
 const readApplicationOperationSelection=async(db:PoolClient,pin:RecognitionCheckpoint,authorize:(c:PoolClient)=>Promise<void>)=>{
  const live=()=>deterministic&&isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust);
  if(!live()||!calendarTrust||!isRecognitionCheckpoint(pin))return null;
  const {nextPublicationSessionGuard}=await import('./analyzer-next-session-latch.ts');
  const session=nextPublicationSessionGuard(authorize,userId);
  if(!session)return null;
  await authorize(db);await session(db);
  const scopeRow=(await db.query(`SELECT t.expected FROM finance.assistant_conversation a
   JOIN finance.analyzer_chat c ON c.user_id=a.user_id AND c.id=a.chat_id AND c.epoch=a.chat_epoch
   JOIN finance.analyzer_task_request t ON t.user_id=a.user_id
   JOIN identity.security_state s ON s.user_id=a.user_id
   JOIN finance.workspace w ON w.user_id=a.user_id AND w.generation=a.generation
   JOIN finance.assistant_profile p ON p.user_id=a.user_id
   WHERE a.user_id=nullif(current_setting('app.user_id',true),'') AND a.user_id=$1 AND a.chat_id=$2 AND a.chat_epoch=$3 AND a.generation=$4
    AND a.conversation=$5::jsonb AND (t.chat_id,t.chat_epoch,t.generation)=(a.chat_id,a.chat_epoch,a.generation) AND t.id=$6
    AND t.state='completed' AND t.execution_token IS NULL AND t.execution_until IS NULL
    AND t.expected->>'dataRevision'=w.revision::text AND t.expected->>'accessRevision'=s.epoch::text
    AND t.expected->>'erasureRevision'=c.erasure_revision::text AND t.expected->>'timezone'=p.timezone
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
   FOR SHARE OF a,c,t,s,w,p`,[userId,scope.chatId,scope.chatEpoch,scope.generation,JSON.stringify(pin),pin.head])).rows[0];
  if(!scopeRow||!isApplicationOperationListExpected(scopeRow.expected))return null;
  const prior=await readPublicationHead(db,pin),saved=prior&&ownedChoiceChildren.get(prior);
  if(!prior||!isAuthenticatedRecognitionPublication(prior)||!verifiedOwnedChoiceChildren.has(prior)||!saved||
     saved.record.version!==ownedLedgerStandaloneVersion||!isApplicationOperationListExpected(prior.expected)||
     prior.stored.reply.result.status!=='ok'||prior.stored.reply.result.understandingCalls!==0)return null;
  const {basisDigest,sourceDigest}=saved.record.draft.frame,basis=prior.recordedBasis;
  const cycle=await analyzerCycle(db,userId);
  if(!cycle||cycle.startExact!==basis.periodStart||cycle.anchorExact!==basis.anchorAt||basisDigest!==prior.recordedBasisDigest||
     sourceDigest!==prior.recordedSourceDigest||typeof basis.asOf!=='string')return null;
  await guardGlobal(db,prior.expected,prior.inputGlobal);
  const w={ownerId:userId,generation:scope.generation,timezone:prior.expected.timezone,asOf:basis.asOf};
  const m=await import('./analyzer-recognition-ledger-operation-list.ts'),{readExactRecognitionCalendarWindow}=await import('./analyzer-recognition-ledger-window.ts');
  const out=prior.stored.staged.execution?.outputs[0]?.outputs[0]?.fact;
  if(out?.quality!=='exact')return null;
  const exact=await m.readRecognitionOperationList({basis,within:work=>work(db),readExactLedgerCalendar:(c,r,d,l)=>
   readExactRecognitionCalendarWindow(c,w,r,calendarTrust,d,l)},saved.record.draft.selector,saved.record.draft.accountsDigest,
   live,recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
  if(!exact||!live()||!isDeepStrictEqual(exact.display,out.value)||!isDeepStrictEqual(exact.transactions,saved.proof.transactions)||
     !isDeepStrictEqual(exact.statementFiles,saved.proof.statementFiles)||out.provenance.populationDigest!==exact.populationDigest||
     out.provenance.queryDigest!==exact.queryDigest||out.provenance.coverageManifestDigest!==exact.manifestDigest||
     out.provenance.accountsDigest!==saved.record.draft.accountsDigest||recognitionDigest(exact.selectedOperationIds)!==exact.populationDigest)return null;
  await session(db);return live()?exact.selectedOperationIds:null;
 };
 /** Only the adjacent signed pair behind an actual period edit is a pair of operands.
  * In particular, two unrelated totals, a third edit in a series, grouping,
  * a prior model answer, an equal/overlapping window or changed scope cannot
  * be resolved by scanning farther back in the conversation. */
 const ledgerPeriodPair=async(db:PoolClient,edited:Awaited<ReturnType<typeof readRawPublication>>,basis:JsonObject):
  Promise<import('./analyzer-recognition-read-contract.ts').RecognitionLedgerPeriodPair|null>=>{
  if(!recognitionHasUnfilteredLedgerScope(basis)||!pgRevision(basis.erasureRevision)||
     edited.checkpoint.head!==basis.checkpointHead||edited.checkpoint.mac!==basis.checkpointMac||
     edited.stored.reply.answer.followUp!==true)return null;
  const eligible=(r:typeof edited)=>!r.callState&&r.stored.reply.result.understandingCalls===0&&
   r.stored.reply.answer.mode==='deterministic'&&r.recordedBasis.certificate===recognitionDigest(null)&&
   recognitionHasUnfilteredLedgerScope(r.recordedBasis)&&r.recordedBasis.globalSnapshotDigest===basis.globalSnapshotDigest&&
   ['ownerId','generation','chatId','chatEpoch','dataRevision','accessRevision','globalRevision','erasureRevision','timezone','anchorAt','periodStart']
     .every(k=>r.recordedBasis[k]===basis[k])&&Number.isFinite(Date.parse(r.recordedAt))&&
   typeof basis.asOf==='string'&&Date.parse(r.recordedAt)<=Date.parse(basis.asOf);
  const recent=eligible(edited)&&ledgerRecipeFromPublication(edited);
  const pin={version:recognitionCheckpointVersion,head:edited.recordedBasis.checkpointHead,mac:edited.recordedBasis.checkpointMac};
  if(!hasUnfilteredRecognitionComparisonOperand(recent,edited.stored.staged.outcomes[0]?.nodes?.[0])||
     !isRecognitionCheckpoint(pin)||pin.head===edited.checkpoint.head)return null;
  const initial=await readAtCheckpoint(db,pin,false,true);
  if(!initial||!eligible(initial)||Date.parse(initial.recordedAt)>Date.parse(edited.recordedAt)||
     initial.stored.reply.answer.followUp!==undefined)return null;
  const first=ledgerRecipeFromPublication(initial);
  if(!hasUnfilteredRecognitionComparisonOperand(first,initial.stored.staged.outcomes[0]?.nodes?.[0])||first.metric!==recent.metric)return null;
  const [a,b]=first.period.start<recent.period.start?[first.period,recent.period]:[recent.period,first.period];
  if(a.end>b.start)return null;
  return Object.freeze({metric:recent.metric,periods:Object.freeze([a,b] as const),
   chain:Object.freeze([Object.freeze({...initial.checkpoint}),Object.freeze({...edited.checkpoint})] as const)});
 };
 // Reopen both authenticated recipes for replay/transcript as well as dispatch.
 // Raw reads here are bounded to two rows; only singleton ledger publications
 // surviving the strict recipe validator may be operands, never a comparison.
 const quarterPredecessorsLive=async(db:PoolClient,child:Awaited<ReturnType<typeof readRawPublication>>)=>{
  const q=await import('./analyzer-recognition-quarter-coverage.ts');
  const {quarterScopeDepthLimit}=await import('./analyzer-recognition-quarter-scope.ts');
  const root=quarterSources.get(child);
  if(!root)return false;
  const first=q.quarterCoverageParentPin(child.recordedBasis);
  if(!first)return child.recordedBasis.checkpointHead===null&&child.recordedBasis.checkpointMac===null;
  const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
  const catalog=await yandexCatalogWithNameEvidence(db,userId);
  let current=child;
  const seen=new Set<string>();
  for(let i=0;i<quarterScopeDepthLimit;i++){
   budget.tick();
   const pin=q.quarterCoverageParentPin(current.recordedBasis),source=quarterSources.get(current);
   if(!pin||!source||pin.head===current.checkpoint.head||seen.has(pin.head))return false;
   seen.add(pin.head);
   const parent=await readAtCheckpoint(db,pin,false,true);
   const recipe=parent&&quarterSources.has(parent)&&q.inspectQuarterCoverageExecution(parent.stored.staged.execution)?.recipe;
   if(!parent||!recipe||!parent.currentLedgerWindowPolicy||parent.callState||parent.stored.reply.result.understandingCalls!==0||
    !q.sameQuarterReadBasis(parent.recordedBasis,current.recordedBasis))return false;
   const rebound=issueRecognitionCatalogSource(source.frame,source.text,catalog,budget);
   if(rebound.status!=='issued')return false;
   try{
    if(!q.quarterScopeReplyFromCurrentParent(current.stored.staged,rebound.source,current.recordedBasis,recipe,budget))return false;
   }finally{retireRecognitionExtractionSource(rebound.source);}
   if(recipe.depth===0)return parent.recordedBasis.checkpointHead===null&&parent.recordedBasis.checkpointMac===null;
   current=parent;
  }
  return false;
 };
 const verifyLedgerRefreshParents=async(db:PoolClient,child:Awaited<ReturnType<typeof readRawPublication>>)=>{
  const checked=new Set<string>();let current=child;
  for(let n=1;n<=ledgerRefreshDepthLimit;n++){
   const pin=ledgerRefreshParentPin(current.recordedBasis);
   if(!pin||pin.head===current.checkpoint.head||checked.has(pin.head))return null;
   checked.add(pin.head);
   const parent=await readAtCheckpoint(db,pin,false,true);
   if(!parent||parent.callState||parent.stored.reply.result.understandingCalls!==0||
    parent.stored.reply.answer.mode!=='deterministic'||!parent.currentLedgerWindowPolicy||
    !ledgerRefreshSameReadBasis(parent.recordedBasis,current.recordedBasis))return null;
   const recipe=ledgerRecipeFromPublication(parent);
   if(!recipe||!ledgerRefreshKeepsRecipe(current.stored.staged,recipe))return null;
   if(!ledgerRefreshRows.has(parent))return n;
   current=parent;
  }
  return null;
 };
 const ownedChoiceParent=(prior:Awaited<ReturnType<typeof readRawPublication>>)=>ownedChoiceParents.get(prior)??null;
 const ownedChoiceDisclosureCurrent=async(db:PoolClient,prior:Awaited<ReturnType<typeof readRawPublication>>)=>{
  const parent=ownedChoiceParent(prior);
  if(!parent)return verifiedOwnedChoiceChildren.has(prior);
  if(!ownedChoiceLive(parent.question,await ownedChoiceClockUs(db)))return false;
  if(parent.draft.version!==recognitionCoordinatedLedgerChoice)return true;
  // A cold question must re-bind the original bytes and catalog definition
  // under the same signed basis. A structurally valid digest is not a grant.
  const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
  try{
   const issued=issueRecognitionCatalogSource(parent.draft.frame,parent.text,await yandexCatalogWithNameEvidence(db,userId),budget);
   if(issued.status!=='issued')return false;
   try{return isDeepStrictEqual(await buildOwnedChoiceDraft(db,issued.source,parent.basis,budget),parent.draft)&&
    ownedChoiceLive(parent.question,await ownedChoiceClockUs(db));}
   finally{retireRecognitionExtractionSource(issued.source);}
  }catch(error){if(error instanceof RecognitionWorkLimit)return false;throw error;}
 };
 const checkedOwnedChoiceLineage=async(db:PoolClient,child:Awaited<ReturnType<typeof readRawPublication>>)=>{
  const proof=ownedChoiceChildren.get(child),r=proof?.record;
  if(!proof||!r||!child.currentLedgerWindowPolicy||!child.currentPeriodComparisonPolicy)return false;
  if(r.version===ownedLedgerStandaloneVersion){
   // A direct list has only its own original C04 source; nothing to read
   // from a previous question, even if a different receipt exists.
   const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
   const source=issueRecognitionCatalogSource(r.draft.frame,proof.text,await yandexCatalogWithNameEvidence(db,userId),budget);
   if(source.status!=='issued')return false;
   try{
    const draft=await buildOwnedChoiceDraft(db,source.source,child.recordedBasis,budget);
    if(!draft||!isDeepStrictEqual(draft,r.draft))return false;
    const grant=issueOwnedLedgerStandalone(source.source,draft);
    const {generation:_g,revision:_r,computedAt:_c,...answer}=child.stored.reply.answer;
    return await ownedChoiceCompletionMatches(grant,child.stored.staged,answer,child.recordedBasis,proof.proof,budget);
   }finally{retireRecognitionExtractionSource(source.source);}
  }
  if(r.parent.head===child.checkpoint.head)return false;
  const previous=await readAtCheckpoint(db,r.parent,false,true);
  const parent=previous&&ownedChoiceParent(previous);
  if(!parent||parent.digest!==r.targetDigest||!ownedChoiceLive(parent.question,r.resolvedAtUs))return false;
  const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
  const catalog=await yandexCatalogWithNameEvidence(db,userId);
  const original=issueRecognitionCatalogSource(parent.draft.frame,parent.text,catalog,budget);
  if(original.status!=='issued')return false;
  try{
   const next=issueRecognitionCatalogSource(r.frame,proof.text,catalog,budget);
   if(next.status!=='issued')return false;
   try{
    const grant=await issueOwnedChoiceReply(db,next.source,child.recordedBasis,parent,original.source,budget);
    if(grant?.kind!=='complete'||grant.selection!==r.selection||grant.version!==r.choiceVersion)return false;
    const {generation:_g,revision:_r,computedAt:_c,...answer}=child.stored.reply.answer;
    return await ownedChoiceCompletionMatches(grant,child.stored.staged,answer,child.recordedBasis,proof.proof,budget);
   }finally{retireRecognitionExtractionSource(next.source);}
  }finally{retireRecognitionExtractionSource(original.source);}
 };
 /** Authenticated and bounded exact chain; the returned proof is live only
  * until the caller retires the re-issued sources. No historical search. */
 const reopenGoalAdvice=async(db:PoolClient,head:Awaited<ReturnType<typeof readRawPublication>>,budget:ReturnType<typeof recognitionWorkBudget>)=>{
  type Row=Awaited<ReturnType<typeof readRawPublication>>;
  const chain:Row[]=[],seen=new Set<string>();let row=head;
  for(;;){
   budget.tick();const record=row.stored.goalAdvice;
   if(!record||!goalAdviceTexts.has(row)||seen.has(row.checkpoint.head)||chain.length>=8||!isGoalAdvicePublicationVersion(row.expected.goalAdviceVersion))return null;
   seen.add(row.checkpoint.head);chain.push(row);
   if(!row.expected.goalAdviceTargetDigest){if(row.expected.goalAdviceVersion!==recognitionGoalAdvicePublicationVersion)return null;break;}
   const pin={version:recognitionCheckpointVersion,head:row.expected.checkpointHead,mac:row.expected.checkpointMac};
   if(!isRecognitionCheckpoint(pin))return null;
   const parent=await readAtCheckpoint(db,pin,false,true),draft=parent?.stored.goalAdvice?.draft;
   if(!parent||!draft||!validGoalAdviceTransition(row.expected,parent.expected,!!draft.missing.length)||row.expected.goalAdviceTargetDigest!==recognitionDigest(draft))return null;
   row=parent;
  }
  chain.reverse();const sources:RecognitionExtractionSource[]=[],retire=()=>{for(const s of sources)retireRecognitionExtractionSource(s);};
  const names=await yandexCatalogWithNameEvidence(db,userId),sourceApi=await import('./analyzer-recognition-goal-multi-draft.ts'),c10=await import('./analyzer-recognition-goal-advice-c10.ts');
  let draft:GoalAdviceDraft|null=null,complete=false;
  try{
   for(const [i,r] of chain.entries()){
    const raw=goalAdviceTexts.get(r)!,s=issueRecognitionCatalogSource(raw.frame,raw.text,names,budget);
    if(s.status!=='issued')return null;sources.push(s.source);
    draft=i===0?sourceApi.proveRecognitionGoalAdviceDraft(s.source,r.recordedBasis,budget):draft&&(r.expected.goalAdviceTransition==='edit'?sourceApi.proposeRecognitionGoalAdviceEdit(draft,s.source,r.recordedBasis,budget):sourceApi.proposeRecognitionGoalAdviceReply(draft,s.source,r.recordedBasis,budget));
    if(!draft||!isGoalAdvicePublicationVersion(r.expected.goalAdviceVersion)||!isDeepStrictEqual(r.stored.goalAdvice,c10.goalAdviceRecord(draft,r.expected.goalAdviceVersion)))return null;
    const answer=c10.goalAdviceAnswerFromStage(draft,r.stored.staged,budget,true);
    if(!answer||!isDeepStrictEqual(r.stored.reply.answer,{...answer,generation:scope.generation,revision:r.expected.dataRevision,computedAt:r.recordedAt})||
     !isDeepStrictEqual(r.stored.reply.result,{version:recognitionCheckpointVersion,status:r.stored.staged.execution?.status??'planless',planDigest:r.stored.staged.planDigest,replayed:false,asOfRevision:r.expected.dataRevision,historical:false,understandingCalls:0}))return null;
   }
   if(!draft)return null;complete=true;return {draft,retire};
  }finally{if(!complete)retire();}
 };
 const readPublication=async(db:PoolClient,row:Parameters<typeof readRawPublication>[1]):Promise<Awaited<ReturnType<typeof readRawPublication>>>=>{
  const verified=await readRawPublication(db,row);
  if(verified.expected.goalAdviceVersion){const proof=await reopenGoalAdvice(db,verified,recognitionWorkBudget(performance.now()+5000,()=>performance.now()));if(!proof)return fail('AI_STATE_CHANGED');proof.retire();}
  // Old edits may have turned a zero-rate parent into an interest-bearing
  // calculation without ever supplying a capitalization frequency. Reopen
  // only the bounded signed ancestry of a materially affected graph.
  if(verified.expected.sectionChainEdit||verified.expected.sectionChainRestore){
   const deposit=stagedSectionDeposit(verified.stored.staged);
   if(deposit&&!cadenceInvariantDepositRate(deposit['deposit.annualRate'])){
    const {recognitionSectionChainEditLimit}=await import('./analyzer-recognition-section-chain.ts');
    const visited=new Set<string>();let root=verified;
    while(root.expected.sectionChainEdit||root.expected.sectionChainRestore){
     const pin={version:recognitionCheckpointVersion,head:root.expected.checkpointHead,mac:root.expected.checkpointMac};
     if(visited.size>=recognitionSectionChainEditLimit||visited.has(root.checkpoint.head)||!isRecognitionCheckpoint(pin))return fail('AI_STATE_CHANGED');
     visited.add(root.checkpoint.head);
     const parent=await readAtCheckpoint(db,pin,false,true);if(!parent)return fail('AI_STATE_CHANGED');
     root=parent;
    }
    if(zeroRateOnlyRoots.has(root))return fail('AI_STATE_CHANGED');
   }
  }
  const target=netTexts.get(verified);
  if(target){
   const b=verified.recordedBasis,isChild=isGoalConfirmationProtocol(verified.expected.clarificationProtocol);
   const pin={version:recognitionCheckpointVersion,head:b.checkpointHead,mac:b.checkpointMac};
   if(isChild&&(!isRecognitionCheckpoint(pin)||pin.head===verified.checkpoint.head))return fail('AI_STATE_CHANGED');
   const original=isChild&&isRecognitionCheckpoint(pin)?await readAtCheckpoint(db,pin,false,true):verified;
   if(!original||original.expected.clarificationProtocol||original.recordedBasis.checkpointHead!==null||original.recordedBasis.checkpointMac!==null)return fail('AI_STATE_CHANGED');
   const saved=netTexts.get(original),pending=original.stored.staged.outcomes[0]?.pendingClarification;
   if(!saved||!pending||pending.version!==goalRateClarificationVersion&&(pending.version!==goalNetIncomeClarificationVersion&&pending.version!==spendableIncomeClarificationVersion&&pending.version!==financialPremiseClarificationVersion)||isChild&&pending.version!==verified.expected.clarificationProtocol||original.stored.reply.result.status!=='planless'||original.hasDependencies||original.callState)return fail('AI_STATE_CHANGED');
   if(pending.version===financialPremiseClarificationVersion&&(!deterministic||!isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust)))return fail('AI_STATE_CHANGED');
   const budget=recognitionWorkBudget(performance.now()+2000,()=>performance.now()),catalog=await yandexCatalogWithNameEvidence(db,userId);
   const from=issueRecognitionCatalogSource(saved.frame,saved.text,catalog,budget);
   if(from.status!=='issued')return fail('AI_STATE_CHANGED');
   try{
    if(!isDeepStrictEqual(pending.version===goalRateClarificationVersion?proveGoalRateGap(from.source,original.recordedBasis,budget):proveGoalNetIncomeGap(from.source,original.recordedBasis,budget,pending.version===financialPremiseClarificationVersion),pending))return fail('AI_STATE_CHANGED');
    if(isChild){
     const now=issueRecognitionCatalogSource(target.frame,target.text,catalog,budget);if(now.status!=='issued')return fail('AI_STATE_CHANGED');
     try{
      const answer=pending.version===goalRateClarificationVersion?proposeGoalRateCompletion(pending,original.recordedSourceLength,original.recordedBasis,now.source,b,budget):proposeGoalNetIncomeCompletion(pending,original.recordedSourceLength,original.recordedBasis,now.source,b,budget);
      if(answer.status!=='completion_proposed'||!isDeepStrictEqual(verified.stored.staged.outcomes,[{id:'request',status:'semantic_ready',nodes:[answer.completion.node]}])||
       verified.stored.reply.answer.calculation?.kind!==pending.owner||verified.stored.reply.result.status!=='ok'||verified.hasDependencies||verified.callState)return fail('AI_STATE_CHANGED');
     }finally{retireRecognitionExtractionSource(now.source);}
    }
   }finally{retireRecognitionExtractionSource(from.source);}
  }
  if(unifiedComparisonViewsEnabled&&!verified.expected.protectedLedgerView&&(!applicationComparison()||verified.expected.protectedComparisonFreshTopic)){
   // Native ledger receipts keep their existing signed shape. Do not let
   // an unmarked but unrelated authenticated receipt acquire this mode
   // through the general fallback or through a new parse of replay text.
   const {reply,staged}=verified.stored;
   const metric=staged.outcomes[0]?.nodes?.[0]?.parameters?.['analysis.metric'];
   const group=verifiedStandaloneLedgerGroupParent(staged,reply.answer,reply.result.status,{
    basisDigest:verified.recordedBasisDigest,generation:scope.generation,dataRevision:verified.expected.dataRevision,
    accessRevision:verified.expected.accessRevision,computedAt:verified.recordedAt,registryHash:recognitionWire.registryHash,
    transactionsDigest:verified.transactionDependencyDigest,statementFilesDigest:verified.statementDependencyDigest},'category');
   const total=ledgerRecipeFromPublication(verified);
   const node=staged.outcomes.length===1&&staged.outcomes[0]?.status==='semantic_ready'&&staged.outcomes[0].nodes?.length===1?
    staged.outcomes[0].nodes[0]:undefined;
   const unavailable=!!node&&staged.planDigest&&reply.result.status==='unavailable'&&reply.answer.mode==='unavailable'&&!verified.hasDependencies&&
    staged.execution?.status==='unavailable'&&staged.execution.outputs.length===1&&
    staged.execution.outputs[0]?.id===node.id&&staged.execution.outputs[0].outputs.length===1&&
    staged.execution.outputs[0].outputs[0]?.fact.quality==='unavailable'&&
    node.action==='compute'&&node.subject==='report'&&node.operation==='sum'&&node.visible===true&&node.proof==='true'&&
    !node.internal&&!node.variant&&!node.blocked&&!!node.conditions&&Object.keys(node.conditions).length===1&&
    readRecognitionLedgerRows(node.conditions.rows)?.bank===undefined&&!!readRecognitionLedgerRows(node.conditions.rows)&&
    (isDeepStrictEqual(node.parameters,{'analysis.metric':metric})&&isDeepStrictEqual(node.requestedOutputs,['report.total'])||
     isDeepStrictEqual(node.parameters,{'analysis.metric':metric,'analysis.grouping':'category'})&&
      isDeepStrictEqual(node.requestedOutputs,['result.display']));
   const fresh=verified.expected.protectedComparisonFreshTopic===recognitionProtectedComparisonFreshTopic;
   if(!(fresh?validUnifiedRecognitionProtectedFreshTopicExpected(verified.expected)&&reply.result.status==='ok'&&
    verified.stored.ledgerWindows?.length===1&&(!!group||!!total&&!total.bankId):validUnifiedRecognitionOrdinaryExpected(verified.expected))||
    verified.callState||reply.result.understandingCalls!==0||
    verified.recordedBasis.certificate!==recognitionDigest(null)||!recognitionHasUnfilteredLedgerScope(verified.recordedBasis)||
    !verified.currentLedgerWindowPolicy||!verified.currentPeriodComparisonPolicy||(metric!=='expenses'&&metric!=='income')||
    !group&&(!total||total.bankId)&&!unavailable)return fail('AI_CHAT_PROTOCOL_CHANGED');
  }
  if(ownedChoiceChildren.has(verified))try{
   if(!await checkedOwnedChoiceLineage(db,verified))return fail('AI_STATE_CHANGED');
   verifiedOwnedChoiceChildren.add(verified);
   if(ownedChoiceChildren.get(verified)?.record.version===ownedChoiceMerchantResolutionReceiptVersion){
    if(!protectedLedgerViewsEnabled||!await recognitionProtectedLedgerDatabaseCurrent(db,userId))return fail('AI_STATE_CHANGED');
    authorizedOwnedMerchantGroups.add(verified);
   }
  }catch(error){if(error instanceof RecognitionWorkLimit)return fail('AI_STATE_CHANGED');throw error;}
  if(quarterSources.has(verified))try{
   if(!await quarterPredecessorsLive(db,verified))return fail('AI_STATE_CHANGED');
  }catch(error){if(error instanceof RecognitionWorkLimit)return fail('AI_STATE_CHANGED');throw error;}
  if(ledgerRefreshRows.has(verified)){
   const depth=await verifyLedgerRefreshParents(db,verified);if(!depth)return fail('AI_STATE_CHANGED');
   ledgerRefreshDepths.set(verified,depth);
  }
  const staged=verified.stored.staged;
  if(isRecognitionGroupedPeriodEdit(staged)){
   const pin=ledgerRefreshParentPin(verified.recordedBasis);
   if(deterministic||!groupedPeriodEditEnabled||!pin||pin.head===verified.checkpoint.head||verified.callState||
      verified.recordedBasis.certificate!==recognitionDigest(null)||verified.stored.reply.result.understandingCalls!==0||
      verified.stored.reply.result.status!==staged.execution?.status||!verified.currentLedgerWindowPolicy||!verified.currentPeriodComparisonPolicy)return fail('AI_STATE_CHANGED');
   const parent=await readAtCheckpoint(db,pin,false,true);
   const recipe=parent&&groupedPeriodRecipeFromPublication(parent,verified.recordedBasis);
   const view=recognitionGroupedPeriodEditAnswer(staged),answer=verified.stored.reply.answer;
   if(!recipe||!view||!isDeepStrictEqual(answer,{...view,generation:scope.generation,revision:verified.expected.dataRevision,computedAt:verified.recordedAt}))
    return fail('AI_STATE_CHANGED');
   await guardGlobal(db,verified.expected,verified.inputGlobal);
   const parsed=await import('./analyzer-recognition-ledger-binding.ts');
   const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
   try{
    const original=row.request.body.text;
    const source=issueRecognitionCatalogSource({requestId:verified.checkpoint.head,sourceDigest:verified.recordedSourceDigest,
      basisDigest:verified.recordedBasisDigest},original,await yandexCatalogWithNameEvidence(db,userId),budget);
    if(source.status!=='issued')return fail('AI_STATE_CHANGED');
    try{
     const target=parsed.recognitionGroupedPeriodTarget(source.source,verified.recordedBasis,budget);
     if(!target||!verifiesRecognitionGroupedPeriodEdit(staged,recipe,target,{basisDigest:verified.recordedBasisDigest,
       dataRevision:verified.expected.dataRevision,accessRevision:verified.expected.accessRevision,registryHash:recognitionWire.registryHash,
       transactionsDigest:verified.transactionDependencyDigest,hasDependencies:verified.hasDependencies}))return fail('AI_STATE_CHANGED');
    }finally{retireRecognitionExtractionSource(source.source);}
   }catch(error){if(error instanceof RecognitionWorkLimit)return fail('AI_STATE_CHANGED');throw error;}
  }
  if(hasLedgerMerchantRegroup(staged)){
   const pin=ledgerRefreshParentPin(verified.recordedBasis);
   if(!pin||pin.head===verified.checkpoint.head||verified.callState||verified.stored.reply.result.understandingCalls!==0||
    !ledgerMerchantRegroupSource(row.request.body.text))return fail('AI_STATE_CHANGED');
   const rawParent=await readAtCheckpoint(db,pin,false,true);
   // The only additional ancestor is a resolved signed output choice. Its
   // whole question must still reopen before the regroup gets a population.
   const reopensChoice=rawParent?.expected.ownedChoiceVersion===recognitionLedgerOutputChoice&&protectedLedgerViewsEnabled&&ownedChoiceEnabled;
   if(reopensChoice&&!await recognitionProtectedLedgerDatabaseCurrent(db,userId))return fail('AI_STATE_CHANGED');
   const parent=reopensChoice?await readAtCheckpoint(db,pin,false,false):rawParent;
   const recipe=parent&&ledgerMerchantRegroupRecipeFromPublication(parent,verified.recordedBasis);
   if(!recipe||recipe.merchantRegroup?.fromCategoryReport&&!ledgerMerchantRegroupWholeReport(row.request.body.text)||
    !ledgerMerchantRegroupKeepsPopulation(staged,recipe,{transactionsDigest:verified.transactionDependencyDigest,
     statementFilesDigest:verified.statementDependencyDigest,hasDependencies:verified.hasDependencies}))return fail('AI_STATE_CHANGED');
  }
  if(verified.stored.reply.answer.followUp===true&&staged.outcomes.length===3&&
     staged.outcomes.some(o=>o.nodes?.some(n=>n.operation==='compare'))){
   const b=verified.recordedBasis,pin={version:recognitionCheckpointVersion,head:b.checkpointHead,mac:b.checkpointMac};
   const edited=isRecognitionCheckpoint(pin)&&await readAtCheckpoint(db,pin,false,true);
   const pair=edited&&await ledgerPeriodPair(db,edited,b);
   if(!pair||!pair.periods.every((p,i)=>{
    const node=staged.outcomes[i]?.nodes?.[0];
    return !!node&&node.operation==='sum'&&!node.visible&&node.parameters?.['analysis.metric']===pair.metric&&
     isDeepStrictEqual(node.conditions,{rows:{field:'period',op:'eq',value:p}});
   }))return fail('AI_STATE_CHANGED');
  }
  return verified;
 };
 const loanTermsParent=(prior:Awaited<ReturnType<typeof readPublication>>)=>loanTermsParents.get(prior)??null;
 const loanTermsPredecessorLive=async(db:PoolClient,child:Awaited<ReturnType<typeof readPublication>>)=>{
  const pin=loanTermsParentPin(child.expected);
  if(!child.expected.loanTermsTargetDigest||!pin)return false;
  const previous=await readPublicationHead(db,pin),parent=previous&&loanTermsParent(previous);
  return !!previous&&!!parent&&parent.digest===child.expected.loanTermsTargetDigest&&
   (child.stored.reply.answer.notice?.code!==loanGapInformationNotice||parent.gap.version===loanTermsGapVersion&&
    child.stored.staged.outcomes[0]?.id===loanGapInformationBranch(parent.gap.missing))&&
   previous.expected.erasureRevision===child.expected.erasureRevision&&previous.expected.accessRevision===child.expected.accessRevision&&
   previous.expected.dataRevision===child.expected.dataRevision&&previous.expected.timezone===child.expected.timezone&&
   isDeepStrictEqual(previous.inputGlobal,child.inputGlobal);
 };
 type Verified=Awaited<ReturnType<typeof readPublication>>;
 /** Narrow transcript projection: one text-only explanation of this same
  * active /1 question. SQL selects a candidate, but receipt and scope give
  * the authorization. Never open another kind of non-head result. */
 const loanTermsActiveInformation=async(db:PoolClient,active:RecognitionCheckpoint,question:Verified,visibleIds:readonly string[])=>{
  const parent=loanTermsParent(question);
  if(!parent||parent.gap.version!==loanTermsGapVersion||!isDeepStrictEqual(active,question.checkpoint)||
    !visibleIds.length||visibleIds.length>100)return null;
  const candidate=(await db.query<{id:string;mac:string}>(`SELECT m.id,s.receipt->'conversation'->'publication'->>'mac' AS mac
   FROM finance.analyzer_message m
   JOIN finance.analyzer_task_request r ON (r.user_id,r.id,r.chat_id)=(m.user_id,m.id,m.chat_id)
   JOIN finance.assistant_run s ON (s.user_id,s.request_id)=(r.user_id,r.id)
   JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(r.user_id,r.chat_id,r.chat_epoch,r.generation)
   WHERE m.user_id=$1 AND m.chat_id=$2 AND r.chat_epoch=$3 AND r.generation=$4
    AND r.state='completed' AND m.id<>$5::uuid AND m.id=ANY($6::uuid[]) AND m.action_id IS NULL
    AND r.expected->>'checkpointHead'=$5::text AND r.expected->>'checkpointMac'=$7
    AND r.expected->>'loanTermsVersion'=$8 AND r.expected->>'loanTermsTargetDigest'=$9
    AND m.answer->'notice'->>'code'=$10 AND a.conversation=$11::jsonb
   ORDER BY m.created_at DESC,m.id DESC LIMIT 1`,
   [scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,active.head,visibleIds,active.mac,
    loanTermsGapVersion,parent.digest,loanGapInformationNotice,JSON.stringify(active)])).rows[0];
  if(!candidate)return null;
  const pin={version:recognitionCheckpointVersion,head:candidate.id,mac:candidate.mac};
  if(!isRecognitionCheckpoint(pin))return null;
  const child=await readPublicationHead(db,pin);
  if(!child||child.hasDependencies||child.callState||child.expected.loanTermsVersion!==loanTermsGapVersion||
    child.expected.loanTermsTargetDigest!==parent.digest||!isDeepStrictEqual(loanTermsParentPin(child.expected),active)||
    child.expected.erasureRevision!==question.expected.erasureRevision||child.expected.accessRevision!==question.expected.accessRevision||
    child.expected.dataRevision!==question.expected.dataRevision||child.expected.timezone!==question.expected.timezone||
    !isDeepStrictEqual(child.inputGlobal,question.inputGlobal))return null;
  const {staged,reply}=child.stored,answer=reply.answer;
  if(staged.planDigest!==null||staged.execution!==null||staged.outcomes[0]?.id!==loanGapInformationBranch(parent.gap.missing)||
    reply.result.status!=='planless'||answer.mode!=='clarification'||answer.notice?.code!==loanGapInformationNotice)return null;
  await guardGlobal(db,child.expected,child.inputGlobal);
  const {registryVersion,text,mode,notice,generation,revision,computedAt}=answer;
  return {id:pin.head,answer:{registryVersion,text,mode,notice,generation,revision,computedAt} satisfies Answer};
 };
 const protectedLedgerTotalOrigin=(prior:Verified):ProtectedLedgerTotalOrigin|null=>{
  const {staged,reply,ledgerWindows}=prior.stored;
  const execution=staged.execution,window=ledgerWindows?.length===1?ledgerWindows[0]:undefined;
  if(!isAuthenticatedRecognitionPublication(prior)||!prior.currentLedgerWindowPolicy||prior.callState||
   prior.recordedBasis.certificate!==recognitionDigest(null)||reply.result.status!=='ok'||reply.result.understandingCalls!==0||
   reply.result.historical||reply.answer.mode!=='deterministic'||!window||window.bankId!==undefined||
   !matchesRecognitionLedgerTotalMetadata(reply.answer,execution))return null;
  const recipe=ledgerRecipeFromPublication(prior,true),output=execution?.outputs[0]?.outputs[0];
  const total=output&&recognitionLedgerTotalMetadata(output);
  if(!recipe||recipe.bankId||!total||(recipe.metric!=='income'&&recipe.metric!=='expenses')||
   !isDeepStrictEqual(total.query.filter,{from:window.from,through:window.through}))return null;
  return {selector:{metric:recipe.metric,period:recipe.period},windowDigest:window.digest,sum:total.analysis.sum,count:total.analysis.count};
 };
 const latestExactOwnedMessages=async(db:PoolClient,ids:readonly string[])=>{
  if(ids.length<1||ids.length>4||new Set(ids).size!==ids.length)return false;
  // Do not filter away intervening messages. They must occupy their actual
  // positions even if their task data or current epoch do not qualify.
  const selected=(await db.query<{id:string;admitted:boolean}>(`SELECT m.id,
   (r.chat_epoch=$3 AND r.generation=$4 AND r.state='completed' AND m.action_id IS NULL) AS admitted
   FROM finance.analyzer_message m
   LEFT JOIN finance.analyzer_task_request r ON (r.user_id,r.id,r.chat_id)=(m.user_id,m.id,m.chat_id)
   WHERE m.user_id=$1 AND m.chat_id=$2 ORDER BY m.created_at DESC,m.id DESC LIMIT $5 FOR SHARE OF m`,
   [userId,scope.chatId,scope.chatEpoch,scope.generation,ids.length])).rows;
  return isDeepStrictEqual(selected.map(row=>row.id),ids)&&selected.every(row=>row.admitted===true);
 };
 const authorizeCategoryHistoryPair=async(db:PoolClient,source:RecognitionExtractionSource,basis:JsonObject,
  active:Verified,budget:Budget,readback?:RecognitionCheckpoint,successor?:RecognitionCheckpoint):Promise<RecognitionAuthorizedCategoryHistoryPair|null>=>{
  if(!supportsCategoryHistory||deterministic&&!applicationComparison()||!isAuthenticatedRecognitionPublication(active)||
     !categoryMonthSources.has(active)||!recognitionHasUnfilteredLedgerScope(basis)||typeof basis.asOf!=='string'||
     typeof basis.timezone!=='string'||basis.certificate!==recognitionDigest(null)||
     basis.protectedLedgerView!==recognitionProtectedCategoryHistoryView||active.checkpoint.head!==basis.checkpointHead||
     active.checkpoint.mac!==basis.checkpointMac||source.frame.requestId===active.checkpoint.head||
     readback&&readback.head!==source.frame.requestId)return null;
  const c04=await import('./analyzer-recognition-exact-category-comparison-history-source.ts');
  if(!c04.proveRecognitionExactCategoryComparisonHistorySource(source,basis,budget))return null;
  const previousPin=ledgerRefreshParentPin(active.recordedBasis);
  if(!previousPin||previousPin.head===active.checkpoint.head||previousPin.head===source.frame.requestId)return null;
  const ids=[...(successor?[successor.head]:[]),...(readback?[readback.head]:[]),active.checkpoint.head,previousPin.head];
  if(successor&&!readback||!await latestExactOwnedMessages(db,ids))return null;
  const previous=await readAtCheckpoint(db,previousPin,false,true);
  if(!previous||!categoryMonthSources.has(previous)||Date.parse(previous.recordedAt)>Date.parse(active.recordedAt))return null;
  const calendar=profileCalendar(new Date(basis.asOf),basis.timezone);
  const sameBasis=['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision','globalRevision',
   'globalSnapshotDigest','timezone','anchorAt','periodStart'] as const;
  const native=await import('./analyzer-recognition-ledger-binding.ts');
  const catalog=await yandexCatalogWithNameEvidence(db,userId);
  const member=async(r:Verified):Promise<CategoryHistoryMember|null>=>{
   const original=categoryMonthSources.get(r),{staged,reply,ledgerWindows}=r.stored;
   const planDigest=staged.planDigest,storedWindow=ledgerWindows?.length===1?ledgerWindows[0]:undefined;
   if(!original||!isAuthenticatedRecognitionPublication(r)||!planDigest||!storedWindow||storedWindow.bankId!==undefined||
      !r.currentLedgerWindowPolicy||!r.currentPeriodComparisonPolicy||r.callState||reply.result.understandingCalls!==0||
      reply.result.historical||r.recordedBasis.certificate!==recognitionDigest(null)||
      !recognitionHasUnfilteredLedgerScope(r.recordedBasis)||!sameBasis.every(k=>r.recordedBasis[k]===basis[k])||
      !Number.isFinite(Date.parse(r.recordedAt))||Date.parse(r.recordedAt)>Date.parse(String(basis.asOf))||
      !await recognitionHasNoCommercialRows(db,userId,r.checkpoint.head))return null;
   await guardGlobal(db,r.expected,r.inputGlobal);
   const grouped=verifiedStandaloneLedgerGroupParent(staged,reply.answer,reply.result.status,{
    basisDigest:r.recordedBasisDigest,generation:scope.generation,dataRevision:r.expected.dataRevision,
    accessRevision:r.expected.accessRevision,computedAt:r.recordedAt,registryHash:recognitionWire.registryHash,
    transactionsDigest:r.transactionDependencyDigest,statementFilesDigest:r.statementDependencyDigest},'category');
   if(!grouped||grouped.metric!=='expenses'||grouped.proof.display.sourceCoverage!=='reconciled'||
      grouped.period.start.slice(8)!=='01'||grouped.period.end.slice(8)!=='01'||
      new Date(Date.parse(grouped.period.start)).toISOString().slice(0,10)!==grouped.period.start||
      grouped.period.end>calendar.currentDate||storedWindow.from!==grouped.period.start||
      Date.parse(storedWindow.through)+86_400_000!==Date.parse(grouped.period.end))return null;
   const month=new Date(Date.parse(grouped.period.start));month.setUTCMonth(month.getUTCMonth()+1);
   if(month.toISOString().slice(0,10)!==grouped.period.end)return null;
   const issued=issueRecognitionCatalogSource(original.frame,original.text,catalog,budget);
   if(issued.status!=='issued')return null;
   try{
    const proved=native.bindRecognitionLedgerQuery(issued.source,r.recordedBasis,budget);
    if(proved.status!=='proven'||proved.mode!=='category_groups'||!native.verifyRecognitionLedgerCandidate(proved,proved.expectedTask,budget)||
       !isDeepStrictEqual(proved.node,staged.outcomes[0]?.nodes?.[0]))return null;
    return freezeRecognitionValue({checkpoint:r.checkpoint,period:grouped.period,node:proved.node,planDigest,
     manifestDigest:storedWindow.digest,displayDigest:recognitionDigest(grouped.proof),
     transactionsDigest:r.transactionDependencyDigest,statementFilesDigest:r.statementDependencyDigest});
   }finally{retireRecognitionExtractionSource(issued.source);}
  };
  const recent=await member(active),initial=recent&&await member(previous);
  if(!initial||!recent||initial.period.start===recent.period.start||!isIssuedRecognitionExtractionSource(source))return null;
  const ledger=await import('./analyzer-recognition-ledger-operation-list.ts');
  const accountsDigest=await ledger.recognitionLedgerOutputChoiceAccountsDigest(db,userId,basis);
  if(!accountsDigest)return null;
  const proof=freezeRecognitionValue<RecognitionAuthorizedCategoryHistoryPair>({members:[initial,recent],accountsDigest});
  categoryHistoryAuthorities.set(proof,{db,source,basis});
  return proof;
 };
 const goalBudgetClockPins=new WeakMap<PreparedProtectedLedgerView,readonly string[]>();
 const currentGoalBudgetClockPins=(v:PreparedProtectedLedgerView)=>goalBudgetClockPins.get(v)??null;
 const prepareLedgerViewAtCurrentLineage=async(db:PoolClient,view:NonNullable<Expected['protectedLedgerView']>,source:RecognitionExtractionSource,
  basis:JsonObject,parent:Verified|null,budget:Budget,readback?:RecognitionCheckpoint,successor?:RecognitionCheckpoint,readbackChild?:Verified):Promise<PreparedProtectedLedgerView|null>=>{
  if(!protectedLedgerViewsEnabled||deterministic&&(!applicationComparison()||!isApplicationProtectedComparisonView(view))||!permitsRecognitionProtectedLedgerProfile(view,basis,unifiedComparisonViewsEnabled,
    categoryComparisonViewEnabled,categoryHistoryViewEnabled,expenseEntityComparisonViewEnabled,applicationComparison()))
   return null;
  if(parent)await guardGlobal(db,parent.expected,parent.inputGlobal);
  const exactTotal=view==='ledger_total_operations'&&parent?protectedLedgerTotalOrigin(parent):null;
  let goalParent:Awaited<ReturnType<typeof reopenGoalAdvice>>=null,diagnosis:PreparedProtectedLedgerView|undefined;
  const clockPins:string[]=[];
  if(view===recognitionApplicationGoalBudgetEditView){
   if(!parent||!isAuthenticatedRecognitionPublication(parent)||!applicationComparison())return null;
   const accepted=protectedLedgerSources.get(parent);
   if(!accepted||accepted.receipt.view!==recognitionApplicationGoalBudgetAdoptionView||!accepted.receipt.parent||
    recognitionDigest(accepted.receipt)!==basis.goalBudgetParentDigest)return null;
   const reviewed=await readPublicationHead(db,accepted.receipt.parent),review=reviewed&&protectedLedgerSources.get(reviewed);
   if(!reviewed||!isAuthenticatedRecognitionPublication(reviewed)||review?.receipt.view!==recognitionApplicationGoalBudgetView||
    !review.receipt.parent||recognitionDigest(review.receipt)!==parent.expected.goalBudgetParentDigest)return null;
   const goal=await readPublicationHead(db,review.receipt.parent);
   if(!goal?.stored.goalAdvice||recognitionDigest(goal.stored.goalAdvice.draft)!==reviewed.expected.goalBudgetParentDigest)return null;
   diagnosis=await revalidateProtectedLedgerView(db,parent,{workspace:{revision:String(basis.dataRevision)},accessRevision:String(basis.accessRevision),
    erasureRevision:String(basis.erasureRevision),timezone:String(basis.timezone)},budget,readback);
   goalParent=await reopenGoalAdvice(db,goal,budget);if(!goalParent)return null;
  }
  if(view===recognitionApplicationGoalBudgetAdoptionView){
   if(!parent||!isAuthenticatedRecognitionPublication(parent)||!applicationComparison())return null;
   const saved=protectedLedgerSources.get(parent);
   if(!saved||saved.receipt.view!==recognitionApplicationGoalBudgetView||!saved.receipt.parent||
    recognitionDigest(saved.receipt)!==basis.goalBudgetParentDigest)return null;
   const goal=await readPublicationHead(db,saved.receipt.parent);
   if(!goal||!goal.stored.goalAdvice||recognitionDigest(goal.stored.goalAdvice.draft)!==parent.expected.goalBudgetParentDigest)return null;
   clockPins.push(String(parent.recordedBasis.asOf));if(goal.stored.goalAdvice.draft.missing.length)clockPins.push(String(goal.recordedBasis.asOf));
   const time=await import('./analyzer-recognition-goal-income-time.ts');
   if(!readback&&(!await time.goalNetIncomeConfirmationOpen(db,parent.recordedBasis.asOf)||
    goal.stored.goalAdvice.draft.missing.length&&!await time.goalNetIncomeConfirmationOpen(db,goal.recordedBasis.asOf)))return null;
   // Reopen actual certified sources, not the public rendered answer. This
   // branch admits only a read->confirm pair: no generic recursion or search.
   diagnosis=await revalidateProtectedLedgerView(db,parent,{workspace:{revision:String(basis.dataRevision)},accessRevision:String(basis.accessRevision),
    erasureRevision:String(basis.erasureRevision),timezone:String(basis.timezone)},budget,readback);
   goalParent=await reopenGoalAdvice(db,goal,budget);if(!goalParent)return null;
  }
  if(view===recognitionApplicationGoalBudgetView){
   if(!parent||!isAuthenticatedRecognitionPublication(parent)||!applicationComparison()||!parent.stored.goalAdvice||
    basis.goalBudgetParentDigest!==recognitionDigest(parent.stored.goalAdvice.draft))return null;
   // At issue/retry, an unfinished goal is only usable within the same
   // database-clock C06 window. Readback of an already signed report cannot
   // create a fresh offer or modify the original publication.
   if(parent.stored.goalAdvice.draft.missing.length)clockPins.push(String(parent.recordedBasis.asOf));
   if(!readback&&parent.stored.goalAdvice.draft.missing.length&&!await (await import('./analyzer-recognition-goal-income-time.ts')).goalNetIncomeConfirmationOpen(db,parent.recordedBasis.asOf))return null;
   goalParent=await reopenGoalAdvice(db,parent,budget);if(!goalParent)return null;
  }
  try{const prepared=await prepareProtectedLedgerView(db,view,source,basis,calendarTrust,parent,budget,exactTotal,
   view===recognitionProtectedCategoryHistoryView&&parent?()=>authorizeCategoryHistoryPair(db,source,basis,parent,budget,readback,successor):undefined,
   applicationComparison()?{archive:calendarTrust,binding:activeDeterministicBinding}:undefined,goalParent?.draft,diagnosis,readbackChild);
   if(prepared&&goalParent&&!readback)goalBudgetClockPins.set(prepared,Object.freeze([...new Set(clockPins)]));
   return prepared;}
  catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
  finally{goalParent?.retire();}
 };
 const prepareLedgerView=(db:PoolClient,view:NonNullable<Expected['protectedLedgerView']>,source:RecognitionExtractionSource,
  basis:JsonObject,parent:Verified|null,budget:Budget)=>prepareLedgerViewAtCurrentLineage(db,view,source,basis,parent,budget);
 type DisclosureState={workspace:{revision:string};accessRevision:string;erasureRevision?:string;timezone:string};
 const revalidateProtectedLedgerView=async(db:PoolClient,verified:Verified,now:DisclosureState,budget:Budget,
  successor?:RecognitionCheckpoint):Promise<PreparedProtectedLedgerView>=>{
  const saved=protectedLedgerSources.get(verified);
  if(!saved||verified.expected.dataRevision!==now.workspace.revision||verified.expected.timezone!==now.timezone||
   verified.expected.accessRevision!==now.accessRevision||verified.expected.erasureRevision!==now.erasureRevision)
   return fail('AI_STATE_CHANGED');
  await guardGlobal(db,verified.expected,verified.inputGlobal);
  const cycle=await analyzerCycle(db,userId);
  if(!cycle||cycle.anchorExact!==verified.recordedBasis.anchorAt||cycle.startExact!==verified.recordedBasis.periodStart)return fail('AI_STATE_CHANGED');
  const pin=saved.receipt.parent,parent=pin&&await readPublicationHead(db,pin);
  if(pin&&!parent)return fail('AI_STATE_CHANGED');
  const opened=issueRecognitionCatalogSource(saved.receipt.frame,saved.text,await yandexCatalogWithNameEvidence(db,userId),budget);
  if(opened.status!=='issued')return fail('AI_STATE_CHANGED');
  try{
   const fresh=await prepareLedgerViewAtCurrentLineage(db,saved.receipt.view,opened.source,verified.recordedBasis,parent,budget,verified.checkpoint,successor,verified);
   if(!fresh||!isDeepStrictEqual(fresh.receipt,saved.receipt))return fail('DEPENDENCY_UNAVAILABLE');
   return fresh;
  }finally{retireRecognitionExtractionSource(opened.source);}
 };
 const currentProtectedHeadRow=async(db:PoolClient,pin:RecognitionCheckpoint)=>(await db.query(`SELECT t.expected FROM finance.assistant_conversation a
   JOIN finance.analyzer_chat c ON c.user_id=a.user_id AND c.id=a.chat_id AND c.epoch=a.chat_epoch
   JOIN finance.analyzer_task_request t ON t.user_id=a.user_id
   JOIN identity.security_state s ON s.user_id=a.user_id
   JOIN finance.workspace w ON w.user_id=a.user_id AND w.generation=a.generation
   JOIN finance.assistant_profile p ON p.user_id=a.user_id
   WHERE a.user_id=nullif(current_setting('app.user_id',true),'') AND a.user_id=$1 AND a.chat_id=$2 AND a.chat_epoch=$3 AND a.generation=$4
    AND a.conversation=$5::jsonb AND (t.chat_id,t.chat_epoch,t.generation)=(a.chat_id,a.chat_epoch,a.generation) AND t.id=$6
    AND t.state='completed' AND t.execution_token IS NULL AND t.execution_until IS NULL
    AND t.expected->>'dataRevision'=w.revision::text AND t.expected->>'accessRevision'=s.epoch::text
    AND t.expected->>'erasureRevision'=c.erasure_revision::text AND t.expected->>'timezone'=p.timezone
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
   FOR SHARE OF a,c,t,s,w,p`,[userId,scope.chatId,scope.chatEpoch,scope.generation,JSON.stringify(pin),pin.head])).rows[0];
 /** Source-only: reopen the current accepted goal's complete authenticated
  * chain on the owner session, then return an inert next-step projection.
  * This is neither a registered HTTP command nor a new write authority. */
 const readConfirmedGoalEditSource=async(db:PoolClient,pin:RecognitionCheckpoint,source:RecognitionExtractionSource,basis:JsonObject,
  authorize:(c:PoolClient)=>Promise<void>,budget:Budget)=>{
  const live=()=>deterministic&&applicationComparison()&&isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust)&&isIssuedRecognitionExtractionSource(source);
  if(!live()||!isRecognitionCheckpoint(pin)||basis.ownerId!==userId||basis.chatId!==scope.chatId||basis.chatEpoch!==scope.chatEpoch||
   basis.generation!==scope.generation||basis.checkpointHead!==pin.head||basis.checkpointMac!==pin.mac||recognitionDigest(basis)!==source.frame.basisDigest)return null;
  const {nextPublicationSessionGuard}=await import('./analyzer-next-session-latch.ts'),session=nextPublicationSessionGuard(authorize,userId);
  if(!session)return null;await authorize(db);await session(db);
  const scopeRow=await currentProtectedHeadRow(db,pin);
  if(!scopeRow||scopeRow.expected.protectedLedgerView!==recognitionApplicationGoalBudgetAdoptionView||!validProtectedLedgerViewExpected(scopeRow.expected))return null;
  const accepted=await readPublicationHead(db,pin),a=accepted&&protectedLedgerSources.get(accepted);
  const editor=await import('./analyzer-recognition-goal-budget-editor.ts');
  if(!accepted||!isAuthenticatedRecognitionPublication(accepted)||!isDeepStrictEqual(accepted.expected,scopeRow.expected)||accepted.callState||
   !a?.receipt.parent||!editor.confirmedGoalEditScopeMatches(basis,accepted.recordedBasis,recognitionDigest(a.receipt)))return null;
  const reviewed=await readPublicationHead(db,a.receipt.parent),r=reviewed&&protectedLedgerSources.get(reviewed);
  if(!reviewed||!isAuthenticatedRecognitionPublication(reviewed)||r?.receipt.view!==recognitionApplicationGoalBudgetView||
   !r.receipt.parent||recognitionDigest(r.receipt)!==accepted.expected.goalBudgetParentDigest)return null;
  const goal=await readPublicationHead(db,r.receipt.parent);
  if(!goal?.stored.goalAdvice||recognitionDigest(goal.stored.goalAdvice.draft)!==reviewed.expected.goalBudgetParentDigest)return null;
  const fresh=await revalidateProtectedLedgerView(db,accepted,{workspace:{revision:String(basis.dataRevision)},accessRevision:String(basis.accessRevision),
   erasureRevision:String(basis.erasureRevision),timezone:String(basis.timezone)},budget);
  const original=await reopenGoalAdvice(db,goal,budget);if(!original)return null;
  try{const edit=await editor.bindConfirmedGoalEditSource(db,accepted,fresh,original.draft,source,basis,budget);
   if(!edit||!live())return null;await session(db);return live()?edit:null;
  }finally{original.retire();}
 };
 /** Nominal relation-only operand grant. A protected display digest is not
  * a selectable physical population; reopen its actual scope, current session,
  * identity and archive and compare the entire signed receipt before issuing. */
 const readApplicationRelationSelection=async(db:PoolClient,pin:RecognitionCheckpoint,authorize:(c:PoolClient)=>Promise<void>,expectedKind:RelationSelectionKind)=>{
  const live=()=>deterministic&&applicationComparison()&&isRecognitionApplicationArchiveBinding(activeDeterministicBinding,calendarTrust);
  if(!live()||!calendarTrust||!isRecognitionCheckpoint(pin)||(expectedKind!=='purchase_refund'&&expectedKind!=='bank_transfer'))return null;
  const {nextPublicationSessionGuard}=await import('./analyzer-next-session-latch.ts');
  const session=nextPublicationSessionGuard(authorize,userId);if(!session)return null;
  await authorize(db);await session(db);
  const scopeRow=await currentProtectedHeadRow(db,pin);
  if(!scopeRow||scopeRow.expected.protectedLedgerView!==recognitionApplicationRelationSelectionView||
   scopeRow.expected.protectedComparisonProfile!==recognitionUnifiedProtectedComparisonProfile||!validProtectedLedgerViewExpected(scopeRow.expected))return null;
  const prior=await readPublicationHead(db,pin),saved=prior&&protectedLedgerSources.get(prior);
  if(!prior||!saved||!isAuthenticatedRecognitionPublication(prior)||!isDeepStrictEqual(prior.expected,scopeRow.expected)||
   saved.receipt.version!=='cashneuro-recognition-protected-ledger-view/10'||saved.receipt.view!==recognitionApplicationRelationSelectionView||
   prior.stored.reply.result.status!=='planless'||prior.stored.reply.result.understandingCalls!==0||prior.callState)return null;
  const fresh=await revalidateProtectedLedgerView(db,prior,{workspace:{revision:prior.expected.dataRevision},accessRevision:prior.expected.accessRevision,
   erasureRevision:prior.expected.erasureRevision,timezone:prior.expected.timezone},recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
  const selection=fresh.relationSelection;
  if(!selection||selection.kind!==expectedKind||recognitionDigest(selection.selected)!==selection.populationDigest||
   recognitionDigest(selection.dependencies)!==prior.transactionDependencyDigest||recognitionDigest(selection.statementFiles)!==prior.statementDependencyDigest||!live())return null;
  await session(db);return live()?selection:null;
 };
 const protectedLedgerViewAnswer=async(db:PoolClient,active:RecognitionCheckpoint,verified:Verified,now:DisclosureState)=>{
  // Generic protected disclosure remains head-only; the fresh-topic gate
  // below uses only a true/no-answer authorization, never this projection.
  if(!isDeepStrictEqual(active,verified.checkpoint))return fail('AI_STATE_CHANGED');
  const fresh=await revalidateProtectedLedgerView(db,verified,now,recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
  return {...verified.stored.reply.answer,text:fresh.text};
 };
 const checkUnifiedFreshTopicLineage=async(db:PoolClient,expected:Expected,now:DisclosureState,budget:Budget,prior?:Verified,successor?:Verified)=>{
  if(!unifiedComparisonViewsEnabled||!validUnifiedRecognitionProtectedFreshTopicExpected(expected))return fail('AI_CHAT_PROTOCOL_CHANGED');
  const pin={version:recognitionCheckpointVersion,head:expected.checkpointHead,mac:expected.checkpointMac};
  if(!isRecognitionCheckpoint(pin))return fail('AI_STATE_CHANGED');
  if(successor&&(!isAuthenticatedRecognitionPublication(successor)||!isDeepStrictEqual(successor.expected,expected)||
    successor.checkpoint.head===pin.head||successor.stored.reply.result.status!=='ok'))return fail('AI_STATE_CHANGED');
  const target=successor?.checkpoint??pin;
  const row=(await db.query<{conversation:unknown}>(`SELECT conversation FROM finance.assistant_conversation
   WHERE user_id=$1 AND chat_id=$2 AND chat_epoch=$3 AND generation=$4 FOR SHARE`,
   [userId,scope.chatId,scope.chatEpoch,scope.generation])).rows[0];
  if(!row||!isDeepStrictEqual(row.conversation,target))return fail('AI_STATE_CHANGED');
  const parent=prior??await readAtCheckpoint(db,pin,false,true);
  if(!parent||!isAuthenticatedRecognitionPublication(parent)||!isDeepStrictEqual(parent.checkpoint,pin)||
    parent.expected.protectedComparisonProfile!==recognitionUnifiedProtectedComparisonProfile||!parent.expected.protectedLedgerView||
    !protectedLedgerSources.has(parent))return fail('AI_STATE_CHANGED');
  // /4 revalidates the signed pair itself and its exact three-or-four-message
  // footprint. /3 and /5 each check only this one immediate owned edge.
  if(parent.expected.protectedLedgerView!==recognitionProtectedCategoryHistoryView&&
     !await latestExactOwnedMessages(db,successor?[target.head,pin.head]:[pin.head]))return fail('AI_STATE_CHANGED');
  await revalidateProtectedLedgerView(db,parent,now,budget,successor?.checkpoint);
  return pin;
 };
 const checkUnifiedFreshTopicParent=(db:PoolClient,expected:Expected,now:DisclosureState,budget:Budget,prior?:Verified)=>
  checkUnifiedFreshTopicLineage(db,expected,now,budget,prior);
 const recheckUnifiedFreshTopicReplay=async(db:PoolClient,active:RecognitionCheckpoint,child:Verified,now:DisclosureState,
  text:string,budget:Budget)=>{
  if(!isDeepStrictEqual(active,child.checkpoint)||child.expected.dataRevision!==now.workspace.revision||
    child.expected.timezone!==now.timezone||child.expected.accessRevision!==now.accessRevision||child.expected.erasureRevision!==now.erasureRevision||
    !child.currentLedgerWindowPolicy||!child.currentPeriodComparisonPolicy||child.stored.reply.result.status!=='ok'||
    !validUnifiedRecognitionProtectedFreshTopicExpected(child.expected))return fail('AI_STATE_CHANGED');
  await guardGlobal(db,child.expected,child.inputGlobal);
  const opened=issueRecognitionCatalogSource({requestId:active.head,sourceDigest:child.recordedSourceDigest,basisDigest:child.recordedBasisDigest},
   text,await yandexCatalogWithNameEvidence(db,userId),budget);
  if(opened.status!=='issued')return fail('AI_STATE_CHANGED');
  try{
   const {selectRecognitionPrivateComparisonRoute}=await import('./analyzer-recognition-private-comparison-route.ts');
   const {readRecognitionFreshOrdinaryAfterProtected}=await import('./analyzer-recognition-fresh-ordinary-after-protected.ts');
   const route=selectRecognitionPrivateComparisonRoute(opened.source,child.recordedBasis,budget);
   const fresh=readRecognitionFreshOrdinaryAfterProtected(opened.source,child.recordedBasis,route,budget);
   if(!fresh||!isDeepStrictEqual(child.stored.staged.outcomes,[{id:'request',status:'semantic_ready',nodes:[fresh.proof.node]}]))
    return fail('AI_STATE_CHANGED');
   await checkUnifiedFreshTopicLineage(db,child.expected,now,budget,undefined,child);
  }finally{retireRecognitionExtractionSource(opened.source);}
 };
 type Budget=ReturnType<typeof recognitionWorkBudget>;
 const depositEditParent=async(db:PoolClient,pin:RecognitionCheckpoint,prior:Verified,basis:JsonObject,budget:Budget)=>{
  if(!depositEditEnabled||!depositSources.has(prior)||!await recognitionHasNoCommercialRows(db,userId,pin.head))return null;
  const {currentRecognitionDepositEditParent}=await import('./analyzer-recognition-deposit-edit.ts');
  return currentRecognitionDepositEditParent(prior,pin,basis,budget);
 };
 const prepareDepositEdit=async(db:PoolClient,pin:RecognitionCheckpoint,prior:Verified,source:RecognitionExtractionSource,basis:JsonObject,budget:Budget,
  catalog:Awaited<ReturnType<typeof yandexCatalogWithNameEvidence>>)=>{
  const text=depositSources.get(prior);
  if(!text)return null;
  const parent=await depositEditParent(db,pin,prior,basis,budget);
  if(!parent)return null;
  const original=issueRecognitionCatalogSource({requestId:pin.head,sourceDigest:prior.recordedSourceDigest,basisDigest:prior.recordedBasisDigest},text,catalog,budget);
  if(original.status!=='issued')return null;
  try{
   const {bindRecognitionCalculatorQuery}=await import('./analyzer-recognition-calculator-binding.ts');
   const {prepareRecognitionDepositEdit}=await import('./analyzer-recognition-deposit-edit.ts');
   const verified=bindRecognitionCalculatorQuery(original.source,prior.recordedBasis,budget);
   if(verified.status!=='proven'||!isDeepStrictEqual(verified.node,parent.node)||
    !verified.obligations.some(row=>row.atom.role==='deposit.annualRate'&&row.atom.unit==='percent_per_year'&&!row.atom.normalization))
    return null;
   // C04 deposit accepts true only for the explicit monthly enumeration.
   return prepareRecognitionDepositEdit(source,basis,pin,parent,budget);
  }finally{retireRecognitionExtractionSource(original.source);}
 };
 const depositEditPredecessorLive=async(db:PoolClient,child:Verified)=>{
  if(!depositEditEnabled)return false;
  const {depositEditPin,depositEditDelta,exactRecognitionDepositReply}=await import('./analyzer-recognition-deposit-edit.ts');
  const pin=depositEditPin(child.recordedBasis);
  if(!pin||pin.head===child.checkpoint.head)return false;
  const budget=recognitionWorkBudget(performance.now()+1000,()=>performance.now());
  const prior=await readPublicationHead(db,pin);
  const parent=prior&&await depositEditParent(db,pin,prior,child.recordedBasis,budget);
  const actual=exactRecognitionDepositReply(child.stored.staged,child.stored.reply,child.recordedBasis,child.recordedBasisDigest,false,budget);
  return !!parent&&!!actual&&isDeepStrictEqual(actual.node,depositEditDelta(parent.node));
 };

 const percentageEditParent=async(db:PoolClient,pin:RecognitionCheckpoint,prior:Verified,basis:JsonObject,budget:Budget)=>{
  if(!percentageEditEnabled||prior.expected.depositEdit||!percentageSources.has(prior)||!await recognitionHasNoCommercialRows(db,userId,pin.head))return null;
  const {currentRecognitionPercentageEditParent}=await import('./analyzer-recognition-percentage-edit.ts');
  return currentRecognitionPercentageEditParent(prior,pin,basis,budget);
 };
 const percentageHistoryParent=async(db:PoolClient,pin:RecognitionCheckpoint,prior:Verified,basis:JsonObject,budget:Budget)=>{
  if(!percentageEditEnabled||prior.expected.depositEdit!==recognitionPercentageEditVersion||!await recognitionHasNoCommercialRows(db,userId,pin.head)||
    !await exactNativeEditPredecessorLive(db,prior))return null;
  const {currentRecognitionPercentageHistoryParent}=await import('./analyzer-recognition-percentage-history.ts');
  return currentRecognitionPercentageHistoryParent(prior,pin,basis,budget);
 };
 const prepareExactNativeEdit=async(db:PoolClient,pin:RecognitionCheckpoint,prior:Verified,source:RecognitionExtractionSource,basis:JsonObject,budget:Budget,
  catalog:Awaited<ReturnType<typeof yandexCatalogWithNameEvidence>>)=>{
  if(basis.depositEdit===recognitionDepositEditVersion)return prepareDepositEdit(db,pin,prior,source,basis,budget,catalog);
  if(basis.depositEdit===recognitionPercentageHistoryVersion){
   const parent=await percentageHistoryParent(db,pin,prior,basis,budget);
   if(!parent)return null;
   const {prepareRecognitionPercentageHistory}=await import('./analyzer-recognition-percentage-history.ts');
   return prepareRecognitionPercentageHistory(source,basis,parent,budget);
  }
  if(basis.depositEdit!==recognitionPercentageEditVersion)return null;
  const text=percentageSources.get(prior),parent=await percentageEditParent(db,pin,prior,basis,budget);
  if(!text||!parent)return null;
  const original=issueRecognitionCatalogSource({requestId:pin.head,sourceDigest:prior.recordedSourceDigest,basisDigest:prior.recordedBasisDigest},text,catalog,budget);
  if(original.status!=='issued')return null;
  try{
   const {bindRecognitionCalculatorQuery}=await import('./analyzer-recognition-calculator-binding.ts');
   const {prepareRecognitionPercentageEdit}=await import('./analyzer-recognition-percentage-edit.ts');
   const verified=bindRecognitionCalculatorQuery(original.source,prior.recordedBasis,budget);
   if(verified.status!=='proven'||!isDeepStrictEqual(verified.node,parent.node)||
    !verified.obligations.some(row=>row.atom.role==='scenario.base'&&row.atom.unit==='RUB'&&!row.atom.normalization))return null;
   return prepareRecognitionPercentageEdit(source,basis,pin,parent,budget);
  }finally{retireRecognitionExtractionSource(original.source);}
 };
 const exactNativeEditParent=async(db:PoolClient,pin:RecognitionCheckpoint,prior:Verified,basis:JsonObject,budget:Budget)=>{
  if(basis.depositEdit===recognitionDepositEditVersion)return depositEditParent(db,pin,prior,basis,budget);
  if(basis.depositEdit===recognitionPercentageEditVersion)return percentageEditParent(db,pin,prior,basis,budget);
  return null;
 };
 const exactNativeEditPredecessorLive=async(db:PoolClient,child:Verified):Promise<boolean>=>{
  if(child.expected.depositEdit===recognitionPercentageHistoryVersion){
   if(!percentageEditEnabled)return false;
   const api=await import('./analyzer-recognition-percentage-history.ts'),pin=api.percentageHistoryPin(child.recordedBasis);
   if(!pin||pin.head===child.checkpoint.head)return false;
   const prior=await readAtCheckpoint(db,pin,false,false);
   if(!prior||prior.expected.depositEdit!==recognitionPercentageEditVersion)return false;
   const budget=recognitionWorkBudget(performance.now()+1000,()=>performance.now());
   const parent=await percentageHistoryParent(db,pin,prior,child.recordedBasis,budget);
   return !!parent&&api.exactRecognitionHistoryDifferenceReply(child.stored.staged,child.stored.reply,
    child.recordedBasis,child.recordedBasisDigest,parent,budget);
  }
  if(child.expected.depositEdit===recognitionDepositEditVersion)return depositEditPredecessorLive(db,child);
  if(!percentageEditEnabled||child.expected.depositEdit!==recognitionPercentageEditVersion||!percentageSources.has(child))return false;
  const api=await import('./analyzer-recognition-percentage-edit.ts');
  const pin=api.percentageEditPin(child.recordedBasis);
  if(!pin||pin.head===child.checkpoint.head)return false;
  const budget=recognitionWorkBudget(performance.now()+1000,()=>performance.now());
  const prior=await readPublicationHead(db,pin);
  const parent=prior&&await percentageEditParent(db,pin,prior,child.recordedBasis,budget);
  const actual=api.exactRecognitionPercentageReply(child.stored.staged,child.stored.reply,child.recordedBasis,child.recordedBasisDigest,budget);
  return !!parent&&!!actual&&isDeepStrictEqual(actual.node,api.percentageEditDelta(parent.node,actual.parameters['scenario.percent'],actual.share!==null));
 };
 // Separate display authority for the one active deferred child. The
 // parent may be opened only at its authenticated immediate pin; no history scan.
 const contributionOrigin=async(db:PoolClient,prior:Verified,budget:Budget)=>{
  const raw=contributionSources.get(prior);
  if(!raw||!['savings_goal','goal_term'].includes(prior.stored.reply.answer.calculation?.kind??''))return null;
  let root:Verified|null=null;
  if(prior.expected.clarificationProtocol===savingsHorizonClarificationVersion||prior.expected.clarificationProtocol===goalRateClarificationVersion){
   const b=prior.recordedBasis,pin={version:recognitionCheckpointVersion,head:b.checkpointHead,mac:b.checkpointMac};
   if(!isRecognitionCheckpoint(pin)||pin.head===prior.checkpoint.head)return null;
   root=await readAtCheckpoint(db,pin,false,false);
   if(!root||!contributionSources.has(root)||root.recordedBasis.checkpointHead!==null)return null;
  }
  const names=await yandexCatalogWithNameEvidence(db,userId);
  const issued=issueRecognitionCatalogSource(raw.frame,raw.text,names,budget);
  if(issued.status!=='issued')return null;
  try{
   const api=await import('./analyzer-recognition-contribution-horizon.ts');
   if(!root)return api.proveContributionOrigin(prior,issued.source,budget);
   const from=contributionSources.get(root)!,first=issueRecognitionCatalogSource(from.frame,from.text,names,budget);
   if(first.status!=='issued')return null;
   try{return api.proveContributionOrigin(prior,issued.source,budget,{prior:root,source:first.source});}
   finally{retireRecognitionExtractionSource(first.source);}
  }finally{retireRecognitionExtractionSource(issued.source);}
 };
 const savingsTargetEditAnswer=async(db:PoolClient,active:RecognitionCheckpoint,verified:Verified,
  now:{workspace:{revision:string};accessRevision:string;erasureRevision:string;timezone:string})=>{
  const saved=editSources.get(verified),basis=verified.recordedBasis,e=verified.expected;
  if(!saved||!isDeepStrictEqual(active,verified.checkpoint)||!verified.currentPeriodComparisonPolicy||!verified.currentLedgerWindowPolicy||
    e.dataRevision!==now.workspace.revision||e.accessRevision!==now.accessRevision||e.erasureRevision!==now.erasureRevision||
    e.timezone!==now.timezone)return fail('AI_STATE_CHANGED');
  await guardGlobal(db,e,verified.inputGlobal);
  const cycle=await analyzerCycle(db,userId);
  if(!cycle||cycle.anchorExact!==basis.anchorAt||cycle.startExact!==basis.periodStart)return fail('AI_STATE_CHANGED');
  const native=await readPublicationHead(db,saved.receipt.descriptor.parent);
  if(!native||Object.hasOwn(native.expected,'savingsTargetEdit'))return fail('AI_STATE_CHANGED');
  const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
  const issued=issueRecognitionCatalogSource(saved.receipt.descriptor.frame,saved.text,await yandexCatalogWithNameEvidence(db,userId),budget);
  if(issued.status!=='issued')return fail('AI_STATE_CHANGED');
  try{
   const proof=proveRecognitionSavingsEditSource(issued.source,basis,budget);
   const origin=proof?.operation==='replace_horizon'||proof?.operation==='switch_tool'?await contributionOrigin(db,native,budget):null;
   const p=proof&&prepareRecognitionSavingsTargetEdit(proof,issued.source,basis,saved.receipt.descriptor.parent,native,budget,origin??undefined);
   const answer=p&&projectSavedSavingsTargetEdit(saved.receipt,p,basis,budget);
   return answer??fail('AI_STATE_CHANGED');
  }catch(error){if(error instanceof TypeError||error instanceof RecognitionWorkLimit)return fail('AI_STATE_CHANGED');throw error;}
  finally{retireRecognitionExtractionSource(issued.source);}
 };
 // Keep the new source bound to its true frame and actual predecessor. Only
 // the parent interpreter sees the explicitly pinned native checkpoint.
 const asNativeBasis=(basis:JsonObject,pin:RecognitionCheckpoint)=>{
  const {cashInspectionView:_view,...rest}=basis;
  return {...rest,checkpointHead:pin.head,checkpointMac:pin.mac};
 };
 const nativeProjection=(parent:Verified|null,pin:RecognitionCheckpoint,source:RecognitionExtractionSource,basis:JsonObject,budget:Budget)=>{
  const target=currentRecognitionCashScheduleParent(parent,pin,asNativeBasis(basis,pin));
  if(!target||!parent?.stored.staged.planDigest||!isCashInspectionMode(basis.cashInspectionView))return null;
  const proof=proveRecognitionCashInspectionSource(source,budget);
  if(!proof||!isIssuedRecognitionCashInspectionSource(proof,source,basis))return null;
  const view=proof.view==='shortage_days'?'cash_shortage_days':'cash_minimum_opening';
  if(view!==basis.cashInspectionView)return null;
  const projected=projectRecognitionCashInspection(proof,{forFrame:source.frame,...target},budget);
  if(!projected)return null;
  const presentation:Readonly<Pick<Answer,'text'|'calculation'>>=projected.calculation?
   Object.freeze({text:projected.text,calculation:projected.calculation}):Object.freeze({text:projected.text});
  // Only the data-free receipt is publishable. The presentation is transient
  // and is rebuilt under the same active-source and live-scope fences.
  return {receipt:freezeRecognitionValue({version:recognitionSavedViewVersion,view,frame:source.frame,
    parent:pin,parentPlanDigest:parent.stored.staged.planDigest} satisfies RecognitionSavedViewReceipt),presentation};
 };
 const readSavedCashProjection=async(db:PoolClient,previous:Verified,native:Verified|null,budget:Budget)=>{
  const saved=cashSources.get(previous);if(!saved)return null;
  const source=issueRecognitionCatalogSource(saved.receipt.frame,saved.text,await yandexCatalogWithNameEvidence(db,userId),budget);
  if(source.status!=='issued')return null;
  try{
   const projection=nativeProjection(native,saved.receipt.parent,source.source,previous.recordedBasis,budget);
   return projection&&isDeepStrictEqual(projection.receipt,saved.receipt)?projection:null;
  }finally{retireRecognitionExtractionSource(source.source);}
 };
 // Called with actual, current active head from the locked conversation, for
 // both initial admission and final C10. A prior view may identify *one*
 // directly signed native result, never an arbitrary recursive receipt chain.
 const prepareCashInspection=async(db:PoolClient,active:RecognitionCheckpoint,previous:Verified,source:RecognitionExtractionSource,basis:JsonObject,budget:Budget)=>{
  if(!isDeepStrictEqual(active,previous.checkpoint)||active.head!==basis.checkpointHead||active.mac!==basis.checkpointMac||
   !previous.currentLedgerWindowPolicy||!previous.currentPeriodComparisonPolicy)return null;
  const saved=cashSources.get(previous);
  if(!saved)return nativeProjection(previous,active,source,basis,budget);
  const pin=saved.receipt.parent,native=await readPublicationHead(db,pin);
  if(!native||cashSources.has(native)||previous.recordedAt>String(basis.asOf)||
   !await readSavedCashProjection(db,previous,native,budget))return null;
  return nativeProjection(native,pin,source,basis,budget);
 };
 // Never interpret stored reply.answer alone as display permission. Check
 // exact active head + fresh workspace, globals and cycle before projecting.
 const cashInspectionAnswer=async(db:PoolClient,active:RecognitionCheckpoint,verified:Verified,
  now:{workspace:{revision:string};accessRevision:string;erasureRevision?:string;timezone:string})=>{
  const saved=cashSources.get(verified);
  if(!saved||!isDeepStrictEqual(active,verified.checkpoint)||!verified.currentPeriodComparisonPolicy||!verified.currentLedgerWindowPolicy||
   verified.expected.dataRevision!==now.workspace.revision||verified.expected.timezone!==now.timezone||
   verified.expected.accessRevision!==now.accessRevision||verified.expected.erasureRevision!==now.erasureRevision)return fail('AI_STATE_CHANGED');
  await guardGlobal(db,verified.expected,verified.inputGlobal);
  const {analyzerCycle}=await import('./analyzer.ts'),cycle=await analyzerCycle(db,userId);
  if(!cycle||cycle.anchorExact!==verified.recordedBasis.anchorAt||cycle.startExact!==verified.recordedBasis.periodStart)return fail('AI_STATE_CHANGED');
  const native=await readPublicationHead(db,saved.receipt.parent);
  if(!native||cashSources.has(native))return fail('AI_STATE_CHANGED');
  const p=await readSavedCashProjection(db,verified,native,recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
  if(!p)return fail('AI_STATE_CHANGED');
  return {...verified.stored.reply.answer,...p.presentation};
 };
 const projectResultExplanation=async(db:PoolClient,source:RecognitionExtractionSource,basis:JsonObject,pin:RecognitionCheckpoint,
  native:Verified,budget:Budget,catalog?:Awaited<ReturnType<typeof yandexCatalogWithNameEvidence>>)=>{
  if(basis.depositExplanationView===recognitionLoanPairComparisonView){
   const {proveRecognitionLoanPairComparisonSource,presentRecognitionLoanPairComparison}=await import('./analyzer-recognition-loan-pair-view.ts');
   if(!loanTermsEnabled||!proveRecognitionLoanPairComparisonSource(source,basis,budget)||
     !isAuthenticatedRecognitionPublication(native)||!isDeepStrictEqual(pin,native.checkpoint)||
     pin.head!==basis.checkpointHead||pin.mac!==basis.checkpointMac||
     native.expected.loanTermsVersion!==loanTermsGapVersion||!native.expected.loanTermsTargetDigest||
     native.stored.reply.result.status!=='ok'||native.stored.reply.result.understandingCalls!==0||
     native.callState||native.hasDependencies||!native.stored.staged.planDigest||
     native.stored.staged.execution?.status!=='ok'||!isDeepStrictEqual(native.stored.staged.execution.metrics,{invocations:2,materializations:0})||
     native.recordedAt>String(basis.asOf)||!recognitionHasUnfilteredLedgerScope(native.recordedBasis)||
     ['ownerId','chatId','chatEpoch','generation','dataRevision','erasureRevision','accessRevision','timezone','globalRevision',
      'globalSnapshotDigest','anchorAt','periodStart','registryHash','semanticHash','planHash','promptHash','policyVersion','certificate']
      .some(k=>native.recordedBasis[k]===undefined||!isDeepStrictEqual(native.recordedBasis[k],basis[k]))||
     !await loanTermsPredecessorLive(db,native))return null;
   await guardGlobal(db,native.expected,native.inputGlobal);
   const report=native.stored.reply.answer.report,presentation=report&&presentRecognitionLoanPairComparison(report);
   return presentation?{receipt:freezeRecognitionValue({version:recognitionSavedViewVersion,view:recognitionLoanPairComparisonView,
    frame:source.frame,parent:pin,parentPlanDigest:native.stored.staged.planDigest} satisfies RecognitionSavedViewReceipt),presentation}:null;
  }
  if(isRecognitionLoanExplanationView(basis.depositExplanationView)){
   const original=nativeLoanExplanationSources.get(native);
   if(!original)return null;
   const rebound=issueRecognitionCatalogSource(original.frame,original.text,catalog??await yandexCatalogWithNameEvidence(db,userId),budget);
   if(rebound.status!=='issued')return null;
   try{
    const {prepareRecognitionLoanExplanation}=await import('./analyzer-recognition-loan-explanation.ts');
    return prepareRecognitionLoanExplanation(source,basis,pin,native,rebound.source,budget);
   }finally{retireRecognitionExtractionSource(rebound.source);}
  }
  const {prepareRecognitionDepositExplanation}=await import('./analyzer-recognition-deposit-explanation.ts');
  return prepareRecognitionDepositExplanation(source,basis,pin,native,budget,verifiedOwnedChoiceChildren.has(native));
 };
 const readSavedResultExplanation=async(db:PoolClient,previous:Verified,native:Verified,budget:Budget,
  catalog:Awaited<ReturnType<typeof yandexCatalogWithNameEvidence>>)=>{
  const saved=resultExplanationSources.get(previous);if(!saved||resultExplanationSources.has(native))return null;
  const original=issueRecognitionCatalogSource(saved.receipt.frame,saved.text,catalog,budget);
  if(original.status!=='issued')return null;
  try{
   const fresh=await projectResultExplanation(db,original.source,previous.recordedBasis,saved.receipt.parent,native,budget,catalog);
   return fresh&&isDeepStrictEqual(fresh.receipt,saved.receipt)?fresh:null;
  }finally{retireRecognitionExtractionSource(original.source);}
 };
 // A repeat may cross exactly one verified read-only view to the same
 // directly pinned native root. There is no history scan or traversal.
 const prepareResultExplanationView=async(db:PoolClient,active:RecognitionCheckpoint,previous:Verified,
  source:RecognitionExtractionSource,basis:JsonObject,budget:Budget)=>{
  if(!isAuthenticatedRecognitionPublication(previous)||!isDeepStrictEqual(active,previous.checkpoint)||
   active.head!==basis.checkpointHead||active.mac!==basis.checkpointMac||!previous.currentLedgerWindowPolicy||!previous.currentPeriodComparisonPolicy||
   previous.recordedAt>String(basis.asOf)||!isRecognitionResultExplanationView(basis.depositExplanationView))return null;
  const saved=resultExplanationSources.get(previous);
  if(!saved)return projectResultExplanation(db,source,basis,active,previous,budget);
  if(saved.receipt.view===recognitionLoanPairComparisonView||basis.depositExplanationView===recognitionLoanPairComparisonView||
     recognitionResultExplanationOwner(saved.receipt.view)!==recognitionResultExplanationOwner(basis.depositExplanationView))return null;
  const parent=await readPublicationHead(db,saved.receipt.parent),catalog=await yandexCatalogWithNameEvidence(db,userId);
  if(!parent||!await readSavedResultExplanation(db,previous,parent,budget,catalog))return null;
  return projectResultExplanation(db,source,basis,saved.receipt.parent,parent,budget,catalog);
 };
 const resultExplanationAnswer=async(db:PoolClient,active:RecognitionCheckpoint,verified:Verified,
  now:{workspace:{revision:string};accessRevision:string;erasureRevision?:string;timezone:string})=>{
  const saved=resultExplanationSources.get(verified),b=verified.recordedBasis,e=verified.expected;
  if(!saved||!isDeepStrictEqual(active,verified.checkpoint)||!verified.currentPeriodComparisonPolicy||!verified.currentLedgerWindowPolicy||
   e.dataRevision!==now.workspace.revision||e.timezone!==now.timezone||e.accessRevision!==now.accessRevision||
   e.erasureRevision!==now.erasureRevision)return fail('AI_STATE_CHANGED');
  await guardGlobal(db,e,verified.inputGlobal);
  const cycle=await analyzerCycle(db,userId);
  if(!cycle||cycle.anchorExact!==b.anchorAt||cycle.startExact!==b.periodStart)return fail('AI_STATE_CHANGED');
  const parent=await readPublicationHead(db,saved.receipt.parent);
  const display=parent&&await readSavedResultExplanation(db,verified,parent,recognitionWorkBudget(performance.now()+3000,()=>performance.now()),
    await yandexCatalogWithNameEvidence(db,userId));
  if(!display)return fail('AI_STATE_CHANGED');
  return {...verified.stored.reply.answer,...display.presentation};
 };
 // Neither a cash view nor another chart may stand in for the one direct native loan.
 const prepareLoanScheduleView=async(db:PoolClient,active:RecognitionCheckpoint,previous:Verified,source:RecognitionExtractionSource,basis:JsonObject,budget:Budget,
  catalog?:Awaited<ReturnType<typeof yandexCatalogWithNameEvidence>>)=>{
  if((basis.loanScheduleView!==undefined&&basis.loanScheduleView!==recognitionLoanScheduleView)||!isDeepStrictEqual(active,previous.checkpoint)||
   active.head!==basis.checkpointHead||active.mac!==basis.checkpointMac||loanSources.has(previous)||cashSources.has(previous))return null;
  const {prepareRecognitionLoanScheduleView}=await import('./analyzer-recognition-loan-schedule-view.ts');
  if(previous.expected.clarificationProtocol!==loanRateCadenceClarificationVersion)
   return prepareRecognitionLoanScheduleView(source,basis,active,previous,budget);
  const completed=cadenceTexts.get(previous),p=previous.recordedBasis;
  const pin={version:recognitionCheckpointVersion,head:p.checkpointHead,mac:p.checkpointMac};
  if(!completed||!isRecognitionCheckpoint(pin)||pin.head===active.head)return null;
  const original=await readPublicationHead(db,pin),saved=original&&cadenceTexts.get(original);
  if(!original||!saved)return null;
  const names=catalog??await yandexCatalogWithNameEvidence(db,userId);
  const q=issueRecognitionCatalogSource(saved.frame,saved.text,names,budget);
  if(q.status!=='issued')return null;
  try{
   const a=issueRecognitionCatalogSource(completed.frame,completed.text,names,budget);
   if(a.status!=='issued')return null;
   try{
    const {proveRecognitionLoanScheduleCadenceLineage}=await import('./analyzer-recognition-native-view-parent.ts');
    const proof=proveRecognitionLoanScheduleCadenceLineage(previous,original,q.source,a.source,budget);
    return proof?prepareRecognitionLoanScheduleView(source,basis,active,previous,budget,undefined,proof):null;
   }finally{retireRecognitionExtractionSource(a.source);}
  }finally{retireRecognitionExtractionSource(q.source);}
 };
 const loanScheduleAnswer=async(db:PoolClient,active:RecognitionCheckpoint,verified:Verified,
  now:{workspace:{revision:string};accessRevision:string;erasureRevision?:string;timezone:string})=>{
  const saved=loanSources.get(verified),b=verified.recordedBasis,e=verified.expected;
  if(!saved||!isDeepStrictEqual(active,verified.checkpoint)||!verified.currentPeriodComparisonPolicy||!verified.currentLedgerWindowPolicy||
   e.dataRevision!==now.workspace.revision||e.timezone!==now.timezone||e.accessRevision!==now.accessRevision||e.erasureRevision!==now.erasureRevision||
   saved.receipt.parent.head!==b.checkpointHead||saved.receipt.parent.mac!==b.checkpointMac)return fail('AI_STATE_CHANGED');
  await guardGlobal(db,e,verified.inputGlobal);
  const cycle=await analyzerCycle(db,userId);
  if(!cycle||cycle.anchorExact!==b.anchorAt||cycle.startExact!==b.periodStart)return fail('AI_STATE_CHANGED');
  const native=await readPublicationHead(db,saved.receipt.parent);
  if(!native||loanSources.has(native)||cashSources.has(native))return fail('AI_STATE_CHANGED');
  const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
  const names=await yandexCatalogWithNameEvidence(db,userId);
  const opened=issueRecognitionCatalogSource(saved.receipt.frame,saved.text,names,budget);
  if(opened.status!=='issued')return fail('AI_STATE_CHANGED');
  try{
   const fresh=await prepareLoanScheduleView(db,saved.receipt.parent,native,opened.source,b,budget,names);
   if(!fresh||!isDeepStrictEqual(saved.receipt,fresh.receipt))return fail('AI_STATE_CHANGED');
   return {...verified.stored.reply.answer,...fresh.presentation};
  }finally{retireRecognitionExtractionSource(opened.source);}
 };
 // Only the active already verified head can yield detached historical text.
 const historicalDisplay=async(db:PoolClient,headId:string,verified:Awaited<ReturnType<typeof readPublication>>,
  now:{workspace:{revision:string};accessRevision:string;erasureRevision?:string;timezone:string})=>{
  if(verified.expected.ownedChoiceVersion||verified.expected.depositEdit||verified.expected.recurringHistoryAdapter||verified.expected.expenseCategoryAdapter||verified.expected.purchaseAmountAdapter||verified.expected.expenseLoanFixture||headId!==verified.checkpoint.head||verified.expected.recognitionScopeVersion!==1||verified.callState||
   verified.expected.timezone!==now.timezone||verified.expected.accessRevision!==now.accessRevision||
   !pgRevision(verified.expected.dataRevision)||!pgRevision(now.workspace.revision)||BigInt(verified.expected.dataRevision)>=BigInt(now.workspace.revision)||
   !recognitionHasUnfilteredLedgerScope(verified.recordedBasis)||typeof verified.recordedBasis.erasureRevision!=='string'||
   verified.recordedBasis.erasureRevision!==now.erasureRevision||
   verified.stored.staged.execution?.status!=='ok')return fail('AI_STATE_CHANGED');
  const recipe=ledgerRecipeFromPublication(verified);
  if(!recipe||recipe.bankId)return fail('AI_STATE_CHANGED');
  await guardGlobal(db,verified.expected,verified.inputGlobal);
  const readAt=(await db.query('SELECT clock_timestamp() AS now')).rows[0].now as Date;
  const signed=verified.recordedBasis;
  const savedBasis={scope,scopeKey:signed.globalSnapshotDigest,accessRevision:signed.accessRevision,
   erasureRevision:signed.erasureRevision,registryVersion:signed.registryVersion,registryHash:signed.registryHash,
   policyVersion:signed.policyVersion,zone:signed.timezone,dataRevision:signed.dataRevision,
   asOf:verified.recordedAt,now:verified.recordedAt};
  // Current scope digest was freshly compared under guardGlobal. The
  // current registry/policy was also used to verify the persisted HMAC.
  const currentBasis={...savedBasis,accessRevision:now.accessRevision,erasureRevision:now.erasureRevision,
   zone:now.timezone,dataRevision:now.workspace.revision,asOf:readAt.toISOString(),now:readAt.toISOString()};
  const view=historicalRecognitionTextDisplay(verified.stored.reply,savedBasis,currentBasis,verified.stored.staged.execution);
  if(!view)return fail('AI_STATE_CHANGED');
  return view;
 };
 const exactSectionHistory=async(db:PoolClient,previous:Verified)=>{
  const {recognitionSectionChainEditLimit}=await import('./analyzer-recognition-section-chain.ts');
  const history:Verified[]=[];
  let current=previous;
  const visited=new Set<string>();
  while(current.expected.sectionChainEdit===recognitionSectionChainEditVersion||current.expected.sectionChainRestore===recognitionSectionChainRestoreVersion){
   if(history.length>=recognitionSectionChainEditLimit||visited.has(current.checkpoint.head))return null;
   visited.add(current.checkpoint.head);history.push(current);
   const restored=current.expected.sectionChainRestore===recognitionSectionChainRestoreVersion,label=current.sectionReportLabel;
   const pin=restored?{version:recognitionCheckpointVersion,head:current.expected.checkpointHead,mac:current.expected.checkpointMac}:label?.origin;
   if(!isRecognitionCheckpoint(pin))return null;
   const parent=await readPublicationHead(db,pin);
   if(!parent||(restored?!parent.sectionReportLabel:!label||parent.stored.staged.planDigest!==label.originPlanDigest))return null;
   current=parent;
  }
  if(current.recordedBasis.checkpointHead!==null||current.recordedBasis.checkpointMac!==null||
   current.expected.sectionChainRestore||current.stored.reply.answer.report?.version!=='cashneuro-report/1')return null;
  return [current,...history.reverse()];
 };
 const sectionChainPredecessorLive=async(db:PoolClient,child:Verified)=>{
  const pin={version:recognitionCheckpointVersion,head:child.expected.checkpointHead,mac:child.expected.checkpointMac};
  if(!isRecognitionCheckpoint(pin))return false;
  const prior=await readPublicationHead(db,pin);
  if(!prior)return false;
  if(child.expected.sectionChainRestore)return !!prior.sectionReportLabel&&!!await exactSectionHistory(db,prior);
  if(child.expected.sectionChainEdit!==recognitionSectionChainEditVersion)return false;
  // Legacy signed edits without a label keep their prior replay rule.
  return !child.sectionReportLabel||child.sectionReportLabel.originPlanDigest===prior.stored.staged.planDigest&&
    !!await exactSectionHistory(db,prior);
 };
 const readSectionChainEdit=async(db:PoolClient,active:RecognitionCheckpoint,previous:Verified,source:RecognitionExtractionSource,basis:JsonObject,budget:Budget,
  catalog?:Awaited<ReturnType<typeof yandexCatalogWithNameEvidence>>)=>{
  // The only addresses are the active checkpoint and its authenticated predecessors.
  if(!isDeepStrictEqual(active,previous.checkpoint)||active.head!==basis.checkpointHead||active.mac!==basis.checkpointMac)return null;
  const restore=basis.sectionChainRestore===recognitionSectionChainRestoreVersion;
  if(restore){
   const {requestedRecognitionSectionReportLabel}=await import('./analyzer-recognition-section-chain.ts');
   if(!previous.sectionReportLabel||previous.sectionReportLabel.label!==requestedRecognitionSectionReportLabel(source.evidence.text))return null;
  }else if(basis.sectionChainEdit!==recognitionSectionChainEditVersion)return null;
  const history=await exactSectionHistory(db,previous),originPlanDigest=previous.stored.staged.planDigest;
  if(!history||!originPlanDigest)return null;
  const records:{prior:Verified;source:RecognitionExtractionSource}[]=[];
  const close=()=>{for(const record of records)retireRecognitionExtractionSource(record.source);};
  try{
   const names=catalog??await yandexCatalogWithNameEvidence(db,userId);
   for(const prior of history){
    budget.tick();
    const requestId=prior.checkpoint.head;
    const row=(await db.query('SELECT request FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 AND chat_id=$3 AND chat_epoch=$4 AND generation=$5',
     [userId,requestId,scope.chatId,scope.chatEpoch,scope.generation])).rows[0];
    const text=row?.request?.body?.text;
    if(typeof text!=='string'||text.length!==prior.recordedSourceLength){close();return null;}
    const opened=issueRecognitionCatalogSource({requestId,sourceDigest:prior.recordedSourceDigest,basisDigest:prior.recordedBasisDigest},text,names,budget);
    if(opened.status!=='issued'){close();return null;}
    records.push({prior,source:opened.source});
   }
   const {prepareRecognitionSectionChainEdit}=await import('./analyzer-recognition-section-chain-edit.ts');
   const chain=await prepareRecognitionSectionChainEdit(records,source,basis,budget,restore);
   if(chain)return {chain,close,origin:active,originPlanDigest};
  }catch(e){close();throw e;}
  close();return null;
 };
 const currentGoalBudgetDigest=(v:Verified,accepted=false)=>{
  const saved=protectedLedgerSources.get(v);return saved?.receipt.view===(accepted?recognitionApplicationGoalBudgetAdoptionView:recognitionApplicationGoalBudgetView)&&isAuthenticatedRecognitionPublication(v)?recognitionDigest(saved.receipt):null;
 };
 return {readConfirmedGoalEditSource,currentGoalBudgetClockPins,currentGoalBudgetDigest,reopenGoalAdvice,readApplicationRelationSelection,readApplicationOperationSelection,contributionOrigin,recognitionBasis,prepareLedgerView,protectedLedgerTotalOrigin,protectedLedgerViewAnswer,checkUnifiedFreshTopicParent,recheckUnifiedFreshTopicReplay,guardGlobal,checkDependencies,readPublication,readPublicationHead,ownedChoiceParent,ownedChoiceDisclosureCurrent,prepareExactNativeEdit,exactNativeEditParent,exactNativeEditPredecessorLive,percentageHistoryParent,depositEditParent,loanTermsParent,loanTermsPredecessorLive,loanTermsActiveInformation,readSectionChainEdit,sectionChainPredecessorLive,prepareCashInspection,cashInspectionAnswer,prepareLoanScheduleView,loanScheduleAnswer,prepareResultExplanationView,resultExplanationAnswer,savingsTargetEditAnswer,calculatorGapFromPublication,ledgerRecipeFromPublication,ledgerRefreshRecipeFromPublication,ledgerMerchantRegroupRecipeFromPublication,groupedPeriodRecipeFromPublication,ledgerPeriodPair,historicalDisplay};
}
