import { strict as assert } from 'node:assert';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { invokeRecognitionCalculator, recognitionCalculatorSlot } from '../src/analyzer-recognition-calculators.ts';
import { recognitionExecutionKey, recognitionLeafSignature, recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import type { RecognitionPlanPorts } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { bindRecognitionLedgerQuery, verifyRecognitionLedgerCandidate } from '../src/analyzer-recognition-ledger-binding.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import type { RecognitionBinding } from '../src/analyzer-recognition-plan.ts';
import { bindRecognitionScalar } from '../src/analyzer-recognition-reference.ts';
import { decodeRecognitionSemantic, recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const budget = () => recognitionWorkBudget(1000, () => 0, 65536);
const basis = {
  ownerId: 'offline-owner', generation: '0', chatId: 'offline-chat', chatEpoch: '0',
  accessRevision: '0', dataRevision: '0', globalRevision: 0,
  asOf: '2026-12-18T19:00:00.000Z', timezone: 'Europe/Moscow',
  registryVersion: recognitionWire.registry.version!, registryHash: recognitionWire.registryHash,
};
const loanLeaf = recognitionLeafSignature('loan'), loanKey = recognitionExecutionKey(loanLeaf);
const terms = { 'loan.annualRate': '0', 'loan.months': '1', 'loan.payment': 'differentiated' };
const slotKey = 'loan.principal', total = 'report.total';
const ref = { ref: 't1', output: total };
const binding = { producer: 't1', output: total, consumer: 't2', path: ['inputs', slotKey],
  proof: { source: 'dry-contract-witness-only' } } satisfies RecognitionBinding;

function dryGraph() {
  const producerText = 'Рассчитай сумму расходов за октябрь 2026 года';
  const original = producerText + '; затем рассчитай гипотетический кредит на эту сумму.';
  const frame = { requestId: 'dry-expense-principal', sourceDigest: recognitionDigest(original), basisDigest: recognitionDigest(basis) };
  const issued = issueRecognitionExtractionSource(frame, original, { basisDigest: frame.basisDigest, complete: true, entities: [] }, budget());
  assert.equal(issued.status, 'issued');
  const expense = bindRecognitionLedgerQuery(issued.source, basis, budget(), { id: 't1', start: 0, end: producerText.length });
  assert.equal(expense.status, 'proven');
  assert.equal(expense.node.parameters?.['analysis.metric'], 'expenses');
  // The consumer and Ref are contract specimens, not a proof of user intent.
  // Existing C04 grammar proves the expense clause only. No account is read.
  const parameters = { ...terms, [slotKey]: ref };
  const proposed = { id: 't2', ...loanLeaf, parameters };
  const semantic = decodeRecognitionSemantic(JSON.stringify({ tasks: [{ ...expense.expectedTask, emit: false }, proposed] }));
  const loan = { ...proposed, visible: true, variant: 'registered', proof: 'true' as const };
  const ledger = { ...expense.node, visible: false };
  const input = { ...frame, basis, nodes: [ledger, loan], bindings: [binding] };
  const proof: Parameters<typeof compileRecognitionPlan>[1] = {
    current: async candidate => candidate.basisDigest === frame.basisDigest && candidate.sourceDigest === frame.sourceDigest,
    verifyNode: async (node, descriptor, _frame, work) => descriptor.owner === 'ledger'
      ? isDeepStrictEqual(node, ledger) && verifyRecognitionLedgerCandidate(expense, expense.expectedTask, work)
      : descriptor.key === loanKey && isDeepStrictEqual(node, loan),
    verifyBinding: async (edge, output, receiver) =>
      isDeepStrictEqual(edge, binding) && output.key === total &&
      output.type === 'quantity_from_metric' && output.reference === 'conditional' && receiver.key === loanKey,
  };
  return { input, proof, semantic, loan };
}

test('existing Semantic and Plan admit the conditional typed expense Ref only with an exact C04 binding occurrence', async () => {
  const { input, proof, semantic, loan } = dryGraph();
  assert.deepEqual((semantic.tasks[1]!.parameters as JsonObject)[slotKey], ref);
  const compiled = await compileRecognitionPlan(input, proof, budget());
  assert.ok(compiled.envelope);
  assert.deepEqual(compiled.envelope.plan.steps.map(step => step.id), ['t1', 't2']);
  assert.deepEqual(compiled.envelope.visibleRoots, ['t2']);
  assert.deepEqual(compiled.envelope.plan.outputs, [{ ref: 't2', output: recognitionResultKey }]);
  assert.deepEqual((compiled.envelope.plan.steps[1]!.inputs as JsonObject)[slotKey], ref);
  await assert.rejects(compileRecognitionPlan(input, { ...proof, verifyBinding: async () => false }, budget()), /ANALYZER_GRAPH_BINDING_PROOF/u);
  await assert.rejects(compileRecognitionPlan({ ...input, bindings: [] }, proof, budget()), /ANALYZER_GRAPH_MISSING_OR_EXTRA_BINDING/u);
  await assert.rejects(compileRecognitionPlan({ ...input, bindings: [binding, binding] }, proof, budget()), /ANALYZER_GRAPH_DUPLICATE_BINDING/u);
  await assert.rejects(compileRecognitionPlan({ ...input, bindings: [{ ...binding, path: ['inputs', 'loan.months'] }] }, proof, budget()),
    /ANALYZER_GRAPH_MISSING_OR_EXTRA_BINDING/u);
  await assert.rejects(compileRecognitionPlan({ ...input, basis: { ...basis, ownerId: 'elsewhere' } }, proof, budget()),
    /ANALYZER_GRAPH_BASIS_STALE/u);
  const displayRef = { ref: 't1', output: recognitionResultKey };
  await assert.rejects(compileRecognitionPlan({ ...input,
    nodes: [input.nodes[0]!, { ...loan, parameters: { ...terms, [slotKey]: displayRef } }],
    bindings: [{ ...binding, output: recognitionResultKey }],
  }, { ...proof, verifyNode: async () => true }, budget()), /ANALYZER_GRAPH_DISPLAY_REFERENCE/u);
});

test('partial, ineligible and unavailable synthetic expense receipts never call C09 materialization or the loan', async () => {
  const { input, proof } = dryGraph();
  type Fact = Awaited<ReturnType<RecognitionPlanPorts['invoke']>>['outputs'][string];
  const baseFact = { type: 'money', value: '120001', role: 'money', provenance: {}, referenceEligible: false };
  for (const [status, fact] of [
    ['partial', { ...baseFact, quality: 'partial' }],
    ['ok', { ...baseFact, quality: 'exact' }],
    // C09 must not trust an adapter that accidentally marks a partial as referenceable.
    ['partial', { ...baseFact, quality: 'partial', referenceEligible: true }],
    ['unavailable', { quality: 'unavailable', reason: 'dry-no-receipt' }],
  ] as const satisfies readonly [string, Fact][]) {
    const { envelope } = await compileRecognitionPlan(input, proof, budget());
    assert.ok(envelope);
    const denied = async (): Promise<never> => { throw new Error('test port must not run'); };
    const seen: string[] = [];
    const ports: RecognitionPlanPorts = {
      current: async () => true, claimExecution: async () => true, classifyError: async () => 'global',
      verifyResult: async () => true, verifyOutput: async () => true, verifyIndependentOutput: denied,
      verifyResultBinding: denied, materialize: denied,
      validateMaterialized: async step => step.id === 't1',
      async invoke(step, descriptor, sources, plan) {
        seen.push(String(step.id));
        assert.deepEqual(sources, []);
        return { basisDigest: plan.basisDigest, stepId: 't1', executionKey: descriptor.key, status, outputs: { [total]: fact } };
      },
    };
    const ran = await executeRecognitionPlan(envelope, ports, budget());
    assert.deepEqual(seen, ['t1']);
    assert.equal(ran.status, 'unavailable');
    assert.deepEqual(ran.metrics, { invocations: 1, materializations: 0 });
    assert.deepEqual(ran.nodeStates, [['t1', status], ['t2', 'dependency_unavailable']]);
  }
});

test('existing scalar gate preserves minor units only for explicit same-scope hypotheticals; native principal has no zero/default', () => {
  type Source = Parameters<typeof bindRecognitionScalar>[0];
  const frame = { snapshot: recognitionDigest(basis), accessRevision: basis.accessRevision };
  const source: Source = {
    ...frame, scope: 'known_workspace_accounts', verified: true, success: true, accessible: true,
    knownOutputType: true, producer: 't1', output: total, role: 'money', actual: true,
    dimension: 'money', currency: 'RUB', flow: 'period_total', normalizedValue: '120001',
  };
  type Destination = Parameters<typeof bindRecognitionScalar>[1];
  const dest: Destination = {
    ...frame, sourceScope: source.scope, occurrence: 't2', executionKey: loanKey, variant: 'registered',
    path: [slotKey], branchResolved: true, hypothesis: true, flow: 'once_amount', slotFlowProved: true,
  };
  const witness = { producer: 't1', consumer: 't2', output: total, uniqueBinding: true, explicitBinding: true,
    provenanceCompatible: true, explicitHypotheticalAssignment: true };
  const slot = recognitionCalculatorSlot(loanKey, 'registered', [slotKey], budget())?.slot;
  assert.equal(slot?.role, slotKey);
  assert.equal(slot?.type, 'money');
  assert.equal(slot?.unit, 'RUB');
  assert.deepEqual(bindRecognitionScalar(source, dest, witness, budget()),
    { status: 'admit_materialization', normalizedValue: '120001', legacyValue: '1200.01' });
  for (const bad of [
    { verified: false }, { success: false }, { accessible: false }, { knownOutputType: false },
    { snapshot: 'stale' }, { accessRevision: 'changed' }, { scope: 'other' }, { producer: 't3' },
    { output: recognitionResultKey }, { dimension: 'integer' }, { currency: 'USD' },
    { flow: 'monthly_rate' }, { flow: 'daily_rate' }, { normalizedValue: '1200.01' },
    { normalizedValue: '0120001' }, { normalizedValue: null }, { normalizedValue: 120001 },
  ] satisfies Partial<Source>[]) assert.equal(bindRecognitionScalar({ ...source, ...bad }, dest, witness, budget()).status, 'reject', JSON.stringify(bad));
  for (const bad of [{ hypothesis: false }, { branchResolved: false }, { slotFlowProved: false }])
    assert.equal(bindRecognitionScalar(source, { ...dest, ...bad }, witness, budget()).status, 'reject');
  for (const bad of [{ provenanceCompatible: false }, { explicitHypotheticalAssignment: false }, { explicitBinding: false }, { uniqueBinding: false }])
    assert.equal(bindRecognitionScalar(source, dest, { ...witness, ...bad }, budget()).status, 'reject');

  // Native codec + calculator only: this numeric specimen is not an authenticated ledger total.
  const loan = invokeRecognitionCalculator(loanKey, 'registered', { ...terms, [slotKey]: '120001' }, budget());
  assert.equal(loan.kind, 'loan');
  assert.equal(loan.principalMinor, '120001');
  assert.equal(loan.input.principalRubles, '1200.01');
  assert.equal(loan.totalPaidMinor, '120001');
  for (const parameters of [terms, ...['0', '-1', '1000000000000001'].map(value => ({ ...terms, [slotKey]: value }))])
    assert.throws(() => invokeRecognitionCalculator(loanKey, 'registered', parameters, budget()), /CALCULATOR_(?:INPUT|CODEC)_INVALID/u);
});
