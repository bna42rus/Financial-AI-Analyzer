import {isIssuedRecognitionWeekpart,recognitionWeekpartLocator,recognitionWeekpartQuery,weekpartAnswerWitness,weekpartEmpty,type RecognitionWeekpartLeaf} from './analyzer-recognition-weekpart.ts';
import {jointEligiblePurchaseUniverse} from './analyzer-recognition-joint-purchases.ts';
import {isSharedLedgerPeriodStep} from './analyzer-recognition-shared-ledger-period.ts';
import {isIssuedRecognitionPhysicalFlow,observeRecognitionPhysicalFlow,physicalFlowLocator,recognitionPhysicalFlowQuery,type PhysicalFlowProof} from './analyzer-recognition-physical-flow.ts';
import {projectPurchaseExtrema} from './analyzer-recognition-purchase-extrema.ts';
import {isPurchaseExtreme,isExtraStatExecution,isPurchaseStatCount,isJointPurchaseCountMean,isPurchaseWindowComparisonStat,purchaseStatisticsAnswerData,purchaseStatisticsQuery,purchaseStatsLocator,isIssuedPurchaseStat,type PurchaseStatProof} from './analyzer-recognition-purchase-statistics.ts';
import type { ObservePurchaseStatistic,ObserveMetricContributors, ObservePurchaseContributors, PurchaseMetricRow } from '../../../packages/analyzer/src/analysis.ts';
import { metricContributorDigest } from './analyzer-recognition-metric-selection.ts';
import type { RecognitionMetricSelection } from './analyzer-recognition-metric-selection.ts';
import type { ExpenseCategoryObservationGrant } from './analyzer-recognition-expense-category-publication.ts';
import type { PurchaseAmountGrant } from './analyzer-recognition-purchase-amount-execution.ts';
import { isDeepStrictEqual } from 'node:util';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import { dateFact, operationDay } from '../../../packages/finance-core/src/model.ts';
import { assessStatementCoverage, maxStatementCoverageDays } from '../../../packages/finance-core/src/statement-coverage.ts';
import type { DayRange } from '../../../packages/finance-core/src/statement-coverage.ts';
import { calculateAnalyzerQuery } from './analyzer.ts';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-next-store.ts';
import type { NextRecognitionStoreContext } from './analyzer-next-store.ts';
import { recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { compareCompleteRecognitionCategoryPartitions } from './analyzer-recognition-category-comparison-evidence.ts';
import { createOperationSelector } from '../../../packages/finance-core/src/operations.ts';
import type { RecognitionCategoryIdentityRow } from './analyzer-recognition-ledger-category.ts';
import { recognitionMerchantCaptionCoverage,merchantLedgerDisplayLocator,categoryLedgerDisplayLocator,categoryLedgerGrouping,categoryRecognitionQuery,verifiedCategoryLedgerDisplay } from './analyzer-recognition-ledger-category.ts';
import { dailyLedgerDisplayLocator, dailyLedgerExecutionKey, dailyRecognitionQuery,
  proveRecognitionDailyCalendarDays, verifiedDailyMeanDisplay } from './analyzer-recognition-ledger-daily.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { recognitionExpenseLoanContributorDigest } from './analyzer-recognition-expense-loan-lineage.ts';
import { isRecognitionLedgerBank, isRecognitionLedgerSumMetric, readRecognitionLedgerRows } from './analyzer-recognition-read-contract.ts';
import { recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import type { SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import { freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';
import { readStatementCoverageWithLineage } from './import-statement-coverage.ts';
import { operationsDataset } from './operations.ts';

type RootLineage = Readonly<{ transactions:readonly string[]; statements:readonly string[]; selection?:RecognitionMetricSelection }>;

/** The grouped receipt's provenance seals transaction membership, not the
 * native order in which the operation selector visited those rows. This is
 * only the private category evidence codec; no source or permission is
 * established by the digest itself. */
export function recognitionExactCategoryTransactionDigest(ids:readonly string[]):string|null {
  return new Set(ids).size===ids.length?recognitionDigest([...ids].sort()):null;
}

type Receipt = Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Reference = Parameters<RecognitionPlanPorts['verifyResultBinding']>[1];
type ExactCategoryPartition=Readonly<{window:DayRange;metric:'expenses';totalMinor:string;rows:readonly RecognitionCategoryIdentityRow[];
  manifestDigest:string;contributorDigest:string;transactionsDigest:string;statementFilesDigest:string}>;
type CategoryComparisonRootPin=Readonly<{rootId:string;window:DayRange;manifestDigest:string;contributorDigest:string;
 transactionsDigest:string;statementFilesDigest:string}>;
export type RecognitionExactExpenseCategoryComparisonEvidence=Readonly<{
 comparison:NonNullable<ReturnType<typeof compareCompleteRecognitionCategoryPartitions>>;
 planDigest:string;roots:readonly [CategoryComparisonRootPin,CategoryComparisonRootPin];
 transactions:readonly string[];statementFiles:readonly string[];
}>;
type Ports = Pick<RecognitionPlanPorts, 'invoke' | 'verifyResult' | 'verifyOutput' | 'verifyIndependentOutput'> & {
  // For the server-side finalizer after successful staging only; never goes on the wire.
  readVerifiedRootLineages(plan: SealedRecognitionPlan, ids: readonly string[]): Promise<ReadonlyMap<string, RootLineage> | null>;
  readVerifiedDependencies(plan: SealedRecognitionPlan): Promise<readonly string[] | null>;
  readVerifiedStatementDependencies(plan: SealedRecognitionPlan): Promise<readonly string[] | null>;
  /** Nonactive comparison evidence. No active runtime supplies the private observation option. */
  readVerifiedExactCategoryComparison(plan:SealedRecognitionPlan,budget:RecognitionWorkBudget):
    Promise<ReturnType<typeof compareCompleteRecognitionCategoryPartitions>>;
  /** Same exact pair as the detached diagnostic, plus closed ordered pins for
   * the protected writer. Never returns private category keys to C10. */
  readVerifiedExactExpenseCategoryComparison(plan:SealedRecognitionPlan,budget:RecognitionWorkBudget):
    Promise<RecognitionExactExpenseCategoryComparisonEvidence|null>;
  /** Private source evidence, never a new Plan capability, Reference, or public DTO. */
  readVerifiedExactExpenseCategoryPartition(plan:SealedRecognitionPlan,budget:RecognitionWorkBudget):Promise<ExactCategoryPartition|null>;

};
type Context = Pick<NextRecognitionStoreContext, 'basis' | 'within' | 'readRecognitionExtraction' | 'readExactLedgerCalendar'>;
const sumKey = recognitionExecutionKey({ action: 'compute', subject: 'report', operation: 'sum' });
const allowedInput = new Set(['analysis.metric', 'analysis.statistic', 'analysis.grouping', 'analysis.comparison', 'rows']);
const totalKey = 'report.total';
type ExactCalendar = NonNullable<Awaited<ReturnType<NonNullable<Context['readExactLedgerCalendar']>>>>;
type ExactReferenceEvidence = Readonly<ExactCalendar & { contributorDigest: string }>;
type ExactLineage = Readonly<Pick<RootLineage, 'transactions' | 'statements'> & { manifestDigest: string; contributorDigest: string }>;
type ExactReferenceIssuer = Readonly<{
  owns(source: RecognitionExtractionSource): boolean;
  matches(plan: SealedRecognitionPlan, reference: Reference): boolean;
  currentLineage(plan: SealedRecognitionPlan, reference: Reference, budget: RecognitionWorkBudget): Promise<ExactLineage | null>;
}>;
const exactReferenceIssuers = new WeakMap<Ports, ExactReferenceIssuer>();

/** This is an identity lookup, not a way to issue authority. An object with
 * identical methods or a reconstructed result is not an issuer. */
export function recognitionExactLedgerReferenceIssuer(ports: Ports): ExactReferenceIssuer | null {
  return exactReferenceIssuers.get(ports) ?? null;
}

/** Same originally certified authority, not another valid-looking set of
 * statements for the interval. Always call the verifier anew for each use.
 * The caller must supply the actual current locked source reader. */
export async function reconfirmRecognitionLedgerReferenceEvidence(
  expected: ExactReferenceEvidence, read: () => Promise<ExactReferenceEvidence | null>,
): Promise<boolean> {
  const current = await read();
  return !!current && current.assessment.status === 'reconciled' && current.manifest.fileIds.length > 0 &&
    isDeepStrictEqual(expected, current);
}

const integer = /^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u;
const object = (x: JsonValue | undefined): x is JsonObject => x !== undefined && x !== null && typeof x === 'object' && !Array.isArray(x);

function queryFor(input: JsonObject, inherited: boolean) {
  const metric=input['analysis.metric'],rows=readRecognitionLedgerRows(input.rows);
  if (inherited || !isRecognitionLedgerSumMetric(metric) ||
      Object.keys(input).some(key => !allowedInput.has(key)) ||
      (Object.hasOwn(input, 'analysis.statistic') && input['analysis.statistic'] !== 'sum') ||
      (Object.hasOwn(input, 'analysis.grouping') && input['analysis.grouping'] !== 'none') ||
      (Object.hasOwn(input, 'analysis.comparison') && input['analysis.comparison'] !== 'none') ||
      !rows) return null;
  const civil=ledgerWindow(rows.period.start,rows.period.end);
  return civil && {...civil,query:readCapability.parse({name:'query_finances',metric,grouping:'none',comparison:'none',
    filter:{...civil.range,...(rows.bank?{bankId:rows.bank}:{})}})};
}
function ledgerWindow(start:unknown,end:unknown){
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
  return {range,period:{start,end}};
}

/** A local ledger leaf for a claimed recognition turn. Access, cancellation,
 * epoch, revisions, locks and request lease are owned by the existing guarded
 * store transaction, never granted by a Plan digest or by model output. */
export type ApplicationBreakdownObservation=Extract<Awaited<ReturnType<typeof import('./analyzer-recognition-expense-category-read.ts').readRecognitionExpenseCategory>>,{status:'observed'}>;
export function recognitionLedgerExecutionPorts(context: Context, observeMetricSelection = false, certifyExactReferences: RecognitionExtractionSource | false = false,
  purchaseGrant?:()=>PurchaseAmountGrant|null,expenseCategoryGrant?:ExpenseCategoryObservationGrant,statGrant?:(stepId:string)=>PurchaseStatProof|null,physicalGrant?:()=>PhysicalFlowProof|null,weekpartGrant?:(stepId:string)=>RecognitionWeekpartLeaf|null,
  observeExactCategoryComparison?:RecognitionExtractionSource,observeApplicationBreakdown?:(o:ApplicationBreakdownObservation)=>void): Ports {
  const { within, basis, readRecognitionExtraction, readExactLedgerCalendar } = context;
  const basisDigest = recognitionDigest(basis);
  const { ownerId, generation, dataRevision, accessRevision, timezone, asOf } = basis;
  if (typeof ownerId !== 'string' || typeof generation !== 'string' || typeof dataRevision !== 'string' ||
      typeof accessRevision !== 'string' || typeof timezone !== 'string' || typeof asOf !== 'string' ||
      !Number.isFinite(Date.parse(asOf))) throw new TypeError('ANALYZER_LEDGER_CONTEXT_MISMATCH');
  const now = new Date(asOf);
  // Keep the profile's Gregorian civil dates in the same fixed-width,
  // era-aware domain as the requested interval, even before year 1000.
  const civilFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, calendar: 'gregory', numberingSystem: 'latn',
    era: 'short', year: 'numeric', month: '2-digit', day: '2-digit' });
  const profileDay = (instant: Date) => {
    const parts = civilFormatter.formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(row => row.type === type)?.value ?? '';
    const era = part('era'), year = part('year'), month = part('month'), day = part('day');
    if (era !== 'AD' || !/^[1-9][0-9]{0,3}$/u.test(year) || !/^[0-9]{2}$/u.test(month) || !/^[0-9]{2}$/u.test(day)) return null;
    return year.padStart(4, '0') + '-' + month + '-' + day;
  };
  // Only a proved unfiltered basis can use the all-known-accounts recipe.
  const inherited = !recognitionHasUnfilteredLedgerScope(basis);
  const issued = new WeakMap<SealedRecognitionPlan, Map<string, { inputDigest: string; receipt: Receipt; dependencyIds: readonly string[]; statementFileIds: readonly string[]; selection?: RecognitionMetricSelection }>>();
  // The exact window is retained only for an explicitly enabled reference issuer.
  const referenceWindows = certifyExactReferences && readExactLedgerCalendar
    ? new WeakMap<Receipt, Readonly<{ range: DayRange; evidence: ExactReferenceEvidence }>>() : null;
  const exactChecked = referenceWindows ? new WeakMap<Receipt, Receipt>() : null;
  const exactLineage = referenceWindows ? new WeakMap<Receipt, RootLineage>() : null;
  const groupWitnesses=observeExactCategoryComparison&&readExactLedgerCalendar&&!certifyExactReferences&&!inherited?
    new WeakMap<Receipt,Readonly<{window:DayRange;certified:ExactCalendar;contributorDigest:string;metric:'income'|'expenses';
      totalMinor:string;rows:readonly RecognitionCategoryIdentityRow[]}>>():null;
  const exactInvocations=referenceWindows||groupWitnesses?new WeakMap<SealedRecognitionPlan,Set<string>>():null;
  const verifiedGroupReceipts=groupWitnesses?new WeakSet<Receipt>():null;

  const categoryPopulationDigest=(data:Awaited<ReturnType<typeof operationsDataset>>,range:DayRange,ids:readonly string[],work:RecognitionWorkBudget)=>{
    if(ids.length)return recognitionExpenseLoanContributorDigest(data,range,ids,work);
    // Exact empty is a proof of an empty scoped population, not a null
    // dependency list produced by refusal or a missing statement.
    work.tick(data.operations.length+1);
    return createOperationSelector(data.operations,data.state)(range).length?null:recognitionDigest([]);
  };
  const checked = new WeakMap<Receipt, SealedRecognitionPlan>();
  const verified = new WeakMap<SealedRecognitionPlan, Map<string, RootLineage>>();
  const ownsCategoryPlan=(plan:SealedRecognitionPlan,count:1|2)=>!!groupWitnesses&&!!observeExactCategoryComparison&&!!readExactLedgerCalendar&&
    isIssuedRecognitionExtractionSource(observeExactCategoryComparison)&&plan.basisDigest===basisDigest&&
    plan.requestId===observeExactCategoryComparison.frame.requestId&&plan.sourceDigest===observeExactCategoryComparison.frame.sourceDigest&&
    plan.plan.steps.length===count&&!plan.bindings.length&&!plan.blocked.length&&!plan.pruned.length&&
    plan.visibleRoots.length===count&&plan.plan.outputs.length===count;
  const readCategoryReceipt=(plan:SealedRecognitionPlan,id:string,i:number)=>{
    const record=issued.get(plan)?.get(id),witness=record&&groupWitnesses?.get(record.receipt);
    const fact=record?.receipt.outputs[recognitionResultKey],lineage=verified.get(plan)?.get(id),step=plan.plan.steps[i];
    const transactionsDigest=lineage&&recognitionExactCategoryTransactionDigest(lineage.transactions);
    return step?.id===id&&record&&witness&&verifiedGroupReceipts?.has(record.receipt)&&lineage&&fact?.quality==='exact'&&!fact.referenceEligible&&
      transactionsDigest&&fact.provenance.dependencyDigest===transactionsDigest&&
      isDeepStrictEqual(record.dependencyIds,lineage.transactions)&&isDeepStrictEqual(record.statementFileIds,lineage.statements)&&
      isDeepStrictEqual(plan.plan.outputs[i],{ref:id,output:recognitionResultKey})?{record,witness,lineage,transactionsDigest}:null;
  };
  const recheckCategoryReceipts=async(db:Parameters<NonNullable<Context['readExactLedgerCalendar']>>[0],plan:SealedRecognitionPlan,
    rows:readonly NonNullable<ReturnType<typeof readCategoryReceipt>>[],budget:RecognitionWorkBudget)=>{
    if(!readExactLedgerCalendar)return false;
    const current=await operationsDataset(db,ownerId);
    if(current.state.generation!==generation||current.state.revision!==dataRevision)return false;
    // As with the underlying window proof, the caller is still in the
    // authenticated workspace transaction. Digests do not authorize a file.
    const files=[...new Set(rows.flatMap(row=>row.lineage.statements))].sort();
    if(!files.length||files.length>1000*rows.length)return false;
    budget.tick(files.length);
    const liveFiles=await db.query(`SELECT f.id FROM finance.ingestion_file f JOIN finance.ingestion_batch b
      ON (b.user_id,b.id)=(f.user_id,f.batch_id)
      WHERE f.user_id=$1 AND f.id=ANY($2::uuid[]) AND b.generation=$3 AND NOT f.blocked AND f.cancelled_at IS NULL
      AND b.status IN ('completed','partial') ORDER BY f.id FOR SHARE OF f,b`,[ownerId,files,generation]);
    if(liveFiles.rowCount!==files.length)return false;
    for(const {record,witness,lineage} of rows){
      budget.tick();
      if(issued.get(plan)?.get(record.receipt.stepId)!==record||
        categoryPopulationDigest(current,witness.window,lineage.transactions,budget)!==witness.contributorDigest)return false;
      const declared=await readStatementCoverageWithLineage(db,ownerId,current,witness.window);
      const fresh=await readExactLedgerCalendar(db,witness.window,current,declared);
      if(!fresh||!isDeepStrictEqual(witness.certified,fresh))return false;
    }
    return true;
  };
  const readCurrentCategoryPair=async(plan:SealedRecognitionPlan,budget:RecognitionWorkBudget)=>{
    if(!ownsCategoryPlan(plan,2))return null;
    const [a,b]=plan.visibleRoots.map((id,i)=>readCategoryReceipt(plan,id,i));
    if(!a||!b||a.witness.metric!==b.witness.metric||
      !(a.witness.window.through<b.witness.window.from||b.witness.window.through<a.witness.window.from))return null;
    return within(async db=>{
      if(!await recheckCategoryReceipts(db,plan,[a,b],budget)||!ownsCategoryPlan(plan,2))return null;
      const comparison=compareCompleteRecognitionCategoryPartitions(a.witness,b.witness,budget);
      return comparison?{comparison,roots:[a,b] as const}:null;
    });
  };
  const ports: Ports = {
    async readVerifiedRootLineages(plan, ids) {
      // No new ledger read and only one current access/lease check for every
      // independently certified output, rather than one transaction per root.
      if (!ids.length || new Set(ids).size !== ids.length) return null;
      return within(async () => {
        const byStep = verified.get(plan);
        const selected = new Map<string, RootLineage>();
        for (const id of ids) {
          const row = byStep?.get(id);
          if (!row) return null; // never silently skip a missing receipt
          selected.set(id, row);
        }
        return selected;
      });
    },
    async readVerifiedDependencies(plan) {
      const byStep = verified.get(plan);
      if (!byStep) return null;
      return within(async () => Object.freeze([...new Set([...byStep.values()].flatMap(row => row.transactions))].sort()));
    },
    async readVerifiedStatementDependencies(plan) {
      const byStep = verified.get(plan);
      if (!byStep) return null;
      return within(async () => Object.freeze([...new Set([...byStep.values()].flatMap(row => row.statements))].sort()));
    },
    async readVerifiedExactExpenseCategoryPartition(plan,budget){
      if(!ownsCategoryPlan(plan,1))return null;
      const row=readCategoryReceipt(plan,plan.visibleRoots[0]!,0);
      if(!row||row.witness.metric!=='expenses')return null;
      return within(async db=>{
        if(!await recheckCategoryReceipts(db,plan,[row],budget)||!ownsCategoryPlan(plan,1))return null;
        return Object.freeze({window:row.witness.window,metric:'expenses' as const,totalMinor:row.witness.totalMinor,rows:row.witness.rows,
          manifestDigest:row.witness.certified.manifest.digest,contributorDigest:row.witness.contributorDigest,
          transactionsDigest:row.transactionsDigest,statementFilesDigest:recognitionDigest(row.lineage.statements)});
      });
    },
    async readVerifiedExactCategoryComparison(plan,budget){
      return (await readCurrentCategoryPair(plan,budget))?.comparison??null;
    },
    async readVerifiedExactExpenseCategoryComparison(plan,budget){
      const current=await readCurrentCategoryPair(plan,budget);
      if(!current||current.comparison.metric!=='expenses'||!ownsCategoryPlan(plan,2))return null;
      const {comparison,roots:[a,b]}=current;
      const pin=({record,witness,lineage,transactionsDigest}:typeof a):CategoryComparisonRootPin=>({rootId:record.receipt.stepId,window:witness.window,
        manifestDigest:witness.certified.manifest.digest,contributorDigest:witness.contributorDigest,
        transactionsDigest,statementFilesDigest:recognitionDigest(lineage.statements)});
      const transactions=[...new Set([...a.lineage.transactions,...b.lineage.transactions])].sort();
      const statementFiles=[...new Set([...a.lineage.statements,...b.lineage.statements])].sort();
      if(transactions.length>1000||!statementFiles.length||statementFiles.length>1000)return null;
      return freezeRecognitionValue({comparison,planDigest:plan.planDigest,roots:[pin(a),pin(b)] as const,transactions,statementFiles});
    },
    async invoke(step, execution, sources, plan, budget) {
      const sealedStep = plan.plan.steps.find(candidate => candidate.id === step.id);
      if (!sealedStep || recognitionStepDescriptor(plan, sealedStep) !== execution || !isDeepStrictEqual(step, sealedStep) ||
          (execution.key !== sumKey && execution.key !== dailyLedgerExecutionKey && !isExtraStatExecution(execution.key)) || execution.owner !== 'ledger' ||
          step.operation !== execution.key || step.action !== 'compute' || plan.basisDigest !== basisDigest ||
          !object(step.inputs)) throw new TypeError('ANALYZER_LEDGER_EXECUTION_MISMATCH');
      const stepId = String(step.id);
      if (exactInvocations) {
        const used = exactInvocations.get(plan) ?? new Set<string>();
        if (used.has(stepId)) throw new TypeError('ANALYZER_LEDGER_EXACT_REFERENCE_ALREADY_INVOKED');
        used.add(stepId); // claim prior to the first async boundary
        exactInvocations.set(plan, used);
      }
      const extracted = await readRecognitionExtraction(budget);
      if (extracted.status !== 'issued' || !isIssuedRecognitionExtractionSource(extracted.source) ||
          referenceWindows && extracted.source !== certifyExactReferences ||
          groupWitnesses && extracted.source !== observeExactCategoryComparison ||
          extracted.source.frame.requestId !== plan.requestId || extracted.source.frame.sourceDigest !== plan.sourceDigest ||
          extracted.source.frame.basisDigest !== plan.basisDigest) throw new TypeError('ANALYZER_LEDGER_SOURCE_MISMATCH');
      const selected = new Set([...plan.plan.outputs.filter(row => row.ref === stepId).map(row => row.output),
        ...plan.bindings.filter(row => row.producer === stepId).map(row => row.output)]);
      const inputDigest = recognitionDigest(step);
      const emit = (status: Receipt['status'], outputs: Receipt['outputs'], dependencyIds: readonly string[] = [],
        statementFileIds: readonly string[] = [], selection?:RecognitionMetricSelection,
        exactWindow?: Readonly<{ range: DayRange; evidence: ExactReferenceEvidence }>) => {
        const receipt = freezeRecognitionValue({ stepId, executionKey: execution.key, basisDigest, status, outputs });
        if (!issued.has(plan)) issued.set(plan, new Map());
        issued.get(plan)!.set(stepId, { inputDigest, receipt, dependencyIds, statementFileIds, selection });
        if (exactWindow) referenceWindows?.set(receipt, exactWindow);
        return receipt;
      };
      const unavailable = (reason: string) => emit('unavailable',
        Object.fromEntries([...selected].map(key => [key, { quality: 'unavailable', reason }])));
      if(expenseCategoryGrant||Object.hasOwn(basis,'expenseCategoryAdapter')){
        const adapter=await import('./analyzer-recognition-expense-category-publication.ts');
        const category=expenseCategoryGrant;
        if(!category||inherited||certifyExactReferences||purchaseGrant||execution.key!==sumKey||sources.length||
           selected.size!==1||!selected.has(recognitionResultKey)||category.source!==extracted.source||
           !adapter.expenseCategoryGrantCurrent(category,basis)||!isDeepStrictEqual(plan.nodes,[category.node])||plan.bindings.length||
           !isDeepStrictEqual(plan.visibleRoots,[stepId]))return unavailable(adapter.expenseCategoryUnavailable);
        const {readRecognitionExpenseCategory}=await import('./analyzer-recognition-expense-category-read.ts');
        const observed=await readRecognitionExpenseCategory(context,budget,category);
        const breakdown=category.proof.kind==='breakdown';
        if(observed.status!=='observed'||!adapter.expenseCategoryGrantCurrent(category,basis)||observed.display.label!==(category.scope.subcategory??category.scope.category).name||
            observed.display.categoryLabel!==(category.scope.subcategory?category.scope.category.name:undefined)||
            (observed.display.groups!==undefined)!==breakdown)
          return unavailable(adapter.expenseCategoryUnavailable);
        if(observeApplicationBreakdown&&adapter.isApplicationSubcategoryGrant(category)&&observed.exactBreakdown)
          observeApplicationBreakdown(observed);
        const {label,count,totalMinor,categoryLabel,groups}=observed.display;
        const provenance={...adapter.expenseCategoryObservationKind(!!category.scope.subcategory,breakdown),owner:'ledger',unit:'RUB',quality:'observed',
          period:category.period,queryDigest:observed.queryDigest,scopeDigest:recognitionDigest(category.node.conditions!.rows!),basisDigest,
          planDigest:plan.planDigest,registryHash:plan.registryHash,dependencyDigest:recognitionDigest(observed.dependencies),
          fileDigest:recognitionDigest(observed.statementFiles),contributorDigest:recognitionDigest(observed.contributors),stepId};
        // No current category-scoped independent coverage type exists. Even
        // a duly reconciled unfiltered statement cannot promote this output.
        return emit('partial',{[recognitionResultKey]:{quality:'partial',type:'display_result',role:'display',referenceEligible:false,
          value:{label,count,totalMinor,...(categoryLabel?{categoryLabel}:{}),...(groups?{groups:[...groups]}:{})},provenance}},observed.dependencies,observed.statementFiles);
      }
      const physical=physicalGrant?.()??null;
      const movement=physical&&!inherited&&!referenceWindows&&!purchaseGrant&&!expenseCategoryGrant&&execution.key===sumKey&&
        !sources.length&&selected.size===1&&selected.has(recognitionResultKey)?
        recognitionPhysicalFlowQuery(physical,extracted.source,plan,stepId,step.inputs,ledgerWindow):null;
      if(physical&&!movement)return unavailable('ledger_physical_flow_unproved');
      const stat=statGrant?.(stepId)??null;
      const stats=stat&&!inherited&&!referenceWindows&&!purchaseGrant&&!expenseCategoryGrant&&execution.key===recognitionExecutionKey(stat.node)&&
        !sources.length&&selected.size===1&&selected.has(recognitionResultKey)?purchaseStatisticsQuery(stat,extracted.source,plan,stepId,step.inputs,ledgerWindow):null;
      if(stat&&!stats||!stats&&isExtraStatExecution(execution.key))return unavailable('ledger_purchase_statistic_unproved');
      const weekpart=weekpartGrant?.(stepId)??null;
      const split=weekpart&&!inherited&&!referenceWindows&&!purchaseGrant&&!expenseCategoryGrant&&!physical&&!stat&&
        execution.key===recognitionExecutionKey(weekpart.node)&&!sources.length&&selected.size===1&&selected.has(recognitionResultKey)?
        recognitionWeekpartQuery(weekpart,extracted.source,plan,stepId,step.inputs,ledgerWindow):null;
      if(weekpart&&!split)return unavailable('ledger_weekpart_source_unproved');
      if(weekpart?.measure==='mean'&&weekpart.days===0)return unavailable(weekpartEmpty);
      const daily = !stats && !split && execution.key === dailyLedgerExecutionKey;
      const groups=step.inputs[categoryLedgerGrouping];
      const grouped=execution.key===sumKey&&(groups==='category'||groups==='merchant')?groups:null;
      const shared=(input:JsonObject)=>queryFor(input,inherited);
      const grant=purchaseGrant?.();
      const grantIsCurrent=()=>{
        const active=purchaseGrant?.();
        return !!active&&active.proof===grant?.proof&&active.source===extracted.source&&isIssuedRecognitionExtractionSource(extracted.source);
      };
      const adapter=grant?await import('./analyzer-recognition-purchase-amount-execution.ts'):null;
      const amount=grant&&adapter&&!inherited&&!certifyExactReferences&&execution.key===sumKey?
        adapter.verifiedPurchaseAmountQuery(grant,extracted.source,basis,plan,stepId,step.inputs,p=>ledgerWindow(p.start,p.end)):null;
      // Explicitly requested authority must never fall back to a broader recipe.
      if((purchaseGrant||Object.hasOwn(basis,'purchaseAmountAdapter'))&&!amount)return unavailable('ledger_purchase_amount_unproved');
      const entry = split ?? movement ?? stats ?? amount ?? (daily ? dailyRecognitionQuery(step.inputs,shared) : grouped ? categoryRecognitionQuery(step.inputs,shared,grouped) : shared(step.inputs));
      if (!entry || sources.length || !selected.size || [...selected].some(key => key !== recognitionResultKey && (daily || grouped || key !== totalKey))) {
        return unavailable('ledger_scope_not_supported');
      }
      const { query, period, range } = entry;
      const bank=query.filter.bankId;
      if(bank!==undefined&&(!isRecognitionLedgerBank(bank)||daily||grouped||amount||certifyExactReferences||
        selected.size!==1||!selected.has(totalKey)))return unavailable('ledger_bank_scope_not_supported');
      const verifiedDays=daily?proveRecognitionDailyCalendarDays(period,timezone,budget):null;
      if(daily&&verifiedDays===null)return unavailable('ledger_daily_calendar_day_unverified');
      return within(async db => {
        budget.tick();
        if (!isIssuedRecognitionExtractionSource(extracted.source)) throw new TypeError('ANALYZER_LEDGER_SOURCE_MISMATCH');
        const dataset = await operationsDataset(db, ownerId);
        budget.tick(dataset.operations.length + dataset.state.accounts.length + 1);
        if (dataset.state.generation !== generation || dataset.state.revision !== dataRevision) {
          throw new TypeError('ANALYZER_LEDGER_STALE_DATA');
        }
        const scopedAccounts=bank?new Set(dataset.state.accounts.filter(account=>account.bankId===bank&&!account.mergedIntoId).map(account=>account.id)):null;
        budget.tick(scopedAccounts?.size??0);
        if(scopedAccounts&&!scopedAccounts.size)return unavailable('ledger_bank_not_in_workspace');
        // The shared selector uses the operation's source civil day. Until
        // statement reconciliation and allocation can both use the profile's
        // civil period, disagreements cannot produce even a partial total.
        const inPeriod = (day: string) => day >= period.start && day < period.end;
        // The supported bank offsets are within ±14h. A wider one-day
        // buffer avoids certifying completeness if the true source day is unknown.
        const earliest = Date.parse(period.start) - 86_400_000, latest = Date.parse(period.end) + 86_400_000;
        const shiftedListDays=amount?.view==='purchase_list'||isPurchaseExtreme(stat?.statistic)?new Set<string>():null;
        for (const operation of dataset.operations) {
          if (operation.date.precision !== 'instant'||scopedAccounts&&!scopedAccounts.has(operation.accountId)) continue;
          budget.tick();
          const instant = new Date(operation.date.instant);
          // No supported timezone/offset can move an instant beyond the
          // one-day envelope around this civil interval.
          if (instant.getTime() < earliest || instant.getTime() >= latest) continue;
          const localDay = profileDay(instant), sourceDay = operationDay(operation.date);
          if(shiftedListDays&&localDay!==sourceDay)shiftedListDays.add(operation.id);
          if (operation.date.sourceOffsetMinutes == null || !localDay ||
              !/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(sourceDay) ||
              inPeriod(sourceDay) !== inPeriod(localDay)||weekpart&&inPeriod(sourceDay)&&localDay!==sourceDay) {
            return unavailable('ledger_calendar_basis_not_supported');
          }
        }
        const isJoint=!!stat&&isJointPurchaseCountMean(stat);
        const commonPurchases=isJoint?jointEligiblePurchaseUniverse(dataset.operations,range,budget):null;
        if(isJoint&&!commonPurchases)return unavailable('ledger_joint_purchases_cohort_unproved');
        const observed: {value?:Parameters<ObserveMetricContributors>[0];bank?:string; rows?:readonly PurchaseMetricRow[]; repeated?:true} = {};
        const statSelection:{seen?:Parameters<ObservePurchaseStatistic>[0];repeated?:true}={};
        const recordStat:ObservePurchaseStatistic=v=>{if(statSelection.seen)statSelection.repeated=true;else statSelection.seen=v;};
        const capture:ObservePurchaseContributors=(value,rows)=>{
          if(observed.value)observed.repeated=true;else {observed.value=value;observed.rows=rows;}
        };
        const { answer, dependencyIds } = await calculateAnalyzerQuery(db, ownerId, query, now,
          { mode: 'deterministic', periodFromQuestion: true, followUp: false, timezone,
            ...(stats?{observePurchaseStatistic:recordStat}:amount?{observePurchaseContributors:capture,...(amount.view==='purchase_list'?{includePurchaseRows:true as const}:{})}:observeMetricSelection&&!grouped&&!physical&&!weekpart?(bank?{observeBankContributors:({bankId,...value})=>{
              if(bankId===bank){observed.bank=bankId;capture(value);}
            }}:{observeMetricContributors:capture}):{}) }, dataset);
        const value = answer.result?.totals[query.metric], analysis = answer.analysis;
        const statsData=stats&&stat?purchaseStatisticsAnswerData(answer,query,stat.statistic,stat.amountBasis):null;
        const dailyDisplay = daily ? verifiedDailyMeanDisplay(answer,range) : null;
        const weekpartDisplay=weekpart?weekpartAnswerWitness(answer,query,weekpart):null;
        if (answer.generation !== generation || answer.revision !== dataRevision ||
            typeof value !== 'string' || !integer.test(value) || readCapability.factUnit(query.metric) !== (stats&&stat&&isPurchaseStatCount(stat.statistic,stat.amountBasis)?'operation_count':'minor_rub') ||
            !analysis || !isDeepStrictEqual(answer.query, query) ||
            (weekpart ? !weekpartDisplay : stats ? !statsData : daily ? !dailyDisplay || dailyDisplay.analysis.calendarDays!==verifiedDays :
              analysis.statistic !== 'sum' || analysis.unit !== 'money' || analysis.value !== value ||
              analysis.sum !== value)) {
          throw new TypeError('ANALYZER_LEDGER_OUTPUT_INVALID');
        }
        budget.tick(dependencyIds.length + 1);
        // Declared dates and reconciled rows are useful diagnostics, not
        // coverage authority. Without independently verified full windows
        // only already observed, nonzero amounts in the source-day basis can display.
        const declared = readExactLedgerCalendar ? await readStatementCoverageWithLineage(db,ownerId,dataset,range) : undefined;
        const certified = declared && readExactLedgerCalendar ? await readExactLedgerCalendar(db,range,dataset,declared) : null;
        if((amount||stats||physical||weekpart)&&certified&&(certified.assessment.status!=='reconciled'||certified.manifest.from!==range.from||
            certified.manifest.through!==range.through||!certified.manifest.fileIds.length||
            certified.manifest.fileIds.length>1000||new Set(certified.manifest.fileIds).size!==certified.manifest.fileIds.length||
            !/^[a-f0-9]{64}$(?![\s\S])/u.test(certified.manifest.digest)))return unavailable(weekpart?'ledger_weekpart_window_unverified':physical?'ledger_physical_window_unverified':'ledger_purchase_window_unverified');
        const knownAccounts=dataset.state.accounts.filter(account=>!account.mergedIntoId).length;
        const coverage = certified?.assessment ?? {...assessStatementCoverage(undefined,range),knownAccounts,
          requiredAccountDays:knownAccounts*((Date.parse(range.through)-Date.parse(range.from))/86_400_000+1)};
        if(bank&&(!isDeepStrictEqual(answer.result?.filter,query.filter)||answer.result?.comparisonFilter!==null))
          return unavailable('ledger_bank_result_scope');
        if((amount||physical)&&(!isDeepStrictEqual(answer.result?.filter,query.filter)||answer.result?.comparisonFilter!==null||
           !answer.result||Object.keys(answer.result.totals).length!==1))return unavailable(physical?'ledger_physical_result_scope':'ledger_purchase_amount_result_scope');
        if(grouped&&value==='0'&&coverage.status!=='reconciled')return unavailable('ledger_unverified_zero');
        let identityRows:readonly RecognitionCategoryIdentityRow[]|undefined;
        const captureGroups=groupWitnesses&&grouped==='category'&&certified&&selected.size===1&&selected.has(recognitionResultKey)
          ?(rows:readonly RecognitionCategoryIdentityRow[])=>{identityRows=rows;}:undefined;
        const groupedDisplay=grouped?verifiedCategoryLedgerDisplay(answer,range,coverage.status,grouped,captureGroups):null;
        if(grouped&&!groupedDisplay)return unavailable('ledger_category_partition_unavailable');
        // The operations dataset carries live import lineage even when a file
        // lacks statement-period metadata. A cancellation can update a
        // canonical operation without deleting its ID.
        // Unsigned, unrelated declarations are not dependencies of an observed total.
        const sourceFiles = new Set(certified?.manifest.fileIds), dependencies = new Set(dependencyIds);
        const merchantCaptions=grouped==='merchant'&&(query.metric==='income'||query.metric==='expenses')?
          recognitionMerchantCaptionCoverage(answer.result,query.metric):null;
        if(grouped==='merchant'&&!merchantCaptions)return unavailable('ledger_merchant_partition_unavailable');
        if((amount||stats||physical||weekpart||merchantCaptions)&&(dependencies.size>1000||sourceFiles.size>1000))return unavailable('ledger_lineage_not_supported');
        for (const operation of dataset.operations) {
          budget.tick();
          if (!dependencies.has(operation.id)) continue;
          if(merchantCaptions&&inPeriod(operationDay(operation.date))&&!merchantCaptions.accept(operation))
            return unavailable('ledger_merchant_caption_ambiguous');
          for (const imported of operation.imports ?? []) {
            budget.tick();
            sourceFiles.add(imported.fileId);
            if (sourceFiles.size > 1000) return unavailable('ledger_lineage_not_supported');
          }
        }
        if(merchantCaptions&&!merchantCaptions.complete())return unavailable('ledger_merchant_partition_unavailable');
        const statementFileIds = Object.freeze([...sourceFiles].sort());
        budget.tick(statementFileIds.length + 1);
        // No exact zero, daily mean, reusable financial fact, or hidden
        // comparison operand based on mere legacy reconciliation.
        const exact = !!certified && coverage.status === 'reconciled' && (!amount||certified.manifest.fileIds.length>0);
        if(amount?.view==='purchase_list'&&!exact)return unavailable('ledger_purchase_list_unavailable');
        if (!exact && (value === '0' || dailyDisplay?.analysis.value === '0'||weekpartDisplay?.value==='0')) return unavailable('ledger_unverified_zero');
        const quality = exact ? 'exact' : 'partial';
        if(stats&&stat){
          const seen=statSelection.seen;
          if(!seen||statSelection.repeated||!statsData||seen.statistic!==stat.statistic||seen.metric!==query.metric||
             seen.from!==range.from||seen.through!==range.through||seen.sum!==statsData.analysis.sum||seen.value!==statsData.analysis.value||
             seen.operationIds.length!==statsData.analysis.count||!seen.operationIds.every(id=>dependencies.has(id))||
             commonPurchases&&(!isDeepStrictEqual(commonPurchases.operationIds,seen.operationIds)||
              stat.statistic==='mean'&&commonPurchases.grossMinor!==seen.sum)||
             statGrant?.(stepId)!==stat||!isIssuedPurchaseStat(stat,extracted.source))return unavailable('ledger_purchase_statistic_lineage_unverified');
          if(statsData.analysis.value===null)return unavailable(exact?'ledger_no_purchases_for_statistic':'ledger_unverified_zero');
          const extreme=isPurchaseExtreme(stat.statistic);
          const purchaseExtrema=extreme&&certified&&shiftedListDays?projectPurchaseExtrema(answer,seen,shiftedListDays,exact):null;
          if(extreme&&(!purchaseExtrema||!certified))return unavailable('ledger_extreme_rows_require_complete_reconciled_window');
          const dep=Object.freeze([...dependencies].sort()),data={query,...(purchaseExtrema?{purchaseExtrema}:{}),analysis:{...statsData.analysis,
            notes:exact?[]:['Полнота выписок не подтверждена.']}};
          const provenance={locator:purchaseStatsLocator,owner:'ledger',flow:'purchase_statistic',source:'workspace_ledger',scope:'known_workspace_accounts',
            ...(certified&&(purchaseExtrema||isPurchaseWindowComparisonStat(stat))?{windowDigest:certified.manifest.digest}:{}),
            ...(purchaseExtrema?{displayDigest:recognitionDigest(purchaseExtrema)}:{}),
            ...(stat.amountBasis?{amountBasis:stat.amountBasis}:{}),
            unit:isPurchaseStatCount(stat.statistic,stat.amountBasis)?'count':'RUB',period,statistic:stat.statistic,metric:query.metric,
            basisDigest,planDigest:plan.planDigest,stepId,registryHash:plan.registryHash,inputDigest,queryDigest:recognitionDigest(query),
            dataRevision,accessRevision,coverage,contributorDigest:recognitionDigest(seen.operationIds),
            dependencyDigest:recognitionDigest(dep),fileDigest:recognitionDigest(statementFileIds)};
          return emit(exact?'ok':'partial',{[recognitionResultKey]:{quality,type:'display_result',role:'display',
            referenceEligible:false,value:data as unknown as JsonObject,provenance}},dep,statementFileIds);
        }
        if(weekpart&&split&&weekpartDisplay){
          if(!isIssuedRecognitionWeekpart(weekpart,extracted.source)||weekpartGrant?.(stepId)!==weekpart)
            return unavailable('ledger_weekpart_source_changed');
          const dep=Object.freeze([...dependencies].sort());
          return emit(exact?'ok':'partial',{[recognitionResultKey]:{quality,type:'display_result',role:'display',
            referenceEligible:false,value:weekpartDisplay,provenance:{
             locator:recognitionWeekpartLocator,owner:'ledger',flow:'weekpart',source:'workspace_ledger',scope:'known_workspace_accounts',
             metric:'expenses',weekpart:weekpart.part,measure:weekpart.measure,calendarDays:weekpart.days,unit:'RUB',period,coverage,
             basisDigest,planDigest:plan.planDigest,stepId,registryHash:plan.registryHash,inputDigest,queryDigest:recognitionDigest(query),dataRevision,accessRevision,
             dependencyDigest:recognitionDigest(dep),fileDigest:recognitionDigest(statementFileIds),
            }}},dep,statementFileIds);
        }
        if(physical&&movement){
          const seen=observeRecognitionPhysicalFlow(dataset.operations,range,physical.direction,budget);
          if(!seen||seen.sum!==value||seen.operationIds.length!==analysis.count||!seen.operationIds.every(id=>dependencies.has(id))||
             physicalGrant?.()!==physical||!isIssuedRecognitionPhysicalFlow(physical,extracted.source))
            return unavailable('ledger_physical_flow_lineage_unverified');
          const dep=Object.freeze([...dependencies].sort()),queryDigest=recognitionDigest(query);
          const binding={requestId:plan.requestId,basisDigest,planDigest:plan.planDigest,stepId,queryDigest,
            metric:'turnover' as const,...range,statistic:'sum' as const,sum:value};
          const digest=metricContributorDigest(binding,seen.operationIds);
          if(!digest)return unavailable('ledger_physical_flow_selection_unverified');
          const selection=observeMetricSelection?freezeRecognitionValue({binding,operationIds:seen.operationIds,digest}):undefined;
          return emit(exact?'ok':'partial',{[recognitionResultKey]:{quality,type:'display_result',role:'display',
            referenceEligible:false,value:{amountMinor:value,count:analysis.count},provenance:{
             locator:physicalFlowLocator,owner:'ledger',flow:'physical_flow',source:'workspace_ledger',scope:'known_workspace_accounts',
             metric:'turnover',amountBasis:'signed_operation',direction:physical.direction,unit:'RUB',period,coverage,
             basisDigest,planDigest:plan.planDigest,stepId,registryHash:plan.registryHash,inputDigest,queryDigest,dataRevision,accessRevision,
             metricContributorsDigest:digest,dependencyDigest:recognitionDigest(dep),fileDigest:recognitionDigest(statementFileIds),
            }}},dep,statementFileIds,selection);
        }
        const contributorDigest = referenceWindows && certified && exact && query.metric==='expenses' && selected.size === 1 && selected.has(totalKey)
          ? recognitionExpenseLoanContributorDigest(dataset, range, dependencyIds, budget) : null;
        const exactWindow = certified && contributorDigest && certified.manifest.fileIds.length > 0
          ? freezeRecognitionValue({ range, evidence: { ...certified, contributorDigest } }) : undefined;
        const queryDigest = recognitionDigest(query);
        let selection:RecognitionMetricSelection|undefined;
        const seen = observed.value;
        // A contributing operation not included in invalidation lineage could
        // survive deletion. Unlike a missing optional observation, this is a
        // contradictory adapter result: do not publish the witnessed turn.
        if (seen && !seen.operationIds.every(id=>dependencies.has(id))) {
          throw new TypeError('ANALYZER_LEDGER_CONTRIBUTOR_DEPENDENCY_MISMATCH');
        }
        if (seen && !observed.repeated && isRecognitionLedgerSumMetric(seen.metric) &&
            observed.bank===bank && seen.metric === query.metric && seen.statistic === analysis.statistic &&
            seen.from === range.from && seen.through === range.through && seen.sum === analysis.sum &&
            seen.operationIds.length === analysis.count) {
          const {operationIds,...money}=seen;
          const binding={...money,metric:seen.metric,requestId:plan.requestId,basisDigest,planDigest:plan.planDigest,stepId,queryDigest,
            ...(bank?{bankId:bank}:{})};
          const digest=metricContributorDigest(binding,operationIds);
          if(digest)selection=freezeRecognitionValue({binding,operationIds,digest});
        }
        if(amount&&(!selection||!grantIsCurrent()))
          return unavailable('ledger_purchase_amount_selection_unverified');
        let purchaseList:ReturnType<typeof import('./analyzer-recognition-purchase-amount-list.ts').projectPurchaseAmountList>=null;
        if(amount?.view==='purchase_list'){
          if(!exact||!certified||!selection||!observed.rows||observed.rows.some(r=>shiftedListDays?.has(r.operationId)))
            return unavailable('ledger_purchase_list_unavailable');
          const {projectPurchaseAmountList}=await import('./analyzer-recognition-purchase-amount-list.ts');
          purchaseList=projectPurchaseAmountList({rows:observed.rows,selection,query,period,quality,manifest:certified.manifest,basis});
          if(!purchaseList||!grantIsCurrent())
            return unavailable('ledger_purchase_list_unavailable');
        }
        let ownedMerchantAccounts:string|null=null;
        if(basis.ownedChoiceMerchantGroups===true){
          if(grouped!=='merchant'||!exact||!certified)return unavailable('ledger_merchant_choice_exact_scope_required');
          const codec=await import('./analyzer-recognition-ledger-operation-list.ts');
          ownedMerchantAccounts=codec.ledgerOutputChoiceAccountsDigestFromIds(basis,
            dataset.state.accounts.filter(a=>!a.mergedIntoId).map(a=>a.id).sort());
          if(!ownedMerchantAccounts)return unavailable('ledger_merchant_choice_account_set_unverified');
        }
        const provenance = { basisDigest, planDigest: plan.planDigest, registryHash: plan.registryHash, stepId,
          owner: execution.owner, inputDigest, queryDigest, dataRevision, accessRevision,
          ...(selection?{metricContributorsDigest:selection.digest}:{}),
          source: 'workspace_ledger', scope: 'known_workspace_accounts', flow: amount?'purchase_amount_threshold':daily ? 'daily_rate' : grouped ? (grouped==='merchant'?'merchant_period_totals':'category_period_totals') : 'period_total', unit: 'RUB',
          encoding: 'minor_integer_string', metric: query.metric, period, coverage,
          ...(bank?{bankId:bank}:{}),
          ...(amount&&adapter ? {locator:adapter.purchaseAmountDisplayLocator,purchaseAmountAdapter:basis.purchaseAmountAdapter!,
            purchaseAmountView:amount.view,amountPredicate:amount.amountPredicate,...(exact&&certified?{coverageManifestDigest:certified.manifest.digest}:{})} :
            daily ? {locator:dailyLedgerDisplayLocator} : grouped ? {locator:grouped==='merchant'?merchantLedgerDisplayLocator:categoryLedgerDisplayLocator} :
            {totalAnalysis: { statistic:analysis.statistic, unit:analysis.unit, sum:analysis.sum, count:analysis.count }}),
          ...(ownedMerchantAccounts&&certified?
            {accountsDigest:ownedMerchantAccounts,coverageManifestDigest:certified.manifest.digest,fileDigest:recognitionDigest(statementFileIds)}:{}),
          dependencyDigest: recognitionDigest([...dependencyIds].sort()) };
        const receipt=emit(exact ? 'ok' : 'partial', Object.fromEntries([...selected].map(key => [key, key === totalKey ?
          { quality, value, type: 'money', role: 'money', referenceEligible: exact&&!bank&&!isSharedLedgerPeriodStep(stepId), provenance } :
          { quality, value: amount&&adapter ? {query,analysis:{version:'cashneuro-analysis/1',statistic:'sum',unit:'money',
             value,sum:value,count:analysis.count,mean:null,median:null,minimum:null,maximum:null,
             notes:exact?[]:[adapter.partialPurchaseAmountNote]},...(purchaseList?{purchaseList}:{})} as unknown as JsonObject : groupedDisplay ? groupedDisplay as unknown as JsonObject : dailyDisplay ? {query:dailyDisplay.query,analysis:{...dailyDisplay.analysis,
              notes:exact?[]:['Полнота выписок не подтверждена.']}} as unknown as JsonObject :
            { metric: query.metric, totalMinor: value, period, coverage, scope: 'known_workspace_accounts' },
            type: 'display_result', role: 'display', referenceEligible: false, provenance }])),
          Object.freeze([...dependencyIds]), statementFileIds, selection, exactWindow);
        if(groupWitnesses&&identityRows&&exact&&certified&&certified.manifest.fileIds.length&&
          (query.metric==='income'||query.metric==='expenses')){
          const contributorDigest=categoryPopulationDigest(dataset,range,dependencyIds,budget);
          if(contributorDigest)groupWitnesses.set(receipt,freezeRecognitionValue({window:range,certified,metric:query.metric,
            totalMinor:value,rows:identityRows,contributorDigest}));
        }
        return receipt;
      });
    },
    async verifyResult(result, step, execution, plan) {
      const record = issued.get(plan)?.get(String(step.id));
      if (!record || record.inputDigest !== recognitionDigest(step) || result.executionKey !== execution.key ||
          !isDeepStrictEqual(record.receipt, result)) return false;
      checked.set(result, plan);
      exactChecked?.set(result, record.receipt);
      return true;
    },
    async verifyOutput(fact, descriptor, result, execution, plan) {
      const valid = checked.get(result) === plan && result.outputs[descriptor.key] === fact && fact.provenance.owner === execution.owner &&
        fact.provenance.basisDigest === basisDigest && fact.referenceEligible === (descriptor.key === totalKey && fact.quality === 'exact' && fact.provenance.bankId===undefined&&!isSharedLedgerPeriodStep(result.stepId)) &&
        (descriptor.key === totalKey ? descriptor.type === 'quantity_from_metric' && fact.type === 'money' && fact.role === 'money' :
          descriptor.key === recognitionResultKey && fact.type === 'display_result' && fact.role === 'display');
      if (valid) {
        const record = issued.get(plan)?.get(result.stepId);
        if (!record || exactChecked && exactChecked.get(result) !== record.receipt) return false;
        if (!verified.has(plan)) verified.set(plan, new Map());
        const lineage = Object.freeze({ transactions: record.dependencyIds, statements: record.statementFileIds, selection:record.selection });
        verified.get(plan)!.set(result.stepId, lineage);
        if(groupWitnesses?.has(record.receipt)&&descriptor.key===recognitionResultKey&&fact.quality==='exact')
          verifiedGroupReceipts?.add(record.receipt);
        if (exactLineage && referenceWindows?.has(record.receipt) && descriptor.key === totalKey && fact.quality === 'exact')
          exactLineage.set(record.receipt, lineage);
      }
      return valid;
    },
    verifyIndependentOutput: async () => false,
  };
  if (referenceWindows && exactLineage && readExactLedgerCalendar && certifyExactReferences) {
    const evidence = (plan: SealedRecognitionPlan, reference: Reference) => {
      if (!isIssuedRecognitionExtractionSource(certifyExactReferences) || plan.basisDigest !== basisDigest ||
          reference.basisDigest !== basisDigest || reference.output !== totalKey) return null;
      const record = issued.get(plan)?.get(reference.producer);
      const actual = record?.receipt.outputs[totalKey], window = record && referenceWindows.get(record.receipt);
      const lineage = record && exactLineage.get(record.receipt);
      if (!record || !window || !lineage?.statements.length || record.receipt.status !== 'ok' || Object.keys(record.receipt.outputs).length !== 1 ||
          !actual || actual.quality !== 'exact' || !actual.referenceEligible) return null;
      const { producer: _producer, output: _output, basisDigest: _basis, ...fact } = reference;
      return isDeepStrictEqual(fact, actual) ? { lineage, window, receipt: record.receipt } : null;
    };
    const issuer: ExactReferenceIssuer = {
      owns: source => source === certifyExactReferences && isIssuedRecognitionExtractionSource(source),
      matches: (plan, reference) => evidence(plan, reference) !== null,
      async currentLineage(plan, reference, budget) {
        const original = evidence(plan, reference);
        if (!original) return null;
        return within(async db => {
          const sameReceipt = () => {
            const next = evidence(plan, reference);
            return next?.receipt === original.receipt && next.window === original.window && next.lineage === original.lineage;
          };
          if (!sameReceipt()) return null;
          const { range, evidence: captured } = original.window;
          const current = await reconfirmRecognitionLedgerReferenceEvidence(captured, async () => {
            budget.tick();
            const updated = await operationsDataset(db, ownerId);
            if (updated.state.generation !== generation || updated.state.revision !== dataRevision) return null;
            const source = recognitionExpenseLoanContributorDigest(updated,range,original.lineage.transactions,budget);
            if (!source || source !== captured.contributorDigest) return null;
            const declared = await readStatementCoverageWithLineage(db, ownerId, updated, range);
            const certified = await readExactLedgerCalendar(db, range, updated, declared);
            return certified ? { ...certified, contributorDigest: source } : null;
          });
          return current && sameReceipt() ? Object.freeze({ transactions: original.lineage.transactions,
            statements: original.lineage.statements, manifestDigest: captured.manifest.digest, contributorDigest:captured.contributorDigest }) : null;
        });
      },
    };
    exactReferenceIssuers.set(ports, Object.freeze(issuer));
  }
  return ports;
}
