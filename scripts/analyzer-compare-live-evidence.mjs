/** Compare reports emitted by analyzer-live-evidence.mjs for the same workload. */
import { fileURLToPath } from 'node:url';
import { readAcceptanceBytes } from './analyzer-acceptance-input.ts';

const revision = /^[a-f0-9]{40}$/u;
const digest = /^[a-f0-9]{64}$/u;
const key = /^[a-z0-9][a-z0-9-]{0,99}$/u;
const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);
const statuses = ['PASS', 'FAIL', 'BLOCKED', 'NOT_RUN'];
const atom = v => typeof v === 'string' && /^\d{1,40}$/u.test(v);
const count = v => Number.isSafeInteger(v) && v >= 0;
const metrics = ['ms', 'calls', 'inputTokens', 'outputTokens'];

function readReport(path) {
 return JSON.parse(readAcceptanceBytes(path, 16_000_000, 'LIVE_COMPARISON_REPORT_INVALID').text);
}
function cases(report) {
 if (!['cashneuro-verified-live-batch/1','cashneuro-verified-weak-only-comparison/1'].includes(report?.version) ||
     (report.version==='cashneuro-verified-weak-only-comparison/1'?report.modelMode!=='weak_only':report.modelMode!==undefined&&report.modelMode!=='mixed') || !matches(revision, report.deployedSha) ||
     !matches(digest, report.fixtureSha) || !matches(key, report.fixture) || !Array.isArray(report.rows) ||
     report.rows.length < 1 || report.planned !== report.rows.length) throw Error('LIVE_COMPARISON_REPORT_INVALID');
 const rows = new Map();
 for (const row of report.rows) {
  if (!matches(key, row.case) || !matches(key, row.scenario) || rows.has(row.case) ||
      !statuses.includes(row.status) || !count(row.turn) ||
      !(row.actualRoute === null || matches(/^[a-z_]{1,60}$/u, row.actualRoute)) ||
      !metrics.every(name => row[name] === null || count(row[name])) ||
      !(row.spentAtoms === null || atom(row.spentAtoms))) throw Error('LIVE_COMPARISON_REPORT_INVALID');
  rows.set(row.case, row);
 }
 return rows;
}

function totals(rows) {
 const result = Object.fromEntries(statuses.map(status => [status, rows.filter(row => row.status === status).length]));
 const measured = rows.every(row => metrics.every(name => count(row[name])) && atom(row.spentAtoms));
 return { ...result, measured, ...(measured ? {
  ...Object.fromEntries(metrics.map(name => [name, rows.reduce((sum, row) => sum + row[name], 0)])),
  spentAtoms: rows.reduce((sum, row) => sum + BigInt(row.spentAtoms), 0n).toString(),
 } : {}) };
}

export function compareLiveEvidence(baseline, candidate) {
 const left = cases(baseline), right = cases(candidate);
 if (baseline.fixtureSha !== candidate.fixtureSha || baseline.fixture !== candidate.fixture || left.size !== right.size)
  throw Error('LIVE_COMPARISON_WORKLOAD_MISMATCH');
 const scenarios = new Map(), routeChanges = [], qualityChanges = [];
 for (const [id, before] of left) {
  const after = right.get(id);
  if (!after || after.scenario !== before.scenario || after.turn !== before.turn ||
      after.expectedRoute !== before.expectedRoute || after.expectedOutcome !== before.expectedOutcome ||
      after.calendarAnchor !== before.calendarAnchor) throw Error('LIVE_COMPARISON_WORKLOAD_MISMATCH');
  const scenario = scenarios.get(before.scenario) ?? { baseline: [], candidate: [] };
  scenario.baseline.push(before);
  scenario.candidate.push(after);
  scenarios.set(before.scenario, scenario);
  if (before.status !== after.status) qualityChanges.push({ case: id, before: before.status, after: after.status });
  if (before.actualRoute !== after.actualRoute) routeChanges.push({ case: id, before: before.actualRoute, after: after.actualRoute });
 }
 return {
  version: 'cashneuro-live-comparison/1', fixture: baseline.fixture,
  baseline: { sha: baseline.deployedSha, modelMode: baseline.modelMode??'mixed', status: baseline.status, ...totals([...left.values()]) },
  candidate: { sha: candidate.deployedSha, modelMode: candidate.modelMode??'mixed', status: candidate.status, ...totals([...right.values()]) },
  qualityChanges, routeChanges,
  scenarios: [...scenarios].map(([id, rows]) => ({ id, baseline: totals(rows.baseline), candidate: totals(rows.candidate) })),
 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
 const [before, after, ...extra] = process.argv.slice(2);
 if (!before || !after || extra.length) throw Error('LIVE_COMPARISON_ARGUMENTS');
 console.log(JSON.stringify(compareLiveEvidence(readReport(before), readReport(after)), null, 2));
}
