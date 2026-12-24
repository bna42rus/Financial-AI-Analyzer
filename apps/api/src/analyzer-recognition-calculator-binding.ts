import {minimizeStatedSource,isMinimizedPacket,stagedDirective,type MinimizedPacket} from './analyzer-recognition-minimized-source.ts';
import {minimizedReply} from './analyzer-recognition-minimized-policy.ts';
import {structuredSourceTerms,type StructuredSourceTerms} from './analyzer-recognition-structured-terms.ts';
import {explicitArithmetic,issueFlatTermsFrame,structuredTermsOwner,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import {registryProposalSelection,proposalRegistryOwner,type RegistrySelection} from './analyzer-recognition-proposal-registry.ts';
import {isScopedSyntheticProposalSource,isSyntheticProposalSource,proposedHeading,proposalOwners,proposalCandidates,proposalOwner,proposalResponseBound,type ProposalOwner} from './analyzer-recognition-proposal-scope.ts';
import {feeFormulaCandidate,readFeeFormulaPremiseGap,contractOwner,contractPremiseGap,validContractPremiseGap,contractPremisePrompt,contractPremiseReply,type ContractPremiseGap} from './analyzer-recognition-contract-premise.ts';
import {financialPremiseClarificationVersion,financialPremiseClarificationNotice} from './analyzer-recognition-read-contract.ts';
import {declaredFinanceTableHeader,declaredFinanceFieldSeparator} from './analyzer-recognition-declared-role-table.ts';
import {collectSpendableIncomeGap,validSpendableGap,type SpendableGap} from './analyzer-recognition-spendable-basis.ts';
import {proveRecognitionRelatedFinancialTerms} from './analyzer-recognition-related-financial-terms.ts';
import {proveRecognitionDirectFinancialTerms} from './analyzer-recognition-direct-financial-terms.ts';
import {proveRecognitionStatedDepositContract} from './analyzer-recognition-stated-deposit-contract.ts';
import {proveRecognitionHistoricalTax} from './analyzer-recognition-historical-tax-source.ts';
import {proveRecognitionManualCalendar} from './analyzer-recognition-manual-calendar-source.ts';
import {proveRecognitionDebtStrategies} from './analyzer-recognition-debt-strategy-source.ts';
import {proveRecognitionNamedFormula} from './analyzer-recognition-named-formula-source.ts';
import {proveRecognitionBonusGoalSource} from './analyzer-recognition-savings-schedule-source.ts';
import {recognitionScalarFinancePolicy,ownsScalarFinanceTerms} from './analyzer-recognition-scalar-finance-policy.ts';
import {isIssuedRecognitionIndependentSegment,readRecognitionIndependentExtent,type RecognitionIndependentSegment} from './analyzer-recognition-branch-isolation.ts';
import {readCheckedStatedExtentRow,type CheckedStatedExtentRow} from './analyzer-recognition-stated-pair.ts';
import {isRecognitionQuotedReply} from './analyzer-recognition-cases.ts';
import type {RecognitionQuotedReply} from './analyzer-recognition-cases.ts';
import type {RecognitionProjection} from './analyzer-recognition-catalogue.ts';
import { isDeepStrictEqual } from 'node:util';
import {proveRecognitionAllocationSource} from './analyzer-recognition-allocation-source.ts';
import {proveRecognitionHypotheticalTaxSource} from './analyzer-recognition-tax-by-rules-source.ts';
import { clarificationFreshCalculatorVersion,clarificationCrossCalculatorVersion,isClarificationCalculatorOwner,goalRateClarificationVersion,goalRateClarificationNotice,goalNetIncomeConfirmationWindowMs,goalNetIncomeClarificationVersion,spendableIncomeClarificationVersion,goalNetIncomeClarificationNotice,loanRateCadenceClarificationNotice, loanRateCadenceClarificationVersion, pgRevision, recognitionHasUnfilteredLedgerScope, savingsHorizonClarificationNotice, savingsHorizonClarificationVersion } from './analyzer-recognition-read-contract.ts';
import { calculatorRateBasisPoints, calculatorRublesMinor, parseCalculatorInput } from '../../../packages/analyzer/src/calculators.ts';
import {cashBufferLexical} from '../../../packages/analyzer/src/cash-buffer-lexical.ts';
import { savingsGoalLexical } from '../../../packages/analyzer/src/savings-goal-lexical.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { issuedRecognitionLoanComparisonExtent, readRecognitionLoanComparisonSource } from './analyzer-recognition-loan-comparison-source.ts';
import {isIssuedRecognitionLoanResultScope,proveRecognitionLoanResultScope} from './analyzer-recognition-loan-result-scope.ts';
import type {RecognitionLoanResultScope,RecognitionLoanScalarSpec} from './analyzer-recognition-loan-result-scope.ts';
import {loanPrepaymentListKey,proveRecognitionLoanPrepaymentsField} from './analyzer-recognition-loan-prepayments.ts';
import { recognitionNativeCalculator, recognitionNativeCalculators } from './analyzer-recognition-native-calculators.ts';
import { proveExplicitBondCashflowSource } from './analyzer-recognition-bond-source.ts';
import { proveRecognitionSavingsAlternativesSource } from './analyzer-recognition-savings-alternatives-source.ts';
import { proveRecognitionNaturalGoalBudgetSource } from './analyzer-recognition-goal-budget-source.ts';
import { proveRecognitionSubstitutionSource } from './analyzer-recognition-substitution-source.ts';
import { proveExplicitPortfolioCashflowSource } from './analyzer-recognition-portfolio-source.ts';
import { proveExplicitCashScheduleSource } from './analyzer-recognition-cash-schedule-source.ts';
import { recognitionExplicitDayAt } from './analyzer-recognition-civil-range.ts';
import { registeredFeeCapAlternatives, recognitionCalculatorSlot, recognitionYearDayBasis, validateRecognitionStandaloneCalculatorInput } from './analyzer-recognition-calculators.ts';
import { recognitionResultKey,recognitionFamilyForOwner,verifyRecognitionProjection } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { isRecognitionCatalogExpenseLabel, isRecognitionCatalogFlowCategory } from './analyzer-recognition-entity-source.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import {recognitionSlotEnum} from './analyzer-recognition-slot-enum.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { proposeRecognitionLiteral, proposeRecognitionScalarAt, recognitionAbbreviatedMoneySuffixes } from './analyzer-recognition-literal.ts';
import type { RecognitionUnqualifiedLoanRate } from './analyzer-recognition-literal.ts';
import { abbreviatedMoneyScalePolicy, exactDecimalYearTermPolicy, isRegisteredMonthlyFinanceRole } from './analyzer-recognition-literal-normalization.ts';
import type { VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { recognitionSlotLayout } from './analyzer-recognition-slots.ts';
import {bindRecognitionNewTopic,isIssuedRecognitionNewTopic} from './analyzer-recognition-new-topic.ts';
import type {RecognitionNewTopic} from './analyzer-recognition-new-topic.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue, RecognitionSemantic } from './analyzer-recognition-wire.ts';

type Coverage = Parameters<typeof compareRecognitionCoverage>[0];
type Atom = Coverage['claims'][number]['atom'];
type Obligation = Coverage['obligations'][number];
type Span = Readonly<{ start: number; end: number }>;
type Segment = Span & Readonly<{id: string}>;
type OriginalIntentOwner='deposit'|'savings_goal'|'goal_term';
const registeredScalarOwners=Object.freeze(['loan_capacity','loan_term','reserve','cash_runway','refinance','fee_tariff','fee_tariff_bounded'] as const);
type RegisteredScalarOwner=typeof registeredScalarOwners[number];
const registeredScalarOwner=(k:string):k is RegisteredScalarOwner=>(registeredScalarOwners as readonly string[]).includes(k)&&!!recognitionScalarFinancePolicy(k);
// Explicit capability snapshot. Adding a calculator, a dictionary entry, or a finance
// source at a later revision does not silently widen this installed interpreter.
const declaredOwners=Object.freeze(['minimum_down_payment','secured_loan','affordability','income_stress','rent_increase',
  'reserve_vacation_split','reserve_debt_compare','real_return','loan_budget','missed_payment_budget','daily_allowance',
  'card_grace','card_loan_compare','credit_holiday','payoff_deadline','credit_or_save'] as const);
type DeclaredOwner=typeof declaredOwners[number];
const declaredOwner=(k:string):k is DeclaredOwner=>(declaredOwners as readonly string[]).includes(k)&&!!recognitionScalarFinancePolicy(k);
const alternativeOwners=Object.freeze(['deposit_net','deposit_early_close','deposit_or_prepay','deposit_bond','savings_rate_change'] as const);
type AlternativeOwner=typeof alternativeOwners[number];
const alternativeOwner=(k:string):k is AlternativeOwner=>(alternativeOwners as readonly string[]).includes(k)&&!!recognitionScalarFinancePolicy(k);
type IntentOwner=OriginalIntentOwner|RegisteredScalarOwner|DeclaredOwner|AlternativeOwner;
type IntentPurpose='stated_hypothesis'|'registered_scalar_pair'|'declared_finance_pair'|'declared_finance_single'|'alternative_finance_pair'|'alternative_finance_single'|'private_native_pair';
const selectedIntentOwner=(k:string):k is OriginalIntentOwner=>k==='deposit'||k==='savings_goal'||k==='goal_term';
type ExplicitNativeOutcome=Readonly<{extent:Segment;question:Span}>;
const explicitNativeOutcomes=new WeakMap<ExplicitNativeOutcome,RecognitionExtractionSource>();
type DepositIntentDraftCapture=Readonly<{purpose?:IntentPurpose;parent?:RecognitionIndependentSegment;capture:(value:DepositIntentDraft)=>void}>;
type DepositIntentDraft=Readonly<{owner:IntentOwner;semantic:RecognitionSemantic;parameters:JsonObject;obligations:readonly Obligation[]}>;

type Proven = Readonly<{status:'proven'; mode:'standalone'; frame:RecognitionSourceFrame; expectedTask:JsonObject;
  semantic:RecognitionSemantic; node:VerifiedRecognitionNode; obligations:readonly Obligation[]}>;
const issued = new WeakMap<Proven,RecognitionExtractionSource>();
const structures=new WeakMap<Proven,StructuredSourceTerms>();
export type RecognitionCalculatorClarification = Readonly<{
  version:'cashneuro-recognition-scalar-gap/1';
  frame:RecognitionSourceFrame;
  owner:'deposit';
  executionKey:string;
  variant:'registered';
  path:readonly ['deposit.annualRate' | 'deposit.months'];
  unit:'percent_per_year' | 'month';
  descriptorDigest:string;
  draft:JsonObject;
  obligations:readonly Obligation[];
}>;
const gaps = new WeakMap<RecognitionCalculatorClarification,RecognitionExtractionSource>();

/** Raw original-source proof only. Not a historical witness, executable
 * recipe, or authority to bind different turns. Only C10 signs receipts. */
export type RecognitionSavingsHorizonSourceProof = Readonly<{
  frame:RecognitionSourceFrame;
  owner:'savings_goal';
  executionKey:string;
  variant:'registered';
  path:readonly ['savings.months'];
  unit:'month';
  descriptorDigest:string;
  draft:JsonObject;
  obligations:readonly Obligation[];
}>;
export type RecognitionSavingsHorizonClarification = RecognitionSavingsHorizonSourceProof &
  Readonly<{version:typeof savingsHorizonClarificationVersion}>;
export type RecognitionPendingCalculatorClarification = GoalRateGap | GoalNetIncomeGap | RecognitionCalculatorClarification | RecognitionSavingsHorizonClarification | RecognitionLoanRateCadenceSourceProof;
const savingsHorizonProofs=new WeakMap<RecognitionSavingsHorizonSourceProof,RecognitionExtractionSource>();
const savingsHorizonBranches=new WeakMap<RecognitionSavingsHorizonSourceProof,Readonly<{source:RecognitionExtractionSource;segment:Segment}>>();
const savingsHorizonGaps=new WeakMap<RecognitionSavingsHorizonClarification,RecognitionExtractionSource>();

export function recognitionCalculatorClarificationPrompt(gap:RecognitionPendingCalculatorClarification) {
  if(gap.version===goalRateClarificationVersion)return {code:goalRateClarificationNotice,
    text:`За какой период указана ставка ${gap.rate.value.replace('.',',')}%? Если она годовая, напишите: «Ставка накоплений: ${gap.rate.value.replace('.',',')}% годовых». Без периода я не могу рассчитать цель.`};
  if(gap.version===financialPremiseClarificationVersion)return {code:financialPremiseClarificationNotice,text:contractPremisePrompt(gap.owner)};
  if(gap.version===spendableIncomeClarificationVersion)return {code:goalNetIncomeClarificationNotice,
    text:'Указанный ежемесячный доход уже после вычета налогов? Если да, подтвердите: «Доход на руки: … рублей в месяц». Если это сумма до налогов, я не буду считать её доступной для расходов.'};
  if(gap.version===goalNetIncomeClarificationVersion)return {code:goalNetIncomeClarificationNotice,
    text:'Указанный ежемесячный доход — на руки или до вычета налогов? Если сумма на руки, повторите её с подписью «Доход на руки» и единицей «рублей в месяц». Сумму до налогов я не считаю доступной для накоплений.'};
  if(gap.version===loanRateCadenceClarificationVersion)return {code:loanRateCadenceClarificationNotice,
    text:`${gap.rate.value}% — за год или за месяц? Для расчёта нужна номинальная годовая ставка. Если это она, укажите: «Ставка кредита: ${gap.rate.value}% годовых».`};
  if(gap.version===savingsHorizonClarificationVersion)return {code:savingsHorizonClarificationNotice,
    text:'Для расчёта взноса нужен срок накопления в целых месяцах (от 1 до 600). Напишите, например: «Срок накопления: 12 месяцев».'};
  return gap.path[0]==='deposit.annualRate'?{code:'ANALYZER_DEPOSIT_RATE_REQUIRED',
    text:'Для расчёта вклада нужна годовая ставка. Напишите, например: «Ставка вклада: 12% годовых».'}:
    {code:'ANALYZER_DEPOSIT_TERM_REQUIRED',text:'Для расчёта вклада нужен срок. Напишите, например: «Срок вклада: 12 месяцев».'};
}
const savingsHorizonKnown=new Set(['savings.target','savings.initialCapital','savings.annualRate']);
const firstGapKeys = new Set(['deposit.annualRate','deposit.months']);
const firstGapDraftFields = new Set(['deposit.principal','deposit.capitalization',...firstGapKeys]);
const depositKnownFrequencyFields=new Set(['deposit.principal','deposit.annualRate','deposit.months','deposit.monthlyAddition']);
export type RecognitionDepositFrequencyGuide=Readonly<{frame:RecognitionSourceFrame;frequencyMissingAt:Span}>;
const depositFrequencyGuides=new WeakMap<RecognitionDepositFrequencyGuide,Readonly<{
 source:RecognitionExtractionSource;parameters:JsonObject;descriptorDigest:string;claimsDigest:string;
}>>();
export const isIssuedRecognitionDepositFrequencyGuide=(guide:RecognitionDepositFrequencyGuide,source:RecognitionExtractionSource)=>
  depositFrequencyGuides.get(guide)?.source===source&&isIssuedRecognitionExtractionSource(source);
/** Same already verified C04 proof, not execution or inherited authority. */
export const recognitionDepositFrequencyGuideProof=(guide:RecognitionDepositFrequencyGuide,source:RecognitionExtractionSource)=>{
 const record=depositFrequencyGuides.get(guide);
 if(record?.source!==source||!isIssuedRecognitionExtractionSource(source))return null;
 const {parameters,descriptorDigest,claimsDigest}=record;
 return {parameters,descriptorDigest,claimsDigest};
};
export const recognitionDepositFrequencyGuideText='Как часто капитализируются проценты по вкладу? Повторите сумму, годовую ставку и срок. '+
  'Если проценты прибавляются каждый месяц, укажите «с ежемесячной капитализацией». '+
  'Если они вовсе не прибавляются к сумме вклада, укажите «без капитализации». Другую частоту этот расчёт не поддерживает.';

/** This only establishes an in-process source-backed question target. It is
 * not a historical witness, calculable node, allowance to insert defaults,
 * context head or authorization to bind an answer in a different turn. */
export function isIssuedRecognitionCalculatorClarification(gap:RecognitionCalculatorClarification, source:RecognitionExtractionSource) {
  return gaps.get(gap)===source && isIssuedRecognitionExtractionSource(source);
}

const savingsGoal='savings_goal', goalTerm='goal_term', goalBudget='goal_budget_gap';
const goals=new Set<string>([savingsGoal,goalTerm,goalBudget]);
const budgetIncome='budget.monthlyIncome', budgetExpenses='budget.monthlyExpenses', budgetCommitments='budget.monthlyOtherCommitments';
const goalBudgetOtherFields=new Set(['savings.target','savings.initialCapital','savings.annualRate','savings.months',budgetExpenses,budgetCommitments]);
type BudgetIncomeBasisUnknown=Readonly<{minor:string;basis:'unspecified';unit:'money_per_month';
 spans:Readonly<{role:Span;value:Span;unit:Span}>}>;
export type RecognitionGoalBudgetIncomeDraftSource=Readonly<{frame:RecognitionSourceFrame;draft:JsonObject;
 obligations:readonly Obligation[];unknown:BudgetIncomeBasisUnknown;disjointCommitments:Span;descriptorDigest:string}>;

const owners = new Map(recognitionNativeCalculators.map(c=>[c.owner as string,{leaf:c.leaf,surface:c.surface,key:c.key,
  variant:c.variant,roles:new Map(recognitionSlotLayout(c.input).map(g=>[g.key,g]))}] as const));
const unresolved = (reason:string) => ({status:'unresolved' as const,reason});
const ws = /[ \t\r\n\u00a0\u202f]/u;
const trim = (t:string, a:number,b:number) => {
  while(a<b && ws.test(t[a]!))a++;
  while(a<b && ws.test(t[b-1]!))b--;
  return {start:a,end:b};
};
const overlap = (a:Span,b:Span)=>a.start<b.end && a.end>b.start;
const fold = (s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е');
const labelFold=(s:string)=>fold(s).replace(/\s+/gu,' ').trim();
const savingsGoalTitles=new Map<string,string>([...savingsGoalLexical.titles.map(title=>[title,savingsGoal] as const),
  ...savingsGoalLexical.termTitles.map(title=>[title,goalTerm] as const)]);
// In inherited named notation the label before its first parameter is the
// complete native operation title, not a match of a random sentence prefix.
function namedSavingsTitle(t:string,b:Span){
  const at=t.slice(b.start,b.end).search(/[:;,\n]/u);
  if(at<1)return;
  const header=trim(t,b.start,b.start+at);
  const owner=savingsGoalTitles.get(labelFold(t.slice(header.start,header.end)));
  if(owner)return {owner,head:header};
}
function ownedAliasEnd(t:string,start:number,end:number,alias:string){
  let at=start;
  for(const [index,word] of alias.split(' ').entries()){
    if(index){
      const next=trim(t,at,end).start;if(next===at)return;
      at=next;
    }
    if(at+word.length>=end||fold(t.slice(at,at+word.length))!==word)return;
    at+=word.length;
  }
  if(ws.test(t[at]!))return at;
}
const hard = {schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
// v4 'compute' also includes "compare", "analyze" and "show"; those verbs
// do not establish the elementary calculation intent. Same for interpreting
// "place on deposit" as a hypothetical product name or "payment schedule" as a summary.
const nominal = new Map([['вклад','deposit'],['депозит','deposit'],['срочный вклад','deposit'],
  ['кредит','loan'],['заем','loan'],['займ','loan'],['потребительский кредит','loan']]);
const generalOperations = new Map([['расчет вклада','deposit'],['расчет кредита','loan'],['процент от суммы','percentage'],['доля от суммы','percentage']]);
const loanNominals=[...nominal].filter(([,owner])=>owner==='loan').map(([name])=>name);
const loanOperations=[...generalOperations].filter(([,owner])=>owner==='loan').map(([name])=>name);
/** Cheap necessary (never sufficient) name check before loading the owner's
 * catalog in C04. The real binder independently verifies whole-text coverage,
 * registry atom/owner, safe slots, units, context and which fields are missing. */
export function possibleRecognitionLoanTermsOpening(text:string){
 const t=fold(text.trimStart()),edge=/^([^\s]+)\s+/u.exec(t);
 const action=edge&&explicitArithmetic(edge[1]!)?edge[0].length:0,subject=t.slice(action);
 return loanNominals.some(title=>subject.startsWith(title))||action>0&&loanOperations.some(title=>subject.startsWith(title));
}
// Named hypothetical scenarios must consume the complete independent title
// and each scalar cell. Do not select this mode for actual positions,
// advice, transactions, forecasts, or an unexplained investment reference.
const namedScalarScenarios = new Map([
  ['сценарий вложения','investment_change'],
  ['сценарий инвестиций','investment_change'],
  ['изменение стоимости инвестиций','investment_change'],
  ['страховой сценарий','insurance_case'],
  ['гипотетический страховой сценарий','insurance_case'],
] as const);
const bufferTitles:ReadonlyMap<string,'reserve'|'cash_runway'>=new Map([
 ...cashBufferLexical.titles.reserve.map(t=>[t,'reserve'] as const),
 ...cashBufferLexical.titles.cash_runway.map(t=>[t,'cash_runway'] as const),
]);
const bufferRoleNames:Readonly<Record<string,readonly [string,string]>>=Object.freeze({
 'budget.available':['availableRubles',cashBufferLexical.fields.availableRubles],
 'budget.reserveMonths':['reserveMonths',cashBufferLexical.fields.reserveMonths],
 'savings.initialCapital':['initialRubles',savingsGoalLexical.fields.initialRubles]
});
const investmentInitialAlias='начальная сумма';
const insuranceOwner='insurance_case';
const namedInsuranceFields:ReadonlyMap<string,Readonly<{name:string;label:readonly string[];type:'money'|'enum'}>>=new Map([
 ['insurance.premium',{name:'premiumRubles',label:['премия','страховая премия'],type:'money'}],
 ['insurance.insuredLimit',{name:'insuredLimitRubles',label:['лимит','страховой лимит'],type:'money'}],
 ['insurance.deductible',{name:'deductibleRubles',label:['франшиза'],type:'money'}],
 ['insurance.deductibleKind',{name:'deductibleKind',label:['вид франшизы'],type:'enum'}],
 ['insurance.loss',{name:'lossRubles',label:['убыток','ущерб'],type:'money'}],
] as const);
type InsurancePremise='covered-event'|'no-other-exclusions';
const insurancePremiseLabels:ReadonlyMap<string,InsurancePremise>=new Map([
 ['событие признано страховым','covered-event'],
 ['иных исключений нет','no-other-exclusions'],
 ['других исключений нет','no-other-exclusions'],
]);
const insuranceDeductibleNames:ReadonlyMap<string,string>=new Map([
 ['условная','conditional'],['безусловная','unconditional'],
]);

function pieces(t:string, s:Span,budget:RecognitionWorkBudget,maximum=12) {
  // "," can be a decimal separator. A bare comma between digits never
  // terminates a parameter. Empty clauses, including trailing punctuation
  // pretending to be a missing task, cannot establish complete coverage.
  const ranges:Span[]=[]; let a=s.start;
  for(let i=s.start;i<s.end;i++){
    budget.tick();
    const c=t[i];
    if(c!==';' && c!=='\n' && !(c===',' && !(/[0-9]/u.test(t[i-1]??'') && /[0-9]/u.test(t[i+1]??''))))continue;
    ranges.push(trim(t,a,i)); a=i+1;
    if(ranges.length>=maximum)return [];
  }
  ranges.push(trim(t,a,s.end));
  return ranges.every(x=>x.end>x.start)?ranges:[];
}
const validId = (id:string)=>typeof id==='string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$(?![\s\S])/u.test(id) &&
  !/^h[0-9]+$|^_ctx/u.test(id) && !['__proto__','constructor','prototype'].includes(id);

type Slot = Readonly<{key:string; normalized:JsonValue; native:JsonValue; sourceUnit:string|null;
  normalization?:Atom['normalization']; roleSpan:Span; valueSpan:Span; dischargesCategoryShadow?:true;
  budgetPendingIncomeBasis?:BudgetIncomeBasisUnknown; budgetDisjointCommitments?:true}>;
type Lex=RecognitionExtractionSource['evidence']['lexical'][number];
const loanAnnualRate='loan.annualRate' as const;
const loanPrincipal='loan.principal' as const;
// Shorthand is a local grammar of an explicitly titled loan, not a global
// dictionary alias. Resolve it through the active scalar/enum slot below.
type NamedFieldAliases=ReadonlyMap<string,Readonly<{name:string;label:string;type:string;unit?:string}>>;
const namedLoanAliases:NamedFieldAliases=new Map([
 [loanPrincipal,{name:'principalRubles',label:'сумма',type:'money',unit:'RUB'}],
 [loanAnnualRate,{name:'annualRatePercent',label:'ставка',type:'percentage',unit:'percent_per_year'}],
 ['loan.months',{name:'months',label:'срок',type:'integer',unit:'month'}],
 ['loan.payment',{name:'payment',label:'схема',type:'enum'}],
] as const);
// Compatibility labels of the *named* deposit, resolved through the
// existing roles. Neither 'ставка' nor 'капитализация' establishes cadence.
const namedDepositAliases:NamedFieldAliases=new Map([
 ['deposit.principal',{name:'principalRubles',label:'сумма',type:'money',unit:'RUB'}],
 ['deposit.annualRate',{name:'annualRatePercent',label:'ставка',type:'percentage',unit:'percent_per_year'}],
 ['deposit.months',{name:'months',label:'срок',type:'integer',unit:'month'}],
] as const);
const loanPrincipalCompanions=new Set([loanAnnualRate,'loan.months','loan.payment']);
type NamedLoanPrincipalRef=Readonly<{role:Span;output:Span;connector?:Span}>;
export type RecognitionLoanPrincipalRefSource=Readonly<{
  frame:RecognitionSourceFrame; path:readonly [typeof loanPrincipal]; unit:'RUB';
  draft:JsonObject; obligations:readonly Obligation[]; reference:NamedLoanPrincipalRef;
}>;
const principalRefSources=new WeakMap<RecognitionLoanPrincipalRefSource,{source:RecognitionExtractionSource;segment:Segment}>();

/** One registered output label occupying the entire named money cell.
 * The optional existing explicit result introducer is the same notation as
 * the percentage binder; less specific from_result forms can mean a
 * remainder or part instead of this exact output. */
function namedReportTotal(source:RecognitionExtractionSource,lex:readonly Lex[],role:Span,rhs:Span,budget:RecognitionWorkBudget):NamedLoanPrincipalRef|null{
  const {text}=source.evidence;
  let output=rhs,connector:Span|undefined;
  const colon=text.slice(rhs.start,rhs.end).indexOf(':');
  if(colon>=0){
    const prefix=trim(text,rhs.start,rhs.start+colon);
    const hits=lex.filter(x=>x.kind==='marker'&&x.key==='from_result'&&x.start===prefix.start&&x.end===prefix.end);
    if(hits.length!==1||labelFold(text.slice(prefix.start,prefix.end))!=='из результата')return null;
    connector=prefix;
    output=trim(text,rhs.start+colon+1,rhs.end);
  }
  budget.tick(lex.length+1);
  const hits=lex.filter(x=>x.kind==='output'&&x.start===output.start&&x.end===output.end);
  return hits.length===1&&hits[0]!.key==='report.total'
    ? {role:{start:role.start,end:role.end},output,...(connector?{connector}:{})}:null;
}

const loanKnown=new Set(['loan.principal','loan.months','loan.payment']);
type LoanRateGap = Readonly<{key:typeof loanAnnualRate|'savings.annualRate';roleSpan:Span;valueSpan:Span;unqualifiedRate:RecognitionUnqualifiedLoanRate}>;
type Assignment=Slot|LoanRateGap;
const pendingLoanRate=(roleSpan:Span,valueSpan:Span,unqualifiedRate:RecognitionUnqualifiedLoanRate):LoanRateGap=>
  ({key:loanAnnualRate,roleSpan:{start:roleSpan.start,end:roleSpan.end},valueSpan,unqualifiedRate});
/** Sparse, same-turn C04 proof only. No pending state or executable node. */
export type RecognitionLoanTermsDraftSource=Readonly<{
  frame:RecognitionSourceFrame;draft:JsonObject;obligations:readonly Obligation[];
}>;
const loanTermsEssentialFields=new Set(['loan.principal','loan.annualRate','loan.months']);
function keepAssignment(assignment:Assignment,slots:Slot[],gaps:LoanRateGap[]){
  if('unqualifiedRate' in assignment)gaps.push(assignment);else slots.push(assignment);
}


type FieldRole=Span&{key:string;separateCommitments?:true;netWitness?:Span;pendingIncomeBasis?:true};
/** Goal budgets use spendable cash after tax. Neither a salary label nor
 * monthly cadence proves net income. Extra costs have their own source-bound
 * disjointness claim; a generic "other bills" label does not prove it. */
function explicitBudgetRole(t:string,lex:readonly Lex[],role:Lex,label:Span|undefined,budget:RecognitionWorkBudget,
 allowUnknownIncomeBasis=false):FieldRole|null{
  const end=label?.end??role.end;
  if(role.end>end)return null;
  if(role.key===budgetIncome){
    const net=lex.find(x=>{
      budget.tick();
      return x.kind==='enum'&&x.key==='budget.incomeBasis.net'&&x.start>=role.start&&x.end===end&&
        (role.end===end||x.start>role.end&&/^\s+$/u.test(t.slice(role.end,x.start)));
    });
    if(net)return {start:role.start,end,key:role.key,netWitness:{start:net.start,end:net.end}};
    // Exclusively the source-only capture may retain a complete unqualified
    // label. Gross, alternative, abbreviated or unconsumed label text is not
    // silently treated as a missing yes/no premise.
    if(allowUnknownIncomeBasis&&label&&role.end===end&&!lex.some(x=>{
      budget.tick();return x.kind==='enum'&&x.key.startsWith('budget.incomeBasis.')&&overlap(label,x);
    }))return {start:role.start,end,key:role.key,pendingIncomeBasis:true};
    return null;
  }
  if(role.end===end)return {start:role.start,end,key:role.key};
  if(role.key!==budgetCommitments)return null;
  const marker=lex.find(x=>{
    budget.tick();
    return x.kind==='marker'&&x.key==='parallel'&&x.start>role.end&&x.end<end&&
      fold(t.slice(x.start,x.end))==='отдельно'&&/^\s+$/u.test(t.slice(role.end,x.start));
  });
  const disjoint=marker&&lex.some(x=>{
    budget.tick();
    return x.kind==='metric'&&x.key==='expenses'&&x.start>marker.end&&x.end===end&&
      /^\s+от\s+(?:(?:этих|указанных|заданных)\s+)?$/u.test(fold(t.slice(marker.end,x.start)));
  });
  return disjoint?{start:role.start,end,key:role.key,separateCommitments:true}:null;
}
type Owner=NonNullable<ReturnType<typeof owners.get>>;
function keyedNamedInvestment(meta:Owner){
  const role=meta.roles.get('investment.initial'), entry=role?.members[0], shape=entry?.schema;
  return meta.variant==='registered'&&!!role&&!role.indexed&&role.members.length===1&&entry?.name==='initialRubles'&&
    shape?.role==='investment.initial'&&shape.type==='money'&&shape.unit==='RUB';
}
function enumSlot(meta:Owner, key:string, hit:Lex, t:string) {
  const shape=meta.roles.get(key)?.members[0]?.schema;
  // Both accumulation flags are explicitly labeled, not inherited from each other.
  if(meta.key==='exec:compute:deposit:deposit_early_close'&&meta.variant==='registered'&&key==='deposit.closeCapitalization'&&
     shape?.role===key&&shape.type==='boolean'&&hit.kind==='enum'&&
     (hit.key==='deposit.capitalization.monthly'||hit.key==='deposit.capitalization.none'))return hit.key==='deposit.capitalization.monthly';
  return recognitionSlotEnum(shape,key,hit,t);
}

// Product X RUB, "под" Y rate, "на" Z months, named payment model.
// Units, enum and scalar spans must all be present in the issued original.
// Terms may be reordered where the preposition disambiguates the role; no
// unbound number, alternative owner, payment schedule or bank offer is inferred.
function nominalTerms(source:RecognitionExtractionSource, owner:string, meta:Owner, lex:readonly Lex[],
  h:Span,end:number,budget:RecognitionWorkBudget,gaps?:LoanRateGap[],missingFrequency?:Span[]):Slot[]|null {
  const t=source.evidence.text, seen=new Set<string>(), slots:Slot[]=[];
  let at=trim(t,h.end,end).start;
  if(at===h.end||at>=end)return null;
  const marker=(word:string)=>t.slice(at,at+word.length).toLocaleLowerCase('ru')===word && ws.test(t[at+word.length]??'');
  while(at<end){
    budget.tick(lex.length+1);
    const start=at, monetary=owner+'.principal', rate=owner+'.annualRate', months=owner+'.months';
    const enumeration=owner==='loan'?'loan.payment':'deposit.capitalization';
    if(marker('под')||marker('на')||(!seen.size&&(!lex.some(l=>l.start===at&&l.kind==='enum')))){
      const under=marker('под'), forTerm=marker('на');
      if(under||forTerm)at=trim(t,at+(under?3:2),end).start;
      const n=[...source.evidence.wordNumbers,...source.evidence.numbers.filter(x=>!x.wordNumberSpan)].filter(x=>x.start===at && x.end<end);
      if(n.length!==1)return null;
      const us=trim(t,n[0]!.end,end).start;
      const units=lex.filter(l=>l.kind==='unit'&&l.start===us&&l.end<=end);
      const endpoints=new Set(units.map(u=>u.end));
      for(const u of units.filter(x=>x.key==='percent')){
        const next=trim(t,u.end,end).start;
        if(next>u.end)for(const l of lex)if(l.kind==='unit'&&l.key==='percent_per_year'&&l.start===next&&l.end<=end)endpoints.add(l.end);
      }
      if(!under&&units.some(u=>u.key.startsWith('scale_')))
        for(const suffix of recognitionAbbreviatedMoneySuffixes(source,us,budget))
          if(suffix.unit.end<=end)endpoints.add(suffix.unit.end);
      const keys=under?[rate]:forTerm?(seen.size?[months]:[months,monetary]):[monetary];
      const choices:Assignment[]=[];
      for(const key of keys)for(const stop of endpoints){
        const r={start:at,end:stop};
        const proposal=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:meta.key,variant:meta.variant,path:[key],mode:'hypothesis',normalizationScope:'complete_nominal_fixed_product',allowAbbreviatedMoneyScale:true},budget,r,
          gaps&&owner==='loan'&&under&&key===loanAnnualRate?unknown=>choices.push(pendingLoanRate({start,end:start+3},r,unknown)):undefined);
        if(proposal.status!=='scalar_proposal')continue;
        choices.push({key,normalized:proposal.normalizedValue,native:proposal.legacyValue,sourceUnit:proposal.sourceUnit,normalization:proposal.normalization,
          roleSpan:{start,end:stop},valueSpan:r});
      }
      if(choices.length!==1)return null;
      const result=choices[0]!;if(seen.has(result.key))return null;
      if('unqualifiedRate' in result){if(!gaps)return null;gaps.push(result);}else slots.push(result);
      seen.add(result.key);at=result.valueSpan.end;
    }else{
      const hits=lex.filter(x=>x.start===at&&x.kind==='enum'&&x.end<=end)
        .map(hit=>({span:{start:hit.start,end:hit.end},value:enumSlot(meta,enumeration,hit,t)})).filter(c=>c.value!==undefined);
      if(owner==='deposit'){
        // Russian instrumental form for the already registered monthly option.
        // Match the explicit cadence plus the tracked capitalization concept;
        // merely 'с капитализацией' does not specify the native cadence.
        const monthly=/^с[ \t\u00a0\u202f]+ежемесячной[ \t\u00a0\u202f]+/iu.exec(t.slice(at,end));
        const startOfSubject=monthly?at+monthly[0].length:-1;
        const subjects=lex.filter(x=>x.kind==='subject'&&x.key==='capitalization'&&x.start===startOfSubject&&
          fold(t.slice(x.start,x.end))==='капитализацией');
        if(subjects.length===1)hits.push({span:{start:at,end:subjects[0]!.end},value:true});
      }else if(hits.length===1){
        // A lexical subtype can qualify the adjacent payment noun. No other
        // text like schedule, fees, alternatives or actual obligations is absorbed.
        const h=hits[0]!,nounStart=trim(t,h.span.end,end).start;
        if(nounStart>h.span.end&&/(?:ный|ные)$/iu.test(t.slice(at,h.span.end))){
          const nouns=lex.filter(x=>x.kind==='role'&&x.key==='payment'&&x.start===nounStart&&
            /^плат(?:еж|ежи)$/u.test(fold(t.slice(x.start,x.end))));
          if(nouns.length===1)h.span={start:at,end:nouns[0]!.end};
        }
      }
      if(seen.has(enumeration))return null;
      const bare=missingFrequency&&owner==='deposit'&&!hits.length&&/^с[ \t\u00a0\u202f]+(?=капитализацией(?=$|[ \t\u00a0\u202f,]))/iu.exec(t.slice(at,end));
      const subject=bare&&lex.filter(x=>x.kind==='subject'&&x.key==='capitalization'&&x.start===at+bare[0].length&&
        fold(t.slice(x.start,x.end))==='капитализацией');
      if(subject&&subject.length===1){
        // Presence is not a monthly setting or a scalar value. Consume only
        // this unqualified source clause, preserving every separate term.
        missingFrequency!.push({start:at,end:subject[0]!.end});
        at=subject[0]!.end;
      }else{
        if(hits.length!==1)return null;
        const {span,value}=hits[0]!;
        slots.push({key:enumeration,normalized:value!,native:value!,sourceUnit:null,roleSpan:span,valueSpan:span});
        at=span.end;
      }
      seen.add(enumeration);
    }
    const last=at;
    at=trim(t,at,end).start;
    if(at===end)break;
    if(t[at]===','){at=trim(t,at+1,end).start;if(at===end)return null;}
    else if(last===at)return null;
    if(seen.size>=4)return null;
  }
  return slots;
}
/** Exact manual scenario only. The original source, not a calendar/ledger
 * read, owns each dated event. Nested claims preserve their source order
 * until the existing native evaluator does the explicit daily aggregation. */
function bindExplicitCashSchedule(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,header?:FlatTermsFrame):Proven|null {
  const prior=proveExplicitCashScheduleSource(source,budget),shape=prior??(header?.owner==='cash_schedule'?proveExplicitCashScheduleSource(source,budget,header):null);
  if(!shape)return null;
  const owner='cash_schedule', meta=owners.get(owner)!;
  const id='calculator', opening='calendar.initial', from='calendar.asOf', through='calendar.through', events='calendar.events';
  const date='calendar.events.date', kind='calendar.events.kind', amount='calendar.events.amount';
  const parameters={
    [opening]:shape.starting.value.value, [from]:shape.from.value.value, [through]:shape.through.value.value,
    [events]:shape.events.rows.map(row=>({[date]:row.date.value,[kind]:row.kind.value,[amount]:row.amount.value})),
  };
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...meta.surface,parameters}]}));
  const obligations:Obligation[]=[];
  const add=(name:string, kind:Atom['kind'], path:Atom['path'], value:JsonValue, role:string, unit:string|null, span:Span)=>{
    obligations.push({id:id+':'+name,atom:{branch:id,owner,kind,path,normalized:value,role,unit,polarity:'positive',scope:'hypothetical'},
      start:span.start,end:span.end});
  };
  add('intent','intent',['action'],meta.surface.action,shape.verb?'arithmetic_calculation':'complete_hypothetical_cash_schedule',null,shape.intent);
  add('subject','subject',['subject'],meta.surface.subject,'typed_subject',null,shape.operation);
  add('operation','operation',['operation'],meta.surface.operation!,'registry_operation',null,shape.operation);
  for(const [key,field,unit] of [[opening,shape.starting,'RUB'],[from,shape.from,'local_date'],[through,shape.through,'local_date']] as const){
    const path=['parameters',key];
    add(key+':role','parameter',path,field.value.value,key,unit,field.label);
    add(key+':value','parameter',path,field.value.value,key,unit,field.value);
  }
  add(opening+':unit','parameter',['parameters',opening],parameters[opening],opening,'RUB',shape.starting.value.unit);
  add(events+':role','parameter',['parameters',events],parameters[events],events,null,shape.events.label);
  for(const [i,row] of shape.events.rows.entries()){
    for(const [key,span,unit] of [[date,row.date,'local_date'],[kind,row.kind,null],[amount,row.amount,'RUB']] as const)
      add(key+':'+i,'parameter',['parameters',events,i,key],span.value,key,unit,span);
    add(amount+':'+i+':unit','parameter',['parameters',events,i,amount],row.amount.value,amount,'RUB',row.amount.unit);
  }
  const node:VerifiedRecognitionNode={id,...meta.leaf,visible:true,variant:meta.variant,proof:'true',parameters,
    requestedOutputs:[recognitionResultKey]};
  return admitCalculatorSource(source,semantic,node,obligations,budget,prior?undefined:header);
}

