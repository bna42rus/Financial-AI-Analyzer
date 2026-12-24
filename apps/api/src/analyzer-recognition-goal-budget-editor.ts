/** The binding is source-only; the registered edit writer independently
 * reopens it at admission, publication and readback. Never
 * manufacture an old GoalAdvice checkpoint for a confirmed historical value.
 * The root publication, reviewed data and accepted assumption retain their
 * own digests. The caller must independently own the active HTTP lineage. */
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionHypotheticalClarificationScope} from './analyzer-recognition-calculator-binding.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isAuthenticatedRecognitionPublication} from './analyzer-recognition-publication-reader.ts';
import {inspectConfirmedGoalEditLiterals,type GoalAdviceDraft} from './analyzer-recognition-goal-multi-draft.ts';
import {protectedApplicationConfirmedBudgetVersion,currentVerifiedAcceptedGoalBudgetForEdit,inspectProtectedLedgerViewStage,type PreparedProtectedLedgerView} from './analyzer-recognition-protected-ledger-view.ts';
import {isRecognitionCheckpoint,recognitionUnifiedProtectedComparisonProfile,recognitionApplicationGoalBudgetEditView,recognitionApplicationGoalBudgetAdoptionView,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
const issuedEdits=new WeakMap<object,{source:RecognitionExtractionSource;basis:JsonObject}>();
export function currentConfirmedGoalEdit(e:object,source:RecognitionExtractionSource,basis:JsonObject){
 const m=issuedEdits.get(e);return !!m&&m.source===source&&m.basis===basis&&isIssuedRecognitionExtractionSource(source);
}
export const recognitionConfirmedGoalEditProfile='cashneuro-recognition-confirmed-goal-editor/1' as const;
type Parent=NonNullable<Parameters<typeof import('./analyzer-recognition-merchant-bucket.ts').readRecognitionMerchantBucket>[1]>;
export function confirmedGoalEditScopeMatches(child:JsonObject,parent:JsonObject,receiptDigest:string){
 const a=recognitionHypotheticalClarificationScope(child),b=recognitionHypotheticalClarificationScope(parent);
 // The parent has already proved its exact C10 shape. Strip only the
 // fields that actually change in this transition: future/unknown mode
 // stamps cannot silently turn this source projection into a mixed grant.
 const common=(v:JsonObject,modes:readonly string[])=>Object.fromEntries(Object.entries(v).filter(([k])=>!['checkpointHead','checkpointMac','asOf',...modes].includes(k)));
 const marked=['goalBudgetParentDigest','protectedLedgerView','protectedComparisonProfile'];
 const native=child.protectedLedgerView===recognitionApplicationGoalBudgetEditView&&child.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile&&child.goalBudgetParentDigest===receiptDigest;
 const sourceOnly=child.confirmedGoalEditProfile===recognitionConfirmedGoalEditProfile&&child.confirmedGoalReceiptDigest===receiptDigest;
 return !!a&&!!b&&same(a.stable,b.stable)&&a.asOf>=b.asOf&&native!==sourceOnly&&child.certificate===recognitionDigest(null)&&
  same(common(child,native?marked:['confirmedGoalEditProfile','confirmedGoalReceiptDigest']),common(parent,marked));
}
export async function bindConfirmedGoalEditSource(db:PoolClient,parent:Parent,prepared:PreparedProtectedLedgerView,original:GoalAdviceDraft,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,readbackChild?:Parent){
 if(!isAuthenticatedRecognitionPublication(parent)||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis))return null;
 const r=prepared.receipt,digest=recognitionDigest(r),verified=inspectProtectedLedgerViewStage(parent.stored.staged,r.frame);
 if(verified.status!=='protected_view'||!same(verified.receipt,r))return null;
 if(readbackChild&&(!isAuthenticatedRecognitionPublication(readbackChild)||readbackChild.checkpoint.head!==source.frame.requestId||readbackChild.recordedSourceDigest!==source.frame.sourceDigest||readbackChild.recordedBasisDigest!==source.frame.basisDigest))return null;
 const prior=await currentVerifiedAcceptedGoalBudgetForEdit(db,prepared,basis,parent.checkpoint,readbackChild);
 if(!prior||parent.expected.protectedLedgerView!==recognitionApplicationGoalBudgetAdoptionView||r.view!==recognitionApplicationGoalBudgetAdoptionView||
  r.version!==protectedApplicationConfirmedBudgetVersion||r.frame.requestId!==parent.checkpoint.head||r.frame.sourceDigest!==parent.recordedSourceDigest||
  r.frame.basisDigest!==parent.recordedBasisDigest||!r.parent||prior.reviewDigest!==parent.expected.goalBudgetParentDigest||
  !isRecognitionCheckpoint(parent.checkpoint)||!same(parent.checkpoint,{version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac})||
  parent.checkpoint.head===source.frame.requestId||r.parent.head===source.frame.requestId||source.frame.requestId===original.frame.requestId||
  prior.goalSubjectDigest!==recognitionDigest(original)||!confirmedGoalEditScopeMatches(basis,parent.recordedBasis,digest))return null;
 const edit=inspectConfirmedGoalEditLiterals(original,source,digest,prior.monthlyExpenseMinor,budget);
 if(!edit)return null;
 const result=freezeRecognitionValue({profile:recognitionConfirmedGoalEditProfile,frame:source.frame,parent:parent.checkpoint,originalSubjectDigest:prior.goalSubjectDigest,
  priorAcceptedDigest:prior.acceptedDigest,priorReceiptDigest:digest,edit});
 issuedEdits.set(result,{source,basis});return result;
}
