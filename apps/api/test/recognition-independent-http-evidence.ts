import { isDeepStrictEqual } from 'node:util';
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

function matchingStages(stages: readonly RecognitionHttpStageObservation[], lane: ObservedLane,
 publication: RecognitionPublicationReceipt, staged: NextRecognitionStaged) {
 if (stages.length && !isDeliveredRecognitionHttpStages(stages)) return invalid();
 if (stages.some(s=>s.requestId!==publication.requestId||s.basisDigest!==publication.basisDigest||
     s.sourceDigest!==publication.sourceDigest)) return invalid();
 const plan=stages.find(s=>s.stage==='compiled_plan');
 const semantic=stages.find(s=>s.stage==='verified_synthetic_semantic'||s.stage==='verified_local_semantic');
 const semanticStage=lane==='local'?'verified_local_semantic':'verified_synthetic_semantic';
 if (stages.length!==Number(!!plan)+Number(!!semantic)||semantic&&semantic.stage!==semanticStage||
     semantic&&plan&&stages.indexOf(plan)<=stages.indexOf(semantic)) return invalid();
 if (plan&&(plan.planDigest!==publication.planDigest||recognitionDigest(plan.plan)!==plan.planDigest||
     !isDeepStrictEqual(plan.nodes,staged.outcomes.flatMap(o=>o.nodes??[]))||
     !plan.nodes.some(n=>isDeepStrictEqual(n,plan.sourceProof.node)))) return invalid();
 if (plan&&semantic&&!isDeepStrictEqual(plan.sourceProof,semantic.sourceProof)) return invalid();
 return {...(plan?{plan}:{}),...(semantic?{semantic}:{})};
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
 return async (response: HttpObservation, stages: readonly RecognitionHttpStageObservation[] = []) => {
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
      !staged || !isDeepStrictEqual(row.reply, observed) || !isDeepStrictEqual(row.stored.reply, observed) ||
      publication?.version !== recognitionPublicationVersion || publication.requestId !== request.id ||
      publication.sourceDigest !== recognitionDigest(request.text) ||
      publication.resultDigest !== recognitionDigest(row.stored) ||
      publication.planDigest !== observed.result.planDigest || staged.planDigest !== observed.result.planDigest) return invalid();

  const artifacts = matchingStages(stages, lane, publication, staged);
  const financialAfterHash = await financeSnapshot(owner, actor);
  return {
   requestId: request.id, paidCalls: 0 as const, financialBeforeHash, financialAfterHash,
   evidence: {
    request: { httpRequestId: request.id, text: request.text, chatId: request.chatId, chatEpoch: request.chatEpoch,
     generation: request.generation, globalRevision: request.globalRevision, actor, clock: row.clock, timezone: row.timezone },
    visibleResponse: { httpStatus: response.statusCode, body: observed },
    stageJournal: { requestState: row.state, observedCallReceipts: row.callCount, observedReservations: row.reservationCount,
     publication, outcomes: staged.outcomes, observedLane: lane,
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
