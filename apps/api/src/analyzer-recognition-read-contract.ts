import {recognitionStructuredCatalogueAnswerVersion} from '../../../packages/analyzer/src/types.ts';
import type {RecognitionExpenseCalculationWindowVersion} from './analyzer-recognition-exact-expense-calculation.ts';
import {uuid} from '../../../packages/finance-core/src/model.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';
export const nextStoreVersion='cashneuro-next-store/1';
export const recognitionCheckpointVersion='cashneuro-recognition-checkpoint/1';
export const recognitionLedgerSumLabels=Object.freeze({
 income:'Доходы',
 expenses:'Расходы',
 loan_payments:'Выплаты по кредитам',
 loan_principal:'Погашение основного долга',
 loan_costs:'Затраты по кредитам',
 fees:'Комиссии',
 difference:'Доходы за вычетом расходов',
 gross_expenses:'Валовые расходы до возвратов',
 expense_reductions:'Уменьшение расходов возвратами и возмещениями',
 refunds:'Возвраты за покупки',
 reimbursements:'Возмещения расходов',
 own_transfers:'Исходящие суммы между своими счетами',
 turnover:'Оборот по операциям',
 unresolved:'Сумма с неопределённым финансовым смыслом',
} as const satisfies Partial<Record<import('../../../packages/finance-core/src/metrics.ts').Metric,string>>);
export type RecognitionLedgerSumMetric=keyof typeof recognitionLedgerSumLabels;
export function isRecognitionLedgerSumMetric(value:unknown):value is RecognitionLedgerSumMetric{
 return typeof value==='string'&&Object.hasOwn(recognitionLedgerSumLabels,value);
}
const recognitionLedgerBanks=Object.freeze({tbank:'Т-Банк',sber:'Сбербанк',ozon:'Ozon Банк'} as const);
export type RecognitionLedgerBank=keyof typeof recognitionLedgerBanks;
export const isRecognitionLedgerBank=(value:unknown):value is RecognitionLedgerBank=>
 typeof value==='string'&&Object.hasOwn(recognitionLedgerBanks,value);
export const recognitionLedgerBankLabel=(bank:RecognitionLedgerBank)=>recognitionLedgerBanks[bank];
const json=(value:JsonValue|undefined):value is JsonObject=>!!value&&typeof value==='object'&&!Array.isArray(value);
/** Decode only a closed period optionally intersected with exactly one bank.
 * This is a structural check of a sealed condition, not any source/row authority. */
export function readRecognitionLedgerRows(rows:JsonValue|undefined){
 if(!json(rows))return null;
 const and=rows.and;
 if(and!==undefined&&(!Array.isArray(and)||and.length!==2||Object.keys(rows).length!==1))return null;
 const window=Array.isArray(and)?and[0]:rows;
 if(!json(window)||Object.keys(window).length!==3||window.field!=='period'||window.op!=='eq'||
    !json(window.value)||Object.keys(window.value).length!==2)return null;
 if(!Array.isArray(and))return {window,period:window.value,bank:undefined,bankCondition:undefined};
 const bankCondition=and[1];
 if(!json(bankCondition)||Object.keys(bankCondition).length!==3||bankCondition.field!=='bank'||bankCondition.op!=='eq'||
    !isRecognitionLedgerBank(bankCondition.value))return null;
 return {window,period:window.value,bank:bankCondition.value,bankCondition};
}
export type RecognitionCheckpoint=Readonly<{version:typeof recognitionCheckpointVersion;head:string;mac:string}>;
/** Metadata only from the last two adjacent signed, single-total publications.
 * No amount, row, user text, or standalone authority crosses this boundary. */
export type RecognitionLedgerPeriodPair=Readonly<{
 metric:RecognitionLedgerSumMetric;
 periods:readonly [Readonly<{start:string;end:string}>,Readonly<{start:string;end:string}>];
 chain:readonly [RecognitionCheckpoint,RecognitionCheckpoint];
}>;
export const loanTermsGapVersion='cashneuro-recognition-fixed-product-gap/1' as const;
export const loanTwoConfirmationsVersion='cashneuro-recognition-loan-two-confirmations/1' as const;
export type RecognitionLoanTermsVersion=typeof loanTermsGapVersion|typeof loanTwoConfirmationsVersion;
export const isRecognitionLoanTermsVersion=(v:unknown):v is RecognitionLoanTermsVersion=>
 v===loanTermsGapVersion||v===loanTwoConfirmationsVersion;
