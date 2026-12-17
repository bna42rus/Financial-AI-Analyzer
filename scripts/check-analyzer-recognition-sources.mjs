import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const contracts = resolve(repo, 'packages/analyzer/contracts/recognition');
const acceptance = process.argv[2] && resolve(process.argv[2]);
if (!acceptance || process.argv.length > 4) {
  throw new Error('Usage: node scripts/check-analyzer-recognition-sources.mjs <extracted-acceptance> [target-ref]');
}
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const manifest = json(resolve(contracts, 'implementation-manifest.json'));
const legacy = json(resolve(acceptance, 'legacy-source-receipts.json'));
const architecture = manifest.sourceBaseline;
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { maxBuffer: 8 * 1024 * 1024 });
const target = git('rev-parse', '--verify', '--end-of-options', (process.argv[3] ?? 'HEAD') + '^{commit}').toString().trim();

function assertEqual(observed, expected, description) {
  if (observed !== expected) throw new Error(`Source verification failed for ${description}`);
}

for (const name of Object.values(manifest.active).filter(name => name !== manifest.active.spec)) {
  const hash = createHash('sha256').update(readFileSync(resolve(contracts, name))).digest('hex');
  assertEqual(hash, manifest.sha256[name], name);
}

function verifyBlobs(ref, records) {
  for (const { path, sha } of records) {
    const blob = git('rev-parse', '--verify', '--end-of-options', `${ref}:${path}`).toString().trim();
    assertEqual(blob, sha, path);
  }
}

verifyBlobs(legacy.ref, legacy.files);
const executionReceipts = json(resolve(acceptance, 'stage9/execution-source-receipts.json'));
const routingReceipts = json(resolve(acceptance, 'stage9/routing-source-receipts.json'));
const calculatorReceipts = json(resolve(acceptance, 'stage9/calculator-source-receipts.json'));
verifyBlobs(architecture, [...executionReceipts, ...routingReceipts, ...calculatorReceipts]);
const { allSourceReceipts, sourceReceipts } = json(resolve(contracts, manifest.active.registry));
const registryReceipts = new Map([...allSourceReceipts, ...sourceReceipts].map(row => [row.path, row.sha256]));
const finalLinefeedDifferences = [];
for (const [file, hash] of registryReceipts) {
  const contents = git('show', `${architecture}:${file}`);
  const archived = readFileSync(resolve(acceptance, 'stage9/source-audit', file.replaceAll('/', '__')));
  assertEqual(createHash('sha256').update(archived).digest('hex'), hash, file);
  if (contents.equals(archived)) continue;
  // The handoff's text export appended one LF to many Git blobs. Verify the
  // entire archived file and accept that specific export difference only.
  if (!Buffer.concat([contents, Buffer.from('\n')]).equals(archived)) {
    throw new Error(`Source verification failed for ${file}`);
  }
  finalLinefeedDifferences.push(file);
}

function delta(from) {
  const cells = git('diff', '--name-status', '--no-renames', '-z', from, target, '--').toString().split('\0');
  const files = [];
  for (let i = 0; i < cells.length - 1; i += 2) files.push({ status: cells[i], path: cells[i + 1] });
  return files;
}

console.log(JSON.stringify({
  target,
  architecture: {
    source: architecture,
    blobReceipts: executionReceipts.length + routingReceipts.length + calculatorReceipts.length,
    registryReceipts: registryReceipts.size,
    finalLinefeedDifferences,
    changes: delta(architecture),
  },
  acceptance: { source: legacy.ref, blobReceipts: legacy.files.length, changes: delta(legacy.ref) },
}, null, 2));
