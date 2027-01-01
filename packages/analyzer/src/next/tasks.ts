import {historicalReadPeriodExpression} from './period.ts';
import {fundingOperand} from './funding-operand.ts';
import {explicitBankRole} from './read-filters.ts';
import {compileGroupFilter} from '../group-filter.ts';
import {localSavingsReviewPlan,validateSavingsReviewResult,validateSavingsPlanSnapshot,freshSavingsFollowup,freshSavingsPlanSection,freshSavingsGraphClauses,freshSavingsReviewSteps,savingsReviewSourceSteps,resolveFreshSavingsReviewSource,selectedSavingsProjection} from './savings-followup.ts';
import type {SavingsFollowup,SavingsReviewBaseline,SavingsReviewResult,StoredSavingsReview,SavingsPlanSource,SavingsReviewPrior,SavedGraphSavingsSource} from './savings-followup.ts';
import {localMonthlyReportPlan,validateMonthlyReportAnswer} from './monthly-financial-report.ts';
import type {MonthlyReportRequest,StoredMonthlyReport} from './monthly-financial-report.ts';
import type {Answer} from '../types.ts';
import {localExplicitDecisionProof} from './explicit-decision-proof.ts';
import {localDepositContractProof} from './deposit-contract-proof.ts';
import {readRefreshRequest,localReadRefresh,exactReadRefreshIntent,canOpenUnresolvedRead} from './read-refresh.ts';
import {blockedReportSteps,explicitDependencyIntent,restoreReportStep,reviewedExplicitBindings} from './explicit-dependencies.ts';
import {explicitDependencyReference,runtimeExplicitGraphSignal,runtimeDependencySignal,maxCompositionSections,longReportClauses,runtimeReportClauses,independentActionClauses,sourceDependentCompositionSignal} from './independent-composition.ts';
import {explicitCapitalFields} from './composition-fact-registry.ts';
import {sameScalar} from './clarification-scalars.ts';
import {resolveContextEdits,matchesContextEdits} from './local-calculators.ts';
import {scenarioRequest,scenarioPlan,scenarioSections,scenarioKey,scenarioVariant,independentScenario,savedScenarioInputs} from './scenario-alternatives.ts';
import {consistentFreshReferences,freshScenarioSignal,freshScenarioCandidate,localFreshChild,freshChildParameters} from './fresh-scenarios.ts';
import type {ScenarioCriterionSelection} from './fresh-scenarios.ts';
import {compatibleSwitchRequest,compatibleSwitchPlan,validatesCompatibleSwitch} from './compatible-calculation.ts';
import {preservesScalarContext} from './scalar-context.ts';
import {graphRevisionTarget,revisionReportHandle,resolveRevisionSection,revisionSectionIndexes,revisionRetry,revisionQuotes,reportReplacementSignal,replacementBody,reportRevisionSignal,sectionCalculator,sectionBindings,revisionCalculatorInput,selectedRevisionGraph,affectedCompositionSections,savedGraphProjection,revisionProofQuestion} from './composition-revision.ts';
import type {SavedCompositionGraph,CompositionRevisionInfo} from './composition-revision.ts';
import {resolveRegistryReadSubject} from './registry-read.ts';
import {selectRegistry} from '../obligations.ts';
import {materializeRegistryCalendar,registryProjection} from '../obligations.ts';
import type {RegistrySnapshot,RegistrySource} from '../obligations.ts';
import {calculationMissing} from './calculation.ts';
import {resolveLedgerEvidence} from './ledger-evidence.ts';
import {applySpecializedEdit} from './specialized-revision.ts';
import {quotedRateRange} from '../rate-evidence.ts';
import {applyPublicBankScenario,publicBankScenarioMissing,publicBankScenarioSelection,revisePublicBankScenario} from './public-bank-scenario.ts';
import type {PublicBankApplication,PublicBankScenario} from './public-bank-scenario.ts';
import {cohortEditSignal,isCohortContext} from './scoped-selection.ts';
import {resolveAggregateSubject,resolveCohortEdit,validRefundCohortResult} from './aggregate-read.ts';
import type {AggregateResult,RefundCohortRead} from './aggregate-read.ts';
import {resolveSpecializedRead,validSpecializedResult} from './specialized-read.ts';
import type {SpecializedRead,SpecializedResult} from './specialized-read.ts';
import {compositionPlanRequirements,contractEvidenceSignal,contractFact,contractField,contractScenarioField,contractScenarioMatches,isContractTerms,validContractTerms} from './composition-contract-terms.ts';
import type {ContractTerms} from './composition-contract-terms.ts';
import {purchaseContextProjection,purchaseClearEvidence,ledgerPairMode,localScopedHistorySubject,delegatedHistoryPeriod} from './purchase-analytics.ts';
import type {PurchaseAnalyticsRequest,PurchaseContext,PurchasePeriod,PurchaseSubject,SingleLedgerMode} from './purchase-analytics.ts';
/** Isolated deterministic prototype. No provider, persistence, mutations or API route.
 * State/env are server-owned values, not a deserialization or authorization API.
 */
import {changeNeedsSelection,parseNextChange} from './change.ts';
import {parseBudgetLimitChange} from './budget-decisions.ts';
import {similarPurchaseCategoryRequest} from './similar-category.ts';
import type {NextChange} from './change.ts';
import type {AssistantProposal} from '../assistant-changes.ts';
import {parseIntent} from './intent.ts';
import type {Intent,SimpleIntent,ReportStep,Presentation,Binding,CalculationParameters} from './intent.ts';
import {emptyTaskBook,globalSnapshot,resolveTaskDecision,acceptTaskResult,conditionFields} from '../task-context.ts';
import type {TaskBook,TaskNode,TaskScope,GlobalSnapshot,ConditionEdit,TaskDecision,Condition} from '../task-context.ts';
import {parseTool} from '../registry.ts';
import type {Query} from '../registry.ts';
import {parseOperationsFilter} from '../../../finance-core/src/operations.ts';
import type {OperationsFilter} from '../../../finance-core/src/operations.ts';
import type {BudgetReadResult,BudgetTaskRequest} from '../budget-read.ts';
import {dateFact,uuid} from '../../../finance-core/src/model.ts';
import type {WidgetResult} from '../../../finance-core/src/overview.ts';
import {canonicalFinancial as canonical,canonicalFilter,canonicalGlobal,canonicalQuery} from './financial-equality.ts';
import type {Catalog} from '../yandex-contract.ts';
import {periodLiteral,questionQuote} from '../task-literals.ts';
import {matchedMonthPeriods,periodExpression,periodFacts,requestsMatchedMonths,seasonSource} from './period.ts';
import {sourceNameIndex,sourceOccurrences,foldSource} from './source-literals.ts';
import {resolveLexeme} from './lexicon.ts';
import {normalizeReadBinding} from './read-binding.ts';
import {comparisonPeriodOrder} from './comparison-periods.ts';
import {bankLookupIntent,bankLookupOutOfScopeCode} from './market-only-scope.ts';
import {asksForCapitalizationComparison,asksForRecentRecurringPayments,asksForRegularSubscriptions,normalizeSourceIntent,readScopeWithoutPeriod,sourcePeriodEdit} from './source-intent.ts';
import {assistantAmountLiteral} from '../assistant-money.ts';
import {calculateFinancial,calculateRelatedFinancial,parseCalculatorInput,calculatorRublesMinor} from '../calculators.ts';
import type {LoanInput,CalculatorResult,CalculatorInput} from '../calculators.ts';
import type {CashflowCalendarInput} from '../cashflow-calendar.ts';
import {calculatorDraft,requiredCalculatorFields} from './calculation.ts';
import {calculatorCapabilities} from '../calculators.ts';
import {hasMonthlyRateBasis} from './contextual-rate.ts';
import {ambiguousLoanTreatment,ordinaryLoanTreatment,interestTreatmentField} from './loan-interest-treatment.ts';
import type {CalculationDraft,GeneralCalculatorInput,GeneralCalculatorResult} from './calculation.ts';
import {hasWeekdaySource} from './weekdays.ts';
import {clockFromQuestion,literalReadFilter,exactTemporalRead} from './read-filters.ts';
import {asksForSourceDate,resolveFinancialSource} from './local-source.ts';
import type {FinancialSourceRequest,FinancialSourcesResult} from '../financial-sources.ts';
import {reportFollowUp} from './report-followup.ts';
import {localComposedReadClarification,analyticalReadSpec,dailyMeanSourceSignal} from './local-report.ts';
import {quotedCategoryUnion} from './row-selection.ts';
import {selectedCounterpartyRegistration} from './local-change.ts';
import {compositionReference,dependentAmountFilterRoles,explicitNewCompositionTask,sourceQuotedClauses} from './independent-composition.ts';
import {resolveBoundCompositionInput,resolveBoundLoanInput,resolveBoundRead,resolveGoalCompositionInput,supportsCompositionBinding,supportsGoalCompositionBinding,supportsLoanCompositionBinding,supportsReadCompositionBinding} from './composition-bindings.ts';
import {compositionDomainError,compositionReadError,assertReadResultScope,compositionDependencyFailed,compositionResultIssue,compositionResultsValid,partitionReadReportResults,readReportResultsValid,compositionErrorCodes,unavailableSectionCodes} from './composition-errors.ts';
import type {ReadReportFailure} from './composition-errors.ts';
import type {CompositionBinding} from './composition-bindings.ts';
import type {CompositionErrorCode,UnavailableSectionCode} from './composition-errors.ts';
import {localLoanGroupPlan} from './loan-group.ts';
import {preservesClarification,preservesCompositionClarification} from './clarification-guard.ts';
import {goalRequestSignal,goalMissing,goalPlan,goalProjection,mergeGoal,disposableIncome,goalLocalEdits} from './goal-context.ts';
import {asksGoalBudget,acceptsGoalBudget,goalBudgetQueries,buildGoalBudget,goalBudgetFresh,goalBudgetRubles,confirmedGoalBudgetSource,confirmedGoalBudgetFresh,genericBudgetDelegation,asksGoalOptimization} from './goal-budget.ts';
import type {GoalDraft,GoalExecution} from './goal-context.ts';
import {relatedRequest,updateRelated,relatedPlan,rememberRelated} from './goal-related.ts';
import type {GoalRelated} from './goal-related.ts';
import {optimizationChoice,optimizationBasis,adoptOptimization,categoryOptimizationForDraft,acceptsCategoryOptimization,adoptCategoryOptimization,categoryExpenseOptimizationText} from './goal-optimization.ts';
import {goalMarketRequest,goalMarketSelection,applyGoalMarket,goalMarketRefreshRequested,clearGoalMarketSelection} from './goal-market.ts';
import type {MarketRateSelection} from './goal-market.ts';
import {familyRuleMissing} from './goal-mortgage.ts';
import type {BoundCalculationSection,BoundLoanSection} from './composition-bindings.ts';
import type {Fact} from '../report.ts';
import {educationCompositionClauses,educationCompositionParts,needsSourceComposition,compileEducationSection,resolveEducationSection} from './education-composition.ts';
import type {EducationSection} from './education-composition.ts';

type LoanResult=Extract<CalculatorResult,{kind:'loan'}>;
type DepositResult=Extract<GeneralCalculatorResult,{kind:'deposit'}>;
type DepositInput=DepositResult['input'];
type RankedValues={valuesMinor:string[];deltasFromFirstMinor:string[];winnerIndexes:number[]};
type LoanDraft=Partial<Omit<LoanInput,'kind'>>;
const requiredLoanFields=['principalRubles','annualRatePercent','months'] as const;
function missingLoanFields(input:LoanDraft){return requiredLoanFields.filter(field=>input[field]===undefined);}
type ReadDraft={kind:'read';metric:Query['metric']|null;grouping:Query['grouping'];comparison:Query['comparison'];filter:OperationsFilter;options:NonNullable<Query['options']>;global:GlobalSnapshot};
type Draft=ReadDraft|{kind:'loan';input:LoanDraft;unresolvedFields?:string[]}|CalculationDraft|CompositionDraft|GoalDraft;
type Base={handle:string;requestId:string;dataRevision:string};
export type ReadTask=Base&{kind:'read';node:TaskNode;result:WidgetResult;savingsPlan?:SavingsReviewBaseline[]};
export type LoanTask=Base&{kind:'loan';input:LoanDraft;results:LoanResult[];unresolvedFields?:string[];comparison?:Extract<Outcome,{kind:'loan_comparison'}>;goal?:GoalDraft};
export type ObligationSourceSnapshot=RegistrySource;
export type CalculationTask=Base&CalculationDraft&{result:GeneralCalculatorResult;goal?:GoalDraft;obligationSource?:ObligationSourceSnapshot;scenarioOrigin?:'manual'};
export type StoredTask=ReadTask|LoanTask|CalculationTask|(Base&{kind:'budgets';request:BudgetTaskRequest})|(Base&{kind:'proposal'})|
 (Base&{kind:'deposit_comparison';scenarios:string[];variantInputs?:DepositInput[]})|(Base&{kind:'calculation_comparison';scenarios:string[];variantInputs?:GeneralCalculatorInput[];goal?:GoalDraft})|
 (Base&{kind:'read_report';count:number;parts?:ReportRead[];globalRevision?:number;partial?:true;monthly?:StoredMonthlyReport;savingsReview?:StoredSavingsReview})|
 (Base&{kind:'composed_report';count:number;loanGroups?:LoanInput[][];graph?:SavedCompositionGraph;partial?:true;calendar?:{section:number;input:CashflowCalendarInput;obligationSource?:ObligationSourceSnapshot}});
export type State={chatMemory?:import('../agent/dialogue-memory.ts').MemoryTurn[];chatMemoryDeclined?:true;localUserTopic?:{nativeCalculatorInputs?:true;requestId:string;question:string;date:string;dataRevision:string;accessRevision:string;globalRevision:number;privateReadsDeclined:boolean};agentLast?:import('../agent/answer.ts').AgentMemo;version:'cashneuro-task-state-prototype/1';scope:TaskScope;revision:number;book:TaskBook;history:StoredTask[];active:string|null;
  pending:{handle:string;draft:Draft;parent:string|null}|null;running:{requestId:string;revision:number}|null;failure:string|null;
  semanticGap?:{field:'metric'|'period'|'amount'|'grouping'|'entity'|'reference'|'unit'|'dependency'|'task';quote:string|null;known:{field:string;quote:string}[];question:string;revision:string;access:string;global:number;date:string;until:number};
  ledgerEntityChoice?:{question:string;options:LedgerEntityOffer[];selected:LedgerEntityOffer[];request:string;revision:string;access:string;global:number;date:string;until:number};
  failedComposition?:{graph:SavedCompositionGraph;dataRevision:string};lastSource?:{requestId:string;request:FinancialSourceRequest};education?:import('./concept-dialogue.ts').EducationContext;purchaseContext?:PurchaseContext;eventExpenseDraft?:import('./event-expense-dialogue.ts').EventExpenseDraft;scopedReadContext?:import('./scoped-selection.ts').SavedScopedReadContext};
export type LedgerEntityOffer={label:string;reply:string;field:'bank'|'categories'|'accounts'|'counterparties'|'merchant';id:string;literal:string;clause:number};
export type Environment={scope:TaskScope;requestId:string;question:string;date:string;global:GlobalSnapshot;dataRevision:string;accessRevision:string;catalog:Catalog;timezone?:string;registrySnapshot?:RegistrySnapshot;marketSourcesOnly?:true;ownedBankIds?:readonly string[];ledgerPartialRoles?:ReadonlyArray<keyof Catalog>;readEntityBindings?:{question:string;items:{field:Condition;expression:string;value:OperationsFilter}[]}};
type Header={requestId:string;scope:TaskScope;revision:number;dataRevision:string;accessRevision:string;presentation:Presentation;parent:string|null;recovery?:{pending:State['pending'];active:string|null;globalRevision:number;date:string;timezone:string|null}};
type Work=
  {kind:'proposal';change:NextChange;sourceAnswerId:string|null}|{kind:'read';node:TaskNode}|{kind:'read_report';queries:ReportRead[];goalBudget?:GoalDraft}|
  {kind:'source';request:FinancialSourceRequest;publicBank?:{scenario:PublicBankScenario;date:string};goalMarket?:{draft:GoalDraft;selection:MarketRateSelection;date:string}}|
  {kind:'budgets';request:BudgetTaskRequest}|{kind:'monthly_report';request:MonthlyReportRequest;global:GlobalSnapshot}|{kind:'savings_review';request:SavingsFollowup;prior:SavingsReviewPrior|null;date:string}|{kind:'composed_report';sections:CompositionSection[];revisionInfo?:CompositionRevisionInfo;alternatives?:true;scenarioCriterion?:ScenarioCriterionSelection;scenarioCollection?:{kind:'append'|'remove'|'restore';previousCount:number;removed?:number[]}}|
  {kind:'loan';input:LoanDraft;inputs:LoanInput[];goalRelated?:GoalRelated}|{kind:'calculation';input:GeneralCalculatorInput;obligationSource?:RegistrySource;goal?:{draft:GoalDraft;execution:GoalExecution};scenarioOrigin?:'manual'}|
  {kind:'loan_comparison';inputs:LoanInput[];criterion:'interest'|'total_paid'|'payment';objective:'min'|'max'}|
  {kind:'deposit_comparison';inputs:DepositInput[];scenarios:string[];criterion:'interest'|'net_return'|'value';objective:'min'|'max';differentTerms?:true;capitalizationVariants?:true}|
  {kind:'calculation_comparison';inputs:GeneralCalculatorInput[];scenarios:string[];goalRelated?:GoalRelated};
export type Prepared=Header&Work;
export type ReportRead={query:Query;presentation:Presentation;monthlyEvidence?:true};
export type GraphReader=((read:ReportRead)=>Promise<WidgetResult>)&{reviewSavings?:(request:SavingsFollowup,source:SavingsPlanSource)=>Promise<SavingsReviewResult>;readCohort?:(request:RefundCohortRead)=>Promise<AggregateResult>;readSpecialized?:(request:SpecializedRead)=>Promise<SpecializedResult>};
export type GraphReadSnapshot=(run:(read:GraphReader)=>Promise<CompositionResult[]>)=>Promise<CompositionResult[]>;
export type CompositionSection=BoundCalculationSection|BoundLoanSection|EducationSection|({key:string;presentation:Presentation}&(
 {kind:'unavailable';code:UnavailableSectionCode}|
 {kind:'blocked';after:string[];deferred?:{quote:string;step:ReportStep}}|
 {kind:'contract_terms';terms:ContractTerms}|
 {kind:'goal';draft:GoalDraft;bindings:CompositionBinding[];asOf:string}|
 {kind:'refund_cohort';request:RefundCohortRead}|
 {kind:'specialized_read';request:SpecializedRead}|
 {kind:'public_bank_scenario';scenario:PublicBankScenario;date:string}|
 {kind:'monthly_report';request:MonthlyReportRequest;global:GlobalSnapshot}|{kind:'savings_review';request:SavingsFollowup;prior:SavingsReviewPrior|null;date:string;sourceStep?:string;sourceSteps?:string[]}|{kind:'read';query:Query;bindings?:CompositionBinding[];asOf?:string}|{kind:'calculation';input:GeneralCalculatorInput;obligationSource?:RegistrySource}|{kind:'loan';inputs:LoanInput[]}));
/** Authenticated pending state; these sections are not executable Work. */
export type PendingLoanSection={kind:'pending_loan';key:string;calculator:'loan';input:LoanDraft;presentation:Presentation;requirePayment?:true};
export type PendingReadSection={kind:'pending_read';key:string;draft:ReadDraft;presentation:Presentation};
export type CompositionDraftSection=CompositionSection|PendingLoanSection|PendingReadSection;
export type CompositionDraft={kind:'composed_report';version:'cashneuro-composition-draft/1';sections:CompositionDraftSection[];
 presentation:Presentation;date:string;timezone:string|null;generation:string;global:GlobalSnapshot;dataRevision:string;accessRevision:string;parent?:string|null;revisionInfo?:CompositionRevisionInfo;alternatives?:true;scenarioCriterion?:ScenarioCriterionSelection};
export type CompositionQuestion={step:number;count:number}&({calculator:BoundCalculationSection['calculator']|'loan'}|{action:'read'|'goal'});
export type CompositionResult={key:string}&(
 {kind:'error';code:CompositionErrorCode}|{kind:'explanation';text:string}|{kind:'refund_cohort';result:AggregateResult}|{kind:'specialized_read';result:SpecializedResult}|{kind:'monthly_report';answer:Answer}|{kind:'savings_review';review:SavingsReviewResult}|
 {kind:'contract_terms';terms:ContractTerms}|{kind:'goal';draft:GoalDraft;execution:GoalExecution;result:GeneralCalculatorResult;facts:Fact[]}|
 {kind:'public_bank_scenario';sources?:FinancialSourcesResult;application:PublicBankApplication}|
 {kind:'read';result:WidgetResult;query?:Query;facts?:Fact[];savingsPlan?:SavingsReviewBaseline[]}|{kind:'calculation';result:GeneralCalculatorResult}|{kind:'loan';results:LoanResult[]}|
 {kind:'bound_calculation';result:GeneralCalculatorResult;facts:Fact[]}|{kind:'bound_loan';result:LoanResult;facts:Fact[]});
export type Outcome={kind:'read';result:WidgetResult;savingsPlan?:SavingsReviewBaseline[]}|{kind:'loan';results:LoanResult[]}|{kind:'calculation';result:GeneralCalculatorResult}|
  {kind:'source';result:FinancialSourcesResult;publicBank?:PublicBankApplication;application?:{kind:'missing';message:string}|{kind:'loan';results:LoanResult[]}|{kind:'calculation_comparison';results:GeneralCalculatorResult[]}}|{kind:'calculation_comparison';results:GeneralCalculatorResult[]}|
  {kind:'read_report';results:WidgetResult[];unavailable?:ReadReportFailure[]}|{kind:'composed_report';sections:CompositionResult[]}|
  {kind:'proposal';proposal:AssistantProposal}|{kind:'budgets';result:BudgetReadResult}|{kind:'monthly_report';answer:Answer}|{kind:'savings_review';review:SavingsReviewResult}|({kind:'loan_comparison';results:LoanResult[]}&RankedValues)|({kind:'deposit_comparison';results:DepositResult[]}&RankedValues);
export type Preparation={status:'ready';state:State;task:Prepared}|
  {status:'waiting';state:State;code:string;missing:string[];composition?:CompositionQuestion;goalMessage?:string}|
  {status:'explanation';state:State;subject:Extract<Intent,{action:'explain'}>['parameters']['subject'];historical:StoredTask|null;detail?:Presentation['detail']}|
  {status:'unsupported';state:State;code:string};
