import { strict as assert } from 'node:assert';
import test from 'node:test';
import { invokeRecognitionCalculator } from '../src/analyzer-recognition-calculators.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { recognitionContract } from '../src/analyzer-recognition-dispatch.ts';
import type { RecognitionCertificate } from '../src/analyzer-recognition-dispatch.ts';
import { decideRecognition } from '../src/analyzer-recognition-routing.ts';
import type { RecognitionFacts } from '../src/analyzer-recognition-routing.ts';
import { coordinateRecognitionTurn } from '../src/analyzer-recognition-turn.ts';
import type { RecognitionCoordinatorPorts } from '../src/analyzer-recognition-turn.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const certificate: RecognitionCertificate = {
  contract: recognitionContract, primaryProfileId: 'offline', revision: 'test/1', deploymentScope: 'test',
  provider: 'cloud', endpoint: 'https://foundation-models.api.cloud.ru/v1/chat/completions',
  model: 'offline-only', counterId: 'synthetic-counter', templateHash: 'synthetic-template',
  pathMaxRequestBytes: 262144, maxRequestBytes: 262144, contextLimit: 16000, outputLimit: 2000, p95Ms: 2000, timeoutMs: 30000,
  features: [], price: { currency: 'RUB', version: 'test-price', inputRubPerMillion: '1', outputRubPerMillion: '2' },
};
const facts: RecognitionFacts = { origin: 'local', access: 'allowed', proof: 'true', schemaOK: true, catalogComplete: true,
  representable: 'true', modelPermitted: true, sourceIntact: true, budgetAvailable: true, proofPossible: true, action: 'compute' };
const node = { id: 'scenario', action: 'compute', subject: 'deposit', operation: 'deposit', visible: true,
  proof: 'true' as const, variant: 'registered', parameters: { 'deposit.principal': '12500000', 'deposit.annualRate': '0',
    'deposit.months': '12', 'deposit.capitalization': false } };
const input = () => ({ requestId: 'test/turn', original: 'Вклад 125000 рублей на 12 месяцев, 0%, без капитализации.',
  basis: { registryVersion: recognitionContract.registryVersion, dataRevision: 'synthetic-snapshot' }, certificate,
  deploymentScope: 'test', primaryProfileId: 'offline', maxOutputTokens: 200, deadline: performance.now() + 45000, tailMs: 10000 });

function harness(mode: 'local' | 'model') {
  const seen = { extract: 0, bind: 0, project: 0, verify: 0, dispatch: 0, compile: 0, calculate: 0, released: 0 };
  let allowed = true, failDelivery = false;
  type Staged = Parameters<RecognitionCoordinatorPorts<string>['commit']>[1];
  let committed: Staged | null = null;
  const branch = { id: 'branch', facts: { ...facts, proof: mode === 'model' ? 'unknown' as const : 'true' as const },
    nodes: mode === 'model' ? [] : [node] };
  const ports: RecognitionCoordinatorPorts<string> = {
    now: () => performance.now(),
    authorize: async () => allowed,
    claim: async () => committed ? { state: 'replay', result: committed } : { state: 'claimed', ticket: 'lease' },
    async extract(original, frame) {
      seen.extract++;
      return { sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest, evidence: { original } };
    },
    async bind(source) { seen.bind++; return { ...source, partition: mode === 'model' ? 'opaque' : 'exact_partition', branches: [branch] }; },
    async resolve() { assert.fail('unexpected authorization resolution'); },
    async project() { seen.project++; return { candidates: ['calc:deposit'], complete: true, context: [],
      canValidate: true, fullSource: true, requiredFeatures: [] }; },
    async countTokens(_body, wireDigest) { return { wireDigest, model: certificate.model, method: 'exact',
      counterId: certificate.counterId, templateHash: certificate.templateHash, inputBound: 1000 }; },
    async dispatch(quote, ticket) {
      seen.dispatch++;
      assert.equal(ticket, 'lease');
      assert.equal(quote.certificate.model, certificate.model);
      if (failDelivery) throw new Error('injected unknown delivery');
      return { value: JSON.stringify({ tasks: [{
        id: node.id, action: 'compute', subject: 'deposit', operation: 'deposit_projection',
        parameters: { 'deposit.principal': '125000 рублей', 'deposit.annualRate': '0%', 'deposit.months': '12 месяцев', 'deposit.capitalization': 'без капитализации' },
      }] }) };
    },
    sourceCase: () => 'deposit',
    async verifyCandidate(decoded, _projection, _needs, source) {
      seen.verify++;
      const task = decoded.rows[0];
      assert.equal(task?.status, 'candidate');
      assert.equal(task?.task.operation, 'deposit');
      return { sourceDigest: source.sourceDigest, basisDigest: source.basisDigest, partition: 'exact_partition',
        fullCoverage: true, localPreserved: true, branches: [{ ...branch, facts, nodes: [node] }] };
    },
    async resolveData() { assert.fail('unexpected data fetch'); },
    async resolveViewsAndCommands() { assert.fail('unexpected view or command'); },
    async graph(outcomes) { seen.compile++; return { nodes: outcomes.flatMap(row => row.nodes ?? []), bindings: [] }; },
    planProof: { current: async () => allowed, verifyNode: async () => true, verifyBinding: async () => false },
    execution: () => ({
      claimExecution: async () => true, current: async () => allowed,
      verifyResultBinding: async () => false, async materialize() { assert.fail('unexpected dependency'); },
      validateMaterialized: async () => true,
      async invoke(step, descriptor, _sources, plan, budget) {
        seen.calculate++;
        const result = invokeRecognitionCalculator(descriptor.key, 'registered', step.inputs as JsonObject, budget);
        assert.ok(result.kind === 'deposit');
        return { basisDigest: plan.basisDigest, stepId: String(step.id), executionKey: descriptor.key, status: 'ok',
          outputs: { [recognitionResultKey]: { quality: 'exact', type: 'display_result', role: 'display',
            referenceEligible: false, value: result.endingMinor, provenance: { source: 'actual calculator' } } } };
      },
      verifyResult: async () => true, verifyOutput: async () => true, verifyIndependentOutput: async () => false,
      classifyError: async () => 'global',
    }),
    async commit(_ticket, result, current) {
      if (!await current()) return false;
      committed = result;
      return true;
    },
    async release() { seen.released++; },
  };
  return { ports, seen, loseAccess() { allowed = false; }, loseDelivery() { failDelivery = true; } };
}