export const savingsHorizonClarificationVersion='cashneuro-recognition-scalar-gap/2';
export const savingsHorizonClarificationNotice='ANALYZER_SAVINGS_HORIZON_REQUIRED';
export const loanRateCadenceClarificationVersion='cashneuro-recognition-scalar-cadence-gap/1';
export const loanRateCadenceClarificationNotice='ANALYZER_LOAN_RATE_CADENCE_REQUIRED';
export const goalRateClarificationVersion='cashneuro-recognition-savings-rate-period/1';
export const goalRateClarificationNotice='ANALYZER_SAVINGS_RATE_PERIOD_REQUIRED';
export const financialPremiseClarificationVersion='cashneuro-recognition-declared-contract-premise/1' as const;
export const financialPremiseClarificationNotice='ANALYZER_CONTRACT_PREMISE_REQUIRED';
export const spendableIncomeClarificationVersion='cashneuro-recognition-spendable-income-basis/2' as const;
export const goalNetIncomeClarificationVersion='cashneuro-recognition-goal-income-basis/1';
// Applies to a new confirmation only, not subsequent replay of a completed result.
export const goalNetIncomeConfirmationWindowMs=15*60*1000;
export const goalNetIncomeClarificationNotice='ANALYZER_GOAL_NET_INCOME_REQUIRED';
export const isNetIncomeConfirmationProtocol=(v:unknown):v is typeof goalNetIncomeClarificationVersion|typeof spendableIncomeClarificationVersion=>v===goalNetIncomeClarificationVersion||v===spendableIncomeClarificationVersion;
export const isGoalConfirmationProtocol=(v:unknown):v is typeof goalNetIncomeClarificationVersion|typeof spendableIncomeClarificationVersion|typeof goalRateClarificationVersion|typeof financialPremiseClarificationVersion=>isNetIncomeConfirmationProtocol(v)||v===goalRateClarificationVersion||v===financialPremiseClarificationVersion;
export type StrictCalculatorProtocol=typeof financialPremiseClarificationVersion|typeof spendableIncomeClarificationVersion|typeof goalRateClarificationVersion|typeof goalNetIncomeClarificationVersion|typeof savingsHorizonClarificationVersion|typeof loanRateCadenceClarificationVersion;
export const isStrictCalculatorProtocol=(v:unknown):v is StrictCalculatorProtocol=>
 v===savingsHorizonClarificationVersion||v===loanRateCadenceClarificationVersion||isGoalConfirmationProtocol(v);
export type CashInspectionMode='cash_shortage_days'|'cash_minimum_opening';
export const isCashInspectionMode=(v:unknown):v is CashInspectionMode=>v==='cash_shortage_days'||v==='cash_minimum_opening';
export const recognitionLoanScheduleView='loan_payment_interest_chart' as const;
export const recognitionProtectedSubcategoryView='expense_subcategory_breakdown' as const;
export const recognitionProtectedCategoryComparisonView='expense_category_period_comparison' as const;
export const recognitionProtectedCategoryHistoryView='expense_category_history_growth' as const;
export const recognitionProtectedExpenseEntityComparisonView='expense_entity_period_comparison' as const;
export const recognitionUnifiedProtectedComparisonProfile='cashneuro-isolated-unified-ledger-comparison/1' as const;
export const recognitionProtectedComparisonFreshTopic='cashneuro-isolated-protected-fresh-ledger-topic/1' as const;
export const isUnifiedRecognitionProtectedComparisonView=(value:unknown):value is typeof recognitionProtectedCategoryComparisonView|
 typeof recognitionProtectedCategoryHistoryView|typeof recognitionProtectedExpenseEntityComparisonView=>
 value===recognitionProtectedCategoryComparisonView||value===recognitionProtectedCategoryHistoryView||
 value===recognitionProtectedExpenseEntityComparisonView;
