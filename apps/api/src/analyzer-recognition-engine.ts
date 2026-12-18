import { isDeepStrictEqual } from 'node:util';
import { factDisplay } from '../../../packages/analyzer/src/fact-display.ts';
import { registryVersion } from '../../../packages/analyzer/src/registry.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import type { AssistantProvider } from './analyzer-assistant-provider.ts';
import { isIssuedRecognitionLedgerHead, runNextRecognitionPublicationRequest } from './analyzer-next-store.ts';
import type { NextRecognitionPublicationContext, RecognitionLedgerHead } from './analyzer-next-store.ts';
import { recognitionExecutionKey } from './analyzer-recognition-catalogue.ts';
import { recognitionContract } from './analyzer-recognition-dispatch.ts';
import type { RecognitionCertificate } from './analyzer-recognition-dispatch.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { bindRecognitionLedgerPeriodEdit, bindRecognitionLedgerQuery, verifyRecognitionLedgerCandidate } from './analyzer-recognition-ledger-binding.ts';
import { recognitionLedgerExecutionPorts } from './analyzer-recognition-ledger-execution.ts';
import type { SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import { coordinateRecognitionTurn } from './analyzer-recognition-turn.ts';
import type { RecognitionCoordinatorPorts } from './analyzer-recognition-turn.ts';
import { freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue, RecognitionSemantic } from './analyzer-recognition-wire.ts';
import { completionEndpoints } from './benchmark-transport.ts';
import { HttpError } from './types.ts';

type StoreArgs = Parameters<typeof runNextRecognitionPublicationRequest>;
type Staged = Parameters<RecognitionCoordinatorPorts<object>['commit']>[1];
type Branch = Awaited<ReturnType<RecognitionCoordinatorPorts<object>['bind']>>['branches'][number];
type PositiveLedgerProof = Extract<ReturnType<typeof bindRecognitionLedgerQuery>, { status: 'proven' }>;
type ObservationScope = Pick<SealedRecognitionPlan, 'requestId' | 'basisDigest' | 'sourceDigest'>;
type ObservedSourceProof = Pick<PositiveLedgerProof, 'expectedTask' | 'obligations' | 'node'>;
export type RecognitionHttpStageObservation = Readonly<ObservationScope & (
  { stage: 'verified_synthetic_semantic'; semantic: RecognitionSemantic; taskId: string; sourceProof: ObservedSourceProof } |
  { stage: 'verified_local_semantic'; semantic: RecognitionSemantic; mode: PositiveLedgerProof['mode']; sourceProof: ObservedSourceProof } |
  ({ stage: 'compiled_plan'; sourceProof: ObservedSourceProof } & Pick<SealedRecognitionPlan, 'plan' | 'planDigest' | 'registryHash' |
    'nodes' | 'bindings' | 'visibleRoots' | 'blocked' | 'pruned'>)
)>;
type StageObserver = (observations: readonly RecognitionHttpStageObservation[]) => void;

type MockParser = Readonly<{
  certificate: RecognitionCertificate;
  // This is a local parser fixture, not a provider credential/transport switch.
  complete: (body: string) => Promise<Response>;
  countTokens: RecognitionCoordinatorPorts<object>['countTokens'];
}>;
type Runtime = Readonly<{
  certificate: RecognitionCertificate | null;
  fetcher: typeof fetch;
  credentials: Readonly<{ apiKey: string }>;
  countTokens: RecognitionCoordinatorPorts<object>['countTokens'];
  beforePublication?: () => Promise<void>;
}>;
const testRuntimes = new WeakSet<Runtime>();
const stageObservers = new WeakMap<Runtime, StageObserver>();
const deliveredStageBundles = new WeakSet<readonly RecognitionHttpStageObservation[]>();

/** Correlate only the unchanged in-process bundle that the test sink received.
 * A structural copy cannot attest that these stages were actually observed. */
export function isDeliveredRecognitionHttpStages(value: readonly RecognitionHttpStageObservation[]): boolean {
  return deliveredStageBundles.has(value);
}

const refused = async (): Promise<never> => { throw new TypeError('ANALYZER_RECOGNITION_PATH_UNSUPPORTED'); };

/** No environment variable or HTTP header enables recognition. Only an
 * in-process test fixture can attach this capability to the authenticated API.
 * The optional mock is counterfactual coverage of parsing/transport only. */
export function createRecognitionHttpTestRuntime(
  mock?: MockParser, beforePublication?: () => Promise<void>, observeStages?: StageObserver,
): Runtime {
  const certificate = mock ? freezeRecognitionValue(structuredClone(mock.certificate)) : null;
  const complete = mock?.complete;
  const countTokens = mock?.countTokens ?? refused;
  const fetcher: typeof fetch = async (target, options) => {
    if (!certificate || !complete || String(target) !== certificate.endpoint || typeof options?.body !== 'string') return refused();
    return complete(options.body);
  };
  const runtime = Object.freeze({ certificate, fetcher, credentials: Object.freeze({ apiKey: 'synthetic-recognition-no-network' }), countTokens, beforePublication });
  testRuntimes.add(runtime);
  if (observeStages) stageObservers.set(runtime, observeStages);
  return runtime;
}
export type RecognitionHttpTestRuntime = ReturnType<typeof createRecognitionHttpTestRuntime>;

export function validateRecognitionHttpTestRuntime(runtime: Runtime, provider: AssistantProvider) {
  const { certificate } = runtime;
  if (!testRuntimes.has(runtime) || provider.environment !== 'test' || !provider.policy.projectId.startsWith('test/') ||
      certificate && (certificate.deploymentScope !== 'test' || certificate.provider !== 'cloud' ||
      certificate.endpoint !== completionEndpoints.cloud || !certificate.primaryProfileId || !certificate.revision ||
      !certificate.counterId || !certificate.templateHash ||
      certificate.model !== provider.model.bound.modelVersion || !isDeepStrictEqual(certificate.price, provider.policy.price) ||
      !isDeepStrictEqual(certificate.contract, recognitionContract))) {
    throw new TypeError('ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED');
  }
}

export function matchesRecognitionHttpBasis(basis: Readonly<JsonObject>, certificate: RecognitionCertificate | null): boolean {
  const required = {
    registryVersion: recognitionContract.registryVersion, registryHash: recognitionWire.registryHash,
    semanticHash: recognitionWire.semanticHash, planHash: recognitionWire.planHash, promptHash: recognitionWire.promptHash,
    policyVersion: recognitionWire.bytePolicy.version, certificate: recognitionDigest(certificate),
  };
  return Object.entries(required).every(([key, value]) => Object.hasOwn(basis, key) && basis[key] === value);
}

function detectorBranch(id: string, proof: PositiveLedgerProof | null, origin: 'local' | 'model', mockParser: boolean): Branch {
  const verified = !!proof && (origin === 'model' || !mockParser);
  return { id, facts: { origin, access: 'allowed', proof: verified ? 'true' : 'unknown',
    sourceIntact: !!proof, modelPermitted: !!proof && mockParser, budgetAvailable: !!proof && mockParser,
    proofPossible: !!proof, schemaOK: !!proof, catalogComplete: !!proof,
    representable: proof ? 'true' : 'unknown', action: 'compute' },
  nodes: verified ? [proof.node] : [] };
}
const ledgerTotalKey = 'report.total';
const ledgerKey = recognitionExecutionKey({ action: 'compute', subject: 'report', operation: 'sum' });
const integer = /^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u;
const object = (value: JsonValue | undefined): value is JsonObject => value !== null && value !== undefined &&
  typeof value === 'object' && !Array.isArray(value);

function answerFrom(staged: Staged, usedMock: boolean): Answer {
  const { execution } = staged;
  const fact = execution?.outputs.length === 1 && execution.outputs[0]?.outputs.length === 1 &&
    execution.outputs[0].outputs[0]?.key === ledgerTotalKey && execution.outputs[0].outputs[0].fact;
  if (!fact || fact.quality === 'unavailable') {
    return { registryVersion, mode: 'unavailable',
      text: execution ? 'Не могу подтвердить сумму по доступным выпискам за этот период.' :
        'Этот запрос не удалось подтвердить. В этом режиме доступна только общая сумма доходов или расходов за конкретный период.' };
  }
  const metric = fact.provenance.metric, period = fact.provenance.period;
  if (fact.type !== 'money' || fact.role !== 'money' || fact.provenance.unit !== 'RUB' || typeof fact.value !== 'string' ||
      !integer.test(fact.value) || (metric !== 'income' && metric !== 'expenses') ||
      !object(period) || typeof period.start !== 'string' || typeof period.end !== 'string') {
    throw new TypeError('ANALYZER_RECOGNITION_PRESENTATION_INVALID');
  }
  const label = metric === 'income' ? 'Доходы' : 'Расходы';
  return { registryVersion, mode: usedMock ? 'ai' : 'deterministic',
    text: label + ' по сохранённым операциям за период с ' + period.start + ' до ' + period.end + ' (не включая): ' +
      factDisplay(fact.value, 'money') + (fact.quality === 'partial' ? '. Полнота выписок не подтверждена.' :
        '. Сверено по известным счетам в рабочем пространстве.') };
}

function blockedStatus(detail: string): string {
  switch (detail) {
    case 'delivery_unknown': return 'ASSISTANT_DELIVERY_UNKNOWN';
    case 'cost_reconciliation_required': return 'AI_COST_RECONCILIATION_REQUIRED';
    case 'dispatch_busy': return 'ASSISTANT_DISPATCH_BUSY';
    case 'deadline_expired': return 'ASSISTANT_TURN_DEADLINE';
    default: return 'AI_STATE_CHANGED';
  }
}

const observedSourceProof = ({ expectedTask, obligations, node }: PositiveLedgerProof): ObservedSourceProof =>
  ({ expectedTask, obligations, node });

async function executeTurn(context: NextRecognitionPublicationContext, runtime: Runtime, deadline: number,
  captureStage?: (value: RecognitionHttpStageObservation) => void) {
  if (!matchesRecognitionHttpBasis(context.basis, runtime.certificate)) throw new HttpError(409, 'AI_CHAT_PROTOCOL_CHANGED');
  const { question: original, requestId } = context.environment;
  let source: RecognitionExtractionSource | undefined;
  let proof: PositiveLedgerProof | null = null;
  let ledgerHead: RecognitionLedgerHead | null = null;
  const sourceProofCurrent = () => !!proof && !!source && isIssuedRecognitionExtractionSource(source) &&
    (proof.mode !== 'edit' || !!ledgerHead && isIssuedRecognitionLedgerHead(ledgerHead, source.frame));
  let plan: SealedRecognitionPlan | undefined;
  let claimed = false, usedMock = false;
  const { certificate } = runtime;
  const current = async (): Promise<boolean> => {
    try { return await context.within(async () => performance.now() < deadline); }
    catch { return false; }
  };
  const requireSource: RecognitionCoordinatorPorts<object>['extract'] = async (_original, frame, budget) => {
    const issued = await context.readRecognitionExtraction(budget);
    if (issued.status === 'issued' && isIssuedRecognitionExtractionSource(issued.source) &&
        frame.requestId === issued.source.frame.requestId && frame.sourceDigest === issued.source.frame.sourceDigest &&
        frame.basisDigest === issued.source.frame.basisDigest) source = issued.source;
    return { sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest, evidence: { authority: source ? 'issued' : 'unavailable' } };
  };
  const ledger = recognitionLedgerExecutionPorts(context);
  const localTicket = Object.freeze({});
  const ports: RecognitionCoordinatorPorts<object> = {
    now: () => performance.now(),
    authorize: (frame, ticket) => frame.basisDigest === recognitionDigest(context.basis) &&
      frame.requestId === requestId && (ticket === undefined || ticket === localTicket) ? current() : Promise.resolve(false),
    claim: async () => {
      if (claimed || !await current()) return { state: 'blocked' };
      claimed = true; // Durable admission/ownership is the outer store.
      return { state: 'claimed', ticket: localTicket };
    },
    extract: requireSource,
    bind: async (sourceReceipt, frame, budget) => {
      if (source && isIssuedRecognitionExtractionSource(source)) {
        const candidate = bindRecognitionLedgerQuery(source, frame.basis, budget);
        if (candidate.status === 'proven') proof = candidate;
        else {
          // The edit binder consumes the entire continuation before this
          // lazy read. Only an authenticated immediate head can supply the
          // metric; no saved output or prior financial value enters the Plan.
          const issuedSource = source;
          const edited = await bindRecognitionLedgerPeriodEdit(issuedSource, frame.basis, async () => {
            const head = await context.readRecognitionLedgerHead();
            if (!head || !isIssuedRecognitionLedgerHead(head, issuedSource.frame)) return null;
            ledgerHead = head;
            return head;
          }, budget);
          if (edited.status === 'proven') proof = edited;
        }
      }
      const exerciseMock = !!certificate && proof?.mode !== 'edit';
      if (captureStage && proof && !exerciseMock) {
        captureStage({ stage: 'verified_local_semantic', requestId: frame.requestId, sourceDigest: frame.sourceDigest,
          basisDigest: frame.basisDigest, semantic: proof.semantic, mode: proof.mode, sourceProof: observedSourceProof(proof) });
      }
      return { ...sourceReceipt, partition: proof && !exerciseMock ? 'exact_partition' : 'opaque',
        branches: [detectorBranch('request', proof, 'local', exerciseMock)] };
    },
    resolve: refused,
    project: async needs => ({
      candidates: ['family:ledger'], complete: proof?.mode === 'standalone' && needs.length === 1,
      canValidate: proof?.mode === 'standalone',
      fullSource: !!source, context: [], requiredFeatures: [],
    }),
    countTokens: runtime.countTokens,
    dispatch: async (quote, ticket) => {
      if (!certificate || proof?.mode !== 'standalone' || ticket !== localTicket || usedMock) return refused();
      usedMock = true;
      return context.dispatchPrimary(quote);
    },
    sourceCase: () => null,
    verifyCandidate: async (decoded, projection, needs, _source, _local, frame, budget) => {
      const row = decoded.rows[0];
      if (proof?.mode !== 'standalone' || !source || !sourceProofCurrent() || needs.length !== 1 || needs[0]?.id !== 'request' ||
          projection.basisDigest !== source.frame.basisDigest || decoded.rows.length !== 1 || decoded.frame.issues?.length ||
          decoded.blocked.length || row?.status !== 'leaf' || !verifyRecognitionLedgerCandidate(proof, row.task, budget)) return refused();
      captureStage?.({ stage: 'verified_synthetic_semantic', requestId: frame.requestId, sourceDigest: frame.sourceDigest,
        basisDigest: frame.basisDigest, semantic: decoded.frame, taskId: row.id, sourceProof: observedSourceProof(proof) });
      return { sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest, partition: 'exact_partition',
        fullCoverage: true, localPreserved: true, branches: [detectorBranch('request', proof, 'model', true)] };
    },
    resolveData: refused,
    resolveViewsAndCommands: refused,
    graph: async outcomes => {
      if (!proof || !sourceProofCurrent() || outcomes.length !== 1 || outcomes[0]?.status !== 'semantic_ready' ||
          !isDeepStrictEqual(outcomes[0]?.nodes, [proof.node])) return refused();
      return { nodes: [proof.node], bindings: [] };
    },
    planProof: {
      current,
      verifyNode: async (node, descriptor, frame) => !!source && !!proof && sourceProofCurrent() &&
        source.frame.requestId === frame.requestId && source.frame.sourceDigest === frame.sourceDigest &&
        source.frame.basisDigest === frame.basisDigest && descriptor.key === ledgerKey && isDeepStrictEqual(node, proof.node),
      verifyBinding: async () => false,
    },
    execution: ticket => ({
      ...ledger, current,
      claimExecution: async envelope => {
        if (ticket !== localTicket || plan || !await current() || !sourceProofCurrent()) return false;
        // Reconfirm the same private head at the execution fence; C10 also
        // checks it in the final guarded publication transaction.
        if (proof?.mode === 'edit' && (!ledgerHead || await context.readRecognitionLedgerHead() !== ledgerHead)) return false;
        plan = envelope;
        if (captureStage && proof) {
          const { requestId, sourceDigest, basisDigest, plan: compiled, planDigest, registryHash,
            nodes, bindings, visibleRoots, blocked, pruned } = envelope;
          captureStage({ stage: 'compiled_plan', requestId, sourceDigest, basisDigest, plan: compiled, planDigest, registryHash,
            nodes, bindings, visibleRoots, blocked, pruned, sourceProof: observedSourceProof(proof) });
        }
        return true;
      },
      verifyResultBinding: async () => false,
      materialize: refused,
      validateMaterialized: async (step, execution, sources, envelope) => ticket === localTicket && envelope === plan &&
        sources.length === 0 && step.operation === ledgerKey && execution.key === ledgerKey,
      classifyError: async () => 'global',
    }),
    commit: async (ticket, staged, stillCurrent) => {
      if (ticket !== localTicket || staged.planDigest !== (plan?.planDigest ?? null) || !await stillCurrent()) return false;
      const dependencyIds = plan ? await ledger.readVerifiedDependencies(plan) : null;
      if ((staged.execution?.status === 'ok' || staged.execution?.status === 'partial') && !dependencyIds) return false;
      const statementFileIds = plan ? await ledger.readVerifiedStatementDependencies(plan) : null;
      if (staged.execution?.status === 'ok' && !statementFileIds?.length) return false;
      await runtime.beforePublication?.();
      return context.commit(staged, answerFrom(staged, usedMock), dependencyIds ?? [], deadline, statementFileIds ?? []);
    },
    // The durable lease is always released by the outer store's finally block.
    release: async () => {},
  };
  const result = await coordinateRecognitionTurn({ requestId, original, basis: context.basis,
    certificate, deploymentScope: 'test', primaryProfileId: certificate?.primaryProfileId ?? 'no-model',
    deadline, tailMs: 2000, maxOutputTokens: 200 }, ports);
  if (result.status !== 'committed') throw new HttpError(409,
    result.status === 'blocked' ? blockedStatus(result.detail) : 'AI_STATE_CHANGED');
}

export function executeRecognitionHttpRequest(
  pool: StoreArgs[0], userId: StoreArgs[1], value: StoreArgs[2], provider: StoreArgs[3],
  key: StoreArgs[4], authorize: StoreArgs[5], runtime: Runtime,
) {
  validateRecognitionHttpTestRuntime(runtime, provider);
  const deadline = performance.now() + 45000;
  const observer = stageObservers.get(runtime);
  if (!observer) return runNextRecognitionPublicationRequest(pool, userId, value, provider, key, authorize, runtime,
    context => executeTurn(context, runtime, deadline));
  // Buffer artifacts at their actual gates. Stale, failed, ambiguous or
  // replayed requests do not deliver this buffer to the test sink. Neither
  // an observer exception nor its returned promise can change publication.
  const observed: RecognitionHttpStageObservation[] = [];
  let unavailable = false;
  return runNextRecognitionPublicationRequest(pool, userId, value, provider, key, authorize, runtime,
    context => executeTurn(context, runtime, deadline, stage => {
      if (unavailable) return;
      try { observed.push(freezeRecognitionValue(structuredClone(stage))); }
      catch { unavailable = true; }
    })).then(reply => {
      const plan = observed.find(stage => stage.stage === 'compiled_plan');
      if (unavailable || reply.result.replayed !== false || !plan || plan.planDigest !== reply.result.planDigest ||
          observed.some(stage => stage.requestId !== reply.id)) return reply;
      const bundle = Object.freeze(observed);
      deliveredStageBundles.add(bundle);
      try { void Promise.resolve(observer(bundle)).catch(() => undefined); }
      catch { /* Missing diagnostic evidence does not modify the runtime outcome. */ }
      return reply;
    });
}