test('one coordinator executes independently proved local work without a provider and replays its durable result', async () => {
  const h = harness('local'), turn = input();
  const executed = await coordinateRecognitionTurn(turn, h.ports);
  assert.equal(executed.status, 'committed');
  assert.equal(executed.result.execution?.status, 'ok');
  assert.equal((await coordinateRecognitionTurn(turn, h.ports)).status, 'replay');
  assert.deepEqual(h.seen, { extract: 1, bind: 1, project: 0, verify: 0, dispatch: 0, compile: 1, calculate: 1, released: 0 });
  h.loseAccess();
  assert.equal((await coordinateRecognitionTurn(turn, h.ports)).status, 'blocked');
});

test('an unproved branch uses one sealed primary reply and executes its checked financial recipe', async () => {
  const h = harness('model'), turn = input();
  const result = await coordinateRecognitionTurn(turn, h.ports);
  assert.equal(result.status, 'committed');
  assert.equal(result.result.execution?.status, 'ok');
  assert.deepEqual(h.seen, { extract: 1, bind: 1, project: 1, verify: 1, dispatch: 1, compile: 1, calculate: 1, released: 0 });
});

test('unknown delivery and absent certification cannot start execution or another send', async () => {
  const lost = harness('model');
  lost.loseDelivery();
  const turn = input(), first = await coordinateRecognitionTurn(turn, lost.ports);
  assert.equal(first.status, 'committed');
  assert.equal(first.result.outcomes[0]?.status, 'unresolved');
  assert.equal((await coordinateRecognitionTurn(turn, lost.ports)).status, 'replay');
  assert.equal(lost.seen.dispatch, 1);
  assert.equal(lost.seen.calculate, 0);
  const absent = harness('model');
  await coordinateRecognitionTurn({ ...input(), certificate: null }, absent.ports);
  assert.equal(absent.seen.project, 0);
  assert.equal(absent.seen.dispatch, 0);
});

test('a mutable candidate cannot replace a verified amount during a later authorization check', async () => {
  const h = harness('model');
  const pendingNodes = [{ ...node, parameters: { ...node.parameters } }];
  let mutate = false;
  const ports: RecognitionCoordinatorPorts<string> = { ...h.ports,
    async authorize() {
      if (mutate) pendingNodes[0]!.parameters['deposit.principal'] = '1';
      return true;
    },
    async verifyCandidate(...args) {
      const checked = await h.ports.verifyCandidate(...args);
      mutate = true;
      return { ...checked, branches: checked.branches.map(branch => ({ ...branch, nodes: pendingNodes })) };
    },
  };
  const result = await coordinateRecognitionTurn(input(), ports);
  assert.equal(result.status, 'committed');
  assert.equal(result.result.outcomes[0]?.nodes?.[0]?.parameters?.['deposit.principal'], '12500000');
  assert.equal(pendingNodes[0]!.parameters['deposit.principal'], '1');
});

test('an authorized historical view cannot be promoted into a command by its resolution port', async () => {
  const h = harness('local');
  const result = await coordinateRecognitionTurn(input(), { ...h.ports,
    async bind(source) { return { ...source, partition: 'exact_partition', branches: [{ id: 'view', facts, nodes: [], mode: 'view' }] }; },
    async resolveViewsAndCommands() { return [{ id: 'view', status: 'command_ready' }]; },
  });
  assert.deepEqual(result, { status: 'blocked', detail: 'view_receipt' });
  assert.equal(h.seen.released, 1);
});

test('a fully blocked compiled graph cannot commit a ready branch', async () => {
  const h = harness('local');
  const result = await coordinateRecognitionTurn(input(), { ...h.ports,
    async graph() { return { nodes: [{ ...node, blocked: true }], bindings: [] }; },
  });
  assert.equal(result.status, 'committed');
  assert.equal(result.result.outcomes[0]?.status, 'unresolved');
  assert.equal(h.seen.calculate, 0);
});

test('model-only interpretation requires all hard checks and never admits an effect', () => {
  const safe = { ...facts, origin: 'model' as const, proof: 'model_only' as const,
    hardChecks: Array<'pass'>(9).fill('pass') };
  assert.equal(decideRecognition(safe), 'interpreted_needs_compilation');
  assert.equal(decideRecognition({ ...safe, hardChecks: ['pass'] }), 'unresolved');
  assert.equal(decideRecognition({ ...safe, effect: true }), 'unresolved');
  assert.equal(decideRecognition({ ...safe, action: 'propose_change' }), 'unresolved');
  assert.equal(decideRecognition({ ...safe, proof: 'false', repairAvailable: true, repairUsed: true }), 'unresolved');
  assert.equal(decideRecognition({ ...facts, access: 'denied' }), 'reject_access');
});