/** Full independent scenario only. This branch cannot emit scalar
 * clarification, history context, graph links, or registry reference outputs. */
function bindExplicitInvestmentCashflow(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,
  owner:'bond_cashflow'|'portfolio_cashflow',frame?:FlatTermsFrame):Proven|null {
  const capability=recognitionNativeCalculator(owner)!,id='calculator';
  const prove=owner==='bond_cashflow'?proveExplicitBondCashflowSource:proveExplicitPortfolioCashflowSource;
  const legacy=prove(source,capability.input,budget),shape=legacy??(frame?.owner===owner?prove(source,capability.input,budget,frame):null);
  if(!shape)return null;
  const {parameters}=shape;
  validateRecognitionStandaloneCalculatorInput(capability.key,capability.variant,parameters,budget);
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...capability.surface,parameters:shape.semanticParameters}]}));
  const obligations:Obligation[]=[];
  const add=(kind:Atom['kind'],path:Atom['path'],value:JsonValue,role:string,unit:string|null,span:Span)=>{
    obligations.push({id:id+':'+(owner==='bond_cashflow'?'bond':'portfolio')+':'+obligations.length,
      atom:{branch:id,owner,kind,path,normalized:value,role,unit,polarity:'positive',scope:'hypothetical'},
      start:span.start,end:span.end});
  };
  add('intent',['action'],capability.surface.action,'complete_hypothetical_'+owner,null,shape.intent);
  add('subject',['subject'],capability.surface.subject,'typed_subject',null,shape.operation);
  add('operation',['operation'],capability.surface.operation!,'registry_operation',null,shape.operation);
  for(const claim of shape.claims)add('parameter',claim.path,claim.value,claim.role,claim.unit,claim.span);
  const node:VerifiedRecognitionNode={id,...capability.leaf,visible:true,variant:capability.variant,proof:'true',parameters,
    requestedOutputs:[recognitionResultKey]};
  return admitCalculatorSource(source,semantic,node,obligations,budget,legacy?undefined:frame);
}

function admitCalculatorSource(source:RecognitionExtractionSource,semantic:RecognitionSemantic,node:VerifiedRecognitionNode,
  obligations:readonly Obligation[],budget:RecognitionWorkBudget,header?:FlatTermsFrame):Proven|null {
  const p:Proven=freezeRecognitionValue({status:'proven',mode:'standalone',frame:source.frame,expectedTask:semantic.tasks[0]!,semantic,node,obligations});
  if(header){
    const params=p.expectedTask.parameters;if(!p.node.parameters||!jsonRecord(params)||header.owner!==p.node.operation)return null;
    const evidence=structuredSourceTerms(source,header,p.node.parameters,params,p.obligations,budget);if(!evidence)return null;
    structures.set(p,evidence);
  }
  issued.set(p,source);
  if(!verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget)){issued.delete(p);return null;}
  return p;
}

/** One exact proportional role pair: «X % от Y RUB». Preserve the same
 * source spans, units and rounding rules for commands and result questions. */
function bindPercentageOperands(source:RecognitionExtractionSource,extent:Span,budget:RecognitionWorkBudget){
  const t=source.evidence.text;
  const of=[...t.slice(extent.start,extent.end).matchAll(/(?:^|\s)(от)(?=\s)/giu)];
  if(of.length!==1)return unresolved('unproved_calculator_owner');
  const at=extent.start+of[0]!.index!+of[0]![0].length-2;
  const left=trim(t,extent.start,at), right=trim(t,at+2,extent.end);
  if(left.end<=left.start||right.end<=right.start)return unresolved('incomplete_percentage');
  const head={start:left.start,end:right.end},bound:Slot[]=[];
  const meta=owners.get('percentage')!;
  for(const [key,r] of [['scenario.percent',left],['scenario.base',right]] as const){
    const val=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:meta.key,variant:meta.variant,
      path:[key],mode:'hypothesis',allowAbbreviatedMoneyScale:true},budget,r);
    if(val.status!=='scalar_proposal')return unresolved(val.reason);
    bound.push({key,normalized:val.normalizedValue,native:val.legacyValue,sourceUnit:val.sourceUnit,
      normalization:val.normalization,roleSpan:val.spans.unit,valueSpan:r});
  }
  return {status:'operands_proved' as const,head,bound};
}

// One anchored RUB outcome question, not an arbitrary suffix resolver. With
// both original operands this is a determinate arithmetic request; no C07
// offer is justified. «Что это даст?» without the money output remains open.
const percentageRubResultQuestion=/^(?:и )?(?:(?:что (?:же )?(?:(?:это )?(?:даст|дает)|(?:получится|выходит|выйдет)))|(?:сколько (?:же )?(?:это )?(?:будет|получится|выйдет))|(?:како(?:й|в) (?:же )?(?:будет )?(?:итог|результат))) в рублях\?$/u;
const percentageRubBlockedContext=new Set(['cashInspectionView','loanScheduleView','depositExplanationView','depositEdit',
  'loanTermsVersion','sectionChainEdit','sectionChainRestore','savingsTargetEdit','plannedObligationView']);
function bindPercentageRubResultQuestion(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>2000||syntax.length||incomplete.length||/[\p{Cc}\p{Cf}]/u.test(text)||
    basis.checkpointHead!==null||basis.checkpointMac!==null||Object.keys(basis).some(k=>
      k.startsWith('clarification')||k.startsWith('ownedChoice')||percentageRubBlockedContext.has(k)))return null;
  // The new route has exactly one final question after the two literals.
  // Keep the separator period within the operand if an abbreviated unit owns it.
  const whole=trim(text,0,text.length);
  if(text[whole.end-1]!=='?')return null;
  const closing=text.slice(Math.max(whole.start,whole.end-96),whole.end);
  const separator=[...closing.matchAll(/[.;][ \u00a0\u202f]+/gu)].at(-1);
  if(!separator)return null;
  const stop=whole.end-closing.length+separator.index!,question={start:stop+separator[0].length,end:whole.end};
  if(!percentageRubResultQuestion.test(labelFold(text.slice(question.start,question.end))))return null;
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.quoted||x.kind==='entity'||x.start<question.start&&x.end>question.start)||
     /[?¿՞؟⁇⁈⁉？!]/u.test(text.slice(whole.start,stop)))return null;
  const keptUnitStop=text[stop]==='.'&&lexical.some(x=>x.kind==='unit'&&x.end===stop+1);
  const premise=trim(text,whole.start,stop+Number(keptUnitStop));
  const operands=bindPercentageOperands(source,premise,budget);
  if(operands.status!=='operands_proved'||operands.bound.some(x=>
    x.sourceUnit!==(x.key==='scenario.percent'?'percent':'RUB')))return null;
  const owner='percentage',id='calculator',meta=owners.get(owner)!;
  const parameters=Object.fromEntries(operands.bound.map(x=>[x.key,x.normalized]));
  const native=Object.fromEntries(operands.bound.map(x=>[meta.roles.get(x.key)!.members[0]!.name,x.native]));
  parseCalculatorInput({kind:owner,...native});
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...meta.surface,parameters}]}));
  const obligations:Obligation[]=[];
  const add=(occurrence:string,kind:Atom['kind'],path:Atom['path'],normalized:JsonValue,role:string,unit:string|null,span:Span,
    normalization?:Atom['normalization'])=>obligations.push({id:id+':'+occurrence,...span,atom:{branch:id,owner,kind,path,normalized,role,unit,
      polarity:'positive',scope:'hypothetical',...(normalization?{normalization}:{})}});
  add('intent','intent',['action'],meta.surface.action,'explicit_hypothetical_percentage_rub_share',null,question);
  add('subject','subject',['subject'],meta.surface.subject,'typed_subject',null,operands.head);
  add('operation','operation',['operation'],meta.surface.operation!,'registry_operation',null,operands.head);
  for(const x of operands.bound){
    const path=['parameters',x.key];
    add(x.key+':role','parameter',path,x.normalized,x.key,x.sourceUnit,x.roleSpan,x.normalization);
    add(x.key+':value','parameter',path,x.normalized,x.key,x.sourceUnit,x.valueSpan,x.normalization);
  }
  return admitCalculatorSource(source,semantic,{id,...meta.leaf,visible:true,variant:meta.variant,proof:'true',parameters,
    requestedOutputs:[recognitionResultKey]},obligations,budget);
}

/** A conservative closed grammar for the basic native calculators. Set-valued
 * field declarations prove roles independently of order. An unlabelled scalar
 * is accepted only in the two different grammatical roles of "x % of y RUB".
 * The optional extent identifies a clause, NOT evidence that it is independent.
 * A caller may publish more than one such clause only after proving how the entire
 * original source is partitioned. This does not read accounts or perform actions. */
function bindCalculatorSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,segment?:Segment,
  missingMode:'none'|'deposit-v1'|'savings-horizon-source'|'savings-horizon-writer'|'savings-horizon-branch'='none',
  observeLoanRateGap?: (proof:RecognitionLoanRateCadenceSourceProof) => void,newTopic?:RecognitionNewTopic,
  observePrincipalRef?: (proof:RecognitionLoanPrincipalRefSource) => void,
  observeLoanTermsDraft?: (proof:RecognitionLoanTermsDraftSource) => void,depositIntentDraft?:DepositIntentDraftCapture,
  extraScope?:Readonly<{kind:'minimized-proposed-owner';owner:string;packet:MinimizedPacket}|{kind:'registry-proposed-owner';owner:string}|{kind:'proposed-owner';owner:ProposalOwner}|{kind:'declared-contract-premise';capture:(p:ContractPremiseGap)=>void}|{kind:'goal-budget-income-basis';capture:(proof:RecognitionGoalBudgetIncomeDraftSource)=>void}|
   {kind:'goal-rate-period';capture:(gap:GoalRateGap)=>void}|{kind:'owned-loan-comparison'}|{kind:'loan-result';scope:RecognitionLoanResultScope}|{kind:'deposit-frequency-guide'}|{kind:'explicit-native-outcome';scope:ExplicitNativeOutcome}>) {
  const guideDepositFrequency=extraScope?.kind==='deposit-frequency-guide'&&!segment&&!newTopic&&!observeLoanRateGap&&!observePrincipalRef&&
    !observeLoanTermsDraft&&!depositIntentDraft&&(missingMode==='deposit-v1'||missingMode==='savings-horizon-writer');
  const goalRateGap=extraScope?.kind==='goal-rate-period'?extraScope.capture:undefined;
  const observeGoalBudgetIncomeDraft=extraScope?.kind==='goal-budget-income-basis'?extraScope.capture:undefined;
  const ownsLoanComparison=extraScope?.kind==='owned-loan-comparison';
  const loanResult=extraScope?.kind==='loan-result'?extraScope.scope:undefined;
  const explicitOutcome=extraScope?.kind==='explicit-native-outcome'?extraScope.scope:undefined;
  if(explicitOutcome&&(explicitNativeOutcomes.get(explicitOutcome)!==source||segment!==explicitOutcome.extent||
     missingMode!=='none'||newTopic||observeLoanRateGap||observePrincipalRef||observeLoanTermsDraft||depositIntentDraft))
    return unresolved('unproved_explicit_outcome_scope');
  if(loanResult&&(!isIssuedRecognitionLoanResultScope(loanResult,source)||segment!==loanResult.terms||
     missingMode!=='none'||newTopic||observeLoanRateGap||observePrincipalRef||observeLoanTermsDraft||depositIntentDraft))
    return unresolved('unproved_loan_result_scope');
  if(!isIssuedRecognitionExtractionSource(source) || source.frame.basisDigest!==recognitionDigest(basis) ||
     basis.registryVersion!==recognitionWire.registry.version || basis.registryHash!==recognitionWire.registryHash ||
     !recognitionHasUnfilteredLedgerScope(basis))return unresolved('unavailable_calculator_basis');
  if(depositIntentDraft&&(!segment||segment.id!=='calculator'||missingMode!=='none'||newTopic||observeLoanRateGap||
     observePrincipalRef||observeLoanTermsDraft))return unresolved('unproved_deposit_intent_descriptor');
  if(newTopic&&(!isIssuedRecognitionNewTopic(newTopic,source)||!segment||segment.start!==newTopic.body.start||
     segment.end!==newTopic.body.end||missingMode!=='none'||observeLoanRateGap))return unresolved('unproved_new_topic');
  if((observeGoalBudgetIncomeDraft||goalRateGap)&&(segment||newTopic||observeLoanRateGap||observePrincipalRef||observeLoanTermsDraft||
     depositIntentDraft||missingMode!=='none'))return unresolved('unproved_goal_budget_draft_scope');
  try {
    const {evidence:e}=source,t=e.text;
    // The clarification requires stated input clauses, not questions or
    // a conditional/quoted premise whose numeric prefix might parse.
    if(observeGoalBudgetIncomeDraft||goalRateGap){
      budget.tick(t.length+e.lexical.length);
      if(e.incomplete.length||e.lexical.some(x=>x.quoted||x.kind==='entity')||
        /[?¿՞؟⁇⁈⁉？!]/u.test(t))return unresolved('unproved_goal_budget_draft_scope');
    }
    if(!goalRateGap&&!observeGoalBudgetIncomeDraft && !observeLoanRateGap && !observePrincipalRef && !observeLoanTermsDraft && !segment && (missingMode==='none'||missingMode==='deposit-v1'||missingMode==='savings-horizon-writer')){
      if(!newTopic&&t.trimEnd().endsWith('?')){
        const percentage=bindPercentageRubResultQuestion(source,basis,budget);if(percentage)return percentage;
      }
      const roles=(!extraScope||extraScope.kind==='deposit-frequency-guide')&&!newTopic?issueFlatTermsFrame(source,basis,budget,'current_local'):null;
      const shape=roles&&structuredTermsOwner(roles.owner)?roles:undefined;
      // Independent, fresh whole-source inverse. The scanner owns target, indexed
      // bonus flows, annual cadence and end-of-model-month timing. No cached
      // plan or observed account balance may fill any opening term.
      if(!newTopic&&e.lexical.some(x=>x.kind==='operation'&&x.key==='bonus_goal')){
        const prior=proveRecognitionBonusGoalSource(source,basis,budget),proof=prior??(shape?.owner==='bonus_goal'?proveRecognitionBonusGoalSource(source,basis,budget,undefined,shape):null);
        if(proof)return admitCalculatorSource(source,proof.semantic,proof.node,proof.obligations,budget,prior?undefined:shape)??unresolved('bonus_goal_coverage_unknown');
      }
      const schedule=bindExplicitCashSchedule(source,budget,shape);if(schedule)return schedule;
      if(!newTopic&&basis.checkpointHead==null&&basis.checkpointMac==null&&basis.clarificationTargetDigest===undefined&&basis.clarificationProtocol===undefined){
       const oldNamed=proveRecognitionNamedFormula(source,budget)??proveRecognitionDebtStrategies(source,budget)??proveRecognitionManualCalendar(source,budget)??proveRecognitionHistoricalTax(source,budget)??proveRecognitionStatedDepositContract(source,budget)??proveRecognitionDirectFinancialTerms(source,budget)??proveRecognitionRelatedFinancialTerms(source,budget);
       const named=oldNamed??(shape?.owner==='cashflow_calendar'?proveRecognitionManualCalendar(source,budget,shape):
        shape?.owner==='ru_securities_tax'?proveRecognitionHistoricalTax(source,budget,shape):shape?.owner==='debt_strategies'?proveRecognitionDebtStrategies(source,budget,shape):
        shape&&(shape.owner==='deposit_contract_daily'||shape.owner==='deposit_contract_monthly')?proveRecognitionStatedDepositContract(source,budget,shape):null);
       if(named){
        const {leaf,surface,variant:usual}=owners.get(named.owner)!,variant='variant' in named&&(named.variant==='related_deposit_rate_changes'||named.variant==='related_investment_trajectory')?named.variant:usual;
        const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...surface,parameters:'semanticParameters' in named?named.semanticParameters:named.parameters}]}));
        return admitCalculatorSource(source,semantic,{id:'calculator',...leaf,visible:true,variant,proof:'true',parameters:named.parameters,
          requestedOutputs:[recognitionResultKey]},named.obligations,budget,oldNamed?undefined:shape)??unresolved('typed_scenario_coverage_unknown');
       }
      }
      // The stock local application also asks for the unrelated deposit-frequency guide.
      // Neither this guide nor plain calculation supplies a proposed owner or inherited terms.
      const priorAllocation=!newTopic?proveRecognitionAllocationSource(source,budget,undefined,shape?null:roles):null;
      const allocation=priorAllocation??(shape?.owner==='priority_allocation'?proveRecognitionAllocationSource(source,budget,undefined,shape):null);
      if(allocation){
        const {leaf,surface,variant}=owners.get(allocation.owner)!;
        const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...surface,parameters:allocation.parameters}]}));
        return admitCalculatorSource(source,semantic,{id:'calculator',...leaf,visible:true,variant,proof:'true',
          parameters:allocation.parameters,requestedOutputs:[recognitionResultKey]},allocation.obligations,budget,priorAllocation?undefined:shape)??unresolved('calculator_coverage_unknown');
      }
      const priorTax=proveRecognitionHypotheticalTaxSource(source,budget),tax=priorTax??(shape?.owner==='tax_by_rules'?proveRecognitionHypotheticalTaxSource(source,budget,shape):null);
      if(tax){
        const {leaf,surface,variant}=owners.get('tax_by_rules')!;
        const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...surface,parameters:tax.semanticParameters}]}));
        const node:VerifiedRecognitionNode={id:'calculator',...leaf,visible:true,variant,proof:'true',
          parameters:tax.parameters,requestedOutputs:[recognitionResultKey]};
        return admitCalculatorSource(source,semantic,node,tax.obligations,budget,priorTax?undefined:shape)??unresolved('calculator_coverage_unknown');
      }
      if(!newTopic){
        const freshGoalBudget=basis.checkpointHead===null&&basis.checkpointMac===null&&
          !Object.keys(basis).some(k=>k.startsWith('clarification')||['cashInspectionView','loanScheduleView','depositEdit',
            'sectionChainEdit','sectionChainRestore','savingsTargetEdit','plannedObligationView'].includes(k));
        const goalBudgetSource=freshGoalBudget?proveRecognitionNaturalGoalBudgetSource(source,budget):null;
        const oldScenario=goalBudgetSource??proveRecognitionSubstitutionSource(source,budget,roles)??proveRecognitionSavingsAlternativesSource(source,budget);
        const explicitScenario=oldScenario??(shape?.owner==='savings_alternatives'?proveRecognitionSavingsAlternativesSource(source,budget,shape):null);
        if(explicitScenario){
          const {owner,parameters}=explicitScenario;
          const alternatives=owner==='savings_alternatives';
          const proofType=goalBudgetSource?'goal_budget':alternatives?'alternatives':'substitution';
          const {leaf,surface,variant}=owners.get(owner)!;
          const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...surface,parameters}]}));
          const obligations:Obligation[]=[];
          const add=(kind:Atom['kind'],path:Atom['path'],value:JsonValue,role:string,unit:string|null,span:Span,normalization?:Atom['normalization'])=>{
            obligations.push({id:`calculator:${proofType}:${obligations.length}`,atom:{branch:'calculator',owner,kind,path,
              normalized:value,role,unit,polarity:'positive',scope:'hypothetical',...(normalization?{normalization}:{})},...span});
          };
          add('intent',['action'],surface.action,alternatives?'complete_hypothetical_independent_alternatives':
            goalBudgetSource?'complete_hypothetical_goal_vs_budget':'complete_hypothetical_cost_substitution',null,explicitScenario.intent);
          add('subject',['subject'],surface.subject,'typed_subject',null,explicitScenario.operation);
          add('operation',['operation'],surface.operation!,'registry_operation',null,explicitScenario.operation);
          for(const claim of explicitScenario.claims){
            const path=['parameters',claim.role,...('position' in claim&&typeof claim.position==='number'?[claim.position]:[])];
            add('parameter',path,claim.value,claim.role,claim.unit,claim.span,claim.normalization);
          }
          const node:VerifiedRecognitionNode={id:'calculator',...leaf,visible:true,variant,proof:'true',parameters,
            requestedOutputs:[recognitionResultKey]};
          return admitCalculatorSource(source,semantic,node,obligations,budget,oldScenario?undefined:shape)??unresolved('calculator_coverage_unknown');
        }
        const bond=bindExplicitInvestmentCashflow(source,budget,'bond_cashflow',shape);if(bond)return bond;
        const portfolio=bindExplicitInvestmentCashflow(source,budget,'portfolio_cashflow',shape);if(portfolio)return portfolio;
      }
    }
    const loanOption=issuedRecognitionLoanComparisonExtent(segment,source);
    if(!!loanOption!==(ownsLoanComparison===true))return unresolved('unproved_loan_comparison_scope');
    // Only the original R17 partition may supply a native scalar-finance sibling. A copied range, dependent section,
    // reply, draft or ordinary edit cannot gain the standalone source rules by presenting the same coordinates.
    const alternativeDraft=depositIntentDraft?.purpose==='alternative_finance_pair'||depositIntentDraft?.purpose==='alternative_finance_single'||depositIntentDraft?.purpose==='private_native_pair';
    const declaredSingleDraft=(depositIntentDraft?.purpose==='declared_finance_single'||depositIntentDraft?.purpose==='alternative_finance_single')&&!depositIntentDraft.parent;
    const declaredDraft=declaredSingleDraft||depositIntentDraft?.purpose==='declared_finance_pair'||alternativeDraft;
    const allowedDraftOwner=(k:string):k is RegisteredScalarOwner|DeclaredOwner|AlternativeOwner=>registeredScalarOwner(k)||declaredDraft&&declaredOwner(k)||alternativeDraft&&alternativeOwner(k);
    const stagedScalar=declaredSingleDraft||(declaredDraft||depositIntentDraft?.purpose==='registered_scalar_pair')&&!!segment&&!!depositIntentDraft.parent&&
      isIssuedRecognitionIndependentSegment(depositIntentDraft.parent,source)&&segment.start>=depositIntentDraft.parent.start&&segment.end<=depositIntentDraft.parent.end;
    const independentScalar=!!segment&&isIssuedRecognitionIndependentSegment(segment,source)&&!newTopic&&!loanOption&&!depositIntentDraft&&
      !extraScope&&!observeLoanTermsDraft&&!observeLoanRateGap&&!observePrincipalRef&&missingMode==='none';
    const extent=segment??{start:0,end:t.length,id:'calculator'};
    if(!Number.isSafeInteger(extent.start)||!Number.isSafeInteger(extent.end)||extent.start<0||extent.end>t.length||
      extent.start>=extent.end||!validId(extent.id))return unresolved('invalid_calculator_extent');
    let body=trim(t,extent.start,extent.end); budget.tick(body.end-body.start);
    if(e.syntax.some(x=>overlap(body,x)))return unresolved('ambiguous_source');
    const catalogShadows:Lex[]=[],shadowExtents=new Set<string>();
    for(const entity of e.lexical){
      budget.tick();
      if(entity.kind!=='entity'||!overlap(body,entity))continue;
      const allowedStatedShadow=declaredDraft&&stagedScalar&&publicFinanceHomonym(source,entity,budget);
      if(segment&&!explicitOutcome&&!allowedStatedShadow&&(!independentScalar||!isRecognitionCatalogExpenseLabel(source,entity,budget))||!isRecognitionCatalogFlowCategory(source,entity,budget)&&!isRecognitionCatalogExpenseLabel(source,entity,budget))
        return unresolved('ambiguous_source');
      // Two identities at one spelling are not a single category homonym.
      const extentKey=entity.start+':'+entity.end;
      if(catalogShadows.length>=13||shadowExtents.has(extentKey))return unresolved('ambiguous_source');
      shadowExtents.add(extentKey);catalogShadows.push(entity);
    }
    const categoryShadow=catalogShadows[0];
    // Keep unit abbreviations that own a full stop. Only one closing punctuation is grammar.
    const terminal=t[body.end-1];
    if(/[?!]/u.test(terminal??'') || (terminal==='.' && !e.lexical.some(x=>x.kind==='unit'&&x.end===body.end)))
      body=trim(t,body.start,body.end-1);
    const lex=e.lexical.filter(x=>!x.quoted&&x.start>=body.start&&x.end<=body.end);
    const first=lex.find(x=>x.start===body.start&&x.kind==='action'&&x.key==='compute'&&explicitArithmetic(fold(t.slice(x.start,x.end))));
    const after=first?trim(t,first.end,body.end):body;
    if(depositIntentDraft&&first)return unresolved('exact_arithmetic_should_be_local');
    if(explicitOutcome&&!first)return unresolved('outcome_requires_explicit_compute');
    if(first&&after.start===first.end)return unresolved('unseparated_calculator_intent');
    const goalMetric=owners.get(savingsGoal)?.surface.operation;
    const goalOwner=(x:Lex)=>x.kind==='operation'&&goals.has(x.key)?x.key:
      x.kind==='metric'&&x.key===goalMetric?savingsGoal:undefined;
    const feeOwner=(key:string)=>key==='fee_tariff'||key==='fee_tariff_bounded';
    const headOwner=(x:Lex)=>goalOwner(x)??x.key;
    // The pinned interrogative can introduce a registered goal or its
    // literal month count, not a calendar date or an action against an account.
    const goalQuestion=first||segment?undefined:lex.find(x=>x.start===body.start&&x.kind==='action'&&
      x.key==='compute'&&fold(t.slice(x.start,x.end))==='сколько');
    const declaredGoalTitle=namedSavingsTitle(t,after);
    const tableScope=!first&&!segment&&!newTopic&&!depositIntentDraft&&!explicitOutcome&&!categoryShadow&&
      basis.checkpointHead===null&&basis.checkpointMac===null&&
      (missingMode==='none'||missingMode==='deposit-v1'||missingMode==='savings-horizon-writer')&&terminal!=='?'&&terminal!=='!';
    const tableHead=tableScope?declaredFinanceTableHeader(t,body,lex,registeredScalarOwner):null;
    const heads=lex.filter(x=>x.start===after.start&&((x.kind==='subject'&&nominal.get(fold(t.slice(x.start,x.end)))===x.key)||
      (x===tableHead||x.kind==='operation'&&feeOwner(x.key)||(first||stagedScalar)&&x.kind==='operation'&&(generalOperations.has(fold(t.slice(x.start,x.end)))||!!recognitionScalarFinancePolicy(x.key)))||
      ((first||goalQuestion||x.kind==='operation'&&x.key===goalTerm)&&!!goalOwner(x))));
    const named=new Map<string,{owner:string;head:Span}>();
    const stagedMin=extraScope?.kind==='minimized-proposed-owner'&&isMinimizedPacket(extraScope.packet,source)&&extraScope.packet.public.candidates.includes(extraScope.owner);
    const proposalScope=extraScope?.kind==='proposed-owner'?isSyntheticProposalSource(source,basis):
      (extraScope?.kind==='registry-proposed-owner'||stagedMin)&&proposalRegistryOwner(extraScope!.owner)&&isScopedSyntheticProposalSource(source,basis,proposalRegistryOwner,true);
    const later=(extraScope?.kind==='proposed-owner'||extraScope?.kind==='registry-proposed-owner'||stagedMin)&&proposalScope&&!segment&&!newTopic&&!depositIntentDraft&&missingMode==='none'?
     proposedHeading(source,extraScope!.owner,extraScope!.kind!=='proposed-owner',stagedMin?stagedDirective(source)?.end??0:0):null;
    if(extraScope?.kind==='proposed-owner'||extraScope?.kind==='registry-proposed-owner'||stagedMin){if(!later||categoryShadow)return unresolved('model_proposal_source_not_corrob');named.set(extraScope.owner+':'+later.end,{owner:extraScope.owner,head:later});}
    const addTitle=(owner:string,head:Span)=>{
      if(owners.has(owner)&&/^\s*[:;\n,]/u.test(t.slice(head.end,after.end)))named.set(owner+':'+head.end,{owner,head});
    };
    for(const x of heads)addTitle(headOwner(x),{start:x.start,end:x.end});
    if(declaredGoalTitle)addTitle(declaredGoalTitle.owner,declaredGoalTitle.head);
    let bufferHeader=false;
    if((!segment||!!explicitOutcome)&&!newTopic){
      const at=t.indexOf(':',after.start);
      if(at>=0&&at<after.end){
        const head=trim(t,after.start,at);
        if(head.end>head.start&&head.end-head.start<=64){
          const owner=(namedScalarScenarios as ReadonlyMap<string,string>).get(labelFold(t.slice(head.start,head.end)));
          if(owner)addTitle(owner,head);
          const buffer=bufferTitles.get(labelFold(t.slice(head.start,head.end)));
          if(buffer&&!segment&&!depositIntentDraft){addTitle(buffer,head);bufferHeader=true;}
        }
      }
    }
    if(goalQuestion){
      const metricStart=trim(t,goalQuestion.end,after.end).start;
      if(metricStart>goalQuestion.end&&lex.some(x=>x.kind==='unit'&&x.key==='month'&&x.start===metricStart)){
        for(const x of lex)if(x.kind==='metric'&&x.key==='goal_months'&&x.start===metricStart)
          addTitle(goalTerm,{start:goalQuestion.start,end:x.end});
      }
    }
    // Ordinary complete loan/deposit clauses and named goals are hypothetical.
    // No implicit calculation is admitted inside a mixed/partial turn or for
    // an unowned amount followed by an arbitrary percentage.
    if(!newTopic&&!first&&(segment&&!depositIntentDraft&&!loanOption&&!loanResult&&!(independentScalar&&[...named.values()].some(x=>feeOwner(x.owner)))||(![...named.values()].some(x=>goals.has(x.owner)||x.owner==='investment_change'||feeOwner(x.owner)||tableHead?.key===x.owner||(extraScope?.kind==='proposed-owner'||extraScope?.kind==='registry-proposed-owner'||stagedMin)&&x.owner===extraScope.owner&&!!later||bufferHeader||x.owner===insuranceOwner||stagedScalar&&allowedDraftOwner(x.owner))&&
      (heads.length!==1||!['loan','deposit'].includes(heads[0]!.key)))))return unresolved('unproved_calculator_intent');
    let owner:string,head:Span,fields:Span[]=[],principalReference:NamedLoanPrincipalRef|undefined;
    const bound:Slot[]=[], unqualifiedRates:LoanRateGap[]=[], unqualifiedDepositFrequency:Span[]=[];
    let budgetIncomeUnknown:BudgetIncomeBasisUnknown|undefined;
    if(named.size===1){
      const title=named.values().next().value!; owner=title.owner; head=title.head;const h=head;
      let at=h.end;while(at<after.end&&/[ \t\u00a0\u202f]/u.test(t[at]!))at++;
      const policy=recognitionScalarFinancePolicy(owner);
      const slots=policy?policy.terms.length+(policy.optional?.length??0)+Object.keys(policy.proofs??{}).length+
        Number(policy.premise!=='none'):0;
      const rest=trim(t,at+1,after.end);fields=pieces(t,rest,budget,Math.max(12,slots));
      if(!fields.length)return unresolved('incomplete_calculator_fields');
      if(owner===goalBudget&&(!first||segment))return unresolved('unproved_complete_budget_scenario');
      if(categoryShadow&&!recognitionScalarFinancePolicy(owner)&&(catalogShadows.length!==1||owner!==goalBudget&&owner!=='investment_change'))
        return unresolved('ambiguous_source');
    }else if(categoryShadow){
      return unresolved('ambiguous_source');
    }else if(!named.size&&heads.length===1&&heads[0]!.kind==='subject'&&['loan','deposit'].includes(heads[0]!.key)){
      const h=heads[0]!;owner=h.key;head=h;
      const natural=nominalTerms(source,owner,owners.get(owner)!,lex,h,after.end,budget,observeLoanRateGap?unqualifiedRates:undefined,
        guideDepositFrequency?unqualifiedDepositFrequency:undefined);
      if(!natural)return unresolved('unproved_product_terms');bound.push(...natural);
    }else{
      if(named.size)return unresolved('ambiguous_calculator_owner');
      if(heads.some(x=>goalOwner(x)))return unresolved('unproved_goal_terms');
      const proportional=bindPercentageOperands(source,after,budget);
      if(proportional.status!=='operands_proved')return proportional;
      owner='percentage';head=proportional.head;bound.push(...proportional.bound);
    }
    if(depositIntentDraft&&((stagedScalar?!(selectedIntentOwner(owner)||allowedDraftOwner(owner)):depositIntentDraft.purpose==='stated_hypothesis'?!selectedIntentOwner(owner):owner!=='deposit')||named.size!==1||!/^\s*:/u.test(t.slice(head.end,after.end))))
      return unresolved('unproved_named_deposit_terms');
    const meta=owners.get(owner)!;
    if(observeGoalBudgetIncomeDraft&&(owner!==goalBudget||meta.variant!=='registered'||named.size!==1||
      !/^\s*:/u.test(t.slice(head.end,after.end))))return unresolved('not_one_named_goal_budget');
    if(loanOption&&(owner!=='loan'||(!loanOption.sharedPayment&&named.size!==1)||meta.variant!=='registered'))return unresolved('unproved_loan_comparison_owner');
    if(loanResult&&(owner!=='loan'||named.size!==1||meta.variant!=='registered'||!/^\s*:/u.test(t.slice(head.end,after.end))))
      return unresolved('unproved_loan_result_owner');
    // Abbreviated roles have authority only within a complete standalone
    // registered product title and colon, not as defaults or context edits.
    const shortProductFields=meta.variant==='registered'&&(!segment||!!explicitOutcome||!!depositIntentDraft||!!loanOption||!!loanResult)&&named.size===1&&
      /^\s*:/u.test(t.slice(head.end,after.end))?(owner==='loan'?namedLoanAliases:
        owner==='deposit'?namedDepositAliases:null):null;
    const shortLoanFields=owner==='loan'&&shortProductFields!==null;
    if(shortLoanFields)budget.tick(1+lex.length);
    const prepaymentHeads=shortLoanFields?new Set(lex.filter(x=>x.kind==='parameter'&&x.key===loanPrepaymentListKey).map(x=>x.start)):null;
    const prepaymentFields=prepaymentHeads?fields.filter(f=>prepaymentHeads.has(f.start)):[];
    if(prepaymentFields.length>1||prepaymentFields.length&&(observeLoanRateGap||observePrincipalRef||observeLoanTermsDraft||loanResult))
      return unresolved('unproved_loan_prepayment_input');
    const prepaymentField=prepaymentFields[0],prepayments=prepaymentField?
      proveRecognitionLoanPrepaymentsField(source,prepaymentField,budget):null;
    if(prepaymentField&&!prepayments)return unresolved('unproved_loan_prepayment_input');
    const scalarFinance=recognitionScalarFinancePolicy(owner);
    if(segment&&!explicitOutcome&&categoryShadow&&!(declaredDraft&&stagedScalar&&(declaredSingleDraft||alternativeDraft?allowedDraftOwner(owner):declaredOwner(owner)))&&(!independentScalar||!feeOwner(owner)))return unresolved('ambiguous_source');
    if(scalarFinance&&(!first&&!feeOwner(owner)&&!stagedScalar&&!bufferHeader&&tableHead?.key!==owner&&!later||segment&&!explicitOutcome&&!independentScalar&&!stagedScalar||newTopic||named.size!==1||meta.variant!=='registered'||terminal==='?'||
      !/^\s*:/u.test(t.slice(head.end,after.end))))return unresolved('registered_finance_requires_explicit_hypothetical_terms');
    let explicitPremise:Span|undefined;
    const additionalPremises=new Map<string,Span>();
    if(scalarFinance?.premise==='no_income'&&/(?:^|\s)без\s+дохода$/u.test(labelFold(t.slice(head.start,head.end))))
      explicitPremise=head;
    const namedInsurance=owner===insuranceOwner&&meta.variant==='registered'&&!segment&&!newTopic&&named.size===1;
    // A final “событие признано страховым?” or “других исключений нет?”
    // is not a stated premise. Do not lose that distinction during trim.
    if(namedInsurance&&/[?!]/u.test(terminal??''))return unresolved('insurance_premises_require_statements');
    const premises=new Map<InsurancePremise,Span>();
    for(const f of fields){
      budget.tick(lex.length+1);
      if(f===prepaymentField)continue;
      if(scalarFinance?.proofs){
        const full=labelFold(t.slice(f.start,f.end)),hit=Object.entries(scalarFinance.proofs).filter(([,wordings])=>wordings.includes(full));
        if(hit.length){const id=hit[0]![0];if(hit.length!==1||additionalPremises.has(id))return unresolved('duplicate_financial_premise');
          additionalPremises.set(id,f);continue;}
      }
      if(scalarFinance?.premise==='rent_included'&&
        /^(?:(?:исходные|текущие) расходы (?:уже )?включают (?:прежнюю аренду|прежнюю арендную плату)|прежняя арендная плата (?:уже )?входит в (?:исходные|текущие) расходы)$/u.test(labelFold(t.slice(f.start,f.end)))){
        if(explicitPremise)return unresolved('duplicate_financial_premise');explicitPremise=f;continue;
      }
      if(scalarFinance?.premise==='one_bounded_fee'||scalarFinance?.premise==='one_unbounded_fee'){
        const sourceLabel=labelFold(t.slice(f.start,f.end)), bounded=scalarFinance.premise==='one_bounded_fee';
        const scope=/^(?:для одной операции|на одну операцию) по (?:заданному|указанному) тарифу( без минимума и максимума)?$/u.exec(sourceLabel);
        if(scope&&(bounded?!scope[1]:!!scope[1])){
          if(explicitPremise)return unresolved('duplicate_financial_premise');explicitPremise=f;continue;
        }
      }
      if(scalarFinance?.premise==='no_income'||scalarFinance?.premise==='two_annuities'){
        const sourceLabel=labelFold(t.slice(f.start,f.end));
        const matched=scalarFinance.premise==='no_income'?['без доходов','доходов нет','без дохода'].includes(sourceLabel):
          /^(?:оба кредита|оба графика) (?:аннуитетные|аннуитетны)$/u.test(sourceLabel)&&
          lex.some(x=>x.kind==='enum'&&x.key==='loan.payment.annuity'&&x.end===f.end&&x.start>f.start);
        if(matched){if(explicitPremise)return unresolved('duplicate_financial_premise');explicitPremise=f;continue;}
      }
      if(scalarFinance?.premise==='annuity'){
        const token=registeredScalarOwner(owner)&&!segment&&!newTopic&&!depositIntentDraft&&basis.checkpointHead===null&&basis.checkpointMac===null?
          declaredFinanceFieldSeparator(t,f):t.slice(f.start,f.end).indexOf(':');
        const colon=token<0?-1:f.start+token;
        const lhs=colon>f.start&&colon<f.end?trim(t,f.start,colon):null;
        const rhs=lhs?trim(t,colon+1,f.end):f;
        const scheme=lex.find(x=>x.kind==='enum'&&x.start===rhs.start&&x.end===rhs.end&&
          enumSlot(owners.get('loan')!,'loan.payment',x,t)==='annuity');
        if(scheme&&(!lhs||lex.some(l=>l.kind==='parameter'&&l.key==='loan.payment'&&l.start===lhs.start&&l.end===lhs.end))){
          if(explicitPremise)return unresolved('duplicate_payment_scheme');explicitPremise=f;continue;
        }
      }
      if(namedInsurance){
        const premise=insurancePremiseLabels.get(labelFold(t.slice(f.start,f.end)));
        if(premise){
          if(premises.has(premise))return unresolved('duplicate_insurance_premise');
          premises.set(premise,f);continue;
        }
      }
      const declarativeCell=registeredScalarOwner(owner)&&!segment&&!newTopic&&!depositIntentDraft&&basis.checkpointHead===null&&basis.checkpointMac===null;
      const explicit=declarativeCell?declaredFinanceFieldSeparator(t,f):t.slice(f.start,f.end).indexOf(':');
      const label=explicit<0?undefined:trim(t,f.start,f.start+explicit);
      const matches=lex.flatMap<FieldRole>(x=>{
        if(x.kind!=='parameter'||x.start!==f.start||x.end>=f.end||!meta.roles.has(x.key))return [];
        if(owner===goalBudget&&(x.key===budgetIncome||x.key===budgetCommitments)||scalarFinance&&x.key===budgetIncome){
          if(!label&&!ws.test(t[x.end]!))return [];
          const proved=explicitBudgetRole(t,lex,x,label,budget,!!observeGoalBudgetIncomeDraft);
          return proved?[proved]:[];
        }
        return (label?x.end===label.end:ws.test(t[x.end]!))?[x]:[];
      });
      // A paired rate belongs to a time segment of the same hypothetical account.
      // No alias from refinancing or a product quote, and no inferred annual cadence.
      if(owner==='savings_rate_change'&&label){
        const m=/^(?:годовая )?ставка (до|после) (?:изменения|смены ставки)$/u.exec(labelFold(t.slice(label.start,label.end)));
        if(m){const before=m[1]==='до',key=before?'savings_account.rateBeforeChange':'savings_account.rateAfterChange';
          const r=meta.roles.get(key),v=r?.members[0],slot=v?.schema;
          if(!r?.indexed&&r?.members.length===1&&v?.name===(before?'annualRatePercent':'newRatePercent')&&
             slot?.role===key&&slot.type==='percentage'&&slot.unit==='percent_per_year'&&slot.cadence==='year'&&
             !matches.some(x=>x.key===key))matches.push({...label,key});}
      }
      if(owner==='reserve_debt_compare'){
        // Historical /11 source has a loan.months slot but this owner models
        // a projection horizon, not loan maturity. A generic contract term
        // is not evidence that the author wants the two policies simulated up to it.
        for(let i=matches.length-1;i>=0;i--)if(matches[i]!.key==='loan.months')matches.splice(i,1);
        if(label&&['горизонт сравнения','горизонт сценария'].includes(labelFold(t.slice(label.start,label.end)))&&
          meta.roles.get('loan.months')?.members[0]?.name==='months')matches.push({...label,key:'loan.months'});
      }
      if(bufferHeader)for(const [key,role] of meta.roles){
        const alias=bufferRoleNames[key],member=role.members[0];
        if(!alias||role.indexed||role.members.length!==1||member?.name!==alias[0]||member.schema.role!==key)continue;
        const end=label?(labelFold(t.slice(label.start,label.end))===alias[1]?label.end:undefined):ownedAliasEnd(t,f.start,f.end,alias[1]);
        if(end!==undefined&&end<f.end&&!matches.some(x=>x.key===key&&x.end===end))matches.push({start:f.start,end,key});
      }
      const namedGoal=goals.has(owner);
      if(owner==='investment_change'&&keyedNamedInvestment(meta)){
        const end=label?(labelFold(t.slice(label.start,label.end))===investmentInitialAlias?label.end:undefined):
          ownedAliasEnd(t,f.start,f.end,investmentInitialAlias);
        if(end!==undefined&&end<f.end&&!matches.some(x=>x.key==='investment.initial'&&x.end===end))
          matches.push({start:f.start,end,key:'investment.initial'});
      }
      if(namedInsurance)for(const [key,role] of meta.roles){
        const field=namedInsuranceFields.get(key),entry=role.members[0];
        if(!field||role.indexed||role.members.length!==1||entry?.name!==field.name||entry.schema.role!==key||
           entry.schema.type!==field.type||(field.type==='money'&&entry.schema.unit!=='RUB'))continue;
        for(const alias of field.label){
          const end=label?(labelFold(t.slice(label.start,label.end))===alias?label.end:undefined):
            ownedAliasEnd(t,f.start,f.end,alias);
          if(end!==undefined&&end<f.end&&!matches.some(x=>x.key===key&&x.start===f.start&&x.end===end))
            matches.push({start:f.start,end,key});
        }
      }
      if(namedGoal||shortProductFields){
        // Native named compatibility labels have authority only inside this
        // independently fixed owner. Use its active singleton role layout.
        for(const [key,role] of meta.roles){
          const entry=role.members[0];
          if(role.indexed||role.members.length!==1||!entry)continue;
          const nativeName=entry.name;
          let alias:string;
          if(namedGoal){
            if(!Object.hasOwn(savingsGoalLexical.fields,nativeName))continue;
            alias=savingsGoalLexical.fields[nativeName as keyof typeof savingsGoalLexical.fields];
          }else{
            const field=shortProductFields?.get(key);
            if(!field||field.name!==nativeName||entry.schema.role!==key||entry.schema.type!==field.type||
              ('unit'in field&&entry.schema.unit!==field.unit))continue;
            alias=field.label;
          }
          const end=label?(labelFold(t.slice(label.start,label.end))===alias?label.end:undefined):
            ownedAliasEnd(t,f.start,f.end,alias);
          if(end!==undefined&&end<f.end&&!matches.some(x=>x.key===key&&x.start===f.start&&x.end===end))
            matches.push({start:f.start,end,key});
        }
      }
      // A label can also name different domains. Only one slot of the
      // independently fixed owner may fit, and even that slot must consume
      // the entire right-hand side. Prefer nothing merely by dictionary rank.
      if(observePrincipalRef&&segment&&owner==='loan'&&label&&matches.length===1&&matches[0]!.key===loanPrincipal){
        const reference=namedReportTotal(source,lex,matches[0]!,trim(t,f.start+explicit+1,f.end),budget);
        if(!reference||principalReference)return unresolved('unproved_loan_principal_reference');
        principalReference=reference;
        continue;
      }
      const depositFrequencyLabel=guideDepositFrequency&&owner==='deposit'&&shortProductFields&&label&&matches.length===1&&
        matches[0]!.key==='deposit.capitalization'&&labelFold(t.slice(label.start,label.end))==='капитализация'&&
        /^[ 	]*(?:да|есть)[ 	]*$/iu.test(t.slice(f.start+explicit+1,f.end));
      if(depositFrequencyLabel){
        unqualifiedDepositFrequency.push(f);
        continue;
      }
      const options:Assignment[]=[];
      for(const m of matches){
        const role=meta.roles.get(m.key)!; if(role.indexed||role.members.length!==1)continue;
        const slot=role.members[0]!.schema;
        const rhs=trim(t,label?f.start+explicit+1:m.end,f.end);
        if(rhs.end<=rhs.start)continue;
        if(slot.anyOf&&registeredFeeCapAlternatives(meta.key,meta.variant,[m.key],slot.anyOf)&&
            /^(?:без (?:верхнего предела|максимума|ограничения)|нет ограничения)$/u.test(labelFold(t.slice(rhs.start,rhs.end)))){
          options.push({key:m.key,normalized:'none',native:'none',sourceUnit:'open_ceiling',roleSpan:m,valueSpan:rhs});continue;
        }
        if(scalarFinance&&slot.type==='local_date'){
          const date=recognitionExplicitDayAt(e,budget,rhs);
          if(date!==null)options.push({key:m.key,normalized:date,native:date,sourceUnit:null,roleSpan:m,valueSpan:rhs});
        }else if(slot.type==='boolean'||slot.type==='enum'&&!recognitionYearDayBasis(meta.key,meta.variant,m.key,slot)){
          const enumHits=lex.filter(x=>x.kind==='enum'&&x.start===rhs.start&&x.end===rhs.end);
          for(const hit of enumHits){
            const value=enumSlot(meta,m.key,hit,t);
            if(value===undefined)continue;
            options.push({key:m.key,normalized:value,native:value,sourceUnit:null,roleSpan:m,valueSpan:rhs});
          }
          if(owner==='deposit'&&shortProductFields&&m.key==='deposit.capitalization'&&slot.type==='boolean'&&
              labelFold(t.slice(m.start,m.end))==='капитализация'){
            const mode=labelFold(t.slice(rhs.start,rhs.end));
            const value=mode==='ежемесячная'||mode==='ежемесячно'?true:mode==='нет'||mode==='отсутствует'?false:undefined;
            if(value!==undefined&&!options.some(x=>'normalized' in x&&x.key===m.key&&x.normalized===value))
              options.push({key:m.key,normalized:value,native:value,sourceUnit:null,roleSpan:m,valueSpan:rhs});
          }
          if(namedInsurance&&m.key==='insurance.deductibleKind'){
            const value=insuranceDeductibleNames.get(labelFold(t.slice(rhs.start,rhs.end)));
            if(value&&slot.values?.includes(value)&&!options.some(x=>x.key===m.key&&'normalized'in x&&x.normalized===value))
              options.push({key:m.key,normalized:value,native:value,sourceUnit:null,roleSpan:m,valueSpan:rhs});
          }
        }else{
          const val=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:meta.key,variant:meta.variant,path:[m.key],
            mode:'hypothesis',allowAbbreviatedMoneyScale:true,// Exact zero is cadence-invariant in the existing fixed loan rule.
            // A bare nonzero rate or an incomplete prepayment loan still fails.
            normalizationScope:goals.has(owner)||(prepayments||loanOption)&&m.key===loanAnnualRate?'complete_nominal_fixed_product':'registered_calendar_term',
            ...(scalarFinance&&isRegisteredMonthlyFinanceRole(m.key)||owner===goalTerm&&m.key==='savings.monthlyAddition'||
              owner==='deposit'&&shortProductFields&&m.key==='deposit.monthlyAddition'?{cadenceRoleSpan:m}:{})},budget,rhs,
            observeLoanRateGap&&owner==='loan'&&m.key===loanAnnualRate&&
            !lex.some(x=>x.kind==='unit'&&(x.key==='percent_per_year'||x.key==='percent_per_month')&&overlap(m,x))?
              unknown=>options.push(pendingLoanRate(m,rhs,unknown)):goalRateGap&&(owner===savingsGoal||owner===goalTerm)&&m.key==='savings.annualRate'&&
             !lex.some(x=>x.kind==='unit'&&(x.key==='percent_per_year'||x.key==='percent_per_month')&&overlap(m,x))?
              unknown=>options.push({...pendingLoanRate(m,rhs,unknown),key:'savings.annualRate'}):undefined);
          // The registry unit is a destination, not evidence that the
          // author stated RUB. Each insurance amount must own its actual unit.
          if(namedInsurance&&(val.status!=='scalar_proposal'||val.sourceUnit!=='RUB'))
            return unresolved('insurance_amount_requires_explicit_rub');
          if(val.status==='scalar_proposal'&&!(owner===goalBudget&&m.key===budgetCommitments&&
            val.normalizedValue!=='0'&&!m.separateCommitments)){
            // This local recipe accepts no ledger operands. A strict category
            // submatch is non-authorizing only when the explicit colon-delimited
            // income heading has its own *unshadowed* net suffix and the RHS is
            // entirely bound as an actual stated monthly money literal.
            const dischargesCategoryShadow=categoryShadow&&(
              owner===goalBudget&&m.key===budgetIncome&&isRecognitionCatalogFlowCategory(source,categoryShadow,budget)&&
                label&&label.start===m.start&&label.end===m.end&&m.netWitness&&
                val.sourceUnit==='money_per_month'&&categoryShadow.start>=m.start&&categoryShadow.end<m.netWitness.start&&
                m.netWitness.end===m.end&&/^\s+$/u.test(t.slice(categoryShadow.end,m.netWitness.start))||
              // Inside a fully named investment scenario, an exact registered
              // fee-label homonym followed by one complete stated amount is
              // the amount field, not evidence referring to that category.
              owner==='investment_change'&&m.key==='scenario.fees'&&slot.type==='money'&&slot.unit==='RUB'&&
                val.sourceUnit==='RUB'&&categoryShadow.start===m.start&&categoryShadow.end===m.end&&
                isRecognitionCatalogExpenseLabel(source,categoryShadow,budget));
            if(m.pendingIncomeBasis&&(val.sourceUnit!=='money_per_month'||typeof val.normalizedValue!=='string'||
              val.normalization||BigInt(val.normalizedValue)<0n))continue;
            options.push({key:m.key,normalized:val.normalizedValue,native:val.legacyValue,sourceUnit:val.sourceUnit,
              normalization:val.normalization,roleSpan:m,valueSpan:rhs,...(dischargesCategoryShadow?{dischargesCategoryShadow:true}:{}),
              ...(m.separateCommitments&&observeGoalBudgetIncomeDraft?{budgetDisjointCommitments:true as const}:{}),
              ...(m.pendingIncomeBasis?{budgetPendingIncomeBasis:{minor:val.normalizedValue as string,
                basis:'unspecified' as const,unit:'money_per_month' as const,
                spans:{role:{start:m.start,end:m.end},value:val.spans.value,unit:val.spans.unit}}}:{})});
          }
        }
      }
      if(options.length!==1||bound.some(x=>x.key===options[0]!.key)||unqualifiedRates.some(x=>x.key===options[0]!.key)||
          budgetIncomeUnknown&&options[0]!.key===budgetIncome)
        return unresolved('unproved_calculator_assignment');
      const assignment=options[0]!;
      if('budgetPendingIncomeBasis' in assignment&&assignment.budgetPendingIncomeBasis)
        budgetIncomeUnknown=assignment.budgetPendingIncomeBasis;
      else keepAssignment(assignment,bound,unqualifiedRates);
    }
    const contractGap=extraScope?.kind==='declared-contract-premise'&&!explicitPremise&&contractOwner(owner)&&scalarFinance&&
      !scalarFinance.proofs&&(!scalarFinance.optional||scalarFinance.optional.every(([k])=>bound.some(x=>x.key===k)))&&!segment&&!newTopic&&!depositIntentDraft&&missingMode==='none'&&named.size===1&&
      !e.syntax.length&&!e.incomplete.length&&!unqualifiedRates.length&&!unqualifiedDepositFrequency.length&&!budgetIncomeUnknown&&
      !e.lexical.some(x=>x.quoted)&&basis.checkpointHead===null&&basis.checkpointMac===null;
    if(extraScope?.kind==='declared-contract-premise'&&!contractGap)return unresolved('not_one_missing_contract_premise');
    if(scalarFinance&&(!ownsScalarFinanceTerms(scalarFinance,bound)||scalarFinance.premise!=='none'&&!explicitPremise&&!contractGap||
      (scalarFinance.proofs&&additionalPremises.size!==Object.keys(scalarFinance.proofs).length)))
      return unresolved('unproved_registered_finance_terms');
    if(owner===insuranceOwner&&(!namedInsurance||premises.size!==2||bound.length!==namedInsuranceFields.size))
      return unresolved('insurance_case_premises_or_terms_unproved');
    if(categoryShadow&&scalarFinance){
      // A catalog label may be a strict part of a registered scenario term.
      // Only a completed C04 manual term of the listed dimension discharges it;
      // standalone names, whole-field homonyms and value mentions remain held.
      const expenseLabels=new Set(['scenario.fixedFee','scenario.minimumFee','scenario.maximumFee','scenario.actualFee',
        'scenario.upfrontFees','scenario.currentRent','scenario.newRent']);
      const extents=[...(feeOwner(owner)?[head]:[]),
        ...bound.filter(x=>expenseLabels.has(x.key)).map(x=>x.roleSpan)];
      const additionalInterest=owner==='missed_payment_budget'?
        bound.find(x=>x.key==='scenario.additionalInterest'&&x.sourceUnit==='RUB')?.roleSpan:undefined;
      const holidayInterest=owner==='credit_holiday'?bound.find(x=>x.key==='loan.interestTreatment'):undefined;
      // Never resolve an arbitrary account, complete label, or stray category.
      // Only a strict word within an already proved public premise or typed
      // money role can be a syntactic homonym (e.g. “Комиссии по вкладу”).
      const depositDeductions=scalarFinance&&['deposit_net','deposit_early_close','deposit_or_prepay'].includes(owner)?
        bound.filter(x=>(x.key==='deposit.fees'||x.key==='deposit.tax')&&x.sourceUnit==='RUB').map(x=>x.roleSpan):[];
      const interestSpans=[...depositDeductions,owner==='savings_rate_change'?additionalPremises.get('simple_basis'):undefined,
        additionalInterest,holidayInterest?.roleSpan,holidayInterest?.valueSpan,
        owner==='payoff_deadline'?additionalPremises.get('monthly_calendar'):undefined];
      const owned=bound.find(x=>x.key===budgetIncome&&x.sourceUnit==='money_per_month')?.roleSpan;
      if(catalogShadows.some(e=>{
        // In /3 an allowed public catalogue homonym may be part of an exact
        // source-policy premise, never an identity, private name or free-form value.
        if(declaredDraft&&stagedScalar&&(declaredSingleDraft||alternativeDraft?allowedDraftOwner(owner):declaredOwner(owner))&&publicFinanceHomonym(source,e,budget)&&
           [...additionalPremises.values()].some(s=>e.start>=s.start&&e.end<=s.end&&(e.start>s.start||e.end<s.end)))return false;
        const strictInterest=interestSpans.some(s=>s&&e.start>=s.start&&e.end<=s.end&&
          (e.start>s.start||e.end<s.end)&&(e.start===s.start||ws.test(t[e.start-1]!))&&(e.end===s.end||ws.test(t[e.end]!)));
        if((strictInterest||extents.some(s=>e.end===s.end&&e.start>s.start&&ws.test(t[e.start-1]!)))&&
          isRecognitionCatalogExpenseLabel(source,e,budget))return false;
        // A catalog salary token before the explicit net-income qualifier
        // does not turn the stated amount into income read from transactions.
        return !owned||!isRecognitionCatalogFlowCategory(source,e,budget,'income')||e.start!==owned.start||
          !lex.some(n=>n.kind==='enum'&&n.key==='budget.incomeBasis.net'&&n.end===owned.end&&n.start>e.end&&
            /^[ \t\u00a0\u202f]+$/u.test(t.slice(e.end,n.start)));
      }))return unresolved('ambiguous_source');
    }else if(categoryShadow&&!bound.some(x=>x.dischargesCategoryShadow))return unresolved('ambiguous_source');
    if(loanOption?.sharedPayment){
      // The exact common body supplies only P/R/N. The separately proved
      // original header supplies this alternative's enum, never a default.
      if(prepayments||bound.length!==3||!bound.some(x=>x.key===loanPrincipal&&x.sourceUnit==='RUB')||
         !bound.some(x=>x.key===loanAnnualRate&&x.sourceUnit==='percent_per_year')||
         !bound.some(x=>x.key==='loan.months'))return unresolved('shared_loan_schemes_require_explicit_fixed_terms');
      bound.push({key:'loan.payment',normalized:loanOption.sharedPayment,native:loanOption.sharedPayment,sourceUnit:null,
        roleSpan:loanOption.label,valueSpan:loanOption.label});
    }
    const missing=[...meta.roles].filter(([key,role])=>role.required&&!bound.some(x=>x.key===key));
    if((tableHead||later)&&missing.length)return unresolved('missing_calculator_role');
    if(prepayments&&missing.length)return unresolved('loan_prepayment_requires_complete_terms');
    if(prepayments?.kind==='monthly_range'&&(e.incomplete.length||/[?¿՞؟⁇⁈⁉？]/u.test(t.slice(extent.start,extent.end))||
      !bound.some(x=>x.key===loanAnnualRate&&x.sourceUnit==='percent_per_year')||
      !bound.some(x=>x.key===loanPrincipal&&x.sourceUnit==='RUB')||
      !bound.some(x=>x.key==='loan.months'&&x.sourceUnit==='month')))
      return unresolved('monthly_prepayment_requires_explicit_fixed_rub_monthly_terms');
    const gapKey=missing[0]?.[0], loanRate=unqualifiedRates.length===1?unqualifiedRates[0]:undefined;
    const frequency=unqualifiedDepositFrequency[0],designDepositFrequency=guideDepositFrequency&&owner==='deposit'&&
      meta.variant==='registered'&&!!frequency&&unqualifiedDepositFrequency.length===1&&missing.length===1&&gapKey==='deposit.capitalization'&&
      bound.every(x=>depositKnownFrequencyFields.has(x.key)&&(
        x.key==='deposit.annualRate'?x.sourceUnit==='percent_per_year':
        x.key==='deposit.principal'?x.sourceUnit==='RUB':
        x.key==='deposit.monthlyAddition'?['RUB','money_per_month'].includes(x.sourceUnit??''):true))&&
      !e.incomplete.length&&!e.lexical.some(x=>x.quoted||x.kind==='entity'&&overlap(body,x));
    // A conflicting, partial or repeated unqualified term never falls
    // through to ordinary execution or a different persisted C06 target.
    if(frequency&&!designDepositFrequency)return unresolved('deposit_frequency_unproved');
    if(missing.length&&!designDepositFrequency&&bound.some(x=>x.normalization===abbreviatedMoneyScalePolicy))
      return unresolved('scaled_money_requires_complete_calculator');
    const disjointBudgetCommitments=observeGoalBudgetIncomeDraft&&bound.find(x=>x.key===budgetCommitments&&x.budgetDisjointCommitments);
    const designBudgetIncomeBasis=!!observeGoalBudgetIncomeDraft&&!!budgetIncomeUnknown&&!!disjointBudgetCommitments&&
      missing.length===1&&gapKey===budgetIncome&&bound.length===goalBudgetOtherFields.size&&bound.every(x=>
        goalBudgetOtherFields.has(x.key)&&!x.normalization&&
        (x.key!=='savings.annualRate'||x.sourceUnit==='percent_per_year')&&
        (x.key!==budgetExpenses&&x.key!==budgetCommitments||x.sourceUnit==='money_per_month'));
    if(observeGoalBudgetIncomeDraft&&!designBudgetIncomeBasis)return unresolved('not_one_unknown_budget_income_basis');
    const goalFamily=owner===savingsGoal||owner===goalTerm?owner:null;
    const designGoalRate=!!goalRateGap&&!!goalFamily&&loanRate?.key==='savings.annualRate'&&missing.length===1&&gapKey===loanRate.key&&
      bound.length===3&&bound.every(x=>goalRateKnown(goalFamily).includes(x.key)&&
        (x.key==='savings.months'?x.sourceUnit==='month'&&!x.normalization:x.key==='savings.monthlyAddition'?
         x.sourceUnit==='money_per_month'&&!x.normalization||x.sourceUnit==='RUB'&&x.normalization==='explicit_goal_month_cadence_from_role_label':x.sourceUnit==='RUB'&&!x.normalization));
    if(goalRateGap&&!designGoalRate)return unresolved('not_one_missing_goal_rate_period');
    const designLoanCadence=!!observeLoanRateGap&&(!segment||!!first)&&owner==='loan'&&!!loanRate&&
      missing.length===1&&gapKey===loanAnnualRate&&bound.length===loanKnown.size&&bound.every(x=>loanKnown.has(x.key));
    if(observeLoanRateGap&&!designLoanCadence)return unresolved('not_one_missing_loan_rate_cadence');
    const designLoanTerms=!!observeLoanTermsDraft&&!segment&&!newTopic&&owner==='loan'&&meta.variant==='registered'&&
      !unqualifiedRates.length&&bound.some(x=>loanTermsEssentialFields.has(x.key))&&
      missing.some(([key])=>loanTermsEssentialFields.has(key))&&
      bound.every(x=>loanTermsEssentialFields.has(x.key)||x.key==='loan.payment');
    if(observeLoanTermsDraft&&!designLoanTerms)return unresolved('not_missing_fixed_loan_terms');
    const designPrincipalRef=!!observePrincipalRef&&!!segment&&!!first&&owner==='loan'&&!!principalReference&&
      missing.length===1&&gapKey===loanPrincipal&&bound.length===loanPrincipalCompanions.size&&
      bound.every(x=>loanPrincipalCompanions.has(x.key));
    if(observePrincipalRef&&!designPrincipalRef)return unresolved('not_one_missing_loan_principal');
    const designSavingsHorizon=(((missingMode==='savings-horizon-source'||missingMode==='savings-horizon-writer')&&!segment)||
      (missingMode==='savings-horizon-branch'&&!!segment))&&!!first&&owner===savingsGoal&&
      missing.length===1&&gapKey==='savings.months'&&bound.length===savingsHorizonKnown.size&&
      bound.every(x=>savingsHorizonKnown.has(x.key)&&!x.normalization);
    // C06 v1 is still deposit-only and cannot carry the separate
    // decimal-year provenance. Savings horizon uses a distinct draft version.
    if(missing.length&&!designGoalRate&&!designDepositFrequency&&!designBudgetIncomeBasis&&!designSavingsHorizon&&!designLoanCadence&&!designPrincipalRef&&!designLoanTerms&&(missingMode!=='deposit-v1'&&missingMode!=='savings-horizon-writer'||segment||!first||owner!=='deposit'||missing.length!==1||
        !gapKey||!firstGapKeys.has(gapKey)||bound.some(x=>!firstGapDraftFields.has(x.key)||
          x.normalization===exactDecimalYearTermPolicy)))
      return unresolved('missing_calculator_role');
    const parameters=Object.fromEntries(bound.map(x=>[x.key,x.normalized]));
    const native=Object.fromEntries(bound.map(x=>[meta.roles.get(x.key)!.members[0]!.name,x.native]));
    if(prepayments){
      parameters[loanPrepaymentListKey]=prepayments.rows.map(row=>row.encoded);
      native.prepayments=prepayments.rows.map(row=>row.native);
    }
    const task={...meta.surface,...(segment&&!newTopic&&!depositIntentDraft?{id:extent.id}:{}),parameters},semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]}));
    const obligations:Obligation[]=[];
    const add=(id:string,kind:Atom['kind'],path:(string|number)[],value:JsonValue,role:string,unit:string|null,s:Span,normalization?:Atom['normalization'])=>{
      obligations.push({id:extent.id+':'+id,atom:{branch:extent.id,owner,kind,path,normalized:value,role,unit,...(normalization?{normalization}:{}),polarity:'positive',scope:'hypothetical'},start:s.start,end:s.end});
    };
    if(!depositIntentDraft)add('intent','intent',['action'],meta.surface.action,first||goalQuestion?'arithmetic_calculation':goals.has(owner)?'complete_hypothetical_goal':'complete_hypothetical_product',null,first??goalQuestion??head);
    if(loanOption){
      add('option-label','intent',['action'],meta.surface.action,loanOption.sharedPayment?'explicit_shared_loan_payment_scheme':'explicit_ordered_loan_alternative',null,loanOption.label);
      if(loanOption.comparisonIntent)add('option-comparison','intent',['action'],meta.surface.action,
        'same_turn_independent_loan_comparison',null,loanOption.comparisonIntent);
    }
    // The closed reset marker plus the complete hypothetical suffix prove
    // a separate discourse occurrence; it never becomes a Semantic field.
    if(newTopic)add('new-topic','intent',['action'],meta.surface.action,'explicit_new_task',null,newTopic.prefix);
    if(explicitOutcome)add('explicit-outcome-question','intent',['action'],meta.surface.action,'redundant_confirmed_compute_outcome',null,explicitOutcome.question);
    add('subject','subject',['subject'],meta.surface.subject,'typed_subject',null,head);
    add('operation','operation',['operation'],meta.surface.operation!,'registry_operation',null,head);
    // Premises prove the scope of the hypothetical compute intent; they
    // are not fields of a policy, provider facts or extra calculator inputs.
    if(explicitPremise&&scalarFinance)add('scenario-premise','intent',['action'],meta.surface.action,
      scalarFinance.premise==='annuity'?'explicit_fixed_monthly_annuity_model':
       scalarFinance.premise==='two_annuities'?'two_explicit_annuity_schedules':scalarFinance.premise==='no_income'?'explicit_zero_income_scenario':
       scalarFinance.premise==='rent_included'?'old_rent_already_in_stated_expenses':
       scalarFinance.premise==='one_unbounded_fee'?'one_stated_fee_without_bounds':'one_stated_fee_with_bounds',null,explicitPremise);
    for(const [role,span] of additionalPremises)add('scenario:'+role,'intent',['action'],meta.surface.action,role,null,span);
    for(const [premise,span] of premises)
      add('insurance:'+premise,'intent',['action'],meta.surface.action,'insurance_assumption:'+premise,null,span);
    for(const x of bound){
      const path=['parameters',x.key];add(x.key+':role','parameter',path,x.normalized,x.key,x.sourceUnit,x.roleSpan,x.normalization);
      add(x.key+':value','parameter',path,x.normalized,x.key,x.sourceUnit,x.valueSpan,x.normalization);
    }
    if(designDepositFrequency&&frequency){
      const role=missing[0]?.[1],member=role?.members[0],shape=member?.schema;
      if(role?.indexed||role?.members.length!==1||member?.name!=='capitalization'||shape?.role!=='deposit.capitalization'||
        shape.type!=='boolean'||typeof native.principalRubles!=='string'||
        calculatorRublesMinor(native.principalRubles)==='0'||typeof native.annualRatePercent!=='string')
        return unresolved('unregistered_deposit_frequency_target');
      calculatorRateBasisPoints(native.annualRatePercent);
      add('unqualified-capitalization','intent',['action'],meta.surface.action,
        'capitalization_frequency_unspecified',null,frequency);
      if(!verifyCalculatorSourceClaims(semantic.tasks[0]!,obligations,source,budget))return unresolved('calculator_coverage_unknown');
      const guide:RecognitionDepositFrequencyGuide=freezeRecognitionValue({frame:source.frame,frequencyMissingAt:frequency});
      depositFrequencyGuides.set(guide,Object.freeze({source,parameters:freezeRecognitionValue(parameters),
        descriptorDigest:recognitionDigest(shape),claimsDigest:recognitionDigest(obligations)}));
      return {status:'deposit_frequency_guide' as const,guide};
    }
    if(designBudgetIncomeBasis&&budgetIncomeUnknown&&disjointBudgetCommitments){
      const shape=recognitionCalculatorSlot(meta.key,meta.variant,[budgetIncome],budget)?.slot;
      if(shape?.role!==budgetIncome||shape.type!=='money'||shape.unit!=='RUB'||shape.cadence!=='month'||
        typeof native.annualRatePercent!=='string')return unresolved('unregistered_budget_income_basis_target');
      calculatorRateBasisPoints(native.annualRatePercent);
      const draft=semantic.tasks[0]!;
      if(!verifyCalculatorSourceClaims(draft,obligations,source,budget))return unresolved('calculator_coverage_unknown');
      const {start,end}=disjointBudgetCommitments.roleSpan;
      observeGoalBudgetIncomeDraft!(freezeRecognitionValue({frame:source.frame,draft,obligations,
        unknown:budgetIncomeUnknown,disjointCommitments:{start,end},descriptorDigest:recognitionDigest(shape)}));
      return unresolved('explicit_net_monthly_income_required');
    }
    if(designLoanTerms){
      // A recognized empty slot does not imply zero, a payment method, or an account.
      if(native.principalRubles==='0')return unresolved('nonpositive_loan_principal');
      if(typeof native.annualRatePercent==='string')calculatorRateBasisPoints(native.annualRatePercent);
      const draft=semantic.tasks[0]!;
      if(!verifyCalculatorSourceClaims(draft,obligations,source,budget))return unresolved('calculator_coverage_unknown');
      observeLoanTermsDraft!(freezeRecognitionValue({frame:source.frame,draft,obligations}));
      return unresolved('explicit_loan_terms_required');
    }
    if(prepayments){
      const path=['parameters',loanPrepaymentListKey];
      add(loanPrepaymentListKey+':role','parameter',path,parameters[loanPrepaymentListKey]!,loanPrepaymentListKey,null,prepayments.label);
      if(prepayments.kind==='monthly_range'){
        add(loanPrepaymentListKey+':monthly-range','parameter',path,parameters[loanPrepaymentListKey]!,
          loanPrepaymentListKey,null,prepayments.series);
      }else for(const [i,row] of prepayments.rows.entries()){
        for(const [role,span,unit] of [
          ['loan.prepayments.month',row.month,'schedule_month_index'],
          ['loan.prepayments.amount',row.amount,'RUB'],
          ['loan.prepayments.amount',row.currency,'RUB'],
          ['loan.prepayments.strategy',row.strategy,null],
        ] as const)add(role+':'+i+':'+span.start,'parameter',[...path,i,role],row.encoded[role],role,unit,span);
      }
    }
    if(designPrincipalRef&&segment&&principalReference){
      const shape=recognitionCalculatorSlot(meta.key,meta.variant,[loanPrincipal],budget)?.slot;
      if(meta.variant!=='registered'||shape?.role!==loanPrincipal||shape.type!=='money'||shape.unit!=='RUB'||
          typeof native.annualRatePercent!=='string')return unresolved('unregistered_loan_principal_reference');
      calculatorRateBasisPoints(native.annualRatePercent);
      const draft=semantic.tasks[0]!;
      if(!verifyCalculatorSourceClaims(draft,obligations,source,budget))return unresolved('calculator_coverage_unknown');
      const proof:RecognitionLoanPrincipalRefSource=freezeRecognitionValue({
        frame:source.frame,path:[loanPrincipal],unit:'RUB',draft,obligations,reference:principalReference,
      });
      principalRefSources.set(proof,{source,segment:Object.freeze({...segment})});
      observePrincipalRef!(proof);
      return unresolved('loan_principal_requires_result');
    }
    if(designGoalRate&&goalFamily&&goalRateGap&&loanRate){
      const schema=missing[0]?.[1].members[0]?.schema,draft=semantic.tasks[0]!;
      if(meta.variant!=='registered'||schema?.role!=='savings.annualRate'||schema.type!=='percentage'||schema.unit!=='percent_per_year'||schema.cadence!=='year'||
        !verifyCalculatorSourceClaims(draft,obligations,source,budget)||!recognitionHypotheticalClarificationScope(basis))return unresolved('invalid_goal_rate_target');
      const gap:GoalRateGap=freezeRecognitionValue({version:goalRateClarificationVersion,frame:source.frame,owner:goalFamily,executionKey:meta.key,variant:'registered',
        path:['savings.annualRate'],destinationUnit:'percent_per_year',descriptorDigest:recognitionDigest(schema),draft,obligations,
        rate:{...loanRate.unqualifiedRate,occurrence:'calculator:savings.annualRate',spans:{...loanRate.unqualifiedRate.spans,role:loanRate.roleSpan}}});
      goalRateGaps.set(gap,source);goalRateGap(gap);return unresolved('savings_rate_period_unproved');
    }
    if(designLoanCadence&&loanRate){
      const schema=missing[0]?.[1].members[0]?.schema;
      if(meta.variant!=='registered'||schema?.role!==loanAnnualRate||schema.type!=='percentage'||
          schema.unit!=='percent_per_year'||schema.cadence!=='year'||typeof native.principalRubles!=='string'||
          calculatorRublesMinor(native.principalRubles)==='0')return unresolved('invalid_loan_cadence_target');
      const draft=semantic.tasks[0]!;
      if(!verifyCalculatorSourceClaims(draft,obligations,source,budget))return unresolved('calculator_coverage_unknown');
      const proof:RecognitionLoanRateCadenceSourceProof=freezeRecognitionValue({
        version:loanRateCadenceClarificationVersion,frame:source.frame,owner:'loan',executionKey:meta.key,variant:'registered',
        path:[loanAnnualRate],destinationUnit:'percent_per_year',descriptorDigest:recognitionDigest(schema),draft,obligations,
        rate:{...loanRate.unqualifiedRate,occurrence:extent.id+':'+loanAnnualRate,
          spans:{...loanRate.unqualifiedRate.spans,role:loanRate.roleSpan}},
      });
      const scope=recognitionHypotheticalClarificationScope(basis);
      if(!scope)return unresolved('unavailable_loan_cadence_scope');
      if(segment)loanRateCadenceBranches.set(proof,{source,segment:Object.freeze({...segment})});
      else loanRateCadenceProofs.set(proof,{source,scope});
      observeLoanRateGap!(proof);
      return unresolved('loan_rate_cadence_unproved');
    }
    if(designSavingsHorizon){
      const schema=missing[0]?.[1].members[0]?.schema;
      if(meta.variant!=='registered'||schema?.role!=='savings.months'||schema.type!=='integer'||schema.unit!=='month'||
          schema.runtimeConstraints?.minimum!==1||schema.runtimeConstraints?.maximum!==600||
          typeof native.annualRatePercent!=='string')return unresolved('unregistered_savings_horizon_slot');
      calculatorRateBasisPoints(native.annualRatePercent);
      const draft=semantic.tasks[0]!;
      if(!verifyCalculatorSourceClaims(draft,obligations,source,budget))return unresolved('calculator_coverage_unknown');
      const proof:RecognitionSavingsHorizonSourceProof=freezeRecognitionValue({
        frame:source.frame,owner:'savings_goal',executionKey:meta.key,variant:meta.variant,
        path:['savings.months'],unit:'month',descriptorDigest:recognitionDigest(schema),draft,obligations,
      });
      if(missingMode==='savings-horizon-writer') {
        const gap:RecognitionSavingsHorizonClarification=freezeRecognitionValue({version:savingsHorizonClarificationVersion,...proof});
        savingsHorizonGaps.set(gap,source);
        return {status:'savings_horizon_pending' as const,gap};
      }
      if(segment)savingsHorizonBranches.set(proof,{source,segment:Object.freeze({...segment})});
      else savingsHorizonProofs.set(proof,source);
      return {status:'savings_horizon_source_proof' as const,proof};
    }
    if(missing.length) {
      // The registry codec already validated each observed slot. The native
      // parser's positive-principal/rate limits sit above the generic scalar
      // codec; check the same actual fields without fabricating a full input.
      if(typeof parameters['deposit.principal']!=='string'||parameters['deposit.principal']==='0')
        return unresolved('invalid_calculator_input');
      if(typeof native.annualRatePercent==='string')calculatorRateBasisPoints(native.annualRatePercent);
      const role=missing[0]![1], schema=role.members[0]?.schema;
      const key=gapKey==='deposit.annualRate'?'deposit.annualRate':'deposit.months';
      const unit=key==='deposit.annualRate'?'percent_per_year':'month';
      if(role.indexed||role.members.length!==1||!schema||schema.role!==key||schema.unit!==unit||
          schema.type!==(unit==='month'?'integer':'percentage'))return unresolved('unregistered_clarification_slot');
      const draft=semantic.tasks[0]!;
      if(!verifyCalculatorSourceClaims(draft,obligations,source,budget))return unresolved('calculator_coverage_unknown');
      const gap:RecognitionCalculatorClarification=freezeRecognitionValue({
        version:'cashneuro-recognition-scalar-gap/1', frame:source.frame,owner:'deposit',
        executionKey:meta.key,variant:'registered',path:[key],unit,descriptorDigest:recognitionDigest(schema),draft,obligations,
      });
      gaps.set(gap,source);
      return {status:'clarification_pending' as const,gap};
    }
    // Keep the existing registered full-input path and native domain bounds.
    // The branch above cannot produce an execution node or call this parser.
    if(owner===goalTerm&&parameters['savings.target']==='0')return unresolved('nonpositive_goal_term_target');
    if(owner==='credit_holiday'&&Number(parameters['loan.holidayMonths'])+Number(parameters['scenario.holidayNewTerm'])>600)
      return unresolved('credit_holiday_term_outside_domain');
    if(owner==='payoff_deadline'&&typeof native.asOf==='string'&&typeof native.through==='string'&&native.through<native.asOf)
      return unresolved('payoff_deadline_before_first_payment');
    parseCalculatorInput({kind:owner,...native});
    if(extraScope?.kind==='declared-contract-premise'){
     if(!contractGap||!contractOwner(owner)||missing.length||!verifyCalculatorSourceClaims(semantic.tasks[0]!,obligations,source,budget))return unresolved('contract_source_unproved');
     const gap=contractPremiseGap(owner,source,semantic.tasks[0]!,obligations,budget);if(gap)extraScope.capture(gap);
     return unresolved('contract_premise_not_confirmed');
    }
    if(depositIntentDraft){
      if(!(selectedIntentOwner(owner)||stagedScalar&&allowedDraftOwner(owner))||meta.variant!=='registered'||bound.some(x=>(x.key==='deposit.annualRate'||x.key==='savings.annualRate')&&x.sourceUnit!=='percent_per_year'||
         (x.key==='savings.target'||x.key==='savings.initialCapital')&&x.sourceUnit!=='RUB'||
         x.key==='savings.months'&&x.sourceUnit!=='month'||
         x.key==='savings.monthlyAddition'&&!['RUB','money_per_month'].includes(x.sourceUnit??'')||
         x.key==='deposit.principal'&&x.sourceUnit!=='RUB'||x.key==='deposit.monthlyAddition'&&
         !['RUB','money_per_month'].includes(x.sourceUnit??''))||
         !verifyCalculatorSourceClaims(semantic.tasks[0]!,obligations,source,budget))return unresolved('unproved_deposit_intent_roles');
      depositIntentDraft.capture(freezeRecognitionValue({owner,semantic,parameters,obligations}));
      return unresolved('deposit_intent_requires_interpretation');
    }
    const node:VerifiedRecognitionNode={id:extent.id,...meta.leaf,visible:true,variant:meta.variant,proof:'true',parameters,
      ...(owner==='investment_change'||owner===insuranceOwner||!!scalarFinance||prepayments||loanOption?{requestedOutputs:[recognitionResultKey]}:{})};
    return admitCalculatorSource(source,semantic,node,obligations,budget)??unresolved('calculator_coverage_unknown');
  }catch(error){
    if(error instanceof RecognitionWorkLimit)return unresolved('work_limit');
    if(error instanceof TypeError && ['CALCULATOR_INPUT_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID','ANALYZER_SEMANTIC_SCHEMA_INVALID'].includes(error.message))return unresolved('invalid_calculator_input');
    throw error;
  }
}
type LoanPair=Readonly<{proofs:readonly [Proven,Proven];axis:'terms'|'payment_scheme'|'prepayment_strategy'|'prepayment_timing'}>;
const issuedLoanPairs=new WeakMap<LoanPair,RecognitionExtractionSource>();
export function isIssuedRecognitionExplicitLoanComparison(p:LoanPair,source:RecognitionExtractionSource){
  return issuedLoanPairs.get(p)===source&&isIssuedRecognitionExtractionSource(source)&&p.proofs.every(proof=>issued.get(proof)===source);
}

