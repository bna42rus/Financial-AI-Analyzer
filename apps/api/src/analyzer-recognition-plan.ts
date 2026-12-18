import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';
import { recognitionExecutionDescriptors, recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { RecognitionSignature } from './analyzer-recognition-catalogue.ts';
import { admitRecognitionDependencies } from './analyzer-recognition-dependencies.ts';
import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';
import { assertRecognitionPlan, freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue, RecognitionPlan } from './analyzer-recognition-wire.ts';

type Path = readonly (string | number)[];
type Occurrence = Readonly<{ consumer: string; producer: string; output: string; path: Path }>;
export type RecognitionBinding = Occurrence & Readonly<{ proof: JsonObject }>;
export type VerifiedRecognitionNode = RecognitionSignature & Readonly<{
  id: string;
  visible: boolean;
  proof: 'true' | 'model_only';
  internal?: true;
  blocked?: boolean;
  variant?: string;
  parameters?: JsonObject;
  conditions?: Readonly<{ rows?: JsonObject; groups?: JsonObject }>;
  variables?: readonly string[];
  domains?: JsonObject;
  goal?: JsonObject[];
  constraints?: JsonObject[];
  requestedOutputs?: readonly string[];
  presentation?: JsonObject;
}>;
type Node = VerifiedRecognitionNode;
type OutputDescriptor = Readonly<{ key: string; type?: string; role?: string | null; reference?: unknown }>;
export type RecognitionExecution = Readonly<{
  key: string; owner: string; signature: RecognitionSignature; adapter: string; internal: boolean;
  outputs: readonly OutputDescriptor[];
}>;
type Frame = Readonly<{ basis: JsonObject; requestId: string; sourceDigest: string; basisDigest: string; registryHash: string }>;
type PlanProof = Readonly<{
  current: (frame: Frame) => Promise<boolean>;
  verifyNode: (node: Node, descriptor: RecognitionExecution, frame: Frame, budget: RecognitionWorkBudget) => Promise<boolean>;
  verifyBinding: (binding: RecognitionBinding, output: OutputDescriptor, consumer: RecognitionExecution,
    frame: Frame, budget: RecognitionWorkBudget) => Promise<boolean>;
}>;

const registered = recognitionExecutionDescriptors().map(entry => {
  const outputs: OutputDescriptor[] = [
    { key: recognitionResultKey, type: 'display_result', reference: false },
    ...entry.outputs.map(row => ({ ...row, reference: Object.hasOwn(row, 'reference') ? row.reference : 'conditional' })),
  ];
  if (new Set(outputs.map(output => output.key)).size !== outputs.length) throw new Error('ANALYZER_REGISTRY_DUPLICATE_OUTPUT');
  const key = recognitionExecutionKey(entry.signature);
  return [key, freezeRecognitionValue({ ...entry, key, outputs })] as const;
});
const executions: ReadonlyMap<string, RecognitionExecution> = new Map(registered);
if (executions.size !== registered.length) throw new Error('ANALYZER_REGISTRY_DUPLICATE_EXECUTION');
const issue = Symbol('RecognitionPlan');
// Only the C04 compiler can issue an executable plan. Saved history carries
// evidence, not this request-local capability; it must be revalidated and reissued.
const issuedPlans = new WeakSet<SealedRecognitionPlan>();
export type SealedRecognitionPlan = Readonly<Frame & {
  [issue]: true;
  plan: RecognitionPlan;
  planDigest: string;
  nodes: readonly Node[];
  bindings: readonly RecognitionBinding[];
  visibleRoots: readonly string[];
  blocked: readonly string[];
  pruned: readonly string[];
}>;

function need(value: unknown, code: string): asserts value {
  if (!value) throw new TypeError(code);
}
const own = Object.hasOwn;
const validId = /^(?:(?!h[0-9]+$(?![\s\S])|_ctx)[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}|@(?:0|[1-9][0-9]{0,125})|_ctx[1-9][0-9]{0,123})$(?![\s\S])/u;
const refKey = (edge: Occurrence) => canonicalFinancial([edge.consumer, edge.path, edge.producer, edge.output]);
const fieldFor = (action: string) => action === 'read' ? 'source' : action === 'explain' ? 'subject' : 'operation';
const refValue = (x: JsonValue): x is JsonObject & { ref: string; output: string } =>
  x !== null && typeof x === 'object' && !Array.isArray(x) &&
  typeof x.ref === 'string' && typeof x.output === 'string' && Object.keys(x).length === 2;
const unsafe = new Set(['constructor', 'prototype', '__proto__', 'ref', 'output']);
const quantity = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*[1-9])?$(?![\s\S])/u;

