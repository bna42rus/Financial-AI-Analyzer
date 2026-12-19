import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';

type Span = Readonly<{ start: number; end: number }>;
type DigitEvidence = Span & Readonly<{
  raw: string;
  alternatives: readonly { kind: string; value?: string }[];
}>;
type DictionaryEntry = Readonly<{ target: { kind: string; key: string }; forms: readonly string[] }>;
export type WordNumberEvidence = Span & Readonly<{
  raw: string;
  quoted: boolean;
  formatAmbiguous: boolean;
  consumedScale: boolean;
}> & Readonly<
  { kind: 'word_number'; value: string } |
  { kind: 'unresolved_word_number'; value: null }
>;

// R22 closed inventory from reference-r22/recognition-01-02/word_numbers.py.
// Scale forms alone are supplied by the active v4 dictionary.
const cardinal = new Map<string, number>();
for (const [value, forms] of Object.entries({
  0: 'ноль нуль нуля нулю нулем', 1: 'один одна одно одного одной одному одним одну',
  2: 'два две двух двум двумя', 3: 'три трех трем тремя', 4: 'четыре четырех четырем четырьмя',
  5: 'пять пяти пятью', 6: 'шесть шести шестью', 7: 'семь семи семью',
  8: 'восемь восьми восемью восьмью', 9: 'девять девяти девятью',
  10: 'десять десяти десятью', 11: 'одиннадцать одиннадцати', 12: 'двенадцать двенадцати',
  13: 'тринадцать тринадцати', 14: 'четырнадцать четырнадцати', 15: 'пятнадцать пятнадцати',
  16: 'шестнадцать шестнадцати', 17: 'семнадцать семнадцати', 18: 'восемнадцать восемнадцати',
  19: 'девятнадцать девятнадцати', 20: 'двадцать двадцати', 30: 'тридцать тридцати',
  40: 'сорок сорока', 50: 'пятьдесят пятидесяти', 60: 'шестьдесят шестидесяти',
  70: 'семьдесят семидесяти', 80: 'восемьдесят восьмидесяти', 90: 'девяносто девяноста',
  100: 'сто ста', 200: 'двести двухсот', 300: 'триста трехсот', 400: 'четыреста четырехсот',
  500: 'пятьсот пятисот', 600: 'шестьсот шестисот', 700: 'семьсот семисот',
  800: 'восемьсот восьмисот', 900: 'девятьсот девятисот',
})) {
  for (const word of forms.split(' ')) cardinal.set(word, Number(value));
}

/** Narrow a physical R22 envelope to a pure, unsigned cardinal count.
 * Signed, mixed digit/word, scaled or explicitly fractional spellings
 * must not become a positive count solely because their value is integral. */
export function recognitionUnsignedWordCardinal(evidence:WordNumberEvidence):number|null{
  if(evidence.kind!=='word_number'||evidence.quoted||evidence.formatAmbiguous||evidence.consumedScale||
     evidence.raw.length>128||!/^\d{1,3}$/u.test(evidence.value))return null;
  const words=evidence.raw.toLowerCase().replaceAll('ё','е').split(/[ \u00a0\u202f]+/u);
  return words.every(word=>cardinal.has(word))?Number(evidence.value):null;
}

/** R22 role for day counts. Expanded written thousands are cardinal counts;
 * shorthand, money magnitudes, scales other than a literal thousand, mixed
 * number shapes and fractions do not become counts even when integral. */
export function recognitionUnsignedCalendarDayCardinal(evidence:WordNumberEvidence):number|null{
  const small=recognitionUnsignedWordCardinal(evidence);
  if(small!==null)return small;
  if(evidence.kind!=='word_number'||evidence.quoted||evidence.formatAmbiguous||!evidence.consumedScale||
     evidence.raw.length>128||!/^\d{4}$/u.test(evidence.value))return null;
  const words=evidence.raw.toLowerCase().replaceAll('ё','е').split(/[ \u00a0\u202f]+/u);
  const thousand=(word:string)=>/^(?:тысяча|тысячи|тысячу|тысяч)$/u.test(word);
  return words.filter(thousand).length===1&&words.every(word=>cardinal.has(word)||thousand(word))?Number(evidence.value):null;
}

