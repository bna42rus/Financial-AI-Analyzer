import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';

type Span = Readonly<{ start: number; end: number }>;
export type RecognitionTextDetail = 'short' | 'normal';
export type RecognitionPresentationEnvelope = Readonly<{
  core: Span;
  quote: Span;
  value: Span;
  detail: RecognitionTextDetail | 'interpret';
}>;
const authorized = new WeakMap<RecognitionPresentationEnvelope, RecognitionExtractionSource>();
const separator = /;[ \t\u00a0\u202f]*(?:стиль[ \t\u00a0\u202f]+ответа|подача[ \t\u00a0\u202f]+ответа)[ \t\u00a0\u202f]*:[ \t\u00a0\u202f]*$/iu;
const outerSpace = /[ \t\u00a0\u202f]/u;
const detail = new Map<string, RecognitionTextDetail>([
  ['presentation.detail.short', 'short'],
  ['presentation.detail.normal', 'normal'],
]);

/** One structurally isolated, explicitly presentation-only annotation. The
 * entire quote has no financial authority: it supplies an optional reading
 * preference, not an instruction, extra task, selector, date, fact or output.
 * Financial meaning comes only from the independently parsed whole core.
 * The label is a syntax production, never a keyword-triggered model override.
 * Scope must be established before deciding if this needs local vs model work. */
export function bindRecognitionPresentationEnvelope(source: RecognitionExtractionSource, budget: RecognitionWorkBudget):
  RecognitionPresentationEnvelope | null {
  if (!isIssuedRecognitionExtractionSource(source)) return null;
  const { text, syntax, lexical, numbers, wordNumbers, incomplete } = source.evidence;
  if (incomplete.length || text.length > 1024 || syntax.length !== 1) return null;
  budget.tick(text.length);
  const quote = syntax[0]!;
  if (quote.kind !== 'quote' || !/^[.]?[ \t\u00a0\u202f]*$/u.test(text.slice(quote.end))) return null;
  const before = separator.exec(text.slice(0, quote.start));
  if (!before?.index) return null;
  let start = quote.start + 1, end = quote.end - 1;
  while (start < end && outerSpace.test(text[start]!)) { budget.tick(); start++; }
  while (end > start && outerSpace.test(text[end - 1]!)) { budget.tick(); end--; }
  const value = text.slice(start, end);
  // No multi-line, links, delimiters, inline formulas, hidden Unicode or raw
  // code. Ordinary valid words may still be unknown, but can change only
  // registered text detail. All structured source is outside the quote.
  if (value.length < 3 || value.length > 160 || !/^[а-яё]+(?:[, ]+[а-яё]+){0,23}$/iu.test(value)) return null;
  if (numbers.some(x => (budget.tick(), x.end > before.index)) ||
      wordNumbers.some(x => (budget.tick(), x.end > before.index))) return null;
  const tokens = lexical.filter(x => (budget.tick(), x.end > before.index));
  if (tokens.some(x => !x.quoted || x.start < start || x.end > end || x.kind === 'entity')) return null;
  const direct = new Set(tokens.filter(x => x.start === start && x.end === end && x.kind === 'enum')
    .map(x => detail.get(x.key)).filter(x => x !== undefined));
  if (direct.size > 1 || tokens.some(x => !(x.kind === 'enum' && detail.has(x.key) && x.start === start && x.end === end) &&
      // The exact registered phrase may include the lexicalized negative
      // modifier «без»; it does not negate the independently bounded core.
      !(direct.size === 1 && x.kind === 'marker' && x.key === 'not' && x.start === start && x.end < end))) return null;
  const envelope = Object.freeze({ core: Object.freeze({ start: 0, end: before.index }),
    quote: Object.freeze({ start: quote.start, end: quote.end }), value: Object.freeze({ start, end }),
    detail: direct.values().next().value ?? 'interpret' });
  authorized.set(envelope, source);
  return envelope;
}

export function isIssuedRecognitionPresentationEnvelope(envelope: RecognitionPresentationEnvelope, source: RecognitionExtractionSource) {
  return authorized.get(envelope) === source && isIssuedRecognitionExtractionSource(source);
}
