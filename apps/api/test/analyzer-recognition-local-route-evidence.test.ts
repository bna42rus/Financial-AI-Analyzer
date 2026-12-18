import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { RecognitionCoordinatorTrace } from '../src/analyzer-recognition-turn.ts';
import { localRecognitionRouteTrace } from './recognition-local-route-evidence.ts';

const observation = () => ({
  requestId: 'private-test-run/request', durationMs: 42, observedCallReceipts: 0, observedReservations: 0,
  timing: { sourcePartition: 'exact_partition', classifiedBranches: 1, stages: [
    { stage: 'claimed', elapsedMs: 0 },
    { stage: 'extract_started', elapsedMs: 1 },
    { stage: 'source_extracted', elapsedMs: 6 },
    { stage: 'local_bound', elapsedMs: 9 },
    { stage: 'local_classified', elapsedMs: 10 },
    { stage: 'graph_built', elapsedMs: 11 },
    { stage: 'compile_started', elapsedMs: 11 },
    { stage: 'plan_compiled', elapsedMs: 19 },
    { stage: 'execute_started', elapsedMs: 19 },
    { stage: 'plan_executed', elapsedMs: 30 },
    { stage: 'committed', elapsedMs: 39 },
  ] } satisfies RecognitionCoordinatorTrace,
});

test('local route record uses actual boundary duration and exact measured milestones only', () => {
  const sample = observation(), row = localRecognitionRouteTrace(sample);
  assert.deepEqual(row, {
    requestId: sample.requestId, path: 'local', localProof: true, dispatches: 0,
    modelId: null, delivery: 'none', tokenIn: 0, tokenOut: 0, costRub: '0', durationMs: 42,
    phaseMs: { extract: 5, projection: null, provider: null, validate: null, context: null,
      compile: 8, execute: 11, render: null, settle: null },
    replayOf: null,
  });
});

test('absent proof, incomplete timing and dispatch evidence cannot emit a local trace', () => {
  const sample = observation();
  for (const partial of [{ durationMs: 38 }, { observedCallReceipts: 1 }, { observedReservations: 1 }]) {
    assert.equal(localRecognitionRouteTrace({ ...sample, ...partial }), null);
  }
  assert.equal(localRecognitionRouteTrace({ ...sample, timing: { ...sample.timing, sourcePartition: 'opaque' } }), null);
  for (const stage of ['compile_started', 'committed'] as const) {
    assert.equal(localRecognitionRouteTrace({ ...sample, timing: { ...sample.timing,
      stages: sample.timing.stages.filter(row => row.stage !== stage) } }), null);
  }
  assert.equal(localRecognitionRouteTrace({ ...sample, timing: { ...sample.timing, stages: [
    ...sample.timing.stages.slice(0, 5), { stage: 'dispatch_port_entered', elapsedMs: 10 }, ...sample.timing.stages.slice(5),
  ] } }), null);
});
