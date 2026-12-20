import { metricContributorDigest } from '../src/analyzer-recognition-metric-selection.ts';
import { isDeepStrictEqual } from 'node:util';
import { localRecognitionRouteTrace } from './recognition-local-route-evidence.ts';
import { recordDeliveredCoverage } from '../../../scripts/analyzer-recognition-release-accounting.ts';
import type { Pool } from 'pg';
import type { NextRecognitionPublicationReply, NextRecognitionStaged } from '../src/analyzer-next-store.ts';
import { isDeliveredRecognitionHttpStages } from '../src/analyzer-recognition-engine.ts';
import type { RecognitionHttpStageObservation } from '../src/analyzer-recognition-engine.ts';
import { recognitionPublicationVersion } from '../src/analyzer-recognition-publication.ts';
import type { RecognitionPublicationReceipt } from '../src/analyzer-recognition-publication.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';

type LocalRequest = Readonly<{
 id: string; chatId: string; chatEpoch: string; generation: string; globalRevision: number; text: string;
}>;
type HttpObservation = Readonly<{ statusCode: number; json(): unknown }>;
type Committed = {
 state: string;
 clock: string;
 timezone: string;
 reply: NextRecognitionPublicationReply;
 stored: { reply: NextRecognitionPublicationReply; staged: NextRecognitionStaged };
 publication: RecognitionPublicationReceipt;
 callCount: number;
 reservationCount: number;
};

// Finance-domain records in the disposable fixture, not chat, quota, auth,
// secrets or unrelated users. The declaration is part of the evidence.
const financialScope = Object.freeze([
 'workspace', 'account', 'account_alias', 'action', 'budget', 'category', 'category_binding',
 'component', 'counterparty', 'counterparty_alias', 'ingestion_batch', 'ingestion_file', 'link', 'obligation', 'obligation_settlement',
 'observation_account', 'observation_counterparty', 'observation_peer_account', 'rule',
 'source_observation', 'transaction',
]);
const financialSql = financialScope.map(table =>
 'SELECT \'' + table + '\' AS relation, coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), \'[]\'::jsonb)::text AS contents' +
 ' FROM finance.' + table + ' t WHERE user_id = $1').join(' UNION ALL ') + ' ORDER BY relation';

const invalid = (): never => { throw TypeError('OFFLINE_RECOGNITION_HTTP_OBSERVATION_INVALID'); };
const digest = /^[a-f0-9]{64}$/u;

async function financeSnapshot(owner: Pick<Pool, 'query'>, actor: string) {
 // Keep the PostgreSQL-side JSON as text. Parsing it into JS would lose
 // precision for money represented by a SQL bigint outside JS safe integers.
 const { rows } = await owner.query<{ relation: string; contents: string }>(financialSql, [actor]);
 if (rows.length !== financialScope.length || rows.some(row => typeof row.contents !== 'string')) return invalid();
 return recognitionDigest(rows);
}

type ObservedLane = 'local' | 'synthetic_parser';
type VerifyView = (stored: Committed['stored'], publication: RecognitionPublicationReceipt,
 observed: NextRecognitionPublicationReply, stageCount: number) => Promise<boolean>;

