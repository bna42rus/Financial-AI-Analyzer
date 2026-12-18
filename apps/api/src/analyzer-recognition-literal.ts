import { calculatorRublesMinor } from '../../../packages/analyzer/src/calculators.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionCalculatorSlot } from './analyzer-recognition-calculators.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { freezeRecognitionValue } from './analyzer-recognition-wire.ts';

type Span = Readonly<{ start: number; end: number }>;
type Destination = Readonly<{
  frame: RecognitionSourceFrame;
  executionKey: string;
  variant: string;
  // A single, server-issued hypothetical leaf. Nested occurrences, lists and
  // historical edits require separate ownership and occurrence evidence.
  path: readonly (string | number)[];
  mode: 'hypothesis' | 'actual' | 'command';
}>;
const horizontal = /[ \t\u00a0\u202f]/u;
const span = (start: number, end: number): Span => ({ start, end });
const unresolved = (reason: string) => ({ status: 'unresolved' as const, reason });

/** One source-binding primitive for an entire explicit label:value assignment.
 * Source and destination come from the server's extraction and authorized branch,
 * never from model JSON. A returned proposal proves only the literal subexpression.
 * It cannot grant access, select a leaf, create a local task, or execute a command. */
export function proposeRecognitionLiteral(source: RecognitionExtractionSource,
  destination: Destination, budget: RecognitionWorkBudget) {
  if (!isIssuedRecognitionExtractionSource(source)) return unresolved('unissued_source');
  const { frame, evidence } = source;
  const { text } = evidence;
  if (destination.mode !== 'hypothesis' || destination.path.length !== 1 || typeof destination.path[0] !== 'string' ||
      frame.requestId !== destination.frame.requestId || frame.basisDigest !== destination.frame.basisDigest ||
      frame.sourceDigest !== destination.frame.sourceDigest) return unresolved('unavailable_basis');
  try {
    budget.tick(text.length);
    // No substring guesses: disallow a second clause, quote, formula or unaccounted
    // suffix. All labels/units and numeric alternatives come from the one extractor.
    const colon = text.indexOf(':');
    if (colon < 1 || colon !== text.lastIndexOf(':') || evidence.syntax.length) return unresolved('not_one_assignment');
    const trim = (a: number, b: number) => {
      while (a < b && horizontal.test(text[a]!)) a++;
      while (a < b && horizontal.test(text[b - 1]!)) b--;
      return span(a, b);
    };
    const label = trim(0, colon), rhs = trim(colon + 1, text.length);
    const labels = new Set<string>(), units = new Set<string>();
    const scalars: (Span & { value: string; consumedScale: boolean })[] = [];
    for (const n of evidence.wordNumbers) {
      budget.tick();
      if (n.quoted || n.formatAmbiguous || n.kind !== 'word_number') return unresolved('ambiguous_literal');
      scalars.push({ start: n.start, end: n.end, value: n.value, consumedScale: n.consumedScale });
    }
    for (const n of evidence.numbers) {
      budget.tick();
      if (n.wordNumberSpan) continue; // never resurrect a digital child as its own value
      const d = n.alternatives[0];
      if (n.quoted || n.alternatives.length !== 1 || d?.kind !== 'decimal' || d.value === undefined)
        return unresolved('ambiguous_literal');
      scalars.push({ start: n.start, end: n.end, value: d.value, consumedScale: false });
    }
    const n = scalars[0];
    if (scalars.length !== 1 || !n || n.start !== rhs.start || n.end >= rhs.end) return unresolved('incomplete_value');
    const unit = trim(n.end, rhs.end);
    // Closed-label frame: the whole label and the whole remaining unit must match;
    // a scale already consumed by R22 cannot be multiplied again downstream here.
    for (const lex of evidence.lexical) {
      budget.tick();
      if (lex.kind === 'entity' && lex.start < rhs.end && lex.end > label.start) return unresolved('entity_alternative');
      if (lex.quoted) continue;
      if (lex.kind === 'parameter' && lex.start === label.start && lex.end === label.end) labels.add(lex.key);
      if (lex.kind === 'unit' && lex.start === unit.start && lex.end === unit.end) units.add(lex.key);
    }
    const key = destination.path[0];
    if (labels.size !== 1 || !labels.has(key)) return unresolved('parameter_role');
    const registered = recognitionCalculatorSlot(destination.executionKey, destination.variant, destination.path, budget);
    if (!registered || registered.slot.role !== key || units.size !== 1) return unresolved('slot_or_unit');
    const { slot } = registered;
    const sourceUnit = [...units][0]!;
    if (slot.type === 'money') {
      if (slot.unit !== 'RUB' || (slot.cadence === 'month' ? sourceUnit !== 'money_per_month' :
        slot.cadence !== 'specified_by_slot' || sourceUnit !== 'RUB')) return unresolved('money_unit_or_cadence');
    } else if (sourceUnit !== slot.unit) return unresolved('unit_mismatch');
    const normalized = slot.type === 'money' ? calculatorRublesMinor(n.value) : n.value;
    const decoded = registered.decode(normalized);
    return freezeRecognitionValue({ status: 'literal_proposal' as const, frame: { requestId: frame.requestId, sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest },
      executionKey: destination.executionKey, variant: destination.variant, path: [key], role: key,
      normalizedValue: normalized, legacyValue: decoded, sourceUnit, slotUnit: slot.unit, cadence: slot.cadence ?? null,
      consumedScale: n.consumedScale, spans: { label, value: span(n.start, n.end), unit } });
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return unresolved('work_limit');
    if (error instanceof TypeError && ['CALCULATOR_INPUT_INVALID', 'ANALYZER_CALCULATOR_CODEC_INVALID'].includes(error.message))
      return unresolved('invalid_value');
    throw error;
  }
}
