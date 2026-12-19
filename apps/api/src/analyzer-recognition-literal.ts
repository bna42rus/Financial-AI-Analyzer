import { calculatorRateBasisPoints, calculatorRublesMinor } from '../../../packages/analyzer/src/calculators.ts';
import { savingsGoalLexical } from '../../../packages/analyzer/src/savings-goal-lexical.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionCalculatorSlot } from './analyzer-recognition-calculators.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { registeredRecognitionLiteralNormalization } from './analyzer-recognition-literal-normalization.ts';
import type { RecognitionLiteralNormalizationScope } from './analyzer-recognition-literal-normalization.ts';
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
  // Only a binder with independent ownership of the complete fixed-product
  // source role may request the named lossless policies. Proposal still
  // grants no execution authority.
  normalizationScope?: RecognitionLiteralNormalizationScope;
  // For a registered monthly contribution, the adjacent original role label
  // may explicitly carry cadence while the amount carries only its currency.
  cadenceRoleSpan?: Span;
  // C06-only: strip redundant decimal zeroes on an exact annual reply.
  confirmKnownLoanAnnualRate?: true;
}>;
const horizontal = /[ \t\u00a0\u202f]/u;
const span = (start: number, end: number): Span => ({ start, end });
const unresolved = (reason: string) => ({ status: 'unresolved' as const, reason });
const goalCadenceTag='explicit_goal_month_cadence_from_role_label' as const;
const recurringUnits=new Set(['money_per_day','money_per_week','money_per_month','money_per_year']);
const hasRateCadence=(source:RecognitionExtractionSource,unit:Span,budget:RecognitionWorkBudget)=>{
  const {text,lexical}=source.evidence;
  let after=unit.end;
  while(after<text.length&&horizontal.test(text[after]!)){budget.tick();after++;}
  for(const token of lexical){
    budget.tick();
    if(!token.quoted&&token.kind==='unit'&&['percent_per_year','percent_per_month'].includes(token.key)&&
       (token.start===unit.start&&token.end>unit.end||token.start===after))return true;
  }
  return false;
};
// Input is already the mathematical value of exactly one issued R18/R22
// decimal. Removing trailing fractional zeroes is not rate conversion.
const canonicalDecimal=(value:string)=>value.includes('.')?value.replace(/0+$/u,'').replace(/\.$/u,''):value;
export type RecognitionUnqualifiedLoanRate = Readonly<{
  value:string;unit:'percent';cadence:'unknown';spans:Readonly<{value:Span;unit:Span}>;
}>;


const inside = (a: Span, b: Span) => a.start >= b.start && a.end <= b.end;
const overlap = (a: Span, b: Span) => a.start < b.end && a.end > b.start;
const bounded = (s: Span, text: string) => Number.isSafeInteger(s.start) && Number.isSafeInteger(s.end) &&
  s.start >= 0 && s.start < s.end && s.end <= text.length;
const trim = (text: string, a: number, b: number) => {
  while (a < b && horizontal.test(text[a]!)) a++;
  while (a < b && horizontal.test(text[b - 1]!)) b--;
  return span(a, b);
};

function ownsGoalMonthlyCadence(source:RecognitionExtractionSource,label:Span,rhs:Span,unit:Span,budget:RecognitionWorkBudget){
  const {text,syntax,lexical}=source.evidence;
  if(!bounded(label,text)||label.end>rhs.start)return false;
  let left=label.start;
  while(left>0&&horizontal.test(text[left-1]!)){budget.tick();left--;}
  if(left>0&&!/[:;,\r\n]/u.test(text[left-1]!))return false;
  const gap=text.slice(label.end,rhs.start);
  if(!/^(?:[ \t\u00a0\u202f]+|[ \t\u00a0\u202f]*:[ \t\u00a0\u202f]*)$/u.test(gap))return false;
  const assigned={start:label.start,end:rhs.end};
  if(syntax.some(s=>overlap(s,assigned)))return false;
  let next=unit.end;
  while(next<text.length&&horizontal.test(text[next]!)){budget.tick();next++;}
  let explicitlyMonthly=false;
  for(const l of lexical){
    budget.tick();
    if(l.kind==='entity'&&overlap(l,assigned))return false;
    if(l.quoted)continue;
    if(l.kind==='parameter'&&l.key==='savings.monthlyAddition'&&l.start===label.start&&l.end===label.end)explicitlyMonthly=true;
    // Do not crop explicit rate/currency cadence when a caller proposes a
    // shorter value span. Full RHS parsing still checks the exact literal.
    if(l.kind==='unit'&&recurringUnits.has(l.key)&&
       (l.start===unit.start&&l.end>unit.end||l.start===next))return false;
  }
  return explicitlyMonthly||text.slice(label.start,label.end).toLocaleLowerCase('ru').replace(/\s+/gu,' ')===
    savingsGoalLexical.fields.monthlyAdditionRubles;
}

