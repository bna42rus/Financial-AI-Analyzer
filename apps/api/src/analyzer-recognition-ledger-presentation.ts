import { isDeepStrictEqual } from 'node:util';
import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { bindRecognitionLedgerQuery, verifyRecognitionLedgerCandidate } from './analyzer-recognition-ledger-binding.ts';
import { bindRecognitionPresentationEnvelope, isIssuedRecognitionPresentationEnvelope } from './analyzer-recognition-presentation-envelope.ts';
import type { RecognitionPresentationEnvelope, RecognitionTextDetail } from './analyzer-recognition-presentation-envelope.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

type Ledger = Extract<ReturnType<typeof bindRecognitionLedgerQuery>, {status:'proven'}>;
type Pending = Readonly<{ core: Ledger; envelope: RecognitionPresentationEnvelope }>;
const sources = new WeakMap<Pending, RecognitionExtractionSource>();

export function bindRecognitionLedgerPresentation(source: RecognitionExtractionSource, basis: JsonObject, budget: RecognitionWorkBudget) {
  const envelope = bindRecognitionPresentationEnvelope(source, budget);
  if (!envelope) return null;
  const core = bindRecognitionLedgerQuery(source, basis, budget, { ...envelope.core, id: 'ledger-total' }, undefined, envelope);
  if (core.status !== 'proven' || core.mode !== 'standalone' || core.node.operation !== 'sum') return null;
  const pending = Object.freeze({ core, envelope });
  sources.set(pending, source);
  return pending;
}
export function recognitionLedgerPresentationLive(pending: Pending, source: RecognitionExtractionSource) {
  return sources.get(pending) === source && isIssuedRecognitionPresentationEnvelope(pending.envelope, source);
}

type Coverage = Parameters<typeof compareRecognitionCoverage>[0];
const hard: Coverage['hard'] = { schema:'pass', registry:'pass', access:'pass', roles:'pass', calendar:'pass',
  logic:'pass', dependencies:'pass', presentation:'pass', effects:'pass' };
const textPresentation = (detail:RecognitionTextDetail): JsonObject => ({format:'text', detail});

/** In-process projection contains verified input semantics, not data, IDs,
 * prior messages or a model-controlled execution field. */
export function recognitionLedgerPresentationProjection(pending: Pending): JsonObject {
  const {id: _id, ...task}=pending.core.expectedTask;
  return { kind:'verified_read_only_core', task, permittedPresentation: {
    format:'text', detail:['short','normal'], scope:'optional_quoted_presentation_only',
  } };
}

export const recognitionLedgerStyleProjectionCandidate='family:ledger';
/** The registered family stays intact. The proof already fixes the financial
 * task and whole source; the model may choose presentation or abstain, never
 * an account, period, metric, effect, result or another operation. */
export function projectRecognitionLedgerStyle(pending:Pending,source:RecognitionExtractionSource,needs:readonly Readonly<{id:string}>[]) {
 if(needs.length!==1||needs[0]?.id!=='request'||pending.envelope.detail!=='interpret'||
  !recognitionLedgerPresentationLive(pending,source)||pending.core.mode!=='standalone'||pending.core.node.operation!=='sum')return null;
 return {candidates:[recognitionLedgerStyleProjectionCandidate],complete:true,canValidate:true,fullSource:true,
  context:[recognitionLedgerPresentationProjection(pending)],requiredFeatures:[]};
}

/** A missing certificate cannot discard a known financial request for an
 * optional style wish. The core stays proved; no parsed style is claimed.
 * The current deterministic text formatter's ordinary detail is the policy,
 * not a new assertion in Semantic/9. Never call after an attempted delivery. */
export function defaultRecognitionLedgerPresentation(pending: Pending, source: RecognitionExtractionSource,
  budget: RecognitionWorkBudget) {
  if (pending.envelope.detail !== 'interpret' || !recognitionLedgerPresentationLive(pending,source) ||
      !verifyRecognitionLedgerCandidate(pending.core,pending.core.expectedTask,budget)) return null;
  return freezeRecognitionValue({ ...pending.core, textDetail:'normal' as const, presentationDefaulted:true as const });
}

export function verifyRecognitionLedgerPresentation(pending: Pending, source: RecognitionExtractionSource,
  candidate: JsonObject | null, budget: RecognitionWorkBudget) {
  if (!recognitionLedgerPresentationLive(pending, source)) return null;
  const model = pending.envelope.detail === 'interpret';
  if (model !== (candidate !== null)) return null;
  const { id, presentation, ...core } = candidate ?? pending.core.expectedTask;
  const requested = (presentation as JsonObject | undefined)?.detail;
  const detail = model ? requested : pending.envelope.detail;
  if ((detail !== 'short' && detail !== 'normal') ||
      candidate && ((id !== undefined && id !== 't1') || !isDeepStrictEqual(presentation, textPresentation(detail))) ||
      !verifyRecognitionLedgerCandidate(pending.core, { ...core, id: pending.core.node.id }, budget)) return null;

  // The core check above already verified every hard claim and exact span
  // by comparing original evidence with the normalized Financial Semantic.
  // C04 upgrades *only* this residual presentation claim. Never call the
  // grammar complete for open prose or report a model interpretation as true.
  const textAtom = { branch:pending.core.node.id, owner:'ledger', kind:'presentation',
    path:['presentation'], normalized:textPresentation(detail), role:'answer_text_detail',
    unit:null, polarity:'positive', scope:'render_only' } as const;
  const obligations = model ? [] : [{ id:'presentation-detail', atom:textAtom, ...pending.envelope.value }];
  const interpretation = compareRecognitionCoverage({ original:source.evidence.text, obligations,
    claims:[{ occurrence:'presentation-detail', atom:textAtom, ...(model?{}:{sourceObligations:['presentation-detail']}) }],
    origins:[], issues:[], hard, grammarComplete:!model, model, readOnlyInterpretation:true, materialAlternative:false }, budget);
  if (interpretation.proof !== (model ? 'model_only' : 'true')) return null;
  const semantic = decodeRecognitionSemantic(JSON.stringify({tasks:[{...pending.core.expectedTask,presentation:textPresentation(detail)}]}));
  return freezeRecognitionValue({ ...pending.core, expectedTask:semantic.tasks[0]!, semantic,
    node:{ ...pending.core.node, proof:interpretation.proof }, obligations:[...pending.core.obligations,...obligations],
    textDetail:detail });
}
