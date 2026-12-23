import {hasRecognitionDailyComparison,recognitionDailyComparisonAnswer} from './analyzer-recognition-ledger-daily-comparison.ts';
import {ledgerRefreshRoot,recognitionLedgerRefreshAnswer} from './analyzer-recognition-ledger-refresh.ts';
import {isRecognitionCertifiedCivilComparisonExecution,recognitionCertifiedCivilComparisonAnswer} from './analyzer-recognition-matched-month.ts';
import {isQuarterCoverageExecution,quarterCoverageAnswer} from './analyzer-recognition-quarter-coverage.ts';
import {hasRecognitionWeekpart,recognitionWeekpartAnswer} from './analyzer-recognition-weekpart.ts';
import {hasRecognitionJointPurchasePeriod,recognitionJointPurchasePeriodAnswer} from './analyzer-recognition-joint-purchases.ts';
import {hasRecognitionSharedLedgerPeriod,recognitionSharedLedgerPeriodAnswer} from './analyzer-recognition-shared-ledger-period.ts';
import {recognitionPhysicalFlowMetadata} from './analyzer-recognition-physical-flow.ts';
import { isDeepStrictEqual } from 'node:util';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import type { CalculatorResult } from '../../../packages/analyzer/src/calculators.ts';
import type { recognitionNativeCalculator, recognitionSavingsScheduleFixtureCapability, recognitionSectionFormulaCapability } from './analyzer-recognition-native-calculators.ts';
import type { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { recognitionLedgerCategoryMetadata } from './analyzer-recognition-ledger-category.ts';
import { recognitionLedgerDailyMetadata } from './analyzer-recognition-ledger-daily.ts';
import {recognitionPurchaseStatisticMetadata} from './analyzer-recognition-purchase-statistics.ts';
import { recognitionLedgerTotalMetadata } from './analyzer-recognition-ledger-display.ts';

type NativePresentation = NonNullable<ReturnType<typeof recognitionNativeCalculator>> |
  ReturnType<typeof recognitionSavingsScheduleFixtureCapability> | ReturnType<typeof recognitionSectionFormulaCapability>;

/** A public Answer projects an already verified native result. The native
 * renderer checks both kinds and stays unchanged; only the cash Answer
 * labels the entered source. Persist this projection verbatim for replay. */
export function recognitionNativePublicText(native: Pick<NativePresentation,'owner'|'render'>, result: CalculatorResult): string {
  const rendered = native.render(result);
  return native.owner === 'cash_schedule'
    ? 'По введённому плану. '+rendered+' Реальные счета и сохранённые платежи не использованы.'
    : rendered;
}

type Execution = Awaited<ReturnType<typeof executeRecognitionPlan>>;
type Output = Execution['outputs'][number]['outputs'][number];
type Metadata = Required<Pick<Answer, 'query' | 'analysis'>> & Pick<Answer,'categoryGroups'|'merchantGroups'|'purchaseExtrema'>;
type MetadataAdapter = (output: Output) => Metadata | null;

// Only register display adapters with an exact owner/op-independent proof
// decoder. This table is server code, never candidate/provider registration.
const compatibility = new Map<string, readonly MetadataAdapter[]>([
  ['report.total', [recognitionLedgerTotalMetadata]],
  [recognitionResultKey, [recognitionPhysicalFlowMetadata,recognitionPurchaseStatisticMetadata,recognitionLedgerDailyMetadata, output=>{
    const value=recognitionLedgerCategoryMetadata(output);
    return value?{query:value.query,analysis:value.analysis,categoryGroups:value.display}:null;
  },output=>{const m=recognitionLedgerCategoryMetadata(output,'merchant');return m?{query:m.query,analysis:m.analysis,merchantGroups:m.display}:null;}]],
]);

/** Requires an already authenticated/staged execution. Recognition must never
 * issue a widget, legacy result, or mutation proposal. Any legacy-shaped
 * query/analysis is simply an exact projection of its one verified fact. */
export function verifiesRecognitionDisplayMetadata(answer: Answer, execution: Execution | null): boolean {
  if (answer.proposal !== undefined || answer.widget !== undefined || answer.result !== undefined) return false;
  if(execution?.outputs.some(root=>root.id===ledgerRefreshRoot)){
    const expected=recognitionLedgerRefreshAnswer(execution);
    return !!expected&&isDeepStrictEqual(answer,expected);
  }
  if(isRecognitionCertifiedCivilComparisonExecution(execution)){
    const expected=recognitionCertifiedCivilComparisonAnswer(execution);
    return !!expected&&isDeepStrictEqual(answer,expected);
  }
  if(isQuarterCoverageExecution(execution)){
    const expected=quarterCoverageAnswer(execution);
    return !!expected&&isDeepStrictEqual(answer,expected);
  }
  if(hasRecognitionWeekpart(execution)){
    const expected=recognitionWeekpartAnswer(execution);
    return !!expected&&isDeepStrictEqual(answer,expected);
  }
  if(hasRecognitionDailyComparison(execution)){
    const expected=recognitionDailyComparisonAnswer(execution);
    return !!expected&&isDeepStrictEqual(answer,expected);
  }
  if(hasRecognitionJointPurchasePeriod(execution)){
    const expected=recognitionJointPurchasePeriodAnswer(execution);
    return !!expected&&isDeepStrictEqual(answer,expected);
  }
  if(hasRecognitionSharedLedgerPeriod(execution)){
    const expected=recognitionSharedLedgerPeriodAnswer(execution);
    return !!expected&&isDeepStrictEqual(answer,expected);
  }

  // Report/1 is bounded and not recursively executable. Even a future
  // renderer must not pass a legacy drill-down or context through a section.
  const sections = answer.report?.sections;
  if (answer.report && (!Array.isArray(sections) || sections.length < 1 || sections.length > 5 ||
      sections.some(section => !section || section.answer && (
        section.answer.query !== undefined || section.answer.analysis !== undefined || section.answer.categoryGroups !== undefined || section.answer.merchantGroups !== undefined || section.answer.purchaseExtrema !== undefined ||
        section.answer.widget !== undefined || section.answer.result !== undefined ||
        section.answer.proposal !== undefined || section.answer.report !== undefined
      )))) return false;
  if (answer.query === undefined && answer.analysis === undefined && answer.categoryGroups === undefined && answer.merchantGroups === undefined && answer.purchaseExtrema === undefined) return true;
  if (!execution || (execution.status !== 'ok' && execution.status !== 'partial') || execution.outputs.length !== 1) return false;
  const root = execution.outputs[0];
  const output = root?.outputs.length === 1 && root.outputs[0];
  if (!output || root.status !== execution.status ||
      output.fact.quality !== (execution.status === 'ok' ? 'exact' : 'partial')) return false;
  const matching=(compatibility.get(output.key)??[]).flatMap(adapter=>adapter(output)??[]);
  const expected=matching.length===1?matching[0]:null;
  return !!expected && isDeepStrictEqual(answer.query, expected.query) &&
    isDeepStrictEqual(answer.analysis, expected.analysis) && isDeepStrictEqual(answer.categoryGroups, expected.categoryGroups) && isDeepStrictEqual(answer.merchantGroups,expected.merchantGroups) && isDeepStrictEqual(answer.purchaseExtrema,expected.purchaseExtrema);
}
