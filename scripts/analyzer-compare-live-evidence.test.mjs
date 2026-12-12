import assert from 'node:assert/strict';
import test from 'node:test';
import { compareLiveEvidence } from './analyzer-compare-live-evidence.mjs';

const row = { case: 'loan-t01', scenario: 'loan', turn: 1, expectedRoute: 'server', expectedOutcome: 'completed',
 status: 'PASS', actualRoute: 'server', ms: 500, calls: 0, inputTokens: 0, outputTokens: 0, spentAtoms: '0' };
const base = { version: 'cashneuro-verified-live-batch/1', deployedSha: 'a'.repeat(40),
 fixture: 'example', fixtureSha: 'b'.repeat(64), status: 'PASS', planned: 1, rows: [row] };

test('separates latency, route, cost and quality by scenario', () => {
 const after = { ...base, deployedSha: 'c'.repeat(40), status: 'INCOMPLETE_OR_FAILED',
  rows: [{ ...row, status: 'FAIL', actualRoute: 'weak_one', ms: 700, calls: 1,
   inputTokens: 50, outputTokens: 10, spentAtoms: '123' }] };
 const result = compareLiveEvidence(base, after);
 assert.equal(result.scenarios[0].candidate.spentAtoms, '123');
 assert.equal(result.candidate.ms, 700);
 assert.equal(result.qualityChanges[0].after, 'FAIL');
 assert.equal(result.routeChanges[0].after, 'weak_one');
});

test('rejects a different scenario or a different calendar anchor', () => {
 for (const mutation of [{ case: 'other-t01' }, { calendarAnchor: '2026-12-01' }])
  assert.throws(() => compareLiveEvidence(base, { ...base, rows: [{ ...row, ...mutation }] }),
   /LIVE_COMPARISON_WORKLOAD_MISMATCH/u);
});

test('requires explicit case identifiers in both reports', () => {
 const invalid = { ...base, rows: [{ ...row, case: undefined }] };
 assert.throws(() => compareLiveEvidence(invalid, invalid), /LIVE_COMPARISON_REPORT_INVALID/u);
});
