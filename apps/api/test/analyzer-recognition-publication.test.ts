import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import {
  matchesRecognitionPublication, prepareRecognitionPublication, recognitionPublicationVersion,
} from '../src/analyzer-recognition-publication.ts';
import type { RecognitionPublicationEvidence } from '../src/analyzer-recognition-publication.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';

const digest = (text: string) => createHash('sha256').update(text).digest('hex');
const key = new Uint8Array(32).fill(17);
const requestId = 'c0d56f0b-cf0a-4362-aa63-046c78ae9a44';
const scope = {
  ownerId: 'private-test-owner',
  chatId: '9925b78a-ba33-4111-b2a8-6c8c0d02cf8a',
  chatEpoch: '7c7c75fe-92d2-48ad-b9e7-fb5c8600273e',
  generation: 'f13defcf-eb10-48be-835c-e7798aa5b71e',
};
const syntheticSource = 'Условный тестовый вклад, без реальных данных.';
const frame = { requestId, sourceDigest: digest(JSON.stringify(syntheticSource)),
  basis: { ...scope, registryVersion: String(recognitionWire.registry.version), dataRevision: '7', accessRevision: '3' } };

const seed: RecognitionPublicationEvidence = {
  requestId, scope, requestFingerprint: digest('existing authenticated request fingerprint'),
  sourceDigest: frame.sourceDigest, basisDigest: recognitionDigest(frame.basis), planDigest: null,
  resultDigest: recognitionDigest({ outcomes: [{ id: 'one', status: 'unresolved' }] }),
  dependencyDigest: recognitionDigest([]),
};
const work = () => {
  let units = 0;
  return { tick(amount = 1) { units += amount; assert.ok(units <= 65536); } };
};

test('publication binds a genuine compiled Plan and verified calculator execution without retaining source or output bytes', async () => {
  // Synthetic DB authority/authorization only. Calculator, compiler and
  // result verification are the actual implementation; no provider/DB here.
  const { envelope } = await compileRecognitionPlan({ ...frame, nodes: [{
    action: 'compute', visible: true, proof: 'true', variant: 'registered', id: 'deposit',
    subject: 'deposit', operation: 'deposit', parameters: { 'deposit.principal': '1000000', 'deposit.annualRate': '5',
      'deposit.months': '12', 'deposit.capitalization': false },
  }], bindings: [] }, {
    current: async () => true,
    verifyNode: async (_node, descriptor) => descriptor.adapter === 'calculator',
    verifyBinding: async () => false,
  }, work());
  assert.ok(envelope);
  const execution = await executeRecognitionPlan(envelope, {
    ...recognitionCalculatorExecutionPorts(),
    claimExecution: async () => true,
    current: async () => true,
    verifyResultBinding: async () => false,
    materialize: async () => assert.fail('Unexpected materialization'),
    validateMaterialized: async (step, registered) => step.operation === registered.key,
    classifyError: async () => 'global',
  }, work());
  assert.equal(execution.status, 'ok');
  assert.equal(execution.metrics.invocations, 1);
  assert.ok(execution.outputs.length > 0);
  const evidence: RecognitionPublicationEvidence = {
    ...seed, basisDigest: envelope.basisDigest, planDigest: envelope.planDigest,
    resultDigest: recognitionDigest(execution), dependencyDigest: recognitionDigest([]),
  };
  const receipt = prepareRecognitionPublication(evidence, key);
  assert.ok(Object.isFrozen(receipt));
  assert.equal(receipt.version, recognitionPublicationVersion);
  assert.equal(receipt.planDigest, envelope.planDigest);
  const serialized = JSON.stringify(receipt);
  assert.ok(serialized.length < 1024);
  for (const privateValue of [syntheticSource, scope.ownerId, scope.chatId, scope.chatEpoch, scope.generation,
    JSON.stringify(execution.outputs)]) assert.ok(!serialized.includes(privateValue));
  // JSONB object key order is irrelevant; all typed fields must still match.
  const restored = Object.fromEntries(Object.entries(JSON.parse(serialized)).reverse());
  assert.equal(matchesRecognitionPublication(restored, evidence, key), true);
  assert.equal(matchesRecognitionPublication(restored, { ...evidence, planDigest: null }, key), false);
  assert.equal(matchesRecognitionPublication(restored, { ...evidence, resultDigest: recognitionDigest({ ...execution, status: 'partial' }) }, key), false);
});

test('planless receipt is explicit and bound to the exact authorized request, life cycle and dependency set', () => {
  const receipt = prepareRecognitionPublication(seed, key);
  assert.equal(receipt.planDigest, null);
  assert.equal(matchesRecognitionPublication(receipt, seed, key), true);
  const changes: Partial<RecognitionPublicationEvidence>[] = [
    { requestId: 'd99cd95b-1e1e-473f-a23f-933a4425c391' },
    { requestFingerprint: digest('updated authenticated payload') },
    { sourceDigest: digest('changed exact safe text') },
    ...Object.keys(scope).map(field => ({ scope: { ...scope, [field]: scope[field as keyof typeof scope] === scope.ownerId
      ? 'other-test-owner' : '5bab9c99-6ab7-404f-ab46-fbbe2cf6970d' } })),
    { basisDigest: recognitionDigest({ ...frame.basis, dataRevision: '8' }) },
    { basisDigest: recognitionDigest({ ...frame.basis, accessRevision: '4' }) },
    { planDigest: digest('different compiled plan') },
    { dependencyDigest: recognitionDigest(['ef25067b-0ed0-434d-9610-7188a2857a1f']) },
  ];
  for (const changed of changes) assert.equal(matchesRecognitionPublication(receipt, { ...seed, ...changed }, key), false);
});

test('unknown purpose, malformed storage and other wrapping key are rejected; issuing needs valid fixed-width evidence', () => {
  const receipt = prepareRecognitionPublication(seed, key);
  const wrongKey = new Uint8Array(32).fill(19);
  for (const invalid of [null, [], { result: receipt }, { ...receipt, version: 'cashneuro-recognition-publication/0' },
    { ...receipt, mac: 'a'.repeat(64) }, { ...receipt, mac: receipt.mac.toUpperCase() },
    { ...receipt, mac: receipt.mac + '\n' }, { ...receipt, resultDigest: digest('other') },
    { ...receipt, details: 'not an allowed field' }]) assert.equal(matchesRecognitionPublication(invalid, seed, key), false);
  assert.equal(matchesRecognitionPublication(receipt, seed, wrongKey), false);
  assert.throws(() => prepareRecognitionPublication({ ...seed, planDigest: '' }, key), /ANALYZER_PUBLICATION_EVIDENCE_INVALID/);
  assert.throws(() => prepareRecognitionPublication({ ...seed, dependencyDigest: 'a'.repeat(65) }, key), /ANALYZER_PUBLICATION_EVIDENCE_INVALID/);
  assert.throws(() => prepareRecognitionPublication(seed, key.subarray(0, 31)), /ANALYZER_PUBLICATION_KEY_INVALID/);
});