/** Both fixed loans are proved independently before a shared Plan can exist.
 * Native prepayment lists compare only with the same base contract and the
 * same amounts, changing one dimension across the two counterfactuals. */
export function bindRecognitionExplicitLoanComparison(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,allowSharedSchemes=false){
  try{
    const parsed=readRecognitionLoanComparisonSource(source,budget,allowSharedSchemes);
    if(parsed.status!=='partition')return parsed;
    if(basis.checkpointHead!==null||basis.checkpointMac!==null||
       Object.keys(basis).some(k=>k.startsWith('clarification')||['cashInspectionView','loanScheduleView','depositEdit',
         'sectionChainEdit','sectionChainRestore','savingsTargetEdit','plannedObligationView'].includes(k)))
      return unresolved('loan_comparison_requires_fresh_scope');
    const [a,b]=parsed.rows.map(row=>bindCalculatorSource(source,basis,budget,row.extent,'none',
      undefined,undefined,undefined,undefined,undefined,{kind:'owned-loan-comparison'}));
    if(a?.status!=='proven'||b?.status!=='proven')return unresolved('both_explicit_loan_options_required');
    const left=a.node.parameters!,right=b.node.parameters!;
    if(left[loanPrincipal]!==right[loanPrincipal])return unresolved('loan_comparison_requires_common_principal');
    const aRows=left[loanPrepaymentListKey],bRows=right[loanPrepaymentListKey];
    let axis:LoanPair['axis']='terms';
    const shared=parsed.rows.some(row=>Object.hasOwn(row,'sharedPayment'));
    if(shared){
      if(!allowSharedSchemes||!parsed.rows.every(row=>'sharedPayment' in row)||aRows!==undefined||bRows!==undefined||left['loan.payment']===right['loan.payment']||
         [loanPrincipal,loanAnnualRate,'loan.months'].some(key=>left[key]!==right[key]))return unresolved('unproved_shared_loan_schemes');
      axis='payment_scheme';
    }else if(aRows!==undefined||bRows!==undefined){
      if(!Array.isArray(aRows)||!Array.isArray(bRows)||aRows.length!==bRows.length||
         ['loan.annualRate','loan.months','loan.payment'].some(k=>left[k]!==right[k]))return unresolved('loan_comparison_requires_common_base_terms');
      const sortRows=(rows:JsonValue[])=>[...rows].map(row=>row as JsonObject).sort((x,y)=>Number(x['loan.prepayments.month'])-Number(y['loan.prepayments.month']));
      const xa=sortRows(aRows),xb=sortRows(bRows);
      budget.tick(1+xa.length*2);
      if(xa.some((row,i)=>row['loan.prepayments.amount']!==xb[i]!['loan.prepayments.amount']))return unresolved('loan_comparison_requires_matched_explicit_prepayments');
      const timing=xa.some((row,i)=>row['loan.prepayments.month']!==xb[i]!['loan.prepayments.month']);
      const strategy=xa.some((row,i)=>row['loan.prepayments.strategy']!==xb[i]!['loan.prepayments.strategy']);
      if(timing===strategy)return unresolved('loan_comparison_axis_not_isolated');
      axis=timing?'prepayment_timing':'prepayment_strategy';
    }else if(isDeepStrictEqual(left,right))return unresolved('loan_comparison_options_identical');
    const pair:LoanPair=freezeRecognitionValue({proofs:[a,b],axis});
    issuedLoanPairs.set(pair,source);
    return {status:'comparison' as const,pair};
  }catch(error){if(error instanceof RecognitionWorkLimit)return unresolved('work_limit');throw error;}
}