function matchingStages(stages: readonly RecognitionHttpStageObservation[], lane: ObservedLane,
 publication: RecognitionPublicationReceipt, staged: NextRecognitionStaged) {
 if (stages.length && !isDeliveredRecognitionHttpStages(stages)) return invalid();
 if (stages.some(s=>s.requestId!==publication.requestId||s.basisDigest!==publication.basisDigest||
     s.sourceDigest!==publication.sourceDigest)) return invalid();
 const plan=stages.find(s=>s.stage==='compiled_plan');
 const semantic=stages.find(s=>s.stage==='verified_synthetic_semantic'||s.stage==='verified_local_semantic');
 const coordinator=stages.find(s=>s.stage==='coordinator_trace');
 const selectionStage=stages.find(s=>s.stage==='verified_metric_selection');
 const coordinatorTrace=coordinator?.trace;
 if(coordinator&&(stages.at(-1)!==coordinator||coordinatorTrace?.stages.at(-1)?.stage!=='committed'))return invalid();
 const semanticStage=lane==='local'?'verified_local_semantic':'verified_synthetic_semantic';
 if (stages.length!==Number(!!plan)+Number(!!semantic)+Number(!!coordinator)+Number(!!selectionStage)||semantic&&semantic.stage!==semanticStage||
     semantic&&plan&&stages.indexOf(plan)<=stages.indexOf(semantic)) return invalid();
 // The original single-root certificate has one source proof. New compound
 // envelopes carry the ordered set; the first alias cannot substitute for others.
 const proofs=(row: {sourceProof: {node: unknown}; sourceProofs?: readonly {node: unknown}[]})=>{
  const list=row.sourceProofs??[row.sourceProof];
  if(!list.length||!isDeepStrictEqual(row.sourceProof,list[0]))return invalid();
  return list;
 };
 const proofNodes=plan&&proofs(plan).map(p=>p.node);
 if (plan&&(plan.planDigest!==publication.planDigest||recognitionDigest(plan.plan)!==plan.planDigest||
     !isDeepStrictEqual(plan.nodes,staged.outcomes.flatMap(o=>o.nodes??[]))||
     !isDeepStrictEqual(plan.nodes,proofNodes)&&!matchesClosedHistoryObservation(plan,semantic,staged))) return invalid();
 if (plan&&semantic&&!isDeepStrictEqual(proofs(plan),proofs(semantic))) return invalid();
 const selection=selectionStage?.selection;
 if(selectionStage){
  const roots=staged.execution?.outputs, root=roots?.length===1?roots[0]:undefined;
  const output=root?.outputs.length===1?root.outputs[0]:undefined, fact=output?.fact;
  const b=selectionStage.selection.binding;
  if(lane!=='local'||!plan||!coordinator||stages.indexOf(plan)>=stages.indexOf(selectionStage)||
   stages.indexOf(selectionStage)>=stages.indexOf(coordinator)||!root||!output||!fact||fact.quality==='unavailable'||
   b.requestId!==publication.requestId||b.basisDigest!==publication.basisDigest||b.planDigest!==publication.planDigest||
   b.stepId!==root.id||b.queryDigest!==fact.provenance.queryDigest||b.metric!==fact.provenance.metric||
   b.bankId!==fact.provenance.bankId||
   fact.provenance.metricContributorsDigest!==selectionStage.selection.digest||
   metricContributorDigest(b,selectionStage.selection.operationIds)!==selectionStage.selection.digest)return invalid();
 }
 return {coordinatorTrace, ...(plan?{plan}:{}),...(semantic?{semantic}:{}),...(selection?{selectionCoverage:selection}:{})};
}

/** This graph has one lexical Semantic task, not two. The hidden node is
 * admissible evidence only as the private, exactly scoped C04/C09 binding
 * consumed by that one task and confirmed by the signed C10 execution. */
