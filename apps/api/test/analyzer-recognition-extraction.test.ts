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

test('R22 word and mixed-number grammar matches all 37 normative value controls', () => {
  const cases: ReadonlyArray<readonly [string, Array<string | null>]> = [
    ['два с половиной', ['2.5']], ['полтора', ['1.5']], ['полторы', ['1.5']], ['полутора', ['1.5']],
    ['полмиллиона', ['500000']], ['полтысячи', ['500']], ['полмиллиарда', ['500000000']],
    ['две тысячи пятьсот', ['2500']], ['две с половиной тысячи', ['2500']], ['пять целых две десятых', ['5.2']],
    ['двадцать пять тысяч', ['25000']], ['две тысячи два миллиона', [null]], ['минус пятьдесят', ['-50']],
    ['2 тысячи 500', ['2500']], ['два с четвертью', ['2.25']], ['пятьдесят двадцать', [null]],
    ['сто двадцать три', ['123']], ['сто одна тысяча пятьсот', ['101500']], ['два и три', ['2', '3']],
    ['около миллиона', ['1000000']], ['два с половиной процента', ['2.5']],
    ['один миллион двести тысяч тридцать', ['1200030']], ['сто ноль', [null]], ['ноль', ['0']],
    ['1e6 тысяч', [null]], ['12 34 тысячи', [null]], ['1.234,56 тысяч', [null]], ['2² тысячи', [null]],
    ['− 2 тысячи 500', ['-2500']], ['500 000 тысяч', ['500000000']], ['плюс -2 тысячи', [null]],
    ['две с половиной тысячи пятьсот', [null]], ['aдва', []], ['дваa', []],
    ['пять сотых', ['0.05']], ['десять тысяч тысяч', [null]], [Array(33).fill('один').join(' '), [null]],
  ];
  for (const [phrase, expected] of cases) assert.deepEqual(extract(phrase).wordNumbers.map(row => row.value), expected, phrase);
});

test('R22 preserves reference evidence for spans, quoting, scale removal and ambiguous formats', () => {
  assert.equal(extract('2 тысячи 500').wordNumbers[0]?.consumedScale, true);
  assert.equal(extract('1.02 тысячи').wordNumbers[0]?.formatAmbiguous, true);
  assert.equal(extract('− 2 тысячи 500').wordNumbers[0]?.formatAmbiguous, true);
  for (const fragment of ['10.00', '02.31']) {
    const shaped = extract(fragment + ' тысячи');
    assert.equal(shaped.wordNumbers[0]?.formatAmbiguous, true);
    assert.deepEqual(shaped.numbers[0]?.alternatives.at(-1), { kind: 'date_without_year' });
  }
  assert.equal(extract('− 10.00 тысячи').numbers[0]?.alternatives.at(-1)?.kind, 'date_without_year');
  assert.equal(extract('] −2 тысячи').wordNumbers[0]?.value, null);
  assert.equal(extract('«два миллиона»').wordNumbers[0]?.quoted, true);
  assert.deepEqual(extract('😀 две тысячи').wordNumbers.map(row => [row.start, row.end]), [[3, 13]]);
});

test('R22 has one envelope, preserves alternatives and never reuses a child as a free scalar', () => {
  const ambiguous = extract('«1.02 тысячи» и 27');
  assert.deepEqual(ambiguous.wordNumbers, [{ start: 1, end: 12, raw: '1.02 тысячи', quoted: true,
    formatAmbiguous: true, consumedScale: true, kind: 'word_number', value: '1020' }]);
  assert.deepEqual(ambiguous.numbers.map(row => [row.raw, row.wordNumberSpan, row.alternatives]), [
    ['1.02', { start: 1, end: 12 }, [{ kind: 'decimal', value: '1.02' }, { kind: 'date_without_year' }]],
    ['27', undefined, [{ kind: 'decimal', value: '27' }]],
  ]);
  const malformed = extract('1e6 тысяч 200');
  assert.deepEqual(malformed.wordNumbers.map(row => [row.kind, row.raw, row.value]), [
    ['unresolved_word_number', '1e6 тысяч 200', null],
  ]);
  assert.ok(malformed.numbers.every(row => row.wordNumberSpan?.end === malformed.text.length));
  assert.equal(extract('полмиллиона тысяч').wordNumbers[0]?.value, null);
  assert.equal(extract('минус +2 тысячи').wordNumbers[0]?.value, null);
  assert.equal(extract('минус + 2 тысячи').wordNumbers[0]?.value, null);
  assert.equal(extract('+ 2 тысячи').wordNumbers[0]?.value, '2000');
  assert.equal(extract('два тыс.').wordNumbers[0]?.consumedScale, false);
  assert.equal(extract('двухсот тысяч').wordNumbers[0]?.value, '200000');
  assert.equal(extract('ДВУХСОТ\u202fТЫСЯЧ').wordNumbers[0]?.value, '200000');
  assert.equal(extract('9'.repeat(64) + ' миллиардов').wordNumbers[0]?.value, '9'.repeat(64) + '0'.repeat(9));
  assert.equal(extract('0.' + '0'.repeat(62) + '1 миллиард').wordNumbers[0]?.value, '0.' + '0'.repeat(53) + '1');
  assert.equal(extract('9'.repeat(65) + ' тысяч').wordNumbers[0]?.value, null);
  assert.equal(extract('0 тысячи').wordNumbers[0]?.value, '0');
  assert.deepEqual(extract('10-20 тысяч').wordNumbers.map(row => row.value), [null]);
  assert.deepEqual(extract('13\t345 тысяч').wordNumbers.map(row => [row.raw, row.value]), [['13\t345 тысяч', null]]);
  assert.deepEqual(extract('Aдве триA два_ четыре\u0301').wordNumbers, []);
  assert.ok(Object.isFrozen(ambiguous.wordNumbers[0]));
});

test('R22 interrupted scans cannot return an unmarked digital child', () => {
  const text = '12 тысяч и 4 тысячи';
  let work = 0;
  extractRecognitionEvidence(text, scope, 'scope', { tick(amount = 1) { work += amount; } });
  // This cutoff occurs after the old digit scanner, during R22.
  const interrupted = extractRecognitionEvidence(text, scope, 'scope', recognitionWorkBudget(1000, () => 0, work - 1));
  assert.deepEqual(interrupted.incomplete, ['work_limit']);
  assert.deepEqual(interrupted.numbers, []);
  assert.deepEqual(interrupted.wordNumbers, []);
});
