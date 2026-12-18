import test from 'node:test';
import assert from 'node:assert/strict';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { createHash } from 'node:crypto';
import { bindRecognitionCatalogNames, issueRecognitionCatalogSource, unresolvedRecognitionNames } from '../src/analyzer-recognition-entity-source.ts';
import { retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';

const frameFor = (text: string) => ({ requestId: 'turn', basisDigest: 'a'.repeat(64),
  sourceDigest: createHash('sha256').update(JSON.stringify(text)).digest('hex') });
const catalog = { accounts: [{ id: 'one', name: 'Ёж 500' }],
  categories: [{ id: 'plan', name: 'Дом', parentId: null, role: 'expense' },
    { id: 'two', name: 'Ёж 500', parentId: 'plan', role: 'expense' }],
  counterparties: [{ id: 'three', name: 'Ёж 500' }] };
const allExact = (data: typeof catalog) => ({
  accounts: new Set(data.accounts.map(row => row.id)),
  categories: new Set(data.categories.map(row => row.id)),
  counterparties: new Set(data.counterparties.map(row => row.id)),
});
const check = (text: string, data = catalog, allowance = 65536, exactNames = allExact(data)) => {
  const b = recognitionWorkBudget(1000, () => 0, allowance), frame = frameFor(text);
  const issued = issueRecognitionCatalogSource(frame, text, { catalog: data, exactNames }, b);
  return issued.status === 'issued' ? bindRecognitionCatalogNames(issued.source, frame, b) :
    unresolvedRecognitionNames(frame, issued.reason);
};
test('one visible canonical ID per independently anchored role, including UTF-16 and parent identity', () => {
  const text = '😀 счет «Ёж 500», подкатегория „Ёж 500“, контрагент "Ёж 500"';
  const r = check(text);
  assert.equal(r.scanComplete, true);
  assert.deepEqual(r.mentions.map(m => [m.role, m.status === 'bound_name' ? m.entityId : m.status]), [
    ['account','one'], ['subcategory','two'], ['counterparty','three'],
  ]);
  assert.deepEqual(r.mentions.map(m => text.slice(m.anchor.start, m.anchor.end)), ['счет','подкатегория','контрагент']);
  for (const mention of r.mentions) assert.equal(text.slice(mention.name.start, mention.name.end), 'Ёж 500');
  const sub = r.mentions[1]!;
  assert.ok(sub.status === 'bound_name' && sub.parentId === 'plan' && Object.isFrozen(sub));
});
test('fold collisions, folded-only candidates and partial/unknown labels cannot select IDs', () => {
  const text = 'счет «Ёж 500»';
  const collision = check(text, { ...catalog, accounts: [...catalog.accounts, { id: 'b', name: 'Еж 500' }] });
  assert.equal(collision.mentions[0]?.status, 'ambiguous_name');
  for (const variant of ['счет «ёж 500»','счет «Еж 500»','счет «Ёж»','счет «Ёж 500 и 700»','счет «Новое имя»']) {
    assert.equal(check(variant).mentions[0]?.status, 'unresolved_name');
  }
  assert.ok(check('«счет “Ёж 500”»; «Ёж 500»').mentions.length === 0);
  assert.equal(check('получатель «Ёж 500»').mentions.length, 0); // v4 has both recipient and counterparty roles.
  const overlap = check('Мой счет «Ёж 500»', { ...catalog, accounts: [...catalog.accounts, { id: 'm', name: 'Мой счет' }] });
  assert.equal(overlap.mentions.length, 0);
  assert.ok(check('счет и «Ёж 500»').mentions.length === 0);
  const c = check('подкатегория «Ёж 500»', { ...catalog, categories: catalog.categories.slice(1) });
  assert.equal(c.mentions[0]?.status, 'unresolved_name');
});
test('partial extraction, invalid catalog and exceeded work budget never yield a partial binding', () => {
  for (const r of [check('счет «Ёж 500»; «'), check('счет «Ёж 500»', catalog, 3),
    check('счет «Ёж 500»', { ...catalog, accounts: [...catalog.accounts, ...catalog.accounts] })]) {
    assert.equal(r.scanComplete, false); assert.deepEqual(r.mentions, []);
  }
});

test('a sanitized label is not canonical evidence but still competes with an exact row', () => {
  const exact = allExact(catalog);
  exact.accounts.clear();
  assert.equal(check('счет «Ёж 500»', catalog, 65536, exact).mentions[0]?.status, 'unresolved_name');
  const possible = { ...catalog, accounts: [...catalog.accounts, { id: 'alternate', name: 'Ёж 500' }] };
  exact.accounts.add('alternate');
  assert.equal(check('счет «Ёж 500»', possible, 65536, exact).mentions[0]?.status, 'ambiguous_name');
});

test('canonical names require the exact unretired catalog handle and turn frame', () => {
  const b = recognitionWorkBudget(1000, () => 0), text = 'счет «Ёж 500»', frame = frameFor(text);
  const issued = issueRecognitionCatalogSource(frame, text, { catalog, exactNames: allExact(catalog) }, b);
  assert.equal(issued.status, 'issued');
  assert.equal(bindRecognitionCatalogNames(issued.source, frame, b).mentions[0]?.status, 'bound_name');
  assert.deepEqual(bindRecognitionCatalogNames(structuredClone(issued.source), frame, b).mentions, []);
  assert.deepEqual(bindRecognitionCatalogNames(issued.source, { ...frame, requestId: 'other' }, b).mentions, []);
  retireRecognitionExtractionSource(issued.source);
  assert.deepEqual(bindRecognitionCatalogNames(issued.source, frame, b).mentions, []);
});
