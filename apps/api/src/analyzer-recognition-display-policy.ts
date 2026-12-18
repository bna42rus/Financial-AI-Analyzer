import { isDeepStrictEqual } from 'node:util';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import type { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { recognitionLedgerDailyMetadata } from './analyzer-recognition-ledger-daily.ts';
import { recognitionLedgerTotalMetadata } from './analyzer-recognition-ledger-display.ts';

type Execution = Awaited<ReturnType<typeof executeRecognitionPlan>>;
type Output = Execution['outputs'][number]['outputs'][number];
type Metadata = Required<Pick<Answer, 'query' | 'analysis'>>;
type MetadataAdapter = (output: Output) => Metadata | null;

// Only register display adapters with an exact owner/op-independent proof
// decoder. This table is server code, never candidate/provider registration.
const compatibility = new Map<string, MetadataAdapter>([
  ['report.total', recognitionLedgerTotalMetadata],
  [recognitionResultKey, recognitionLedgerDailyMetadata],
]);

/** Requires an already authenticated/staged execution. Recognition must never
 * issue a widget, legacy result, or mutation proposal. Any legacy-shaped
 * query/analysis is simply an exact projection of its one verified fact. */
export function verifiesRecognitionDisplayMetadata(answer: Answer, execution: Execution | null): boolean {
  if (answer.proposal !== undefined || answer.widget !== undefined || answer.result !== undefined) return false;
  // Report/1 is bounded and not recursively executable. Even a future
  // renderer must not pass a legacy drill-down or context through a section.
  const sections = answer.report?.sections;
  if (answer.report && (!Array.isArray(sections) || sections.length < 1 || sections.length > 5 ||
      sections.some(section => !section || section.answer && (
        section.answer.query !== undefined || section.answer.analysis !== undefined ||
        section.answer.widget !== undefined || section.answer.result !== undefined ||
        section.answer.proposal !== undefined || section.answer.report !== undefined
      )))) return false;
  if (answer.query === undefined && answer.analysis === undefined) return true;
  if (!execution || (execution.status !== 'ok' && execution.status !== 'partial') || execution.outputs.length !== 1) return false;
  const root = execution.outputs[0];
  const output = root?.outputs.length === 1 && root.outputs[0];
  if (!output || root.status !== execution.status ||
      output.fact.quality !== (execution.status === 'ok' ? 'exact' : 'partial')) return false;
  const expected = compatibility.get(output.key)?.(output);
  return !!expected && isDeepStrictEqual(answer.query, expected.query) &&
    isDeepStrictEqual(answer.analysis, expected.analysis);
}
