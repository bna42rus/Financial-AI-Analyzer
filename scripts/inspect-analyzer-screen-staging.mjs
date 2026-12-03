// Inspect the archived synthetic pilot and its private receipts without loading
// credentials, contacting Cloud.ru, or settling a reservation.
import { createHash } from 'node:crypto';
import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const base = '/var/lib/cashneuro/analyzer-next-pilot';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

async function privateDirectory(path, mode) {
  const info = await lstat(path);
  if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o777) !== mode) throw Error('SCREEN_DIRECTORY_DENIED');
}

function invalidFields(value, schema, assertSchema, path = 'intent') {
  try { assertSchema(value, schema); return []; } catch {}
  const branch = schema.anyOf?.find(candidate =>
    record(value) && ['action', 'mode', 'kind', 'op'].some(key =>
      candidate.properties?.[key]?.enum?.includes(value[key])));
  if (branch) return invalidFields(value, branch, assertSchema, path);
  if (schema.type !== 'object' || !record(value)) return [path];

  const fields = Object.entries(schema.properties).flatMap(([key, property]) => {
    if (Object.hasOwn(value, key)) return invalidFields(value[key], property, assertSchema, `${path}.${key}`);
    return schema.required?.includes(key) ? [`${path}.${key}:missing`] : [];
  });
  if (Object.keys(value).some(key => !Object.hasOwn(schema.properties, key))) fields.push(`${path}:unknownFields`);
  return fields.length ? fields : [path];
}

async function main() {
  const [sha, batchArg] = process.argv.slice(2);
  if (process.getuid?.() !== 0 || !/^[a-f0-9]{40}$/.test(sha ?? '') || !['1', '2', '3', '4', '5'].includes(batchArg)) throw Error('SCREEN_ROOT_SHA_AND_BATCH_REQUIRED');
  const archived = join(base, sha);
  await privateDirectory(base, 0o700);
  await privateDirectory(archived, 0o700);
  await privateDirectory(join(archived, 'source'), 0o700);
  const load = path => import(pathToFileURL(join(archived, 'source', path)).href);
  const { checkedAssistantReceipt, readAssistantPrivateFile } = await load('apps/api/src/assistant-journal.ts');
  if ((await readAssistantPrivateFile(join(archived, 'source-ready.json'))).sha !== sha) throw Error('SCREEN_ARCHIVE_MISMATCH');
  const { createPilotSuite } = await load('apps/api/src/analyzer-next-pilot-suite.ts');
  const { catalog } = await load('packages/analyzer/test/fixtures/next-finances.ts');
  const { intentSchema, parseIntent } = await load('packages/analyzer/src/next/intent.ts');
  const { assertClosedSchema } = await load('packages/analyzer/src/closed-schema.ts');
  const suite = createPilotSuite('strong-screen', catalog, undefined, false, Number(batchArg));
  const directory = join(base, createHash('sha256').update(suite.version).digest('hex').slice(0, 40));
  await privateDirectory(directory, 0o700);
  await privateDirectory(join(directory, 'journal'), 0o700);
  const manifest = await readAssistantPrivateFile(join(directory, 'run.json'));
  if (manifest.version !== suite.version || manifest.caseSignature !== suite.caseSignature ||
      !Array.isArray(manifest.ids) || manifest.ids.length !== suite.cases.length ||
      new Set(manifest.ids).size !== suite.cases.length || !manifest.ids.every(id => typeof id === 'string' && uuid.test(id))) throw Error('SCREEN_MANIFEST_MISMATCH');

  for (const [index, scenario] of suite.cases.entries()) {
    const item = { caseId: scenario.id, role: scenario.screenRole, receipt: 'absent' };
    try {
      const saved = await readAssistantPrivateFile(join(directory, 'journal', `${manifest.ids[index]}.json`));
      const { calls } = checkedAssistantReceipt(saved, saved.receipt.fingerprint);
      const call = calls[0];
      if (call) item.receipt = call.state;
      if (call?.state === 'received') {
        const intent = call.value?.intent;
        if (intent === null) item.intent = 'none';
        else try { parseIntent(intent); item.intent = 'valid'; }
        catch {
          item.intent = 'invalid';
          item.fields = invalidFields(intent, intentSchema, assertClosedSchema).slice(0, 16);
          if (!item.fields.length) item.fields = ['intent:invariant'];
        }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw Error('SCREEN_RECEIPT_INVALID');
    }
    console.log('SCREEN_RECEIPT ' + JSON.stringify(item));
  }
}

main().catch(error => {
  console.error(/^SCREEN_[A-Z_]{1,60}$/.test(error?.message ?? '') ? error.message : 'SCREEN_INSPECTION_FAILED');
  process.exitCode = 1;
});
