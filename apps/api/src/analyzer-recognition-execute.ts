import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';
import { assertRecognitionDomain, recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import type { RecognitionBinding, RecognitionExecution, SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import { freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

type Unavailable = Readonly<{ quality: 'unavailable'; reason: string }>;
type Value = Readonly<{
  quality: 'exact' | 'partial';
  value: JsonValue;
  type: string;
  role: string;
  provenance: JsonObject;
  referenceEligible: boolean;
}>;
type Fact = Value | Unavailable;
type BoundValue = Value & Readonly<{ producer: string; output: string; basisDigest: string }>;
const statuses = ['ok', 'partial', 'unavailable', 'infeasible', 'search_incomplete'] as const;
type StepResult = Readonly<{
  basisDigest: string;
  stepId: string;
  executionKey: string;
  status: typeof statuses[number];
  outputs: Readonly<Record<string, Fact>>;
}>;
type Source = Readonly<{ binding: RecognitionBinding; receipt: BoundValue }>;
export const boundAmountOutsideDomain = 'calculator_bound_amount_outside_domain';
type Materialized = Readonly<{ basisDigest: string; receiptDigest: string } & (
  { value: JsonValue; unavailable?: never } | { value?: never; unavailable: typeof boundAmountOutsideDomain }
)>;
type OutputDescriptor = RecognitionExecution['outputs'][number];
export type RecognitionPlanPorts = Readonly<{
  // Owns the existing durable request lease and checks data/access/clock.
  claimExecution: (plan: SealedRecognitionPlan) => Promise<boolean>;
  current: (plan: SealedRecognitionPlan) => Promise<boolean>;
  verifyResultBinding: (binding: RecognitionBinding, receipt: BoundValue, execution: RecognitionExecution,
    plan: SealedRecognitionPlan, budget: RecognitionWorkBudget) => Promise<boolean>;
  materialize: (binding: RecognitionBinding, receipt: BoundValue, execution: RecognitionExecution,
    plan: SealedRecognitionPlan, budget: RecognitionWorkBudget) => Promise<Materialized>;
  validateMaterialized: (step: JsonObject, execution: RecognitionExecution, sources: readonly Source[],
    plan: SealedRecognitionPlan, budget: RecognitionWorkBudget) => Promise<boolean>;
  invoke: (step: JsonObject, execution: RecognitionExecution, sources: readonly Source[],
    plan: SealedRecognitionPlan, budget: RecognitionWorkBudget) => Promise<StepResult>;
  verifyResult: (result: StepResult, step: JsonObject, execution: RecognitionExecution,
    plan: SealedRecognitionPlan, budget: RecognitionWorkBudget) => Promise<boolean>;
  verifyOutput: (fact: Value, descriptor: OutputDescriptor, result: StepResult, execution: RecognitionExecution,
    plan: SealedRecognitionPlan, budget: RecognitionWorkBudget) => Promise<boolean>;
  verifyIndependentOutput: (fact: Value, descriptor: OutputDescriptor, result: StepResult, execution: RecognitionExecution,
    plan: SealedRecognitionPlan, budget: RecognitionWorkBudget) => Promise<boolean>;
  classifyError: (error: unknown, step: JsonObject, plan: SealedRecognitionPlan) => Promise<'local' | 'global'>;
}>;

class ExecutionInvariantFailure extends TypeError {}
function need(value: unknown, code: string): asserts value {
  if (!value) throw new ExecutionInvariantFailure(code);
}
const own = Object.hasOwn;
const unavailable = (reason: string): Unavailable => ({ quality: 'unavailable', reason });
const executed = new WeakSet<SealedRecognitionPlan>();
export function putRecognitionBoundValue(step: JsonObject, path: RecognitionBinding['path'], value: JsonValue) {
  let destination: JsonValue = step;
  for (const component of path.slice(0, -1)) {
    need(destination && typeof destination === 'object' && own(destination, component), 'ANALYZER_GRAPH_STALE_BINDING');
    destination = (destination as JsonObject)[component]!;
  }
  const last = path.at(-1);
  need(last !== undefined && destination && typeof destination === 'object' && own(destination, last), 'ANALYZER_GRAPH_STALE_BINDING');
  (destination as JsonObject)[last] = structuredClone(value);
}

/** Stage verified outputs in one authorized snapshot. C10 owns publication. */
export async function executeRecognitionPlan(plan: SealedRecognitionPlan, ports: RecognitionPlanPorts, budget: RecognitionWorkBudget) {
  const steps = plan.plan.steps.map(step => ({ step, execution: recognitionStepDescriptor(plan, step) }));
  need(steps.length && !executed.has(plan), 'ANALYZER_GRAPH_ALREADY_EXECUTED');
  executed.add(plan);
  const metrics = { invocations: 0, materializations: 0 };
  const global = (status: 'stale' | 'technical_block') => ({ status, outputs: [], nodeStates: [], metrics });
  const current = async (): Promise<boolean> => {
    try { return await ports.current(plan) === true; } catch { return false; }
  };
  const errorState = async (error: unknown, step: JsonObject) => {
    if (!await current()) return 'stale';
    if (error instanceof ExecutionInvariantFailure) return 'technical_block';
    try {
      return await ports.classifyError(error, step, plan) === 'local' ? 'local' : 'technical_block';
    } catch { return 'technical_block'; }
  };
  if (!await current() || !await ports.claimExecution(plan)) return global('stale');
  const facts = new Map<string, ReadonlyMap<string, BoundValue | Unavailable>>();
  const refs = new Map<string, RecognitionBinding[]>();
  const nodeStates = new Map<string, string>();
  for (const binding of plan.bindings) {
    if (!refs.has(binding.consumer)) refs.set(binding.consumer, []);
    refs.get(binding.consumer)!.push(binding);
  }
  for (const { step, execution } of steps) {
    budget.tick();
    if (!await current()) return global('stale');
    const id = String(step.id);
    const material = structuredClone(step), sources: Source[] = [];
    let denied: string | null = null;
    for (const binding of refs.get(id) ?? []) {
      budget.tick();
      const source = facts.get(binding.producer)?.get(binding.output);
      if (!source || source.quality !== 'exact' || !source.referenceEligible || source.value === null ||
          source.basisDigest !== plan.basisDigest || source.producer !== binding.producer || source.output !== binding.output) {
        denied = 'dependency_unavailable';
        break;
      }
      try {
        need(await ports.verifyResultBinding(binding, source, execution, plan, budget), 'ANALYZER_GRAPH_BINDING_REJECTED');
        const materialized = await ports.materialize(binding, source, execution, plan, budget);
        need(materialized.basisDigest === plan.basisDigest && materialized.receiptDigest === recognitionDigest(source),
          'ANALYZER_GRAPH_MATERIALIZATION_RECEIPT');
        if (own(materialized, 'unavailable')) {
          // Explicitly certified finite input-domain miss, not an exception
          // from a failed proof or native invocation; leave siblings intact.
          need(!own(materialized, 'value') && Object.keys(materialized).length === 3 &&
            materialized.unavailable === boundAmountOutsideDomain &&
            execution.adapter === 'calculator' && binding.path[0] === 'inputs' &&
            source.type === 'money' && source.provenance.unit === 'RUB', 'ANALYZER_GRAPH_MATERIALIZATION_RECEIPT');
          denied = materialized.unavailable;
          break;
        }
        need(own(materialized, 'value') && materialized.value !== undefined, 'ANALYZER_GRAPH_MATERIALIZATION_RECEIPT');
        if (binding.path[0] === 'variables') assertRecognitionDomain(materialized.value, budget);
        putRecognitionBoundValue(material, binding.path, materialized.value);
        sources.push({ binding, receipt: source });
        metrics.materializations++;
      } catch (error) {
        const status = await errorState(error, step);
        if (status !== 'local') return global(status);
        denied = 'dependency_binding_invalid';
        break;
      }
    }
    if (denied) {
      nodeStates.set(id, denied);
      continue;
    }
    try {
      const input = freezeRecognitionValue(material);
      const links = freezeRecognitionValue(sources);
      need(await ports.validateMaterialized(input, execution, links, plan, budget), 'ANALYZER_GRAPH_ADAPTER_INPUT');
      if (!await current()) return global('stale');
      metrics.invocations++;
      const result = freezeRecognitionValue(structuredClone(await ports.invoke(input, execution, links, plan, budget)));
      if (!await current()) return global('stale');
      need(result && result.stepId === id && result.basisDigest === plan.basisDigest &&
        result.executionKey === execution.key && statuses.includes(result.status), 'ANALYZER_GRAPH_ADAPTER_RECEIPT');
      need(await ports.verifyResult(result, input, execution, plan, budget), 'ANALYZER_GRAPH_ADAPTER_RESULT');
      const checked = new Map<string, BoundValue | Unavailable>();
      for (const [key, fact] of Object.entries(result.outputs)) {
        budget.tick();
        const descriptor = execution.outputs.find(output => output.key === key);
        need(descriptor && fact && ['exact', 'partial', 'unavailable'].includes(fact.quality), 'ANALYZER_GRAPH_UNREGISTERED_OUTPUT');
        if (fact.quality === 'unavailable') {
          need(!own(fact, 'value') && !!fact.reason, 'ANALYZER_GRAPH_UNAVAILABLE_VALUE');
          checked.set(key, fact);
          continue;
        }
        need(own(fact, 'value') && (result.status === 'ok' || fact.quality !== 'exact' ||
          await ports.verifyIndependentOutput(fact, descriptor, result, execution, plan, budget)), 'ANALYZER_GRAPH_INCOMPLETE_OUTPUT');
        need((descriptor.reference !== false && key !== recognitionResultKey) || !fact.referenceEligible, 'ANALYZER_GRAPH_DISPLAY_REFERENCE');
        need(await ports.verifyOutput(fact, descriptor, result, execution, plan, budget), 'ANALYZER_GRAPH_OUTPUT_PROOF');
        checked.set(key, freezeRecognitionValue({ ...fact, producer: id, output: key, basisDigest: plan.basisDigest }));
      }
      facts.set(id, checked);
      nodeStates.set(id, result.status);
    } catch (error) {
      const status = await errorState(error, step);
      if (status !== 'local') return global(status);
      nodeStates.set(id, 'adapter_failed');
    }
  }
  if (!await current()) return global('stale');
  const blocked = new Set(plan.blocked);
  const requested = new Map<string, string[]>();
  for (const ref of plan.plan.outputs) {
    if (!requested.has(ref.ref)) requested.set(ref.ref, []);
    requested.get(ref.ref)!.push(ref.output);
  }
  const outputs = plan.visibleRoots.map(id => ({
    id, status: blocked.has(id) ? 'blocked' : nodeStates.get(id) ?? 'unavailable',
    outputs: (requested.get(id) ?? []).map(key => ({
      key, fact: facts.get(id)?.get(key) ?? unavailable(nodeStates.get(id) ?? 'unavailable'),
    })),
  }));
  const status = outputs.every(row => row.status === 'ok' && row.outputs.every(output => output.fact.quality === 'exact')) ? 'ok' :
    outputs.some(row => row.outputs.some(output => output.fact.quality !== 'unavailable')) ? 'partial' : 'unavailable';
  return { status, outputs, nodeStates: [...nodeStates], metrics };
}
