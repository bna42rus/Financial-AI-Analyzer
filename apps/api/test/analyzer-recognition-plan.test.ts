import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import type { RecognitionPlanPorts } from '../src/analyzer-recognition-execute.ts';
import { compileRecognitionPlan,recognitionStepDescriptor } from '../src/analyzer-recognition-plan.ts';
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
  const native = recognitionCalculatorExecutionPorts();
  const ports: RecognitionPlanPorts = {
    ...native,
    claimExecution: async () => true,
    current: async () => true,
    verifyResultBinding: async (binding, fact) => binding.output === fact.output && fact.type === 'money',
    materialize: async (_binding, receipt) => ({ value: receipt.value, basisDigest: receipt.basisDigest, receiptDigest: recognitionDigest(receipt) }),
    validateMaterialized: async (step, execution, _sources, plan) =>
      step.operation === execution.key && plan.basis.scopeKey === 'synthetic-only',
    async invoke(...args) {
      invoked.push(String(args[0].id));
      return native.invoke(...args);
    },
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

test('real registered calculator projects only explicitly selected facts in native units and with local evidence', async () => {
  const ratio = { ...base, id: 'pct', subject: 'financial_concept', operation: 'percentage',
    parameters: { 'scenario.base': '12345', 'scenario.percent': '10' }, requestedOutputs: ['percentage.share'] };
  const compiled = await compileRecognitionPlan({ ...frame, nodes: [{ ...loan, visible: true,
    requestedOutputs: ['loan.principal', 'loan.payment', 'loan.months'] },
    { ...deposit, requestedOutputs: ['deposit.contributed', 'deposit.interest', 'deposit.ending'] }, ratio], bindings: [] }, proof, graphBudget());
  assert.ok(compiled.envelope);
  const out = await executeRecognitionPlan(compiled.envelope, runtime().ports, graphBudget());
  assert.equal(out.status, 'ok');
  assert.equal(out.metrics.invocations, 3);
  const facts = out.outputs.flatMap(root => root.outputs.map(({ key, fact }) => {
    assert.equal(fact.quality, 'exact');
    if (fact.quality !== 'exact') throw new Error('wanted exact');
    assert.equal(fact.provenance.basisDigest, compiled.envelope!.basisDigest);
    assert.equal(fact.provenance.planDigest, compiled.envelope!.planDigest);
    assert.ok(fact.provenance.calculatorVersion);
    assert.equal(fact.provenance.variant, 'registered');
    return [key, fact.value, fact.type, fact.role, fact.provenance.unit, fact.provenance.locator];
  }));
  assert.deepEqual(facts, [
    ['loan.principal', '10000000', 'money', 'money', 'RUB', 'principalMinor'],
    ['loan.payment', '833333', 'money', 'monthly_payment', 'RUB', 'regularPaymentMinor'],
    ['loan.months', '12', 'count', 'duration', 'month', 'months'],
    ['deposit.contributed', '1000000', 'money', 'money', 'RUB', 'contributedMinor'],
    ['deposit.interest', '0', 'money', 'money', 'RUB', 'interestMinor'],
    ['deposit.ending', '1000000', 'money', 'money', 'RUB', 'endingMinor'],
    ['percentage.share', '1235', 'money', 'money', 'RUB', 'metric:share'],
  ]);
});

test('missing output authority cannot turn a raw timeline into a reference; an independent deposit still executes', async () => {
  const compiled = await compileRecognitionPlan({ ...frame, nodes: [{ ...loan, visible: true,
    requestedOutputs: ['loan.payment_schedule', 'loan.principal'] }, deposit], bindings: [] }, proof, graphBudget());
  assert.ok(compiled.envelope);
  const out = await executeRecognitionPlan(compiled.envelope, runtime().ports, graphBudget());
  assert.equal(out.status, 'partial');
  assert.deepEqual(out.outputs[0]!.outputs.map(o => o.fact), Array(2).fill({ quality: 'unavailable', reason: 'calculator_output_not_certified' }));
  assert.equal(out.outputs[1]!.outputs[0]!.fact.quality, 'exact');
});

test('a detached or shallow-rebuilt graph has no execution lease; the issued original is unaffected', async () => {
  const compiled = await compileRecognitionPlan({ ...frame, nodes: [deposit], bindings: [] }, proof, graphBudget());
  assert.ok(compiled.envelope);
  const { envelope } = compiled, { ports, invoked } = runtime();
  for (const copy of [{ ...envelope }, structuredClone(envelope)]) {
    await assert.rejects(executeRecognitionPlan(copy, ports, graphBudget()), /ANALYZER_GRAPH_UNSEALED_PLAN/);
  }
  assert.deepEqual(invoked, []);
  assert.equal((await executeRecognitionPlan(envelope, ports, graphBudget())).status, 'ok');
});

test('same calculator owner is not authority for another executable variant', async () => {
  const compiled = await compileRecognitionPlan({ ...frame, nodes: [{ ...deposit, variant: 'related_deposit_rate_changes' }],
    bindings: [] }, proof, graphBudget());
  assert.ok(compiled.envelope);
  const out = await executeRecognitionPlan(compiled.envelope, runtime().ports, graphBudget());
  assert.equal(out.status, 'unavailable');
  assert.deepEqual(out.outputs[0]!.outputs[0]!.fact, { quality: 'unavailable', reason: 'calculator_variant_not_supported' });
});

test('a different native amount is not a valid exact receipt even when its type and execution key match', async () => {
  const compiled = await compileRecognitionPlan({ ...frame, nodes: [{ ...deposit, requestedOutputs: ['deposit.ending'] }],
    bindings: [] }, proof, graphBudget());
  assert.ok(compiled.envelope);
  const { ports } = runtime();
  const out = await executeRecognitionPlan(compiled.envelope, { ...ports, async invoke(...args) {
    const receipt = await ports.invoke(...args);
    const fact = receipt.outputs['deposit.ending']!;
    assert.equal(fact.quality, 'exact');
    return { ...receipt, outputs: { 'deposit.ending': { ...fact, value: '1000001' } } };
  } }, graphBudget());
  assert.equal(out.status, 'technical_block');
  assert.deepEqual(out.outputs, []);
});

test('an unapplied requested prepayment does not gain an exact receipt', async () => {
  const payments = ['1', '2'].map(month => ({ 'loan.prepayments.month': month, 'loan.prepayments.amount': '10000000',
    'loan.prepayments.strategy': 'reduce_term' }));
  const compiled = await compileRecognitionPlan({ ...frame, nodes: [{ ...loan, visible: true,
    parameters: { ...loan.parameters, 'loan.prepayments': payments }, requestedOutputs: ['result.display'] }], bindings: [] }, proof, graphBudget());
  assert.ok(compiled.envelope);
  const out = await executeRecognitionPlan(compiled.envelope, runtime().ports, graphBudget());
  assert.equal(out.status, 'unavailable');
  assert.deepEqual(out.outputs[0]!.outputs[0]!.fact, { quality: 'unavailable', reason: 'calculator_unapplied_prepayment' });
});

test('an applied hypothetical early payment is not an independent downstream scalar',async()=>{
 const payment={'loan.prepayments.month':'2','loan.prepayments.amount':'200000','loan.prepayments.strategy':'reduce_term'};
 const compiled=await compileRecognitionPlan({...frame,nodes:[{...loan,visible:true,
  parameters:{...loan.parameters,'loan.prepayments':[payment]},requestedOutputs:['loan.interest_saved']}],bindings:[]},proof,graphBudget());
 assert.ok(compiled.envelope);
 const out=await executeRecognitionPlan(compiled.envelope,runtime().ports,graphBudget());
 assert.equal(out.status,'unavailable');
 assert.deepEqual(out.outputs[0]!.outputs[0]!.fact,{quality:'unavailable',reason:'calculator_output_not_certified'});
});

test('a materialized loan cannot remove or change a sealed indexed event to publish a different schedule',async()=>{
 const payment={'loan.prepayments.month':'2','loan.prepayments.amount':'200000','loan.prepayments.strategy':'reduce_term'};
 const compiled=await compileRecognitionPlan({...frame,nodes:[{...loan,visible:true,
  parameters:{...loan.parameters,'loan.prepayments':[payment]},requestedOutputs:['result.display']}],bindings:[]},proof,graphBudget());
 const original=compiled.envelope?.plan.steps[0];assert.ok(compiled.envelope&&original);
 const descriptor=recognitionStepDescriptor(compiled.envelope,original);
 const {ports}=runtime();
 for(const inputs of [loan.parameters,{...loan.parameters,'loan.prepayments':[{...payment,'loan.prepayments.month':'3'}]}]){
  const receipt=await ports.invoke({...original,inputs},descriptor,[],compiled.envelope,graphBudget());
  assert.equal(receipt.status,'unavailable');
  assert.deepEqual(receipt.outputs['result.display'],{quality:'unavailable',reason:'calculator_output_not_certified'});
 }
});