function matchesClosedHistoryObservation(
 plan:Extract<RecognitionHttpStageObservation,{stage:'compiled_plan'}>,
 semantic:Extract<RecognitionHttpStageObservation,{stage:'verified_synthetic_semantic'|'verified_local_semantic'}>|undefined,
 staged:NextRecognitionStaged,
){
 if(semantic?.stage!=='verified_local_semantic'||semantic.mode!=='percentage_history_difference'||
    plan.sourceProofs.length!==1||semantic.sourceProofs.length!==1||semantic.semantic.tasks.length!==1||
    plan.nodes.length!==2||plan.bindings.length!==1||plan.plan.steps.length!==2||plan.pruned.length||plan.blocked.length)return false;
 const [hidden,visible]=plan.nodes,[b]=plan.bindings,[pin,computation]=plan.plan.steps;
 if(!visible||!b||!pin||!computation||!isDeepStrictEqual(plan.sourceProofs[0]?.node,visible)||
  !isDeepStrictEqual(hidden,{id:'_ctx1',action:'read',subject:'report',operation:'history_pin',internal:true,visible:false,
   proof:'true',requestedOutputs:['history.value']})||visible.internal||visible.visible!==true||visible.action!=='compute'||
  visible.subject!=='financial_concept'||visible.operation!=='custom_formula_money'||
  !isDeepStrictEqual(plan.visibleRoots,[visible.id])||!isDeepStrictEqual(plan.plan.outputs,[{ref:visible.id,output:'result.display'}])||
  !isDeepStrictEqual(pin,{id:'_ctx1',action:'read',source:'exec:read:report:history_pin'})||
  !isDeepStrictEqual(computation,{id:visible.id,action:'compute',operation:'exec:compute:financial_concept:custom_formula_money',inputs:visible.parameters})||
  !isDeepStrictEqual(visible.parameters?.['formula.operandA'],{ref:'_ctx1',output:'history.value'})||
  !isDeepStrictEqual(semantic.semantic.tasks[0],semantic.sourceProof.expectedTask))return false;
 const ref={ref:'h1',output:'percentage.share'},params=semantic.sourceProof.expectedTask.parameters;
 const refs=semantic.sourceProof.obligations.filter(o=>o.atom.kind==='reference'),execution=staged.execution,render=execution?.outputs[0];
 const d=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
 return !!params&&typeof params==='object'&&!Array.isArray(params)&&isDeepStrictEqual(params['formula.operandA'],ref)&&
  refs.length===1&&refs[0]!.atom.role==='previous_percentage_share'&&isDeepStrictEqual(refs[0]!.atom.normalized,ref)&&
  b.producer==='_ctx1'&&b.consumer===visible.id&&b.output==='history.value'&&isDeepStrictEqual(b.path,['inputs','formula.operandA'])&&
  b.proof?.version==='cashneuro-recognition-percentage-history-difference/1'&&Object.keys(b.proof).length===5&&
  d(b.proof.parentPlanDigest)&&d(b.proof.sourceFactDigest)&&b.proof.role==='money'&&b.proof.unit==='RUB'&&
  execution?.status==='ok'&&isDeepStrictEqual(execution.metrics,{invocations:2,materializations:1})&&
  isDeepStrictEqual(execution.nodeStates,[['_ctx1','ok'],[visible.id,'ok']])&&execution.outputs.length===1&&
  render?.id===visible.id&&render.status==='ok'&&render.outputs.length===1&&render.outputs[0]?.key==='result.display'&&
  render.outputs[0].fact.quality==='exact'&&render.outputs[0].fact.provenance.historyFactDigest===b.proof.sourceFactDigest;
}

/**
 * Test-only adapter for the existing disposable authenticated HTTP fixture.
 * Start immediately before the first request, finish immediately after its
 * response. Use only its isolated no-egress local or mock-parser test runtime,
 * not a replay or a production/operator pool. Associate frozen test-turn IDs
 * separately. This adapter captures actual data and does not grade artifacts.
 */
