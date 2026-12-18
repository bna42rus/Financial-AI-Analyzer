import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readAcceptanceBytes } from './analyzer-acceptance-input.ts';
import { resolve } from 'node:path';
import { evaluateChecks, parseAcceptanceFixture } from './analyzer-acceptance-fixture.ts';
import type { AcceptanceFixture } from './analyzer-acceptance-fixture.ts';

type Migration = {
  caseId: string; fixture: string; fixtureSha256: string; dataset: string; variant: string; links: string[];
  turns: { turn: number; legacyRoute: string; legacyStatus: string; legacyCheckCount: number; primaryParserProbe: boolean }[];
};
type LoadedTurn = {
  caseId: string;
  turn: number;
  fixture: AcceptanceFixture;
  scenario: AcceptanceFixture['scenarios'][number];
  expected: AcceptanceFixture['scenarios'][number]['turns'][number];
  probeRequired: boolean;
};
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
function need(value: unknown, detail: string): asserts value {
  if (!value) throw new Error('ACCEPTANCE_RECOGNITION_MIGRATION: ' + detail);
}

/** Reuse the legacy fixture parser. Work from the sealed 10A inputs and retain
 * the original text, conversation order, oracles and exact fixture SHA. */
export function loadRecognitionRegression(acceptanceDirectory: string, verifiedIndexText?: string): LoadedTurn[] {
  const index = JSON.parse(verifiedIndexText ?? readFileSync(resolve(acceptanceDirectory, 'migration-index.json'), 'utf8')) as {
    version: string; legacyRef: string; architectureSourceRef: string; cases: Migration[];
  };
  need(index.version === 'cashneuro-acceptance-migration/1' &&
    index.legacyRef === '965f4f066bf5a60e0d9e2e89d55f199601fb1cbf' &&
    index.architectureSourceRef === '6379eb3df99b07702b2a54b5b4d9831c64974ebc', 'baseline');
  const turns: LoadedTurn[] = [];
  const fixtures = new Map<string, AcceptanceFixture>(), cases = new Set<string>();
  const pattern = /^docs\/architecture\/analyzer-v2\/fixtures\/[a-z0-9][a-z0-9-]*\.json$/u;
  for (const migration of index.cases) {
    need(pattern.test(migration.fixture) && !cases.has(migration.caseId), migration.caseId);
    cases.add(migration.caseId);
    let fixture = fixtures.get(migration.fixture);
    if (!fixture) {
      const path = resolve(acceptanceDirectory, 'legacy', migration.fixture);
      const input = readAcceptanceBytes(path, 2_000_000, 'ACCEPTANCE_RECOGNITION_FIXTURE_UNAVAILABLE');
      need(input.canonical === path && sha(input.bytes) === migration.fixtureSha256, migration.fixture);
      fixture = parseAcceptanceFixture(input.text);
      fixtures.set(migration.fixture, fixture);
    }
    need(fixture.sha256 === migration.fixtureSha256 && fixture.dataSet === migration.dataset, migration.fixture);
    const scenario = fixture.scenarios.find(row => fixture.id + '/' + row.id === migration.caseId);
    need(scenario && scenario.variant === migration.variant && scenario.turns.length === migration.turns.length &&
      JSON.stringify(scenario.links) === JSON.stringify(migration.links), migration.caseId);
    for (const [i, expected] of scenario.turns.entries()) {
      const row = migration.turns[i];
      need(row?.turn === i + 1 && row.legacyCheckCount === expected.checks.length &&
        row.legacyRoute === expected.route && row.legacyStatus === expected.status && typeof row.primaryParserProbe === 'boolean',
        migration.caseId + '/' + (i + 1));
      turns.push({ caseId: migration.caseId, turn: row.turn, fixture, scenario, expected, probeRequired: row.primaryParserProbe });
    }
  }
  need(fixtures.size === 70 && cases.size === 1479 && turns.length === 2220 &&
    turns.reduce((count, row) => count + row.expected.checks.length, 0) === 18974 &&
    turns.filter(row => row.probeRequired).length === 61, 'coverage');
  return turns;
}

/** Record public observables only. Typed frame/plan, sources, effects and
 * route must come from their real request-scoped observation extractors. */
export function recognitionLegacyAssertions(turn: LoadedTurn, actual: unknown) {
  const failed = new Set(evaluateChecks(actual, turn.expected.checks, { orderedPointValues: true }).map(row => row.check));
  return turn.expected.checks.map(check => ({ id: 'old:' + check.id, status: failed.has(check.id) ? 'FAIL' : 'PASS' }));
}