export type CompiledTask={intent:Intent;preparation:Preparation};
export class PreparationError extends TypeError {readonly code:string;constructor(code:string){super(code);this.code=code;}}
function publicBankMissingCode(scenario:PublicBankScenario){
 return scenario.amountMinor===null?scenario.months===null?'TASK_PUBLIC_BANK_AMOUNT_AND_TERM_REQUIRED':'TASK_PUBLIC_BANK_AMOUNT_REQUIRED':'TASK_PUBLIC_BANK_TERM_REQUIRED';
}
function fail(code:string):never{throw new PreparationError(code);}
const clone=<T>(value:T):T=>structuredClone(value);
const sameScope=(a:TaskScope,b:TaskScope)=>Object.keys(a).every(k=>a[k as keyof TaskScope]===b[k as keyof TaskScope]);
function check(state:State,env:Environment){
 const scope=emptyTaskBook(env.scope).scope;
 if(state.version!=='cashneuro-task-state-prototype/1'||!sameScope(state.scope,scope))fail('TASK_SCOPE_MISMATCH');
 uuid(env.requestId);globalSnapshot(env.global);parseOperationsFilter({from:env.date,through:env.date});
 if(!env.dataRevision||!env.accessRevision||!env.question||env.question.length>2000)fail('TASK_ENV_INVALID');
}
export function emptyState(scope:TaskScope):State {
 const book=emptyTaskBook(scope);return {version:'cashneuro-task-state-prototype/1',scope:book.scope,revision:0,book,history:[],active:null,pending:null,running:null,failure:null};
}
function lookup(state:State,handle:string):{task:StoredTask;variant:number|null}{
 const match=/^(t[1-9][0-9]*)(?:_v([1-9][0-9]*))?$/.exec(handle);if(!match)fail('TASK_REFERENCE_INVALID');
 const task=state.history.find(t=>t.handle===match[1]);if(!task)fail('TASK_REFERENCE_INVALID');
 const variant=match[2]?Number(match[2])-1:null;
 if(variant!==null&&(task.kind==='loan'?!task.results[variant]:!scenarioVariant(task,variant)))fail('TASK_REFERENCE_INVALID');
 return {task,variant};
}
function calculationReference(ref:{task:StoredTask;variant:number|null}):CalculatorInput|null{
 return ref.variant===null?independentScenario(ref.task):scenarioVariant(ref.task,ref.variant);
}
function variantCalculation(ref:{task:StoredTask;variant:number|null}):CalculationTask|null{
 if(ref.variant===null||ref.task.kind==='loan')return null;
 const input=scenarioVariant(ref.task,ref.variant);
 if(!input||input.kind==='loan')return null;
 const {kind,...rest}=input;
 return {handle:ref.task.handle,requestId:ref.task.requestId,dataRevision:ref.task.dataRevision,kind:'calculation',calculator:kind,input:rest,result:calculateFinancial(input) as GeneralCalculatorResult,...(kind==='cashflow_calendar'?{scenarioOrigin:'manual' as const}:{})};
}
function selected(state:State,binding:Binding):StoredTask|null{
 if(binding.mode==='new')return null;
 if(binding.mode==='answer'){
  if(!state.pending||state.pending.handle!==binding.clarification||binding.option!==null)fail('TASK_CLARIFICATION_REFERENCE_INVALID');
  return state.pending.parent?lookup(state,state.pending.parent).task:null;
 }
 const handle=binding.mode==='reference'?binding.handle:state.active;
 if(!handle)fail('TASK_CONTEXT_MISSING');return lookup(state,handle).task;
}
function wait(state:State,_env:Environment,draft:Draft,parent:string|null,code:string,missing:string[]):Preparation{
 const next=clone(state);next.revision++;next.pending={handle:'q'+next.revision,draft:clone(draft),parent};next.running=null;next.failure=null;
 if(parent===null)next.active=null;
 return {status:'waiting',state:next,code,missing};
}
/** Bound fields come from previous facts, never from clarification. */
function compositionMissing(section:BoundCalculationSection):string[]{
 const bound=new Set(section.bindings.map(binding=>binding.field));
 const missing=calculationMissing(section.calculator,section.input).filter(field=>!bound.has(field));
 if(section.calculator==='cashflow_calendar'&&bound.has('entries')&&section.input.scheduleAnchors===undefined)missing.push('scheduleAnchors');
 return missing;
}
export function compositionPendingTarget(draft:CompositionDraft){
 for(const [index,section]of draft.sections.entries()){
  if(section.kind==='pending_read')return {section,missing:['metric'],step:index+1,count:draft.sections.length};
  if(section.kind==='goal'){
   const plan=section.bindings.length?null:goalPlan(section.draft);
   const missing=plan?'missing' in plan?plan.missing:[]:goalMissing(section.draft).filter(field=>!section.bindings.some(binding=>binding.field===field));
   if(missing.length)return {section,missing,step:index+1,count:draft.sections.length};
   continue;
  }
  if(section.kind!=='bound_calculation'&&section.kind!=='pending_loan'&&section.kind!=='bound_loan')continue;
  const missing=section.kind==='pending_loan'?[...missingLoanFields(section.input),...(section.requirePayment&&!section.input.payment?['payment']:[])]:section.kind==='bound_loan'?
   missingLoanFields(section.input).filter(field=>!section.bindings.some(binding=>binding.field===field)):compositionMissing(section);
  if(missing.length)return {section,missing,step:index+1,count:draft.sections.length};
 }
 return null;
}
function compositionQuestion(target:NonNullable<ReturnType<typeof compositionPendingTarget>>):CompositionQuestion{
 return {step:target.step,count:target.count,...(target.section.kind==='pending_read'?{action:'read' as const}:target.section.kind==='goal'?{action:'goal' as const}:{calculator:target.section.calculator})};
}
function pendingComposition(state:State,env:Environment,draft:CompositionDraft):Preparation{
 const target=compositionPendingTarget(draft);
 if(!target)fail('TASK_COMPOSITION_DRAFT_INVALID');
 const p=wait(state,env,draft,draft.parent??null,'TASK_COMPOSITION_INPUT_REQUIRED',target.missing);
 if(p.status!=='waiting')fail('TASK_COMPOSITION_DRAFT_INVALID');
 return {...p,composition:compositionQuestion(target)};
}
function finishComposition(state:State,env:Environment,draft:CompositionDraft):Preparation{
 const limit=draft.alternatives?5:maxCompositionSections;
 if(draft.sections.length<2||draft.sections.length>limit||new TextEncoder().encode(JSON.stringify(draft.sections)).length>128*1024)
  return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_LIMIT'};
 if(compositionPendingTarget(draft))return pendingComposition(state,env,draft);
 const sections:CompositionSection[]=draft.sections.map(section=>{
  if(section.kind==='pending_read')return fail('TASK_COMPOSITION_DRAFT_INVALID');
  if(section.kind==='pending_loan')return {key:section.key,kind:'loan',inputs:loanInputs(section.input),presentation:section.presentation};
  if((section.kind==='calculation'||section.kind==='bound_calculation')&&section.obligationSource&&section.obligationSource.revision!==env.dataRevision)fail('TASK_RESULT_STALE');
  if(section.kind!=='bound_calculation')return section;
  let resolved=section.input,source=section.obligationSource;
  if(resolved.registrySelection!==undefined){
   if(section.calculator!=='cashflow_calendar')fail('TASK_OBLIGATION_SELECTION_UNRESOLVED');
   const materialized=materializeRegistryCalendar(resolved,env.registrySnapshot,env.dataRevision,section.bindings.some(b=>b.field==='entries'));resolved=materialized.raw;source=materialized.source;
  }
  if(section.bindings.length)return {...section,input:resolved,...(source?{obligationSource:source}:{})};
  const input=parseCalculatorInput({...resolved,kind:section.calculator});
  if(input.kind==='loan')fail('TASK_COMPOSITION_DRAFT_INVALID');
  return {key:section.key,kind:'calculation',input,presentation:section.presentation,...(source?{obligationSource:source}:{})};
 });
 if(sections.reduce((count,s)=>count+(s.kind==='monthly_report'?3:s.kind==='loan'?s.inputs.length:1),0)>limit||new TextEncoder().encode(JSON.stringify(sections)).length>128*1024)
  return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_LIMIT'};
 if(!compositionBindingsValid({...draft,sections}))return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
 if(draft.alternatives){
  const inputs=sections.map(s=>s.kind==='calculation'&&!s.obligationSource?s.input:s.kind==='loan'&&s.inputs.length===1?s.inputs[0]!:null);
  if(inputs.some(i=>!i)||new Set((inputs as CalculatorInput[]).map(scenarioKey)).size!==inputs.length)
   return {status:'unsupported',state:clone(state),code:'TASK_SCENARIO_ALTERNATIVE_CONFLICT'};
 }
 return start(state,env,{kind:'composed_report',sections,...(draft.revisionInfo?{revisionInfo:draft.revisionInfo}:{}),...(draft.alternatives?{alternatives:true as const}:{}),...(draft.scenarioCriterion?{scenarioCriterion:draft.scenarioCriterion}:{})},draft.presentation,draft.parent??null);
}
function compositionBindingsValid(draft:CompositionDraft){
 if(draft.sections.some((section,index)=>{
  if(section.kind!=='savings_review')return false;
  const keys=savingsReviewSourceSteps(section);
  return !!keys.length&&(section.prior!==null||!!section.sourceSteps&&!!section.sourceStep||canonical(keys)!==canonical(freshSavingsReviewSteps(draft.sections.slice(0,index),section.request)));
 }))return false;
 return !draft.sections.some((section,index)=>(section.kind==='bound_calculation'||section.kind==='bound_loan'||section.kind==='goal'||section.kind==='read'&&section.bindings?.length)&&section.bindings!.some(binding=>{
  const source=draft.sections.slice(0,index).find(part=>part.key===binding.step);
  return !source||!(section.kind==='goal'?supportsGoalCompositionBinding(source,binding,draft.date):section.kind==='bound_loan'?supportsLoanCompositionBinding(source,binding,draft.date):section.kind==='read'?supportsReadCompositionBinding(source,binding,draft.date):supportsCompositionBinding(source,binding,draft.date));
 }));
}
function resumeComposition(state:State,env:Environment,intent:Intent,draft:CompositionDraft):Preparation{
 const target=compositionPendingTarget(draft);
 if(!target||draft.version!=='cashneuro-composition-draft/1')fail('TASK_COMPOSITION_DRAFT_INVALID');
 const unsupported=(code:string):Preparation=>({status:'unsupported',state:clone(state),code});
 if(draft.generation!==env.scope.generation||draft.date!==env.date||draft.timezone!==(env.timezone??null)||
    draft.dataRevision!==env.dataRevision||draft.accessRevision!==env.accessRevision||canonicalGlobal(draft.global)!==canonicalGlobal(env.global))
  return unsupported('TASK_COMPOSITION_CONTEXT_CHANGED');
 if(intent.binding.mode!=='answer'||intent.binding.clarification!==state.pending?.handle||intent.binding.option!==null)
  return unsupported('TASK_COMPOSITION_CLARIFICATION_REQUIRED');
 if(target.section.kind==='goal'){
  if(intent.action!=='goal'||intent.parameters.purpose!==null||intent.presentation.format!=='auto'||intent.presentation.detail!=='normal')
   return unsupported('TASK_COMPOSITION_CLARIFICATION_REQUIRED');
  const section=target.section,resolved=mergeGoal(intent.parameters,env.question,section.draft);
  if(section.bindings.some(binding=>Object.hasOwn(resolved.values,binding.field))||canonical(resolved)===canonical(section.draft))return unsupported('TASK_COMPOSITION_CLARIFICATION_INVALID');
  const next=clone(draft);
  next.sections[target.step-1]={...section,draft:resolved};
  return finishComposition(state,env,next);
 }
 if(target.section.kind==='pending_read'){
  if(intent.action!=='read'||!intent.parameters.metric||intent.parameters.grouping!==null||intent.parameters.comparison!==null||
     intent.parameters.conditions.length||Object.keys(intent.parameters.options).length||
     intent.presentation.format!=='auto'||intent.presentation.detail!=='normal')
   return unsupported('TASK_COMPOSITION_CLARIFICATION_REQUIRED');
  // The missing field is the metric, not a new selection. Compile the exact
  // saved scope with the supplied metric rather than parsing a new period or
  // applying defaults to the clarification text.
  const saved=target.section.draft;
  const query=parseTool({name:'query_finances',metric:intent.parameters.metric,grouping:saved.grouping,comparison:saved.comparison,
   filter:saved.filter,options:saved.options}) as Query;
  const next=clone(draft);
  next.sections[target.step-1]={key:target.section.key,kind:'read',query,presentation:target.section.presentation};
  return finishComposition(state,env,next);
 }
 if(intent.action!=='calculate'||intent.parameters.calculator!==target.section.calculator||
    intent.presentation.format!=='auto'||intent.presentation.detail!=='normal'||!intent.parameters.edits.length||
    intent.parameters.edits.some(edit=>edit.op!=='set'))
  return unsupported('TASK_COMPOSITION_CLARIFICATION_REQUIRED');
 if(!preservesScalarContext(state,env.question,intent))return unsupported('TASK_COMPOSITION_CLARIFICATION_REQUIRED');
 const calculator=target.section.calculator;
 const fields=Object.keys(calculatorCapabilities.find(c=>c.kind===calculator)?.schema.properties??{}).filter(field=>field!=='kind');
 const bindings=target.section.kind==='pending_loan'?[]:target.section.bindings.map(binding=>binding.field);
 if(!preservesCompositionClarification(target.section.input as Record<string,unknown>,target.missing,intent.parameters.edits,env.question,fields,bindings,calculator))
  return unsupported('TASK_COMPOSITION_CLARIFICATION_REQUIRED');
 const correction=intent.parameters.edits.some(edit=>!target.missing.includes(edit.field));
 if(target.section.kind==='pending_loan'||target.section.kind==='bound_loan'){
  // Delegate to the existing loan compiler in an isolated child state.
  // Never publish that child state or let it replace other sections.
  const child=clone(state);
  child.pending={handle:state.pending!.handle,parent:null,draft:{kind:'loan',input:target.section.input}};
  const p=prepareLoan(child,env,intent,null);
  const input=p.status==='ready'&&p.task.kind==='loan'?p.task.input:
   p.status==='waiting'&&p.code==='TASK_INPUT_REQUIRED'&&p.state.pending?.draft.kind==='loan'?p.state.pending.draft.input:null;
  if(!input)return unsupported('TASK_COMPOSITION_CLARIFICATION_INVALID');
  const expected=clone(target.section.input) as Record<string,unknown>;
  for(const edit of intent.parameters.edits)if(edit.op==='set')expected[edit.field]=clone(edit.value);
  const bound=target.section.kind==='bound_loan'?target.section.bindings.map(binding=>binding.field):[];
  if(canonical(expected)!==canonical(input)||missingLoanFields(input).filter(field=>!bound.includes(field)).length>(target.missing.length-(correction?0:1)))
   return unsupported('TASK_COMPOSITION_CLARIFICATION_INVALID');
  const next=clone(draft);
  if(target.section.kind==='bound_loan'){
   // An independently proven explicit change of payment type remains a
   // single variant. Bound fields and all other sections are protected.
   if(!input.payment)return unsupported('TASK_COMPOSITION_CLARIFICATION_INVALID');
   next.sections[target.step-1]={...target.section,input:{...input,payment:input.payment}};
  }else next.sections[target.step-1]={...target.section,input};
  if(!compositionBindingsValid(next))return unsupported('TASK_COMPOSITION_BINDING_UNSUPPORTED');
  return finishComposition(state,env,next);
 }
 let resolved;
 try{resolved=calculatorDraft(intent.parameters,env.question,{kind:'calculation',calculator:target.section.calculator,input:target.section.input});}
 catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);throw error;}
 // Draft helpers may infer optional defaults from a source phrase for a
 // standalone calculation. A clarification is narrower: no other field
 // may be added, erased or changed as a side effect of filling missing.
 const expectedInput=clone(target.section.input);
 for(const edit of intent.parameters.edits)if(edit.op==='set')expectedInput[edit.field]=clone(edit.value);
 if(canonical(expectedInput)!==canonical(resolved.draft.input))return unsupported('TASK_COMPOSITION_CLARIFICATION_INVALID');
 const next=clone(draft),changed={...target.section,input:resolved.draft.input};
 const remaining=compositionMissing(changed);
 const required=new Set(requiredCalculatorFields(target.section.calculator));
 const expectedMissing=[...new Set([...remaining.filter(field=>required.has(field)),...target.section.bindings.map(binding=>binding.field).filter(field=>required.has(field)&&calculationMissing(changed.calculator,changed.input).includes(field))])].sort();
 if(remaining.length>(target.missing.length-(correction?0:1))||resolved.draft.unresolvedFields?.length||
    canonical([...resolved.missing].sort())!==canonical(expectedMissing))
  return unsupported('TASK_COMPOSITION_CLARIFICATION_INVALID');
 next.sections[target.step-1]=changed;
 if(!compositionBindingsValid(next))return unsupported('TASK_COMPOSITION_BINDING_UNSUPPORTED');
 return finishComposition(state,env,next);
}

function savedCompositionGraph(task:Extract<Prepared,{kind:'composed_report'}>,env:Environment,results:readonly CompositionResult[]):SavedCompositionGraph{
 const savingsSources:SavedGraphSavingsSource[]=[];
 let displayIndex=1;
 for(const [index,result] of results.entries()){
  const section=task.sections[index];
  if(section?.kind==='read'&&result.kind==='read'&&result.savingsPlan&&freshSavingsPlanSection([section],section.key))savingsSources.push({step:section.key,displayIndex,query:clone(section.query),result:clone(result.result),savingsPlan:clone(result.savingsPlan)});
  displayIndex+=result.kind==='monthly_report'?(result.answer.report?.sections.length??1):result.kind==='loan'?result.results.length:1;
 }
 return {sections:clone(task.sections),...(task.sections.some(section=>section.kind==='read'&&section.query.options?.groupFilter)?{groupFilterRevision:true as const}:{}),...(savingsSources.length?{savingsSources}:{}),presentation:clone(task.presentation),date:env.date,timezone:env.timezone??null,generation:env.scope.generation,global:clone(env.global),accessRevision:env.accessRevision,errors:results.flatMap(r=>{const code=compositionResultIssue(r);return code?[{key:r.key,code}]:[];}),...(task.alternatives?{alternatives:true as const}:{}),...(task.scenarioCriterion?{scenarioCriterion:task.scenarioCriterion}:{})};
}
/** The existing authenticated checkpoint has a hard 2 MiB byte limit. Keep
 * all graph definitions that fit; preferentially discard oldest optional
 * graph snapshots, never the existing history/result or pending draft. */
function trimCompositionGraphs(state:State){
 const encoder=new TextEncoder(),limit=2*1024*1024-256;
 let bytes=encoder.encode(JSON.stringify(state)).length;
 if(bytes<=limit)return;
 for(const task of state.history)if(task.kind==='composed_report'&&task.graph){
  bytes-=encoder.encode(JSON.stringify(task.graph)).length;delete task.graph;
  if(bytes<=limit)return;
 }
 for(const task of state.history)if((task.kind==='deposit_comparison'||task.kind==='calculation_comparison')&&task.variantInputs){
  bytes-=encoder.encode(JSON.stringify(task.variantInputs)).length;delete task.variantInputs;
  if(bytes<=limit)return;
 }
 if(state.failedComposition&&bytes>limit)delete state.failedComposition;
}
type ReportCompilationOptions={quoted:boolean;dependent:boolean;financialDependency:boolean;education?:ReturnType<typeof educationCompositionParts>;blocked?:ReadonlyMap<string,string[]>;capitalProof?:ReadonlySet<string>|null};
function appendCompositionSteps(state:State,env:Environment,sections:CompositionDraftSection[],steps:readonly ReportStep[],clauses:readonly string[],options:ReportCompilationOptions):Extract<Preparation,{status:'unsupported'}>|null{
 const {quoted,dependent,financialDependency,education,blocked,capitalProof}=options;
 for(const [index,step] of steps.entries()){
  const question=clauses[index]!;
  if(education?.roles[index]&&step.intent.action!=='explain')
   return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
  if(step.intent.action==='unavailable'){
   sections.push({key:step.key,kind:'unavailable',code:unavailableSectionCodes[step.intent.parameters.reason],presentation:step.intent.presentation});continue;
  }
  const prerequisites=blocked?.get(step.key);
  if(prerequisites){sections.push({key:step.key,kind:'blocked',after:prerequisites,deferred:{quote:question,step:clone(step)},presentation:step.intent.presentation});continue;}
  if(step.intent.action==='source'&&step.intent.parameters.kind==='bank_offer_scenario'){
   if(!quoted||step.after.length||step.bindings.length)return {status:'unsupported',state:clone(state),code:'TASK_EVIDENCE_MISSING'};
   const scenario=publicBankScenarioSelection(step.intent.parameters,question);
   sections.push({key:step.key,kind:'public_bank_scenario',scenario,date:env.date,presentation:step.intent.presentation});continue;
  }
  if(step.intent.action==='contract'){
   if(quotedRateRange(question))return {status:'unsupported',state:clone(state),code:'TASK_PUBLIC_BANK_RATE_REQUIRED'};
   if(!quoted||step.after.length||step.bindings.length||!contractEvidenceSignal(question)||step.intent.presentation.format!=='auto'||step.intent.presentation.detail!=='normal')
    return {status:'unsupported',state:clone(state),code:'TASK_EVIDENCE_MISSING'};
   const compiled=prepareTask(emptyState(env.scope),{...env,question},{...step.intent,action:'calculate'});
   const term=compiled.status==='ready'&&compiled.task.parent===null?(compiled.task.kind==='calculation'?compiled.task.input:
    compiled.task.kind==='loan'&&compiled.task.inputs.length===1?compiled.task.inputs[0]:null):null;
   if(!term||!isContractTerms(term)||!validContractTerms(term))
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_INPUT_REQUIRED'};
   sections.push({key:step.key,kind:'contract_terms',terms:term,presentation:step.intent.presentation});continue;
  }
  if(step.intent.action==='goal'){
   if(!quoted||!goalRequestSignal(question)||step.intent.presentation.format!=='auto'||step.intent.presentation.detail!=='normal'||
    compositionReference(question)!==!!step.bindings.length)
    return {status:'unsupported',state:clone(state),code:'TASK_GOAL_SCOPE_UNRESOLVED'};
   const draft=mergeGoal(step.intent.parameters,question),edges=new Set(step.bindings.map(binding=>binding.step));
   if(edges.size!==step.after.length||step.after.some(key=>!edges.has(key))||step.bindings.some(binding=>{
    const source=sections.find(node=>node.key===binding.step);
    return !source||Object.hasOwn(draft.values,binding.field)||binding.field==='monthlyIncomeRubles'&&!!draft.netIncome||!supportsGoalCompositionBinding(source,binding,env.date);
   }))return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
   sections.push({key:step.key,kind:'goal',draft,bindings:clone(step.bindings),asOf:env.date,presentation:step.intent.presentation});continue;
  }
  if(step.bindings.some(binding=>binding.field===contractField)){
   const binding=step.bindings[0]!,source=sections.find(node=>node.key===binding.step);
   if(!quoted||step.intent.action!=='calculate'||step.after.length!==1||step.after[0]!==binding.step||step.bindings.length!==1||
    binding.fact!==contractFact||source?.kind!=='contract_terms'||step.intent.parameters.calculator!==source.terms.kind||!compositionReference(question)||
    step.intent.presentation.format!=='auto'||step.intent.presentation.detail!=='normal')
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
   const {kind,...input}=source.terms,scenarioField=contractScenarioField(source.terms);
   if(step.intent.parameters.edits.some(edit=>edit.op!=='set'||edit.field!==scenarioField))
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_CONFLICT'};
   if(kind==='loan'){
    const {kind:_,...loan}=source.terms as LoanInput;
    sections.push({key:step.key,kind:'bound_loan',calculator:kind,input:loan,bindings:clone(step.bindings),asOf:env.date,presentation:step.intent.presentation});continue;
   }
   const compiled=calculatorDraft(step.intent.parameters,question,{kind:'calculation',calculator:kind,input});
   const terms=compiled.input;
   if(!terms||!isContractTerms(terms)||!contractScenarioMatches(source.terms,terms))
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_CONFLICT'};
   sections.push({key:step.key,kind:'bound_calculation',calculator:kind,input:compiled.draft.input,bindings:clone(step.bindings),asOf:env.date,presentation:step.intent.presentation});continue;
  }
  if(step.intent.action==='monthly_report'||step.intent.action==='savings_review'){
   const fresh=step.intent.action==='savings_review'?freshSavingsFollowup(question):null;
   if(step.intent.action==='savings_review'&&fresh){
    const keys=freshSavingsReviewSteps(sections,fresh);
    if(!keys.length||step.after.length||step.bindings.length||step.intent.binding.mode!=='new'||step.intent.parameters.requestQuote!==question||step.intent.presentation.format!=='auto'||step.intent.presentation.detail!=='normal')return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
    sections.push({key:step.key,kind:'savings_review',request:fresh,prior:null,...(keys.length===1?{sourceStep:keys[0]!}:{sourceSteps:keys}),date:env.date,presentation:step.intent.presentation});continue;
   }
   if(step.after.length||step.bindings.length)return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
   const p=prepareTask(state,{...env,question},step.intent);
   if(p.status!=='ready'||p.task.kind!==step.intent.action)return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
   const t=p.task;
   sections.push(t.kind==='monthly_report'?{key:step.key,kind:t.kind,request:t.request,global:t.global,presentation:t.presentation}:{key:step.key,kind:t.kind,request:t.request,prior:t.prior,date:t.date,presentation:t.presentation});continue;
  }
  if(step.intent.action==='explain'){
   const subject=step.intent.parameters.subject;
   if(subject.kind==='aggregate_read'||subject.kind==='specialized_read'){
    if(!quoted||step.after.length||step.bindings.length||step.intent.presentation.format!=='auto'||step.intent.presentation.detail!=='normal')
     return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
    if(subject.kind==='specialized_read'){
     const request=resolveSpecializedRead(subject,{...env,question});
     sections.push({key:step.key,kind:'specialized_read',request,presentation:step.intent.presentation});continue;
    }
    const request=resolveAggregateSubject(subject,{...env,question});
    if(request.mode==='cohort_refund_share'){
     sections.push({key:step.key,kind:'refund_cohort',request,presentation:step.intent.presentation});continue;
    }
    if(request.mode!=='daily_without_largest')return {status:'unsupported',state:clone(state),code:'TASK_ADAPTER_NOT_IN_PILOT'};
    sections.push({key:step.key,kind:'specialized_read',request:{kind:'scoped_selection',...request},presentation:step.intent.presentation});continue;
   }
   const section=compileEducationSection(question,step,sections);
   if(!section)return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
   sections.push(section);continue;
  }
  if((financialDependency||quoted)&&compositionReference(question)!==!!step.bindings.length)
   return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_DEPENDENCY_REQUIRED'};
  if(step.after.length||step.bindings.length){
   // Only a locally proved destination can use an explicit capital edge.
   const checkedBindings:CompositionBinding[]=step.bindings.map(b=>capitalProof?.has(step.key)&&(explicitCapitalFields as readonly string[]).includes(b.field)?{...b,explicitCapital:true as const}:b);
   const dependencies=[...new Set(step.bindings.map(binding=>binding.step))];
   if(!step.bindings.length||dependencies.length!==step.after.length||step.after.some(key=>!dependencies.includes(key))||
     !['calculate','read'].includes(step.intent.action)||
     step.intent.presentation.format!=='auto'||step.intent.presentation.detail!=='normal'||
     checkedBindings.some(binding=>{
      const source=sections.find(section=>section.key===binding.step);
      return !source||!(step.intent.action==='read'?supportsReadCompositionBinding(source,binding,env.date):step.intent.action==='calculate'&&step.intent.parameters.calculator==='loan'?
       supportsLoanCompositionBinding(source,binding,env.date):supportsCompositionBinding(source,binding,env.date));
     }))return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
   if(step.intent.action==='read'){
    const roles=dependentAmountFilterRoles(question);
    const p=prepareTask(state,{...env,question},step.intent);
    if(p.status!=='ready'||p.task.kind!=='read'||p.task.parent!==null||p.task.node.query.filter.amountBasis==='signed_operation'||
     roles.length!==step.bindings.length||step.bindings.some(binding=>!roles.includes(binding.field)))
     return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
    // Independently compiled literal/global bounds remain in the base filter.
    sections.push({key:step.key,kind:'read',query:p.task.node.query,bindings:clone(step.bindings),asOf:env.date,presentation:step.intent.presentation});
    continue;
   }
   if(step.intent.action!=='calculate')fail('TASK_COMPOSITION_BINDING_UNSUPPORTED');
   const boundFields=step.bindings.map(binding=>binding.field);
   if(step.intent.parameters.edits.some(edit=>boundFields.includes(edit.field)))
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_CONFLICT'};
   const p=prepareTask(state,{...env,question},step.intent);
   if(step.intent.parameters.calculator==='loan'){
    const d=p.status==='waiting'?p.state.pending?.draft:null;
    if(p.status!=='waiting'||p.code!=='TASK_INPUT_REQUIRED'||d?.kind!=='loan'||!d.input.payment||
       d.unresolvedFields?.length||p.state.pending?.parent!==null||boundFields.some(field=>!p.missing.includes(field)))
     return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_INPUT_REQUIRED'};
    sections.push({key:step.key,kind:'bound_loan',calculator:'loan',input:{...d.input,payment:d.input.payment},bindings:clone(step.bindings),asOf:env.date,presentation:step.intent.presentation});
    continue;
   }
   // Bind a declared scalar input even when it is optional. For example,
   // a deposit without a literal addition is otherwise already executable.
   // No existing value or explicit zero may be replaced by a dependency.
   const calculator=step.intent.parameters.calculator;
   const capability=calculatorCapabilities.find(entry=>entry.kind===calculator);
   const fields=capability?.schema.properties??{};
   let draft:CalculationDraft|undefined,registrySource:RegistrySource|undefined;
   if(p.status==='waiting'&&p.code==='TASK_INPUT_REQUIRED'&&p.state.pending?.draft.kind==='calculation'&&
     p.state.pending.parent===null&&!p.state.pending.draft.unresolvedFields?.length)draft=p.state.pending.draft;
   else if(p.status==='ready'&&p.task.kind==='calculation'&&p.task.parent===null){
    const {kind,...input}=p.task.input;draft={kind:'calculation',calculator:kind,input};registrySource=p.task.obligationSource;
   }
   if(!draft||draft.calculator!==step.intent.parameters.calculator||
     boundFields.some(field=>!Object.hasOwn(fields,field)||Object.hasOwn(draft!.input,field)))
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_INPUT_REQUIRED'};
   sections.push({key:step.key,kind:'bound_calculation',calculator:draft.calculator,input:draft.input,bindings:clone(checkedBindings),asOf:env.date,presentation:step.intent.presentation,...(registrySource?{obligationSource:registrySource}:{})});
   continue;
  }
  const p=prepareTask(state,{...env,question},step.intent);
  if(p.status==='waiting'){
   const draft=p.state.pending?.draft;
   if(!dependent&&p.code==='TASK_INPUT_REQUIRED'&&draft?.kind==='read'&&draft.metric===null&&
     p.state.pending?.parent===null&&step.intent.action==='read'&&p.missing.length===1&&p.missing[0]==='metric'){
    sections.push({key:step.key,kind:'pending_read',draft,presentation:step.intent.presentation});
    continue;
   }
   if(p.code==='TASK_INPUT_REQUIRED'&&draft?.kind==='loan'&&(!dependent||!!draft.input.payment)&&!draft.unresolvedFields?.length&&
     p.state.pending?.parent===null&&step.intent.action==='calculate'&&step.intent.presentation.format==='auto'&&step.intent.presentation.detail==='normal'){
    sections.push({key:step.key,kind:'pending_loan',calculator:'loan',input:draft.input,presentation:step.intent.presentation});
    continue;
   }
   if(p.code!=='TASK_INPUT_REQUIRED'||draft?.kind!=='calculation'||draft.unresolvedFields?.length||
     p.state.pending?.parent!==null||step.intent.action!=='calculate'||step.intent.presentation.format!=='auto'||step.intent.presentation.detail!=='normal')
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_INPUT_REQUIRED'};
   sections.push({key:step.key,kind:'bound_calculation',calculator:draft.calculator,input:draft.input,bindings:[],asOf:env.date,presentation:step.intent.presentation});
   continue;
  }
  if(p.status!=='ready'||p.task.parent!==null)
   return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
  const task=p.task,header={key:step.key,presentation:task.presentation};
  if(step.intent.action==='read'&&task.kind==='read')sections.push({...header,kind:'read',query:task.node.query});
  else if(step.intent.action==='calculate'&&(task.kind==='calculation'||task.kind==='loan')){
   if(task.presentation.format!=='auto'||task.presentation.detail!=='normal')
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_PRESENTATION_UNSUPPORTED'};
   sections.push(task.kind==='calculation'?{...header,kind:'calculation',input:task.input,...(task.obligationSource?{obligationSource:task.obligationSource}:{})}:{...header,kind:'loan',inputs:task.inputs});
  }else return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
 }
 return null;
}