export const recognitionApplicationGoalBudgetEditView='application_goal_budget_explicit_edit' as const;
export const recognitionApplicationGoalBudgetAdoptionView='application_goal_budget_confirmed_scenario' as const;
export const recognitionApplicationGoalBudgetView='application_goal_budget_diagnostic' as const;
export const recognitionApplicationCausalUnionView='application_causal_ledger_union' as const;
export const recognitionApplicationRelationSelectionView='application_relation_selection' as const;
export const recognitionApplicationScopedListView='application_scoped_operation_list' as const;
export const recognitionApplicationSubcategoryView='application_expense_subcategory_breakdown' as const;
export const recognitionApplicationNamedShareView='application_named_expense_category_share' as const;
export const isApplicationProtectedComparisonView=(value:unknown)=>isUnifiedRecognitionProtectedComparisonView(value)||value===recognitionApplicationNamedShareView||value===recognitionApplicationSubcategoryView||value===recognitionApplicationScopedListView||value===recognitionApplicationRelationSelectionView||value===recognitionApplicationCausalUnionView||value===recognitionApplicationGoalBudgetView||value===recognitionApplicationGoalBudgetAdoptionView||value===recognitionApplicationGoalBudgetEditView;
export type RecognitionProtectedLedgerView=typeof recognitionApplicationGoalBudgetEditView|typeof recognitionApplicationGoalBudgetAdoptionView|typeof recognitionApplicationGoalBudgetView|typeof recognitionApplicationCausalUnionView|typeof recognitionApplicationRelationSelectionView|typeof recognitionApplicationScopedListView|typeof recognitionApplicationSubcategoryView|typeof recognitionApplicationNamedShareView|'named_expense_category_share'|'selected_merchant_operations'|'merchant_report_total_operations'|
 'ledger_total_operations'|typeof recognitionProtectedSubcategoryView|typeof recognitionProtectedCategoryComparisonView|
 typeof recognitionProtectedCategoryHistoryView|typeof recognitionProtectedExpenseEntityComparisonView;
export const isRecognitionProtectedLedgerView=(value:unknown):value is RecognitionProtectedLedgerView=>
 value===recognitionApplicationGoalBudgetEditView||value===recognitionApplicationGoalBudgetAdoptionView||value===recognitionApplicationGoalBudgetView||value===recognitionApplicationCausalUnionView||value===recognitionApplicationRelationSelectionView||value===recognitionApplicationScopedListView||value===recognitionApplicationSubcategoryView||value===recognitionApplicationNamedShareView||value==='named_expense_category_share'||value==='selected_merchant_operations'||value==='merchant_report_total_operations'||value==='ledger_total_operations'||
 value===recognitionProtectedSubcategoryView||value===recognitionProtectedCategoryComparisonView||value===recognitionProtectedCategoryHistoryView||
 value===recognitionProtectedExpenseEntityComparisonView;
