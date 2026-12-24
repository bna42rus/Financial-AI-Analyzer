import { createHash } from 'node:crypto';
import { AssistantError } from '../../../packages/analyzer/src/assistant-plan.ts';
import { HttpError } from './types.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionLoanTermsGap } from './analyzer-recognition-loan-terms-gap.ts';
import type {RecognitionLoanTwoConfirmationsGap} from './analyzer-recognition-loan-two-confirmations.ts';
import type { RecognitionPendingCalculatorClarification } from './analyzer-recognition-calculator-binding.ts';
import { partitionRecognitionQuotedReply } from './analyzer-recognition-cases.ts';
import type { RecognitionQuotedReply } from './analyzer-recognition-cases.ts';
import { projectRecognition } from './analyzer-recognition-catalogue.ts';
import type { RecognitionProjection } from './analyzer-recognition-catalogue.ts';
import { prepareRecognitionDispatch } from './analyzer-recognition-dispatch.ts';
import type { RecognitionCertificate, RecognitionDispatch } from './analyzer-recognition-dispatch.ts';
import { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import { compileRecognitionPlan } from './analyzer-recognition-plan.ts';
import type { RecognitionBinding, VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { decideRecognition } from './analyzer-recognition-routing.ts';
import type { RecognitionDecision, RecognitionFacts } from './analyzer-recognition-routing.ts';
import { freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

import type { RecognitionPlannedObligationWitness } from './analyzer-recognition-obligation-list-bridge.ts';
import { inspectRecognitionPlannedObligationStaging, plannedObligationOnlyBasis, recognitionPlannedObligationIntent, recognitionPlannedObligationPlaceholder,
  recognitionPlannedObligationReady } from './analyzer-recognition-obligation-list-receipt.ts';
import type { RecognitionPlannedObligationReceipt } from './analyzer-recognition-obligation-list-receipt.ts';

type Frame = Readonly<{ requestId: string; sourceDigest: string; basisDigest: string; basis: JsonObject }>;
type Source = Readonly<Pick<Frame, 'sourceDigest' | 'basisDigest'> & { evidence: JsonObject }>;
type Branch = Readonly<{ id: string; facts: RecognitionFacts; nodes: readonly VerifiedRecognitionNode[]; mode?: 'view' | 'command'; pendingClarification?: RecognitionPendingCalculatorClarification|RecognitionLoanTermsGap|RecognitionLoanTwoConfirmationsGap }>;
type Bound = Readonly<Pick<Frame, 'sourceDigest' | 'basisDigest'> & {
  partition: 'exact_partition' | 'opaque'; branches: readonly Branch[];
}>;
type Resolution = 'resolve_access' | 'repair_once' | 'check_catalog';
type Terminal = Readonly<{
  id: string;
  status: Exclude<RecognitionDecision, Resolution | 'model_once'> | 'view_ready' | 'command_ready' | typeof recognitionPlannedObligationReady;
  detail?: string;
  nodes?: readonly VerifiedRecognitionNode[];
  output?: JsonValue;
  pendingClarification?: RecognitionPendingCalculatorClarification|RecognitionLoanTermsGap|RecognitionLoanTwoConfirmationsGap;
}>;
type GraphFrame = Readonly<{ nodes: readonly VerifiedRecognitionNode[]; bindings: readonly RecognitionBinding[] }>;
type Staged = Readonly<{
  outcomes: readonly Terminal[];
  execution: Awaited<ReturnType<typeof executeRecognitionPlan>> | null;
  planDigest: string | null;
}>;
type CommitFrame = Readonly<Pick<Frame, 'requestId' | 'sourceDigest' | 'basisDigest'>>;
type CommitPurpose='standard'|'planned_obligation_view';
const commitEvidence = new WeakMap<object, Readonly<CommitFrame&{purpose:CommitPurpose}>>();
type PlannedObligationStaged=Readonly<{
  outcomes:readonly [Readonly<{id:'request';status:typeof recognitionPlannedObligationReady;output:RecognitionPlannedObligationReceipt}>];
  execution:null;planDigest:null;
}>;
/** Isolated, internal C10 boundary; not attached to any current engine or
 * storage caller. resolveAdmitted must hand back the exact live witness from
 * the pre-claim authorized read for this turn. Only publish may perform a
 * final locked re-read/lineage comparison and a future atomic retained write.
 * Until that exists, synthetic ports can only test the handoff in memory. */
export type RecognitionPlannedObligationC10<Ticket>=Readonly<{
  resolveAdmitted(frame:Frame,ticket:Ticket,budget:RecognitionWorkBudget):Promise<RecognitionPlannedObligationWitness|null>;
  publish(ticket:Ticket,staged:PlannedObligationStaged,placeholder:typeof recognitionPlannedObligationPlaceholder,
    current:()=>Promise<boolean>,deadline:number):Promise<boolean>;
}>;

/** One request-local commit payload. A JSON clone, saved result or caller
 * fabricated object is not proof that the coordinator ran this turn. */
export function isIssuedRecognitionStaged(staged: unknown, frame: CommitFrame, purpose:CommitPurpose='standard'): boolean {
  if (typeof staged !== 'object' || staged === null) return false;
  const issued = commitEvidence.get(staged);
  return !!issued && issued.purpose===purpose && issued.requestId === frame.requestId && issued.sourceDigest === frame.sourceDigest &&
    issued.basisDigest === frame.basisDigest;
}

/** Occurred coordinator milestones, measured from a claimed turn. This is
 * not HTTP end-to-end timing or proof of a model transport/network send. */
export type RecognitionCoordinatorTrace = Readonly<{
  stages: readonly Readonly<{ stage:
    'claimed' | 'extract_started' | 'source_extracted' | 'local_bound' | 'local_classified' | 'dispatch_port_entered' |
    'dispatch_port_returned' | 'model_verified' | 'data_resolved' | 'context_resolved' | 'graph_built' |
    'compile_started' | 'plan_compiled' | 'execute_started' | 'plan_executed' | 'committed'; elapsedMs: number }>[];
  sourcePartition: 'exact_partition' | 'opaque';
  classifiedBranches: number;
}>;
type TraceStage = RecognitionCoordinatorTrace['stages'][number]['stage'];

export type RecognitionCoordinatorPorts<Ticket> = Readonly<{
  now: () => number;
  authorize: (frame: Frame, ticket?: Ticket) => Promise<boolean>;
  claim: (frame: Frame) => Promise<{ state: 'claimed'; ticket: Ticket } |
    { state: 'replay'; result: Staged } | { state: 'blocked' }>;
  extract: (original: string, frame: Frame, budget: RecognitionWorkBudget) => Promise<Source>;
  bind: (source: Source, frame: Frame, budget: RecognitionWorkBudget) => Promise<Bound>;
  resolve: (kind: Resolution, branches: readonly Branch[], source: Source, frame: Frame,
    budget: RecognitionWorkBudget) => Promise<readonly Branch[]>;
  project: (needs: readonly Branch[], source: Source, frame: Frame, budget: RecognitionWorkBudget) => Promise<Readonly<{
    candidates: readonly string[]; complete: boolean; context: readonly JsonValue[];
    canValidate: boolean; fullSource: boolean; requiredFeatures: readonly string[]; outputTokens?:number;
  }>>;
  /** Only a nominal R17 pair can narrow the source sent to the interpreter. No arbitrary replacement strings. */
  minimized?:Readonly<{packet:()=>import('./analyzer-recognition-minimized-source.ts').MinimizedPacket|null;resolve:(reply:string,b:RecognitionWorkBudget)=>{text:string;owner:string}}>;
  scopedPair?:Readonly<{
    deploymentScope?:'staging';
    active:()=>{pair:import('./analyzer-recognition-stated-pair.ts').StatedPair;source:import('./analyzer-recognition-extraction-source.ts').RecognitionExtractionSource}|null;
    arm:(q:import('./analyzer-recognition-stated-pair.ts').StatedPairQuote)=>boolean;
    bound:(q:import('./analyzer-recognition-stated-pair.ts').CheckedStatedPair)=>Bound|null;
  }>;
  countTokens: Parameters<typeof prepareRecognitionDispatch>[2]['countTokens'];
  defaultUnsentOptionalPresentation?: (needs: readonly Branch[], source: Source, frame: Frame,
    budget: RecognitionWorkBudget) => Promise<Bound | null>;
  dispatch: (quote: RecognitionDispatch, ticket: Ticket) => Promise<{ value: string }>;
  sourceCase: (taskId: string, source: Source, frame: Frame) => string | null;
  verifyCandidate: (decoded: RecognitionQuotedReply, projection: RecognitionProjection,
    needs: readonly Branch[], source: Source, local: readonly Branch[], frame: Frame, budget: RecognitionWorkBudget) =>
    Promise<Bound & { fullCoverage: boolean; localPreserved: boolean }>;
  resolveData: (branches: readonly Branch[], source: Source, frame: Frame, budget: RecognitionWorkBudget) => Promise<readonly Terminal[]>;
  resolveViewsAndCommands: (branches: readonly Branch[], source: Source, frame: Frame, budget: RecognitionWorkBudget) => Promise<readonly Terminal[]>;
  graph: (outcomes: readonly Terminal[], source: Source, frame: Frame, budget: RecognitionWorkBudget) => Promise<GraphFrame>;
  planProof: Parameters<typeof compileRecognitionPlan>[1];
  execution: (ticket: Ticket) => RecognitionPlanPorts;
  commit: (ticket: Ticket, result: Staged, current: () => Promise<boolean>) => Promise<boolean>;
  release: (ticket: Ticket) => Promise<void>;
  plannedObligationView?: RecognitionPlannedObligationC10<Ticket>;
  observeTrace?: (trace: RecognitionCoordinatorTrace, frame: CommitFrame) => void;
}>;

const terminalTransportDetail = (error: unknown) => {
  if (!(error instanceof AssistantError || error instanceof HttpError)) return null;
  switch (error.code) {
    case 'ASSISTANT_DELIVERY_UNKNOWN': return 'delivery_unknown';
    case 'AI_COST_RECONCILIATION_REQUIRED': return 'cost_reconciliation_required';
    case 'ASSISTANT_DISPATCH_BUSY': return 'dispatch_busy';
    case 'ASSISTANT_TURN_DEADLINE': return 'deadline_expired';
    default: return null;
  }
};

const ready = (outcome: Terminal) => outcome.status === 'semantic_ready' || outcome.status === 'interpreted_needs_compilation';
const resolution = (value: RecognitionDecision): value is Resolution =>
  value === 'resolve_access' || value === 'repair_once' || value === 'check_catalog';
const snapshot = <T>(value: T) => freezeRecognitionValue(structuredClone(value));
function rowsMatch(actual: readonly { id: string }[], expected: readonly { id: string }[]) {
  const keys = new Set(expected.map(row => row.id));
  return actual.length === keys.size && new Set(actual.map(row => row.id)).size === keys.size && actual.every(row => keys.has(row.id));
}

/** Stage 6 coordinator. The supplied ports are the single C04/C09 proof and C10 storage adapters. */
export async function coordinateRecognitionTurn<Ticket>(
  input: Readonly<{
    requestId: string; original: string; basis: JsonObject; deadline: number; tailMs: number;
    certificate: RecognitionCertificate | null; deploymentScope: string; primaryProfileId: string; maxOutputTokens: number;
  }>,
  ports: RecognitionCoordinatorPorts<Ticket>,
) {
  const { requestId, original, basis, deadline, tailMs, certificate, deploymentScope, primaryProfileId, maxOutputTokens } =
    snapshot(input);
  const blocked = (detail: string) => ({ status: 'blocked' as const, detail });
  if (!requestId || !original.trim() || original.length > 16384 || basis.registryVersion !== recognitionWire.registry.version ||
      !Number.isFinite(deadline) || deadline <= ports.now() || deadline > ports.now() + 110000) return blocked('basis_or_deadline');
  const frame = Object.freeze({ requestId, sourceDigest: createHash('sha256').update(JSON.stringify(original)).digest('hex'),
    basis, basisDigest: recognitionDigest(basis) });
  const planned=Object.hasOwn(basis,'plannedObligationView');
  if(planned&&(!ports.plannedObligationView||deploymentScope!=='test'||!plannedObligationOnlyBasis(basis)))return blocked('planned_obligation_view_unavailable');
  let claim: Awaited<ReturnType<RecognitionCoordinatorPorts<Ticket>['claim']>>;
  try {
    if (!await ports.authorize(frame)) return blocked('access');
    claim = await ports.claim(frame);
    if (claim.state === 'replay') {
      const result = snapshot(claim.result);
      if(planned||inspectRecognitionPlannedObligationStaging(result,frame,undefined,undefined).status!=='not_planned_obligation')
        return blocked('planned_obligation_replay_disabled');
      return await ports.authorize(frame) ? { status: 'replay' as const, result } : blocked('access');
    }
  } catch {
    return blocked('request_admission');
  }
  if (claim.state !== 'claimed') return blocked('request_in_progress');
  const ticket = claim.ticket;
  let committed = false;
  let retirePlannedWitness:(()=>void)|undefined;
  const trace = ports.observeTrace ? { began: performance.now(), stages: [] as { stage: TraceStage; elapsedMs: number }[], valid: true } : null;
  const mark = (stage: TraceStage) => {
    if (!trace?.valid) return;
    const elapsedMs = performance.now() - trace.began;
    if (!Number.isFinite(elapsedMs) || elapsedMs < (trace.stages.at(-1)?.elapsedMs ?? 0) || trace.stages.length >= 16) {
      trace.valid = false;
      return;
    }
    trace.stages.push({ stage, elapsedMs });
  };
  mark('claimed');
  const current = async () => ports.now() < deadline && await ports.authorize(frame, ticket);
  const budget = recognitionWorkBudget(deadline, ports.now);
  const outcomes = new Map<string, Terminal>(), attempts = new Set<string>();
  const needs: Branch[] = [], views: Branch[] = [], unresolvedData: Branch[] = [];
  function sameReceipt(value: Pick<Frame, 'sourceDigest' | 'basisDigest'>) {
    return value?.sourceDigest === frame.sourceDigest && value.basisDigest === frame.basisDigest;
  }
  async function classify(branches: readonly Branch[], source: Source, origin: 'local' | 'model') {
    let remaining = branches;
    while (remaining.length) {
      if (!await current()) throw new TypeError('ANALYZER_BASIS_STALE');
      const operations = new Map<Resolution, Branch[]>();
      for (const branch of remaining) {
        budget.tick();
        const facts = { ...branch.facts, origin, modelAttempted: origin === 'model',
          modelPermitted: branch.facts.modelPermitted && !!certificate };
        const decision = decideRecognition(facts);
        if (resolution(decision)) {
          const key = decision === 'repair_once' ? decision : [origin, decision, branch.id].join(':');
          if (attempts.has(key)) {
            outcomes.set(branch.id, { id: branch.id, status: 'unresolved', detail: 'resolution_exhausted' });
          } else {
            if (!operations.has(decision)) operations.set(decision, []);
            operations.get(decision)!.push(branch);
          }
        } else if (decision === 'model_once') {
          if (origin === 'local') needs.push(branch);
          else outcomes.set(branch.id, { id: branch.id, status: 'unresolved' });
        } else if (decision === 'ready_needs_data') {
          unresolvedData.push(branch);
        } else {
          outcomes.set(branch.id, { id: branch.id, status: decision, nodes: branch.nodes,
            ...(decision==='clarify'&&branch.nodes.length===0&&branch.pendingClarification
              ? {pendingClarification:branch.pendingClarification}:{}),
          });
        }
      }
      const resolved: Branch[] = [];
      for (const [kind, group] of operations) {
        if (!await current()) throw new TypeError('ANALYZER_BASIS_STALE');
        for (const branch of group) attempts.add(kind === 'repair_once' ? kind : [origin, kind, branch.id].join(':'));
        try {
          const next = snapshot(await ports.resolve(kind, Object.freeze(group), source, frame, budget));
          if (!rowsMatch(next, group)) throw new TypeError('ANALYZER_RESOLUTION_RECEIPT');
          resolved.push(...next.map(branch => freezeRecognitionValue({ ...branch, facts: { ...branch.facts,
            ...(kind === 'repair_once' ? { repairUsed: true } : {}), ...(kind === 'resolve_access' ? { accessAttempted: true } : {}),
          } })));
        } catch {
          for (const branch of group) outcomes.set(branch.id, { id: branch.id, status: 'technical_block', detail: 'resolution_failed' });
        }
      }
      remaining = resolved;
    }
  }
  try {
    if (!await current()) return blocked('basis_changed');
    mark('extract_started');
    const source = snapshot(await ports.extract(original, frame, budget));
    if (!sameReceipt(source)) return blocked('source_receipt');
    mark('source_extracted');
    if(planned){
      // Purpose-pinned special lane never enters the generic bind/resolve,
      // Plan execution, transport, or the existing generic commit port.
      const port=ports.plannedObligationView!;
      const {isRecognitionPlannedObligationWitness,takeRecognitionPlannedObligationWitness,retireRecognitionPlannedObligationWitness}=
        await import('./analyzer-recognition-obligation-list-bridge.ts');
      if(!await current())return blocked('basis_changed');
      const approved=await port.resolveAdmitted(frame,ticket,budget);
      const commitFrame={requestId,sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest};
      if(!takeRecognitionPlannedObligationWitness(approved,commitFrame))return blocked('planned_obligation_view_unproved');
      retirePlannedWitness=()=>retireRecognitionPlannedObligationWitness(approved);
      const result:PlannedObligationStaged=freezeRecognitionValue({outcomes:[{
        id:'request',status:recognitionPlannedObligationReady,output:snapshot(approved),
      }],execution:null,planDigest:null});
      if(inspectRecognitionPlannedObligationStaging(result,commitFrame,recognitionPlannedObligationIntent,
        recognitionPlannedObligationPlaceholder).status!=='marked_planned_obligation')return blocked('planned_obligation_view_unproved');
      const live=async()=>await current()&&isRecognitionPlannedObligationWitness(approved,commitFrame);
      if(!await live())return blocked('basis_changed');
      commitEvidence.set(result,{...commitFrame,purpose:'planned_obligation_view'});
      try{committed=await port.publish(ticket,result,recognitionPlannedObligationPlaceholder,live,deadline);}
      finally{commitEvidence.delete(result);}
      return committed?{status:'committed' as const,result:result as Staged}:blocked('commit_fenced');
    }
    const local = snapshot(await ports.bind(source, frame, budget));
    const ids = new Set(local.branches.map(branch => branch.id));
    if (!sameReceipt(local) || !local.branches.length || local.branches.some(branch => !branch.id) ||
        ids.size !== local.branches.length || !['exact_partition', 'opaque'].includes(local.partition) ||
        local.partition === 'opaque' && (local.branches.length !== 1 || local.branches[0]!.mode || local.branches[0]!.facts.proof === 'true')) {
      return blocked('source_partition');
    }
    mark('local_bound');
    for (const branch of local.branches) {
      if (!branch.mode) continue;
      if (branch.facts.proof === 'true' && branch.facts.access === 'allowed' && branch.facts.schemaOK &&
          !branch.facts.effect && (branch.mode !== 'command' || branch.facts.commandIndependent)) views.push(branch);
      else outcomes.set(branch.id, { id: branch.id, status: 'unresolved', detail: 'command_or_view_unproved' });
    }
    await classify(local.branches.filter(branch => !branch.mode), source, 'local');
    mark('local_classified');
    if (needs.length) {
      Object.freeze(needs);
      let verified: Bound | null = null;
      let verifiedOrigin: 'local' | 'model' = 'model';
      try {
        if(ports.scopedPair){
          const scoped=ports.scopedPair.active(),pairApi=await import('./analyzer-recognition-stated-pair.ts');
          if(!scoped||!certificate||deploymentScope!==(ports.scopedPair.deploymentScope??'test')||certificate.primaryProfileId!==primaryProfileId||
            scoped.source.evidence.text!==original||scoped.source.frame.requestId!==requestId||scoped.source.frame.basisDigest!==frame.basisDigest||
            scoped.source.frame.sourceDigest!==frame.sourceDigest)throw new TypeError('ANALYZER_SCOPED_PAIR_FRAME');
          const projection=pairApi.readStatedPairProjection(scoped.pair,scoped.source,basis);
          if(!projection||projection.sections.length!==needs.length||!projection.sections.every((x,i)=>x.id===needs[i]?.id)||
             local.branches.length!==2||!local.branches.every(b=>needs.some(n=>n.id===b.id)||projection.native.includes(b.id)&&b.facts.proof==='true'))
             throw new TypeError('ANALYZER_SCOPED_PAIR_PARTITION');
          const q=await pairApi.quoteStatedPair(scoped.pair,scoped.source,basis,certificate,deadline,
             {now:ports.now,current,countTokens:ports.countTokens},maxOutputTokens,tailMs,ports.scopedPair.deploymentScope??'test');
          const wire=q&&pairApi.readStatedPairQuote(q,scoped.pair,scoped.source,basis);
          if(!q||!wire||!await current()||!ports.scopedPair.arm(q))throw new TypeError('ANALYZER_SCOPED_PAIR_QUOTE');
          mark('dispatch_port_entered');
          const reply=await ports.dispatch(wire,ticket);
          mark('dispatch_port_returned');
          if(!await current())throw new TypeError('ANALYZER_BASIS_STALE');
          const checked=pairApi.admitStatedPairReply(q,scoped.pair,scoped.source,basis,reply.value,budget);
          const interpreted=checked&&snapshot(ports.scopedPair.bound(checked));
          if(!interpreted||!sameReceipt(interpreted)||!rowsMatch(interpreted.branches,needs)||interpreted.partition!=='exact_partition')throw new TypeError('ANALYZER_VALIDATION_RECEIPT');
          verified=interpreted;mark('model_verified');
        }else{
        const slice = snapshot(await ports.project(needs, source, frame, budget));
        if (!slice.canValidate || !slice.fullSource) throw new TypeError('ANALYZER_PROJECTION_INCOMPLETE');
        const projectionBasis = { requestId, sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest,
          contextDigest: recognitionDigest([...slice.context]) };
        const projected = projectRecognition(slice, projectionBasis, [...slice.context], recognitionWire.bytePolicy.semanticMaxRequestBytes);
        if (projected.status !== 'projection_ready') throw new TypeError('ANALYZER_PROJECTION_UNAVAILABLE');
        const { projection } = projected;
        // A server-owned source-qualified projection may tighten, never exceed,
        // the authority's maximum reply reservation.
        const outputTokens=slice.outputTokens??maxOutputTokens;
        if(!Number.isSafeInteger(outputTokens)||outputTokens<1||outputTokens>maxOutputTokens)throw new TypeError('ANALYZER_PROJECTION_REPLY_BOUND');
        const prepared = await prepareRecognitionDispatch({ ...(ports.minimized?{minimized:ports.minimized.packet()??undefined}:{}), original, context: slice.context, projection,
          basis: projectionBasis, deadline, tailMs, maxOutputTokens:outputTokens, deploymentScope, primaryProfileId,
          requiredFeatures: slice.requiredFeatures,
        }, certificate, { now: ports.now, current, countTokens: ports.countTokens });
        if (!await current()) throw new TypeError('ANALYZER_BASIS_STALE');
        if (prepared.status !== 'ready') {
          // A disproved source, stale basis or an entered dispatch port is
          // not evidence of an optional, unsent presentation decision.
          if (!['profile_not_ready', 'capability_unavailable', 'time_or_output_limit', 'request_bytes_limit',
            'token_bound_unavailable', 'context_limit'].includes(prepared.status)) throw new TypeError('ANALYZER_DISPATCH_UNAVAILABLE');
          const fallback = snapshot(await ports.defaultUnsentOptionalPresentation?.(needs, source, frame, budget));
          if (!fallback || !sameReceipt(fallback) || fallback.partition !== 'exact_partition' || !rowsMatch(fallback.branches, needs) ||
              fallback.branches.some(branch => branch.mode || branch.facts.proof !== 'true' || branch.facts.effect ||
                branch.facts.action !== 'compute' || branch.facts.modelPermitted || branch.nodes.length !== 1 ||
                branch.nodes.some(node => node.proof !== 'true' || node.action !== 'compute' ||
                  node.subject !== 'report' || node.operation !== 'sum'))) throw new TypeError('ANALYZER_DISPATCH_UNAVAILABLE');
          verified = fallback;
          verifiedOrigin = 'local';
        } else {
          mark('dispatch_port_entered');
          const reply = await ports.dispatch(prepared.quote, ticket);
          mark('dispatch_port_returned');
          if (!await current()) throw new TypeError('ANALYZER_BASIS_STALE');
          const resolved=ports.minimized?.resolve(reply.value,budget);
          const normalized = partitionRecognitionQuotedReply(resolved?.text??reply.value, prepared.quote, projection, budget,
            id => resolved?.owner??ports.sourceCase(id, source, frame));
          const checked = snapshot(await ports.verifyCandidate(normalized, projection, needs, source, local.branches, frame, budget));
          if (!sameReceipt(checked) || !checked.fullCoverage || !checked.localPreserved || !rowsMatch(checked.branches, needs)) {
            throw new TypeError('ANALYZER_VALIDATION_RECEIPT');
          }
          verified = checked;
          mark('model_verified');
        }
        }
      } catch (error) {
        const transportBlock = terminalTransportDetail(error);
        if (transportBlock) return blocked(transportBlock);
        for (const branch of needs) outcomes.set(branch.id, { id: branch.id, status: 'unresolved', detail: 'model_result_unavailable' });
      }
      if (verified) await classify(verified.branches, source, verifiedOrigin);
    }
    if (!await current()) return blocked('basis_changed');
    if (unresolvedData.length) {
      const resolved = snapshot(await ports.resolveData(Object.freeze(unresolvedData), source, frame, budget));
      if (!rowsMatch(resolved, unresolvedData) || resolved.some(row => ['ready_needs_data', 'view_ready', 'command_ready', recognitionPlannedObligationReady].includes(row.status))) {
        return blocked('data_receipt');
      }
      mark('data_resolved');
      for (const row of resolved) {
        const modelOnly = unresolvedData.find(branch => branch.id === row.id)?.facts.proof === 'model_only';
        outcomes.set(row.id, modelOnly && ready(row) ? { ...row, status: 'interpreted_needs_compilation',
          nodes: row.nodes?.map(node => ({ ...node, proof: 'model_only' })) } : row);
      }
    }
    if (views.length) {
      if (!await current()) return blocked('basis_changed');
      const modes = new Map(views.map(row => [row.id, row.mode + '_ready']));
      const resolved = snapshot(await ports.resolveViewsAndCommands(Object.freeze(views), source, frame, budget));
      if (!rowsMatch(resolved, views) || resolved.some(row => row.status !== modes.get(row.id))) return blocked('view_receipt');
      mark('context_resolved');
      for (const row of resolved) outcomes.set(row.id, row);
    }
    if (!await current()) return blocked('basis_changed');
    let ordered = snapshot(local.branches.map(branch => outcomes.get(branch.id)!));
    let execution: Staged['execution'] = null, planDigest: string | null = null;
    if (ordered.some(ready)) {
      const { nodes, bindings } = await ports.graph(ordered, source, frame, budget);
      if (!nodes.some(node => node.visible)) return blocked('graph_receipt');
      mark('graph_built');
      mark('compile_started');
      const { envelope } = await compileRecognitionPlan({ nodes, bindings, ...frame }, ports.planProof, budget);
      if (envelope) {
        mark('plan_compiled');
        mark('execute_started');
        execution = await executeRecognitionPlan(envelope, ports.execution(ticket), budget);
        if (execution.status === 'stale' || execution.status === 'technical_block') return blocked(execution.status);
        mark('plan_executed');
        planDigest = envelope.planDigest;
      } else {
        ordered = ordered.map(row => ready(row) ? { id: row.id, status: 'unresolved', detail: 'graph_blocked' } : row);
      }
    }
    const result = freezeRecognitionValue({ outcomes: ordered, execution, planDigest });
    if(inspectRecognitionPlannedObligationStaging(result,frame,undefined,undefined).status!=='not_planned_obligation')
      return blocked('planned_obligation_view_wrong_purpose');
    if (await current()) {
      commitEvidence.set(result, { requestId, sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest,purpose:'standard' });
      try { committed = await ports.commit(ticket, result, current); }
      finally { commitEvidence.delete(result); }
    }
    if (committed && trace?.valid) {
      mark('committed');
      if (trace.valid) try {
        ports.observeTrace?.(freezeRecognitionValue({ stages: trace.stages,
          sourcePartition: local.partition, classifiedBranches: ordered.length }),
          Object.freeze({ requestId, sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest }));
      } catch { /* Private observation cannot change a committed result. */ }
    }
    return committed ? { status: 'committed' as const, result } : blocked('commit_fenced');
  } catch (error) {
    return blocked(terminalTransportDetail(error) ?? 'guarded_execution_failed');
  } finally {
    retirePlannedWitness?.();
    if (!committed) {
      try { await ports.release(ticket); } catch { /* The existing lease retains its normal expiry and fences. */ }
    }
  }
}
