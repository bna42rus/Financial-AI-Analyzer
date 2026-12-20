import { isDeepStrictEqual } from 'node:util';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import type { AnalysisResult } from '../../../packages/analyzer/src/analysis.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import type { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';
import { isRecognitionLedgerBank, isRecognitionLedgerSumMetric } from './analyzer-recognition-read-contract.ts';

type Execution = Awaited<ReturnType<typeof executeRecognitionPlan>>;
type Output = Execution['outputs'][number]['outputs'][number];
type Metadata = Required<Pick<Answer, 'query' | 'analysis'>>;
const msPerDay = 86400000;
const minor = /^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u;
const object = (v: JsonValue | undefined): v is JsonObject => !!v && typeof v === 'object' && !Array.isArray(v);
const money = (v: JsonValue | undefined): v is string => typeof v === 'string' && minor.test(v);

/** A display projection from an already verified current or authenticated
 * saved total receipt. It neither owns a query capability nor reads anything.
 * Legacy paths are wire compatibility only; no widget, ref or action is issued. */
export function recognitionLedgerTotalMetadata(output: Output): Metadata | null {
  const fact = output.fact;
  if (output.key !== 'report.total' || fact.quality === 'unavailable' || fact.type !== 'money' ||
      fact.role !== 'money' || !money(fact.value)) return null;
  const { owner, scope, source, flow, unit, encoding, metric, period, queryDigest, totalAnalysis, bankId } = fact.provenance;
  if (owner !== 'ledger' || scope !== 'known_workspace_accounts' || source !== 'workspace_ledger' ||
      flow !== 'period_total' || unit !== 'RUB' || encoding !== 'minor_integer_string' ||
      !isRecognitionLedgerSumMetric(metric) || !object(period) ||
      typeof period.start !== 'string' || typeof period.end !== 'string' || period.start >= period.end ||
      !object(totalAnalysis)||bankId!==undefined&&!isRecognitionLedgerBank(bankId)) return null;
  const { statistic, unit: analysisUnit, sum, count } = totalAnalysis;
  if (statistic !== 'sum' || analysisUnit !== 'money' || sum !== fact.value ||
      typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || Object.keys(totalAnalysis).length !== 4) return null;
  try {
    dateFact({ precision:'day', date:period.start });
    dateFact({ precision:'day', date:period.end });
    const through = new Date(Date.parse(period.end) - msPerDay).toISOString().slice(0, 10);
    const query = readCapability.parse({ name:'query_finances', metric, grouping:'none', comparison:'none',
      filter:{ from:period.start, through, ...(bankId?{bankId}:{}) } });
    if (recognitionDigest(query) !== queryDigest) return null;
    const analysis: AnalysisResult = { version:'cashneuro-analysis/1', statistic, unit:analysisUnit, value:sum, sum, count,
      // Actual count is the count of observed rows only. Other statistics were
      // not requested/certified by this node and do not enter its display.
      mean:null, median:null, minimum:null, maximum:null,
      notes: fact.quality === 'partial' ? ['Полнота выписок не подтверждена; учтены только известные операции.'] : [] };
    return { query, analysis };
  } catch {
    return null;
  }
}

/** Historical display exception for the exact detachable compatibility
 * metadata of a single authenticated C04 sum, never any structured report. */
export function matchesRecognitionLedgerTotalMetadata(answer: Answer, execution: Execution | null | undefined): boolean {
  if (execution?.status !== 'ok' || execution.outputs.length !== 1) return false;
  const root = execution.outputs[0];
  const output = root?.outputs.length === 1 && root.outputs[0];
  if (!output || root.status !== 'ok' || output.fact.quality !== 'exact') return false;
  const metadata = recognitionLedgerTotalMetadata(output);
  return !!metadata && isDeepStrictEqual(answer.query, metadata.query) && isDeepStrictEqual(answer.analysis, metadata.analysis);
}
