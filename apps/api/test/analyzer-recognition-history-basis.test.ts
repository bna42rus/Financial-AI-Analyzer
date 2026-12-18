import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkRecognitionHistoryBasis } from '../src/analyzer-recognition-history-basis.ts';
import { recognitionWire } from '../src/analyzer-recognition-wire.ts';
import { registryVersion as legacyWorkflowRegistry } from '../../../packages/analyzer/src/registry.ts';

const runtimeContract = new URL('../../../packages/analyzer/contracts/recognition/registry-compatibility.json', import.meta.url);
const migration = JSON.parse(readFileSync(runtimeContract, 'utf8')) as Record<string, string>;
const current = {
  scope: { ownerId: 'owner', generation: 'workspace-lifetime', chatId: 'chat', chatEpoch: 'chat-lifetime' },
  scopeKey: 'same-financial-scope', accessRevision: '0', erasureRevision: '0',
  registryVersion: migration.to, registryHash: recognitionWire.registryHash,
  policyVersion: 'calendar-policy-1', zone: 'Europe/Moscow', dataRevision: '2', asOf: '2026-12-17T17:05:01.000Z', now: '2026-12-17T17:06:01.000Z',
};
const previous = { ...current, registryVersion: migration.from, registryHash: migration.oldDigest, dataRevision: '1', asOf: '2026-12-17T17:05:00.000Z' };
const unavailable = { status: 'blocked', reason: 'history_unavailable' } as const;

test('the verified directional /10→/11 registry change preserves historical display basis only', () => {
  for (const mode of ['view','frozen_ref','reuse','edit'] as const) {
    const result = checkRecognitionHistoryBasis(previous, current, mode);
    assert.deepEqual(result, { status: 'compatible_basis_only', dataRevisionChanged: true,
      presentationBasis: { asOf: previous.asOf, zone: previous.zone, dataRevision: '1', registryVersion: migration.from },
    });
    assert.ok(Object.isFrozen('presentationBasis' in result && result.presentationBasis));
  }
  assert.equal(checkRecognitionHistoryBasis(current, current, 'view').status, 'compatible_basis_only');
  assert.equal(checkRecognitionHistoryBasis(previous, { ...current, asOf: '2026-12-17T17:04:59.000Z' }, 'view').status,
    'compatible_basis_only');
  assert.deepEqual(checkRecognitionHistoryBasis(current, previous, 'view'), unavailable);
  assert.deepEqual(checkRecognitionHistoryBasis(previous, { ...current, registryHash: migration.oldDigest }, 'view'), unavailable);
  assert.deepEqual(checkRecognitionHistoryBasis({ ...previous, registryHash: current.registryHash }, current, 'view'),
    { status: 'blocked', reason: 'history_registry_incompatible' });
});

test('wrong actor, workspace lifetime, chat lifecycle, access, scope and erasure have one blocked outcome', () => {
  for (const key of ['ownerId','generation','chatId','chatEpoch'] as const)
    assert.deepEqual(checkRecognitionHistoryBasis({ ...previous, scope: { ...previous.scope, [key]: 'other' } }, current,'view'), unavailable);
  for (const key of ['scopeKey','accessRevision','erasureRevision'] as const)
    assert.deepEqual(checkRecognitionHistoryBasis(previous, { ...current, [key]: 'replaced' },'view'), unavailable);
});

test('legacy incomplete metadata cannot be promoted; changed calendar blocks repeat but labels old observations', () => {
  const priorLegacyBasis = {
    scope: previous.scope, dataRevision: previous.dataRevision, registryVersion: legacyWorkflowRegistry,
  };
  assert.deepEqual(checkRecognitionHistoryBasis(priorLegacyBasis, current, 'view'), unavailable);
  for (const field of ['registryHash','erasureRevision','dataRevision'] as const) {
    const state = { ...previous, [field]: '' };
    assert.deepEqual(checkRecognitionHistoryBasis(state, current,'reuse'), unavailable);
  }
  const changed = { ...current, zone: 'Europe/Riga', policyVersion: 'calendar-policy-2' };
  const expected = { status: 'blocked', reason: 'history_recipe_basis_changed' };
  assert.deepEqual(checkRecognitionHistoryBasis(previous, changed, 'reuse'), expected);
  assert.deepEqual(checkRecognitionHistoryBasis(previous, changed, 'edit'), expected);
  for (const mode of ['view','frozen_ref'] as const) {
    const result = checkRecognitionHistoryBasis(previous, changed, mode);
    assert.equal(result.status, 'compatible_basis_only');
    assert.equal('presentationBasis' in result && result.presentationBasis.zone, 'Europe/Moscow');
  }
  for (const asOf of ['2026-02-31T12:00:00Z','2026-12-18T12:00:00Z','yesterday']) {
    assert.deepEqual(checkRecognitionHistoryBasis({ ...previous, asOf }, current, 'view'), unavailable);
  }
  assert.deepEqual(checkRecognitionHistoryBasis({ ...previous, zone: 'not/a/zone' }, current, 'view'), unavailable);
});
