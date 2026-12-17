import { strict as assert } from 'node:assert';
import test from 'node:test';
import { invokeRecognitionCalculator } from '../src/analyzer-recognition-calculators.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import type { RecognitionPlanPorts } from '../src/analyzer-recognition-execute.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import type { RecognitionBinding } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const basedOn = { registryVersion: String(recognitionWire.registry.version), scopeKey: 'synthetic-only', dataRevision: 'same-snapshot' };
const frame = { requestId: 'offline-graph', sourceDigest: 'verified-fixture-source', basis: basedOn };
const base = { action: 'compute', visible: true, proof: 'true' as const, variant: 'registered' };
const loan = { ...base, id: 'principal', subject: 'loan', operation: 'loan', visible: false,
  parameters: { 'loan.principal': '10000000', 'loan.annualRate': '0', 'loan.months': '12', 'loan.payment': 'annuity' } };
const deposit = { ...base, id: 'deposit', subject: 'deposit', operation: 'deposit',
  parameters: { 'deposit.principal': '1000000', 'deposit.annualRate': '0', 'deposit.months': '12', 'deposit.capitalization': false } };
const occurrence = (consumer: string, producer: string, output: string, field: string): RecognitionBinding =>
  ({ consumer, producer, output, path: ['inputs', field], proof: { source: 'synthetic typed relationship' } });
const graphBudget = () => {
  let work = 0;
  return { tick(amount = 1) { work += amount; assert.ok(work <= 65536); } };
};
const proof = {
  current: async () => true,
  verifyNode: async (_node: unknown, descriptor: { adapter: string }) => descriptor.adapter === 'calculator',
  verifyBinding: async (binding: RecognitionBinding, descriptor: { key: string }) => binding.output === descriptor.key,
};
function runtime() {
  const invoked: string[] = [];
  const ports: RecognitionPlanPorts = {
    claimExecution: async () => true,
    current: async () => true,
    verifyResultBinding: async (binding, fact) => binding.output === fact.output && fact.type === 'money',
    materialize: async (_binding, receipt) => ({ value: receipt.value, basisDigest: receipt.basisDigest, receiptDigest: recognitionDigest(receipt) }),
    validateMaterialized: async (step, execution, _sources, plan) =>
      step.operation === execution.key && plan.basis.scopeKey === 'synthetic-only',
    async invoke(step, execution, _sources, plan, budget) {
      const node = plan.nodes.find(node => node.id === step.id)!;
      invoked.push(String(step.id));
      const result = invokeRecognitionCalculator(execution.key, node.variant!, step.inputs as JsonObject, budget);
      const outputs: Awaited<ReturnType<RecognitionPlanPorts['invoke']>>['outputs'] = {
        [recognitionResultKey]: { quality: 'exact', type: 'display_result', role: 'display',
          value: JSON.parse(JSON.stringify(result)), referenceEligible: false, provenance: { source: 'actual calculator' } },
        ...(result.kind === 'loan' ? {
          'loan.principal': { quality: 'exact', type: 'money', role: 'money', value: result.principalMinor,
            referenceEligible: true, provenance: { source: 'actual calculator' } },
        } as const : {}),
      };
      return { stepId: String(step.id), executionKey: execution.key, basisDigest: plan.basisDigest, status: 'ok', outputs };
    },
    verifyResult: async result => result.outputs[recognitionResultKey]?.quality === 'exact',
    verifyOutput: async (fact, descriptor) => fact.type === descriptor.type,
    verifyIndependentOutput: async () => false,
    classifyError: async () => 'global',
  };
  return { ports, invoked };
}

test('one Plan materializes a typed financial result, prunes hidden work and preserves original root order', async () => {
  const depositUsingLoan = { ...deposit, parameters: { ...deposit.parameters,
    'deposit.principal': { ref: 'principal', output: 'loan.principal' } } };
  const result = await compileRecognitionPlan({ ...frame,
    nodes: [depositUsingLoan, { ...deposit, id: 'independent' }, loan, { ...deposit, id: 'unused', visible: false }],
    bindings: [occurrence('deposit', 'principal', 'loan.principal', 'deposit.principal')],
  }, proof, graphBudget());
  assert.ok(result.envelope);
  assert.deepEqual(result.pruned, ['unused']);
  const { envelope } = result;
  assert.deepEqual(envelope.plan.steps.map(step => step.id), ['independent', 'principal', 'deposit']);
  assert.deepEqual(envelope.plan.outputs.map(output => output.ref), ['deposit', 'independent']);
  const { ports, invoked } = runtime();
  const executed = await executeRecognitionPlan(envelope, ports, graphBudget());
  assert.equal(executed.status, 'ok');
  assert.deepEqual(invoked, ['independent', 'principal', 'deposit']);
  assert.equal(executed.metrics.materializations, 1);
  const first = executed.outputs[0];
  assert.ok(first && 'id' in first && first.outputs[0]?.fact.quality === 'exact');
  assert.equal((first.outputs[0].fact.value as JsonObject).endingMinor, '10000000');
  await assert.rejects(executeRecognitionPlan(envelope, ports, graphBudget()), /ANALYZER_GRAPH_ALREADY_EXECUTED/);
});

test('known blocked consumer bindings and cycles leave an independent request executable', async () => {
  const blocked = { ...loan, id: 'blocked', blocked: true, visible: true };
  const consumer = { ...deposit, id: 'consumer', parameters: { ...deposit.parameters,
    'deposit.principal': { ref: blocked.id, output: 'loan.principal' } } };
  const cycle = { ...loan, id: 'self', visible: true, parameters: { ...loan.parameters,
    'loan.principal': { ref: 'self', output: 'loan.principal' } } };
  const known = [occurrence('blocked', 'principal', 'loan.principal', 'loan.principal'),
    occurrence('consumer', 'blocked', 'loan.principal', 'deposit.principal'),
    occurrence('self', 'self', 'loan.principal', 'loan.principal')];
  const input = { ...frame, nodes: [blocked, consumer, cycle, loan, deposit], bindings: known };
  const result = await compileRecognitionPlan(input, proof, graphBudget());
  assert.ok(result.envelope);
  assert.deepEqual(result.blocked, ['blocked', 'consumer', 'self']);
  assert.deepEqual(result.pruned, ['principal']);
  const { ports, invoked } = runtime();
  const outcome = await executeRecognitionPlan(result.envelope, ports, graphBudget());
  assert.equal(outcome.status, 'partial');
  assert.deepEqual(invoked, ['deposit']);
  await assert.rejects(compileRecognitionPlan({ ...input, bindings: [...known, occurrence('unknown', 'principal', 'loan.principal', 'loan.principal')] },
    proof, graphBudget()), /ANALYZER_GRAPH_UNKNOWN_CONSUMER/);
});

test('compilation is insulated from mutation before authorization; errors discard staged results', async () => {
  const draft = structuredClone(deposit);
  const work = compileRecognitionPlan({ ...frame, nodes: [draft], bindings: [] }, proof, graphBudget());
  draft.parameters['deposit.principal'] = '9000000';
  const result = await work;
  assert.ok(result.envelope);
  assert.equal((result.envelope.plan.steps[0]!.inputs as JsonObject)['deposit.principal'], '1000000');
  const { ports } = runtime();
  let allowed = true;
  const outcome = await executeRecognitionPlan(result.envelope, { ...ports, current: async () => allowed,
    invoke: async (...args) => { allowed = false; return ports.invoke(...args); } }, graphBudget());
  assert.deepEqual(outcome, { status: 'stale', outputs: [], nodeStates: [], metrics: { invocations: 1, materializations: 0 } });
});