/** Source-only incomplete loan branch: not C06, not an execution node,
 * and never authority to fill the missing amount or refer to chat history. */
export function proveRecognitionLoanPrincipalRefSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,segment:Segment){
  let proof:RecognitionLoanPrincipalRefSource|undefined;
  bindCalculatorSource(source,basis,budget,segment,'none',undefined,undefined,value=>{proof=value;});
  return proof;
}

export function isRecognitionLoanPrincipalRefSource(proof:RecognitionLoanPrincipalRefSource,source:RecognitionExtractionSource,segment:Segment){
  const issued=principalRefSources.get(proof);
  return issued?.source===source&&isDeepStrictEqual(issued.segment,segment)&&isIssuedRecognitionExtractionSource(source);
}

/** Private opt-in for the versioned multi-gap reader. Old /1 and /2 callers
 * never reach this branch; it cannot broaden any complete calculator path. */
export function proveRecognitionLoanTermsDraftSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  let proof:RecognitionLoanTermsDraftSource|undefined;
  bindCalculatorSource(source,basis,budget,undefined,'none',undefined,undefined,undefined,x=>{proof=x;});
  return proof;
}

/** Explicit detector for the dormant income-basis clarification. Neither
 * the unqualified minor amount nor the sparse draft is a calculator input. */
export function proveRecognitionGoalBudgetIncomeDraftSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  let proof:RecognitionGoalBudgetIncomeDraftSource|undefined;
  bindCalculatorSource(source,basis,budget,undefined,'none',undefined,undefined,undefined,undefined,undefined,
    {kind:'goal-budget-income-basis',capture:x=>{proof=x;}});
  return proof??null;
}

/** One named net monthly money statement on this exact turn. Use the same
 * role/qualifier rule as whole-source budget calculation, not a resynthesized
 * title or inferred salary type. Any additional response text is rejected. */
export function proveRecognitionGoalBudgetNetIncomeLiteral(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
  if(!isIssuedRecognitionExtractionSource(source))return null;
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>256||syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity')||
    /[?¿՞؟⁇⁈⁉？!;\r\n]/u.test(text))return null;
  try{
    budget.tick(text.length+lexical.length);
    const body=trim(text,0,text.length),stop=text[body.end-1]==='.'&&!lexical.some(x=>x.kind==='unit'&&x.end===body.end)?
      body.end-1:body.end;
    const labelStop=text.indexOf(':',body.start);
    if(labelStop<0||labelStop!==text.lastIndexOf(':')||labelStop>=stop)return null;
    const label=trim(text,body.start,labelStop),rhs=trim(text,labelStop+1,stop);
    const labels=lexical.flatMap(l=>l.kind==='parameter'&&l.key===budgetIncome&&l.start===label.start&&l.end<=label.end?
      [explicitBudgetRole(text,lexical,l,label,budget)]:[]).filter(x=>!!x?.netWitness);
    // Different dictionary aliases may denote the same maximal physical
    // label. They cannot introduce a second net qualifier or another role.
    const lead=labels[0],net=lead?.netWitness;
    if(!lead||!net||labels.some(x=>!isDeepStrictEqual(lead,x))||
      lexical.some(l=>l.kind==='enum'&&l.key==='budget.incomeBasis.gross'&&overlap(label,l)))return null;
    const native=owners.get(goalBudget)!;
    const value=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:native.key,variant:native.variant,
      path:[budgetIncome],mode:'hypothesis'},budget,rhs);
    if(value.status!=='scalar_proposal'||value.sourceUnit!=='money_per_month'||value.normalization||
       typeof value.normalizedValue!=='string'||BigInt(value.normalizedValue)<0n)return null;
    return freezeRecognitionValue({frame:source.frame,minor:value.normalizedValue,basis:'net' as const,unit:'money_per_month' as const,
      spans:{label,net,value:value.spans.value,unit:value.spans.unit}});
  }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

export const recognitionDepositIntentProjectionCandidate='calc:deposit';
export type RecognitionDepositIntentOffer=Readonly<{
 version:'cashneuro-deposit-intent-offer/1';frame:RecognitionSourceFrame;question:Span;
 kind:'deposit_ending_interpretation';
}>;
const depositIntentOffers=new WeakMap<RecognitionDepositIntentOffer,{source:RecognitionExtractionSource;draft:DepositIntentDraft}>();
const depositSourcesAlreadyOffered=new WeakSet<RecognitionExtractionSource>();
// Deliberately nondeterministic financial intent, not unknown amounts. These
// are closed outcome-question operators rather than fixtures: neither
// «результат» nor «что получится» chooses a financial metric on its own.
const depositOutcomeQuestion=/^(?:и )?(?:(?:что (?:же )?(?:получится|выйдет|будет)|како(?:й|в) (?:же )?(?:(?:будет|получится|выйдет) )?(?:итог|результат)|како(?:й|в) (?:итог|результат) (?:будет|получится|выйдет)))(?: (?:к концу срока|в конце срока|по окончании срока|в итоге|в результате))?\?$/u;

/** Source-only offer. Never issues an executable node before a registered
 * model interpretation, never cuts/replaces the original model input. */
