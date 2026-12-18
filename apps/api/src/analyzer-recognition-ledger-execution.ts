import { isDeepStrictEqual } from 'node:util';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import { assessStatementCoverage, maxStatementCoverageDays } from '../../../packages/finance-core/src/statement-coverage.ts';
import { calculateAnalyzerQuery } from './analyzer.ts';
import type { NextRecognitionStoreContext } from './analyzer-next-store.ts';
import { recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import type { SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import { freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';
import { readStatementCoverage } from './import-statement-coverage.ts';
import { operationsDataset } from './operations.ts';

type Receipt = Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Ports = Pick<RecognitionPlanPorts, 'invoke' | 'verifyResult' | 'verifyOutput' | 'verifyIndependentOutput'> & {
  // For the server-side finalizer after successful staging only; never goes on the wire.
  readVerifiedDependencies(plan: SealedRecognitionPlan): Promise<readonly string[] | null>;
};
type Context = Pick<NextRecognitionStoreContext, 'basis' | 'within' | 'readRecognitionExtraction'>;
const sumKey = recognitionExecutionKey({ action: 'compute', subject: 'report', operation: 'sum' });
const allowedInput = new Set(['analysis.metric', 'analysis.statistic', 'analysis.grouping', 'analysis.comparison', 'rows']);
const totalKey = 'report.total';
const integer = /^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u;
const object = (x: JsonValue | undefined): x is JsonObject => x !== undefined && x !== null && typeof x === 'object' && !Array.isArray(x);

function queryFor(input: JsonObject, inherited: boolean) {
  const metric = input['analysis.metric'], row = input.rows;
  if (inherited || (metric !== 'income' && metric !== 'expenses') ||
      Object.keys(input).some(key => !allowedInput.has(key)) ||
      (Object.hasOwn(input, 'analysis.statistic') && input['analysis.statistic'] !== 'sum') ||
      (Object.hasOwn(input, 'analysis.grouping') && input['analysis.grouping'] !== 'none') ||
      (Object.hasOwn(input, 'analysis.comparison') && input['analysis.comparison'] !== 'none') ||
      !object(row) || Object.keys(row).length !== 3 || row.field !== 'period' || row.op !== 'eq' || !object(row.value) ||
      Object.keys(row.value).length !== 2) return null;
  const { start, end } = row.value;
  if (typeof start !== 'string' || typeof end !== 'string' || start < '0001-01-01' || end <= start) return null;
  try {
    dateFact({ precision: 'day', date: start });
    dateFact({ precision: 'day', date: end });
  } catch { return null; }
  // Stage 9 uses a half-open local calendar interval. The legacy shared
  // reader expects a closed range; convert in UTC only as civil-date arithmetic.
  const dayMs = 86_400_000, endMs = Date.parse(end);
  if ((endMs - Date.parse(start)) / dayMs > maxStatementCoverageDays) return null;
  const range = { from: start, through: new Date(endMs - dayMs).toISOString().slice(0, 10) };
  return { range, query: readCapability.parse({ name: 'query_finances', metric, grouping: 'none', comparison: 'none', filter: range }),
    period: { start, end } };
}

/** A local ledger leaf for a claimed recognition turn. Access, cancellation,
 * epoch, revisions, locks and request lease are owned by the existing guarded
 * store transaction, never granted by a Plan digest or by model output. */
export function recognitionLedgerExecutionPorts(context: Context): Ports {
  const { within, basis, readRecognitionExtraction } = context;
  const basisDigest = recognitionDigest(basis);
  const { ownerId, generation, dataRevision, accessRevision, timezone, asOf } = basis;
  if (typeof ownerId !== 'string' || typeof generation !== 'string' || typeof dataRevision !== 'string' ||
      typeof accessRevision !== 'string' || typeof timezone !== 'string' || typeof asOf !== 'string' ||
      !Number.isFinite(Date.parse(asOf))) throw new TypeError('ANALYZER_LEDGER_CONTEXT_MISMATCH');
  const now = new Date(asOf);
  // Only initial globals are supported. The mutable environment does not
  // certify filters, original text, or request ownership.
  const inherited = basis.globalRevision !== 0;
  const issued = new WeakMap<SealedRecognitionPlan, Map<string, { inputDigest: string; receipt: Receipt; dependencyIds: readonly string[] }>>();
  const checked = new WeakMap<Receipt, SealedRecognitionPlan>();
  const verified = new WeakMap<SealedRecognitionPlan, Map<string, readonly string[]>>();
  return {
    async readVerifiedDependencies(plan) {
      const byStep = verified.get(plan);
      if (!byStep) return null;
      return within(async () => Object.freeze([...new Set([...byStep.values()].flat())].sort()));
    },
    async invoke(step, execution, sources, plan, budget) {
      const sealedStep = plan.plan.steps.find(candidate => candidate.id === step.id);
      if (!sealedStep || recognitionStepDescriptor(plan, sealedStep) !== execution || !isDeepStrictEqual(step, sealedStep) ||
          execution.key !== sumKey ||
          step.operation !== sumKey || step.action !== 'compute' || plan.basisDigest !== basisDigest ||
          !object(step.inputs)) throw new TypeError('ANALYZER_LEDGER_EXECUTION_MISMATCH');
      const extracted = await readRecognitionExtraction(budget);
      if (extracted.status !== 'issued' || !isIssuedRecognitionExtractionSource(extracted.source) ||
          extracted.source.frame.requestId !== plan.requestId || extracted.source.frame.sourceDigest !== plan.sourceDigest ||
          extracted.source.frame.basisDigest !== plan.basisDigest) throw new TypeError('ANALYZER_LEDGER_SOURCE_MISMATCH');
      const stepId = String(step.id);
      const selected = new Set([...plan.plan.outputs.filter(row => row.ref === stepId).map(row => row.output),
        ...plan.bindings.filter(row => row.producer === stepId).map(row => row.output)]);
      const inputDigest = recognitionDigest(step);
      const emit = (status: Receipt['status'], outputs: Receipt['outputs'], dependencyIds: readonly string[] = []) => {
        const receipt = freezeRecognitionValue({ stepId, executionKey: execution.key, basisDigest, status, outputs });
        if (!issued.has(plan)) issued.set(plan, new Map());
        issued.get(plan)!.set(stepId, { inputDigest, receipt, dependencyIds });
        return receipt;
      };
      const unavailable = (reason: string) => emit('unavailable',
        Object.fromEntries([...selected].map(key => [key, { quality: 'unavailable', reason }])));
      const entry = queryFor(step.inputs, inherited);
      if (!entry || sources.length || [...selected].some(key => key !== totalKey && key !== recognitionResultKey)) {
        return unavailable('ledger_scope_not_supported');
      }
      const { query, period, range } = entry;
      return within(async db => {
        budget.tick();
        if (!isIssuedRecognitionExtractionSource(extracted.source)) throw new TypeError('ANALYZER_LEDGER_SOURCE_MISMATCH');
        const dataset = await operationsDataset(db, ownerId);
        budget.tick(dataset.operations.length + dataset.state.accounts.length + 1);
        if (dataset.state.generation !== generation || dataset.state.revision !== dataRevision) {
          throw new TypeError('ANALYZER_LEDGER_STALE_DATA');
        }
        const { answer, dependencyIds } = await calculateAnalyzerQuery(db, ownerId, query, now,
          { mode: 'deterministic', periodFromQuestion: true, followUp: false, timezone }, dataset);
        const value = answer.result?.totals[query.metric];
        if (answer.generation !== generation || answer.revision !== dataRevision ||
            typeof value !== 'string' || !integer.test(value) || readCapability.factUnit(query.metric) !== 'minor_rub') {
          throw new TypeError('ANALYZER_LEDGER_OUTPUT_INVALID');
        }
        budget.tick(dependencyIds.length + 1);
        const coverage = assessStatementCoverage(await readStatementCoverage(db, ownerId, dataset, range), range);
        budget.tick();
        const exact = coverage.status === 'reconciled';
        if (!exact && value === '0') return unavailable('ledger_unverified_zero');
        const quality = exact ? 'exact' : 'partial';
        const provenance = { basisDigest, planDigest: plan.planDigest, registryHash: plan.registryHash, stepId,
          owner: execution.owner, inputDigest, queryDigest: recognitionDigest(query), dataRevision, accessRevision,
          source: 'workspace_ledger', scope: 'known_workspace_accounts', flow: 'period_total', unit: 'RUB',
          encoding: 'minor_integer_string', metric: query.metric, period, coverage,
          dependencyDigest: recognitionDigest([...dependencyIds].sort()) };
        return emit(exact ? 'ok' : 'partial', Object.fromEntries([...selected].map(key => [key, key === totalKey ?
          { quality, value, type: 'money', role: 'money', referenceEligible: exact, provenance } :
          { quality, value: { metric: query.metric, totalMinor: value, period, coverage,
            scope: 'known_workspace_accounts' }, type: 'display_result', role: 'display', referenceEligible: false, provenance }])),
          Object.freeze([...dependencyIds]));
      });
    },
    async verifyResult(result, step, execution, plan) {
      const record = issued.get(plan)?.get(String(step.id));
      if (!record || record.inputDigest !== recognitionDigest(step) || result.executionKey !== execution.key ||
          !isDeepStrictEqual(record.receipt, result)) return false;
      checked.set(result, plan);
      return true;
    },
    async verifyOutput(fact, descriptor, result, execution, plan) {
      const valid = checked.get(result) === plan && result.outputs[descriptor.key] === fact && fact.provenance.owner === execution.owner &&
        fact.provenance.basisDigest === basisDigest && fact.referenceEligible === (descriptor.key === totalKey && fact.quality === 'exact') &&
        (descriptor.key === totalKey ? descriptor.type === 'quantity_from_metric' && fact.type === 'money' && fact.role === 'money' :
          descriptor.key === recognitionResultKey && fact.type === 'display_result' && fact.role === 'display');
      if (valid) {
        const record = issued.get(plan)?.get(result.stepId);
        if (!record) return false;
        if (!verified.has(plan)) verified.set(plan, new Map());
        verified.get(plan)!.set(result.stepId, record.dependencyIds);
      }
      return valid;
    },
    verifyIndependentOutput: async () => false,
  };
}