function prepareCompositionRevision(state:State,env:Environment,intent:Extract<Intent,{action:'report'}>):Preparation{
 const unsupported=(code='TASK_COMPOSITION_REVISION_TARGET'):Preparation=>({status:'unsupported',state:clone(state),code});
 const {revision,steps}=intent.parameters,binding=intent.binding;
 if(state.pending||state.running||binding.mode!=='continue'&&binding.mode!=='reference'||binding.conditions!=='pin')return unsupported();
 const named=revisionReportHandle(env.question);
 if(binding.mode==='reference'&&named!==binding.handle||binding.mode==='continue'&&named)return unsupported();
 const saved=selectedRevisionGraph(state,binding.mode==='reference'?binding.handle:null);
 if(!saved)return unsupported('TASK_COMPOSITION_REVISION_UNAVAILABLE');
 const {graph}=saved;
 // Old filters never override a changed access or UI scope. A new data
 // revision is allowed only by a new explicit revision request; every read
 // will then be performed on the new guarded snapshot.
 if(graph.generation!==env.scope.generation||graph.accessRevision!==env.accessRevision||graph.timezone!==(env.timezone??null)||canonicalGlobal(graph.global)!==canonicalGlobal(env.global))
  return unsupported('TASK_COMPOSITION_CONTEXT_CHANGED');
 const source=graph.sections;
 if(source.length<2||source.length>maxCompositionSections)return unsupported('TASK_COMPOSITION_REVISION_UNAVAILABLE');
 const refreshed=saved.dataRevision!==env.dataRevision||graph.date!==env.date;
 const sections:CompositionDraftSection[]=clone(source);
 // Preserve raw registry selections, not previously materialized dated
 // flows or matched bank operations. Recompile them at the new revision.
 for(const [i,s] of sections.entries()){
  if(s.kind==='read'&&s.bindings?.length||s.kind==='bound_loan'||s.kind==='bound_calculation'||s.kind==='goal')s.asOf=env.date;
  if(s.kind==='monthly_report')s.request.observedThrough=s.request.through<env.date?s.request.through:env.date;
  if(s.kind==='savings_review')s.date=env.date;
  if(s.kind==='public_bank_scenario')s.date=env.date;
  if((s.kind==='calculation'||s.kind==='bound_calculation')&&s.obligationSource){
   const raw=s.obligationSource.registryDraft;
   if(!raw){if(refreshed)return unsupported('TASK_RESULT_STALE');continue;}
   sections[i]={key:s.key,kind:'bound_calculation',calculator:'cashflow_calendar',input:clone(raw),bindings:s.kind==='bound_calculation'?clone(s.bindings):[],asOf:env.date,presentation:s.presentation};
  }
 }
 const edited:string[]=[];
 if(revision==='retry'){
  if(steps.length||!revisionRetry(env.question))return unsupported();
 }else if(revision==='replace'){
  const quotes=revisionQuotes(env.question,steps);
  if(graph.alternatives||!reportReplacementSignal(env.question)||!quotes?.length)return unsupported();
  const replacements=new Map<string,{step:ReportStep;quote:string}>();
  for(const [index,step] of steps.entries()){
   const quote=quotes[index]!,target=resolveRevisionSection(quote,graph),section=target&&source[target.index];
   if(!section||(section.kind!=='unavailable'&&section.kind!=='blocked')||section.key!==step.key||target.handle&&target.handle!==saved.handle||
    step.intent.binding.mode!=='new'||step.intent.presentation.format!=='auto'||step.intent.presentation.detail!=='normal'||
    !['read','calculate','explain','monthly_report','savings_review','goal','contract','source'].includes(step.intent.action)||
    canonical([...step.after].sort())!==canonical(section.kind==='blocked'?[...section.after].sort():[]))return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
   replacements.set(step.key,{step,quote:replacementBody(quote)});
  }
  const compiled:CompositionDraftSection[]=[];
  const affected=new Set(affectedCompositionSections(source,[...replacements.keys()]).map(index=>source[index-1]!.key));
  // All original reads remain pinned. Fresh sections use the ordinary
  // compiler and can only depend on preceding sections of this same graph.
  const isolated=emptyState(env.scope);
  for(const section of sections){
   const replacement=replacements.get(section.key);
   const deferred=section.kind==='blocked'&&affected.has(section.key)?section.deferred:null;
   const candidate=replacement??deferred;
   if(!candidate){compiled.push(section);continue;}
   if(!replacement&&section.kind==='blocked'&&section.after.some(key=>compiled.some(s=>s.key===key&&(s.kind==='blocked'||s.kind==='unavailable')))){
    compiled.push(section);continue;
   }
   const restored=restoreReportStep(candidate.step,candidate.quote,compiled);
   if(!restored){if(replacement)return unsupported('TASK_COMPOSITION_BINDING_UNSUPPORTED');compiled.push(section);continue;}
   const count=compiled.length;
   let rejected:ReturnType<typeof appendCompositionSteps>;
   try{rejected=appendCompositionSteps(isolated,env,compiled,[restored.step],[candidate.quote],{
    quoted:true,dependent:restored.step.after.length>0,financialDependency:restored.step.bindings.length>0,capitalProof:restored.capitalProof,
   });}catch(error){
    if(replacement||!(error instanceof TypeError)||!/^TASK_|^CALCULATOR_/u.test(error.message))throw error;
    rejected=unsupported('TASK_COMPOSITION_BINDING_UNSUPPORTED') as Extract<Preparation,{status:'unsupported'}>;
   }
   if(rejected){
    compiled.length=count;
    if(replacement)return rejected;
    compiled.push(section);continue;
   }
   if(replacement)edited.push(section.key);
  }
  sections.splice(0,sections.length,...compiled);
 }else if(revision==='edit'){
  const quotes=revisionQuotes(env.question,steps);
  if(!quotes||!steps.length)return unsupported();
  for(const [i,step] of steps.entries()){
   const quote=quotes[i]!,target=resolveRevisionSection(quote,graph),original=target&&source[target.index],section=target&&sections[target.index];
   if(!target||!original||!section||target.handle&&target.handle!==saved.handle||step.key!==section.key||step.after.length||step.bindings.length||step.intent.binding.mode!=='new'||step.intent.presentation.format!=='auto'||step.intent.presentation.detail!=='normal')return unsupported();
   const change=step.intent;
   if(section.kind==='read'){
    if(change.action!=='read'||change.parameters.conditions.some(c=>c.op==='use_current'||c.field==='amount'&&section.bindings?.length))return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    const p=change.parameters;
    if(p.metric===null&&p.grouping===null&&p.comparison===null&&!p.conditions.length&&!p.groupFilter&&!p.rowSelection&&!Object.keys(p.options).length)return unsupported();
    const child=clone(state);child.running=null;child.failure=null;child.active=null;
    child.pending={handle:'q'+(child.revision+1),parent:null,draft:{kind:'read',metric:section.query.metric,grouping:section.query.grouping,comparison:section.query.comparison,filter:clone(section.query.filter),options:clone(section.query.options??{}),global:clone(env.global)}};
    const prepared=prepareTask(child,{...env,question:quote},{...change,binding:{mode:'answer',clarification:child.pending.handle,option:null}});
    if(prepared.status!=='ready'||prepared.task.kind!=='read')return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    const query=prepared.task.node.query;
    // A changed scope cannot widen fixed operation selection or overwrite
    // a fact-bound amount. All unchanged ordinary filters remain pinned.
    const touched=new Set(p.conditions.map(c=>c.field));
    for(const f of Object.keys(conditionFields) as Condition[])if(!touched.has(f)&&canonicalFilter(pick(query.filter,f))!==canonicalFilter(pick(section.query.filter,f)))return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    sections[target.index]={...section,query};
   }else if(section.kind==='goal'){
    if(change.action!=='goal'||change.parameters.purpose!==null||!change.parameters.edits.length)return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    const updated=mergeGoal(change.parameters,replacementBody(quote),section.draft);
    if(section.bindings.some(binding=>Object.hasOwn(updated.values,binding.field)))return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    sections[target.index]={...section,draft:updated};
   }else if(section.kind==='refund_cohort'){
    if(change.action!=='explain'||change.parameters.subject.kind!=='cohort_edit')return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    const request=resolveCohortEdit(change.parameters.subject,section.request,{...env,question:quote});
    sections[target.index]={...section,request};
   }else if(section.kind==='specialized_read'){
    if(change.action!=='explain'||change.parameters.subject.kind!=='specialized_edit')return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    const request=applySpecializedEdit(section.request,change.parameters.subject,{...env,question:replacementBody(quote)});
    sections[target.index]={...section,request};
   }else if(section.kind==='public_bank_scenario'){
    if(change.action!=='explain'||change.parameters.subject.kind!=='specialized_edit')return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    const scenario=revisePublicBankScenario(section.scenario,change.parameters.subject,replacementBody(quote));
    sections[target.index]={...section,scenario};
   }else{
    const contractBinding=sectionBindings(section).find(binding=>binding.field===contractField);
    if(contractBinding){
     const contract=sections.find(node=>node.key===contractBinding.step);
     if(contract?.kind!=='contract_terms'||change.action!=='calculate'||change.parameters.edits.some(edit=>edit.field!==contractScenarioField(contract.terms)))
      return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    }
    const calculator=sectionCalculator(section);
    if(!calculator||change.action!=='calculate'||change.parameters.calculator!==calculator||!change.parameters.edits.length)return unsupported();
    const prior=revisionCalculatorInput(original);
    if(!prior)return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    // A legacy materialized registry flow has no re-resolvable origin.
    if((section.kind==='calculation'||section.kind==='bound_calculation')&&section.obligationSource)return unsupported('TASK_COMPOSITION_REVISION_UNAVAILABLE');
    const bound=sectionBindings(section).map(b=>b.field),edits=change.parameters.edits;
    const body=graphRevisionTarget(quote,graph)?.body;
    if(body){
     const fields=Object.keys(calculatorCapabilities.find(c=>c.kind===calculator)?.schema.properties??{}).filter(f=>f!=='kind'&&!bound.includes(f));
     const proof=resolveContextEdits(calculator,revisionProofQuestion(calculator,body),fields,[],prior);
     if(proof.kind==='conflict'||proof.kind==='resolved'&&!matchesContextEdits(proof.edits,edits))
      return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    }
    if(edits.some(e=>bound.includes(e.field)||e.op==='set'&&!sourceOccurrences(e.quote,quote).length||e.op==='clear'&&!Object.hasOwn(prior,e.field)))return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
    const input=clone(prior) as Record<string,unknown>;
    for(const e of edits){if(e.op==='set')input[e.field]=clone(e.value);else delete input[e.field];}
    if(calculator==='loan'){
     if(hasMonthlyRateBasis(quote))return unsupported('TASK_ANNUAL_RATE_BASIS_REQUIRED');
     if(ambiguousLoanTreatment(quote,true))return unsupported('TASK_LOAN_INTEREST_TREATMENT_REQUIRED');
     const draft=input as LoanDraft;
     if(section.kind==='bound_loan'){
      if(!draft.payment)return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
      sections[target.index]={...section,input:{...draft,payment:draft.payment}};
     }else{
      if(section.kind!=='loan')return unsupported();
      try{sections[target.index]=missingLoanFields(draft).length||graph.alternatives&&!draft.payment?{key:section.key,kind:'pending_loan',calculator:'loan',input:draft,presentation:section.presentation,...(graph.alternatives?{requirePayment:true as const}:{})}:{...section,inputs:loanInputs(draft)};}catch(error){if(error instanceof TypeError)return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');throw error;}
     }
    }else{
     const resolved=calculatorDraft(change.parameters,quote,{kind:'calculation',calculator,input:clone(prior)},calculator==='financial_expression'&&body?revisionProofQuestion(calculator,body):quote);
     // The shared compiler may infer defaults for a new task. Revisions
     // may only change explicitly supplied fields, including ordered arrays.
     if(JSON.stringify(resolved.draft.input)!==JSON.stringify(input)||resolved.draft.unresolvedFields?.length)return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
     sections[target.index]={key:section.key,kind:'bound_calculation',calculator,input,bindings:clone(sectionBindings(section)),asOf:env.date,presentation:section.presentation};
    }
   }
   edited.push(section.key);
  }
 }else return unsupported();
 const dirty=refreshed||revision==='retry'&&(!!named||!graph.errors.length)?source.map(s=>s.key):revision==='retry'?graph.errors.map(e=>e.key):edited;
 const revisionInfo:CompositionRevisionInfo={mode:revision,edited:source.flatMap((s,i)=>edited.includes(s.key)?[i+1]:[]),affected:affectedCompositionSections(source,dirty),refreshed};
 const draft:CompositionDraft={kind:'composed_report',version:'cashneuro-composition-draft/1',sections,presentation:graph.presentation,date:env.date,timezone:env.timezone??null,generation:env.scope.generation,global:clone(env.global),dataRevision:env.dataRevision,accessRevision:env.accessRevision,parent:saved.handle,revisionInfo,...(graph.alternatives?{alternatives:true as const}:{}),...(graph.scenarioCriterion?{scenarioCriterion:graph.scenarioCriterion}:{})};
 if(!compositionBindingsValid(draft))return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');
 try{return finishComposition(state,env,draft);}catch(error){if(error instanceof PreparationError)throw error;if(error instanceof TypeError&&/^(?:CALCULATOR_|TASK_COMPOSITION_)/u.test(error.message))return unsupported('TASK_COMPOSITION_REVISION_CONFLICT');throw error;}
}

function freezeTask<T>(value:T):T{
 if(value!==null&&typeof value==='object'){
  for(const entry of Object.values(value))freezeTask(entry);
  Object.freeze(value);
 }
 return value;
}
function start(state:State,env:Environment,body:Work,presentation:Presentation,parent:string|null):Preparation{
 const next=clone(state);next.revision++;next.running={requestId:env.requestId,revision:next.revision};
 if(body.kind!=='source'){next.pending=null;next.failure=null;if(parent===null)next.active=null;delete next.failedComposition;}
 else if(body.goalMarket&&(body.goalMarket.selection==='family_rule'||body.goalMarket.draft.related?.refreshRateSelection||body.goalMarket.draft.related?.nisRefreshRequired)){const draft=clone(body.goalMarket.draft);draft.questionFields=[body.goalMarket.selection==='nis'?'mortgage_nis_refresh':draft.related?.kind==='mortgage'?'mortgage_rate':'comparison_rate'];next.pending={handle:'q'+next.revision,draft,parent};next.active=parent;next.failure=null;}
 const recovery=body.kind!=='source'&&body.kind!=='proposal'&&(state.pending||state.active)?{pending:state.pending,active:state.active,globalRevision:env.global.revision,date:env.date,timezone:env.timezone??null}:undefined;
 const task:Prepared=freezeTask(clone({...body,requestId:env.requestId,scope:env.scope,revision:next.revision,dataRevision:env.dataRevision,accessRevision:env.accessRevision,presentation,parent,...(recovery?{recovery}:{})}));
 return {status:'ready',state:next,task};
}
const pick=(filter:OperationsFilter,field:Condition)=>Object.fromEntries(conditionFields[field].filter(k=>Object.hasOwn(filter,k)).map(k=>[k,filter[k]])) as OperationsFilter;
function mergeDraft(filter:OperationsFilter,before:GlobalSnapshot,current:GlobalSnapshot):OperationsFilter{
 if(current.revision<before.revision)fail('TASK_GLOBAL_VERSION_INVALID');
 const result=clone(filter);
 for(const field of Object.keys(conditionFields) as Condition[]){
  const changed=canonicalFilter(pick(before.filter,field))!==canonicalFilter(pick(current.filter,field))||(before.touched[field]??0)!==(current.touched[field]??0);
  if((current.touched[field]??0)<(before.touched[field]??0)||changed&&current.revision===before.revision)fail('TASK_GLOBAL_VERSION_INVALID');
  if(changed){for(const key of conditionFields[field])delete result[key];Object.assign(result,pick(current.filter,field));}
 }
 return result;
}
function readBase(state:State,env:Environment,previous:ReadTask|null,pin:boolean,metric:Query['metric']|null,grouping:Query['grouping']|null,comparison:Query['comparison']|null,edits:ConditionEdit[],initial?:OperationsFilter){
 const index=previous?state.book.nodes.findIndex(n=>n.messageId===previous.requestId):-1;
 if(previous&&index<0)fail('TASK_REFERENCE_INVALID');
 const keep={op:'keep'} as const;
 const decision:TaskDecision={binding:previous?{kind:'reference',handle:'t'+(index+1)}:{kind:'new'},metric:metric?{op:'set',value:metric}:keep,
  grouping:grouping?{op:'set',value:grouping}:keep,comparison:comparison?{op:'set',value:comparison}:keep,edits};
 if(previous)mergeDraft(previous.node.query.filter,previous.node.global,env.global); // validate even for pin
 const global=initial?{...env.global,filter:initial}:pin&&previous?previous.node.global:env.global;
 const resolved=resolveTaskDecision(state.book,env.scope,global,decision,env.requestId);
 if(resolved.status!=='resolved')fail('TASK_'+resolved.reason.toUpperCase());
 // Pinned semantic conditions never pin authority or widen fixed operation IDs.
 const current=env.global.filter.operationIds;
 if(current){
  resolved.query.filter.operationIds=(resolved.query.filter.operationIds??current).filter(id=>current.includes(id));
  // A pinned report may have been created before the current fixed selection.
  // Persist that new restriction so later UI changes cannot widen its scope.
  if(resolved.node.fixedOperationIds===null)resolved.node.fixedOperationIds=[...current];
 }
 resolved.node.query=resolved.query;resolved.node.global=clone(env.global);
 return resolved.node;
}
function expressionEdit(field:Condition,expression:string,env:Environment,base:Query,reference:OperationsFilter={}):ConditionEdit{
 // Issued only by the server's full source parse in this request, not deserializable from model input.
 const grounded=env.readEntityBindings?.question===env.question?env.readEntityBindings.items.filter(v=>v.field===field&&v.expression===expression):[];
 if(grounded.length===1&&env.question.includes(expression))return {field,op:'set',value:parseOperationsFilter(grounded[0]!.value)};
 const bankFieldProved=field==='bank'&&explicitBankRole(env.question,expression);
 const literal=literalReadFilter(field,expression,bankFieldProved?env.ownedBankIds:undefined);
 if(literal){
  if(!sourceOccurrences(expression,env.question).length)fail('TASK_EVIDENCE_MISSING');
  return {field,op:'set',value:parseOperationsFilter(literal)};
 }
 if(field==='amount'&&!env.question.includes(expression))fail('TASK_AMOUNT_LITERAL_REQUIRED');
 if(!['period','postedPeriod','accounts','categories','counterparties'].includes(field))questionQuote(expression,env.question);
 let value:OperationsFilter;
 if(field==='period'||field==='postedPeriod'){
  let period;
  try{period=historicalReadPeriodExpression(expression,env.question,env.date,{from:field==='period'?base.filter.from:base.filter.postedFrom,through:field==='period'?base.filter.through:base.filter.postedThrough},{from:field==='period'?reference.from:reference.postedFrom,through:field==='period'?reference.through:reference.postedThrough});}
  catch(error){if(error instanceof TypeError&&/^(?:TASK_|INVALID_)[A-Z_]+$/.test(error.message))fail(error.message);throw error;}
  value=field==='period'?period:{postedFrom:period.from,postedThrough:period.through};
 }else if(field==='amount')value=assistantAmountLiteral(expression,'absolute_operation');
 else if(['accounts','categories','counterparties'].includes(field)){
  const group=field as 'accounts'|'categories'|'counterparties';let index:number;
  const exclusion=group==='categories'?/^(?:без|кроме|исключая)\s+(.+)$|^(.+?)\s+не трогай$/iu.exec(expression.trim()):null;
  if(exclusion&&!sourceOccurrences(expression,env.question).length)fail('TASK_EVIDENCE_MISSING');
  const name=exclusion?(exclusion[1]??exclusion[2])!:expression;
  const names=group==='categories'&&name.includes('/')?env.catalog.categories.map(item=>{
   const parent=env.catalog.categories.find(category=>category.id===item.parentId);
   return parent?parent.name+' / '+item.name:item.name;
  }):env.catalog[group].map(item=>item.name);
  try{index=sourceNameIndex(group,name,env.question,names);}catch(e){if(e instanceof TypeError&&/^TASK_[A-Z_]+$/.test(e.message))fail(e.message);throw e;}
  const item=env.catalog[group][index]!;
  if(group==='categories'){
   const category=item as Catalog['categories'][number];
   value=exclusion?{...pick(base.filter,'categories'),excludedCategoryIds:[...new Set([...(base.filter.excludedCategoryIds??[]),category.id])]}:
    category.parentId?{categoryIds:[category.parentId],subcategoryIds:[category.id]}:{categoryIds:[category.id]};
  }else value=group==='accounts'?{accountIds:[item.id]}:{counterpartyIds:[item.id]};
 }else if(field==='merchant'){
  const exact=/^(?:"([^"]{1,160})"|«([^»]{1,160})»)$/u.exec(expression);
  value=exact?{merchant:(exact[1]??exact[2])!,merchantExact:true}:{merchant:expression};
 }
 else fail('TASK_CONDITION_ADAPTER_MISSING');
 return {field,op:'set',value:parseOperationsFilter(value)};
}