// No catalogue name or ID is projected. Only a fixed public financial word
// may survive the preliminary veto; below the complete typed label/known
// premise must independently account for its exact span.
function publicFinanceHomonym(source:RecognitionExtractionSource,e:Lex,budget:RecognitionWorkBudget){
 const word=labelFold(source.evidence.text.slice(e.start,e.end));
 return word==='зарплата'?isRecognitionCatalogFlowCategory(source,e,budget,'income'):
   /^(?:комисси[яиюй]|проценты|аренда)$/u.test(word)&&isRecognitionCatalogExpenseLabel(source,e,budget);
}
function readStatedOutcomeExtent(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,purpose?:IntentPurpose|'explicit_native_outcome',segment?:RecognitionIndependentSegment){
 if(segment&&!isIssuedRecognitionIndependentSegment(segment,source)||!isIssuedRecognitionExtractionSource(source)||depositSourcesAlreadyOffered.has(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    ['checkpointHead','checkpointMac'].some(k=>basis[k]!==null)||
    Object.keys(basis).some(k=>k.startsWith('clarification')||['cashInspectionView','loanScheduleView','depositEdit','plannedObligationView'].includes(k)))return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>2000||syntax.length&&purpose!=='private_native_pair'||incomplete.length||/[\p{Cc}\p{Cf}]/u.test(text))return null;
 try{
  budget.tick(text.length+lexical.length);
  const extent=trim(text,segment?.start??0,segment?.end??text.length);
  if(purpose==='private_native_pair'&&(!segment||!readRecognitionIndependentExtent(source,segment,budget)||syntax.some(x=>overlap(extent,x))))return null;
  // An unrelated proved native clause can mention an actual catalogue homonym.
  // Never send that clause. Every interpreted extent independently prohibits private names;
  // when both are interpreted, this accounts for the complete original on the wire.
  if(lexical.some(x=>(!segment||overlap(extent,x))&&(x.quoted||x.kind==='entity'&&!(((purpose==='declared_finance_pair'||purpose==='alternative_finance_pair'||purpose==='private_native_pair')&&segment||(purpose==='declared_finance_single'||purpose==='alternative_finance_single'||purpose==='explicit_native_outcome')&&!segment)&&publicFinanceHomonym(source,x,budget)))))return null;
  const candidates=[...text.slice(extent.start,extent.end).matchAll(/[.;][ \u00a0\u202f]+/gu)].flatMap(m=>{
   const mark=extent.start+m.index!,question={start:mark+m[0].length,end:extent.end};
   if(!depositOutcomeQuestion.test(labelFold(text.slice(question.start,question.end))))return [];
   // If a dotted unit owns the stop, include it in the source field; this
   // remains one raw utterance with exactly one question and no other task.
   const end=mark+Number(text[mark]==='.'&&lexical.some(x=>x.kind==='unit'&&x.end===mark+1));
   return [{extent:trim(text,extent.start,end),question}];
  });
  // A standalone question may also introduce its stated premises. Unlike
  // a trailing «и …?», a leading conjunction would imply omitted context.
  // Partition the same source, not a rewritten substring: the sole prefix
  // question and the complete named product must exhaust the original.
  const opening=/\?[ \u00a0\u202f]+/u.exec(text.slice(extent.start,extent.end));
  if(opening){
   const start=extent.start+opening.index,question={start:extent.start,end:start+1};
   const opener=labelFold(text.slice(question.start,question.end));
   const premises={start:start+opening[0].length,end:extent.end};
   if(premises.start<premises.end&&!opener.startsWith('и ')&&depositOutcomeQuestion.test(opener))
    candidates.push({extent:premises,question});
  }
  if(candidates.length!==1)return null;
  const pick=candidates[0]!;
  // The financial premise must be stated, not asked about. The ordinary
  // standalone calculator can strip terminal punctuation, but in this
  // separated extent that would silently resolve a pending term for the user.
  if(/[?¿՞؟⁇⁈⁉？]/u.test(text.slice(pick.extent.start,pick.extent.end)))return null;
  return pick;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
function statedHypothesisPremises(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,purpose?:IntentPurpose,segment?:RecognitionIndependentSegment){
 const pick=readStatedOutcomeExtent(source,basis,budget,purpose,segment);if(!pick)return null;
 try{
  let draft:DepositIntentDraft|undefined;
  bindCalculatorSource(source,basis,budget,{...pick.extent,id:'calculator'},'none',undefined,undefined,undefined,undefined,
    {...(purpose?{purpose}:{}),...(purpose==='registered_scalar_pair'||purpose==='declared_finance_pair'||purpose==='alternative_finance_pair'||purpose==='private_native_pair'?{parent:segment}:{}),capture:value=>{draft=value;}});
  return draft?{draft,question:pick.question}:null;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
/** Deterministic-first, but strictly the redundant outcome request of one
 * already explicit, closed, native calculation. This does not decide which
 * metric an otherwise ambiguous intent referred to, transfer values between
 * tasks or assume that a missing rate, date or source should be calculated. */
function bindExplicitNativeOutcome(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
   Object.keys(basis).some(k=>['sectionChainEdit','sectionChainRestore','savingsTargetEdit','protectedLedgerView','protectedComparisonFreshTopic'].includes(k)))return null;
 const pick=readStatedOutcomeExtent(source,basis,budget,'explicit_native_outcome');if(!pick)return null;
 // A neutral "what's the result?" adds no new time or metric condition.
 // A question explicitly imposing a deadline or end-of-term output remains
 // subject to its own type-specific interpreter/clarification.
 if(/(?:к концу срока|в конце срока|по окончании срока)\?$/u.test(labelFold(source.evidence.text.slice(pick.question.start,pick.question.end))))return null;
 const scope=Object.freeze({extent:Object.freeze({...pick.extent,id:'calculator'}),question:Object.freeze({...pick.question})});
 explicitNativeOutcomes.set(scope,source);
 try{
  const result=bindCalculatorSource(source,basis,budget,scope.extent,'none',undefined,undefined,undefined,undefined,undefined,{kind:'explicit-native-outcome',scope});
  return result.status==='proven'?result:null;
 }finally{explicitNativeOutcomes.delete(scope);}
}
export function proveRecognitionDepositIntentOffer(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  const pick=statedHypothesisPremises(source,basis,budget);if(!pick)return null;
  const {draft}=pick;
  const offer:RecognitionDepositIntentOffer=freezeRecognitionValue({version:'cashneuro-deposit-intent-offer/1',frame:source.frame,
    question:pick.question,kind:'deposit_ending_interpretation'});
  depositIntentOffers.set(offer,{source,draft});
  depositSourcesAlreadyOffered.add(source);
  return offer;
}

export const isLiveRecognitionDepositIntentOffer=(offer:RecognitionDepositIntentOffer,source:RecognitionExtractionSource)=>
 depositIntentOffers.get(offer)?.source===source&&isIssuedRecognitionExtractionSource(source);

/** Verify and consume the sole offered interpretation against its retained,
 * independently decoded deposit fields. Registry partition, exact candidate
 * signature, no extra task/conditions/output controls, and original literal
 * roles are all checked. This method never treats model output as money. */
export function admitRecognitionDepositIntentCandidate(offer:RecognitionDepositIntentOffer,decoded:RecognitionQuotedReply,
 projection:RecognitionProjection,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const original=depositIntentOffers.get(offer);
 if(!original||original.source!==source||!isIssuedRecognitionExtractionSource(source)||
    offer.frame.basisDigest!==recognitionDigest(basis)||!isRecognitionQuotedReply(decoded,projection,source.frame))return null;
 depositIntentOffers.delete(offer);
 try{
  return admitStatedCandidate(original.draft,offer.question,decoded,projection,source,budget,'interpreted_same_deposit_ending');
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

// Used for both a singleton and one independently sealed occurrence of a pair.
function sourceOwnsAllStatedTerms(draft:DepositIntentDraft,terms:JsonObject,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
  const parameters=draft.parameters;
  if(!exactKeys(terms,Object.keys(parameters)))return false;
  for(const key of Object.keys(parameters)){
   budget.tick();
   const value=terms[key],literal=draft.obligations.find(o=>o.id==='calculator:'+key+':value');
   if(!literal||(!isDeepStrictEqual(value,parameters[key])&&value!==source.evidence.text.slice(literal.start,literal.end)))return false;
  }
  return true;
}
/** Qualified against exactly one independently decoded registry variant, one utterance and no private history. */
function admitStatedCandidate(draft:DepositIntentDraft,question:Span,decoded:RecognitionQuotedReply,projection:RecognitionProjection,
 source:RecognitionExtractionSource,budget:RecognitionWorkBudget,intentRole:string){
 try{
  verifyRecognitionProjection(projection,{...source.frame,contextDigest:recognitionDigest([])});
  const owner=draft.owner,meta=owners.get(owner)!;
  const family=recognitionFamilyForOwner(owner);
  if(!isDeepStrictEqual(projection.leafCandidates,['calc:'+owner])||
     !isDeepStrictEqual(projection.allowedCases,family?{['calc:'+family.signature.operation]:[owner]}:{})||
     !family&&!isDeepStrictEqual(meta.leaf,meta.surface))return null;
  const row=decoded.rows[0],wire=decoded.frame.tasks[0];
  if(Object.keys(decoded.frame).length!==1||decoded.frame.tasks.length!==1||decoded.rows.length!==1||
     decoded.blocked.length||decoded.candidateTasks.length!==1||!isDeepStrictEqual(decoded.candidateTasks[0],row?.task)||
     !row||(family?row.status!=='candidate'||row.owner!==owner:row.status!=='leaf')||!wire||
     (wire.id!==undefined&&wire.id!=='calculator')||row.id!==(wire.id??'@0')||
     wire.action!==meta.surface.action||wire.subject!==meta.surface.subject||wire.operation!==meta.surface.operation||
     !exactKeys(wire,[...(wire.id===undefined?[]:['id']),'action','subject','operation','parameters'])||
     !jsonRecord(wire.parameters)||!isDeepStrictEqual(row.task,{...wire,...meta.leaf}))return null;
  const parameters=draft.parameters;
  if(!sourceOwnsAllStatedTerms(draft,wire.parameters,source,budget))return null;
  // Physical money inputs are proved independently. The selected speech act
  // remains an interpretation and may not acquire deterministic ancestry.
  const node:VerifiedRecognitionNode={id:'calculator',...meta.leaf,visible:true,variant:meta.variant,proof:'model_only',parameters,
    requestedOutputs:[recognitionResultKey]};
  return admitCalculatorSource(source,draft.semantic,node,[...draft.obligations,{id:'calculator:interpreted_ending',
    ...question,atom:{branch:'calculator',owner,kind:'intent',path:['action'],normalized:'compute',
      role:intentRole,unit:null,polarity:'positive',scope:'hypothetical'}}],budget);
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

/** A separate nominal authority from the old deposit-only rehearsal and from the public glossary.
 * Issuing an offer does not authorize dispatch; admission does not authorize cost or publication. */
import {singleProfileForPolicy,type StatedSinglePolicy,type StatedSingleVersion} from './analyzer-recognition-stated-profiles.ts';
type ProvedStatedIntent=Readonly<{version:StatedSingleVersion;frame:RecognitionSourceFrame;owner:IntentOwner;candidate:string}>;
type UnselectedStatedIntent=Readonly<{version:'cashneuro-fresh-proposal/1'|'cashneuro-fresh-proposal/2'|'cashneuro-fresh-minimized/1';frame:RecognitionSourceFrame;owner:null;candidate:null}>;
export type StatedCalculatorIntent=ProvedStatedIntent|UnselectedStatedIntent;
const minimizedOffers=new WeakMap<StatedCalculatorIntent,MinimizedPacket>();
export function minimizedOfferedPacket(o:StatedCalculatorIntent,s:RecognitionExtractionSource){const p=minimizedOffers.get(o);return p&&isMinimizedPacket(p,s)?p:null;}
const minimizedBound=new WeakMap<StatedCalculatorIntent,Proven>();
const proposalOffers=new WeakMap<UnselectedStatedIntent,RecognitionExtractionSource>();
const registryOffers=new WeakMap<UnselectedStatedIntent,RegistrySelection>();
export function unselectedProposalSelection(o:StatedCalculatorIntent,s:RecognitionExtractionSource){
 if(o.owner!==null||proposalOffers.get(o)!==s||!isIssuedRecognitionExtractionSource(s))return null;
 return o.version==='cashneuro-fresh-minimized/1'||o.version==='cashneuro-fresh-proposal/2'?registryOffers.get(o)??null:{owners:proposalOwners,candidates:proposalCandidates,bound:proposalResponseBound,policyDigest:null};
}
const statedOffers=new WeakMap<StatedCalculatorIntent,{source:RecognitionExtractionSource;draft:DepositIntentDraft;question:Span}>();
export function offerStatedCalculatorIntent(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,grant?:boolean|Exclude<StatedSinglePolicy,'synthetic_proposal'|'synthetic_registry_proposal'|'operator_minimized'>):ProvedStatedIntent|null;
export function offerStatedCalculatorIntent(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,grant:StatedSinglePolicy|boolean):StatedCalculatorIntent|null;
export function offerStatedCalculatorIntent(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,grant:boolean|StatedSinglePolicy=false){
 const policy=typeof grant==='boolean'?grant?'declared_finance':'original':grant,profile=singleProfileForPolicy(policy);if(!profile)return null;
 if(basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis))return null;
 // Preserve original source offer exactly; the new singleton must not send
 // a deterministic query or an unproved split to a paid interpreter.
 if(policy!=='original'&&bindRecognitionCalculatorQuery(source,basis,budget).status!=='unresolved')return null;
 if(policy==='operator_minimized'){
  const p=minimizeStatedSource(source,basis,budget);if(!p)return null;
  const selection=registryProposalSelection(source,basis,budget);if(!selection)return null;
  const offer:UnselectedStatedIntent=freezeRecognitionValue({version:'cashneuro-fresh-minimized/1',frame:source.frame,owner:null,candidate:null});
  registryOffers.set(offer,selection);proposalOffers.set(offer,source);minimizedOffers.set(offer,p);return offer;
 }
 if(policy==='synthetic_proposal'||policy==='synthetic_registry_proposal'){
  const selection=policy==='synthetic_registry_proposal'?registryProposalSelection(source,basis,budget):null;
  if((policy==='synthetic_registry_proposal'?!selection:!isSyntheticProposalSource(source,basis))||proveGoalNetIncomeGap(source,basis,budget,true)||proveGoalRateGap(source,basis,budget)||
     bindRecognitionCalculatorWithSavingsHorizon(source,basis,budget,true).status!=='unresolved')return null;
  const offer:UnselectedStatedIntent=freezeRecognitionValue({version:selection?'cashneuro-fresh-proposal/2':'cashneuro-fresh-proposal/1',frame:source.frame,owner:null,candidate:null});
  if(selection)registryOffers.set(offer,selection);proposalOffers.set(offer,source);return offer;
 }
 const proof=statedHypothesisPremises(source,basis,budget,policy==='alternative_finance'?'alternative_finance_single':policy==='declared_finance'?'declared_finance_single':'stated_hypothesis');if(!proof)return null;
 const {owner}=proof.draft;
 const offer:StatedCalculatorIntent=freezeRecognitionValue({version:profile.intentVersion,frame:source.frame,owner,candidate:'calc:'+owner});
 statedOffers.set(offer,{source,...proof});depositSourcesAlreadyOffered.add(source);return offer;
}
/** An independent extent only; no singleton quotation/dispatch or C10 is
 * authorized by this source-only handle. A bare {start,end} is not a slice. */
export type StatedIntentExtent=Readonly<{id:string;owner:IntentOwner;candidate:string;frame:RecognitionSourceFrame}>;
const statedExtents=new WeakMap<StatedIntentExtent,{source:RecognitionExtractionSource;segment:RecognitionIndependentSegment;draft:DepositIntentDraft;question:Span}>();
export function proveStatedIntentExtent(source:RecognitionExtractionSource,basis:JsonObject,segment:RecognitionIndependentSegment,budget:RecognitionWorkBudget,registered:boolean|'declared_finance'|'alternative_finance'|'private_native'=false){
 if(!isIssuedRecognitionIndependentSegment(segment,source)||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis))return null;
 const p=statedHypothesisPremises(source,basis,budget,registered==='private_native'?'private_native_pair':registered==='alternative_finance'?'alternative_finance_pair':registered==='declared_finance'?'declared_finance_pair':registered?'registered_scalar_pair':'stated_hypothesis',segment);if(!p)return null;
 const handle:StatedIntentExtent=freezeRecognitionValue({id:segment.id,owner:p.draft.owner,candidate:'calc:'+p.draft.owner,frame:source.frame});
 statedExtents.set(handle,{source,segment,...p});return handle;
}
// A synthetic upper bound may be budgeted for the normalized compact reply.
 // No numeric source data from this private reconstruction is sent to C07.
export function statedExtentCanonicalRow(handle:StatedIntentExtent,source:RecognitionExtractionSource,seg:RecognitionIndependentSegment){
 const d=statedExtents.get(handle);if(!d||d.source!==source||d.segment!==seg||!isIssuedRecognitionIndependentSegment(seg,source))return null;
 return {...d.draft.semantic.tasks[0],id:seg.id};
}
export function readStatedExtentScope(handle:StatedIntentExtent,source:RecognitionExtractionSource,seg:RecognitionIndependentSegment){
 const d=statedExtents.get(handle);
 if(d?.source!==source||d.segment!==seg||!isIssuedRecognitionIndependentSegment(seg,source))return null;
 return [...d.draft.obligations.map(o=>({occurrence:seg.id+':'+o.id,start:o.start,end:o.end,owners:[seg.id]})),
  {occurrence:seg.id+':speech-act',...d.question,owners:[seg.id]}];
}
/** Complete selected row from one authentic checked quote, not an arbitrary
 * sourceCase callback, deserialized marker, model figure, or singleton ticket. */
export function bindCheckedStatedExtentRow(token:CheckedStatedExtentRow,handle:StatedIntentExtent,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const d=statedExtents.get(handle),row=readCheckedStatedExtentRow(token,source,handle);
 if(!d||!row||d.source!==source||!isIssuedRecognitionIndependentSegment(d.segment,source)||!readStatedExtentScope(handle,source,d.segment))return null;
 const {wire,selected}=row,{owner,parameters}=d.draft,meta=owners.get(owner)!,family=recognitionFamilyForOwner(owner),id=handle.id;
 if(family?(selected.status!=='candidate'||selected.owner!==owner):selected.status!=='leaf'||!isDeepStrictEqual(meta.leaf,meta.surface))return null;
 if(wire.action!==meta.surface.action||wire.subject!==meta.surface.subject||wire.operation!==meta.surface.operation||
  !exactKeys(wire,[...(wire.id===undefined?[]:['id']),'action','subject','operation','parameters'])||wire.id!==undefined&&wire.id!==id||
  !jsonRecord(wire.parameters)||!isDeepStrictEqual(selected.task,{...wire,...meta.leaf})||!sourceOwnsAllStatedTerms(d.draft,wire.parameters,source,budget))return null;
 const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...d.draft.semantic.tasks[0],id}]}));
 const obligations=d.draft.obligations.map(o=>({...o,id:id+':'+o.id,atom:{...o.atom,branch:id}}));
 const node:VerifiedRecognitionNode={id,...meta.leaf,visible:true,variant:meta.variant,proof:'model_only',parameters,requestedOutputs:[recognitionResultKey]};
 return admitCalculatorSource(source,semantic,node,[...obligations,{id:id+':interpreted-stated-intent',...d.question,
  atom:{branch:id,owner,kind:'intent',path:['action'],normalized:'compute',role:'interpreted_independent_hypothetical_outcome',unit:null,polarity:'positive',scope:'hypothetical'}}],budget);
}
export const statedIntentBelongsTo=(o:StatedCalculatorIntent,s:RecognitionExtractionSource)=>
 (o.owner===null?proposalOffers.get(o)===s:statedOffers.get(o)?.source===s)&&isIssuedRecognitionExtractionSource(s);
export function statedIntentCanonicalRow(o:StatedCalculatorIntent,s:RecognitionExtractionSource){
 const d=statedOffers.get(o);return d&&o.version!=='cashneuro-stated-calculator-intent/1'&&statedIntentBelongsTo(o,s)?{...d.draft.semantic.tasks[0],id:'calculator'}:null;
}
export const statedIntentSurface=(o:StatedCalculatorIntent,s:RecognitionExtractionSource)=>o.owner!==null&&statedIntentBelongsTo(o,s)?owners.get(o.owner)!.surface:null;
export function admitStatedCalculatorIntent(offer:StatedCalculatorIntent,decoded:RecognitionQuotedReply,projection:RecognitionProjection,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(offer.version==='cashneuro-fresh-minimized/1'){
  const p=minimizedBound.get(offer);minimizedBound.delete(offer);
  if(!p||!minimizedOfferedPacket(offer,source)||!isRecognitionQuotedReply(decoded,projection,source.frame)||decoded.blocked.length||
   decoded.rows.length!==1||decoded.frame.tasks.length!==1||!isDeepStrictEqual(decoded.frame.tasks[0],p.expectedTask)||
   !isDeepStrictEqual(decoded.candidateTasks,[{...p.expectedTask,...owners.get(p.node.operation!)!.leaf}])||!verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget))return null;
  return admitCalculatorSource(source,p.semantic,{...p.node,proof:'model_only'},p.obligations,budget);
 }
 if(offer.owner===null){
  const selection=unselectedProposalSelection(offer,source),v2=offer.version==='cashneuro-fresh-proposal/2';
  if(!selection||(v2?!isDeepStrictEqual(selection,registryProposalSelection(source,basis,budget)):!isSyntheticProposalSource(source,basis))||
   !isRecognitionQuotedReply(decoded,projection,source.frame))return null;
  proposalOffers.delete(offer);registryOffers.delete(offer);
  try{
   verifyRecognitionProjection(projection,{...source.frame,contextDigest:recognitionDigest([])});
   const row=decoded.rows[0],wire=decoded.frame.tasks[0];
   if(!isDeepStrictEqual(projection.leafCandidates,selection.candidates)||!wire||!row||decoded.blocked.length||decoded.rows.length!==1||
    decoded.frame.tasks.length!==1||Object.keys(decoded.frame).length!==1||decoded.candidateTasks.length!==1||
    !isDeepStrictEqual(row.task,decoded.candidateTasks[0])||wire.id!==undefined&&wire.id!=='calculator'||row.id!==(wire.id??'@0')||
    !exactKeys(wire,[...(wire.id===undefined?[]:['id']),'action','subject','operation','parameters'])||!jsonRecord(wire.parameters))return null;
   const candidate=selection.owners.filter(k=>{const m=owners.get(k)!;return wire.action===m.surface.action&&wire.subject===m.surface.subject&&
    wire.operation===m.surface.operation&&(recognitionFamilyForOwner(k)?row.status==='candidate'&&row.owner===k:row.status==='leaf');});
   if(candidate.length!==1||!candidate[0])return null;const owner=candidate[0],m=owners.get(owner)!;
   const scope=v2&&proposalRegistryOwner(owner)?{kind:'registry-proposed-owner' as const,owner}:!v2&&proposalOwner(owner)?{kind:'proposed-owner' as const,owner}:null;
   if(!scope)return null;
   const p=bindCalculatorSource(source,basis,budget,undefined,'none',undefined,undefined,undefined,undefined,undefined,scope);
   if(p.status!=='proven'||p.node.operation!==owner||!p.node.parameters||!isDeepStrictEqual(p.node.parameters,wire.parameters)||
      !isDeepStrictEqual(row.task,{...wire,...m.leaf})||!verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget))return null;
   return admitCalculatorSource(source,p.semantic,{...p.node,proof:'model_only'},p.obligations,budget);
  }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
 }
 const entry=statedOffers.get(offer);
 if(!entry||entry.source!==source||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  !isRecognitionQuotedReply(decoded,projection,source.frame))return null;
 statedOffers.delete(offer);
 return admitStatedCandidate(entry.draft,entry.question,decoded,projection,source,budget,'interpreted_stated_hypothetical_outcome');
}


export type RecognitionSelectedLoanResult=Readonly<Omit<Proven,'mode'>&{
  mode:'loan_result'; output:RecognitionLoanScalarSpec;
}>;
type LoanResultGuide=Readonly<{status:'guide'; reason:'unspecified'|'schedule'|'varying_payment';frame:RecognitionSourceFrame}>;
const loanResultProofs=new WeakMap<RecognitionSelectedLoanResult|LoanResultGuide,Readonly<{
  source:RecognitionExtractionSource;scope:RecognitionLoanResultScope;terms:Proven;
}>>();

export function bindRecognitionLoanResultQuery(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  const scope=proveRecognitionLoanResultScope(source,basis,budget);
  if(!scope)return null;
  const terms=bindCalculatorSource(source,basis,budget,scope.terms,'none',undefined,undefined,undefined,undefined,undefined,
    {kind:'loan-result',scope});
  if(terms.status!=='proven'||terms.node.operation!=='loan'||terms.node.variant!=='registered')return null;
  const {selection}=scope;
  let proof:RecognitionSelectedLoanResult|LoanResultGuide;
  if(selection.kind==='scalar'&&
    (selection.descriptor.role!=='monthly_payment'||terms.node.parameters?.['loan.payment']==='annuity')){
    proof=freezeRecognitionValue({...terms,mode:'loan_result' as const,output:selection.descriptor,
      node:{...terms.node,requestedOutputs:[selection.descriptor.output]}});
  }else proof=freezeRecognitionValue({status:'guide',reason:selection.kind==='scalar'?'varying_payment':selection.kind,frame:scope.frame});
  loanResultProofs.set(proof,{source,scope,terms});
  return proof;
}

export function isIssuedRecognitionLoanResult(proof:RecognitionSelectedLoanResult|LoanResultGuide,source:RecognitionExtractionSource){
  const owned=loanResultProofs.get(proof);
  return !!owned&&owned.source===source&&issued.get(owned.terms)===source&&isIssuedRecognitionLoanResultScope(owned.scope,source);
}

export function recognitionLoanResultGuideText(guide:LoanResultGuide){
  return guide.reason==='varying_payment'?
    'При дифференцированных платежах сумма меняется от месяца к месяцу. Укажите, что показать: проценты за весь срок, общую сумму выплат или график. Для суммы повторите условия вместе с выбранным показателем.':
    guide.reason==='schedule'?
    'График и сумма выплат не одно и то же. Сначала запросите расчёт кредита по указанным условиям, затем отдельно напишите «Покажи график платежей и процентов».':
    'Что нужно рассчитать: ежемесячный платёж, проценты за весь срок или общую сумму выплат? Повторите условия и укажите один показатель, например «Сколько всего выплатить?».';
}

/** Existing complete-user-query API remains unchanged for all callers.
 * The HTTP C06 coordinator will choose the broader result only for a whole
 * source, never for a segment or relationship. */
/** A separate native proof path, used only in the newest pair authority.
 * Do not change older independent scopes or standalone offers. These
 * calculators own all manual values and optional authored quoted labels
 * locally; the caller will never include their source in C07. */
export function bindRecognitionPrivateNativeSegment(source:RecognitionExtractionSource,basis:JsonObject,segment:RecognitionIndependentSegment,budget:RecognitionWorkBudget){
 const extent=readRecognitionIndependentExtent(source,segment,budget);
 if(!isIssuedRecognitionIndependentSegment(segment,source)||!extent||
   basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash||
   basis.checkpointHead!==null||basis.checkpointMac!==null||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
   source.frame.basisDigest!==recognitionDigest(basis)||Object.keys(basis).some(k=>k.startsWith('clarification')||
     ['cashInspectionView','loanScheduleView','depositEdit','sectionChainEdit','sectionChainRestore','savingsTargetEdit','plannedObligationView'].includes(k)))return null;
 const ops=extent.lexical.filter(l=>{budget.tick();return l.kind==='operation'&&!l.quoted;}).map(l=>l.key);
 const timed=ops.includes('bonus_goal')?proveRecognitionBonusGoalSource(source,basis,budget,segment):null;
 if(timed)return admitCalculatorSource(source,timed.semantic,timed.node,timed.obligations,budget);
 const p=(extent.syntax.length?proveRecognitionNamedFormula(source,budget,segment):null)??
   (extent.syntax.length||ops.some(k=>k==='income_allocation'||k==='salary_allocation'||k==='priority_allocation')?
      proveRecognitionAllocationSource(source,budget,segment):null);
 if(!p)return null;
 const {leaf,surface,variant}=owners.get(p.owner)!;
 const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id:segment.id,...surface,parameters:p.parameters}]}));
 return admitCalculatorSource(source,semantic,{id:segment.id,...leaf,visible:true,variant,proof:'true',parameters:p.parameters,
  requestedOutputs:[recognitionResultKey]},p.obligations,budget);
}

// All whole-source C04 entry points use the identical deterministic fallback
// when their own closed grammar misses. An issued C06 gap retains precedence;
// neither a partial input nor a segmented/historical request can use this.
function retryExplicitNativeOutcome(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,status:ReturnType<typeof bindCalculatorSource>['status'],segment?:Segment){
 if(segment||status!=='unresolved'||!isIssuedRecognitionExtractionSource(source)||!source.evidence.text.includes('?')||
   !source.evidence.lexical.some(x=>x.kind==='action'&&x.key==='compute'&&!x.quoted&&explicitArithmetic(fold(source.evidence.text.slice(x.start,x.end)))))return null;
 return bindExplicitNativeOutcome(source,basis,budget);
}
export function bindRecognitionCalculatorQuery(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,segment?:Segment) {
  const bound=bindCalculatorSource(source,basis,budget,segment);
  const native=retryExplicitNativeOutcome(source,basis,budget,bound.status,segment);if(native)return native;
  return bound.status==='deposit_frequency_guide'||bound.status==='clarification_pending'||bound.status==='savings_horizon_source_proof'||bound.status==='savings_horizon_pending'?
    unresolved('missing_calculator_role'):bound;
}
/** Isolated fresh-task proof. The C04 caller can opt in, but this adapter
 * has no prior context and does not change routing or clear a chat. */
export function bindRecognitionCalculatorNewTopic(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,offered?:RecognitionNewTopic){
 if(basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined||basis.cashInspectionView!==undefined||basis.loanScheduleView!==undefined)
  return unresolved('active_calculator_context');
 const topic=offered??bindRecognitionNewTopic(source,budget);
 if(!topic||!isIssuedRecognitionNewTopic(topic,source))return unresolved('unproved_new_topic');
 const result=bindCalculatorSource(source,basis,budget,{...topic.body,id:'calculator'},'none',undefined,topic);
 return result.status==='proven'?result:unresolved('unproved_new_topic_calculator');
}
/** This helper can prove only the new source, not authorize focus changes.
 * C10 must authenticate the previous question and its exact owner before /2. */
