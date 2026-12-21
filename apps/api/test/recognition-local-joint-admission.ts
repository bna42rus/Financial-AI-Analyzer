import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {readRecognitionExplicitExpenseCompoundWriterSource} from '../src/analyzer-recognition-explicit-expense-compound-writer-source.ts';
import {selectRecognitionPrivateComparisonRoute,type RecognitionPrivateComparisonRoute}
 from '../src/analyzer-recognition-private-comparison-route.ts';
import {admitRecognitionScopedPublicConcept,readRecognitionScopedPublicConcept,
 type RecognitionScopedPublicConceptGrant} from '../src/analyzer-recognition-scoped-public-concept.ts';
import {recognitionDigest,type JsonObject} from '../src/analyzer-recognition-wire.ts';

type LocalRoute=Exclude<RecognitionPrivateComparisonRoute,{status:'deny'}>;
type Denial='invalid_probe'|'work_limit'|'conflicting_lanes'|'no_proven_lane'|'unapproved_scoped_writer_source';
export type RecognitionLocalJointAdmissionProbe=Readonly<
 {status:'deny';reason:Denial}|
 {status:'deterministic_candidate';route:LocalRoute}|
 {status:'scoped_mock_candidate';proof:RecognitionScopedPublicConceptGrant}
>;
const noCertificate=recognitionDigest(null);
const denied=(reason:Denial)=>Object.freeze({status:'deny' as const,reason});

/** Test-only disjoint C04 preflight; accepts only a nominal issued catalogue
 * request through the underlying closed selector. Every result is a mere
 * candidate. It cannot authorize a session, access, previous head, dispatch,
 * runtime, publication or replay. It never uses a configured script as text
 * evidence and never upgrades a failed deterministic route into a model call.
 *
 * The listener may subsequently match a scoped candidate to its exact
 * server-enrolled owner/session/chat/epoch/generation/ID/original, using a
 * native per-request synthetic grant. The existing scoped store must reissue
 * and independently re-prove C04 on the grant certificate's final basis.
 * The deterministic candidate must go through the full existing D56/D57
 * route (including live protected-predecessor checks). Replay follows
 * authenticated stored metadata only and never calls this function. */
export function probeRecognitionLocalJointAdmission(source:RecognitionExtractionSource,basis:JsonObject,
 budget:RecognitionWorkBudget):RecognitionLocalJointAdmissionProbe{
 if(basis.certificate!==noCertificate||Object.hasOwn(basis,'protectedLedgerView')||
    Object.hasOwn(basis,'protectedComparisonProfile')||source.frame.basisDigest!==recognitionDigest(basis))return denied('invalid_probe');
 let limited=false;
 const shared:RecognitionWorkBudget={tick(amount){
  if(limited)throw new RecognitionWorkLimit();
  try{budget.tick(amount);}
  catch(error){if(error instanceof RecognitionWorkLimit)limited=true;throw error;}
 }};
 try{
  const local=selectRecognitionPrivateComparisonRoute(source,basis,shared);
  if(limited||local.status==='deny'&&local.reason==='work_limit')return denied('work_limit');
  if(local.status==='deny'&&local.reason!=='out_of_closed_allowlist')return denied(
   local.reason==='ambiguous_route'?'conflicting_lanes':local.reason==='unproved_comparison'?'no_proven_lane':'invalid_probe');
  // Independently prove the explicit two-clause scope. In particular a generic
  // C04 income concept draft can exist, but is not writable by the D48 C10
  // expense-only projection. Reject before any reservation or mock delivery.
  const scoped=admitRecognitionScopedPublicConcept(source,basis,shared);
  const scope=scoped&&readRecognitionScopedPublicConcept(scoped,source,basis);
  if(limited)return denied('work_limit');
  if(local.status!=='deny')return scope?denied('conflicting_lanes'):Object.freeze({status:'deterministic_candidate',route:local});
  if(!scoped||!scope)return denied('no_proven_lane');
  if(!readRecognitionExplicitExpenseCompoundWriterSource(scoped,source,basis,shared))
   return denied(limited?'work_limit':'unapproved_scoped_writer_source');
  return Object.freeze({status:'scoped_mock_candidate',proof:scoped});
 }catch(error){if(error instanceof RecognitionWorkLimit)return denied('work_limit');throw error;}
}