/** Shape and exact interval checks; C04/solver still enforce the variable's registered type and domain. */
export function assertRecognitionDomain(value: JsonValue, budget: RecognitionWorkBudget): void {
  need(value && typeof value === 'object' && !Array.isArray(value), 'ANALYZER_GRAPH_INVALID_DOMAIN');
  if (own(value, 'values')) {
    const values = value.values;
    need(Object.keys(value).length === 1 && Array.isArray(values) && values.length, 'ANALYZER_GRAPH_INVALID_DOMAIN');
    const canonical = new Set<string>();
    for (const entry of values) {
      need(typeof entry !== 'number' && !occurrences({ value: entry }, '', budget).length, 'ANALYZER_GRAPH_INVALID_DOMAIN');
      canonical.add(canonicalFinancial(entry));
    }
    need(canonical.size === values.length, 'ANALYZER_GRAPH_INVALID_DOMAIN');
    return;
  }
  const { min, max, step } = value;
  const bounds = [min, max, step].map(value => {
    need(typeof value === 'string' && value !== '-0' && value.length <= 66 && quantity.test(value), 'ANALYZER_GRAPH_INVALID_DOMAIN');
    return value;
  });
  need(Object.keys(value).length === 3, 'ANALYZER_GRAPH_INVALID_DOMAIN');
  const scale = Math.max(...bounds.map(bound => bound.split('.')[1]?.length ?? 0));
  const [a, b, delta] = bounds.map(bound => {
    const [digits, fraction = ''] = bound.replace(/^-/, '').split('.');
    return BigInt(digits! + fraction.padEnd(scale, '0')) * (bound.startsWith('-') ? -1n : 1n);
  });
  need(a! <= b! && delta! > 0n, 'ANALYZER_GRAPH_INVALID_DOMAIN');
}

function occurrences(step: JsonObject, consumer: string, budget: RecognitionWorkBudget): Occurrence[] {
  const refs: Occurrence[] = [];
  function collect(value: JsonValue, path: (string | number)[]): void {
    budget.tick();
    if (value === null || typeof value !== 'object') {
      need(typeof value !== 'number' || Number.isSafeInteger(value), 'ANALYZER_GRAPH_INVALID_NUMBER');
      return;
    }
    if (refValue(value)) {
      need(validId.test(value.ref) && value.output.length, 'ANALYZER_GRAPH_INVALID_REFERENCE');
      refs.push({ consumer, producer: value.ref, output: value.output, path });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((element, index) => collect(element, [...path, index]));
      return;
    }
    need(Object.getPrototypeOf(value) === Object.prototype, 'ANALYZER_GRAPH_INVALID_INPUT');
    for (const [key, child] of Object.entries(value)) {
      need(!unsafe.has(key), 'ANALYZER_GRAPH_UNSAFE_PARAMETER');
      collect(child, [...path, key]);
    }
  }
  collect(step, []);
  return refs;
}

function stepFor(node: Node, key: string, budget: RecognitionWorkBudget): JsonObject {
  const parameters = node.parameters ?? {};
  need(!own(parameters, 'rows') && !own(parameters, 'groups'), 'ANALYZER_GRAPH_RESERVED_INPUT');
  const step = { id: node.id, action: node.action, [fieldFor(node.action)]: key };
  const { rows, groups } = node.conditions ?? {};
  const inputs = { ...parameters, ...(groups ? { groups } : {}), ...(rows && node.action !== 'read' ? { rows } : {}) };
  if (node.action === 'solve') {
    need(node.variables?.length && node.domains && new Set(node.variables).size === node.variables.length &&
      Object.keys(node.domains).length === node.variables.length && node.variables.every(variable => own(node.domains!, variable)),
    'ANALYZER_GRAPH_DOMAIN_MISSING');
    for (const domain of Object.values(node.domains)) if (!refValue(domain)) assertRecognitionDomain(domain, budget);
    return { ...step, inputs, variables: node.domains, ...(node.goal ? { goal: node.goal } : {}),
      ...(node.constraints ? { constraints: node.constraints } : {}) };
  }
  need(!(node.variables || node.domains || node.goal || node.constraints), 'ANALYZER_GRAPH_WRONG_ACTION_FIELD');
  if (node.action === 'read') return { ...step, ...(rows ? { where: rows } : {}), ...(Object.keys(inputs).length ? { inputs } : {}) };
  return { ...step, inputs };
}