type Decimal = { coefficient: bigint; places: number };
const decimal = (coefficient: bigint, places = 0): Decimal => ({ coefficient, places });
const atomicScale = new Map([['полтысячи', decimal(500n)], ['полмиллиона', decimal(500000n)], ['полмиллиарда', decimal(500000000n)]]);
const half = new Map([['полтора', decimal(15n, 1)], ['полторы', decimal(15n, 1)], ['полутора', decimal(15n, 1)], ...atomicScale]);
const denominators = new Map([
  ['десятая', 1], ['десятых', 1], ['десятую', 1],
  ['сотая', 2], ['сотых', 2], ['сотую', 2],
  ['тысячная', 3], ['тысячных', 3], ['тысячную', 3],
]);
const wholeWords = new Set(['целая', 'целых', 'целую']);
const signs = new Set(['плюс', 'минус']);
const multipliers = new Map([['scale_thousand', 1000n], ['scale_million', 1000000n], ['scale_billion', 1000000000n]]);
const abbreviations = new Set(['к', 'тыс', 'млн', 'млрд']);
const normalize = (word: string) => word.toLowerCase().replaceAll('ё', 'е');
const horizontal = /^[ \u00a0\u202f]+$/u;
const unsignedDecimal = /^[0-9]+(?:\.[0-9]+)?$/u;
const wordBoundary = /[\p{L}\p{N}\p{M}_]/u;
const connectors = new Map([['половиной', decimal(5n, 1)], ['четвертью', decimal(25n, 2)]]);
const power = (places: number) => 10n ** BigInt(places);
const integer = (x: Decimal): bigint | null => x.coefficient % power(x.places) ? null : x.coefficient / power(x.places);
const cmpInt = (x: Decimal, y: bigint) => x.coefficient - y * power(x.places);
function sum(x: Decimal, y: Decimal): Decimal {
  const places = Math.max(x.places, y.places);
  return decimal(x.coefficient * power(places - x.places) + y.coefficient * power(places - y.places), places);
}
function format(x: Decimal) {
  const negative = x.coefficient < 0n;
  const digits = (negative ? -x.coefficient : x.coefficient).toString().padStart(x.places + 1, '0');
  if (!x.places) return (negative ? '-' : '') + digits;
  const fraction = digits.slice(-x.places).replace(/0+$/u, '');
  return (negative ? '-' : '') + digits.slice(0, -x.places) + (fraction ? '.' + fraction : '');
}

export function recognitionWordNumberScales(entries: readonly DictionaryEntry[]): ReadonlyMap<string, bigint> {
  const result = new Map<string, bigint>();
  for (const { target, forms } of entries) {
    const multiplier = target.kind === 'unit' ? multipliers.get(target.key) : undefined;
    if (multiplier === undefined) continue;
    for (const raw of forms) {
      const word = normalize(raw);
      if (/^[а-я]+$/u.test(word) && !abbreviations.has(word)) result.set(word, multiplier);
    }
  }
  return result;
}

function readGroup(words: readonly string[], budget: RecognitionWorkBudget): Decimal | null {
  budget.tick(words.length);
  if (!words.length) return null;
  if (words.length === 1) {
    const word = words[0]!;
    if (half.has(word)) return half.get(word)!;
    if (unsignedDecimal.test(word)) {
      const [whole, fraction = ''] = word.split('.');
      return decimal(BigInt(whole! + fraction), fraction.length);
    }
  }
  const last = words.at(-1)!;
  const added = words.length >= 3 && words.at(-2) === 'с' ? connectors.get(last) : undefined;
  if (added) {
    const base = readGroup(words.slice(0, -2), budget);
    return base && integer(base) !== null ? sum(base, added) : null;
  }
  const wholeAt = words.findIndex(word => wholeWords.has(word));
  const places = denominators.get(last);
  if (wholeAt >= 0 || places !== undefined) {
    if (places === undefined) return null;
    const base = wholeAt < 0 ? decimal(0n) : readGroup(words.slice(0, wholeAt), budget);
    const numerator = readGroup(words.slice(wholeAt + 1, -1), budget);
    if (!base || !numerator || integer(base) === null) return null;
    const n = integer(numerator);
    return n === null || n < 0n || n >= power(places) ? null : sum(base, decimal(n, places));
  }
  const values = words.map(word => cardinal.get(word));
  if (values.some(value => value === undefined)) return null;
  const first = values[0]!;
  if (values.length === 1) return decimal(BigInt(first));
  let i = first >= 100 ? 1 : 0;
  let total = i ? first : 0;
  const next = values[i++]!;
  if (next >= 100 || (i > 1 && next === 0)) return null;
  total += next;
  if (next >= 20 && i < values.length && values[i]! >= 1 && values[i]! <= 9) total += values[i++]!;
  return i === values.length ? decimal(BigInt(total)) : null;
}