/** A numeric value plus an explicit source unit for an already proved role.
 * Reads only the request's original extraction, never tokenizes a substring.
 * Does not prove a destination label, branch, intent or authority to execute. */
export function proposeRecognitionScalarAt(source: RecognitionExtractionSource, destination: Destination,
  budget: RecognitionWorkBudget, rhs: Span,
  noteUnqualifiedLoanRate?: (rate: RecognitionUnqualifiedLoanRate) => void) {
  if (!isIssuedRecognitionExtractionSource(source)) return unresolved('unissued_source');
  const { frame, evidence } = source;
  const { text } = evidence;
  if (destination.mode !== 'hypothesis' || destination.path.length !== 1 || typeof destination.path[0] !== 'string' ||
      frame.requestId !== destination.frame.requestId || frame.basisDigest !== destination.frame.basisDigest ||
      frame.sourceDigest !== destination.frame.sourceDigest || !bounded(rhs, text)) return unresolved('unavailable_basis');
  try {
    budget.tick(rhs.end - rhs.start);
    if (evidence.syntax.some(x => overlap(x, rhs))) return unresolved('not_one_assignment');
    const scalars: (Span & { value: string; consumedScale: boolean })[] = [];
    for (const n of evidence.wordNumbers) {
      budget.tick();
      if (!overlap(n, rhs)) continue;
      if (!inside(n, rhs) || n.quoted || n.formatAmbiguous || n.kind !== 'word_number') return unresolved('ambiguous_literal');
      scalars.push({ start: n.start, end: n.end, value: n.value, consumedScale: n.consumedScale });
    }
    for (const n of evidence.numbers) {
      budget.tick();
      if (!overlap(n, rhs)) continue;
      if (!inside(n, rhs) || (n.wordNumberSpan && !inside(n.wordNumberSpan, rhs))) return unresolved('ambiguous_literal');
      if (n.wordNumberSpan) continue;
      const d = n.alternatives[0];
      if (n.quoted || n.alternatives.length !== 1 || d?.kind !== 'decimal' || d.value === undefined)
        return unresolved('ambiguous_literal');
      scalars.push({ start: n.start, end: n.end, value: d.value, consumedScale: false });
    }
    const n = scalars[0];
    if (scalars.length !== 1 || !n || n.start !== rhs.start || n.end >= rhs.end) return unresolved('incomplete_value');
    const unit = trim(text, n.end, rhs.end), units = new Set<string>();
    for (const lex of evidence.lexical) {
      budget.tick();
      if (lex.kind === 'entity' && overlap(lex, rhs)) return unresolved('entity_alternative');
      if (!lex.quoted && lex.kind === 'unit' && lex.start === unit.start && lex.end === unit.end) units.add(lex.key);
    }
    // The source dictionary independently supplies both units for “10% годовых”.
    // Accept that exact composition only; never cast an unqualified percent as annual.
    if (!units.size) {
      const percent = evidence.lexical.find(x => x.kind === 'unit' && !x.quoted && x.key === 'percent' &&
        x.start === unit.start && x.end < unit.end);
      if (percent) {
        const tail = trim(text, percent.end, unit.end);
        if (tail.start > percent.end && text.slice(tail.start, tail.end).toLocaleLowerCase('ru') === 'годовых' &&
          evidence.lexical.some(x => x.kind === 'unit' && !x.quoted && x.key === 'percent_per_year' &&
            x.start === tail.start && x.end === tail.end)) units.add('percent_per_year');
      }
    }
    const key = destination.path[0];
    const registered = recognitionCalculatorSlot(destination.executionKey, destination.variant, destination.path, budget);
    if (!registered || registered.slot.role !== key || units.size !== 1) return unresolved('slot_or_unit');
    const { slot } = registered, sourceUnit = [...units][0]!;
    const normalization = destination.normalizationScope && sourceUnit !== slot.unit ?
      registeredRecognitionLiteralNormalization({executionKey:destination.executionKey,variant:destination.variant,
        role:key,slot,sourceUnit,decimal:n.value,consumedScale:n.consumedScale,scope:destination.normalizationScope}) : null;
    if(normalization?.normalization==='explicit_zero_fixed_loan_rate_invariant'||
       normalization?.normalization==='explicit_zero_fixed_savings_goal_rate_invariant'||
       normalization?.normalization==='explicit_zero_goal_term_rate_invariant'){
      // An explicit cadence belongs to the entire literal, even if a caller
      // offered the shorter bare-percent prefix while testing role boundaries.
      if(hasRateCadence(source,unit,budget))return unresolved('explicit_rate_unit_outside_span');
    }
    const loanRate=destination.executionKey==='exec:compute:loan:loan'&&destination.variant==='registered'&&
      key==='loan.annualRate'&&slot.type==='percentage'&&slot.unit==='percent_per_year'&&slot.cadence==='year';
    if(noteUnqualifiedLoanRate&&loanRate&&sourceUnit==='percent'&&!normalization&&!n.consumedScale){
      if(hasRateCadence(source,unit,budget))return unresolved('explicit_rate_unit_outside_span');
      const value=canonicalDecimal(n.value);
      // Only ask when any exact same-number annual reply could be admitted.
      // Checking representability does not put this value in an annual slot.
      if(calculatorRateBasisPoints(value)>0n)noteUnqualifiedLoanRate(freezeRecognitionValue({value,unit:'percent',cadence:'unknown',
        spans:{value:span(n.start,n.end),unit}}));
    }
    const cadenceFromLabel=slot.type==='money'&&slot.cadence==='month'&&sourceUnit==='RUB'&&
      key==='savings.monthlyAddition'&&destination.executionKey==='exec:compute:savings:goal_term'&&destination.variant==='registered'&&
      destination.cadenceRoleSpan&&ownsGoalMonthlyCadence(source,destination.cadenceRoleSpan,rhs,unit,budget);
    if (slot.type === 'money') {
      if (slot.unit !== 'RUB' || (slot.cadence === 'month' ? sourceUnit !== 'money_per_month' && !cadenceFromLabel :
        slot.cadence !== 'specified_by_slot' || sourceUnit !== 'RUB')) return unresolved('money_unit_or_cadence');
    } else if (sourceUnit !== slot.unit && !normalization) return unresolved('unit_mismatch');
    const normalized = slot.type === 'money' ? calculatorRublesMinor(n.value) : normalization?.canonical ??
      (destination.confirmKnownLoanAnnualRate&&loanRate&&sourceUnit==='percent_per_year'&&!n.consumedScale?canonicalDecimal(n.value):n.value);
    const decoded = registered.decode(normalized);
    return freezeRecognitionValue({ status: 'scalar_proposal' as const, frame: { requestId: frame.requestId, sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest },
      executionKey: destination.executionKey, variant: destination.variant, path: [key], role: key,
      normalizedValue: normalized, legacyValue: decoded, sourceUnit, slotUnit: slot.unit, cadence: slot.cadence ?? null,
      ...(normalization ? {normalization:normalization.normalization} : cadenceFromLabel ? {normalization:goalCadenceTag} : {}),
      consumedScale: n.consumedScale, spans: { value: span(n.start, n.end), unit } });
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return unresolved('work_limit');
    if (error instanceof TypeError && ['CALCULATOR_INPUT_INVALID', 'ANALYZER_CALCULATOR_CODEC_INVALID'].includes(error.message))
      return unresolved('invalid_value');
    throw error;
  }
}

