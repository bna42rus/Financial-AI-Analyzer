import { recognitionCalculatorSlot, recognitionFormulaVariableBranch, type RecognitionFormulaReferenceUnit } from './analyzer-recognition-calculators.ts';
import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';
import type { JsonValue } from './analyzer-recognition-wire.ts';

type Flow = 'stock' | 'once_amount' | 'period_total' | 'monthly_rate' | 'daily_rate' | 'week_rate' | 'year_rate' |
  'duration' | 'percentage' | 'count';
type Snapshot = Readonly<{ snapshot: string; accessRevision: string }>;
type Producer = Snapshot & Readonly<{
  verified: boolean;
  success: boolean;
  accessible: boolean;
  knownOutputType: boolean;
  scope: string;
  producer: string;
  output: string;
  normalizedValue: JsonValue;
  dimension: 'money' | 'percentage' | 'integer';
  role: string;
  flow: Flow;
  unit?: string;
  currency?: string;
  basis?: string;
  actual?: boolean;
  reconciledMonthly?: boolean;
  obligationSource?: boolean;
}>;
type Destination = Snapshot & Readonly<{
  sourceScope: string;
  occurrence: string;
  executionKey: string;
  variant: string;
  path: readonly (string | number)[];
  branchResolved: boolean;
  hypothesis: boolean;
  flow?: Flow;
  slotFlowProved?: boolean;
  basis?: string;
  sameSourceSchedule?: boolean;
  explicitFormulaVariable?:RecognitionFormulaReferenceUnit;
}>;
type Witness = Readonly<{
  producer: string;
  output: string;
  consumer: string;
  uniqueBinding: boolean;
  explicitBinding: boolean;
  provenanceCompatible: boolean;
  explicitHypotheticalAssignment?: boolean;
  availableBalanceProof?: boolean;
}>;
const finite = new Set(['stock', 'once_amount', 'period_total']);
const knownFlows = new Set([...finite, 'monthly_rate', 'daily_rate', 'week_rate', 'year_rate', 'duration', 'percentage', 'count']);

/** Validate one scalar occurrence using the verified server-side source,
 * provenance and destination receipts. The original exact value is preserved. */
export function bindRecognitionScalar(source: Producer, destination: Destination, proof: Witness, budget: RecognitionWorkBudget) {
  const reject = (reason: string) => ({ status: 'reject' as const, reason });
  if (!(source.verified && source.success && source.accessible && proof.uniqueBinding && proof.explicitBinding) ||
      source.snapshot !== destination.snapshot || source.accessRevision !== destination.accessRevision ||
      source.scope !== destination.sourceScope || source.producer !== proof.producer ||
      source.output !== proof.output || destination.occurrence !== proof.consumer) return reject('source_binding');
  if (!destination.branchResolved) return reject('unresolved_branch');
  const formula=destination.explicitFormulaVariable;
  const registered = recognitionCalculatorSlot(destination.executionKey, destination.variant, destination.path, budget,
    recognitionFormulaVariableBranch(formula));
  if (!registered) return reject('unknown_or_ambiguous_destination');
  const { slot } = registered;
  if (!destination.hypothesis) return reject('actual_or_effect_destination');
  if (!source.knownOutputType || !proof.provenanceCompatible || !knownFlows.has(source.flow)) return reject('unknown_output_or_scope');
  if (source.role !== slot.role && !proof.explicitHypotheticalAssignment) return reject('role_assignment');
  const formulaMoney=(formula==='money'||formula==='monthly_money')&&slot.type==='dependent_decimal';
  if (slot.type === 'money'||formulaMoney) {
    if (source.dimension !== 'money' || (!formulaMoney&&slot.unit !== 'RUB') || source.currency !== 'RUB') return reject('currency_or_dimension');
    const targetFlow = destination.flow;
    if (!targetFlow || !destination.slotFlowProved) return reject('unresolved_destination_cadence');
    // Registry semantics do not come from labels supplied by either end of a
    // transfer. Finite slots accept no rate, even when both receipts call it
    // the same rate. A new cadence must be explicitly supported here.
    if (!(formulaMoney?targetFlow===(formula==='monthly_money'?'monthly_rate':'once_amount'):slot.cadence === 'month' ? targetFlow === 'monthly_rate' :
          slot.cadence === 'specified_by_slot' && finite.has(targetFlow))) return reject('schema_cadence');
    if (source.flow !== targetFlow && !(proof.explicitHypotheticalAssignment && finite.has(source.flow) && finite.has(targetFlow))) {
      return reject('cadence_change');
    }
    if (source.flow === 'monthly_rate' && source.actual && !source.reconciledMonthly) return reject('monthly_coverage');
    if (source.obligationSource && targetFlow === 'stock' && !proof.availableBalanceProof) return reject('obligation_not_balance');
    if (destination.sameSourceSchedule && targetFlow === 'stock') return reject('double_count');
  } else if(formula==='months'&&slot.type==='dependent_decimal'){
    if(source.dimension!=='integer'||source.role!=='duration'||source.unit!=='month'||source.flow!=='duration')return reject('integer_unit');
  } else if(formula==='percent'&&slot.type==='dependent_decimal'){
    // A mathematical percentage, explicitly requested and assigned, is not
    // an annual, monthly, discounted or nominal financial product rate.
    if(source.dimension!=='percentage'||source.flow!=='percentage'||source.role!=='percent'||
       source.unit!=='basis_points'||source.basis!=='dimensionless_ratio'||destination.basis!==source.basis)return reject('rate_basis');
  } else if (slot.type === 'percentage') {
    if (source.dimension !== 'percentage' || source.flow !== 'percentage' || source.unit !== slot.unit ||
        !source.basis || source.basis !== destination.basis) return reject('rate_basis');
  } else if (source.dimension !== 'integer' || source.unit !== slot.unit ||
      source.flow !== (['month', 'day', 'week', 'year'].includes(slot.unit ?? '') ? 'duration' : 'count')) return reject('integer_unit');
  let legacyValue: JsonValue;
  try { legacyValue = registered.decode(source.normalizedValue); }
  catch (error) {
    if (error instanceof TypeError && error.message === 'ANALYZER_CALCULATOR_CODEC_INVALID') return reject('invalid_scalar_encoding');
    throw error;
  }
  return { status: 'admit_materialization' as const, normalizedValue: source.normalizedValue, legacyValue };
}
