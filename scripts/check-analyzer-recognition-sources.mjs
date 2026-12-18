import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { canonicalFinancial } from '../packages/analyzer/src/next/financial-equality.ts';

const repo = fileURLToPath(new URL('../', import.meta.url));
const contracts = 'packages/analyzer/contracts/recognition';
const acceptance = process.argv[2] && resolve(process.argv[2]);
if (!acceptance || process.argv.length > 4) {
  throw new Error('Usage: node scripts/check-analyzer-recognition-sources.mjs <extracted-acceptance> [target-ref]');
}
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { maxBuffer: 8 * 1024 * 1024 });
const target = git('rev-parse', '--verify', '--end-of-options', (process.argv[3] ?? 'HEAD') + '^{commit}').toString().trim();
const targetContract = name => git('show', `${target}:${contracts}/${name}`);
const manifest = JSON.parse(targetContract('implementation-manifest.json'));
const legacy = json(resolve(acceptance, 'legacy-source-receipts.json'));
const architecture = manifest.sourceBaseline;

function assertEqual(observed, expected, description) {
  if (observed !== expected) throw new Error(`Source verification failed for ${description}`);
}

for (const name of Object.values(manifest.active).filter(name => name !== manifest.active.spec)) {
  const hash = createHash('sha256').update(targetContract(name)).digest('hex');
  assertEqual(hash, manifest.sha256[name], name);
}
if (!targetContract('dictionary.json').equals(readFileSync(resolve(acceptance, 'stage9/sources/dictionary.json')))) {
  throw new Error('Source verification failed for dictionary.json');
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
const registry = JSON.parse(targetContract(manifest.active.registry));
const { allSourceReceipts, sourceReceipts } = registry;
const oldRegistry = json(resolve(acceptance, 'stage9/registry.json'));
const compatibility = JSON.parse(targetContract('registry-compatibility.json'));
for (const field of ['owners', 'catalogue', 'canonicalFamilies', 'specializedModes', 'structuredOutputs',
  'semanticBindingAdapters', 'executionPolicy', 'nonCalculatorParameters', 'nonCalculatorFacts',
  'adapterPolicies', 'nonCalculatorBindings', 'readCatalogue', 'extensionKeys']) {
  if (!Object.hasOwn(oldRegistry, field) || !isDeepStrictEqual(oldRegistry[field], registry[field])) {
    throw new Error(`Incompatible registry migration for ${field}`);
  }
}
const digest = value => createHash('sha256').update(canonicalFinancial(value)).digest('hex');
assertEqual(compatibility.from, oldRegistry.version, 'old registry version');
assertEqual(compatibility.to, registry.version, 'new registry version');
assertEqual(compatibility.oldDigest, digest(oldRegistry), 'old registry compatibility digest');
assertEqual(compatibility.newDigest, digest(registry), 'new registry compatibility digest');
assertEqual(compatibility.scope, 'leaf_type_compatibility_only', 'registry compatibility scope');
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