export type RecognitionLoanScheduleView=typeof recognitionLoanScheduleView;
export const recognitionSavingsTargetEditVersion='cashneuro-recognition-savings-target-edit/1';
export const recognitionSavingsAdditionsEditVersion='cashneuro-recognition-savings-additions-edit/1';
export const recognitionContributionHorizonEditVersion='cashneuro-recognition-contribution-horizon-edit/1';
export const recognitionGoalToolSwitchVersion='cashneuro-recognition-goal-tool-switch/1';
export const recognitionGoalToolReverseVersion='cashneuro-recognition-goal-tool-switch/2';
export const isRecognitionGoalToolSwitchVersion=(v:unknown):v is typeof recognitionGoalToolSwitchVersion|typeof recognitionGoalToolReverseVersion=>v===recognitionGoalToolSwitchVersion||v===recognitionGoalToolReverseVersion;
export type RecognitionSavingsEditVersion=typeof recognitionSavingsTargetEditVersion|typeof recognitionSavingsAdditionsEditVersion|typeof recognitionContributionHorizonEditVersion|typeof recognitionGoalToolSwitchVersion|typeof recognitionGoalToolReverseVersion;
export function isRecognitionSavingsEditVersion(value:unknown):value is RecognitionSavingsEditVersion{
 return value===recognitionSavingsTargetEditVersion||value===recognitionSavingsAdditionsEditVersion||value===recognitionContributionHorizonEditVersion||isRecognitionGoalToolSwitchVersion(value);
}
export function recognitionSavingsEditTextLimit(version:RecognitionSavingsEditVersion){
 return version===recognitionSavingsAdditionsEditVersion?4096:isRecognitionGoalToolSwitchVersion(version)?512:240;
}
export const recognitionSectionChainRestoreVersion='cashneuro-recognition-section-chain-restore/1' as const;
export const recognitionSectionChainEditVersion='cashneuro-recognition-section-chain-edit/1' as const;
export const purchaseAmountAdapterVersion='cashneuro-recognition-purchase-amount/1';
export const expenseCategoryAdapterVersion='cashneuro-recognition-expense-category-observation/1' as const;
export const recognitionDepositEditVersion='cashneuro-recognition-deposit-capitalization-edit/1' as const;
export const recognitionPercentageEditVersion='cashneuro-recognition-percentage-base-edit/1' as const;
export const recognitionPercentageHistoryVersion='cashneuro-recognition-percentage-history-difference/1' as const;
// Existing storage slot is named depositEdit. The values, not the legacy
// physical field name, distinguish the two exact hypothetical edit families.
export type RecognitionExactNativeEditVersion=typeof recognitionDepositEditVersion|typeof recognitionPercentageEditVersion|typeof recognitionPercentageHistoryVersion;
export const isRecognitionExactNativeEditVersion=(value:unknown):value is RecognitionExactNativeEditVersion=>
 value===recognitionDepositEditVersion||value===recognitionPercentageEditVersion||value===recognitionPercentageHistoryVersion;

const depositEditScopeFields=['recognitionScopeVersion','checkpointHead','checkpointMac','dataRevision',
 'accessRevision','erasureRevision','globalRevision','timezone','depositEdit'] as const;
/** A deposit continuation cannot carry another storage lane or an unknown
 * stamp. Shape only: the reader must still prove revisions and the signed parent. */
export function hasExactRecognitionDepositEditScope(value:unknown):value is Record<typeof depositEditScopeFields[number],unknown>{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||
  Object.keys(value).length!==depositEditScopeFields.length||!depositEditScopeFields.every(k=>Object.hasOwn(value,k)))return false;
 const e=value as Record<string,unknown>;
 return e.recognitionScopeVersion===1&&isRecognitionExactNativeEditVersion(e.depositEdit);
}
export const recurringHistoryAdapterVersion='cashneuro-recognition-recurring-history-synthetic/1' as const;
export type RecognitionDepositExplanationView='deposit_result_plain'|'deposit_result_formula';
export const isRecognitionDepositExplanationView=(v:unknown):v is RecognitionDepositExplanationView=>
 v==='deposit_result_plain'||v==='deposit_result_formula';
export type RecognitionLoanExplanationView='loan_result_plain'|'loan_result_formula';
// The existing saved-result explanation slot has a historical storage name.
export const recognitionLoanPairComparisonView='loan_pair_comparison' as const;
export type RecognitionResultExplanationView=RecognitionDepositExplanationView|RecognitionLoanExplanationView|typeof recognitionLoanPairComparisonView;
export const isRecognitionLoanExplanationView=(v:unknown):v is RecognitionLoanExplanationView=>
 v==='loan_result_plain'||v==='loan_result_formula';
export const isRecognitionResultExplanationView=(v:unknown):v is RecognitionResultExplanationView=>
 isRecognitionDepositExplanationView(v)||isRecognitionLoanExplanationView(v)||v===recognitionLoanPairComparisonView;
export const recognitionResultExplanationOwner=(v:unknown)=>
 isRecognitionDepositExplanationView(v)?'deposit':isRecognitionLoanExplanationView(v)||v===recognitionLoanPairComparisonView?'loan':null;
