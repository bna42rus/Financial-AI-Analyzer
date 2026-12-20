import { isDeepStrictEqual as same } from 'node:util';
import { calculatorRublesMinor } from '../../../packages/analyzer/src/calculators.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import { maxStatementCoverageDays } from '../../../packages/finance-core/src/statement-coverage.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import { recognitionExpenseCalculation } from './analyzer-recognition-exact-expense-calculation.ts';
import type { RecognitionExpenseCalculationMode } from './analyzer-recognition-exact-expense-calculation.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { recognitionExactLedgerReferenceIssuer } from './analyzer-recognition-ledger-execution.ts';
import type { recognitionLedgerExecutionPorts } from './analyzer-recognition-ledger-execution.ts';
import { recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import type { RecognitionBinding, RecognitionExecution, SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import { isRecognitionPeriodMinor } from './analyzer-recognition-period-comparison-policy.ts';
import { bindRecognitionScalar } from './analyzer-recognition-reference.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

export { recognitionExpenseLoanEdgeVersion } from './analyzer-recognition-exact-expense-calculation.ts';
const ledgerKey = recognitionExecutionKey({ action: 'compute', subject: 'report', operation: 'sum' });
const variant = 'registered', total = 'report.total', scope = 'known_workspace_accounts';
const dayMs = 86_400_000;
const object = (value: JsonValue | undefined): value is JsonObject => !!value && typeof value === 'object' && !Array.isArray(value);
const digest = (value: JsonValue | undefined): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
type Reference = Parameters<RecognitionPlanPorts['verifyResultBinding']>[1];
type Slice = Pick<RecognitionPlanPorts, 'verifyResultBinding' | 'materialize' | 'validateMaterialized'> & {
  readAncestry(reference: Reference, budget: RecognitionWorkBudget): Promise<Readonly<{
    producer: string; consumer: string; basisDigest: string; planDigest: string; sourceReceiptDigest: string; manifestDigest: string; contributorDigest: string;
    transactions: readonly string[]; statements: readonly string[]; ledgerWindow: Readonly<{ from: string; through: string }>;
  }> | null>;
};

function dateRange(input: JsonObject) {
  const rows = input.rows, period = object(rows) ? rows.value : null;
  if (!object(rows) || rows.field !== 'period' || rows.op !== 'eq' || Object.keys(rows).length !== 3 ||
      !object(period) || Object.keys(period).length !== 2 || typeof period.start !== 'string' || typeof period.end !== 'string' ||
      period.start < '0001-01-01' || period.end <= period.start) return null;
  try {
    dateFact({ precision: 'day', date: period.start });
    dateFact({ precision: 'day', date: period.end });
  } catch { return null; }
  const days = (Date.parse(period.end) - Date.parse(period.start)) / dayMs;
  if (!Number.isSafeInteger(days) || days < 1 || days > maxStatementCoverageDays) return null;
  return { period, from: period.start, days, through: new Date(Date.parse(period.end) - dayMs).toISOString().slice(0, 10) };
}

function exactExpense(reference: Reference, plan: SealedRecognitionPlan, producer: JsonObject, interval: NonNullable<ReturnType<typeof dateRange>>, positiveOnly:boolean) {
  const p = reference.provenance;
  if (!object(p)) return false;
  const c = p.coverage;
  if (reference.quality !== 'exact' || !reference.referenceEligible || reference.type !== 'money' || reference.role !== 'money' ||
      !isRecognitionPeriodMinor(reference.value) || (positiveOnly&&reference.value === '0') || reference.value.startsWith('-')) return false;
  return reference.producer === producer.id && reference.output === total && reference.basisDigest === plan.basisDigest &&
    p.stepId === producer.id && p.owner === 'ledger' && p.source === 'workspace_ledger' && p.scope === scope && p.metric === 'expenses' &&
    p.flow === 'period_total' && p.unit === 'RUB' && p.encoding === 'minor_integer_string' &&
    p.basisDigest === plan.basisDigest && p.planDigest === plan.planDigest && p.registryHash === plan.registryHash &&
    p.dataRevision === plan.basis.dataRevision && p.accessRevision === plan.basis.accessRevision &&
    p.inputDigest === recognitionDigest(producer) && digest(p.queryDigest) && digest(p.dependencyDigest) &&
    same(p.period, interval.period) && object(c) && c.status === 'reconciled' && c.basis === undefined &&
    c.from === interval.period.start && c.through === interval.through &&
    typeof c.knownAccounts === 'number' && Number.isSafeInteger(c.knownAccounts) && c.knownAccounts > 0 &&
    c.reconciledAccounts === c.knownAccounts && c.requiredAccountDays === c.knownAccounts * interval.days &&
    c.coveredAccountDays === c.requiredAccountDays;
}

/** Validates the exact amount of one already-issued ledger operand for its
 * sealed typed destination. This alone grants no permission to materialize:
 * callers must own C04, the live lease and currentLineage on the same issuer. */
export function verifiedRecognitionExactExpenseOperand(
  source:RecognitionExtractionSource,ledger:ReturnType<typeof recognitionLedgerExecutionPorts>,plan:SealedRecognitionPlan,
  edge:RecognitionBinding,r:Reference,budget:RecognitionWorkBudget,mode:RecognitionExpenseCalculationMode,
):string|null{
  const producer=plan.plan.steps.find(row=>row.id===edge.producer);
  const interval=producer&&object(producer.inputs)?dateRange(producer.inputs):null;
  const policy=recognitionExpenseCalculation(mode), slot=policy.slot,issuer=recognitionExactLedgerReferenceIssuer(ledger);
  budget.tick();
  if (!issuer || !isIssuedRecognitionExtractionSource(source) || !issuer.owns(source) ||
    source.frame.requestId!==plan.requestId || source.frame.sourceDigest!==plan.sourceDigest ||
    source.frame.basisDigest!==plan.basisDigest || !producer || !interval ||
    !exactExpense(r,plan,producer,interval,mode==='loan') || !issuer.matches(plan,r) ||
    !plan.bindings.includes(edge) || edge.output!==total || !same(edge.path,['inputs',slot]))return null;
  const frame = { snapshot: plan.basisDigest, accessRevision: String(plan.basis.accessRevision) };
  const accepted = bindRecognitionScalar({ ...frame, verified: true, success: true, accessible: true,
    knownOutputType: true, scope, producer: edge.producer, output: total, normalizedValue: r.value,
    dimension: 'money', role: r.role, flow: 'period_total', currency: 'RUB', actual: true },
  { ...frame, sourceScope: scope, occurrence: edge.consumer, executionKey: policy.key, variant, path: [slot],
    branchResolved: true, hypothesis: true, flow: 'once_amount', slotFlowProved: true },
  { producer: edge.producer, output: total, consumer: edge.consumer, uniqueBinding: true, explicitBinding: true,
    provenanceCompatible: true, explicitHypotheticalAssignment: true }, budget);
  if (accepted.status !== 'admit_materialization' || typeof accepted.normalizedValue !== 'string' ||
      typeof accepted.legacyValue !== 'string') return null;
  // The existing native amount domain, with positivity checked above. This
  // verifies codec parity and the upper bound without doing a calculator invocation.
  try { return calculatorRublesMinor(accepted.legacyValue) === accepted.normalizedValue ? accepted.normalizedValue : null; }
  catch (error) {
    if (error instanceof TypeError && error.message === 'CALCULATOR_INPUT_INVALID') return null;
    throw error;
  }
}

/** C09 only. Caller must already own the single sealed, source-proved C04 edge.
 * Source extraction and compiler identity are not financial authority; the
 * real opt-in ledger issuer must have produced and verified the same exact
 * fact, under the same plan. This does not register grammar or turn routing. */
export function prepareRecognitionExpenseLoanMaterialization(
  source: RecognitionExtractionSource, plan: SealedRecognitionPlan, ledger: ReturnType<typeof recognitionLedgerExecutionPorts>,
  mode:RecognitionExpenseCalculationMode='loan',
): Slice | null {
  const issuer = recognitionExactLedgerReferenceIssuer(ledger);
  const policy=recognitionExpenseCalculation(mode), slot=policy.slot;
  const live = () => isIssuedRecognitionExtractionSource(source) && source.frame.requestId === plan.requestId &&
    source.frame.sourceDigest === plan.sourceDigest && source.frame.basisDigest === plan.basisDigest;
  if (!issuer?.owns(source) || !live() || plan.bindings.length !== 1 || plan.plan.steps.length !== 2 || plan.nodes.length !== 2 ||
      plan.blocked.length || plan.pruned.length) return null;
  const [producer, consumer] = plan.plan.steps;
  const edge = plan.bindings[0]!;
  if (!producer || !consumer || !object(producer.inputs) || !object(consumer.inputs) ||
      edge.producer !== producer.id || edge.consumer !== consumer.id || edge.output !== total || !same(edge.path, ['inputs', slot]) ||
      !same(edge.proof, { version: policy.edgeVersion, sourceDigest: plan.sourceDigest, basisDigest: plan.basisDigest }) ||
      !same(plan.visibleRoots, [consumer.id]) || !same(plan.plan.outputs, [{ ref: consumer.id, output: recognitionResultKey }]) ||
      !same(consumer.inputs[slot], { ref: producer.id, output: total }) ||
      Object.keys(consumer.inputs).length !== 1+policy.terms.length ||
      !policy.terms.every(k => Object.hasOwn(consumer.inputs as JsonObject,k)&&typeof (consumer.inputs as JsonObject)[k]==='string') ||
      Object.keys(producer.inputs).length !== 2 || producer.inputs['analysis.metric'] !== 'expenses' ||
      plan.nodes.find(n => n.id === consumer.id)?.variant !== variant || plan.nodes.some(n => n.proof !== 'true')) return null;
  const interval = dateRange(producer.inputs);
  if (!interval) return null;
  let destination: RecognitionExecution;
  try {
    const upstream = recognitionStepDescriptor(plan, producer);
    destination = recognitionStepDescriptor(plan, consumer);
    if (upstream.key !== ledgerKey || upstream.owner !== 'ledger' ||
        destination.key !== policy.key || destination.owner !== policy.mode || destination.adapter !== 'calculator') return null;
  } catch (error) {
    if (error instanceof TypeError && error.message === 'ANALYZER_GRAPH_UNSEALED_PLAN') return null;
    throw error;
  }
  const admitted = new WeakSet<Reference>(), used = new WeakSet<Reference>();
  const matches = (binding: RecognitionBinding, d: RecognitionExecution, sealed: SealedRecognitionPlan) =>
    live() && sealed === plan && d === destination && same(binding, edge);
  const checkedMinor=(r:Reference,budget:RecognitionWorkBudget)=>
    verifiedRecognitionExactExpenseOperand(source,ledger,plan,edge,r,budget,mode);
  const refused = () => { throw new TypeError('ANALYZER_EXPENSE_LOAN_REFERENCE_UNPROVED'); };
  const ports: Slice = {
    async verifyResultBinding(binding, r, d, sealed, budget) {
      if (!matches(binding, d, sealed) || checkedMinor(r, budget) === null) return false;
      admitted.add(r);
      return true;
    },
    async materialize(binding, r, d, sealed, budget) {
      if (!matches(binding, d, sealed) || !admitted.has(r) || used.has(r)) return refused();
      const value = checkedMinor(r, budget);
      if (value === null) return refused();
      const receiptDigest = recognitionDigest(r);
      if (!await issuer.currentLineage(plan, r, budget) || !matches(binding, d, sealed) || used.has(r) ||
          receiptDigest !== recognitionDigest(r)) return refused();
      used.add(r);
      return { value, basisDigest: plan.basisDigest, receiptDigest };
    },
    async validateMaterialized(step, d, links, sealed, budget) {
      const link = links.length === 1 ? links[0] : undefined;
      if (!link || !matches(link.binding, d, sealed) || !used.has(link.receipt)) return false;
      const value = checkedMinor(link.receipt, budget);
      return value !== null && same(step, { ...consumer, inputs: { ...consumer.inputs as JsonObject, [slot]: value } });
    },
    async readAncestry(r, budget) {
      if (!live() || !used.has(r) || checkedMinor(r, budget) === null) return null;
      const sourceReceiptDigest = recognitionDigest(r);
      const ancestry = await issuer.currentLineage(plan, r, budget);
      if (!ancestry || !live() || sourceReceiptDigest !== recognitionDigest(r)) return null;
      // Metadata only; C10 must still verify the consumer's independently
      // issued native receipt, then bind these dependencies at publication.
      return Object.freeze({ producer: edge.producer, consumer: edge.consumer, basisDigest: plan.basisDigest,
        planDigest: plan.planDigest, sourceReceiptDigest, manifestDigest: ancestry.manifestDigest, contributorDigest:ancestry.contributorDigest, transactions: ancestry.transactions, statements: ancestry.statements,
        ledgerWindow: Object.freeze({ from: interval.from, through: interval.through }) });
    },
  };
  return Object.freeze(ports);
}