/** Specialized financial reads use the same atomic condition groups, literal
 * adapters and UI revision merge as normal reports. Only the analytical
 * operation and its additional comparison period are specialized. */
export function resolvePurchaseContext(state:State,env:Environment,input:PurchaseAnalyticsRequest|PurchaseSubject):PurchaseContext{
 const direct='analysis'in input&&!('mode'in input);
 const subject=direct?null:input as PurchaseSubject;
 const prior=subject?.mode==='continue'?state.purchaseContext:undefined;
 if(subject?.mode==='continue'&&(!prior||prior.generation!==env.scope.generation||prior.accessRevision!==env.accessRevision))fail('TASK_CONTEXT_INCOMPATIBLE');
 if(state.running||state.pending)fail('TASK_CONTEXT_INCOMPATIBLE');
 const current=globalSnapshot(env.global);
 let filter:OperationsFilter=prior?mergeDraft(prior.filter,prior.global,current):clone(current.filter);
 // Fields outside the editable condition registry are server UI restrictions.
 // Never silently retain stale UI values or lose a current fixed selection.
 if(prior){
  const grouped=new Set<string>(Object.values(conditionFields).flat());
  for(const key of new Set([...Object.keys(prior.global.filter),...Object.keys(current.filter)])){
   if(grouped.has(key)||key==='operationIds')continue;
   if(canonical((prior.global.filter as Record<string,unknown>)[key])!==canonical((current.filter as Record<string,unknown>)[key])){
    if(prior.global.revision===current.revision)fail('TASK_GLOBAL_VERSION_INVALID');
    delete (filter as Record<string,unknown>)[key];
    if(Object.hasOwn(current.filter,key))(filter as Record<string,unknown>)[key]=clone((current.filter as Record<string,unknown>)[key]);
   }
  }
 }
 const fixed=prior?.fixedOperationIds??current.filter.operationIds??null;
 if(fixed)filter.operationIds=fixed.filter(id=>!current.filter.operationIds||current.filter.operationIds.includes(id));
 const narrowed=filter.operationIds??null;
 let request:PurchaseAnalyticsRequest;
 if(direct)request=clone(input as PurchaseAnalyticsRequest);
 else{
  const s=subject!,old=prior?.request,analysis=s.analysis??old?.analysis;
  const delegated=localScopedHistorySubject(env.question,env.date);
  const allowDefault=s.mode==='new'&&!s.periods.length&&delegated!==null&&delegated.analysis===analysis&&!delegated.periods.length&&canonical(s.conditions)===canonical(delegated.conditions);
  if(!analysis||s.mode==='new'&&(!s.analysis||!s.periods.length&&!allowDefault))fail('TASK_CONTEXT_INCOMPATIBLE');
  if(new Set(s.conditions.map(e=>e.field)).size!==s.conditions.length)fail('TASK_DUPLICATE_EDIT');
  const reference=old?('period'in old?old.period:old.after):{};
  const dateChanged=prior&&(prior.global.filter.from!==current.filter.from||prior.global.filter.through!==current.filter.through||(prior.global.touched.period??0)!==(current.touched.period??0));
  const resolve=(q:string):PurchasePeriod=>{
   if(!sourceOccurrences(q,env.question).length)fail('TASK_EVIDENCE_MISSING');
   // The quote must be a complete period, not an arbitrary normalized value.
   let value:ReturnType<typeof periodExpression>;
   try{
    value=periodExpression(q,q,env.date,reference,reference);
    const spans=periodFacts(env.question,env.date,reference,reference).filter(f=>sourceOccurrences(q,f.source).length);
    if(!spans.length||spans.some(f=>f.period.from!==value.from||f.period.through!==value.through))fail('TASK_PERIOD_EVIDENCE_MISMATCH');
   }catch(error){if(error instanceof PreparationError)throw error;fail('TASK_PERIOD_UNSUPPORTED');}
   if(!value.from||!value.through)fail('TASK_PERIOD_UNSUPPORTED');
   return {from:value.from,through:value.through};
  };
  const history=allowDefault?delegatedHistoryPeriod(env.date,filter):null;
  if(allowDefault&&!history)fail('TASK_PURCHASE_PERIOD_CHOICE');
  const periods=history?[history]:s.periods.map(resolve);
  const oldPeriods=old?('period'in old?[old.period,...(old.comparison?[old.comparison]:[])]:[old.before,old.after]):[];
  let pair:PurchasePeriod[]=oldPeriods;
  if(dateChanged&&!periods.length){
   if(oldPeriods.length!==1||!current.filter.from||!current.filter.through)fail('TASK_PURCHASE_PERIOD_CHOICE');
   pair=[{from:current.filter.from,through:current.filter.through}];
  }
  if(periods.length===2)pair=periods;
  else if(periods.length===1){
   if(s.target==='compare'){if(!oldPeriods.length)fail('TASK_PURCHASE_PERIOD_CHOICE');pair=[oldPeriods[0]!,periods[0]!];}
   else if(s.target==='before'||s.target==='after'){
    if(oldPeriods.length!==2)fail('TASK_PURCHASE_PERIOD_CHOICE');
    pair=s.target==='before'?[periods[0]!,oldPeriods[1]!]:[oldPeriods[0]!,periods[0]!];
   }else if(oldPeriods.length===2)fail('TASK_PURCHASE_PERIOD_CHOICE');
   else pair=periods;
  }
  if(!pair.length)fail('TASK_PURCHASE_PERIOD_CHOICE');
  const multi=ledgerPairMode(analysis);
  if(multi&&pair.length!==2)fail('TASK_PURCHASE_PERIOD_CHOICE');
  if(pair.length===2&&!(pair[0]!.through<pair[1]!.from||pair[1]!.through<pair[0]!.from))fail('TASK_PURCHASE_PERIOD_CHOICE');
  if(s.merchantDisplayEdit&&analysis!=='merchant_increase')fail('TASK_CONTEXT_INCOMPATIBLE');
  if(s.coveredComparison&&analysis!=='expense_period_change')fail('TASK_CONTEXT_INCOMPATIBLE');
  if(multi){
   const [before,after]=[...pair].sort((a,b)=>a.from.localeCompare(b.from));
   request={kind:'purchase_analysis',analysis,before:before!,after:after!,...(analysis==='expense_period_change'&&!periods.length&&!dateChanged&&old&&'before'in old&&old.eventDate?{eventDate:old.eventDate}:{})};
   if(analysis==='expense_period_change'){
    const coverage=s.coveredComparison??(old?.analysis===analysis&&'before'in old?old.coveredComparison:undefined);
    if(coverage){request.coveredComparison=coverage;delete request.eventDate;}
   }
   if(analysis==='merchant_increase'){
    const display={...(old?.analysis==='merchant_increase'&&'before'in old?old.merchantDisplay:{})};
    const edit=s.merchantDisplayEdit;
    if(edit&&'top'in edit){if(edit.top===null)delete display.top;else display.top=edit.top;}
    if(edit&&'explain'in edit)display.explain=edit.explain;
    if(display.top!==undefined||display.explain)request.merchantDisplay=display;
   }
  }
  else request={kind:'purchase_analysis',analysis:analysis as SingleLedgerMode,period:pair[0]!,...(pair[1]?{comparison:pair[1]}:{})};
  for(const e of s.conditions){
   if(!sourceOccurrences(e.quote,env.question).length)fail('TASK_EVIDENCE_MISSING');
   let replacement:OperationsFilter={};
   if(e.op==='clear'){
    if(!purchaseClearEvidence(e))fail('TASK_EVIDENCE_MISSING');
   }else if(e.field==='categories'){
    const q=foldSource(e.quote),excluded=/^(?:исключи|без|кроме|исключая) (?:категорию )?(.+)$/u.exec(q);
    const label=(excluded?.[1]??q).replace(/^"|"$/gu,'');
    const names=env.catalog.categories.map(c=>c.name);
    let selected:Catalog['categories'][number]|undefined;
    try{selected=env.catalog.categories[sourceNameIndex('categories',excluded?.[1]??q,env.question,names)];}catch(error){
     // Conservative unquoted dative-plural inflection, with unique actual
     // catalog evidence. No fuzzy alias or arbitrary model-generated ID.
     const candidates=env.catalog.categories.filter(c=>{
      const n=foldSource(c.name);return /^[а-я]+[ыиая]$/u.test(n)&&[n.slice(0,-1)+'ам',n.slice(0,-1)+'ям'].includes(label);
     });
     if(!(error instanceof TypeError)||error.message!=='TASK_ENTITY_MISSING')throw error;
     // Exact domain aliases are allowed only for unquoted budget-history
     // category labels; an explicit custom name or duplicate stays ambiguous.
     const alias=analysis==='category_budget_history'&&!q.includes('"')?resolveLexeme('expense_category',label):{status:'unknown' as const};
     const equivalent=alias.status==='known'?env.catalog.categories.filter(c=>{
      const match=resolveLexeme('expense_category',c.name);return match.status==='known'&&match.key===alias.key;
     }):[];
     const matched=[...new Map([...candidates,...equivalent].map(c=>[c.id,c])).values()];
     if(matched.length!==1)throw error;
     selected=matched[0];
    }
    if(!selected||![(analysis==='income_stability'||analysis==='income_floor')?'income':'expense','both'].includes(selected.role)||('hidden'in selected&&selected.hidden===true))fail('TASK_ENTITY_MISSING');
    if(excluded)replacement={...pick(filter,'categories'),excludedCategoryIds:[...new Set([...(filter.excludedCategoryIds??[]),selected.id])]};
    else replacement={...(selected.parentId?{categoryIds:[selected.parentId],subcategoryIds:[selected.id]}:{categoryIds:[selected.id]}),...(filter.excludedCategoryIds?{excludedCategoryIds:filter.excludedCategoryIds}:{})};
   }else{
    const edit=expressionEdit(e.field,e.quote,env,{name:'query_finances',metric:(analysis==='income_stability'||analysis==='income_floor')?'income':'expenses',grouping:'none',comparison:'none',filter});
    if(edit.op!=='set')fail('TASK_CONDITION_ADAPTER_MISSING');replacement=edit.value;
   }
   for(const key of conditionFields[e.field])delete filter[key];
   Object.assign(filter,replacement);
  }
 }
 // Validate actual entity membership on every revision. A deleted category
 // or account is not silently translated into all operations.
 const catIds=new Set(env.catalog.categories.map(c=>c.id)),accIds=new Set(env.catalog.accounts.map(a=>a.id));
 if([...(filter.categoryIds??[]),...(filter.subcategoryIds??[]),...(filter.excludedCategoryIds??[])].some(id=>!catIds.has(id))||(filter.accountIds??[]).some(id=>!accIds.has(id)))fail('TASK_ENTITY_MISSING');
 filter=parseOperationsFilter(filter);
 return {version:1,generation:env.scope.generation,accessRevision:env.accessRevision,request,filter,global:current,fixedOperationIds:narrowed};
}

function loanInputs(input:LoanDraft):LoanInput[]{
 const payments=input.payment?[input.payment]:['annuity','differentiated'] as const;
 return payments.map(payment=>parseCalculatorInput({kind:'loan',...input,payment,prepayments:input.prepayments??[],rateChanges:input.rateChanges??[]}) as LoanInput);
}
function prepareLoan(state:State,env:Environment,intent:Extract<Intent,{action:'calculate'}>,previous:StoredTask|null):Preparation{
 const params=intent.parameters as Extract<CalculationParameters,{calculator:'loan'}>;
 if(hasMonthlyRateBasis(env.question))fail('TASK_ANNUAL_RATE_BASIS_REQUIRED');
 const pending=intent.binding.mode==='answer'?state.pending?.draft:null;
 if(pending&&pending.kind!=='loan'||previous&&previous.kind!=='loan')fail('TASK_CONTEXT_INCOMPATIBLE');
 if(previous?.kind==='loan'&&previous.goal?.related?.kind==='mortgage'&&previous.results.length===4&&(intent.binding.mode!=='reference'||lookup(state,intent.binding.handle).variant===null))fail('TASK_CONTEXT_INCOMPATIBLE');
 let input:LoanDraft=pending?.kind==='loan'?clone(pending.input):previous?.kind==='loan'?clone(previous.input):{};
 let unresolved=pending?.kind==='loan'?[...pending.unresolvedFields??[]]:previous?.kind==='loan'?[...previous.unresolvedFields??[]]:[];
 if(intent.binding.mode==='reference'){
  const target=lookup(state,intent.binding.handle);
  if(target.variant!==null&&target.task.kind==='loan'){input=clone(target.task.results[target.variant]!.input);unresolved=[];}
 }
 if(ambiguousLoanTreatment(env.question,!!pending||!!previous))unresolved=[...new Set([...unresolved,interestTreatmentField])];
 if(ordinaryLoanTreatment(env.question))unresolved=unresolved.filter(field=>field!==interestTreatmentField);
 const draft=input as Record<string,unknown>;
 if(pending?.kind==='loan'&&!preservesClarification(draft,[...missingLoanFields(input),...unresolved],params.edits,env.question,['principalRubles','annualRatePercent','months','payment','prepayments','rateChanges'],'loan'))fail('TASK_CLARIFICATION_FIELD_CONFLICT');
 for(const edit of params.edits){
  unresolved=unresolved.filter(field=>field!==edit.field);
  if(edit.op==='clear')delete draft[edit.field];else {
   if(!env.question.includes(edit.quote)&&!sourceOccurrences(edit.quote,env.question).length)fail('TASK_EVIDENCE_MISSING');
   draft[edit.field]=clone(edit.value);
  }
 }
 delete draft.kind;
 const parent=previous?.handle??null,missing=[...new Set([...['principalRubles','annualRatePercent','months'].filter(key=>draft[key]===undefined),...unresolved])];
 if(missing.length)return wait(state,env,{kind:'loan',input,unresolvedFields:unresolved},parent,unresolved.includes(interestTreatmentField)?'TASK_LOAN_INTEREST_TREATMENT_REQUIRED':'TASK_INPUT_REQUIRED',missing);
 let inputs:LoanInput[];
 try{inputs=loanInputs(input);}catch{return wait(state,env,{kind:'loan',input},parent,'TASK_LOAN_CONDITION_CONFLICT',['loan_conditions']);}
 return start(state,env,{kind:'loan',input,inputs},intent.presentation,parent);
}
function prepareCalculation(state:State,env:Environment,intent:Extract<Intent,{action:'calculate'}>,previous:StoredTask|null):Preparation{
 const priorSource=previous?.kind==='calculation'?previous.obligationSource:previous?.kind==='composed_report'?previous.calendar?.obligationSource:undefined;
 if(priorSource&&priorSource.revision!==env.dataRevision)fail('TASK_RESULT_STALE');
 if(!state.pending&&intent.binding.mode==='continue'&&intent.binding.conditions==='pin'&&intent.parameters.calculator==='deposit'&&!intent.parameters.edits.length&&
    previous?.kind==='calculation'&&previous.result.kind==='deposit'&&!previous.unresolvedFields?.length&&asksForCapitalizationComparison(env.question)){
  const input=previous.result.input;
  const inputs=[true,false].map(capitalization=>({...input,capitalization}));
  return start(state,env,{kind:'deposit_comparison',inputs,scenarios:[previous.handle],criterion:'interest',objective:'max',capitalizationVariants:true},intent.presentation,previous.handle);
 }
 const pending=intent.binding.mode==='answer'?state.pending?.draft:null;
 const calendar=previous?.kind==='composed_report'&&intent.parameters.calculator==='cashflow_calendar'?previous.calendar:undefined;
 if(pending&&pending.kind!=='calculation'||previous&&previous.kind!=='calculation'&&!calendar)fail('TASK_CONTEXT_INCOMPATIBLE');
 const savedCalendar:CalculationDraft|undefined=calendar?{kind:'calculation',calculator:'cashflow_calendar',input:clone(calendar.input)}:undefined;
 if(savedCalendar)delete savedCalendar.input.kind;
 const prior=pending?.kind==='calculation'?pending:previous?.kind==='calculation'?previous:savedCalendar;
 if(pending?.kind==='calculation'&&!preservesClarification(pending.input,[...calculationMissing(pending.calculator,pending.input),...pending.unresolvedFields??[]],intent.parameters.edits,env.question,Object.keys(calculatorCapabilities.find(c=>c.kind===pending.calculator)?.schema.properties??{}).filter(field=>field!=='kind'),pending.calculator))fail('TASK_CLARIFICATION_FIELD_CONFLICT');
 let resolved;
 try{resolved=calculatorDraft(intent.parameters,env.question,prior);}catch(e){if(e instanceof TypeError&&/^TASK_[A-Z_]+$/.test(e.message))fail(e.message);throw e;}
 const parent=previous?.handle??null;
 if(resolved.draft.input.registrySelection!==undefined&&!resolved.missing.length){
  if(resolved.draft.calculator!=='cashflow_calendar'||priorSource)fail('TASK_OBLIGATION_SELECTION_UNRESOLVED');
  try{
   const materialized=materializeRegistryCalendar(resolved.draft.input,env.registrySnapshot,env.dataRevision);
   const input=parseCalculatorInput({...materialized.raw,kind:'cashflow_calendar'});
   if(input.kind!=='cashflow_calendar')fail('TASK_OBLIGATION_SELECTION_UNRESOLVED');
   return start(state,env,{kind:'calculation',input,obligationSource:materialized.source},intent.presentation,parent);
  }catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);return wait(state,env,{...resolved.draft,unresolvedFields:['calculation_conditions']},parent,'TASK_CALCULATION_CONDITION_CONFLICT',['calculation_conditions']);}
 }
 if(!resolved.input)return wait(state,env,resolved.draft,parent,resolved.missing.includes('calculation_conditions')?'TASK_CALCULATION_CONDITION_CONFLICT':'TASK_INPUT_REQUIRED',resolved.missing);
 const manualCalendar=resolved.input.kind==='cashflow_calendar'&&!priorSource&&(!previous||previous.kind==='calculation'&&previous.scenarioOrigin==='manual');
 return start(state,env,{kind:'calculation',input:resolved.input,...(priorSource?{obligationSource:priorSource}:{}),...(manualCalendar?{scenarioOrigin:'manual' as const}:{})},intent.presentation,parent);
}
export function compileTask(state:State,env:Environment,raw:unknown):CompiledTask{
 check(state,env);
 let intent=parseIntent(raw);
 if(env.marketSourcesOnly&&bankLookupIntent(intent))return {intent,preparation:{status:'unsupported',state:clone(state),code:bankLookupOutOfScopeCode}};
 try{if(!freshScenarioSignal(env.question)&&!scenarioRequest(env.question)&&!runtimeExplicitGraphSignal(env.question))intent=normalizeSourceIntent(intent,state,env);}catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/.test(error.message))fail(error.message);throw error;}
 if(env.marketSourcesOnly&&bankLookupIntent(intent))return {intent,preparation:{status:'unsupported',state:clone(state),code:bankLookupOutOfScopeCode}};
 if(explicitNewCompositionTask(env.question)){
  if(intent.binding.mode!=='new')fail('TASK_CONTEXT_DECISION_CONFLICT');
  // Drop only the implicit selection, not the historical archive. Commit
  // abandonment only when the replacement actually compiles.
  const isolated={...state,active:null,pending:null,failure:null};
  delete isolated.failedComposition;delete isolated.lastSource;delete isolated.education;delete isolated.purchaseContext;delete isolated.eventExpenseDraft;delete isolated.scopedReadContext;
  const preparation=prepareResolvedTask(isolated,env,intent);
  return {intent,preparation:preparation.status==='ready'||preparation.status==='waiting'?preparation:{...preparation,state:clone(state)}};
 }
 return {intent,preparation:prepareResolvedTask(state,env,intent)};
}
export function prepareTask(state:State,env:Environment,raw:unknown):Preparation{
 return compileTask(state,env,raw).preparation;
}
/** Fresh alternatives reuse normal draft compilers in isolated children.
 * Only their pure input drafts are collected. Missing fields are asked
 * one variant at a time; no model-supplied result or cross-variant edge. */