function readSequence(tokens: readonly string[], scales: ReadonlyMap<string, bigint>, budget: RecognitionWorkBudget): Decimal | null {
  const wordSign = signs.has(tokens[0]!);
  const words = tokens.slice(Number(wordSign));
  if (!words.length) return null;
  let sign = tokens[0] === 'минус' ? -1n : 1n;
  const head = words[0]!;
  if (/^[+-]/u.test(head) && unsignedDecimal.test(head.slice(1))) {
    if (wordSign) return null;
    sign = head[0] === '-' ? -1n : 1n;
    words[0] = head.slice(1);
  }
  if (words.length > 1 && words.some(word => atomicScale.has(word))) return null;
  const singleScale = words.length === 2 ? scales.get(words[1]!) : undefined;
  if (singleScale !== undefined && unsignedDecimal.test(words[0]!)) {
    const group = readGroup(words.slice(0, 1), budget)!;
    return decimal(group.coefficient * singleScale * sign, group.places);
  }
  let total = decimal(0n), previous = 1000000000000n, start = 0;
  for (let i = 0; i < words.length; i++) {
    budget.tick();
    const scale = scales.get(words[i]!);
    if (scale === undefined) continue;
    const part = start < i ? readGroup(words.slice(start, i), budget) : decimal(1n);
    if (!part || cmpInt(part, 0n) <= 0n || cmpInt(part, 1000n) >= 0n || scale >= previous ||
        (integer(part) === null && i !== words.length - 1)) return null;
    total = sum(total, decimal(part.coefficient * scale, part.places));
    previous = scale;
    start = i + 1;
  }
  if (start < words.length) {
    const tail = readGroup(words.slice(start), budget);
    if (!tail || (start > 0 && (cmpInt(tail, 0n) < 0n || cmpInt(tail, previous) >= 0n))) return null;
    total = sum(total, tail);
  }
  return decimal(total.coefficient * sign, total.places);
}

type Token = Span & { word: string; digit: boolean; ambiguous: boolean };
const before = (text: string, index: number) => Array.from(text.slice(Math.max(index - 2, 0), index)).at(-1) ?? '';
const after = (text: string, index: number) => String.fromCodePoint(text.codePointAt(index) ?? 32);
export function scanRecognitionWordNumbers(
  text: string,
  digits: readonly DigitEvidence[],
  scales: ReadonlyMap<string, bigint>,
  quoted: (span: Span) => boolean,
  budget: RecognitionWorkBudget,
): WordNumberEvidence[] {
  const tokens: Token[] = [];
  let digitAt = 0;
  const pushDigit = (digit: DigitEvidence) => {
    budget.tick();
    const value = digit.alternatives.find(row => row.kind === 'decimal')?.value;
    const blocked = value === undefined || wordBoundary.test(before(text, digit.start));
    tokens.push({ start: digit.start, end: digit.end, word: blocked ? '#blocked' : digit.raw.startsWith('+') ? '+' + value : value,
      digit: true, ambiguous: blocked || digit.alternatives.length > 1 });
  };
  for (const source of text.matchAll(/[А-Яа-яЁё]+/gu)) {
    const start = source.index, end = start + source[0].length;
    budget.tick(source[0].length);
    while (digitAt < digits.length && digits[digitAt]!.end <= start) pushDigit(digits[digitAt++]!);
    if (digitAt < digits.length && digits[digitAt]!.start < end) continue;
    if (wordBoundary.test(before(text, start)) || wordBoundary.test(after(text, end))) continue;
    tokens.push({ start, end, word: normalize(source[0]), digit: false, ambiguous: false });
  }
  while (digitAt < digits.length) pushDigit(digits[digitAt++]!);
  const numeric = (token: Token) => token.digit || cardinal.has(token.word) || half.has(token.word) ||
    denominators.has(token.word) || scales.has(token.word) || wholeWords.has(token.word) || signs.has(token.word);
  const adjacent = (j: number) => horizontal.test(text.slice(tokens[j - 1]!.end, tokens[j]!.start));
  const numbers: WordNumberEvidence[] = [];
  for (let i = 0; i < tokens.length;) {
    budget.tick();
    const first = tokens[i]!;
    if (!numeric(first)) { i++; continue; }
    let j = i + 1;
    while (j < tokens.length && adjacent(j)) {
      budget.tick();
      if (numeric(tokens[j]!)) { j++; continue; }
      if (tokens[j]!.word === 'с' && j + 1 < tokens.length && adjacent(j + 1) && connectors.has(tokens[j + 1]!.word)) {
        j += 2;
        continue;
      }
      break;
    }
    const group = tokens.slice(i, j);
    i = j;
    if (group.every(token => token.digit)) continue;
    const span = { start: first.start, end: group.at(-1)!.end };
    const source = { ...span, raw: text.slice(span.start, span.end), quoted: quoted(span),
      formatAmbiguous: group.some(token => token.ambiguous),
      consumedScale: group.some(token => scales.has(token.word) || atomicScale.has(token.word)) };
    const value = group.length > 32 || group.some(token => token.word === '#blocked') ? null :
      readSequence(group.map(token => token.word), scales, budget);
    numbers.push(value === null ? { ...source, kind: 'unresolved_word_number', value } :
      { ...source, kind: 'word_number', value: format(value) });
  }
  return numbers;
}