export const recognitionDepositCapitalizationChoice='cashneuro-recognition-deposit-capitalization-gap/1' as const;
export const recognitionLedgerOutputChoice='cashneuro-recognition-ledger-output-choice/1' as const;
export const recognitionCoordinatedLedgerChoice='cashneuro-recognition-coordinated-ledger-choice/1' as const;
export type RecognitionOwnedChoiceVersion=typeof recognitionDepositCapitalizationChoice|typeof recognitionLedgerOutputChoice|typeof recognitionCoordinatedLedgerChoice;
export const isRecognitionOwnedChoiceVersion=(x:unknown):x is RecognitionOwnedChoiceVersion=>
 x===recognitionDepositCapitalizationChoice||x===recognitionLedgerOutputChoice||x===recognitionCoordinatedLedgerChoice;
export const recognitionProposalDraftOutput='cashneuro-recognition-preview-only/1';
export const recognitionCatalogueDraftOutput='cashneuro-recognition-catalogue-preview/1';
export const recognitionTermsDraftOutput='cashneuro-recognition-catalogue-terms-preview/1';
export const recognitionBudgetDecisionPreview='cashneuro-recognition-budget-decision-preview/1';
export const recognitionRuleMatchPopulation='cashneuro-saved-operation-rule-match-population/1' as const;
export const recognitionStructuredCataloguePreview=recognitionStructuredCatalogueAnswerVersion;
export const recognitionStructuredCataloguePlaceholder='Подготовлено предложение. Для предпросмотра нужна повторная проверка текущих данных.';
export const recognitionRelationProposalPreview='cashneuro-recognition-relation-proposal-preview/1';
export const recognitionManagementPreview='cashneuro-recognition-management-preview/1';
export const recognitionFixedProposalPreview='cashneuro-recognition-fixed-proposal-preview/1';
export const isSelectionPreviewVersion=(v:unknown)=>v===recognitionProposalDraftOutput||v===recognitionFixedProposalPreview||v===recognitionRelationProposalPreview;
export const isCataloguePreviewVersion=(v:unknown)=>v===recognitionCatalogueDraftOutput||v===recognitionTermsDraftOutput||v===recognitionBudgetDecisionPreview||v===recognitionManagementPreview||v===recognitionStructuredCataloguePreview;
export type RecognitionPreviewVersion=typeof recognitionStructuredCataloguePreview|typeof recognitionRelationProposalPreview|typeof recognitionManagementPreview|typeof recognitionFixedProposalPreview|typeof recognitionBudgetDecisionPreview|typeof recognitionTermsDraftOutput|typeof recognitionCatalogueDraftOutput|typeof recognitionProposalDraftOutput;
export const recognitionPreviewStep=(v:RecognitionPreviewVersion)=>v===recognitionStructuredCataloguePreview?'change-structured-catalogue-proposal':v===recognitionRelationProposalPreview?'change-relation-selection-preview':v===recognitionManagementPreview?'change-management-preview':v===recognitionFixedProposalPreview?'change-fixed-selection-preview':v===recognitionBudgetDecisionPreview?'change-budget-plan-preview':v===recognitionTermsDraftOutput?'change-catalogue-terms-preview':v===recognitionCatalogueDraftOutput?'change-catalogue-preview':'change-selected-operations';
export const recognitionProposalDraftPlaceholder='Подготовлен черновик изменений. Для просмотра нужна актуальная выборка.';
export const applicationOperationListProfile='cashneuro-application-operation-list/1' as const;
export const clarificationFreshCalculatorVersion='cashneuro-recognition-clarification-fresh-calculator/1' as const;
export const clarificationCrossCalculatorVersion='cashneuro-recognition-clarification-fresh-calculator/2' as const;
export const isClarificationCalculatorOwner=(v:unknown):v is 'loan'|'deposit'|'savings_goal'|'goal_term'|'goal_budget_gap'=>
 v==='loan'||v==='deposit'||v==='savings_goal'||v==='goal_term'||v==='goal_budget_gap';