export function bindRecognitionFreshAfterClarification(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(basis.clarificationFreshCalculator===clarificationFreshCalculatorVersion)return bindRecognitionCalculatorNewTopic(source,basis,budget);
 if(basis.clarificationFreshCalculator!==clarificationCrossCalculatorVersion||!isClarificationCalculatorOwner(basis.clarificationFreshCalculatorFromOwner)||
  basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined)return unresolved('invalid_fresh_calculator_scope');
 const proof=bindRecognitionCalculatorQuery(source,basis,budget);
 return proof.status==='proven'&&proof.node.operation!==basis.clarificationFreshCalculatorFromOwner?proof:unresolved('unproved_independent_calculator_family');
}
const depositFrequencyScope=Object.freeze({kind:'deposit-frequency-guide' as const});
export function bindRecognitionCalculatorOrClarification(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,allowPlanlessDepositFrequencyGuide=false) {
  const bound=bindCalculatorSource(source,basis,budget,undefined,'deposit-v1',undefined,undefined,undefined,undefined,undefined,
    allowPlanlessDepositFrequencyGuide?depositFrequencyScope:undefined);
  const native=retryExplicitNativeOutcome(source,basis,budget,bound.status);if(native)return native;
  return bound.status==='savings_horizon_source_proof'||bound.status==='savings_horizon_pending'?unresolved('missing_calculator_role'):bound;
}

/** Separate opt-in writer entry point. Complete terms and genuine C06 gaps
 * retain the existing pass; only the shared, bounded native outcome fallback
 * may recheck an otherwise unresolved complete command. Never calls a model. */
export function bindRecognitionCalculatorWithSavingsHorizon(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,allowPlanlessDepositFrequencyGuide=false){
  const bound=bindCalculatorSource(source,basis,budget,undefined,'savings-horizon-writer',undefined,undefined,undefined,undefined,undefined,
    allowPlanlessDepositFrequencyGuide?depositFrequencyScope:undefined);
  const native=retryExplicitNativeOutcome(source,basis,budget,bound.status);if(native)return native;
  return bound.status==='savings_horizon_source_proof'?unresolved('missing_calculator_role'):bound;
}

export function isIssuedRecognitionPendingCalculatorClarification(gap:RecognitionPendingCalculatorClarification,source:RecognitionExtractionSource){
  if(gap.version===loanRateCadenceClarificationVersion)return isRecognitionLoanRateCadenceSourceProof(gap,source);
  if(gap.version===goalRateClarificationVersion)return goalRateGaps.get(gap)===source&&isIssuedRecognitionExtractionSource(source);
  if((gap.version===goalNetIncomeClarificationVersion||gap.version===spendableIncomeClarificationVersion||gap.version===financialPremiseClarificationVersion))return netGaps.get(gap)===source&&isIssuedRecognitionExtractionSource(source);
  return gap.version===savingsHorizonClarificationVersion?savingsHorizonGaps.get(gap)===source&&isIssuedRecognitionExtractionSource(source):
    isIssuedRecognitionCalculatorClarification(gap,source);
}

export function proveRecognitionSavingsHorizonSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget) {
  const result=bindCalculatorSource(source,basis,budget,undefined,'savings-horizon-source');
  return result.status==='savings_horizon_source_proof'?result:unresolved('not_one_missing_savings_horizon');
}

export function isRecognitionSavingsHorizonSourceProof(proof:RecognitionSavingsHorizonSourceProof,source:RecognitionExtractionSource){
  return savingsHorizonProofs.get(proof)===source&&isIssuedRecognitionExtractionSource(source);
}

/** Supplies only a typed blocked occurrence inside an independently proved
 * branch partition; it is deliberately not a whole-source C06 receipt. */
export function proveRecognitionSavingsHorizonBranchSource(source:RecognitionExtractionSource,basis:JsonObject,
  budget:RecognitionWorkBudget,segment:Segment){
  const result=bindCalculatorSource(source,basis,budget,segment,'savings-horizon-branch');
  return result.status==='savings_horizon_source_proof'?result:unresolved('not_one_missing_savings_horizon');
}

export function isRecognitionSavingsHorizonBranchSourceProof(proof:RecognitionSavingsHorizonSourceProof,
  source:RecognitionExtractionSource,segment:Segment){
  const issued=savingsHorizonBranches.get(proof);
  return issued?.source===source&&isDeepStrictEqual(issued.segment,segment)&&isIssuedRecognitionExtractionSource(source);
}

/** A labeled exact reply literal for one registered slot. This does not
 * consume a pending question, reuse its basis, or authorize compiling even
 * if a caller has an in-process source proof for another request. */
export function proveRecognitionSavingsHorizonLiteral(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
      basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash||
      !recognitionHasUnfilteredLedgerScope(basis))return unresolved('unavailable_savings_horizon_source');
  const goal=owners.get(savingsGoal)!;
  return proposeRecognitionLiteral(source,{frame:source.frame,executionKey:goal.key,variant:goal.variant,
    path:['savings.months'],mode:'hypothesis'},budget,{allowSpaceSeparator:true});
}

export type RecognitionLoanRateCadenceSourceProof = Readonly<{
  version:typeof loanRateCadenceClarificationVersion;frame:RecognitionSourceFrame;owner:'loan';executionKey:string;variant:'registered';
  path:readonly [typeof loanAnnualRate];destinationUnit:'percent_per_year';descriptorDigest:string;
  draft:JsonObject;obligations:readonly Obligation[];
  rate:RecognitionUnqualifiedLoanRate & Readonly<{occurrence:string;spans:Readonly<{role:Span;value:Span;unit:Span}>}>;
}>;
// The detached shape is just proof evidence. Keep the stable authority
// stamped by the original C10 frame privately at issuance. A different
// turn must supply its own issued basis, but not a different user, chat,
// revision, scope, model policy or quota calendar. Its ID, source digest,
// time, and pending-head/target markers are deliberately not stable fields.
const stableLoanCadenceFields=['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision',
  'globalSnapshotDigest','timezone','anchorAt','periodStart','registryVersion','registryHash','semanticHash','planHash',
  'promptHash','policyVersion','certificate'] as const;
export function recognitionHypotheticalClarificationScope(basis:JsonObject){
  const {asOf,contextVersion}=basis;
  if(basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
      !pgRevision(basis.dataRevision)||!pgRevision(basis.accessRevision)||!pgRevision(basis.erasureRevision)||
      !stableLoanCadenceFields.every(k=>typeof basis[k]==='string'&&basis[k]!.length>0)||
      contextVersion!==undefined&&(typeof contextVersion!=='string'||!contextVersion)||
      typeof asOf!=='string'||asOf.length!==24||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString()!==asOf||
      basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash||
      basis.semanticHash!==recognitionWire.semanticHash||basis.planHash!==recognitionWire.planHash||
      basis.promptHash!==recognitionWire.promptHash||basis.policyVersion!==recognitionWire.bytePolicy.version)return null;
  const stable=Object.fromEntries(stableLoanCadenceFields.map(k=>[k,basis[k]]));
  return freezeRecognitionValue({stable:{...stable,globalRevision:basis.globalRevision,contextVersion},asOf});
}
type GoalRateOwner='savings_goal'|'goal_term';
const goalRateKnown=(owner:GoalRateOwner)=>['savings.target','savings.initialCapital',owner==='goal_term'?'savings.monthlyAddition':'savings.months'];
export type GoalRateGap=Omit<RecognitionLoanRateCadenceSourceProof,'owner'|'path'|'version'>&Readonly<{version:typeof goalRateClarificationVersion;owner:GoalRateOwner;path:readonly ['savings.annualRate']}>;
const goalRateGaps=new WeakMap<GoalRateGap,RecognitionExtractionSource>();
export function proveGoalRateGap(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(basis.checkpointHead!==null||basis.checkpointMac!==null||basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined||basis.certificate!==recognitionDigest(null))return null;
 let gap:GoalRateGap|null=null;bindCalculatorSource(source,basis,budget,undefined,'none',undefined,undefined,undefined,undefined,undefined,{kind:'goal-rate-period',capture:x=>{gap=x;}});
 return gap as GoalRateGap|null;
}
const loanRateCadenceProofs=new WeakMap<RecognitionLoanRateCadenceSourceProof,Readonly<{
  source:RecognitionExtractionSource;scope:NonNullable<ReturnType<typeof recognitionHypotheticalClarificationScope>>;
}>>();
const loanRateCadenceBranches=new WeakMap<RecognitionLoanRateCadenceSourceProof,Readonly<{
  source:RecognitionExtractionSource;segment:Segment;
}>>();

/** Opt-in source only: the existing named/nominal grammar must prove the
 * entire hypothetical loan. No pending writer, Plan or continuation exists. */
export function proveRecognitionLoanRateCadenceSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget) {
  let proof:RecognitionLoanRateCadenceSourceProof|undefined;
  bindCalculatorSource(source,basis,budget,undefined,'none',x=>{proof=x;});
  return proof?{status:'loan_rate_cadence_source_proof' as const,proof}:unresolved('not_one_missing_loan_rate_cadence');
}
export function isRecognitionLoanRateCadenceSourceProof(proof:RecognitionLoanRateCadenceSourceProof,source:RecognitionExtractionSource){
  return loanRateCadenceProofs.get(proof)?.source===source&&isIssuedRecognitionExtractionSource(source);
}

/** Prove a blocked independent branch without issuing a C06 target. */
export function proveRecognitionLoanRateCadenceBranchSource(source:RecognitionExtractionSource,basis:JsonObject,
  budget:RecognitionWorkBudget,segment:Segment){
  let proof:RecognitionLoanRateCadenceSourceProof|undefined;
  bindCalculatorSource(source,basis,budget,segment,'none',x=>{proof=x;});
  return proof;
}
export function isRecognitionLoanRateCadenceBranchSourceProof(proof:RecognitionLoanRateCadenceSourceProof,
  source:RecognitionExtractionSource,segment:Segment){
  const issued=loanRateCadenceBranches.get(proof);
  return issued?.source===source&&isDeepStrictEqual(issued.segment,segment)&&isIssuedRecognitionExtractionSource(source);
}

/** Proves a whole, explicitly labeled, same-number nominal annual reply
 * against an in-process source proof. A persisted copy has no authority.
 * C10 must separately authorize any future historical completion and may
 * only then present the prior obligations as authorized_context. This helper
 * issues no authorized_context, destination node, model call or Plan. */
export function proveRecognitionLoanRateCadenceReply(proof:RecognitionLoanRateCadenceSourceProof,
  original:RecognitionExtractionSource,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget) {
  const admitted=loanRateCadenceProofs.get(proof);
  if(!admitted||admitted.source!==original||!isIssuedRecognitionExtractionSource(original)||!isIssuedRecognitionExtractionSource(source)||
      proof.frame.requestId===source.frame.requestId||source.frame.basisDigest!==recognitionDigest(basis))return {status:'invalid_reply' as const};
  const current=recognitionHypotheticalClarificationScope(basis);
  if(!current||current.asOf<admitted.scope.asOf||!isDeepStrictEqual(current.stable,admitted.scope.stable))
    return {status:'invalid_reply' as const};
  return loanAnnualRateLiteral(proof,source,budget);
}
function loanAnnualRateLiteral(proof:RecognitionLoanRateCadenceSourceProof,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
  const literal=proposeRecognitionLiteral(source,{frame:source.frame,executionKey:proof.executionKey,variant:proof.variant,
    path:proof.path,mode:'hypothesis',confirmKnownLoanAnnualRate:true},budget);
  if(literal.status!=='literal_proposal'||literal.sourceUnit!=='percent_per_year'||literal.consumedScale||
      literal.normalizedValue!==proof.rate.value)return {status:'invalid_reply' as const};
  return freezeRecognitionValue({status:'loan_rate_cadence_confirmed' as const,literal});
}

const jsonRecord = (value:unknown):value is JsonObject => value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const exactKeys = (value:object,keys:readonly string[]) =>
  Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const hash = (value:unknown):value is string => typeof value==='string'&&/^[a-f0-9]{64}$/u.test(value);

/** Validate shape/compatibility of an already authenticated signed draft.
 * A matching shape, a replayed question or an arbitrary copy is no authority.
 * The C10 reader additionally compares the signed request/basis/source frame. */
export function matchesRecognitionCalculatorClarificationShape(raw:unknown,budget:RecognitionWorkBudget):
  raw is RecognitionCalculatorClarification {
  const deposit=owners.get('deposit');
  if(!deposit||!jsonRecord(raw)||!exactKeys(raw,['version','frame','owner','executionKey','variant','path','unit',
    'descriptorDigest','draft','obligations']))return false;
  const {frame,path,unit,draft,obligations}=raw;
  const key=Array.isArray(path)&&path.length===1?path[0]:undefined;
  if(raw.version!=='cashneuro-recognition-scalar-gap/1'||raw.owner!=='deposit'||raw.executionKey!==deposit.key||
      raw.variant!=='registered'||!jsonRecord(frame)||!exactKeys(frame,['requestId','basisDigest','sourceDigest'])||
      typeof frame.requestId!=='string'||!frame.requestId||!hash(frame.basisDigest)||!hash(frame.sourceDigest)||
      key!=='deposit.annualRate'&&key!=='deposit.months'||unit!==(key==='deposit.annualRate'?'percent_per_year':'month')||
      !jsonRecord(draft)||!exactKeys(draft,['action','subject','operation','parameters'])||!jsonRecord(draft.parameters)||
      !isDeepStrictEqual({action:draft.action,subject:draft.subject,operation:draft.operation},deposit.surface)||
      !Array.isArray(obligations)||obligations.length!==9)return false;
  const required=[...deposit.roles].filter(([,role])=>role.required).map(([field])=>field);
  const ownFields=required.filter(field=>field!==key), descriptor=recognitionCalculatorSlot(deposit.key,'registered',[key],budget);
  if(!exactKeys(draft.parameters,ownFields)||!descriptor||descriptor.slot.unit!==unit||
      descriptor.slot.role!==key||recognitionDigest(descriptor.slot)!==raw.descriptorDigest)return false;
  try {
    for(const field of ownFields) {
      const current=draft.parameters[field]!;
      if(field==='deposit.capitalization') {if(typeof current!=='boolean')return false;continue;}
      const scalar=recognitionCalculatorSlot(deposit.key,'registered',[field],budget);
      if(!scalar)return false;
      const decoded=scalar.decode(current);
      if(field==='deposit.annualRate')calculatorRateBasisPoints(decoded as string);
      if(field==='deposit.principal'&&current==='0')return false;
    }
    const ids=new Set<string>(), sourceUnits=new Map<string,unknown>();
    for(const obligation of obligations) {
      budget.tick();
      if(!jsonRecord(obligation)||!exactKeys(obligation,['id','atom','start','end'])||
          typeof obligation.id!=='string'||ids.has(obligation.id)||!Number.isSafeInteger(obligation.start)||
          !Number.isSafeInteger(obligation.end)||Number(obligation.start)<0||Number(obligation.end)<=Number(obligation.start)||
          Number(obligation.end)>16384||!jsonRecord(obligation.atom))return false;
      const atom=obligation.atom;
      const hasNormalization=Object.hasOwn(atom,'normalization');
      const atomKeys=['branch','owner','kind','path','normalized','role','unit','polarity','scope'];
      if(!exactKeys(atom,hasNormalization?[...atomKeys,'normalization']:atomKeys)||
        atom.branch!=='calculator'||atom.owner!=='deposit'||atom.polarity!=='positive'||atom.scope!=='hypothetical'||
        !Array.isArray(atom.path)||typeof atom.role!=='string')return false;
      if(atom.path.length===1) {
        const name=atom.path[0];
        if(name!=='action'&&name!=='subject'&&name!=='operation'||atom.kind!==(name==='action'?'intent':name)||
            hasNormalization||atom.unit!==null||atom.normalized!==draft[name]||obligation.id!=='calculator:'+atom.kind)return false;
      } else {
        const name=atom.path[1];
        if(atom.path.length!==2||atom.path[0]!=='parameters'||typeof name!=='string'||!ownFields.includes(name)||
            atom.kind!=='parameter'||atom.role!==name||atom.normalized!==draft.parameters[name]||
            !['calculator:'+name+':role','calculator:'+name+':value'].includes(obligation.id))return false;
        if(hasNormalization){
          // This carried term was independently interpreted on the signed
          // source before admission. Preserve that literal unit in C06.
          if(name!=='deposit.months'||atom.unit!=='year'||atom.normalization!=='whole_year_term_to_months'||
              typeof atom.normalized!=='string'||!/^[1-9][0-9]{0,2}$/u.test(atom.normalized)||
              Number(atom.normalized)%12!==0)return false;
        }else if(atom.unit!==(name==='deposit.capitalization'?null:deposit.roles.get(name)!.members[0]!.schema.unit))return false;
        if(sourceUnits.has(name)&&sourceUnits.get(name)!==atom.unit)return false;
        sourceUnits.set(name,atom.unit);
      }
      ids.add(obligation.id);
    }
    return true;
  }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return false;throw error;}
}

/** A /2 draft remains an inert JSON value. This checker may only be used
 * after C10 has verified the containing scoped publication's HMAC. */
export function matchesRecognitionSavingsHorizonClarificationShape(raw:unknown,budget:RecognitionWorkBudget,sourceLength:number):
 raw is RecognitionSavingsHorizonClarification {
  if(!jsonRecord(raw)||!exactKeys(raw,['version','frame','owner','executionKey','variant','path','unit','descriptorDigest','draft','obligations']))return false;
  const {frame,path,unit,draft,obligations}=raw,goal=owners.get(savingsGoal);
  if(!goal||raw.version!==savingsHorizonClarificationVersion||raw.owner!==savingsGoal||raw.executionKey!==goal.key||
      raw.variant!==goal.variant||!Array.isArray(path)||path.length!==1||path[0]!=='savings.months'||unit!=='month'||
      !jsonRecord(frame)||!exactKeys(frame,['requestId','basisDigest','sourceDigest'])||typeof frame.requestId!=='string'||!frame.requestId||
      !hash(frame.sourceDigest)||!hash(frame.basisDigest)||!Number.isSafeInteger(sourceLength)||sourceLength<1||sourceLength>16384||
      !jsonRecord(draft)||!exactKeys(draft,['action','subject','operation','parameters'])||!jsonRecord(draft.parameters)||
      !exactKeys(draft.parameters,[...savingsHorizonKnown])||!Array.isArray(obligations)||obligations.length!==9||
      !isDeepStrictEqual({action:draft.action,subject:draft.subject,operation:draft.operation},goal.surface))return false;
  try{
    const descriptor=recognitionCalculatorSlot(goal.key,goal.variant,['savings.months'],budget)?.slot;
    if(descriptor?.role!=='savings.months'||descriptor.type!=='integer'||descriptor.unit!=='month'||
      descriptor.runtimeConstraints?.minimum!==1||descriptor.runtimeConstraints?.maximum!==600||
      recognitionDigest(descriptor)!==raw.descriptorDigest)return false;
    const wanted=new Map<string,Pick<Atom,'kind'|'path'|'normalized'|'role'|'unit'>>([
      ['calculator:intent',{kind:'intent',path:['action'],normalized:draft.action!,role:'arithmetic_calculation',unit:null}],
      ['calculator:subject',{kind:'subject',path:['subject'],normalized:draft.subject!,role:'typed_subject',unit:null}],
      ['calculator:operation',{kind:'operation',path:['operation'],normalized:draft.operation!,role:'registry_operation',unit:null}],
    ]);
    for(const field of savingsHorizonKnown){
      const scalar=recognitionCalculatorSlot(goal.key,goal.variant,[field],budget);
      if(!scalar||!scalar.slot.unit)return false;
      const value=draft.parameters[field]!, actual=scalar.decode(value);
      if(field==='savings.annualRate')calculatorRateBasisPoints(actual as string);
      const atom={kind:'parameter' as const,path:['parameters',field],normalized:value,role:field,unit:scalar.slot.unit};
      for(const token of ['role','value'])wanted.set(`calculator:${field}:${token}`,atom);
    }
    for(const obligation of obligations){
      budget.tick();
      if(!jsonRecord(obligation)||!exactKeys(obligation,['id','atom','start','end'])||typeof obligation.id!=='string'||
        typeof obligation.start!=='number'||typeof obligation.end!=='number'||!Number.isSafeInteger(obligation.start)||
        !Number.isSafeInteger(obligation.end)||obligation.start<0||obligation.end<=obligation.start||obligation.end>sourceLength)return false;
      const atom=wanted.get(obligation.id);
      if(!atom||!isDeepStrictEqual(obligation.atom,{...atom,branch:'calculator',owner:savingsGoal,polarity:'positive',scope:'hypothetical'}))return false;
      wanted.delete(obligation.id);
    }
    return wanted.size===0;
  }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return false;throw error;}
}

export type RecognitionCalculatorClarificationCompletion = Readonly<{
  frame:RecognitionSourceFrame;
  expectedTask:JsonObject;
  semantic:RecognitionSemantic;
  node:VerifiedRecognitionNode;
  obligations:readonly Obligation[];
  mode:'calculator_clarification';
}>;

/** Check the complete explicit answer against the one missing registered
 * address. Authorization to use a signed draft is an independent store
 * capability: never put this proof in a plan without that capability. */
export function proposeRecognitionCalculatorClarificationCompletion(gap:RecognitionCalculatorClarification,
  source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget) {
  if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
      !recognitionHasUnfilteredLedgerScope(basis)||!matchesRecognitionCalculatorClarificationShape(gap,budget))
    return {status:'not_reply' as const};
  const text=source.evidence.text, colon=text.indexOf(':');
  if(colon<1)return {status:'not_reply' as const};
  const label=trim(text,0,colon);
  const declared=source.evidence.lexical.filter(x=>{
    budget.tick();
    return !x.quoted&&x.kind==='parameter'&&x.start===label.start&&x.end===label.end&&firstGapDraftFields.has(x.key);
  });
  if(!declared.length)return {status:'not_reply' as const};
  const key=gap.path[0];
  const literal=proposeRecognitionLiteral(source,{frame:source.frame,executionKey:gap.executionKey,variant:gap.variant,
    path:[key],mode:'hypothesis'},budget);
  if(literal.status!=='literal_proposal')return {status:'invalid_reply' as const};
  return proposeLiteralCompletion(gap,source,literal,budget);
}

/** C10/store must separately authenticate and reserve the exact active /2
 * parent. Never calls a model or recognizes this as an independent request. */
export function proposeRecognitionSavingsHorizonCompletion(gap:RecognitionSavingsHorizonClarification,
  originalLength:number,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget) {
  if(!isIssuedRecognitionExtractionSource(source)||gap.frame.requestId===source.frame.requestId||
      basis.checkpointHead!==gap.frame.requestId||basis.clarificationTargetDigest!==recognitionDigest(gap)||
      basis.clarificationProtocol!==savingsHorizonClarificationVersion||!hash(basis.checkpointMac)||
      !matchesRecognitionSavingsHorizonClarificationShape(gap,budget,originalLength))return {status:'invalid_reply' as const};
  const literal=proveRecognitionSavingsHorizonLiteral(source,basis,budget);
  if(literal.status!=='literal_proposal'||literal.sourceUnit!=='month')return {status:'invalid_reply' as const};
  return proposeLiteralCompletion(gap,source,literal,budget);
}

/** Structural compatibility of an already authenticated C10 question. Slots
 * not present in the original Plan-less proof must never be invented. */
export function matchesRecognitionLoanRateCadenceShape(raw:unknown,budget:RecognitionWorkBudget,originalLength:number):
 raw is RecognitionLoanRateCadenceSourceProof{
 const loan=owners.get('loan');
 if(!loan||!jsonRecord(raw)||!exactKeys(raw,['version','frame','owner','executionKey','variant','path','destinationUnit','descriptorDigest','draft','obligations','rate'])||
  raw.version!==loanRateCadenceClarificationVersion||raw.owner!=='loan'||raw.executionKey!==loan.key||raw.variant!==loan.variant||
  raw.destinationUnit!=='percent_per_year'||!isDeepStrictEqual(raw.path,[loanAnnualRate])||!Number.isSafeInteger(originalLength)||
  originalLength<1||originalLength>16384)return false;
 const {frame,draft,obligations,rate}=raw;
 if(!jsonRecord(frame)||!exactKeys(frame,['requestId','basisDigest','sourceDigest'])||typeof frame.requestId!=='string'||!frame.requestId||
  !hash(frame.sourceDigest)||!hash(frame.basisDigest)||!jsonRecord(draft)||!exactKeys(draft,['action','subject','operation','parameters'])||
  !isDeepStrictEqual({action:draft.action,subject:draft.subject,operation:draft.operation},loan.surface)||!jsonRecord(draft.parameters)||
  !exactKeys(draft.parameters,[...loanKnown])||!Array.isArray(obligations)||obligations.length!==9||!jsonRecord(rate)||
  !exactKeys(rate,['value','unit','cadence','occurrence','spans'])||rate.unit!=='percent'||rate.cadence!=='unknown'||
  rate.occurrence!=='calculator:'+loanAnnualRate||!jsonRecord(rate.spans)||!exactKeys(rate.spans,['role','value','unit']))return false;
 const isSpan=(v:unknown):v is Span=>jsonRecord(v)&&exactKeys(v,['start','end'])&&typeof v.start==='number'&&typeof v.end==='number'&&
  Number.isSafeInteger(v.start)&&Number.isSafeInteger(v.end)&&v.start>=0&&v.start<v.end&&v.end<=originalLength;
 const {role,value,unit}=rate.spans;
 if(!isSpan(role)||!isSpan(value)||!isSpan(unit)||role.end>value.start||value.end>unit.start)return false;
 try{
  const slot=recognitionCalculatorSlot(loan.key,loan.variant,[loanAnnualRate],budget);
  if(!slot||recognitionDigest(slot.slot)!==raw.descriptorDigest||slot.slot.role!==loanAnnualRate||slot.slot.type!=='percentage'||
   slot.slot.unit!=='percent_per_year'||slot.slot.cadence!=='year'||typeof rate.value!=='string'||
   !/^(?:0|[1-9][0-9]{0,3})(?:\.[0-9]?[1-9])?$(?![\s\S])/u.test(rate.value)||calculatorRateBasisPoints(rate.value)===0n)return false;
  const params=draft.parameters,payment=params['loan.payment'];
  if(payment!=='annuity'&&payment!=='differentiated')return false;
  for(const field of ['loan.principal','loan.months'] as const){
   const codec=recognitionCalculatorSlot(loan.key,loan.variant,[field],budget);if(!codec)return false;
   const v=codec.decode(params[field]!);
   if(field==='loan.principal'&&(typeof v!=='string'||calculatorRublesMinor(v)==='0'))return false;
  }
  const common={branch:'calculator',owner:'loan',polarity:'positive',scope:'hypothetical'};
  const shapes=new Map<string,(a:JsonObject)=>boolean>();
  const simple=(id:string,a:JsonObject)=>shapes.set('calculator:'+id,x=>isDeepStrictEqual(x,{...common,...a}));
  shapes.set('calculator:intent',a=>['arithmetic_calculation','complete_hypothetical_product'].includes(String(a.role))&&
   isDeepStrictEqual(a,{...common,kind:'intent',path:['action'],normalized:draft.action,role:a.role,unit:null}));
  simple('subject',{kind:'subject',path:['subject'],normalized:draft.subject!,role:'typed_subject',unit:null});
  simple('operation',{kind:'operation',path:['operation'],normalized:draft.operation!,role:'registry_operation',unit:null});
  for(const field of loanKnown)for(const token of ['role','value']){
   const atom={...common,kind:'parameter',path:['parameters',field],normalized:params[field]!,role:field};
   shapes.set('calculator:'+field+':'+token,x=>isDeepStrictEqual(x,{...atom,unit:field==='loan.principal'?'RUB':field==='loan.months'?'month':null})||
    field==='loan.months'&&(x.normalization==='whole_year_term_to_months'||x.normalization===exactDecimalYearTermPolicy)&&
    isDeepStrictEqual(x,{...atom,unit:'year',normalization:x.normalization}));
  }
  const stampedMonths:JsonValue[]=[];
  for(const o of obligations){
   budget.tick();
   if(!jsonRecord(o)||!exactKeys(o,['id','atom','start','end'])||typeof o.id!=='string'||!jsonRecord(o.atom)||
    !isSpan({start:o.start,end:o.end})||!shapes.get(o.id)?.(o.atom))return false;
   if(o.atom.role==='loan.months')stampedMonths.push(o.atom.normalization??null);
   shapes.delete(o.id);
  }
  return shapes.size===0&&stampedMonths.length===2&&stampedMonths[0]===stampedMonths[1];
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return false;throw error;}
}