function prepareFreshScenarios(state:State,env:Environment,intent:Intent):Preparation{
 const request=intent.action==='report'?freshScenarioCandidate(env.question,intent.parameters.steps):null;
 const reject=(code='TASK_SCENARIO_ALTERNATIVE_CONFLICT'):Preparation=>({status:'unsupported',state:clone(state),code});
 if(!request||!consistentFreshReferences(request.parts)||state.pending||state.running||intent.action!=='report'||intent.binding.mode!=='new'||intent.parameters.revision||
    intent.presentation.format!=='auto'||intent.presentation.detail!=='normal'||intent.parameters.steps.length!==request.parts.length)return reject();
 const sections:CompositionDraftSection[]=[];
 for(const [i,step] of intent.parameters.steps.entries()){
  const part=request.parts[i]!,child=step.intent;
  if(step.key!=='v'+(i+1)||step.sourceQuote!==part.quote||step.after.length||step.bindings.length||child.action!=='calculate'||
     child.binding.mode!=='new'||child.presentation.format!=='auto'||child.presentation.detail!=='normal')return reject();
  const parameters=freshChildParameters(child,part.body,request.common);
  if(!parameters)return reject();
  const grounded=fundingOperand(part.body);
  if(grounded){
   if(grounded.kind!==parameters.calculator)return reject();
   if(grounded.edits.some(f=>!parameters.edits.some(e=>e.op==='set'&&e.field===f.field&&sameScalar(f.field,f.value,e.value))))return reject();
   // An omitted term cannot be imported from a neighbour or represented by
   // quoting the entire clause. Common terms are admitted only by freshCommonEdits.
   for(const e of parameters.edits){
    if(e.op!=='set'||e.quote===request.common)continue;
    if(e.field==='capitalization'&&!/капитализац|причисл|присоедин|прибавл|добавл/iu.test(e.quote))return reject();
    if((e.field==='additions'||e.field==='monthlyAdditionRubles')&&!/взнос|пополня|пополн/iu.test(e.quote))return reject();
   }
  }
  // A fully parsed local clause is independently authoritative. A model
  // cannot substitute a role or omit an explicit value from that clause.
  const local=localFreshChild(state,part.body);
  if(local){
   const proof=freshChildParameters(local,part.body,request.common);
   const fields=(p:CalculationParameters)=>Object.fromEntries(p.edits.map(e=>[e.field,e.op==='set'?e.value:null]));
   if(!proof||proof.calculator!==parameters.calculator||Object.keys(fields(proof)).length!==Object.keys(fields(parameters)).length||
      Object.entries(fields(proof)).some(([f,v])=>!sameScalar(f,v,fields(parameters)[f])))return reject();
  }
  const isolated=emptyState(env.scope),question=[request.common,part.body].filter(Boolean).join('; ');
  const childEnv={...env,question};
  const merged=parseIntent({...child,parameters});
  if(merged.action!=='calculate')return reject();
  const p=parameters.calculator==='loan'?prepareLoan(isolated,childEnv,merged,null):prepareCalculation(isolated,childEnv,merged,null);
  const header={key:step.key,presentation:child.presentation};
  if(p.status==='ready'&&p.task.kind==='calculation'&&!p.task.obligationSource&&!p.task.goal)sections.push({...header,kind:'calculation',input:p.task.input});
  else if(p.status==='ready'&&p.task.kind==='loan'){
   if(p.task.inputs.length===1)sections.push({...header,kind:'loan',inputs:p.task.inputs});
   else sections.push({...header,kind:'pending_loan',calculator:'loan',input:p.task.input,requirePayment:true});
  }else if(p.status==='waiting'&&p.code==='TASK_INPUT_REQUIRED'){
   const d=p.state.pending?.draft;
   if(d?.kind==='loan'&&!d.unresolvedFields?.length)sections.push({...header,kind:'pending_loan',calculator:'loan',input:d.input,requirePayment:true});
   else if(d?.kind==='calculation'&&!d.unresolvedFields?.length&&d.input.registrySelection===undefined)sections.push({...header,kind:'bound_calculation',calculator:d.calculator,input:d.input,bindings:[],asOf:env.date});
   else return reject();
  }else return reject();
 }
 if(new TextEncoder().encode(JSON.stringify(sections)).length>128*1024)return reject();
 const draft:CompositionDraft={kind:'composed_report',version:'cashneuro-composition-draft/1',sections,presentation:intent.presentation,date:env.date,timezone:env.timezone??null,generation:env.scope.generation,global:clone(env.global),dataRevision:env.dataRevision,accessRevision:env.accessRevision,parent:null,alternatives:true,...(request.criterion?{scenarioCriterion:request.criterion}:{})};
 return finishComposition(state,env,draft);
}
function prepareResolvedTask(state:State,env:Environment,intent:Intent):Preparation{
 // Explicit abandonment is a scope boundary, not a hint to the model.
 const fresh=explicitNewCompositionTask(env.question);
 if(fresh&&intent.binding.mode!=='new')fail('TASK_CONTEXT_DECISION_CONFLICT');
 const active=fresh?undefined:state.history.find(t=>t.handle===state.active);
 try{intent=normalizeReadBinding(intent,active?.kind==='read'?active.node.query:null,env.question,env.date,!!(state.pending||state.running),{accounts:env.catalog.accounts.map(v=>v.name),categories:env.catalog.categories.map(v=>v.name),counterparties:env.catalog.counterparties.map(v=>v.name),merchant:active?.kind==='read'?(active.node.query.grouping==='merchant'?active.result.points.map(p=>p.label):active.node.query.filter.merchant?[active.node.query.filter.merchant]:[]):[]});}
 catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/.test(error.message))fail(error.message);throw error;}
 if(state.history.some(t=>t.requestId===env.requestId)||state.running?.requestId===env.requestId)fail('TASK_REQUEST_REUSED');
 const freshSavingsGraph=freshSavingsGraphClauses(env.question);
 if(freshSavingsGraph&&intent.action!=='clarify'&&(intent.action!=='report'||!!intent.parameters.revision||intent.binding.mode!=='new'||intent.parameters.steps.length!==freshSavingsGraph.parts.length||intent.parameters.steps.some((step,index)=>freshSavingsFollowup(freshSavingsGraph.parts[index]!)!==null&&step.intent.action!=='savings_review')))
  return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
 const monthly=localMonthlyReportPlan(env,state);
 if(monthly&&intent.action!=='clarify'){
  if(canonical(intent)!==canonical(monthly.intent))fail('TASK_EVIDENCE_MISSING');
  if(monthly.incompatible||monthly.request.kind==='clarify')return {status:'unsupported',state:clone(state),code:'TASK_MONTHLY_REPORT_PERIOD_REQUIRED'};
  return start(state,env,{kind:'monthly_report',request:monthly.request,global:clone(env.global)},intent.presentation,monthly.parent);
 }
 if(intent.action==='monthly_report')fail('TASK_EVIDENCE_MISSING');
 const savings=localSavingsReviewPlan(env,state);
 if(savings&&intent.action!=='clarify'){
  if(canonical(intent)!==canonical(savings.intent))fail('TASK_EVIDENCE_MISSING');
  return start(state,env,{kind:'savings_review',request:savings.request,prior:savings.prior,date:env.date},intent.presentation,savings.parent);
 }
 if(intent.action==='savings_review')fail('TASK_EVIDENCE_MISSING');
 // A fully consumed local contract is independently reproduced from the
 // original request and authenticated state, never from unquoted model edits.
 const decisionProof=localExplicitDecisionProof(env.question,state);
 if(decisionProof&&intent.action!=='clarify'){
  if(canonical(intent)!==canonical(decisionProof.intent))fail('TASK_EVIDENCE_MISSING');
  if(!decisionProof.input)return wait(state,env,decisionProof.draft,null,decisionProof.missing.includes('calculation_conditions')?'TASK_CALCULATION_CONDITION_CONFLICT':'TASK_INPUT_REQUIRED',decisionProof.missing);
  return start(state,env,{kind:'calculation',input:decisionProof.input},intent.presentation,null);
 }
 const contractProof=localDepositContractProof(env.question,state);
 if(contractProof&&intent.action!=='clarify'){
  if(canonical(intent)!==canonical(contractProof.intent))fail('TASK_EVIDENCE_MISSING');
  if(!contractProof.input)return wait(state,env,contractProof.draft,contractProof.parent,contractProof.missing.includes('calculation_conditions')?'TASK_CALCULATION_CONDITION_CONFLICT':'TASK_INPUT_REQUIRED',contractProof.missing);
  return start(state,env,{kind:'calculation',input:contractProof.input},intent.presentation,contractProof.parent);
 }
 const refresh=readRefreshRequest(env.question);
 if(refresh&&localReadRefresh(env.question,state)){
  if(!exactReadRefreshIntent(intent)||state.pending||state.running||state.failure)fail('TASK_READ_REFRESH_CONTEXT_REQUIRED');
  if(active?.kind!=='read'||refresh.metric&&active.node.query.metric!==refresh.metric)fail('TASK_READ_REFRESH_CONTEXT_REQUIRED');
  if(refresh.kind==='open_unresolved'&&!canOpenUnresolvedRead(active,env))fail('TASK_READ_REFRESH_SCOPE_CHANGED');
  // A refresh is exact semantic replay, not merge_ui. Never widen a fixed
  // selection or silently carry an old scope across a changed UI revision.
  if(canonicalGlobal(active.node.global)!==canonicalGlobal(env.global))fail('TASK_READ_REFRESH_SCOPE_CHANGED');
  const node=readBase(state,env,active,true,active.node.query.metric,active.node.query.grouping,active.node.query.comparison,[]);
  if(canonicalFilter(node.query.filter)!==canonicalFilter(active.node.query.filter))fail('TASK_READ_REFRESH_SCOPE_CHANGED');
  node.query=clone(active.node.query);
  return start(state,env,{kind:'read',node},intent.presentation,active.handle);
 }
 const open=state.pending?.draft;
 if(intent.action==='report'&&intent.parameters.revision==='replace')return prepareCompositionRevision(state,env,intent);
 if(open?.kind==='composed_report'&&intent.action==='goal'&&intent.binding.mode==='answer')return resumeComposition(state,env,intent,open);
 if(!open&&intent.action!=='report'&&intent.action!=='clarify'&&compositionPlanRequirements(env.question))
  return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
 const metricReply=localComposedReadClarification(env.question,state);
 if(metricReply?.action==='read'&&intent.action!=='clarify'&&
    (intent.action!=='read'||intent.binding.mode!=='answer'||intent.binding.clarification!==state.pending?.handle||
     intent.parameters.metric!==metricReply.parameters.metric))fail('TASK_CLARIFICATION_FIELD_CONFLICT');
 const extended=longReportClauses(env.question);
 if(extended&&intent.action!=='clarify'&&(extended.length>maxCompositionSections||intent.action!=='report'||intent.parameters.steps.length!==extended.length))
  return {status:'unsupported',state:clone(state),code:extended.length>maxCompositionSections?'TASK_COMPOSITION_LIMIT':'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
 const explicitGraph=runtimeExplicitGraphSignal(env.question)||intent.action==='report'&&intent.parameters.steps.some(step=>step.sourceQuote&&explicitDependencyReference(step.sourceQuote));
 let capitalProof:ReadonlySet<string>|null=null;
 if(explicitGraph&&intent.action!=='clarify'){
  const proved=explicitDependencyIntent(state,env);
  capitalProof=intent.action==='report'&&!intent.parameters.revision?reviewedExplicitBindings(env.question,intent.parameters.steps):null;
  // Keep the full local proof when available. Otherwise validate the
  // explicit source anchors before the ordinary semantic review.
  if(!capitalProof||proved&&canonical(proved)!==canonical(intent))
   return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
 }
 if(intent.action==='report'&&!explicitGraph&&intent.parameters.steps.some(s=>s.bindings.some(b=>(explicitCapitalFields as readonly string[]).includes(b.field))))
  return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
 if(freshScenarioSignal(env.question)&&intent.action!=='clarify')return prepareFreshScenarios(state,env,intent);
 const alternative=scenarioPlan(state,env.question);
 if(alternative&&intent.action!=='clarify'){
  if(alternative.kind==='conflict'||canonical(alternative.intent)!==canonical(intent))fail('TASK_SCENARIO_ALTERNATIVE_CONFLICT');
  if(alternative.kind==='selection'){
   const input=alternative.input;
   if(input.kind==='loan'){const {kind,...draft}=input;return start(state,env,{kind:'loan',input:draft,inputs:[input]},intent.presentation,alternative.parent);}
   return start(state,env,{kind:'calculation',input,...(input.kind==='cashflow_calendar'?{scenarioOrigin:'manual' as const}:{})},intent.presentation,alternative.parent);
  }
  const sections=scenarioSections(alternative.inputs);
  // Size and count are bounded by the existing report/checkpoint contract.
  if(new TextEncoder().encode(JSON.stringify(sections)).length>128*1024)fail('TASK_SCENARIO_ALTERNATIVE_CONFLICT');
  const revisionInfo:CompositionRevisionInfo|undefined=alternative.revision?{mode:'edit',edited:alternative.edited,affected:alternative.edited,refreshed:false}:undefined;
  return start(state,env,{kind:'composed_report',sections,alternatives:true,...(revisionInfo?{revisionInfo}:{}),...(alternative.criterion?{scenarioCriterion:alternative.criterion}:{}),...(alternative.collection?{scenarioCollection:alternative.collection}:{})},intent.presentation,alternative.parent);
 }
 if(compatibleSwitchRequest(env.question)&&intent.action!=='clarify'){
  const plan=compatibleSwitchPlan(state,env.question);
  if(!plan||intent.action!=='calculate'||!validatesCompatibleSwitch(plan,intent,env.question))fail('TASK_CALCULATOR_SWITCH_CONFLICT');
  let resolved;try{resolved=calculatorDraft(intent.parameters,env.question,{kind:'calculation',calculator:plan.calculator,input:plan.input});}catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);throw error;}
  if(!resolved.input)return wait(state,env,resolved.draft,plan.parent,resolved.missing.includes('calculation_conditions')?'TASK_CALCULATION_CONDITION_CONFLICT':'TASK_INPUT_REQUIRED',resolved.missing);
  return start(state,env,{kind:'calculation',input:resolved.input},intent.presentation,plan.parent);
 }
 if(open?.kind!=='composed_report'&&intent.action!=='explain'&&!preservesScalarContext(state,env.question,intent))fail('TASK_CLARIFICATION_FIELD_CONFLICT');
 if(intent.action==='report'&&intent.parameters.revision)return prepareCompositionRevision(state,env,intent);
 if(!explicitGraph&&!open&&selectedRevisionGraph(state,revisionReportHandle(env.question))&&reportRevisionSignal(env.question,true)&&intent.action!=='clarify')return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_REVISION_TARGET'};
 if(intent.action==='calculate'&&intent.parameters.calculator!=='loan'&&ambiguousLoanTreatment(env.question,open?.kind==='loan'))fail('TASK_LOAN_INTEREST_TREATMENT_REQUIRED');
 if(open?.kind==='loan'&&open.unresolvedFields?.includes(interestTreatmentField)&&intent.action==='calculate'&&intent.binding.mode==='new'&&!explicitNewCompositionTask(env.question))fail('TASK_LOAN_INTEREST_TREATMENT_REQUIRED');
 if(intent.action==='goal'){
  const restart=intent.binding.mode==='new'&&explicitNewCompositionTask(env.question);
  if(open&&open.kind!=='goal'&&!restart)fail('TASK_CONTEXT_INCOMPATIBLE');
  const prior=open?.kind==='goal'&&!restart?open:
   intent.binding.mode==='continue'&&active&&'goal' in active?active.goal:undefined;
  if(prior&&open?.kind==='goal'&&intent.binding.mode!=='answer')fail('TASK_GOAL_CLARIFICATION_REQUIRED');
  if(intent.binding.mode==='answer'&&(!prior||state.pending?.handle!==intent.binding.clarification||intent.binding.option!==null))fail('TASK_CLARIFICATION_REFERENCE_INVALID');
  if(!prior&&(intent.binding.mode!=='new'||!goalRequestSignal(env.question)))fail('TASK_GOAL_SCOPE_UNRESOLVED');
  const choice=prior&&intent.parameters.purpose===null&&!intent.parameters.edits.length?optimizationChoice(env.question):null;
  const custom=prior&&intent.parameters.purpose===null&&!intent.parameters.edits.length?categoryOptimizationForDraft(env.question,prior):null;
  const customAccept=prior&&intent.parameters.purpose===null&&!intent.parameters.edits.length&&acceptsCategoryOptimization(env.question,prior);
  const related=prior&&intent.parameters.purpose===null&&!intent.parameters.edits.length?relatedRequest(env.question,prior):null;
  let draft:GoalDraft;
  try{draft=related||choice!==null||custom||customAccept?clone(prior!):mergeGoal(intent.parameters,env.question,prior);}catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);throw error;}
  const parent=prior&&active&&'goal' in active?active.handle:state.pending?.parent??null;
  if(draft.budgetSource&&(!confirmedGoalBudgetFresh(draft.budgetSource,env)||draft.budgetSource.amountRubles!==draft.values.monthlyLivingRubles)){
   delete draft.values.monthlyLivingRubles;delete draft.evidence.monthlyLivingRubles;delete draft.budgetSource;delete draft.budgetCandidate;delete draft.optimizationBasis;delete draft.optimizationSelection;
   draft.questionFields=['monthlyLivingRubles'];
   if(!custom&&!asksGoalBudget(env.question)&&!asksGoalOptimization(env.question)&&!genericBudgetDelegation(env.question)){
    const p=wait(state,env,draft,parent,'TASK_GOAL_INPUT_REQUIRED',draft.questionFields);
    if(p.status!=='waiting')fail('TASK_GOAL_PLAN_INVALID');
    return {...p,goalMessage:'Ранее согласованный бюджет рассчитан по другому состоянию операций, доступа, даты или фильтров. Сумма не переносится автоматически. Укажите актуальный бюджет на жизнь или попросите заново проанализировать расходы. Остальные условия цели сохранены.'};
   }
  }
  if(custom){
   draft.optimizationSelection=custom;
   const candidate=draft.budgetCandidate;
   if(candidate?.optimization?.allRecurring&&goalBudgetFresh(candidate,env)){
    draft.optimizationBasis=optimizationBasis(draft);draft.questionFields=['goal_optimization_choice'];
    const p=wait(state,env,draft,parent,'TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED',draft.questionFields);
    if(p.status!=='waiting')fail('TASK_GOAL_PLAN_INVALID');
    return {...p,goalMessage:categoryExpenseOptimizationText(draft,candidate)};
   }
   const queries=goalBudgetQueries(env,true);if(!queries)fail('TASK_GOAL_BUDGET_SCOPE_REQUIRED');
   return start(state,env,{kind:'read_report',queries,goalBudget:draft},intent.presentation,parent);
  }
  if(customAccept){try{adoptCategoryOptimization(draft,env);}catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);throw error;}delete draft.related;}
  const market=prior&&intent.parameters.purpose===null&&!intent.parameters.edits.length?goalMarketRequest(env.question,prior):null;
  const marketSelection=market?goalMarketSelection(env.question,prior!):null;
  if(marketSelection&&goalMarketRefreshRequested(env.question))clearGoalMarketSelection(draft,marketSelection);
  const familyDelegated=market&&marketSelection==='family_rule';
  if(familyDelegated){draft.related!.familyRuleRequested=true;}
  else if(market){const selection=marketSelection;return start(state,env,{kind:'source',request:market,...(selection?{goalMarket:{draft,selection,date:env.date}}:{})},intent.presentation,parent);}
  if(prior&&(asksGoalBudget(env.question)||asksGoalOptimization(env.question))&&!intent.parameters.edits.length&&intent.parameters.purpose===null){
   if(genericBudgetDelegation(env.question)&&!(draft.questionFields??goalMissing(draft)).some(f=>f==='monthlyLivingRubles'||f==='goal_budget_choice'))fail('TASK_GOAL_CLARIFICATION_REQUIRED');
   delete draft.optimizationSelection;
   const queries=goalBudgetQueries(env,asksGoalOptimization(env.question));if(!queries)fail('TASK_GOAL_BUDGET_SCOPE_REQUIRED');
   return start(state,env,{kind:'read_report',queries,goalBudget:draft},intent.presentation,parent);
  }
  if(prior&&acceptsGoalBudget(env.question)&&!intent.parameters.edits.length&&intent.parameters.purpose===null){
   const candidate=draft.budgetCandidate,income=disposableIncome(draft);
   if(!candidate||!candidate.eligible||!goalBudgetFresh(candidate,env)||income===undefined||draft.values.incomeBasis==='gross'&&!draft.netIncome||BigInt(calculatorRublesMinor(income))<=BigInt(candidate.maximumOutflowMinor)||draft.values.monthlyLivingRubles!==undefined)fail('TASK_GOAL_BUDGET_CONFIRMATION_REQUIRED');
   const amount=goalBudgetRubles(candidate);draft.values.monthlyLivingRubles=amount;draft.evidence.monthlyLivingRubles=env.question;draft.budgetSource=confirmedGoalBudgetSource(candidate,amount);delete draft.budgetCandidate;delete draft.optimizationSelection;delete draft.optimizationBasis;
  }
  if(choice!==null){try{adoptOptimization(draft,choice,env);}catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);throw error;}
   delete draft.related;
  }
  if(related){try{updateRelated(env.question,draft,related);}catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);throw error;}}
  // An explicitly named saving rate/term is a base goal edit, not a
  // mortgage adjustment. A repeat of the original goal restores the base.
  if(!related&&draft.related?.completed&&(intent.parameters.edits.some(e=>e.field==='annualRatePercent'||e.field==='months')||env.question===draft.opening))delete draft.related;
  if(draft.related){
   if(draft.related.mortgageProgram==='family'&&draft.related.familyRuleRequested&&draft.related.ratePercent===undefined&&!familyRuleMissing(draft)&&(familyDelegated||related==='mortgage'||intent.parameters.edits.length>0)){
    return start(state,env,{kind:'source',request:{kind:'market_reference',product:'mortgage_family'},goalMarket:{draft,selection:'family_rule',date:env.date}},intent.presentation,parent);
   }
   if(!related&&!intent.parameters.edits.length&&prior&&!goalLocalEdits(env.question,prior))fail('TASK_GOAL_ROLE_EVIDENCE');
   let plan:ReturnType<typeof relatedPlan>;
   try{plan=relatedPlan(draft,env.date);}catch(error){if(error instanceof TypeError&&/^CALCULATOR_/u.test(error.message))fail('TASK_GOAL_ROLE_EVIDENCE');throw error;}
   if('missing' in plan){draft.questionFields=[...plan.missing];const p=wait(state,env,draft,parent,'TASK_GOAL_RELATED_INPUT_REQUIRED',plan.missing);if(p.status!=='waiting')fail('TASK_GOAL_PLAN_INVALID');return {...p,goalMessage:plan.message};}
   delete draft.questionFields;
   return start(state,env,{...plan,goalRelated:{kind:draft.related.kind,draft}},intent.presentation,parent);
  }
  const plan=goalPlan(draft);
  if('missing' in plan){
   draft.questionFields=[...plan.missing];
   const p=wait(state,env,draft,parent,plan.code,plan.missing);
   if(p.status!=='waiting')fail('TASK_GOAL_PLAN_INVALID');
   return {...p,goalMessage:plan.message};
  }
  delete draft.questionFields;
  return start(state,env,{kind:'calculation',input:plan.execution.input,goal:{draft,execution:plan.execution}},intent.presentation,parent);
 }
 if(open?.kind==='goal'&&intent.action!=='explain'&&!(intent.binding.mode==='new'&&explicitNewCompositionTask(env.question)))
  fail('TASK_GOAL_CLARIFICATION_REQUIRED');
 if(!open&&goalRequestSignal(env.question)&&intent.action==='calculate'&&['savings_goal','goal_term','deposit'].includes(intent.parameters.calculator))
  fail('TASK_GOAL_SCOPE_UNRESOLVED');
 if(open?.kind==='composed_report'&&intent.action!=='explain'){
  if(intent.binding.mode==='new'&&explicitNewCompositionTask(env.question)){
   const restarted=prepareResolvedTask({...state,pending:null},env,intent);
   return restarted.status==='ready'||restarted.status==='waiting'?restarted:{...restarted,state:clone(state)};
  }
  return resumeComposition(state,env,intent,open);
 }
 const independentActions=independentActionClauses(env.question);
 if(independentActions&&intent.action!=='clarify'&&(intent.action!=='report'||intent.parameters.steps.length!==independentActions.length))
  return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
 if(educationCompositionClauses(env.question,maxCompositionSections)&&intent.action!=='report'&&intent.action!=='clarify')
  return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
 if((runtimeDependencySignal(env.question)||sourceDependentCompositionSignal(env.question))&&intent.action!=='report'&&intent.action!=='clarify')
  return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_DEPENDENCY_REQUIRED'};
 if(intent.action==='explain'){
  const subject=intent.parameters.subject;
  if(subject.kind==='purchase_analysis'){
   if(intent.binding.mode!=='new')fail('TASK_CONTEXT_INCOMPATIBLE');
   resolvePurchaseContext(state,env,subject);
   return {status:'explanation',state:clone(state),subject:clone(subject),historical:null};
  }
  if(subject.kind==='registry'){
   if(intent.binding.mode!=='new')fail('TASK_CONTEXT_INCOMPATIBLE');
   try{const request=resolveRegistryReadSubject(subject,env.question,env.date);if(!env.registrySnapshot||env.registrySnapshot.revision!==env.dataRevision)fail('TASK_OBLIGATION_SELECTION_UNRESOLVED');selectRegistry(env.registrySnapshot,request.selection,false);}
   catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);throw error;}
   return {status:'explanation',state:clone(state),subject:clone(subject),historical:null};
  }
  if(subject.kind!=='concept'&&subject.kind!=='result'){
   if(intent.binding.mode!=='new')fail('TASK_CONTEXT_INCOMPATIBLE');
   try{resolveLedgerEvidence(subject,env,state);}
   catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);fail('TASK_LEDGER_EVIDENCE_INVALID');}
   return {status:'explanation',state:clone(state),subject,historical:null};
  }
  const ref=intent.parameters.subject.kind==='result'?lookup(state,intent.parameters.subject.handle):null;
  const historical=ref?(ref.variant!==null&&ref.task.kind!=='loan'?variantCalculation(ref):ref.task):null;
  if(ref&&ref.variant!==null&&!historical)fail('TASK_REFERENCE_INVALID');
  return {status:'explanation',state:clone(state),subject:clone(intent.parameters.subject),historical:clone(historical),...(intent.presentation.detail!=='normal'?{detail:intent.presentation.detail}:{})};
 }
 if(intent.action==='report'){
  // A list of alternative loan amounts is one task with shared terms.
  // Never rely on model-generated inherited values or drop variants.
  const group=localLoanGroupPlan(env.question,state);
  if(group&&canonical(group.intent)===canonical(intent)){
   const sections:CompositionSection[]=group.drafts.map((drafts,index)=>({key:'s'+(index+1),kind:'loan',presentation:intent.presentation,inputs:drafts.flatMap(loanInputs)}));
   if(sections.reduce((count,section)=>count+(section.kind==='loan'?section.inputs.length:1),0)>5)fail('TASK_COMPOSITION_LIMIT');
   return start(state,env,{kind:'composed_report',sections},intent.presentation,group.parent);
  }
  const steps=intent.parameters.steps;
  if(intent.binding.mode==='continue'){
   const previous=selected(state,intent.binding),follow=reportFollowUp(env.question);
   if(intent.binding.conditions!=='pin'||previous?.kind!=='read_report'||!previous.parts||!follow||previous.globalRevision!==env.global.revision)
    fail('TASK_CONTEXT_INCOMPATIBLE');
   const queries=previous.parts.filter(part=>!follow.only||part.query.metric===follow.only).map(part=>{
    const {query}=part,grouping=follow.grouping??query.grouping,mode=query.options?.analysisMode;
    if(mode==='calendar_daily_mean'&&grouping==='operation'||(mode==='category_declines'||mode==='top_category_share')&&grouping!=='category'||mode==='expense_month_ranking'&&(grouping!=='time'||follow.granularity&&follow.granularity!=='month'))fail('TASK_ANALYSIS_SCOPE_CONFLICT');
    return {query:parseTool({...query,grouping,options:{...query.options,...(follow.granularity?{granularity:follow.granularity}:{})}}) as Query,presentation:intent.presentation};
   });
   if(!queries.length)fail('TASK_REPORT_READ_INCOMPLETE');
   return start(state,env,{kind:'read_report',queries},intent.presentation,previous.handle);
  }
  const quoted=steps.some(step=>step.sourceQuote!==undefined);
  const sourceClauses=quoted?sourceQuotedClauses(env.question,steps):null;
  if(quoted&&!sourceClauses||!quoted&&needsSourceComposition(env.question))return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
  const education=sourceClauses?educationCompositionParts(sourceClauses,maxCompositionSections):educationCompositionClauses(env.question,maxCompositionSections);
  const reference=(clause:string)=>compositionReference(clause);
  const hasDependency=sourceClauses?sourceClauses.slice(1).some(reference):runtimeDependencySignal(env.question);
  const dependent=steps.some(step=>step.after.length||step.bindings.length);
  const financialDependency=steps.some(step=>step.intent.action!=='explain'&&(step.after.length||step.bindings.length));
  const unavailable=steps.some(step=>step.intent.action==='unavailable');
  const blocked=blockedReportSteps(env.question,steps);
  const isFinancialRead=(intent:SimpleIntent)=>intent.action==='explain'&&(intent.parameters.subject.kind==='specialized_read'||intent.parameters.subject.kind==='aggregate_read'&&intent.parameters.subject.analysis.mode!=='report_exclude_purchase');
  if(!blocked)
   return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
  if(intent.binding.mode!=='new'||steps.length<2||steps.length>maxCompositionSections||
     steps.some(step=>!['read','calculate','explain','monthly_report','savings_review','unavailable','goal','contract','source'].includes(step.intent.action)||step.intent.binding.mode!=='new'&&step.intent.action!=='savings_review')||
     steps.some(step=>step.intent.action==='explain'&&!blocked.has(step.key)&&!isFinancialRead(step.intent))&&!education)
   return {status:'unsupported',state:clone(state),code:'TASK_ADAPTER_NOT_IN_PILOT'};
  if(hasDependency&&!dependent)
   return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_DEPENDENCY_REQUIRED'};
  if(dependent&&(state.pending||state.running||state.failure||financialDependency&&!hasDependency||!financialDependency&&!education&&!blocked.size))
   return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
  if(unavailable||steps.some(step=>['calculate','explain','monthly_report','savings_review','goal','contract','source'].includes(step.intent.action))||dependent){
   // Every child uses the ordinary compiler. Ordered, typed edges can
   // supply missing required calculator fields, never overwrite literals
   // or expand a read filter at execution time.
   const clauses=sourceClauses??freshSavingsGraph?.parts??education?.parts??runtimeReportClauses(env.question);
   if(freshSavingsGraph&&canonical(clauses)!==canonical(freshSavingsGraph.parts))return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
   if(!clauses||clauses.length!==steps.length)
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_SCOPE_UNRESOLVED'};
   if(intent.presentation.format!=='auto'||intent.presentation.detail!=='normal')
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_PRESENTATION_UNSUPPORTED'};
   const sections:CompositionDraftSection[]=[];
   const rejected=appendCompositionSteps(state,env,sections,steps,clauses,{quoted,dependent,financialDependency,education,blocked,capitalProof});
   if(rejected)return rejected;
   // For dependent reports each graph key has exactly one visible section.
   // Multi-variant loans require an explicit variant reference, not a guess.
   if(financialDependency&&sections.some(section=>section.kind==='loan'&&section.inputs.length!==1||section.kind==='pending_loan'&&!section.input.payment))
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_BINDING_UNSUPPORTED'};
   // Bound visible output as well as the graph, including loan variants.
   if(sections.reduce((count,s)=>count+(s.kind==='monthly_report'?3:s.kind==='loan'?s.inputs.length:s.kind==='pending_loan'&&!s.input.payment?2:1),0)>maxCompositionSections)
    return {status:'unsupported',state:clone(state),code:'TASK_COMPOSITION_LIMIT'};
   return finishComposition(state,env,{kind:'composed_report',version:'cashneuro-composition-draft/1',sections,
    presentation:intent.presentation,date:env.date,timezone:env.timezone??null,generation:env.scope.generation,
    global:clone(env.global),dataRevision:env.dataRevision,accessRevision:env.accessRevision});
  }
  const queries=steps.map((step,index)=>{
   const part=sourceClauses?.[index]??independentActions?.[index];
   const p=prepareTask(state,part?{...env,question:part}:env,step.intent);
   if(p.status!=='ready'||p.task.kind!=='read'||p.task.parent!==null)fail('TASK_REPORT_READ_INCOMPLETE');
   return {query:p.task.node.query,presentation:p.task.presentation};
  });
  if(new Set(queries.map(({query})=>canonicalQuery(query))).size!==queries.length)fail('TASK_REPORT_DUPLICATE_SCOPE');
  return start(state,env,{kind:'read_report',queries},intent.presentation,null);
 }
 if(intent.action==='compare'){
  if(intent.binding.mode!=='new')selected(state,intent.binding);
  const refs=intent.parameters.scenarios.map(handle=>lookup(state,handle));
  if(refs.every(r=>r.task.kind==='read')&&intent.parameters.criterion==='value'){
   if(refs.length!==2)fail('TASK_COMPARISON_REQUIRES_TWO');
   const reads=refs.map(r=>r.task as ReadTask);
   let order:[number,number];
   try{order=comparisonPeriodOrder([reads[0]!.node.query.filter,reads[1]!.node.query.filter],env.question,env.date);}
   catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/.test(error.message))fail(error.message);throw error;}
   const a=reads[order[0]]!,b=reads[order[1]]!,base=clone(a.node.query),target=clone(b.node.query);
   if(readScopeWithoutPeriod(a,false)!==readScopeWithoutPeriod(b,false)||!base.filter.from||!base.filter.through||!target.filter.from||!target.filter.through)fail('TASK_COMPARISON_SCOPE_MISMATCH');
   if(target.options?.analysisMode==='expense_month_ranking'||target.options?.analysisMode==='category_declines'||target.options?.analysisMode==='top_category_share')fail('TASK_COMPARISON_SCOPE_MISMATCH');
   const node=readBase(state,env,b!,true,target.metric,target.grouping,'custom',[]);
   node.query={...node.query,options:{...target.options,comparisonPeriod:{from:base.filter.from,through:base.filter.through}}};
   return start(state,env,{kind:'read',node},intent.presentation,b!.handle);
  }
  const criterion=intent.parameters.criterion;
  const scenarios=refs.map(calculationReference);
  if(criterion==='value'&&scenarios.length<=5&&scenarios.every((i):i is CalculatorInput=>!!i)&&new Set(scenarios.map(i=>i.kind)).size>1){
   if(new Set(scenarios.map(scenarioKey)).size!==scenarios.length)fail('TASK_COMPARISON_AMBIGUOUS');
   const sections=scenarioSections(scenarios);
   if(new TextEncoder().encode(JSON.stringify(sections)).length>128*1024)fail('TASK_SCENARIO_ALTERNATIVE_CONFLICT');
   return start(state,env,{kind:'composed_report',sections,alternatives:true},intent.presentation,state.active);
  }
  if((criterion==='interest'||criterion==='net_return'||criterion==='value')&&scenarios.every((input):input is DepositInput=>input?.kind==='deposit')){
   const inputs=scenarios;
   const basic=(input:DepositInput)=>canonical([calculatorRublesMinor(input.principalRubles),calculatorRublesMinor(input.monthlyAdditionRubles??'0')]);
   const differentTerms=new Set(inputs.map(input=>input.months)).size!==1;
   if(new Set(inputs.map(basic)).size!==1||differentTerms&&!/разны\p{L}* срок|срок\p{L}* различ|на разн\p{L}* срок/iu.test(env.question))fail('TASK_DEPOSIT_COMPARISON_BASIS_MISMATCH');
   return start(state,env,{kind:'deposit_comparison',inputs,scenarios:intent.parameters.scenarios,criterion,objective:intent.parameters.objective,...(differentTerms?{differentTerms:true}:{})},intent.presentation,state.active);
  }
  if(criterion==='value'&&scenarios.every((input):input is GeneralCalculatorInput=>!!input&&input.kind!=='loan')&&scenarios.every(input=>input.kind===scenarios[0]!.kind)){
   if(new Set(scenarios.map(scenarioKey)).size!==scenarios.length)fail('TASK_COMPARISON_AMBIGUOUS');
   // Same formula, separate outcomes. No universal notion of "best".
   return start(state,env,{kind:'calculation_comparison',inputs:scenarios,scenarios:intent.parameters.scenarios},intent.presentation,state.active);
  }
  if(!['interest','total_paid','payment'].includes(intent.parameters.criterion))fail('TASK_COMPARISON_INCOMPATIBLE');
  const inputs=refs.flatMap(r=>{
   if(r.task.kind==='loan'){const results=r.task.results;return r.variant===null?results.map(v=>v.input):[results[r.variant]!.input];}
   const input=calculationReference(r);return input?.kind==='loan'?[input]:[];
  });
  if(refs.some(r=>r.task.kind!=='loan'&&calculationReference(r)?.kind!=='loan'))fail('TASK_COMPARISON_INCOMPATIBLE');
  if(inputs.length<2||inputs.length>6||new Set(inputs.map(v=>canonical(v))).size!==inputs.length)fail('TASK_COMPARISON_AMBIGUOUS');
  if(new Set(inputs.map(v=>calculatorRublesMinor(v.principalRubles))).size!==1)fail('TASK_COMPARISON_BASIS_MISMATCH');
  return start(state,env,{kind:'loan_comparison',inputs,criterion:intent.parameters.criterion as 'interest'|'total_paid'|'payment',objective:intent.parameters.objective},intent.presentation,state.active);
 }
 if(intent.action==='propose'){
  if(intent.binding.mode==='answer')fail('TASK_CONTEXT_INCOMPATIBLE');
  const prior=selected(state,intent.binding);
  const change=parseNextChange(intent.parameters);
  if(change.kind==='register_selected_counterparty'){
   const source=selectedCounterpartyRegistration(env.question);
   if(!source||source.name!==change.name||prior?.kind!=='read'||prior.handle!==(source.handle??state.active)||
    !['transfers','transfers_in','transfers_out','unresolved'].includes(prior.node.query.metric))fail('TASK_EVIDENCE_MISSING');
  }
  if(change.kind==='similar_purchase_category'&&!similarPurchaseCategoryRequest(env.question))fail('TASK_EVIDENCE_MISSING');
  if(change.kind==='reduce_budget_limit'||change.kind==='transfer_budget_limit'){
   const source=parseBudgetLimitChange(env.question);
   if(!source||canonical(source)!==canonical(change))fail('TASK_EVIDENCE_MISSING');
  }
  const scoped=changeNeedsSelection(change.kind);
  if(scoped&&prior?.kind!=='read')fail('TASK_CHANGE_SCOPE_REQUIRED');
  return start(state,env,{kind:'proposal',change,sourceAnswerId:scoped?prior!.requestId:null},intent.presentation,prior?.handle??null);
 }
 if(intent.action==='budgets'){
  if(intent.binding.mode==='answer')fail('TASK_CONTEXT_INCOMPATIBLE');
  const prior=selected(state,intent.binding);
  if(prior&&prior.kind!=='budgets')fail('TASK_CONTEXT_INCOMPATIBLE');
  const request={...intent.parameters};
  for(const name of request.names??[])questionQuote(name,env.question);
  if(request.relatedMonth!==undefined){
   if(intent.binding.mode!=='continue'||prior?.kind!=='budgets'||prior.request.names?.length!==1||request.names||request.date||request.view!=='actual')fail('TASK_CONTEXT_INCOMPATIBLE');
   const expression=request.relatedMonth;
   // For a bare month name in a saved dated budget, keep its calendar
   // year. Explicit years/relative periods still use their own evidence.
   const anchor=/^\p{L}+$/u.test(expression)&&prior.request.date?prior.request.date:env.date;
   const period=periodExpression(expression,env.question,anchor);
   if(!period.from||!period.through||!period.from.endsWith('-01')||period.from.slice(0,7)!==period.through.slice(0,7))fail('TASK_PERIOD_EVIDENCE_MISMATCH');
   const end=new Date(period.from+'T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+1,0);
   if(period.through!==end.toISOString().slice(0,10)||period.from>env.date)fail('TASK_PERIOD_EVIDENCE_MISMATCH');
   request.relatedMonth=period.from.slice(0,7);
   request.date=period.through>env.date?env.date:period.through;
  }else if(request.date){
   dateFact({precision:'day',date:request.date});
   if(!env.question.includes(request.date))periodExpression(request.date,env.question,env.date);
  }else if(/(?:на (?:дату|середину|конец)|по состоянию на) \d{1,2}\s/iu.test(env.question)){
   const dates=[...new Set(periodFacts(env.question,env.date).filter(({period})=>period.from===period.through).map(({period})=>period.from))];
   if(dates.length!==1||!dates[0])fail('TASK_PERIOD_EVIDENCE_AMBIGUOUS');
   request.date=dates[0];
  }
  const merged={...(prior?.request??{}),...request};
  if(!request.relatedMonth&&(request.names||request.date))delete merged.relatedMonth;
  return start(state,env,{kind:'budgets',request:merged},intent.presentation,prior?.handle??null);
 }
 if(intent.action==='source'){
  if(intent.parameters.kind==='bank_offer_scenario'){
   if(intent.binding.mode!=='new')fail('TASK_CONTEXT_INCOMPATIBLE');
   const scenario=publicBankScenarioSelection(intent.parameters,env.question);
   if(publicBankScenarioMissing(scenario))return {status:'unsupported',state:clone(state),code:publicBankMissingCode(scenario)};
   return start(state,env,{kind:'source',request:scenario.request,publicBank:{scenario,date:env.date}},intent.presentation,null);
  }
  const contextual=intent.binding.mode==='continue'&&asksForSourceDate(env.question)&&canonical(state.lastSource?.request)===canonical(intent.parameters);
  if(intent.binding.mode!=='new'&&!contextual)fail('TASK_CONTEXT_INCOMPATIBLE');
  const request=contextual?state.lastSource!.request:resolveFinancialSource(intent.parameters,env.question);
  if(!request)fail('TASK_EVIDENCE_MISSING');
  if('date'in request&&request.date&&request.date>env.date)fail('FINANCIAL_SOURCE_FUTURE_DATE');
  return start(state,env,{kind:'source',request},intent.presentation,null);
 }
 if(intent.action!=='read'&&intent.action!=='calculate')return {status:'unsupported',state:clone(state),code:'TASK_ADAPTER_NOT_IN_PILOT'};
 let previous=selected(state,intent.binding);
 if(intent.action==='calculate'&&intent.binding.mode==='reference'){
  const ref=lookup(state,intent.binding.handle);
  if(ref.variant!==null&&ref.task.kind!=='loan'){
   if(state.pending)fail('TASK_SCENARIO_ALTERNATIVE_CONFLICT');
   const input=scenarioVariant(ref.task,ref.variant);
   if(!input||input.kind!==intent.parameters.calculator)fail('TASK_CONTEXT_INCOMPATIBLE');
   if(input.kind==='loan'){
    const {kind,...draft}=input;
    const updated={...draft};
    for(const edit of intent.parameters.edits){
     if(edit.op==='clear')fail('TASK_SCENARIO_ALTERNATIVE_CONFLICT');
     if(!sourceOccurrences(edit.quote,env.question).length)fail('TASK_EVIDENCE_MISSING');
     Object.assign(updated,{[edit.field]:clone(edit.value)});
    }
    let inputs:LoanInput[];try{inputs=[parseCalculatorInput({kind:'loan',...updated}) as LoanInput];}catch{fail('TASK_SCENARIO_ALTERNATIVE_CONFLICT');}
    return start(state,env,{kind:'loan',input:updated,inputs},intent.presentation,ref.task.handle);
   }
   previous=variantCalculation(ref);
  }
 }
 if(intent.action==='calculate')return intent.parameters.calculator==='loan'?prepareLoan(state,env,intent,previous):prepareCalculation(state,env,intent,previous);
 const pending=intent.binding.mode==='answer'?state.pending?.draft:null;
 if(pending&&pending.kind!=='read'||previous&&previous.kind!=='read')fail('TASK_CONTEXT_INCOMPATIBLE');
 // Read-metric clarification is deliberately separate from the loan draft.
 const p=intent.parameters,prior=previous as ReadTask|null;
 const metric=p.metric??(pending?.kind==='read'?pending.metric:null)??prior?.node.query.metric??null;
 const pin=intent.binding.mode==='reference'||intent.binding.mode==='continue'&&intent.binding.conditions==='pin';
 const initial=pending?.kind==='read'?mergeDraft(pending.filter,pending.global,env.global):undefined;
 if(pending?.kind==='read'){
  const proved=localComposedReadClarification(env.question,state);
  // A complete metric-only reply may not carry model-invented changes.
  if(proved?.action==='read'&&(p.metric!==proved.parameters.metric||p.conditions.length||p.groupFilter||p.rowSelection||
     p.grouping!==null&&p.grouping!==pending.grouping||p.comparison!==null&&p.comparison!==pending.comparison||
     Object.keys(p.options).length))fail('TASK_CLARIFICATION_FIELD_CONFLICT');
  // The pending selection is fixed even if the UI changes before the answer.
  const fixed=pending.filter.operationIds,current=env.global.filter.operationIds;
  if(initial&&fixed)initial.operationIds=fixed.filter(id=>!current||current.includes(id));
 }
 const grouping=p.grouping??(pending?.kind==='read'?pending.grouping:null),comparison=p.comparison??(pending?.kind==='read'?pending.comparison:null);
 let node=readBase(state,env,prior,pin,metric??'expenses',grouping,'none',[],initial);
 const conditions=[...p.conditions],yearReference=prior?.node.query.filter??(pending?.kind==='read'?pending.filter:{});
 if(!conditions.some(e=>e.field==='period'||e.field==='postedPeriod')&&(p.options.dateBasis??prior?.node.query.options?.dateBasis)!=='posted'){
  try{const edit=sourcePeriodEdit(env.question,env.date,node.query,yearReference);if(edit)conditions.push(edit);}catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/.test(error.message))fail(error.message);throw error;}
 }
 const options={...(pending?.kind==='read'?pending.options:prior?.node.query.options),...p.options};
 const savingsProjection=selectedSavingsProjection(env.question);
 if(savingsProjection!==null){
  if(prior?.node.query.options?.purpose!=='savings'||p.options.reductionPercent!==savingsProjection||p.conditions.length||p.groupFilter||p.rowSelection||p.metric!==null||p.grouping!==null||p.comparison!==null)fail('TASK_EVIDENCE_MISSING');
  options.savingsProjection='month_year';
 }
 if(options.purpose!=='savings')delete options.savingsProjection;
 const inheritedMetric=prior?.node.query.metric??(pending?.kind==='read'?pending.metric:null);
 const changesMetric=!!(p.metric&&inheritedMetric&&p.metric!==inheritedMetric);
 if(p.groupFilter){
  if(p.groupFilter.operation==='replace_threshold'&&changesMetric)fail('TASK_GROUP_THRESHOLD_UNIT_CONFLICT');
  try{
   const groupFilter=compileGroupFilter(p.groupFilter,env.question,metric??'expenses',options.groupFilter);
   if(groupFilter)options.groupFilter=groupFilter;
   else delete options.groupFilter;
  }catch(error){if(error instanceof TypeError&&/^TASK_[A-Z_]+$/u.test(error.message))fail(error.message);throw error;}
 }else if(options.groupFilter&&changesMetric)fail('TASK_GROUP_THRESHOLD_UNIT_CONFLICT');
 if(options.groupFilter&&(!metric||['none','operation'].includes(node.query.grouping)||options.purpose&&options.purpose!=='summary'||
    options.statistic&&options.statistic!=='sum'))fail('TASK_GROUP_SCOPE_CONFLICT');

 const protectedIds=new Set(options.savingsProtectedCategoryIds??[]);
 const edits:ConditionEdit[]=conditions.flatMap((edit):ConditionEdit[]=>{
  if(edit.op==='set'){
   if(options.purpose==='savings'&&edit.field==='categories'&&/^.+?\s+не трогай$/iu.test(edit.expression.trim())){
    const resolved=expressionEdit(edit.field,edit.expression,env,{...node.query,filter:{...node.query.filter,excludedCategoryIds:[]}},yearReference);
    if(resolved.op!=='set'||resolved.value.excludedCategoryIds?.length!==1)fail('TASK_EVIDENCE_MISSING');
    const category=env.catalog.categories.find(c=>c.id===resolved.value.excludedCategoryIds![0]);if(!category)fail('TASK_EVIDENCE_MISSING');
    protectedIds.add(category.parentId??category.id);return [];
   }
   return [expressionEdit(edit.field,edit.expression,env,node.query,yearReference)];
  }
  if(edit.op==='clear')return [{field:edit.field,op:'clear'}];
  const value=pick(env.global.filter,edit.field);return [Object.keys(value).length?{field:edit.field,op:'set',value}:{field:edit.field,op:'clear'}];
 });
 node=readBase(state,env,prior,pin,metric??'expenses',grouping,comparison,edits,initial);
 if(p.rowSelection?.operation==='clear'){
  if(!node.query.filter.rowSelection)fail('TASK_ROW_SELECTION_CONTEXT_REQUIRED');
  if(!sourceOccurrences(p.rowSelection.quote,env.question).length||!/(?:сним|убер|отмен|отключ|без )/u.test(foldSource(p.rowSelection.quote)))fail('TASK_EVIDENCE_MISSING');
  delete node.query.filter.rowSelection;
 }else if(p.rowSelection?.operation==='set'){
  const rowSelection=p.rowSelection.anyOf.map(alternative=>alternative.map(({field,expression,quote,negated})=>{
   if(!sourceOccurrences(quote,env.question).length||!sourceOccurrences(expression,quote).length)fail('TASK_EVIDENCE_MISSING');
   const compiled=expressionEdit(field,expression,env,{...node.query,filter:{}});
   if(compiled.op!=='set')return fail('TASK_EVIDENCE_MISSING');
   return {filter:compiled.value,negated};
  }));
  node.query.filter=parseOperationsFilter({...node.query.filter,rowSelection});
 }
 const requestedCategories=intent.binding.mode==='new'?quotedCategoryUnion(env.question):null;
 if(requestedCategories){
  if(node.query.metric!=='expenses')fail('TASK_EVIDENCE_MISSING');
  const expected=requestedCategories.map(name=>{
   const edit=expressionEdit('categories',name,env,node.query);
   if(edit.op!=='set')return fail('TASK_EVIDENCE_MISSING');
   return canonical(pick(edit.value,'categories'));
  });
  const actual=node.query.filter.rowSelection?.map(branch=>branch.filter(term=>!term.negated&&(term.filter.categoryIds?.length||term.filter.subcategoryIds?.length)).map(term=>canonical(pick(term.filter,'categories'))));
  if(!actual||actual.some(branch=>branch.length!==1)||new Set(actual.flat()).size!==new Set(expected).size||expected.some(category=>!actual.some(branch=>branch[0]===category)))fail('TASK_EVIDENCE_MISSING');
 }
 if(options.purpose==='savings'&&protectedIds.size)options.savingsProtectedCategoryIds=[...protectedIds];
 else delete options.savingsProtectedCategoryIds;
 if(options.purpose!=='recurring')delete options.regularOnly;
 const analytical=analyticalReadSpec(env.question,env.date);
 const analyticalChild=analytical?.combined&&node.query.metric==='gross_expenses'&&node.query.filter.kind==='purchase'&&options.statistic==='mean';
 if(analytical&&!analyticalChild){
  const expected=analytical.parameters;
  if(node.query.metric!==expected.metric||node.query.grouping!==expected.grouping||node.query.comparison!==expected.comparison||
     (analytical.weekdayGroups?!analytical.weekdayGroups.some(days=>canonical(days)===canonical(p.options.weekdays??[])):p.options.weekdays!==undefined)||
     options.statistic!==expected.options.statistic||options.granularity!==expected.options.granularity||options.topN!==expected.options.topN||
     canonical(options.comparisonPeriod??null)!==canonical(expected.options.comparisonPeriod??null)||p.conditions.some(e=>e.field!=='period'))
   fail('TASK_ANALYSIS_SCOPE_CONFLICT');
  options.analysisMode=analytical.mode;
 }else if(!analytical&&dailyMeanSourceSignal(env.question)&&node.query.metric==='expenses'){
  // A reviewed model may supply extra owned account/category filters; the
  // calendar denominator still has to be proved from the original question.
  if(options.statistic!=='mean'||node.query.grouping==='operation'||options.dateBasis==='posted')fail('TASK_ANALYSIS_SCOPE_CONFLICT');
  options.analysisMode='calendar_daily_mean';
 }else if(options.analysisMode){
  const compatible=options.analysisMode==='calendar_daily_mean'?node.query.metric==='expenses'&&node.query.grouping!=='operation'&&options.statistic==='mean'&&options.dateBasis!=='posted':
   options.analysisMode==='top_category_share'?node.query.metric==='expenses'&&node.query.grouping==='category'&&node.query.comparison==='none'&&options.topN!==undefined&&Number.isInteger(options.topN)&&options.topN>=1&&options.topN<=50&&(!options.statistic||options.statistic==='sum'):
   options.analysisMode==='category_declines'?node.query.metric==='expenses'&&node.query.grouping==='category'&&node.query.comparison!=='none'&&(!options.statistic||options.statistic==='sum'):
   node.query.metric==='expenses'&&node.query.grouping==='time'&&node.query.comparison==='none'&&options.granularity==='month'&&(!options.statistic||options.statistic==='sum');
  if(!compatible)delete options.analysisMode;
 }
 if(analytical?.defaultPeriod&&(!node.query.filter.from&&!node.query.filter.through||analytical.defaultPeriod==='last_twelve_complete')){
  const period=analytical.defaultPeriod==='previous_month'?'прошлый месяц':'последние 12 полных месяцев';
  node.query.filter=parseOperationsFilter({...node.query.filter,...periodLiteral(period,period,env.date)});
 }
 if(options.analysisMode||analyticalChild){
  if(options.analysisMode==='calendar_daily_mean'&&!node.query.filter.from&&!node.query.filter.through)
   node.query.filter=parseOperationsFilter({...node.query.filter,...periodLiteral('прошлый месяц','прошлый месяц',env.date)});
  const {from,through}=node.query.filter;
  if(!from||!through||from>env.date)fail('TASK_ANALYSIS_PERIOD_REQUIRED');
  if(through>env.date)node.query.filter=parseOperationsFilter({...node.query.filter,through:env.date});
  if(options.comparisonPeriod){
   if(options.comparisonPeriod.from>env.date)fail('TASK_ANALYSIS_PERIOD_REQUIRED');
   if(options.comparisonPeriod.through>env.date)options.comparisonPeriod={...options.comparisonPeriod,through:env.date};
  }
 }
 node.query=parseTool({...node.query,options}) as Query;
 if(requestsMatchedMonths(env.question)){
  const periods=matchedMonthPeriods(env.date),{from,through}=node.query.filter;
  if(comparison!=='custom'||from!==periods.current.from||through!==env.date||node.query.options?.dateBasis==='posted')fail('TASK_COMPARISON_PERIOD_MISMATCH');
  if(p.options.comparisonPeriod&&canonical(p.options.comparisonPeriod)!==canonical(periods.base))fail('TASK_COMPARISON_PERIOD_MISMATCH');
  node.query={...node.query,filter:{...node.query.filter,...periods.current},options:{...node.query.options,comparisonPeriod:periods.base}};
 }
 const seasonal=seasonSource(env.question);
 if(seasonal.length){
  const unresolved=seasonal.find(source=>source.error);
  if(unresolved?.error)fail(unresolved.error);
  const scope=node.query.filter;
  const dates=[scope,{from:scope.postedFrom,through:scope.postedThrough},node.query.options?.comparisonPeriod];
  if(seasonal.some(source=>!dates.some(period=>period?.from===source.period?.from&&period?.through===source.period?.through)))
   fail('TASK_PERIOD_EVIDENCE_MISMATCH');
 }
 const temporal=exactTemporalRead(env.question,env.date);
 if(temporal){
  const f=node.query.filter,p=temporal.operationPeriod;
  if(node.query.metric!=='operation_count'||node.query.grouping!=='operation'||node.query.comparison!=='none'||node.query.options?.dateBasis==='posted'||f.from!==p.from||f.through!==p.through)fail('TASK_TEMPORAL_SCOPE_CONFLICT');
  if(temporal.kind==='dual'&&(f.kind!=='purchase'||f.postedFrom!==temporal.postedPeriod.from||f.postedThrough!==temporal.postedPeriod.through))fail('TASK_TEMPORAL_SCOPE_CONFLICT');
  if(temporal.kind==='window'&&(f.amountThrough!=='-1'||f.amountBasis!=='signed_operation'||canonical(node.query.options?.clock)!==canonical(temporal.clock)||canonical(node.query.options?.weekdays)!==canonical(temporal.days)))fail('TASK_TEMPORAL_SCOPE_CONFLICT');
 }
 if(p.options.weekdays?.length){
  if(!hasWeekdaySource(p.options.weekdays,env.question)&&!analytical?.weekdayGroups?.some(days=>canonical(days)===canonical(p.options.weekdays))&&!(temporal?.kind==='window'&&canonical(temporal.days)===canonical(p.options.weekdays)))fail('TASK_EVIDENCE_MISSING');
  node.query={...node.query,filter:parseOperationsFilter({...node.query.filter,weekdays:p.options.weekdays})};
 }
 if(p.options.clock){
  if(temporal?.kind==='window'){
   if(canonical(p.options.clock)!==canonical(temporal.clock))fail('TASK_EVIDENCE_MISSING');
   node.query={...node.query,filter:parseOperationsFilter({...node.query.filter,timeFrom:temporal.clock.from,timeThrough:temporal.clock.through})};
  }else{
   if(p.options.clock.through||!p.options.clock.from||p.options.clock.from!==clockFromQuestion(env.question))fail('TASK_EVIDENCE_MISSING');
   node.query={...node.query,filter:parseOperationsFilter({...node.query.filter,timeFrom:p.options.clock.from})};
  }
 }
 if(node.query.options?.purpose==='recurring'&&asksForRegularSubscriptions(env.question))
  node.query={...node.query,options:{...node.query.options,regularOnly:true}};
 if(!node.query.filter.from&&!node.query.filter.through&&
   (node.query.options?.purpose==='savings'||node.query.options?.purpose==='recurring')){
  const period='последние 3 полных месяца';
  const range=periodLiteral(period,period,env.date);
  if(node.query.options.purpose==='recurring'&&asksForRecentRecurringPayments(env.question))range.through=env.date;
  node.query={...node.query,filter:parseOperationsFilter({...node.query.filter,...range})};
 }
 if(node.query.comparison==='custom'&&!node.query.options?.comparisonPeriod)fail('TASK_COMPARISON_PERIOD_REQUIRED');
 if(!metric)return wait(state,env,{kind:'read',metric:null,grouping:node.query.grouping,comparison:node.query.comparison,filter:node.query.filter,options:node.query.options??{},global:clone(env.global)},null,'TASK_INPUT_REQUIRED',['metric']);
 return start(state,env,{kind:'read',node},intent.presentation,prior?.handle??null);
}
/** Caller must authorize before exposing state/aliases; guard also checks the
 * expected access/data revisions at execution. A future DB adapter must make
 * that check and its read one consistent snapshot. No permissive default. */