/** Call once after the common authorized C04 decoder has verified the candidate. */
export async function compileRecognitionPlan(
  input: Readonly<{ nodes: readonly Node[]; bindings: readonly RecognitionBinding[]; basis: JsonObject; requestId: string; sourceDigest: string }>,
  proof: PlanProof,
  budget: RecognitionWorkBudget,
) {
  const { nodes, bindings, basis, requestId, sourceDigest } = freezeRecognitionValue(structuredClone(input));
  need(basis.registryVersion === recognitionWire.registry.version && requestId && sourceDigest, 'ANALYZER_GRAPH_BASIS_INVALID');
  const frame = Object.freeze({ basis, basisDigest: recognitionDigest(basis), sourceDigest, requestId, registryHash: recognitionWire.registryHash });
  need(await proof.current(frame), 'ANALYZER_GRAPH_BASIS_STALE');
  const by = new Map<string, { node: Node; execution: RecognitionExecution; step?: JsonObject; outputs: readonly string[] }>();
  const expected: Occurrence[] = [];
  for (const node of nodes) {
    budget.tick();
    need(validId.test(node.id) && !by.has(node.id) && typeof node.visible === 'boolean', 'ANALYZER_GRAPH_INVALID_NODE');
    const execution = executions.get(recognitionExecutionKey(node));
    need(execution && (!execution.internal || node.internal === true), 'ANALYZER_GRAPH_UNREGISTERED_SIGNATURE');
    need(node.blocked || node.proof === 'true' || node.proof === 'model_only' && !execution.internal &&
      ['read', 'compute', 'explain'].includes(node.action), 'ANALYZER_GRAPH_SOURCE_PROOF_REQUIRED');
    if (node.blocked) {
      by.set(node.id, { node, execution, outputs: [] });
      continue;
    }
    need(await proof.verifyNode(node, execution, frame, budget), 'ANALYZER_GRAPH_NODE_PROOF');
    const step = stepFor(node, execution.key, budget);
    const outputs = node.requestedOutputs ?? [recognitionResultKey];
    need((!node.visible || outputs.length) && new Set(outputs).size === outputs.length &&
      outputs.every(key => execution.outputs.some(output => output.key === key)), 'ANALYZER_GRAPH_UNKNOWN_OUTPUT');
    by.set(node.id, { node, execution, step, outputs });
    expected.push(...occurrences(step, node.id, budget));
  }

  const active = new Map<string, RecognitionBinding>();
  for (const binding of bindings) {
    budget.tick();
    const consumer = by.get(binding.consumer);
    need(consumer, 'ANALYZER_GRAPH_UNKNOWN_CONSUMER');
    if (consumer.node.blocked) continue;
    const key = refKey(binding);
    need(!active.has(key), 'ANALYZER_GRAPH_DUPLICATE_BINDING');
    active.set(key, binding);
  }
  need(active.size === expected.length && expected.every(ref => active.has(refKey(ref))), 'ANALYZER_GRAPH_MISSING_OR_EXTRA_BINDING');
  for (const ref of expected) {
    const descriptor = by.get(ref.producer)?.execution.outputs.find(output => output.key === ref.output);
    need(descriptor && descriptor.reference !== false && descriptor.key !== recognitionResultKey, 'ANALYZER_GRAPH_DISPLAY_REFERENCE');
    if (ref.path[0] === 'variables') {
      need(ref.path.length === 2 && descriptor.type?.startsWith('domain:'), 'ANALYZER_GRAPH_DOMAIN_REFERENCE');
    } else {
      need(!descriptor.type?.startsWith('domain:'), 'ANALYZER_GRAPH_UNEXPECTED_DOMAIN');
    }
    need(await proof.verifyBinding(active.get(refKey(ref))!, descriptor, by.get(ref.consumer)!.execution, frame, budget),
      'ANALYZER_GRAPH_BINDING_PROOF');
  }
  need(await proof.current(frame), 'ANALYZER_GRAPH_BASIS_STALE');
  const { order, blocked, pruned } = admitRecognitionDependencies(nodes, expected, budget);
  if (!order.length) return { envelope: null, blocked, pruned };
  const kept = new Set(order);
  const plan = {
    steps: order.map(id => by.get(id)!.step!),
    outputs: nodes.filter(node => node.visible && kept.has(node.id))
      .flatMap(node => by.get(node.id)!.outputs.map(output => ({ ref: node.id, output }))),
  };
  assertRecognitionPlan(plan);
  const envelope = {
    [issue]: true as const,
    ...frame, plan, planDigest: recognitionDigest(plan), nodes,
    bindings: [...active.values()].filter(binding => kept.has(binding.consumer)),
    visibleRoots: nodes.filter(node => node.visible).map(node => node.id), blocked, pruned,
  };
  Object.defineProperty(envelope, issue, { enumerable: false });
  freezeRecognitionValue(envelope);
  issuedPlans.add(envelope);
  return { envelope, blocked, pruned };
}

export function recognitionStepDescriptor(plan: SealedRecognitionPlan, step: JsonObject): RecognitionExecution {
  need(issuedPlans.has(plan) && typeof step.action === 'string' && plan.plan.steps.includes(step), 'ANALYZER_GRAPH_UNSEALED_PLAN');
  const entry = executions.get(String(step[fieldFor(step.action)]));
  need(entry, 'ANALYZER_GRAPH_UNREGISTERED_SIGNATURE');
  return entry;
}