export const validClarificationFreshCalculatorExpected=(e:Expected)=>{
 const cross=e.clarificationFreshCalculator===clarificationCrossCalculatorVersion;
 const keys=['clarificationFreshCalculator','checkpointHead','checkpointMac','recognitionScopeVersion','globalRevision','dataRevision','accessRevision','erasureRevision','timezone',...(cross?['clarificationFreshCalculatorFromOwner']:[])];
 return (cross?isClarificationCalculatorOwner(e.clarificationFreshCalculatorFromOwner):e.clarificationFreshCalculator===clarificationFreshCalculatorVersion)&&
 e.recognitionScopeVersion===1&&pgRevision(e.erasureRevision)&&isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:e.checkpointHead,mac:e.checkpointMac})&&
 Object.keys(e).length===keys.length&&keys.every(k=>Object.hasOwn(e,k));
};
export const recognitionGoalAdvicePublicationVersion='cashneuro-recognition-goal-multi-parameter-publication/1' as const;
export const recognitionGoalAdviceEditPublicationVersion='cashneuro-recognition-goal-multi-parameter-publication/2' as const;
export type RecognitionGoalAdvicePublicationVersion=typeof recognitionGoalAdvicePublicationVersion|typeof recognitionGoalAdviceEditPublicationVersion;
export const isGoalAdvicePublicationVersion=(v:unknown):v is RecognitionGoalAdvicePublicationVersion=>v===recognitionGoalAdvicePublicationVersion||v===recognitionGoalAdviceEditPublicationVersion;
export const validGoalAdviceExpected=(e:Expected)=>{
 const target=Object.hasOwn(e,'goalAdviceTargetDigest'),edit=e.goalAdviceVersion===recognitionGoalAdviceEditPublicationVersion;
 const keys=['goalAdviceVersion','checkpointHead','checkpointMac','recognitionScopeVersion','globalRevision','dataRevision','accessRevision','erasureRevision','timezone',...(target?['goalAdviceTargetDigest']:[]),...(edit?['goalAdviceTransition']:[])];
 return isGoalAdvicePublicationVersion(e.goalAdviceVersion)&&(!edit||target&&(e.goalAdviceTransition==='edit'||e.goalAdviceTransition==='clarify'))&&e.recognitionScopeVersion===1&&pgRevision(e.erasureRevision)&&
  Object.keys(e).length===keys.length&&keys.every(k=>Object.hasOwn(e,k))&&(target?typeof e.goalAdviceTargetDigest==='string'&&/^[a-f0-9]{64}$/u.test(e.goalAdviceTargetDigest)&&isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:e.checkpointHead,mac:e.checkpointMac}):e.checkpointHead===null&&e.checkpointMac===null);
};
/** /1 cannot consume a /2 publication. /2 edits only complete exact
 * parent drafts; its clarifications only resolve a newly opened /2 question. */
export const validGoalAdviceTransition=(child:Expected,parent:Expected,parentMissing:boolean)=>
 child.goalAdviceVersion===recognitionGoalAdvicePublicationVersion?parent.goalAdviceVersion===recognitionGoalAdvicePublicationVersion&&parentMissing:
 child.goalAdviceVersion===recognitionGoalAdviceEditPublicationVersion&&isGoalAdvicePublicationVersion(parent.goalAdviceVersion)&&
  (child.goalAdviceTransition==='edit'?!parentMissing:child.goalAdviceTransition==='clarify'&&parent.goalAdviceVersion===recognitionGoalAdviceEditPublicationVersion&&parentMissing);