type ExecutionServices={guard:(task:Prepared)=>Promise<void>;read:(query:Query,task:Prepared)=>Promise<WidgetResult>;readSavings?:(query:Query,result:WidgetResult)=>SavingsReviewBaseline[];readReport?:(queries:ReportRead[],goalBudget?:boolean)=>Promise<WidgetResult[]>;readGraph?:GraphReadSnapshot;monthlyReport?:(request:MonthlyReportRequest,global:GlobalSnapshot)=>Promise<Answer>;savingsReview?:(request:SavingsFollowup,prior:SavingsReviewPrior|null)=>Promise<SavingsReviewResult>;budgets?:(request:BudgetTaskRequest)=>Promise<BudgetReadResult>;propose?:(change:NextChange,sourceAnswerId:string|null)=>Promise<AssistantProposal>;source?:(request:FinancialSourceRequest,freshBankTerms?:true)=>Promise<FinancialSourcesResult>};
const executedOutcomes=new WeakMap<Outcome,{task:string;outcome:string}>();
export function exactExecutedOutcome(task:Prepared,outcome:Outcome):boolean{
 const proof=executedOutcomes.get(outcome);
 return !!proof&&task.kind===outcome.kind&&proof.task===canonical(task)&&proof.outcome===canonical(outcome);
}
/** Preserve the process-local proof across the workflow's defensive copies. */
export function copyExecutedOutcomeProof(source:Outcome,copy:Outcome):void{
 const proof=executedOutcomes.get(source);
 if(proof&&proof.outcome===canonical(copy))executedOutcomes.set(copy,proof);
}
function freezeExecutionInput<T>(value:T):T{
 if(value&&typeof value==='object'){
  for(const child of Object.values(value))freezeExecutionInput(child);
  Object.freeze(value);
 }
 return value;
}
/** A successful result can enter state only after this exact prepared plan
 * has executed. Seal all ordered inputs, results, graphs and adapter output
 * without repeating financial arithmetic. The seal is process-local, not
 * a model/HTTP/checkpoint field. Durable replay uses the existing journal. */
