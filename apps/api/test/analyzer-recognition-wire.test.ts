import { strict as assert } from 'node:assert';
import test from 'node:test';
import { assertRecognitionPlan, decodeRecognitionSemantic, recognitionRegistryCompatible, recognitionWire } from '../src/analyzer-recognition-wire.ts';

test('the delivered Semantic and Plan schemas keep model tasks and compiled steps distinct', () => {
  const semantic = { tasks: [{ id: 'principal', action: 'compute', subject: 'loan', operation: 'loan' },
    { action: 'compute', subject: 'money', operation: 'financial_expression',
      parameters: { principal: { ref: 'principal', output: 'loan.payment' } } }] };
  const plan = { steps: [{ id: 'principal', action: 'compute', operation: 'loan', inputs: { principal: '10000' } }],
    outputs: [{ ref: 'principal', output: 'loan.payment' }] };
  assert.deepEqual(decodeRecognitionSemantic(JSON.stringify(semantic)), semantic);
  assertRecognitionPlan(plan);
  assert.throws(() => assertRecognitionPlan(semantic), /ANALYZER_PLAN_SCHEMA_INVALID/);
  assert.throws(() => decodeRecognitionSemantic(JSON.stringify(plan)), /ANALYZER_SEMANTIC_SCHEMA_INVALID/);
  assert.throws(() => assertRecognitionPlan({ ...plan, outputs: [...plan.outputs, ...plan.outputs] }), /ANALYZER_PLAN_SCHEMA_INVALID/);
});

test('the Semantic schema preserves issues and rejects extra fields and reserved IDs', () => {
  const issue = { kind: 'ambiguous', quote: 'условие' };
  assert.deepEqual(decodeRecognitionSemantic(JSON.stringify({ tasks: [], issues: [issue] })), { tasks: [], issues: [issue] });
  for (const invalid of [
    { tasks: [] },
    { tasks: [{ action: 'compute', subject: 'loan', operation: 'deposit_projection', case: 'deposit' }] },
    { tasks: [{ action: 'read', subject: 'report', id: 'h1' }] },
    { tasks: [{ action: 'read', subject: 'report', id: 'view\n' }] },
    { tasks: [{ action: 'read', subject: 'report', id: '_ctx1' }] },
    { tasks: [], issues: [{ ...issue, arbitrary: true }] },
  ]) {
    assert.throws(() => decodeRecognitionSemantic(JSON.stringify(invalid)), /ANALYZER_SEMANTIC_SCHEMA_INVALID/);
  }
});

test('strict JSON rejects duplicate decoded keys, invalid numbers and oversize inputs', () => {
  assert.throws(() => decodeRecognitionSemantic('{"tasks":[],"ta\\u0073ks":[]}'), /ANALYZER_WIRE_DUPLICATE_KEY/);
  assert.throws(() => decodeRecognitionSemantic('{"x":{"condition":1,"condition":2}}'), /ANALYZER_WIRE_DUPLICATE_KEY/);
  assert.throws(() => decodeRecognitionSemantic('{"x":{"__proto__":1,"__proto__":2}}'), /ANALYZER_WIRE_DUPLICATE_KEY/);
  for (const number of ['9007199254740992', '-0', '1e2', '1.0', '007']) {
    assert.throws(() => decodeRecognitionSemantic(`{"x":${number}}`), /ANALYZER_WIRE_(?:NUMBER|JSON)_INVALID/);
  }
  assert.throws(() => decodeRecognitionSemantic('['.repeat(130) + '0' + ']'.repeat(130)), /ANALYZER_WIRE_DEPTH_LIMIT/);
  const tooLarge = 'я'.repeat(recognitionWire.bytePolicy.maxResponseBytes / 2);
  assert.throws(() => decodeRecognitionSemantic(`{"x":"${tooLarge}"}`), /ANALYZER_WIRE_SIZE_LIMIT/);
  const valid = '{"tasks":[],"issues":[{"kind":"unrelated","quote":"?"}]}';
  const exactlyMax = valid.padEnd(recognitionWire.bytePolicy.maxResponseBytes);
  assert.deepEqual(decodeRecognitionSemantic(exactlyMax), decodeRecognitionSemantic(valid));
});

test('the package binds one immutable registry and prompt to the exact byte policy', () => {
  assert.equal(recognitionWire.registry.version, 'cashneuro-recognition-registry/11');
  assert.equal(recognitionWire.registry.variantCount, 64);
  assert.equal(Object.keys(recognitionWire.registry.owners!).length, 61);
  assert.equal(Object.keys(recognitionWire.registry.modelOperationFamilies!).length, 6);
  assert.equal(recognitionWire.bytePolicy.semanticTransportVersion, 'cashneuro-semantic-http/2');
  assert.equal(recognitionWire.bytePolicy.semanticMaxRequestBytes, 262144);
  assert.equal(recognitionWire.promptHash, '499a06afe5b74381ba7d3aed5d58bc4f51bc5d7702ee2d0acdd6c5a868f6f72a');
  assert.ok(Object.isFrozen(recognitionWire.registry.owners));
  assert.ok(Object.isFrozen(recognitionWire.bytePolicy));
});

test('only the verified old digest and exact active identity authorize leaf type compatibility', () => {
  const legacy = { registryVersion: 'cashneuro-recognition-registry/10',
    registryHash: '56229ae319950d3ceacfcc1b38bc367d97f56795d74fafd74f3ad17ff54a412c' };
  const current = { registryVersion: 'cashneuro-recognition-registry/11', registryHash: recognitionWire.registryHash };
  assert.ok(recognitionRegistryCompatible(legacy));
  assert.ok(recognitionRegistryCompatible(current));
  assert.equal(recognitionRegistryCompatible({ ...legacy, registryHash: current.registryHash }), false);
  assert.equal(recognitionRegistryCompatible({ ...current, registryHash: legacy.registryHash }), false);
  assert.equal(recognitionRegistryCompatible({ ...legacy, registryVersion: 'cashneuro-recognition-registry/9' }), false);
});
