/** Retrieve exact-revision, free GitHub Actions results using an existing CLI login. */
import { spawnSync } from 'node:child_process';
import { constants, lstatSync, mkdtempSync, openSync, fstatSync, readFileSync, closeSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPublicAcceptanceFixtures } from './analyzer-v2-coverage.mjs';
import { verifyOfflineAcceptanceEvidence } from './analyzer-offline-evidence.mjs';

const repository = 'bna42rus/Financial-AI-Analyzer';
const branch = 'feature/analyzer-r11-independent-composition-20261205';
const full = 'analyzer-r11-full-regression.yml';
const workflows = ['analyzer-r11-offline.yml', full];
const shaPattern = /^[a-f0-9]{40}$/u;

function command(executable, args) {
 const env = { ...process.env };
 delete env.CASHNEURO_SSH_KEY_B64;
 const result = spawnSync(executable, args, { env, encoding: 'utf8', timeout: 55_000, maxBuffer: 8_000_000 });
 if (result.status !== 0) throw Error(executable === 'gh' ? 'GITHUB_CI_UNAVAILABLE' : 'GIT_REVISION_UNAVAILABLE');
 return result.stdout.trim();
}

function runSummary(workflow, sha) {
 const query = new URLSearchParams({ branch, head_sha: sha, per_page: '10' });
 const { workflow_runs } = JSON.parse(command('gh', ['api', `repos/${repository}/actions/workflows/${workflow}/runs?${query}`]));
 const run = workflow_runs.find(item => item.head_sha === sha && item.head_branch === branch &&
   item.head_repository?.full_name === repository && item.path === '.github/workflows/' + workflow &&
   ['push', 'workflow_dispatch'].includes(item.event));
 if (!run) return { workflow, state: 'missing' };
 if (!Number.isSafeInteger(run.id) || !Number.isSafeInteger(run.run_attempt)) throw Error('GITHUB_CI_RUN_INVALID');
 return { workflow, id: run.id, attempt: run.run_attempt, state: run.status, conclusion: run.conclusion,
  url: `https://github.com/${repository}/actions/runs/${run.id}` };
}

function readBoundedJson(path) {
 const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
 try {
  const stat = fstatSync(fd);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 16_000_000) throw Error('GITHUB_CI_ARTIFACT_INVALID');
  return JSON.parse(readFileSync(fd, 'utf8'));
 } finally {
  closeSync(fd);
 }
}

async function checkEvidence(run, sha) {
 const { artifacts } = JSON.parse(command('gh', ['api', `repos/${repository}/actions/runs/${run.id}/artifacts?per_page=100`]));
 const name = 'r11-offline-evidence-' + sha;
 const matches = artifacts.filter(artifact => artifact.name === name && !artifact.expired);
 if (matches.length !== 1) return 'missing_or_ambiguous';
 if (run.attempt !== 1) return 'attempt_unverified';
 const artifact = matches[0];
 if (artifact.workflow_run?.head_sha !== sha || artifact.workflow_run?.id !== run.id ||
     !Number.isSafeInteger(artifact.size_in_bytes) || artifact.size_in_bytes < 1 || artifact.size_in_bytes > 16_000_000)
  throw Error('GITHUB_CI_ARTIFACT_INVALID');
 const directory = mkdtempSync(join(tmpdir(), 'cashneuro-ci-'));
 try {
  command('gh', ['run', 'download', String(run.id), '--repo', repository, '--name', name, '--dir', directory]);
  if (!lstatSync(directory).isDirectory()) throw Error('GITHUB_CI_ARTIFACT_INVALID');
  const evidence = readBoundedJson(join(directory, 'r11-offline-evidence.json'));
  verifyOfflineAcceptanceEvidence(await loadPublicAcceptanceFixtures(), evidence, sha);
  return 'verified';
 } finally {
  rmSync(directory, { recursive: true, force: true });
 }
}

try {
 const [sha, option, ...extra] = process.argv.slice(2);
 if (!shaPattern.test(sha ?? '') || extra.length || (option !== undefined && option !== '--verify-offline-evidence'))
  throw Error('EXPECTED_FULL_REVISION_AND_OPTIONAL_EVIDENCE_CHECK');
 const runs = workflows.map(workflow => runSummary(workflow, sha));
 const successful = runs.every(run => run.state === 'completed' && run.conclusion === 'success');
 let offlineEvidence = 'not_requested';
 if (option) {
  offlineEvidence = 'waiting_for_successful_ci';
  if (successful) {
   if (command('git', ['rev-parse', 'HEAD']) !== sha ||
       command('git', ['status', '--porcelain', '--untracked-files=no']) !== '') throw Error('EXACT_CLEAN_CHECKOUT_REQUIRED');
   offlineEvidence = await checkEvidence(runs.find(run => run.workflow === full), sha);
  }
 }
 console.log(JSON.stringify({ version: 'cashneuro-staging-ci/1', sha, runs, offlineEvidence, paidCalls: 0 }, null, 2));
 if (!successful || option && offlineEvidence !== 'verified') process.exitCode = 2;
} catch (error) {
 const code = error instanceof Error && /^[A-Z0-9_]{2,100}$/u.test(error.message) ? error.message : 'CI_EVIDENCE_INVALID';
 console.error(code);
 process.exitCode = 1;
}
