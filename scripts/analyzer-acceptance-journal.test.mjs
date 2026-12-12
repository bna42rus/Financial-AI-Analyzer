import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { acceptanceJournalStatus, openAcceptanceJournal } from './analyzer-acceptance-journal.ts';

const binding = { runId: '00000000-0000-0000-0000-000000000001', runnerSha: 'a'.repeat(40),
 deployedSha: 'b'.repeat(40), fixtureSha: 'c'.repeat(64), evidenceSha: 'd'.repeat(64),
 planned: ['scenario-t01'], scenarios: ['scenario'] };
const secondRun = '00000000-0000-0000-0000-000000000002';

test('persists unknown delivery and refuses the same scenario after restart or rebatching', () => {
 const dir = mkdtempSync(join(tmpdir(), 'cashneuro-journal-test-'));
 try {
  const journal = openAcceptanceJournal(dir, process.cwd(), binding);
  journal.claim('scenario');
  journal.record({ event: 'request', case: 'scenario-t01', requestId: secondRun });
  const path = join(dir, binding.runId + '.jsonl');
  const records = readFileSync(path, 'utf8').trimEnd().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(records.map(row => row.event), [undefined, 'request']);
  assert.equal(records[1].requestId, secondRun);
  assert.equal(acceptanceJournalStatus(dir,binding.runId).unknownDelivery,1);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.throws(() => openAcceptanceJournal(dir, process.cwd(), {
   ...binding, runId: secondRun, runnerSha: 'e'.repeat(40), evidenceSha: 'f'.repeat(64),
   scenarios: ['new-scenario', 'scenario'],
  }), /ACCEPTANCE_SCENARIO_ALREADY_CLAIMED/u);
  assert.equal(readdirSync(dir).filter(name => name.endsWith('.claim')).length, 1);
 } finally {
  rmSync(dir, { recursive: true, force: true });
 }
});

test('operator pause prevents new claims, and changed deployment can be retested after resume', () => {
 const dir = mkdtempSync(join(tmpdir(), 'cashneuro-journal-test-'));
 try {
  const journal = openAcceptanceJournal(dir, process.cwd(), binding);
  journal.claim('scenario');
  assert.equal(journal.paused(), false);
  const marker = join(dir, 'PAUSE');
  writeFileSync(marker, '', { mode: 0o600 });
  assert.equal(journal.paused(), true);
  assert.throws(() => openAcceptanceJournal(dir, process.cwd(), {
   ...binding, runId: secondRun, deployedSha: 'c'.repeat(40),
  }), /ACCEPTANCE_PAUSED/u);
  rmSync(marker);
  openAcceptanceJournal(dir, process.cwd(), { ...binding, runId: secondRun, deployedSha: 'c'.repeat(40) });
 } finally {
  rmSync(dir, { recursive: true, force: true });
 }
});