async function beginRecognitionHttpObservation(
 owner: Pick<Pool, 'query'>, actor: string, input: LocalRequest, lane: ObservedLane,
) {
 const request = Object.freeze({ id: input.id, chatId: input.chatId, chatEpoch: input.chatEpoch, generation: input.generation,
  globalRevision: input.globalRevision, text: input.text });
 const financialBeforeHash = await financeSnapshot(owner, actor);
 let finished = false;
 const start = performance.now(); // after before-state collection, immediately before the fixture sends HTTP
 return async (response: HttpObservation, stages: readonly RecognitionHttpStageObservation[] = [], verifyView?: VerifyView) => {
  const durationMs = performance.now()-start; // before any post-response DB reads
  if (finished || response.statusCode !== 200) return invalid();
  finished = true;
  const observed = response.json() as NextRecognitionPublicationReply;
  const dispatches = lane==='local' ? 0 : 1;
  if (observed?.id !== request.id || observed.result?.replayed !== false || observed.result.understandingCalls !== dispatches ||
     !observed.answer || (observed.result.planDigest !== null &&
                          (typeof observed.result.planDigest !== 'string' || !digest.test(observed.result.planDigest)))) return invalid();

  const { rows } = await owner.query<Committed>(
   "SELECT r.state, r.input->>'now' AS clock, r.expected->>'timezone' AS timezone, r.reply, s.receipt->'result' AS stored," +
   " s.receipt->'conversation'->'publication' AS publication, jsonb_array_length(s.receipt->'calls') AS \"callCount\"," +
   " (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=r.user_id AND request_id=r.id) AS \"reservationCount\"" +
   ' FROM finance.analyzer_task_request r JOIN finance.assistant_run s ON s.user_id = r.user_id AND s.request_id = r.id' +
   ' WHERE r.user_id = $1 AND r.id = $2 AND r.chat_id = $3 AND r.chat_epoch = $4 AND r.generation = $5',
   [actor, request.id, request.chatId, request.chatEpoch, request.generation],
  );
  const row = rows[0], staged = row?.stored?.staged, publication = row?.publication;
  if (rows.length !== 1 || row?.state !== 'completed' || !row.clock || !row.timezone ||
      row.callCount !== dispatches || row.reservationCount !== dispatches ||
      !staged || !isDeepStrictEqual(row.reply, row.stored.reply) ||
      publication?.version !== recognitionPublicationVersion || publication.requestId !== request.id ||
      publication.sourceDigest !== recognitionDigest(request.text) ||
      publication.resultDigest !== recognitionDigest(row.stored) ||
      publication.planDigest !== observed.result.planDigest || staged.planDigest !== observed.result.planDigest) return invalid();
  // Saved views return a current projection of a signed parent. The child's
  // own signed receipt stores a descriptor and a redacted answer.
  const savedView = !isDeepStrictEqual(row.reply, observed);
  if(savedView&&(lane!=='local'||!verifyView||!await verifyView(row.stored,publication,observed,stages.length)))return invalid();

  const {coordinatorTrace,...artifacts} = matchingStages(stages, lane, publication, staged);
  const localRouteTrace=lane==='local'&&artifacts.plan&&artifacts.semantic&&coordinatorTrace?
   localRecognitionRouteTrace({requestId:request.id,timing:coordinatorTrace,durationMs,
    observedCallReceipts:row.callCount,observedReservations:row.reservationCount}):null;
  const financialAfterHash = await financeSnapshot(owner, actor);
  recordDeliveredCoverage(lane, stages, staged);
  return {
   requestId: request.id, paidCalls: 0 as const, financialBeforeHash, financialAfterHash,
   evidence: {
    request: { httpRequestId: request.id, text: request.text, chatId: request.chatId, chatEpoch: request.chatEpoch,
     generation: request.generation, globalRevision: request.globalRevision, actor, clock: row.clock, timezone: row.timezone },
    visibleResponse: { httpStatus: response.statusCode, body: observed },
    stageJournal: { requestState: row.state, observedCallReceipts: row.callCount, observedReservations: row.reservationCount,
     publication, outcomes: staged.outcomes, observedLane: lane,
     ...(savedView ? { verifiedSavedView:true as const } : {}),
     ...(coordinatorTrace?{coordinatorTrace}:{}), ...(localRouteTrace?{localRouteTrace}:{}),
     ...(lane==='synthetic_parser' ? { simulationUsage: { tokenIn: null, tokenOut: null, costRub: null } } : {}) },
    ...artifacts,
    ...(staged.execution===null ? {} : { execution: staged.execution }),
    effects: { scope: { actor, relations: financialScope }, beforeHash: financialBeforeHash, afterHash: financialAfterHash },
    // No runtime timing trace, full context or complete source/fault
    // receipts at this boundary. Unsupported or unseen stages stay absent.
   },
  };
 };
}

export function beginLocalRecognitionHttpObservation(owner: Pick<Pool, 'query'>, actor: string, input: LocalRequest) {
 return beginRecognitionHttpObservation(owner, actor, input, 'local');
}

export function beginSyntheticParserRecognitionHttpObservation(owner: Pick<Pool, 'query'>, actor: string, input: LocalRequest) {
 return beginRecognitionHttpObservation(owner, actor, input, 'synthetic_parser');
}