export async function executeTask(task:Prepared,services:ExecutionServices):Promise<Outcome>{
 // Take the snapshot before the first asynchronous guard or adapter.
 const snapshot=freezeExecutionInput(clone(task));
 const expected=canonical(snapshot);
 const outcome=await executeTaskInternal(snapshot,services);
 if(canonical(task)!==expected)fail('TASK_RESULT_KIND_MISMATCH');
 executedOutcomes.set(outcome,{task:expected,outcome:canonical(outcome)});
 return outcome;
}
async function executeTaskInternal(task:Prepared,services:ExecutionServices):Promise<Outcome>{
 await services.guard(clone(task));
 if(task.kind==='calculation')return {kind:'calculation',result:calculateFinancial(task.input) as GeneralCalculatorResult};
 if(task.kind==='read'){
  const result=await services.read(clone(task.node.query),clone(task));assertReadResultScope(task.node.query,result);await services.guard(clone(task));
  const savingsPlan=task.node.query.options?.purpose==='savings'&&services.readSavings?services.readSavings(clone(task.node.query),clone(result)):undefined;
  if(savingsPlan&&!validateSavingsPlanSnapshot(savingsPlan,task.node.query,result))fail('TASK_RESULT_KIND_MISMATCH');
  return {kind:'read',result:clone(result),...(savingsPlan?{savingsPlan:clone(savingsPlan)}:{})};
 }
 if(task.kind==='read_report'){
  if(!services.readReport)fail('TASK_ADAPTER_NOT_IN_PILOT');
  const results=await services.readReport(clone(task.queries),!!task.goalBudget);await services.guard(clone(task));
  if(results.length!==task.queries.length)fail('TASK_RESULT_KIND_MISMATCH');
  for(const [i,result] of results.entries())assertReadResultScope(task.queries[i]!.query,result);
  // Goal budgets require the complete evidence set; no partial confirmation.
  if(task.goalBudget)return {kind:'read_report',results:clone(results)};
  const partition=partitionReadReportResults(task.queries,results);
  if(!partition.results.length)fail(partition.unavailable?.[0]?.code??'TASK_RESULT_KIND_MISMATCH');
  if(!readReportResultsValid(task.queries,partition.results,partition.unavailable))fail('TASK_RESULT_KIND_MISMATCH');
  return {kind:'read_report',...clone(partition)};
 }
 if(task.kind==='composed_report'){
  const monthlySources=new Set(task.sections.flatMap(section=>section.kind==='bound_calculation'||section.kind==='bound_loan'||section.kind==='goal'||section.kind==='read'?(section.bindings??[]).filter(binding=>binding.fact==='monthly_average').map(binding=>binding.step):[]));
  const graphRead=(section:Extract<CompositionSection,{kind:'read'}>,query=section.query):ReportRead=>({query,presentation:section.presentation,...(monthlySources.has(section.key)?{monthlyEvidence:true as const}:{})});
  const queries=task.sections.flatMap(section=>section.kind==='read'?[graphRead(section)]:[]);
  const specialized=task.sections.some(section=>section.kind==='refund_cohort'||section.kind==='specialized_read');
  const dynamic=specialized||task.sections.some(section=>section.kind==='read'&&section.bindings?.length||section.kind==='savings_review'&&savingsReviewSourceSteps(section).length>0);
  // Use one guarded snapshot for all graph reads, not just dynamic reads.
  // The legacy batch adapter remains usable for purely static read inputs.
  const graph=(queries.length>0||specialized)&&!!services.readGraph;
  if(dynamic&&!graph||queries.length&&!graph&&!services.readReport)fail('TASK_ADAPTER_NOT_IN_PILOT');
  const reads=!graph&&queries.length?await services.readReport!(clone(queries)):[];
  if(!graph&&reads.length!==queries.length)fail('TASK_RESULT_KIND_MISMATCH');
  // Special read-only sections run outside the ordinary graph snapshot to
  // avoid recursively acquiring a database transaction. Every adapter and
  // the final commit share the same access/data revision fences.
  const special=new Map<string,CompositionResult>();
  for(const s of task.sections){
   if(s.kind==='public_bank_scenario'){
    let sources:FinancialSourcesResult|undefined;
    if(!publicBankScenarioMissing(s.scenario)){
     if(!services.source)fail('TASK_ADAPTER_NOT_IN_PILOT');
     sources=await services.source(clone(s.scenario.request),true);await services.guard(clone(task));
    }
    special.set(s.key,{key:s.key,kind:s.kind,...(sources?{sources:clone(sources)}:{}),application:applyPublicBankScenario(s.scenario,sources,s.date)});
   }else if(s.kind==='monthly_report'){
    if(!services.monthlyReport)fail('TASK_ADAPTER_NOT_IN_PILOT');
    const answer=await services.monthlyReport(clone(s.request),clone(s.global));await services.guard(clone(task));
    if(!validateMonthlyReportAnswer(answer,s.request,s.global))fail('TASK_RESULT_KIND_MISMATCH');
    special.set(s.key,{key:s.key,kind:s.kind,answer:clone(answer)});
   }else if(s.kind==='savings_review'&&!savingsReviewSourceSteps(s).length){
    if(!services.savingsReview)fail('TASK_ADAPTER_NOT_IN_PILOT');
    const review=await services.savingsReview(clone(s.request),clone(s.prior));await services.guard(clone(task));
    if(!validateSavingsReviewResult(review,s.request,s.prior,s.date))fail('TASK_RESULT_KIND_MISMATCH');
    special.set(s.key,review.clarification?{key:s.key,kind:'error',code:'TASK_SAVINGS_REVIEW_INPUT_REQUIRED'}:{key:s.key,kind:s.kind,review:clone(review)});
   }
  }
  const run=async(reader?:GraphReader)=>{
  let readIndex=0;
  const sections:CompositionResult[]=[];
  const calculations=new Set<CompositionResult>();
  const appendCalculation=(result:Extract<CompositionResult,{kind:'calculation'|'bound_calculation'|'loan'|'bound_loan'}>)=>{
   sections.push(result);calculations.add(result);
  };
  // The graph is topologically ordered by the compiler. Every node has its
  // own result; only explicitly bound dependents inherit a domain failure.
  for(const [index,section] of task.sections.entries()){
   if(compositionDependencyFailed(section,sections)){
    sections.push({key:section.key,kind:'error',code:'TASK_COMPOSITION_DEPENDENCY_FAILED'});continue;
   }
   if(section.kind==='unavailable'){
    sections.push({key:section.key,kind:'error',code:section.code});continue;
   }
   if(section.kind==='blocked'){
    sections.push({key:section.key,kind:'error',code:'TASK_COMPOSITION_RECOVERY_INPUT_REQUIRED'});continue;
   }
   if(section.kind==='savings_review'&&savingsReviewSourceSteps(section).length){
    const source=resolveFreshSavingsReviewSource(savingsReviewSourceSteps(section),section.request,task.sections.slice(0,index),sections);
    if(!source){sections.push({key:section.key,kind:'error',code:'TASK_SAVINGS_PLAN_SELECTION_REQUIRED'});continue;}
    if(!reader?.reviewSavings)fail('TASK_RESULT_KIND_MISMATCH');
    const review=await reader.reviewSavings(clone(section.request),clone(source));
    if(!validateSavingsReviewResult(review,section.request,source,section.date)||review.legacyPlan)fail('TASK_RESULT_KIND_MISMATCH');
    sections.push(review.clarification?{key:section.key,kind:'error',code:'TASK_SAVINGS_REVIEW_INPUT_REQUIRED'}:{key:section.key,kind:section.kind,review:clone(review)});continue;
   }
   if(section.kind==='monthly_report'||section.kind==='savings_review'||section.kind==='public_bank_scenario'){
    const result=special.get(section.key);if(!result)fail('TASK_RESULT_KIND_MISMATCH');sections.push(result);continue;
   }
   if(section.kind==='explanation'){
    sections.push({key:section.key,kind:'explanation',text:resolveEducationSection(section,task.sections.slice(0,index),sections)});continue;
   }
   if(section.kind==='refund_cohort'){
    if(!reader?.readCohort)fail('TASK_ADAPTER_NOT_IN_PILOT');
    const result=await reader.readCohort(clone(section.request));
    if(!validRefundCohortResult(result))fail('TASK_RESULT_KIND_MISMATCH');
    sections.push({key:section.key,kind:section.kind,result:clone(result)});continue;
   }
   if(section.kind==='specialized_read'){
    if(!reader?.readSpecialized)fail('TASK_ADAPTER_NOT_IN_PILOT');
    const result=await reader.readSpecialized(clone(section.request));
    if(!validSpecializedResult(section.request.mode,result))fail('TASK_RESULT_KIND_MISMATCH');
    sections.push({key:section.key,kind:section.kind,result:clone(result)});continue;
   }
   if(section.kind==='contract_terms'){
    if(!validContractTerms(section.terms))fail('TASK_RESULT_KIND_MISMATCH');
    sections.push({key:section.key,kind:section.kind,terms:clone(section.terms)});continue;
   }
   if(section.kind==='read'){
    let bound:ReturnType<typeof resolveBoundRead>|undefined;
    if(section.bindings?.length){try{bound=resolveBoundRead(section,task.sections.slice(0,index),sections);}catch(error){const code=compositionDomainError(error);if(!code)throw error;sections.push({key:section.key,kind:'error',code});continue;}}
    const query=bound?.query??section.query;
    // Exceptions from a private read are not assumed recoverable. Only a
    // deterministic, explicitly classified unavailable result is local.
    const result=reader?await reader(clone(graphRead(section,query))):reads[readIndex++]!;
    const code=compositionReadError(query,result);
    if(code){sections.push({key:section.key,kind:'error',code});continue;}
    const needsPlan=task.sections.some(s=>s.kind==='savings_review'&&savingsReviewSourceSteps(s).includes(section.key));
    const savingsPlan=freshSavingsPlanSection([section],section.key)?services.readSavings?.(clone(query),clone(result)):undefined;
    if(needsPlan&&!savingsPlan||savingsPlan&&!validateSavingsPlanSnapshot(savingsPlan,query,result))fail('TASK_RESULT_KIND_MISMATCH');
    sections.push({key:section.key,kind:'read',result:clone(result),...(savingsPlan?{savingsPlan:clone(savingsPlan)}:{}),...(bound?{query:bound.query,facts:bound.facts}:{})});continue;
   }
   try{
    if(section.kind==='goal'){
     const resolved=resolveGoalCompositionInput(section,task.sections.slice(0,index),sections);
     sections.push({key:section.key,kind:section.kind,...resolved,result:calculateFinancial(resolved.execution.input) as GeneralCalculatorResult});continue;
    }
    if(section.kind==='calculation'){
     appendCalculation({key:section.key,kind:'calculation',result:calculateFinancial(section.input) as GeneralCalculatorResult});continue;
    }
    if(section.kind==='loan'){
     appendCalculation({key:section.key,kind:'loan',results:section.inputs.map(input=>calculateFinancial(input) as LoanResult)});continue;
    }
    if(section.kind==='bound_loan'){
     const resolved=resolveBoundLoanInput(section,task.sections.slice(0,index),sections);
     appendCalculation({key:section.key,kind:'bound_loan',result:calculateFinancial(resolved.input) as LoanResult,facts:resolved.facts});continue;
    }
    const resolved=resolveBoundCompositionInput(section,task.sections.slice(0,index),sections,calculations);
    appendCalculation({key:section.key,kind:'bound_calculation',result:calculateFinancial(resolved.input) as GeneralCalculatorResult,facts:resolved.facts});
   }catch(error){
    const code=compositionDomainError(error);
    if(!code)throw error;
    sections.push({key:section.key,kind:'error',code});
   }
  }
  return sections;
  };
  await services.guard(clone(task));
  let graphProof:string|undefined,invoked=false;
  const sections=graph?await services.readGraph!(async reader=>{
   if(invoked)fail('TASK_RESULT_KIND_MISMATCH');
   invoked=true;
   const produced=await run(reader);
   graphProof=canonical(produced);
   return produced;
  }):await run();
  if(graph&&(!invoked||graphProof!==canonical(sections)))fail('TASK_RESULT_KIND_MISMATCH');
  // An all-error report is not a successful task.
  if(sections.every(section=>section.kind==='error'))fail(sections[0]?.kind==='error'?sections[0].code:'TASK_RESULT_KIND_MISMATCH');
  if(!compositionResultsValid(task.sections,sections))fail('TASK_RESULT_KIND_MISMATCH');
  await services.guard(clone(task));
  return {kind:'composed_report',sections:clone(sections)};
 }
 if(task.kind==='proposal'){
  if(!services.propose)fail('TASK_ADAPTER_NOT_IN_PILOT');
  const proposal=await services.propose(clone(task.change),task.sourceAnswerId);await services.guard(clone(task));
  return {kind:'proposal',proposal:clone(proposal)};
 }
 if(task.kind==='savings_review'){
  if(!services.savingsReview)fail('TASK_ADAPTER_NOT_IN_PILOT');
  const review=await services.savingsReview(clone(task.request),clone(task.prior));await services.guard(clone(task));
  if(!validateSavingsReviewResult(review,task.request,task.prior,task.date))fail('TASK_RESULT_KIND_MISMATCH');
  return {kind:'savings_review',review:clone(review)};
 }
 if(task.kind==='monthly_report'){
  if(!services.monthlyReport)fail('TASK_ADAPTER_NOT_IN_PILOT');
  const answer=await services.monthlyReport(clone(task.request),clone(task.global));await services.guard(clone(task));
  if(!validateMonthlyReportAnswer(answer,task.request,task.global))fail('TASK_RESULT_KIND_MISMATCH');
  return {kind:'monthly_report',answer:clone(answer)};
 }
 if(task.kind==='budgets'){
  if(!services.budgets)fail('TASK_ADAPTER_NOT_IN_PILOT');
  const result=await services.budgets(clone(task.request));await services.guard(clone(task));
  return {kind:'budgets',result:clone(result)};
 }
 if(task.kind==='source'){
  if(!services.source)fail('TASK_ADAPTER_NOT_IN_PILOT');
  const result=await services.source(clone(task.request),task.publicBank?true:undefined);await services.guard(clone(task));
  // The trusted adapter must return evidence for this exact public request,
  // not a cached reply for a different product, bank, date or amount.
  if(result.version!=='cashneuro-financial-sources/1'||canonical(result.request)!==canonical(task.request)||!result.sources.length)fail('TASK_RESULT_KIND_MISMATCH');
  if(task.publicBank)return {kind:'source',result:clone(result),publicBank:applyPublicBankScenario(task.publicBank.scenario,result,task.publicBank.date)};
  const application=task.goalMarket&&task.request.kind==='market_reference'?applyGoalMarket(task.goalMarket.draft,task.request,result,task.goalMarket.selection,task.goalMarket.date):null;
  if(application){
   const plan=relatedPlan(application,task.goalMarket!.date);
   if('missing' in plan)return {kind:'source',result:clone(result),application:{kind:'missing',message:plan.message}};
   if(plan.kind==='loan')return {kind:'source',result:clone(result),application:{kind:'loan',results:plan.inputs.map(input=>calculateFinancial(input) as LoanResult)}};
   return {kind:'source',result:clone(result),application:{kind:'calculation_comparison',results:plan.inputs.map(input=>calculateRelatedFinancial(input) as GeneralCalculatorResult)}};
  }
  return {kind:'source',result:clone(result)};
 }
 if(task.kind==='deposit_comparison'){
  const results=task.inputs.map(input=>calculateFinancial(input) as DepositResult);
  const values=ranked(results.map(result=>task.criterion==='value'?result.endingMinor:result.interestMinor),task.objective);
  return {kind:'deposit_comparison',results,...values,...(task.differentTerms?{winnerIndexes:[]}:{})};
 }
 if(task.kind==='calculation_comparison')return {kind:'calculation_comparison',results:task.inputs.map(input=>(task.goalRelated?calculateRelatedFinancial(input):calculateFinancial(input)) as GeneralCalculatorResult)};
 const results=task.inputs.map(input=>calculateFinancial(input) as LoanResult);
 if(task.kind==='loan')return {kind:'loan',results};
 const valuesMinor=results.map(r=>task.criterion==='interest'?r.interestMinor:task.criterion==='total_paid'?r.totalPaidMinor:r.regularPaymentMinor);
 return {kind:'loan_comparison',results,...ranked(valuesMinor,task.objective)};
}
function ranked(valuesMinor:string[],objective:'min'|'max'):RankedValues{
 const values=valuesMinor.map(BigInt),best=values.reduce((a,b)=>objective==='min'?(a<b?a:b):(a>b?a:b));
 return {valuesMinor,deltasFromFirstMinor:values.map(v=>(v-values[0]!).toString()),winnerIndexes:values.flatMap((v,i)=>v===best?[i]:[])};
}
export function finishTask(state:State,env:Environment,task:Prepared,outcome:Outcome|{kind:'failed';code:string}):{applied:boolean;state:State}{
 check(state,env);
 if(!sameScope(task.scope,env.scope)||state.running?.requestId!==task.requestId||state.running.revision!==task.revision||state.revision!==task.revision)return {applied:false,state:clone(state)};
 const next=clone(state);next.revision++;next.running=null;
 if(task.accessRevision!==env.accessRevision||task.dataRevision!==env.dataRevision||outcome.kind==='failed'){
  if(task.kind!=='source')next.failure=outcome.kind==='failed'?outcome.code:'TASK_RESULT_STALE';
  const recoverable=outcome.kind==='failed'&&task.accessRevision===env.accessRevision&&task.dataRevision===env.dataRevision&&
   !/ACCESS|AUTH|STALE|SUPERSEDED|SCOPE|CANCEL|CONTEXT_CHANGED|DELIVERY_UNKNOWN|RECONCILIATION_REQUIRED/u.test(outcome.code);
  const recovery=task.recovery;
  if(recoverable&&recovery&&recovery.globalRevision===env.global.revision&&recovery.date===env.date&&recovery.timezone===(env.timezone??null)){
   next.active=recovery.active;
   if(recovery.pending)next.pending={...clone(recovery.pending),handle:'q'+next.revision};
   // Restore only the last committed draft, not an unexecuted tool result.
   // The next user turn can supply the missing data again; no automatic retry.
   next.failure=null;
  }else if(recoverable&&task.kind==='calculation'&&task.goal&&!recovery){
   next.pending={handle:'q'+next.revision,draft:clone(task.goal.draft),parent:task.parent};next.active=task.parent;next.failure=null;
  }
  if(recoverable&&task.kind==='composed_report'&&(!recovery||task.alternatives)&&outcome.kind==='failed'&&compositionErrorCodes.includes(outcome.code as CompositionErrorCode)){
   next.failedComposition={graph:savedCompositionGraph(task,env,[]),dataRevision:task.dataRevision};trimCompositionGraphs(next);
  }
  return {applied:true,state:next};
 }
 if(!exactExecutedOutcome(task,outcome))fail('TASK_RESULT_KIND_MISMATCH');
 if(task.kind==='savings_review'&&outcome.kind==='savings_review'&&outcome.review.clarification){
  next.active=task.recovery?.active??task.parent;next.pending=clone(task.recovery?.pending??null);next.failure=null;return {applied:true,state:next};
 }
 if(task.kind==='source'&&outcome.kind==='source'){
  next.failure=null;next.lastSource={requestId:task.requestId,request:clone(task.request)};
  if(outcome.application){
   const gm=task.goalMarket;
   const draft=gm&&task.request.kind==='market_reference'&&gm.date===env.date?applyGoalMarket(gm.draft,task.request,outcome.result,gm.selection,gm.date):null;
   if(!draft)fail('TASK_RESULT_KIND_MISMATCH');
   const plan=relatedPlan(draft,env.date);
   if('missing' in plan){
    if(outcome.application.kind!=='missing'||outcome.application.message!==plan.message)fail('TASK_RESULT_KIND_MISMATCH');
    draft.questionFields=[...plan.missing];next.pending={handle:'q'+next.revision,draft,parent:task.parent};next.active=task.parent;
   }else{
    if(next.history.length>=100)fail('TASK_HISTORY_LIMIT');
    if(outcome.application.kind==='missing'||plan.kind!==outcome.application.kind||outcome.application.results.length!==plan.inputs.length||outcome.application.results.some((r,i)=>canonical(r.input)!==canonical(plan.inputs[i])))fail('TASK_RESULT_KIND_MISMATCH');
    delete draft.questionFields;rememberRelated(draft);
    const common={handle:'t'+(next.history.length+1),requestId:task.requestId,dataRevision:task.dataRevision,goal:draft};
    if(plan.kind==='loan'&&outcome.application.kind==='loan')next.history.push({...common,kind:'loan',input:plan.input,results:clone(outcome.application.results)});
    else if(plan.kind==='calculation_comparison'&&outcome.application.kind==='calculation_comparison')next.history.push({...common,kind:'calculation_comparison',scenarios:plan.scenarios});
    else fail('TASK_RESULT_KIND_MISMATCH');
    next.pending=null;next.active=common.handle;
   }
  }
  return {applied:true,state:next};
 }
 if(task.kind==='read_report'&&task.goalBudget&&outcome.kind==='read_report'){
  if(outcome.unavailable||outcome.results.length!==task.queries.length)fail('TASK_GOAL_BUDGET_RESULT_INVALID');
  let candidate;try{candidate=buildGoalBudget(task.queries,outcome.results,env);}catch{fail('TASK_GOAL_BUDGET_RESULT_INVALID');}
  const draft={...clone(task.goalBudget),budgetCandidate:candidate};
  if(candidate.optimization)draft.optimizationBasis=optimizationBasis(draft);else delete draft.optimizationBasis;
  if(next.history.length>=100)fail('TASK_HISTORY_LIMIT');
  next.history.push({handle:'t'+(next.history.length+1),requestId:task.requestId,dataRevision:task.dataRevision,kind:'read_report',count:task.queries.length});
  next.pending={handle:'q'+next.revision,draft,parent:task.parent};next.active=task.parent;next.failure=null;return {applied:true,state:next};
 }
 if(next.history.length>=100)fail('TASK_HISTORY_LIMIT');
 const common={handle:'t'+(next.history.length+1),requestId:task.requestId,dataRevision:task.dataRevision};
 let stored:StoredTask;
 if(task.kind==='read'&&outcome.kind==='read'){
  next.book=acceptTaskResult(next.book,{status:'resolved',query:task.node.query,node:task.node,inheritedFrom:task.node.parent});
  stored={...common,kind:'read',node:clone(task.node),result:clone(outcome.result),...(outcome.savingsPlan?{savingsPlan:clone(outcome.savingsPlan)}:{})};
 }else if(task.kind==='read_report'&&outcome.kind==='read_report'){
  if(!readReportResultsValid(task.queries,outcome.results,outcome.unavailable))fail('TASK_RESULT_KIND_MISMATCH');
  // Preserve all requested scopes, including unavailable ones, for explicit retry.
  stored={...common,kind:'read_report',count:task.queries.length,parts:clone(task.queries),globalRevision:env.global.revision,...(outcome.unavailable?.length?{partial:true as const}:{})};
 }
 else if(task.kind==='composed_report'&&outcome.kind==='composed_report'){
  if(!compositionResultsValid(task.sections,outcome.sections))fail('TASK_RESULT_KIND_MISMATCH');
  if(task.alternatives&&outcome.sections.some((result,i)=>{
   const section=task.sections[i]!;
   if(result.kind==='error')return false;
   if(section.kind==='calculation'&&result.kind==='calculation')return canonical(section.input)!==canonical(result.result.input);
   if(section.kind==='loan'&&result.kind==='loan')return section.inputs.length!==1||result.results.length!==1||canonical(section.inputs[0])!==canonical(result.results[0]!.input);
   return true;
  }))fail('TASK_RESULT_KIND_MISMATCH');
  for(const [i,result] of outcome.sections.entries())if(result.kind==='savings_review'&&result.review.legacyPlan){const source=task.sections[i];if(source?.kind!=='savings_review'||source.prior?.kind!=='read')fail('TASK_RESULT_KIND_MISMATCH');const previous=next.history.find(t=>t.handle===source.prior!.handle);if(previous?.kind!=='read')fail('TASK_RESULT_KIND_MISMATCH');if(previous.savingsPlan&&canonical(previous.savingsPlan)!==canonical(result.review.legacyPlan))fail('TASK_RESULT_KIND_MISMATCH');previous.savingsPlan=clone(result.review.legacyPlan);}
  const partial=outcome.sections.some(section=>compositionResultIssue(section)||section.kind==='monthly_report'&&section.answer.report?.sections.some(s=>s.error));
  // Retain a unique verified scenario for a subsequent explicitly selected calendar turn.
  // The graph is still a report; other result types and ambiguous calendars cannot be continued as a calculator.
  const calendars:{section:number;input:CashflowCalendarInput;obligationSource?:RegistrySource}[]=[];
  for(const [index,result] of outcome.sections.entries()){
   if((result.kind!=='calculation'&&result.kind!=='bound_calculation')||result.result.input.kind!=='cashflow_calendar')continue;
   const source=task.sections[index]!;
   const input=source.kind==='bound_calculation'?result.result.input:source.kind==='calculation'?source.input:null;
   if(!input||input.kind!=='cashflow_calendar'||canonical(input)!==canonical(result.result.input))fail('TASK_RESULT_KIND_MISMATCH');
   calendars.push({section:index+1,input:clone(input),...((source.kind==='calculation'||source.kind==='bound_calculation')&&source.obligationSource?{obligationSource:clone(source.obligationSource)}:{})});
  }
  stored={...common,kind:'composed_report',count:task.sections.length,graph:savedCompositionGraph(task,env,outcome.sections),...(!task.alternatives&&calendars.length===1?{calendar:calendars[0]}:{}),...(partial?{partial:true as const}:!task.alternatives&&task.sections.length>=2&&task.sections.every(section=>section.kind==='loan')?{loanGroups:task.sections.map(section=>clone((section as Extract<CompositionSection,{kind:'loan'}>).inputs))}:{})};
 }
 else if(task.kind==='savings_review'&&outcome.kind==='savings_review'){
  if(!task.prior||!outcome.review.evidence)fail('TASK_RESULT_KIND_MISMATCH');
  if(outcome.review.legacyPlan){if(task.prior.kind!=='read')fail('TASK_RESULT_KIND_MISMATCH');const previous=next.history.find(t=>t.handle===task.prior!.handle);if(previous?.kind!=='read'||previous.savingsPlan!==undefined)fail('TASK_RESULT_KIND_MISMATCH');previous.savingsPlan=clone(outcome.review.legacyPlan);}
  stored={...common,kind:'read_report',count:outcome.review.evidence.kind==='comparison'?2:1,savingsReview:{planHandle:task.prior.handle,request:clone(task.request),evidence:clone(outcome.review.evidence)}};
 }
 else if(task.kind==='monthly_report'&&outcome.kind==='monthly_report')stored={...common,kind:'read_report',count:3,monthly:{request:clone(task.request),global:clone(task.global)},...(outcome.answer.report?.sections.some(s=>s.error)?{partial:true as const}:{})};
 else if(task.kind==='budgets'&&outcome.kind==='budgets')stored={...common,kind:'budgets',request:clone(task.request)};
 else if(task.kind==='proposal'&&outcome.kind==='proposal')stored={...common,kind:'proposal'};
 else if(task.kind==='deposit_comparison'&&outcome.kind==='deposit_comparison'){
  if(outcome.results.length!==task.inputs.length||outcome.results.some((r,i)=>canonical(r.input)!==canonical(task.inputs[i])))fail('TASK_RESULT_KIND_MISMATCH');
  const independentlyOwned=task.scenarios.every(handle=>!!calculationReference(lookup(state,handle)));
  stored={...common,kind:'deposit_comparison',scenarios:[...task.scenarios],...(independentlyOwned?{variantInputs:clone(task.inputs)}:{})};
 }
 else if(task.kind==='calculation_comparison'&&outcome.kind==='calculation_comparison'){
  if(outcome.results.length!==task.inputs.length||outcome.results.some((r,i)=>canonical(r.input)!==canonical(task.inputs[i])))fail('TASK_RESULT_KIND_MISMATCH');
  stored={...common,kind:'calculation_comparison',scenarios:[...task.scenarios],...(task.goalRelated?{goal:clone(task.goalRelated.draft)}:{variantInputs:clone(task.inputs)})};
 }
 else if(task.kind==='loan'&&outcome.kind==='loan')stored={...common,kind:'loan',input:clone(task.input),results:clone(outcome.results),...(task.goalRelated?{goal:clone(task.goalRelated.draft)}:{})};
 else if(task.kind==='calculation'&&outcome.kind==='calculation'){
  const {kind,...input}=task.input;stored={...common,kind:'calculation',calculator:kind,input:clone(input),result:clone(outcome.result),...(task.obligationSource?{obligationSource:clone(task.obligationSource)}:{}),...(task.goal?{goal:clone(task.goal.draft)}:{}),...(task.scenarioOrigin?{scenarioOrigin:task.scenarioOrigin}:{})};
 }
 else if(task.kind==='loan_comparison'&&outcome.kind==='loan_comparison'){
  // Keep the comparison as a checked result. Common conditions can continue;
  // divergent conditions require a choice, never an arbitrary first variant.
  const input:LoanDraft={},unresolvedFields:string[]=[];
  for(const field of ['principalRubles','annualRatePercent','months','payment','prepayments','rateChanges'] as const){
   const values=task.inputs.map(v=>v[field]);
   const identity=(value:typeof values[number])=>typeof value==='string'&&(field==='principalRubles'||field==='annualRatePercent')?calculatorRublesMinor(value):canonical(value);
   if(values.every(v=>identity(v)===identity(values[0]))){if(values[0]!==undefined)Object.assign(input,{[field]:clone(values[0])});}
   else if(field!=='payment')unresolvedFields.push(field);
  }
  stored={...common,kind:'loan',input,results:clone(outcome.results),unresolvedFields,comparison:clone(outcome)};
 }else return fail('TASK_RESULT_KIND_MISMATCH');
 if((stored.kind==='loan'||stored.kind==='calculation_comparison')&&stored.goal)rememberRelated(stored.goal);
 next.history.push(stored);next.active=task.kind==='savings_review'?task.parent:stored.handle;next.failure=null;delete next.failedComposition;
 if(stored.kind==='composed_report'||stored.kind==='calculation_comparison'||stored.kind==='deposit_comparison')trimCompositionGraphs(next);
 return {applied:true,state:next};
}
function scenarioVariantProjection(task:StoredTask,active:string|null,question?:string){
 const inputs=savedScenarioInputs(task)??[];
 const relevant=!!question&&(/вариант|сценари/iu.test(question)&&active===task.handle||question.includes(task.handle+'_v'));
 const showInputs=relevant&&new TextEncoder().encode(JSON.stringify(inputs)).length<=16*1024;
 return inputs.map((input,i)=>({handle:task.handle+'_v'+(i+1),calculator:input.kind,...(task.kind==='composed_report'&&task.graph?.errors.some(e=>e.key===task.graph!.sections[i]?.key)?{unavailable:true}:{...(showInputs?{input:clone(input)}:{})})}));
}
export function taskProjection(state:State,question?:string){
 const selectedGraph=question?selectedRevisionGraph(state,revisionReportHandle(question)):null;
 const revision=question!==undefined&&reportRevisionSignal(question,!!selectedGraph),targets=revision&&question&&selectedGraph?revisionSectionIndexes(question,selectedGraph.graph):[];
 const pending=state.pending;
 const scope=state.scopedReadContext;
 const cohort=scope&&isCohortContext(scope)&&scope.generation===state.scope.generation&&question&&cohortEditSignal(question)?scope.request:null;
 const composition=pending?.draft.kind==='composed_report'?compositionPendingTarget(pending.draft):null;
 const missing=composition?composition.missing:pending?.draft.kind==='goal'?(pending.draft.questionFields??goalMissing(pending.draft)):pending?.draft.kind==='loan'?[...new Set([...['principalRubles','annualRatePercent','months'].filter(k=>(pending.draft as {input:Record<string,unknown>}).input[k]===undefined),...pending.draft.unresolvedFields??[]])]:pending?.draft.kind==='calculation'?[...new Set([...calculationMissing(pending.draft.calculator,pending.draft.input),...pending.draft.unresolvedFields??[]])]:['metric'];
 const pendingProjection:{handle:string;kind:Draft['kind'];missing:string[];calculator?:CalculationDraft['calculator']|'loan';composition?:CompositionQuestion;goal?:ReturnType<typeof goalProjection>}|null=
  pending?{handle:pending.handle,kind:pending.draft.kind,missing,...(pending.draft.kind==='goal'?{goal:goalProjection(pending.draft)}:pending.draft.kind==='calculation'?{calculator:pending.draft.calculator}:composition?{...(composition.section.kind==='goal'?{goal:goalProjection(composition.section.draft)}:composition.section.kind==='pending_read'?{}:{calculator:composition.section.calculator}),composition:compositionQuestion(composition)}:{})}:null;
 return {active:state.active,pending:pendingProjection,...(cohort?{cohort:{period:clone(cohort.period),next:clone(cohort.next)}}:{}),...(state.purchaseContext&&state.purchaseContext.generation===state.scope.generation?{purchaseAnalytics:purchaseContextProjection(state.purchaseContext)}:{}),...(state.eventExpenseDraft?{eventExpenseDraft:{eventDate:state.eventExpenseDraft.eventDate??null,days:state.eventExpenseDraft.days??null}}:{}),...(revision&&state.failedComposition?{failedComposition:savedGraphProjection(state.failedComposition.graph,selectedGraph?.handle===null?targets:[])}:{}),tasks:state.history.map(task=>task.kind==='read'?{handle:task.handle,kind:task.kind,metric:task.node.query.metric,grouping:task.node.query.grouping,comparison:task.node.query.comparison,period:{from:task.node.query.filter.from,through:task.node.query.filter.through},...(task.node.query.options?.groupFilter&&(task.handle===state.active||question?.includes(task.handle))?{groupFilter:clone(task.node.query.options.groupFilter)}:{}),...(task.node.query.filter.rowSelection?{logicalSelection:true as const}:{})}:
  task.kind==='composed_report'?{handle:task.handle,kind:task.kind,count:task.count,...(task.graph?.alternatives?{alternatives:true,...(task.graph.scenarioCriterion?{scenarioCriterion:task.graph.scenarioCriterion}:{}),variants:scenarioVariantProjection(task,state.active,question)}:{}),...(revision&&task.graph?{graph:savedGraphProjection(task.graph,selectedGraph?.handle===task.handle?targets:[])}:{}),...(task.partial?{partial:true as const}:{}),...(task.calendar?{calendar:{section:task.calendar.section,...(task.handle===state.active?{input:clone(task.calendar.obligationSource?.selectedCount!==undefined?registryProjection(task.calendar.input,task.calendar.obligationSource):task.calendar.input)}:{})}}:{})}:
  task.kind==='read_report'?{handle:task.handle,kind:task.kind,...(task.monthly?{monthlyReport:{from:task.monthly.request.from,through:task.monthly.request.through,observedThrough:task.monthly.request.observedThrough}}:{}),...(task.savingsReview?{savingsReview:{planHandle:task.savingsReview.planHandle,kind:task.savingsReview.evidence.kind}}:{}),...(task.partial?{partial:true as const}:{})}:
  task.kind==='proposal'?{handle:task.handle,kind:task.kind}:
  task.kind==='deposit_comparison'||task.kind==='calculation_comparison'?{handle:task.handle,kind:task.kind,scenarios:[...task.scenarios],...(task.variantInputs?{variants:scenarioVariantProjection(task,state.active,question)}:{}),...(task.kind==='calculation_comparison'&&task.goal?{goal:goalProjection(task.goal)}:{})}:
  task.kind==='budgets'?{handle:task.handle,kind:task.kind,view:task.request.view,date:task.request.date,named:!!task.request.names}:
  task.kind==='calculation'?{handle:task.handle,kind:task.kind,calculator:task.calculator,input:clone(task.obligationSource?.selectedCount!==undefined?registryProjection(task.input,task.obligationSource):task.input),...(task.goal?{goal:goalProjection(task.goal)}:{})}:{handle:task.handle,kind:task.kind,...(task.goal?{goal:goalProjection(task.goal)}:{}),variants:task.results.map((r,i)=>({handle:task.handle+'_v'+(i+1),input:clone(r.input)}))})};
}
/** Equality is proven using effective server filters. Only chat-local classes
 * and existing handles travel to the reviewer, never the scope signature. */
export function reportComparisonProjection(state:State){
 const classes=new Map<string,number>();
 return state.history.flatMap<{handle:string;scopeClass:number|null}>(task=>{
  if(task.kind!=='read')return [];
  const {from,through}=task.node.query.filter;
  if(!from||!through)return [{handle:task.handle,scopeClass:null}];
  const key=readScopeWithoutPeriod(task,false),scopeClass=classes.get(key)??classes.size+1;
  classes.set(key,scopeClass);
  return [{handle:task.handle,scopeClass}];
 });
}
