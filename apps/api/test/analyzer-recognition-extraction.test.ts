import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { extractRecognitionEvidence, foldRecognitionText } from '../src/analyzer-recognition-extraction.ts';

const scope = { basisDigest: 'scope', complete: true, entities: [] };
const extract = (text: string) => extractRecognitionEvidence(text, scope, 'scope', recognitionWorkBudget(1000, () => 0));

test('grapheme folding keeps original UTF-16 ranges, accents, and confusable alphabets distinct', () => {
  const raw = '  Ёж\u00a0  ﬃ 😀 С C ';
  const folded = foldRecognitionText(raw);
  assert.equal(folded.value, 'еж ffi 😀 с c');
  assert.equal(folded.spans.length, folded.value.length);
  const i = folded.value.indexOf('ffi');
  assert.deepEqual(folded.spans.slice(i, i + 3).map(span => raw.slice(span.start, span.end)), ['ﬃ', 'ﬃ', 'ﬃ']);
  const lexical = extract('Покажи не больше 100₽.').lexical;
  assert.ok(new Set(lexical.filter(row => row.start === 0).map(row => row.key)).size > 1);
  assert.ok(lexical.some(row => row.start === 7 && row.end > 9));
});

test('quoted candidates retain their source location, and stale entity scope reveals no entity ID', () => {
  const text = 'Покажи «Счёт “Расходы 500”» за октябрь.';
  const entities = [{ name: 'Расходы 500', role: 'account', id: 'opaque-a' }, { name: 'Расходы 500', role: 'account', id: 'opaque-b' }];
  const found = extractRecognitionEvidence(text, { ...scope, entities }, 'scope', recognitionWorkBudget(1000, () => 0));
  assert.deepEqual(found.syntax.filter(row => row.kind === 'quote').map(row => text.slice(row.start, row.end)), ['«Счёт “Расходы 500”»', '“Расходы 500”']);
  assert.ok(found.numbers[0]?.quoted);
  assert.deepEqual(found.lexical.filter(row => row.entityRef).map(row => [row.entityRef, row.quoted]), [['opaque-a', true], ['opaque-b', true]]);
  const stale = extractRecognitionEvidence(text, { ...scope, entities }, 'other', recognitionWorkBudget(1000, () => 0));
  assert.ok(stale.incomplete.includes('entity_scope'));
  assert.ok(stale.lexical.every(row => !row.entityRef));
  const broken = extract('Покажи «Расходы 500');
  assert.ok(broken.incomplete.includes('unmatched_quote'));
  assert.ok(broken.numbers[0]?.quoted);
});

test('invalid compound numbers cannot yield smaller usable amounts', () => {
  for (const raw of ['12 34', '1 234 56', '1.234,56', '1e6.5', '1e−6', '10 - ±20', '10+-20', '12\t345',
    '1_000', '1’000', '1\u200b000', '２３', '²', '2²']) {
    const result = extract('Сумма ' + raw);
    assert.deepEqual(result.numbers.map(item => [item.raw, item.alternatives]), [[raw, []]], raw);
  }
  assert.deepEqual(extract('Сумма 12\u202f345,60').numbers[0]?.alternatives, [{ kind: 'decimal', value: '12345.60' }]);
  assert.deepEqual(extract('Сумма 10 – 20').numbers[0]?.alternatives.map(row => row.kind), ['range', 'expression']);
  assert.deepEqual(extract('Сумма − 20').numbers[0]?.alternatives, [{ kind: 'decimal', value: '-20' }, { kind: 'expression' }]);
  assert.deepEqual(extract('-'.repeat(2048) + ' текст 42').numbers.map(row => row.raw), ['42']);
});

test('date candidates preserve other interpretations and invalid calendar days stay unresolved', () => {
  assert.deepEqual(extract('На 2024-02-29').numbers[0]?.alternatives, [{ kind: 'date', value: '2024-02-29' }, { kind: 'expression' }]);
  assert.deepEqual(extract('На 2025-02-29').numbers[0]?.alternatives, []);
  assert.deepEqual(extract('На 6.10').numbers[0]?.alternatives, [{ kind: 'decimal', value: '6.10' }, { kind: 'date_without_year' }]);
  assert.deepEqual(extract('В 12:30').numbers[0]?.alternatives, [{ kind: 'ratio' }, { kind: 'time', value: '12:30' }]);
  assert.deepEqual(extract('На 10/11').numbers[0]?.alternatives.map(row => row.kind), ['date_without_year', 'expression', 'fraction']);
  assert.ok(extractRecognitionEvidence('Длинный запрос', scope, 'scope', recognitionWorkBudget(1000, () => 0, 3)).incomplete.includes('work_limit'));
});
