import type {recognitionExpenseLoanWindowVersion} from './analyzer-recognition-expense-loan-fixture.ts';
import {uuid} from '../../../packages/finance-core/src/model.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
export const nextStoreVersion='cashneuro-next-store/1';
export const recognitionCheckpointVersion='cashneuro-recognition-checkpoint/1';
export const recognitionLedgerSumLabels=Object.freeze({
 income:'Доходы',
 expenses:'Расходы',
 loan_payments:'Выплаты по кредитам',
 loan_principal:'Погашение основного долга',
 loan_costs:'Затраты по кредитам',
 fees:'Комиссии',
} as const);
export type RecognitionLedgerSumMetric=keyof typeof recognitionLedgerSumLabels;
export function isRecognitionLedgerSumMetric(value:unknown):value is RecognitionLedgerSumMetric{
 return typeof value==='string'&&Object.hasOwn(recognitionLedgerSumLabels,value);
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
export const savingsHorizonClarificationVersion='cashneuro-recognition-scalar-gap/2';
export const savingsHorizonClarificationNotice='ANALYZER_SAVINGS_HORIZON_REQUIRED';
export const loanRateCadenceClarificationVersion='cashneuro-recognition-scalar-cadence-gap/1';
export const loanRateCadenceClarificationNotice='ANALYZER_LOAN_RATE_CADENCE_REQUIRED';
export type StrictCalculatorProtocol=typeof savingsHorizonClarificationVersion|typeof loanRateCadenceClarificationVersion;
export const isStrictCalculatorProtocol=(v:unknown):v is StrictCalculatorProtocol=>
 v===savingsHorizonClarificationVersion||v===loanRateCadenceClarificationVersion;
export type CashInspectionMode='cash_shortage_days'|'cash_minimum_opening';
export const isCashInspectionMode=(v:unknown):v is CashInspectionMode=>v==='cash_shortage_days'||v==='cash_minimum_opening';
export const recognitionLoanScheduleView='loan_payment_interest_chart' as const;
export type RecognitionLoanScheduleView=typeof recognitionLoanScheduleView;
export const recognitionSavingsTargetEditVersion='cashneuro-recognition-savings-target-edit/1';
export const recognitionSectionChainRestoreVersion='cashneuro-recognition-section-chain-restore/1' as const;
export const recognitionSectionChainEditVersion='cashneuro-recognition-section-chain-edit/1' as const;
export const purchaseAmountAdapterVersion='cashneuro-recognition-purchase-amount/1';
export const expenseCategoryAdapterVersion='cashneuro-recognition-expense-category-observation/1' as const;
export const recognitionDepositEditVersion='cashneuro-recognition-deposit-capitalization-edit/1' as const;
const depositEditScopeFields=['recognitionScopeVersion','checkpointHead','checkpointMac','dataRevision',
 'accessRevision','erasureRevision','globalRevision','timezone','depositEdit'] as const;
/** A deposit continuation cannot carry another storage lane or an unknown
 * stamp. Shape only: the reader must still prove revisions and the signed parent. */
export function hasExactRecognitionDepositEditScope(value:unknown):value is Record<typeof depositEditScopeFields[number],unknown>{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||
  Object.keys(value).length!==depositEditScopeFields.length||!depositEditScopeFields.every(k=>Object.hasOwn(value,k)))return false;
 const e=value as Record<string,unknown>;
 return e.recognitionScopeVersion===1&&e.depositEdit===recognitionDepositEditVersion;
}
export const recurringHistoryAdapterVersion='cashneuro-recognition-recurring-history-synthetic/1' as const;
export type Expected={recurringHistoryAdapter?:typeof recurringHistoryAdapterVersion;expenseCategoryAdapter?:typeof expenseCategoryAdapterVersion;depositEdit?:typeof recognitionDepositEditVersion;loanTermsVersion?:typeof loanTermsGapVersion;loanTermsTargetDigest?:string;sectionChainRestore?:typeof recognitionSectionChainRestoreVersion;sectionChainEdit?:typeof recognitionSectionChainEditVersion;purchaseAmountAdapter?:typeof purchaseAmountAdapterVersion;expenseLoanFixture?:typeof recognitionExpenseLoanWindowVersion;savingsTargetEdit?:typeof recognitionSavingsTargetEditVersion;legacyReadSettingsRevision?:string;plannedObligationView?:'planned_obligation_list';cashInspectionView?:CashInspectionMode;loanScheduleView?:RecognitionLoanScheduleView;clarificationProtocol?:StrictCalculatorProtocol;checkpointMac:string|null;checkpointHead?:string|null;clarificationTargetDigest?:string;recognitionScopeVersion?:1;erasureRevision?:string;globalRevision:number;dataRevision:string;accessRevision:string;timezone:string};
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