/** Structural check of an already authenticated question. Publication additionally
 * re-derives the complete typed draft from its exact immutable text and basis. */
export function matchesGoalRateGap(raw:unknown,budget:RecognitionWorkBudget,length:number):raw is GoalRateGap{
 if(!Number.isSafeInteger(length)||length<1||length>16384||!jsonRecord(raw)||!exactKeys(raw,['version','frame','owner','executionKey','variant','path','destinationUnit','descriptorDigest','draft','obligations','rate'])||
  raw.version!==goalRateClarificationVersion||(raw.owner!==savingsGoal&&raw.owner!==goalTerm))return false;
 const owner=raw.owner,meta=owners.get(owner)!,fields=goalRateKnown(owner),{frame,draft,rate,obligations}=raw,path='savings.annualRate';
 const span=(v:unknown):v is Span=>jsonRecord(v)&&exactKeys(v,['start','end'])&&typeof v.start==='number'&&typeof v.end==='number'&&
  Number.isSafeInteger(v.start)&&Number.isSafeInteger(v.end)&&v.start>=0&&v.start<v.end&&v.end<=length;
 if(raw.executionKey!==meta.key||raw.variant!==meta.variant||raw.destinationUnit!=='percent_per_year'||!isDeepStrictEqual(raw.path,[path])||
  !jsonRecord(frame)||!exactKeys(frame,['requestId','basisDigest','sourceDigest'])||typeof frame.requestId!=='string'||!frame.requestId||!hash(frame.basisDigest)||!hash(frame.sourceDigest)||
  !jsonRecord(draft)||!exactKeys(draft,['action','subject','operation','parameters'])||!isDeepStrictEqual({action:draft.action,subject:draft.subject,operation:draft.operation},meta.surface)||
  !jsonRecord(draft.parameters)||!exactKeys(draft.parameters,fields)||!jsonRecord(rate)||!exactKeys(rate,['value','unit','cadence','occurrence','spans'])||rate.unit!=='percent'||rate.cadence!=='unknown'||rate.occurrence!=='calculator:'+path||
  !jsonRecord(rate.spans)||!exactKeys(rate.spans,['role','value','unit'])||!span(rate.spans.role)||!span(rate.spans.value)||!span(rate.spans.unit)||
  rate.spans.role.end>rate.spans.value.start||rate.spans.value.end>rate.spans.unit.start||!Array.isArray(obligations)||obligations.length!==9)return false;
 try{
  const slot=recognitionCalculatorSlot(meta.key,meta.variant,[path],budget)?.slot;
  if(slot?.role!==path||slot.type!=='percentage'||slot.unit!=='percent_per_year'||slot.cadence!=='year'||recognitionDigest(slot)!==raw.descriptorDigest||
    typeof rate.value!=='string'||!/^(?:0|[1-9][0-9]{0,3})(?:\.[0-9]?[1-9])?$(?![\s\S])/u.test(rate.value)||calculatorRateBasisPoints(rate.value)===0n)return false;
  const atoms=new Map<string,(a:JsonObject)=>boolean>(),base={owner,branch:'calculator',polarity:'positive',scope:'hypothetical'};
  for(const [id,key,kind,roles] of [['intent','action','intent',['arithmetic_calculation','complete_hypothetical_goal']],['subject','subject','subject',['typed_subject']],['operation','operation','operation',['registry_operation']]] as const)
   atoms.set('calculator:'+id,a=>roles.some(r=>isDeepStrictEqual(a,{...base,path:[key],kind,role:r,normalized:draft[key],unit:null})));
  for(const key of fields){
   const codec=recognitionCalculatorSlot(meta.key,meta.variant,[key],budget);if(!codec)return false;
   const normalized=draft.parameters[key]!;codec.decode(normalized);
   for(const tag of ['role','value'])atoms.set('calculator:'+key+':'+tag,a=>{
    const basic={...base,kind:'parameter',path:['parameters',key],role:key,normalized};
    return isDeepStrictEqual(a,{...basic,unit:key==='savings.months'?'month':key==='savings.monthlyAddition'?'money_per_month':'RUB'})||
     key==='savings.monthlyAddition'&&isDeepStrictEqual(a,{...basic,unit:'RUB',normalization:'explicit_goal_month_cadence_from_role_label'});
   });
  }
  const seen=new Map<string,string>();
  for(const o of obligations){budget.tick();if(!jsonRecord(o)||!exactKeys(o,['id','atom','start','end'])||typeof o.id!=='string'||!span({start:o.start,end:o.end})||!jsonRecord(o.atom)||!atoms.get(o.id)?.(o.atom))return false;
   const id=String(o.atom.role),stamp=String(o.atom.unit)+':'+String(o.atom.normalization);if(seen.has(id)&&seen.get(id)!==stamp)return false;seen.set(id,stamp);atoms.delete(o.id);}
  return !atoms.size;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return false;throw error;}
}
export function goalRateAnswerLiteral(owner:GoalRateOwner,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const meta=owners.get(owner)!;
 return proposeRecognitionLiteral(source,{frame:source.frame,executionKey:meta.key,variant:'registered',path:['savings.annualRate'],mode:'hypothesis',confirmKnownSavingsAnnualRate:true},budget);
}
export function proposeGoalRateCompletion(gap:GoalRateGap,length:number,priorBasis:JsonObject,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const prior=recognitionHypotheticalClarificationScope(priorBasis),current=recognitionHypotheticalClarificationScope(basis),bad={status:'invalid_reply' as const};
 if(!prior||!current||current.asOf<prior.asOf||Date.parse(current.asOf)-Date.parse(prior.asOf)>=goalNetIncomeConfirmationWindowMs||!isDeepStrictEqual(prior.stable,current.stable)||
  priorBasis.checkpointHead!==null||priorBasis.checkpointMac!==null||basis.certificate!==recognitionDigest(null)||!isIssuedRecognitionExtractionSource(source)||
  gap.frame.requestId===source.frame.requestId||source.frame.basisDigest!==recognitionDigest(basis)||gap.frame.basisDigest!==recognitionDigest(priorBasis)||
  basis.checkpointHead!==gap.frame.requestId||basis.clarificationTargetDigest!==recognitionDigest(gap)||basis.clarificationProtocol!==goalRateClarificationVersion||
  !hash(basis.checkpointMac)||!matchesGoalRateGap(gap,budget,length))return bad;
 const literal=goalRateAnswerLiteral(gap.owner,source,budget);
 if(literal.status!=='literal_proposal'||literal.sourceUnit!=='percent_per_year'||literal.consumedScale||literal.normalizedValue!==gap.rate.value)return bad;
 return proposeLiteralCompletion(gap,source,literal,budget);
}

/** C10 calls only after authenticating the exact active prior request. It
 * separately rechecks this immutable target and the live scope at commit. */
export function proposeRecognitionLoanRateCadenceCompletion(gap:RecognitionLoanRateCadenceSourceProof,
  originalLength:number,originalBasis:JsonObject,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const prior=recognitionHypotheticalClarificationScope(originalBasis),current=recognitionHypotheticalClarificationScope(basis);
 if(!prior||!current||current.asOf<prior.asOf||!isDeepStrictEqual(prior.stable,current.stable)||
  !isIssuedRecognitionExtractionSource(source)||gap.frame.requestId===source.frame.requestId||
  source.frame.basisDigest!==recognitionDigest(basis)||gap.frame.basisDigest!==recognitionDigest(originalBasis)||
  basis.checkpointHead!==gap.frame.requestId||basis.clarificationTargetDigest!==recognitionDigest(gap)||
  basis.clarificationProtocol!==loanRateCadenceClarificationVersion||!hash(basis.checkpointMac)||
  !matchesRecognitionLoanRateCadenceShape(gap,budget,originalLength))return {status:'invalid_reply' as const};
 const proposed=loanAnnualRateLiteral(gap,source,budget);
 return proposed.status==='loan_rate_cadence_confirmed'?proposeLiteralCompletion(gap,source,proposed.literal,budget):proposed;
}

function proposeLiteralCompletion(gap:RecognitionPendingCalculatorClarification, source:RecognitionExtractionSource,
  literal:Pick<Extract<ReturnType<typeof proposeRecognitionLiteral>,{status:'literal_proposal'}>,'sourceUnit'|'normalizedValue'|'spans'>,budget:RecognitionWorkBudget,netQualifier?:Span){
  const key=gap.path[0],text=source.evidence.text,meta=owners.get(gap.owner)!;
  const parameters={...gap.draft.parameters as JsonObject,[key]:literal.normalizedValue};
  const native:JsonObject={};
  try{
    for(const [field,value] of Object.entries(parameters)){
      const role=meta.roles.get(field);
      if(!role||role.members.length!==1)return {status:'invalid_reply' as const};
      const name=role.members[0]!.name;
      native[name]=field==='deposit.capitalization'||field==='loan.payment'?value:recognitionCalculatorSlot(meta.key,'registered',[field],budget)!.decode(value);
    }
    parseCalculatorInput({kind:gap.owner,...native});
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...gap.draft,parameters}]}));
    const localAtom:Atom={branch:'calculator',owner:gap.owner,path:['parameters',key],kind:'parameter',
      role:key,unit:literal.sourceUnit,polarity:'positive',scope:'hypothetical',normalized:literal.normalizedValue};
    const obligations:Obligation[]=[{id:'calculator:'+key+':role',atom:localAtom,...literal.spans.label},
      {id:'calculator:'+key+':value',atom:localAtom,...literal.spans.value}];
    if((gap.version===goalNetIncomeClarificationVersion||gap.version===spendableIncomeClarificationVersion)&&netQualifier)obligations.push({id:'calculator:'+key+':net',atom:localAtom,...netQualifier});
    if(gap.version===goalRateClarificationVersion||gap.version===savingsHorizonClarificationVersion||gap.version===loanRateCadenceClarificationVersion||(gap.version===goalNetIncomeClarificationVersion||gap.version===spendableIncomeClarificationVersion))
      obligations.push({id:'calculator:'+key+':unit',atom:localAtom,...literal.spans.unit});
    const planNode:VerifiedRecognitionNode={id:'calculator',...meta.leaf,visible:true,variant:'registered',proof:'true',parameters};
    const coverage=compareRecognitionCoverage({original:text,obligations,
      claims:[...gap.obligations.map(o=>({occurrence:o.id,atom:o.atom})),
        ...obligations.map(o=>({occurrence:o.id,atom:o.atom,sourceObligations:[o.id]}))],
      origins:gap.obligations.map(o=>({kind:'authorized_context',occurrence:o.id,atom:o.atom})),issues:[],hard,
      grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget);
    if(coverage.proof!=='true')return {status:'invalid_reply' as const};
    const completion:RecognitionCalculatorClarificationCompletion=freezeRecognitionValue({
      frame:source.frame,expectedTask:semantic.tasks[0]!,semantic,node:planNode,obligations,mode:'calculator_clarification',
    });
    return {status:'completion_proposed' as const,completion};
  }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return {status:'invalid_reply' as const};throw error;}
}

function verifyCalculatorSourceClaims(actual:JsonObject,obligations:readonly Obligation[],source:RecognitionExtractionSource,
  budget:RecognitionWorkBudget) {
  const claims:Coverage['claims'][number][]=[];
  for(const o of obligations){
    let value:JsonValue|undefined=actual;
    for(const key of o.atom.path){
      budget.tick();
      if(typeof key==='number'){
        if(!Array.isArray(value)||!Number.isSafeInteger(key)||key<0||!Object.hasOwn(value,key))return false;
        value=value[key];
      }else{
        if(value===null||value===undefined||typeof value!=='object'||Array.isArray(value)||!Object.hasOwn(value,key))return false;
        value=value[key];
      }
    }
    if(value===undefined)return false;
    claims.push({occurrence:o.id,atom:{...o.atom,normalized:value},sourceObligations:[o.id]});
  }
  return compareRecognitionCoverage({original:source.evidence.text,obligations,claims,origins:[],issues:[],hard,
    // These input claims exhaust what the utterance *actually specified*.
    // The caller handles the independently derived required-slot absence as
    // a blocked branch; this does not assert an executable complete recipe.
    grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof==='true';
}
export function verifyRecognitionCalculatorCandidate(p:Proven, candidate:JsonObject,budget:RecognitionWorkBudget):boolean {
  const source=issued.get(p);if(!source||!isIssuedRecognitionExtractionSource(source))return false;
  const complex=structures.get(p);if(complex&&(complex.owner!==p.node.operation||complex.sourceDigest!==source.frame.sourceDigest))return false;
  try{
    const wire=JSON.stringify({tasks:[candidate]});budget.tick(wire.length);
    const actual=decodeRecognitionSemantic(wire).tasks[0]!;
    return isDeepStrictEqual(actual,p.expectedTask)&&verifyCalculatorSourceClaims(actual,p.obligations,source,budget);
  }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return false;throw error;}
}

const netIncomeScopeFields=new Set(['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision',
 'globalSnapshotDigest','globalRevision','globalScope','timezone','anchorAt','periodStart','registryVersion','registryHash','semanticHash',
 'planHash','promptHash','policyVersion','certificate','contextVersion','checkpointHead','checkpointMac','asOf']);
const netIncomeNoModel=recognitionDigest(null);
export const recognitionGoalNetIncomeScope=(basis:JsonObject,replies:boolean)=>{
 if(basis.certificate!==netIncomeNoModel||Object.keys(basis).some(k=>!netIncomeScopeFields.has(k)&&
   !(replies&&(k==='clarificationProtocol'||k==='clarificationTargetDigest'))))return null;
 return recognitionHypotheticalClarificationScope(basis);
};
export type GoalNetIncomeGap=ContractPremiseGap|SpendableGap|RecognitionGoalBudgetIncomeDraftSource&Readonly<{version:typeof goalNetIncomeClarificationVersion;
 owner:'goal_budget_gap';executionKey:string;variant:'registered';path:readonly ['budget.monthlyIncome'];unit:'money_per_month'}>;
const netGaps=new WeakMap<GoalNetIncomeGap,RecognitionExtractionSource>();
/** N28: the only unknown is NET basis. Cadence, RUB, number and all other
 * registered fields (in particular disjoint commitments) are already explicit.
 * No draft amount is assigned to the executable budget income field. */
export function potentialContractPremise(source:RecognitionExtractionSource){
 return isIssuedRecognitionExtractionSource(source)&&source.evidence.text.length<=4096&&(source.evidence.lexical.some(x=>x.kind==='operation'&&contractOwner(x.key))||feeFormulaCandidate(source.evidence.text));
}
export function proveGoalNetIncomeGap(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,allowContractPremise?:false):Exclude<GoalNetIncomeGap,ContractPremiseGap>|null;
export function proveGoalNetIncomeGap(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,allowContractPremise:boolean|undefined):GoalNetIncomeGap|null;
export function proveGoalNetIncomeGap(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,allowContractPremise=false){
 if(!isIssuedRecognitionExtractionSource(source)||basis.certificate!==recognitionDigest(null)||basis.checkpointHead!==null||basis.checkpointMac!==null||
  basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined||!recognitionGoalNetIncomeScope(basis,false))return null;
 const draft=proveRecognitionGoalBudgetIncomeDraftSource(source,basis,budget);
 if(!draft){if(source.frame.basisDigest!==recognitionDigest(basis))return null;const spend=collectSpendableIncomeGap(source,budget);if(spend){netGaps.set(spend,source);return spend;}
  if(!allowContractPremise)return null;
  const formula=feeFormulaCandidate(source.evidence.text)&&readFeeFormulaPremiseGap(source,budget);if(formula){netGaps.set(formula,source);return formula;}
  let gap:ContractPremiseGap|null=null;
  bindCalculatorSource(source,basis,budget,undefined,'none',undefined,undefined,undefined,undefined,undefined,{kind:'declared-contract-premise',capture:x=>{gap=x;}});
  if(gap)netGaps.set(gap,source);return gap as ContractPremiseGap|null;}
 const gap=freezeRecognitionValue({...draft,version:goalNetIncomeClarificationVersion,owner:'goal_budget_gap' as const,
  executionKey:owners.get(goalBudget)!.key,variant:'registered' as const,path:[budgetIncome] as const,unit:'money_per_month' as const} satisfies GoalNetIncomeGap);
 netGaps.set(gap,source);return gap;
}
/** Authenticated receipts are still checked against the exact original C04
 * source by the reader. Shape alone must never authorize a money field. */
export function matchesGoalNetIncomeGap(raw:unknown,budget:RecognitionWorkBudget,originalLength:number):raw is GoalNetIncomeGap{
 if(validSpendableGap(raw,budget,originalLength)||validContractPremiseGap(raw,budget,originalLength))return true;
 const meta=owners.get(goalBudget)!;
 if(!jsonRecord(raw)||!exactKeys(raw,['version','owner','executionKey','variant','path','unit','frame','draft','obligations','unknown','disjointCommitments','descriptorDigest'])||
  raw.version!==goalNetIncomeClarificationVersion||raw.owner!==goalBudget||raw.executionKey!==meta.key||raw.variant!==meta.variant||raw.unit!=='money_per_month'||
  !isDeepStrictEqual(raw.path,[budgetIncome])||!Number.isSafeInteger(originalLength)||originalLength<1||originalLength>16384||
  !jsonRecord(raw.frame)||!exactKeys(raw.frame,['requestId','basisDigest','sourceDigest'])||typeof raw.frame.requestId!=='string'||!raw.frame.requestId||
  !hash(raw.frame.sourceDigest)||!hash(raw.frame.basisDigest)||!jsonRecord(raw.draft)||!exactKeys(raw.draft,['action','subject','operation','parameters'])||
  !isDeepStrictEqual({action:raw.draft.action,subject:raw.draft.subject,operation:raw.draft.operation},meta.surface)||
  !jsonRecord(raw.draft.parameters)||!exactKeys(raw.draft.parameters,[...goalBudgetOtherFields])||!Array.isArray(raw.obligations)||raw.obligations.length>64||
  !jsonRecord(raw.unknown)||!exactKeys(raw.unknown,['minor','basis','unit','spans'])||raw.unknown.basis!=='unspecified'||raw.unknown.unit!=='money_per_month'||
  typeof raw.unknown.minor!=='string'||!/^(?:0|[1-9][0-9]{0,15})$/u.test(raw.unknown.minor)||
  !jsonRecord(raw.unknown.spans)||!exactKeys(raw.unknown.spans,['role','value','unit']))return false;
 const span=(v:unknown):v is Span=>jsonRecord(v)&&exactKeys(v,['start','end'])&&typeof v.start==='number'&&typeof v.end==='number'&&
  Number.isSafeInteger(v.start)&&Number.isSafeInteger(v.end)&&v.start>=0&&v.start<v.end&&v.end<=originalLength;
 if(!span(raw.disjointCommitments)||!Object.values(raw.unknown.spans).every(span))return false;
 try{
  const slot=recognitionCalculatorSlot(meta.key,meta.variant,[budgetIncome],budget);
  if(!slot||slot.slot.role!==budgetIncome||slot.slot.unit!=='RUB'||slot.slot.cadence!=='month'||recognitionDigest(slot.slot)!==raw.descriptorDigest)return false;
  for(const k of goalBudgetOtherFields){const value=raw.draft.parameters[k],known=recognitionCalculatorSlot(meta.key,meta.variant,[k],budget);
   if(!known||typeof value!=='string')return false;known.decode(value);}
  return raw.obligations.length>0&&raw.obligations.every(o=>jsonRecord(o)&&span({start:o.start,end:o.end})&&jsonRecord(o.atom)&&o.atom.role!==budgetIncome);
 }catch(e){if(e instanceof TypeError||e instanceof RecognitionWorkLimit)return false;throw e;}
}
export function proposeGoalNetIncomeCompletion(gap:GoalNetIncomeGap,originalLength:number,originalBasis:JsonObject,source:RecognitionExtractionSource,
 basis:JsonObject,budget:RecognitionWorkBudget){
 const prior=recognitionGoalNetIncomeScope(originalBasis,false),current=recognitionGoalNetIncomeScope(basis,true),bad={status:'invalid_reply' as const};
 if(!prior||!current||current.asOf<prior.asOf||Date.parse(current.asOf)-Date.parse(prior.asOf)>=goalNetIncomeConfirmationWindowMs||!isDeepStrictEqual(prior.stable,current.stable)||basis.certificate!==recognitionDigest(null)||
  !isIssuedRecognitionExtractionSource(source)||gap.frame.requestId===source.frame.requestId||source.frame.basisDigest!==recognitionDigest(basis)||
  gap.frame.basisDigest!==recognitionDigest(originalBasis)||basis.checkpointHead!==gap.frame.requestId||basis.clarificationTargetDigest!==recognitionDigest(gap)||
  basis.clarificationProtocol!==gap.version||!hash(basis.checkpointMac)||!matchesGoalNetIncomeGap(gap,budget,originalLength))return bad;
 if(gap.version===financialPremiseClarificationVersion){
  if(!contractPremiseReply(gap.owner,source,budget))return bad;
  const meta=owners.get(gap.owner)!,parameters=gap.draft.parameters as JsonObject,semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[gap.draft]}));
  const obligations:Obligation[]=[{id:'current:contract-confirmation',start:0,end:source.evidence.text.length,atom:{branch:'calculator',owner:gap.owner,path:['action'],
   kind:'intent',role:'explicit_contract_'+gap.premise,unit:null,polarity:'positive',scope:'hypothetical',normalized:meta.surface.action}}];
  const coverage=compareRecognitionCoverage({original:source.evidence.text,obligations,claims:[...gap.obligations.map(o=>({occurrence:o.id,atom:o.atom})),...obligations.map(o=>({occurrence:o.id,atom:o.atom,sourceObligations:[o.id]}))],
   origins:gap.obligations.map(o=>({kind:'authorized_context',occurrence:o.id,atom:o.atom})),issues:[],hard,grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget);
  if(coverage.proof!=='true')return bad;
  const node:VerifiedRecognitionNode={id:'calculator',...meta.leaf,visible:true,variant:'registered',proof:'true',parameters,requestedOutputs:[recognitionResultKey]};
  const completion:RecognitionCalculatorClarificationCompletion=freezeRecognitionValue({frame:source.frame,expectedTask:semantic.tasks[0]!,semantic,node,obligations,mode:'calculator_clarification'});
  return {status:'completion_proposed' as const,completion};
 }
 const l=proveRecognitionGoalBudgetNetIncomeLiteral(source,budget);
 if(!l||l.minor!==gap.unknown.minor)return bad;
 return proposeLiteralCompletion(gap,source,{sourceUnit:l.unit,normalizedValue:l.minor,spans:l.spans},budget,l.spans.net);
}

/** After exactly one minimized reply: bind the proposed operation and every unique slot to the real source.
 * Never accept a model-supplied amount, fallback scope or output. The inner C04/C09 semantic is rebuilt locally. */
export function resolveMinimizedReply(text:string,o:StatedCalculatorIntent,s:RecognitionExtractionSource,basis:JsonObject,b:RecognitionWorkBudget){
 const packet=minimizedOfferedPacket(o,s);if(!packet||text.length>4096)throw new TypeError('MINIMIZED_PROPOSAL_UNPROVED');
 const fail=():never=>{throw new TypeError('MINIMIZED_PROPOSAL_UNPROVED');};
 const r=JSON.parse(text);if(!jsonRecord(r)||JSON.stringify(r)!==text.replace(/[ \t\n\r]/gu,'')||
 !exactKeys(r,['version','operation','relation','bindings'])||r.version!==minimizedReply||r.relation!==packet.relation||!jsonRecord(r.bindings)||
 !proposalRegistryOwner(r.operation)||!packet.public.candidates.includes(r.operation))return fail();
 const owner=r.operation,p=bindCalculatorSource(s,basis,b,undefined,'none',undefined,undefined,undefined,undefined,undefined,{kind:'minimized-proposed-owner',owner,packet});
 if(p.status!=='proven'||p.node.operation!==owner||!p.node.parameters||!verifyRecognitionCalculatorCandidate(p,p.expectedTask,b))return fail();
 const keys=Object.keys(p.node.parameters),slots=packet.slots;
 if(!exactKeys(r.bindings,keys)||keys.length!==slots.length||new Set(Object.values(r.bindings)).size!==slots.length)return fail();
 for(const role of keys){
  const a=slots.find(x=>x.ref===(r.bindings as JsonObject)[role]),v=p.obligations.filter(x=>x.id==='calculator:'+role+':value');
  if(!a||!a.roles.includes(role)||v.length!==1||v[0]!.atom.unit!==a.unit||v[0]!.start>a.start||a.end>v[0]!.end)return fail();
 }
 let bound=p;
 const d=stagedDirective(s);if(d){
  const param=d.role,raw=p.node.parameters[param],original=p.obligations.filter(x=>x.id==='calculator:'+param+':value');
  if(owner!=='refinance'||typeof raw!=='string'||!/^\d+$/u.test(raw)||original.length!==1||
    r.relation!==d.relation+':'+r.bindings[param])return fail();
  if(d.relation==='exclude'){
   // An explicit hypothetical ignores the stated fee; never record its original amount as zero, or apply this rule to another field.
   const parameters={...p.node.parameters,[param]:'0'},task={...p.expectedTask,parameters},semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]}));
   const obligations=p.obligations.map(x=>x.atom.path[0]==='parameters'&&x.atom.path[1]===param?
    {...x,start:d.start,end:d.end,atom:{...x.atom,normalized:'0',role:'explicit_scenario_excludes_upfront_cost'}}:x);
   const v=original[0]!;obligations.push({id:'calculator:cost-stated-but-excluded',start:v.start,end:v.end,atom:{branch:'calculator',owner,kind:'intent',path:['action'],normalized:p.expectedTask.action!,role:'stated_cost_not_applied_to_scenario',unit:null,polarity:'positive',scope:'hypothetical'}});
   const checked=admitCalculatorSource(s,semantic,{...p.node,parameters},obligations,b);if(!checked)return fail();bound=checked;
  }
 }
 minimizedBound.set(o,bound);return {text:JSON.stringify({tasks:[bound.expectedTask]}),owner};
}