export type Expected={agentAuthority?:'action-owned/1'|'action-owned/2'|'action-owned/3'|'action-owned/4';agent?:Readonly<import('../../../packages/analyzer/src/agent/limits.ts').AgentLimits>;ruleMatchPopulation?:typeof recognitionRuleMatchPopulation;goalBudgetParentDigest?:string;goalAdviceVersion?:RecognitionGoalAdvicePublicationVersion;goalAdviceTargetDigest?:string;goalAdviceTransition?:'edit'|'clarify';clarificationFreshCalculator?:typeof clarificationFreshCalculatorVersion|typeof clarificationCrossCalculatorVersion;clarificationFreshCalculatorFromOwner?:string;proposalPreview?:RecognitionPreviewVersion;applicationOperationList?:typeof applicationOperationListProfile;protectedLedgerView?:RecognitionProtectedLedgerView;protectedComparisonProfile?:typeof recognitionUnifiedProtectedComparisonProfile;protectedComparisonFreshTopic?:typeof recognitionProtectedComparisonFreshTopic;ownedChoiceMerchantGroups?:true;ownedChoiceVersion?:RecognitionOwnedChoiceVersion;ownedChoiceTargetDigest?:string;ownedChoiceStandalone?:true;recurringHistoryAdapter?:typeof recurringHistoryAdapterVersion;expenseCategoryAdapter?:typeof expenseCategoryAdapterVersion;depositEdit?:RecognitionExactNativeEditVersion;loanTermsVersion?:RecognitionLoanTermsVersion;loanTermsTargetDigest?:string;sectionChainRestore?:typeof recognitionSectionChainRestoreVersion;sectionChainEdit?:typeof recognitionSectionChainEditVersion;purchaseAmountAdapter?:typeof purchaseAmountAdapterVersion;expenseLoanFixture?:RecognitionExpenseCalculationWindowVersion;savingsTargetEdit?:RecognitionSavingsEditVersion;legacyReadSettingsRevision?:string;plannedObligationView?:'planned_obligation_list';cashInspectionView?:CashInspectionMode;depositExplanationView?:RecognitionResultExplanationView;loanScheduleView?:RecognitionLoanScheduleView;clarificationProtocol?:StrictCalculatorProtocol;checkpointMac:string|null;checkpointHead?:string|null;clarificationTargetDigest?:string;recognitionScopeVersion?:1;erasureRevision?:string;globalRevision:number;dataRevision:string;accessRevision:string;timezone:string};
export const recognitionObservedPrefixMaxDays=3660;
export const pgRevision=(value:unknown):value is string=>typeof value==='string'&&/^(?:0|[1-9][0-9]{0,18})$(?![\s\S])/u.test(value);
/** Call only after the actual issued source frame and its basis digest match. */
export function recognitionHasUnfilteredLedgerScope(basis:JsonObject):boolean {
 if(basis.globalSnapshotDigest===undefined&&basis.globalScope===undefined)return basis.globalRevision===0;
 return typeof basis.globalRevision==='number'&&Number.isSafeInteger(basis.globalRevision)&&basis.globalRevision>=0&&
  typeof basis.globalSnapshotDigest==='string'&&basis.globalSnapshotDigest.length===64&&/^[a-f0-9]{64}$/u.test(basis.globalSnapshotDigest)&&basis.globalScope==='unfiltered';
}
export const isRecognitionCheckpoint=(value:unknown):value is RecognitionCheckpoint=>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3)return false;
  const c=value as RecognitionCheckpoint;
  try{return c.version===recognitionCheckpointVersion&&uuid(c.head)===c.head&&typeof c.mac==='string'&&c.mac.length===64&&/^[a-f0-9]+$/u.test(c.mac);}
  catch{return false;}
 };

/** Closed, read-only subtype. No other operand or recovery mode may share a proposal's scope. */
export function validRecognitionProposalPreviewScope(e:Expected){
 const keys=['checkpointMac','checkpointHead','recognitionScopeVersion','globalRevision','dataRevision','accessRevision','erasureRevision','timezone','proposalPreview'];
 if(e&&Object.hasOwn(e,'ruleMatchPopulation')){if(e.ruleMatchPopulation!==recognitionRuleMatchPopulation||e.proposalPreview!==recognitionStructuredCataloguePreview)return false;keys.push('ruleMatchPopulation');}
 return !!e&&Object.keys(e).length===keys.length&&keys.every(k=>Object.hasOwn(e,k))&&e.recognitionScopeVersion===1&&
  (isSelectionPreviewVersion(e.proposalPreview)||isCataloguePreviewVersion(e.proposalPreview))&&pgRevision(e.erasureRevision)&&
  (e.proposalPreview===recognitionStructuredCataloguePreview?e.checkpointHead===null&&e.checkpointMac===null:isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:e.checkpointHead,mac:e.checkpointMac}));
}
