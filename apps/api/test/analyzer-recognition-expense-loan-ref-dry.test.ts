import { strict as assert } from 'node:assert';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { invokeRecognitionCalculator, recognitionCalculatorSlot } from '../src/analyzer-recognition-calculators.ts';
import { recognitionExecutionKey, recognitionLeafSignature, recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import type { RecognitionPlanPorts } from '../src/analyzer-recognition-execute.ts';
import { prepareRecognitionExpenseLoanMaterialization, recognitionExpenseLoanEdgeVersion } from '../src/analyzer-recognition-expense-loan-materialization.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { reconfirmRecognitionLedgerReferenceEvidence, recognitionExactLedgerReferenceIssuer, recognitionLedgerExecutionPorts } from '../src/analyzer-recognition-ledger-execution.ts';
import { bindRecognitionLedgerQuery, verifyRecognitionLedgerCandidate } from '../src/analyzer-recognition-ledger-binding.ts';
import { compileRecognitionPlan, recognitionStepDescriptor } from '../src/analyzer-recognition-plan.ts';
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
  return { input, proof, semantic, loan, source: issued.source };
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

test('C09 accepts no copied issuer, unsealed plan, expired source or lookalike complete ledger receipt without a real issuer record', async () => {
  const { input, proof, source } = dryGraph();
  const edge = { ...input.bindings[0]!, proof: { version: recognitionExpenseLoanEdgeVersion, sourceDigest: source.frame.sourceDigest,
    basisDigest: source.frame.basisDigest } };
  const compiled = await compileRecognitionPlan({ ...input, bindings: [edge] }, { ...proof,
    verifyBinding: async (candidate, ...args) =>
      isDeepStrictEqual(candidate, edge) && await proof.verifyBinding({ ...candidate, proof: binding.proof }, ...args),
  }, budget());
  const plan = compiled.envelope;
  assert.ok(plan);
  let privateReads = 0;
  const context = {
    basis,
    within: async (): Promise<never> => { privateReads++; throw new Error('test must not access the database'); },
    readRecognitionExtraction: async () => ({ status: 'issued' as const, source }),
  };
  assert.equal(recognitionExactLedgerReferenceIssuer(recognitionLedgerExecutionPorts(context, false, source)), null, 'no real calendar seam');
  const ledger = recognitionLedgerExecutionPorts({ ...context, readExactLedgerCalendar: async () => null }, false, source);
  const issuer = recognitionExactLedgerReferenceIssuer(ledger);
  assert.ok(issuer);
  const closed = recognitionLedgerExecutionPorts(context);
  const copied = Object.freeze({ ...ledger });
  assert.equal(recognitionExactLedgerReferenceIssuer(closed), null);
  assert.equal(recognitionExactLedgerReferenceIssuer(copied), null);
  assert.equal(prepareRecognitionExpenseLoanMaterialization(source, plan, copied), null);
  assert.equal(prepareRecognitionExpenseLoanMaterialization(source, structuredClone(plan), ledger), null);
  assert.equal(prepareRecognitionExpenseLoanMaterialization(structuredClone(source), plan, ledger), null);
  const originalNoProof = (await compileRecognitionPlan(input, proof, budget())).envelope!;
  assert.equal(prepareRecognitionExpenseLoanMaterialization(source, originalNoProof, ledger), null);
  const materializer = prepareRecognitionExpenseLoanMaterialization(source, plan, ledger);
  assert.ok(materializer, 'the gate can be prepared from the issued C04 envelope; no ledger read occurs');
  const producer = plan.plan.steps[0]!, receiver = recognitionStepDescriptor(plan, plan.plan.steps[1]!);
  const provenance = { stepId: 't1', owner: 'ledger', source: 'workspace_ledger', scope: 'known_workspace_accounts',
    metric: 'expenses', flow: 'period_total', unit: 'RUB', encoding: 'minor_integer_string',
    basisDigest: plan.basisDigest, planDigest: plan.planDigest, registryHash: plan.registryHash,
    dataRevision: basis.dataRevision, accessRevision: basis.accessRevision, inputDigest: recognitionDigest(producer),
    queryDigest: 'a'.repeat(64), dependencyDigest: 'b'.repeat(64), period: { start: '2026-10-01', end: '2026-11-01' },
    coverage: { status: 'reconciled', knownAccounts: 1, reconciledAccounts: 1, coveredAccountDays: 31,
      requiredAccountDays: 31, from: '2026-10-01', through: '2026-10-31' } };
  type Reference = Parameters<RecognitionPlanPorts['verifyResultBinding']>[1];
  const imitation: Reference = { producer: 't1', output: total, basisDigest: plan.basisDigest,
    value: '120001', type: 'money', role: 'money', referenceEligible: true, quality: 'exact', provenance };
  for (const extra of [
    {}, { value: '0' }, { value: '-1' }, { value: '1000000000000001' }, { quality: 'partial' },
    { role: 'monthly_money' }, { output: recognitionResultKey }, { producer: 't99' }, { basisDigest: 'c'.repeat(64) },
    { provenance: { ...provenance, unit: 'USD' } }, { provenance: { ...provenance, coverage: { ...provenance.coverage, coveredAccountDays: 30 } } },
  ] satisfies Partial<Reference>[]) {
    const candidate = { ...imitation, ...extra };
    assert.equal(issuer.matches(plan, candidate), false);
    assert.equal(await issuer.currentLineage(plan, candidate, budget()), null);
    assert.equal(await materializer.verifyResultBinding(edge, candidate, receiver, plan, budget()), false);
    await assert.rejects(materializer.materialize(edge, candidate, receiver, plan, budget()), /ANALYZER_EXPENSE_LOAN_REFERENCE_UNPROVED/u);
    assert.equal(await materializer.readAncestry(candidate, budget()), null);
  }
  assert.equal(await materializer.validateMaterialized(plan.plan.steps[1]!, receiver, [{ binding: edge, receipt: imitation }], plan, budget()), false);
  retireRecognitionExtractionSource(source);
  assert.equal(prepareRecognitionExpenseLoanMaterialization(source, plan, ledger), null);
  assert.equal(await materializer.verifyResultBinding(edge, imitation, receiver, plan, budget()), false);
  assert.equal(privateReads, 0);
});

test('fresh issuer evidence forbids a revoked statement or changed same-ID manifest and does not memoize prior success', async () => {
  const original = {
    assessment: { from: '2026-10-01', through: '2026-10-31', status: 'reconciled' as const,
      knownAccounts: 1, reconciledAccounts: 1, coveredAccountDays: 31, requiredAccountDays: 31 },
    manifest: { from: '2026-10-01', through: '2026-10-31', digest: '5'.repeat(64), fileIds: ['unchanged-file'] },
    contributorDigest: '6'.repeat(64),
  };
  let reads = 0;
  type Current = Awaited<ReturnType<Parameters<typeof reconfirmRecognitionLedgerReferenceEvidence>[1]>>;
  const fresh = async (value: Current) => {
    reads++;
    return value;
  };
  assert.equal(await reconfirmRecognitionLedgerReferenceEvidence(original, () => fresh(structuredClone(original))), true);
  assert.equal(await reconfirmRecognitionLedgerReferenceEvidence(original, () => fresh(null)), false); // revoked authority, same IDs in record
  assert.equal(await reconfirmRecognitionLedgerReferenceEvidence(original, () => fresh({
    ...original, manifest: { ...original.manifest, digest: '7'.repeat(64) },
  })), false, 'a different certificate/dataset for the same file IDs is not the original authority');
  assert.equal(await reconfirmRecognitionLedgerReferenceEvidence(original, () => fresh({
    ...original, contributorDigest: '7'.repeat(64),
  })), false, 'same verified file IDs and manifest do not cover a changed operation/batch dependency');
  assert.equal(await reconfirmRecognitionLedgerReferenceEvidence(original, () => fresh({
    ...original, assessment: { ...original.assessment, status: 'partial' },
  })), false);
  assert.equal(reads, 5);
});

test('opt-in ledger claims each sealed producer before its first await; an overlapping invocation cannot replace its record', async () => {
  const { input, proof, source } = dryGraph();
  const { envelope } = await compileRecognitionPlan(input, proof, budget());
  assert.ok(envelope);
  const step = envelope.plan.steps[0]!, descriptor = recognitionStepDescriptor(envelope, step);
  type Unresolved = {status: 'unresolved'; reason: string};
  let complete!: (value:Unresolved)=>void;
  const reading = new Promise<Unresolved>(resolve=>{complete=resolve;});
  let extractionChecks = 0, privateReads = 0;
  const context = {
    basis,
    readRecognitionExtraction: () => { extractionChecks++; return reading; },
    within: async (): Promise<never> => { privateReads++; throw new Error('test must not access the database'); },
    readExactLedgerCalendar: async () => null,
  };
  const enabled = recognitionLedgerExecutionPorts(context, false, source);
  const first = enabled.invoke(step, descriptor, [], envelope, budget());
  await assert.rejects(enabled.invoke(step, descriptor, [], envelope, budget()), /ANALYZER_LEDGER_EXACT_REFERENCE_ALREADY_INVOKED/u);
  assert.equal(extractionChecks, 1);
  complete({ status: 'unresolved', reason: 'dry held first invocation' });
  await assert.rejects(first, /ANALYZER_LEDGER_SOURCE_MISMATCH/u);
  await assert.rejects(enabled.invoke(step, descriptor, [], envelope, budget()), /ANALYZER_LEDGER_EXACT_REFERENCE_ALREADY_INVOKED/u);

  // The disabled issuer leaves the ordinary adapter's prior behavior intact.
  const ordinary = recognitionLedgerExecutionPorts(context);
  await assert.rejects(ordinary.invoke(step, descriptor, [], envelope, budget()), /ANALYZER_LEDGER_SOURCE_MISMATCH/u);
  await assert.rejects(ordinary.invoke(step, descriptor, [], envelope, budget()), /ANALYZER_LEDGER_SOURCE_MISMATCH/u);
  assert.equal(extractionChecks, 3);
  assert.equal(privateReads, 0);
});