/** Entire explicit label:value assignment. Preserve strict whole-input legacy API.
 * Neither a proposed literal nor its subexpression is an executable task. */
export function proposeRecognitionLiteral(source: RecognitionExtractionSource,
  destination: Destination, budget: RecognitionWorkBudget) {
  if (!isIssuedRecognitionExtractionSource(source)) return unresolved('unissued_source');
  const { text, syntax, lexical } = source.evidence;
  const colon = text.indexOf(':');
  if (colon < 1 || colon !== text.lastIndexOf(':') || syntax.length) return unresolved('not_one_assignment');
  try {
    budget.tick(text.length);
    const label = trim(text, 0, colon), rhs = trim(text, colon + 1, text.length);
    const labels = new Set<string>();
    for (const lex of lexical) {
      budget.tick();
      if (lex.kind === 'entity' && overlap(lex, { start: label.start, end: rhs.end })) return unresolved('entity_alternative');
      if (!lex.quoted && lex.kind === 'parameter' && lex.start === label.start && lex.end === label.end) labels.add(lex.key);
    }
    if (labels.size !== 1 || typeof destination.path[0] !== 'string' || !labels.has(destination.path[0])) return unresolved('parameter_role');
    const proposal = proposeRecognitionScalarAt(source, destination, budget, rhs);
    if (proposal.status !== 'scalar_proposal') return proposal;
    return freezeRecognitionValue({ ...proposal, status: 'literal_proposal' as const, spans: { label, ...proposal.spans } });
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return unresolved('work_limit');
    throw error;
  }
}
