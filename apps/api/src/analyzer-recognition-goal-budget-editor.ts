/** A source-only bridge; neither a new endpoint nor a C10 writer. Never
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
import {protectedApplicationConfirmedBudgetVersion,currentVerifiedAcceptedGoalBudget,inspectProtectedLedgerViewStage,type PreparedProtectedLedgerView} from './analyzer-recognition-protected-ledger-view.ts';
import {isRecognitionCheckpoint,recognitionApplicationGoalBudgetAdoptionView,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
export const recognitionConfirmedGoalEditProfile='cashneuro-recognition-confirmed-goal-editor/1' as const;
type Parent=NonNullable<Parameters<typeof import('./analyzer-recognition-merchant-bucket.ts').readRecognitionMerchantBucket>[1]>;
export function confirmedGoalEditScopeMatches(child:JsonObject,parent:JsonObject,receiptDigest:string){
 const a=recognitionHypotheticalClarificationScope(child),b=recognitionHypotheticalClarificationScope(parent);
 // The parent has already proved its exact C10 shape. Strip only the
 // fields that actually change in this transition: future/unknown mode
 // stamps cannot silently turn this source projection into a mixed grant.
 const common=(v:JsonObject,modes:readonly string[])=>Object.fromEntries(Object.entries(v).filter(([k])=>!['checkpointHead','checkpointMac','asOf',...modes].includes(k)));
 return !!a&&!!b&&same(a.stable,b.stable)&&a.asOf>=b.asOf&&child.confirmedGoalEditProfile===recognitionConfirmedGoalEditProfile&&
  child.confirmedGoalReceiptDigest===receiptDigest&&child.certificate===recognitionDigest(null)&&
  same(common(child,['confirmedGoalEditProfile','confirmedGoalReceiptDigest']),common(parent,['goalBudgetParentDigest','protectedLedgerView','protectedComparisonProfile']));
}
export async function bindConfirmedGoalEditSource(db:PoolClient,parent:Parent,prepared:PreparedProtectedLedgerView,original:GoalAdviceDraft,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isAuthenticatedRecognitionPublication(parent)||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis))return null;
 const r=prepared.receipt,digest=recognitionDigest(r),verified=inspectProtectedLedgerViewStage(parent.stored.staged,r.frame);
 if(verified.status!=='protected_view'||!same(verified.receipt,r))return null;
 const prior=await currentVerifiedAcceptedGoalBudget(db,prepared,basis,parent.checkpoint);
 if(!prior||parent.expected.protectedLedgerView!==recognitionApplicationGoalBudgetAdoptionView||r.view!==recognitionApplicationGoalBudgetAdoptionView||
  r.version!==protectedApplicationConfirmedBudgetVersion||r.frame.requestId!==parent.checkpoint.head||r.frame.sourceDigest!==parent.recordedSourceDigest||
  r.frame.basisDigest!==parent.recordedBasisDigest||!r.parent||prior.reviewDigest!==parent.expected.goalBudgetParentDigest||
  !isRecognitionCheckpoint(parent.checkpoint)||!same(parent.checkpoint,{version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac})||
  parent.checkpoint.head===source.frame.requestId||r.parent.head===source.frame.requestId||source.frame.requestId===original.frame.requestId||
  prior.goalSubjectDigest!==recognitionDigest(original)||!confirmedGoalEditScopeMatches(basis,parent.recordedBasis,digest))return null;
 const edit=inspectConfirmedGoalEditLiterals(original,source,digest,prior.monthlyExpenseMinor,budget);
 if(!edit)return null;
 return freezeRecognitionValue({profile:recognitionConfirmedGoalEditProfile,frame:source.frame,parent:parent.checkpoint,originalSubjectDigest:prior.goalSubjectDigest,
  priorAcceptedDigest:prior.acceptedDigest,priorReceiptDigest:digest,edit});
}
