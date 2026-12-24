import { POSTGRES_BIGINT_MAX } from "../../../packages/finance-core/src/money.ts";
import { calculatorMoneyInputMaximumMinor, calculatorRateBasisPoints, calculatorRublesMinor } from '../../../packages/analyzer/src/calculators.ts';
import { savingsGoalLexical } from '../../../packages/analyzer/src/savings-goal-lexical.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { hasRecognitionDayBasisOwner, recognitionCalculatorSlot } from './analyzer-recognition-calculators.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { abbreviatedMoneyScalePolicy, cashBufferExpenseCadencePolicy, registeredMonthlyFinanceRolePolicy, isRegisteredMonthlyFinanceRole, ownsRegisteredMonthlyFinanceLabel, depositMonthlyCadenceFromRolePolicy, registeredRecognitionLiteralNormalization } from './analyzer-recognition-literal-normalization.ts';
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
  // Complete source-owned calculator role only; never applied to a legacy C06 draft.
  allowAbbreviatedMoneyScale?: true;
  // C06-only: strip redundant decimal zeroes on an exact annual reply.
  confirmKnownLoanAnnualRate?: true;
  confirmKnownSavingsAnnualRate?: true;
}>;
const horizontal = /[ \t\u00a0\u202f]/u;
const span = (start: number, end: number): Span => ({ start, end });
const unresolved = (reason: string) => ({ status: 'unresolved' as const, reason });
const goalCadenceTag='explicit_goal_month_cadence_from_role_label' as const;
// Both deposit aliases are registered in the pinned dictionary. This policy
// additionally requires one of the explicit monthly spellings: a later
// unqualified synonym in that dictionary must not infer monthly cadence.
const monthlyDepositLabels=new Set(['пополнение вклада в месяц','ежемесячное пополнение']);
const monthlyCadencePolicies={
  'exec:compute:reserve:reserve':{role:'budget.monthlyExpenses',normalization:cashBufferExpenseCadencePolicy},
  'exec:compute:cashflow:cash_runway':{role:'budget.monthlyExpenses',normalization:cashBufferExpenseCadencePolicy},
  'exec:compute:savings:goal_term':{role:'savings.monthlyAddition',normalization:goalCadenceTag},
  'exec:compute:deposit:deposit':{role:'deposit.monthlyAddition',normalization:depositMonthlyCadenceFromRolePolicy},
} as const;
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

const abbreviatedScales = new Map([
  ['scale_thousand', { form: /^тыс\.?$/iu, places: 3 }],
  ['scale_million', { form: /^млн\.?$/iu, places: 6 }],
  ['scale_billion', { form: /^млрд\.?$/iu, places: 9 }],
]);

/** R22 leaves the formal abbreviated scale to the v4 unit index. Accept
 * exactly one such token immediately before a single explicit ruble unit.
 * Extents come from issued v4 evidence, not from rescanning numbers. */
export function recognitionAbbreviatedMoneySuffixes(source:RecognitionExtractionSource,unitStart:number,
  budget:RecognitionWorkBudget){
  const suffixes: { scale:Span; unit:Span; sourceUnit:string; places:number }[]=[];
  if(!isIssuedRecognitionExtractionSource(source))return suffixes;
  const {text,lexical}=source.evidence;
  const starts=new Map<number,{scale:Span;places:number}[]>();
  for(const l of lexical){
    budget.tick();
    if(l.start!==unitStart||l.kind!=='unit'||l.quoted)continue;
    const desc=abbreviatedScales.get(l.key), raw=text.slice(l.start,l.end);
    if(!desc?.form.test(raw))continue;
    let at=l.end;
    while(at<text.length&&horizontal.test(text[at]!)){budget.tick();at++;}
    if(at===l.end)continue;
    if(!starts.has(at))starts.set(at,[]);
    starts.get(at)!.push({scale:span(l.start,l.end),places:desc.places});
  }
  if(!starts.size)return suffixes;
  // A shorter alias of RUB or its cadence may not crop a longer token at
  // the same start, including when part of that token lies outside RHS.
  const longest=new Map<number,{end:number;keys:Set<string>}>();
  for(const l of lexical){
    budget.tick();
    if(l.kind!=='unit'||l.quoted||!starts.has(l.start)||(l.key!=='RUB'&&!recurringUnits.has(l.key)))continue;
    const previous=longest.get(l.start);
    if(!previous||l.end>previous.end)longest.set(l.start,{end:l.end,keys:new Set([l.key])});
    else if(l.end===previous.end)previous.keys.add(l.key);
  }
  for(const [at,scales] of starts){
    const currency=longest.get(at);
    if(!currency||currency.keys.size!==1)continue;
    for(const scale of scales)suffixes.push({...scale,unit:span(at,currency.end),sourceUnit:[...currency.keys][0]!});
  }
  return suffixes;
}

function scaleExactRubles(value:string,places:number,convert:(decimal:string)=>string|null=calculatorRublesMinor):string|null{
  const parts=/^((?:0|[1-9][0-9]*))(?:\.([0-9]+))?$(?![\s\S])/u.exec(value);
  if(!parts)return null;
  const fraction=parts[2]??'', remainder=fraction.slice(places).replace(/0+$/u,'');
  if(remainder.length>2)return null; // No fractional kopeck; never round.
  const rubles=(parts[1]!+fraction.slice(0,places).padEnd(places,'0')).replace(/^0+(?=[0-9])/u,'');
  // Apply the same range/sign boundary and minor-unit conversion as a bare RUB amount.
  return convert(rubles+(remainder?'.'+remainder:''));
}

function ownsMonthlyCadence(source:RecognitionExtractionSource,label:Span,rhs:Span,unit:Span,
  role:string,budget:RecognitionWorkBudget){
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
    if(l.kind==='parameter'&&l.key===role&&l.start===label.start&&l.end===label.end)explicitlyMonthly=true;
    // Do not crop explicit rate/currency cadence when a caller proposes a
    // shorter value span. Full RHS parsing still checks the exact literal.
    if(l.kind==='unit'&&recurringUnits.has(l.key)&&
       (l.start===unit.start&&l.end>unit.end||l.start===next))return false;
  }
  const phrase=text.slice(label.start,label.end).toLocaleLowerCase('ru').replace(/\s+/gu,' ');
  if(isRegisteredMonthlyFinanceRole(role))return explicitlyMonthly&&ownsRegisteredMonthlyFinanceLabel(role,phrase.replaceAll('ё','е'))&&
    (next===text.length||/[;,\r\n.?!]/u.test(text[next]!));
  if(role==='deposit.monthlyAddition')
    return explicitlyMonthly&&monthlyDepositLabels.has(phrase)&&
      (next===text.length||/[;,\r\n.?!]/u.test(text[next]!));
  return role==='savings.monthlyAddition'&&(explicitlyMonthly||phrase===savingsGoalLexical.fields.monthlyAdditionRubles);
}

const timedSavingsKeys=Object.freeze({
 savings_schedule:'exec:compute:savings:savings_schedule',bonus_goal:'exec:compute:savings:bonus_goal'
} as const);
export type RecognitionTimedSavingsOwner=keyof typeof timedSavingsKeys;
const indexedSchedulePath=(position:number,member:'savings.additions.month'|'savings.additions.amount')=>
 ['savings.additions',position,member] as const;
const schedulePosition=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<120;
function singleIssuedScalar(evidence:RecognitionExtractionSource['evidence'],rhs:Span,budget:RecognitionWorkBudget,
  {signedScenarioPercent=false,dottedAlternativePercent=false,positiveFeeOperand=false}:Readonly<{signedScenarioPercent?:boolean;dottedAlternativePercent?:boolean;positiveFeeOperand?:boolean}>={}){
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
    const positiveOperand=positiveFeeOperand&&n.start===rhs.start&&n.alternatives.length===2&&n.alternatives[1]?.kind==='expression'&&
      /^\+\s*[0-9]+(?:[.,][0-9]{1,2})?$/u.test(evidence.text.slice(n.start,n.end));
    const directSign=signedScenarioPercent&&n.start===rhs.start&&n.alternatives.length===2&&
      n.alternatives[1]?.kind==='expression'&&/^[+−-][0-9]+(?:[.,][0-9]{1,2})?$/u.test(evidence.text.slice(n.start,n.end));
    // The full typed percent value begins at the exact issued envelope. One
    // adjacent unary sign is lexical here; a binary expression, range, date,
    // whitespace or another sign remains ambiguous. No other slot uses it.
    // R18 keeps the dotted token's calendar alternative. Only a fixed
    // N32 percentage cell can disambiguate it; the caller must still check
    // the whole following unit is `percent`, not a date or rate cadence.
    const dottedPercent=dottedAlternativePercent&&n.start===rhs.start&&n.end<rhs.end&&n.alternatives.length===2&&
      n.alternatives[1]?.kind==='date_without_year'&&/^(?:0|[1-9][0-9]?)\.[0-9]{1,2}$/u.test(evidence.text.slice(n.start,n.end));
    if (n.quoted || n.alternatives.length !== 1&&!directSign&&!dottedPercent&&!positiveOperand || d?.kind !== 'decimal' || d.value === undefined)
      return unresolved('ambiguous_literal');
    scalars.push({ start: n.start, end: n.end, value: d.value, consumedScale: false });
  }
  const n=scalars[0];
  return scalars.length===1&&n&&n.start===rhs.start?{status:'one' as const,n}:unresolved('incomplete_value');
}

/** One already-positioned positive loan magnitude before currency is known.
 * It returns decimal source evidence, never RUB, minor units or a Plan slot. */
export function recognitionUnqualifiedLoanMagnitudeAt(source:RecognitionExtractionSource,rhs:Span,budget:RecognitionWorkBudget){
  if(!isIssuedRecognitionExtractionSource(source)||!bounded(rhs,source.evidence.text))return null;
  try{
    const {evidence}=source,read=singleIssuedScalar(evidence,rhs,budget);
    if(read.status!=='one'||read.n.end!==rhs.end||
       /^(?:[+−-]|(?:плюс|минус)(?=\s|$))/iu.test(evidence.text.slice(rhs.start,rhs.end))||
       evidence.lexical.some(l=>l.kind==='entity'&&overlap(l,rhs)))return null;
    const value=canonicalDecimal(read.n.value);
    if(value==='0'||!/^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,2})?$/u.test(value))return null;
    return freezeRecognitionValue({value,span:span(read.n.start,read.n.end),currency:'unspecified' as const});
  }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

/** Exact declared magnitude when the source has NOT stated a currency.
 * Do not turn a scaled scalar into RUB just because the user named a budget. */
export function recognitionUnqualifiedMoneyMagnitudeAt(source:RecognitionExtractionSource,rhs:Span,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||!bounded(rhs,source.evidence.text))return null;
 try{
  const {evidence}=source,read=singleIssuedScalar(evidence,rhs,budget);
  if(read.status!=='one'||/^[+−-]|^(?:плюс|минус)(?:\s|$)/iu.test(evidence.text.slice(rhs.start,rhs.end))||evidence.lexical.some(x=>x.kind==='entity'&&overlap(x,rhs)))return null;
  const n=read.n;let places=0,scale:Span|undefined;
  if(n.end!==rhs.end){
   if(n.consumedScale)return null;
   const suffix=trim(evidence.text,n.end,rhs.end),matches=evidence.lexical.filter(l=>l.kind==='unit'&&!l.quoted&&l.start===suffix.start&&l.end===suffix.end&&['scale_thousand','scale_million'].includes(l.key));
   if(matches.length!==1)return null;
   const token=matches[0]!;places=token.key==='scale_thousand'?3:6;scale=suffix;
  }
  const value=scaleExactRubles(n.value,places,v=>canonicalDecimal(v));
  if(value===null||!/^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,2})?$/u.test(value)||BigInt(calculatorRublesMinor(value))>calculatorMoneyInputMaximumMinor)return null;
  return freezeRecognitionValue({value,span:span(n.start,n.end),...(scale?{scale}:{}),currency:'unspecified' as const});
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

/** Standalone whole-operation predicate. Reuse the same maximal issued R18/R22
 * scalar and registered R23 scale evidence, but NOT the calculator's domain
 * cap: OperationsFilter uses nonnegative PostgreSQL BIGINT minor units. */
export function recognitionIssuedRubleThreshold(source: RecognitionExtractionSource, rhs: Span, budget: RecognitionWorkBudget) {
  if (!isIssuedRecognitionExtractionSource(source) || !bounded(rhs, source.evidence.text)) return null;
  const { text, lexical }=source.evidence;
  const value=singleIssuedScalar(source.evidence,rhs,budget);
  if(value.status!=='one')return null;
  const n=value.n, unit=trim(text,n.end,rhs.end);
  if(unit.end<=unit.start || /^[+−-]|^(?:плюс|минус)(?:\s|$)/iu.test(text.slice(n.start,n.end))) return null;
  const raw=text.slice(n.start,n.end);
  if(/[+−-]/u.test(raw)||lexical.some(x=>x.kind==='entity'&&overlap(x,rhs)))return null;
  const hits=lexical.filter(x=>{budget.tick();return x.kind==='unit'&&!x.quoted&&x.start===unit.start&&x.end===unit.end;});
  let places=0, currency=unit, scale:Span|undefined;
  if(!hits.length) {
    if(n.consumedScale)return null;
    const suffix=recognitionAbbreviatedMoneySuffixes(source,unit.start,budget).filter(x=>x.unit.end===rhs.end);
    if(suffix.length!==1||suffix[0]!.sourceUnit!=='RUB')return null;
    ({places,unit:currency,scale}=suffix[0]!);
  } else if(hits.some(x=>x.key!=='RUB')) return null;
  const minor=scaleExactRubles(n.value,places,decimal=>{
    const [whole,fraction='']=decimal.split('.');
    if(!whole||whole.length>17||fraction.length>2)return null;
    const amount=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
    return amount<=POSTGRES_BIGINT_MAX?String(amount):null;
  });
  return minor===null?null:{minor,value:span(n.start,n.end),unit:currency,...(scale?{scale}:{})};
}

/** The owning schedule grammar proves the physical header and each colon.
 * The month number itself doesn't contain a unit. Refuse anything except an
 * original positive decimal index (no signs, scale, unit or ordinal guess). */
export function proposeRecognitionScheduleMonthIndexAt(source:RecognitionExtractionSource,position:number,
  budget:RecognitionWorkBudget,rhs:Span,owner:RecognitionTimedSavingsOwner='savings_schedule'){
  if(!isIssuedRecognitionExtractionSource(source)||!schedulePosition(position)||!bounded(rhs,source.evidence.text))return null;
  try{
    budget.tick(rhs.end-rhs.start);
    const scalar=singleIssuedScalar(source.evidence,rhs,budget);
    const original=source.evidence.text.slice(rhs.start,rhs.end);
    if(scalar.status!=='one'||scalar.n.end!==rhs.end||scalar.n.value!==original||scalar.n.consumedScale||
      !/^[1-9][0-9]{0,2}$/u.test(original))return null;
    const path=indexedSchedulePath(position,'savings.additions.month'),registered=recognitionCalculatorSlot(timedSavingsKeys[owner],'registered',path,budget);
    if(registered?.slot.unit!=='schedule_month_index'||registered.slot.role!==path[2])return null;
    return freezeRecognitionValue({path,v:original,month:registered.decode(original) as number,span:{...rhs}});
  }catch(error){
    if(error instanceof RecognitionWorkLimit||error instanceof TypeError&&error.message==='ANALYZER_CALCULATOR_CODEC_INVALID')return null;
    throw error;
  }
}

export const savingsAlternativesLiteral=Object.freeze({
  executionKey:'exec:compute:savings:savings_alternatives',role:'budget.alternativePercent',
} as const);

/** A numeric value plus an explicit source unit for an already proved role.
 * Reads only the request's original extraction, never tokenizes a substring.
 * Does not prove a destination label, branch, intent or authority to execute. */
function namedFormulaOperand(d:Destination,kind:'money'|'count'){
 return d.mode==='hypothesis'&&d.variant==='registered'&&d.path.length===1&&
   (d.path[0]==='formula.operandA'||d.path[0]==='formula.operandB')&&d.executionKey==='exec:compute:financial_concept:custom_formula_'+kind;
}
function destIsInvestmentPercent(destination:Destination){
  return destination.mode==='hypothesis'&&destination.variant==='registered'&&destination.path.length===1&&
    (destination.executionKey==='exec:compute:investment:investment_change'&&destination.path[0]==='investment.changePercent'||
     destination.executionKey==='exec:compute:investment:real_return'&&
       (destination.path[0]==='investment.netReturn'||destination.path[0]==='investment.inflation'));
}
export function proposeRecognitionScalarAt(source: RecognitionExtractionSource, destination: Destination,
  budget: RecognitionWorkBudget, rhs: Span,
  noteUnqualifiedLoanRate?: (rate: RecognitionUnqualifiedLoanRate) => void) {
  if (!isIssuedRecognitionExtractionSource(source)) return unresolved('unissued_source');
  const { frame, evidence } = source;
  const { text } = evidence;
  const indexedAmount=(destination.executionKey===timedSavingsKeys.savings_schedule||destination.executionKey===timedSavingsKeys.bonus_goal)&&destination.variant==='registered'&&destination.path.length===3&&
    destination.path[0]==='savings.additions'&&schedulePosition(destination.path[1])&&destination.path[2]==='savings.additions.amount';
  const indexedTax=destination.executionKey==='exec:compute:tax:tax_by_rules'&&destination.variant==='registered'&&destination.path.length===3&&
    destination.path[0]==='tax.bands'&&schedulePosition(destination.path[1])&&destination.path[1]<20&&
    (destination.path[2]==='tax.bands.rate'||destination.path[2]==='tax.bands.upTo');
  const alternative=destination.executionKey===savingsAlternativesLiteral.executionKey&&destination.variant==='registered'&&
    destination.path.length===2&&destination.path[0]===savingsAlternativesLiteral.role&&
    (destination.path[1]===0||destination.path[1]===1||destination.path[1]===2);
  const indexedPriority=destination.executionKey==='exec:compute:budget:priority_allocation'&&destination.variant==='registered'&&
    destination.path.length===3&&destination.path[0]==='budget.allocationTargets'&&schedulePosition(destination.path[1])&&
    destination.path[1]<20&&destination.path[2]==='budget.allocationTargets.amount';
  const savingsRateDestination=destination.variant==='registered'&&destination.path.length===1&&destination.path[0]==='savings.annualRate'&&
    (destination.executionKey==='exec:compute:savings:savings_goal'||destination.executionKey==='exec:compute:savings:goal_term');
  const indexedDebt=destination.executionKey==='exec:compute:loan:debt_strategies'&&destination.variant==='registered'&&destination.path.length===3&&
    destination.path[0]==='loan.debts'&&typeof destination.path[1]==='number'&&Number.isSafeInteger(destination.path[1])&&
    destination.path[1]>=0&&destination.path[1]<12&&['loan.debtBalance','loan.debtRate','loan.minimumPayment'].includes(String(destination.path[2]));
  const indexedCalendar=destination.executionKey==='exec:compute:cashflow:cashflow_calendar'&&destination.variant==='registered'&&destination.path.length===3&&
    destination.path[0]==='calendar.entries'&&typeof destination.path[1]==='number'&&Number.isSafeInteger(destination.path[1])&&
    destination.path[1]>=0&&destination.path[1]<120&&destination.path[2]==='calendar.entries.amount';
  const nestedTaxBase=destination.executionKey==='exec:compute:tax:ru_securities_tax'&&destination.variant==='registered'&&destination.path.length===2&&
    destination.path[0]==='tax.securitiesTaxBase'&&['tax.confirmedBase','tax.income','tax.eligibleExpenses','tax.eligibleCarryoverLoss','tax.eligibleDeduction'].includes(String(destination.path[1]));
  const depositContractSchedule=destination.variant==='registered'&&destination.path.length===3&&
    (destination.executionKey==='exec:compute:deposit:deposit_contract_monthly'||destination.executionKey==='exec:compute:deposit:deposit_contract_daily')&&
    typeof destination.path[1]==='number'&&Number.isSafeInteger(destination.path[1])&&destination.path[1]>=0&&destination.path[1]<600&&
    (destination.path[0]==='deposit.rateSchedule'&&destination.path[2]==='deposit.rateSchedule.annualRate'||
      destination.path[0]==='deposit.contributionSchedule'&&destination.path[2]==='deposit.contributionSchedule.amount'||
      destination.executionKey==='exec:compute:deposit:deposit_contract_daily'&&destination.path[0]==='deposit.withdrawalSchedule'&&destination.path[2]==='deposit.withdrawalSchedule.amount');
  const accountSchedule=destination.variant==='direct'&&destination.executionKey==='exec:compute:savings_account:savings_account_contract'&&
    destination.path.length===3&&typeof destination.path[1]==='number'&&Number.isSafeInteger(destination.path[1])&&destination.path[1]>=0&&
    (destination.path[0]==='savings_account.rateSchedule'&&destination.path[1]<120&&
      ['savings_account.rateSchedule.annualRate','savings_account.rateSchedule.limit','savings_account.rateSchedule.excessRate'].includes(String(destination.path[2]))||
      (destination.path[0]==='savings_account.contributions'||destination.path[0]==='savings_account.withdrawals')&&destination.path[1]<600&&destination.path[2]===destination.path[0]+'.amount');
  const relatedDepositRate=destination.variant==='related_deposit_rate_changes'&&destination.executionKey==='exec:compute:deposit:deposit'&&destination.path.length===3&&
    destination.path[0]==='deposit.rateSchedule'&&typeof destination.path[1]==='number'&&Number.isSafeInteger(destination.path[1])&&destination.path[1]>=0&&destination.path[1]<60&&destination.path[2]==='deposit.rateSchedule.annualRate';
  const relatedInvestment=destination.variant==='related_investment_trajectory'&&destination.executionKey==='exec:compute:investment:investment_change';
  const annualChange=relatedInvestment&&destination.path.length===1&&destination.path[0]==='investment.changePercent';
  const trajectory=relatedInvestment&&destination.path.length===2&&destination.path[0]==='investment.trajectory'&&['investment.months','investment.monthlyAddition','investment.annualFee'].includes(String(destination.path[1]));
  const indexed=relatedDepositRate||trajectory||accountSchedule||depositContractSchedule||nestedTaxBase||indexedCalendar||indexedAmount||indexedTax||indexedPriority||indexedDebt||alternative;
  if (destination.mode !== 'hypothesis' || !indexed&&(destination.path.length!==1||typeof destination.path[0]!=='string') ||
      frame.requestId !== destination.frame.requestId || frame.basisDigest !== destination.frame.basisDigest ||
      frame.sourceDigest !== destination.frame.sourceDigest || !bounded(rhs, text)) return unresolved('unavailable_basis');
  try {
    budget.tick(rhs.end - rhs.start);
    const candidate=singleIssuedScalar(evidence,rhs,budget,
      {signedScenarioPercent:annualChange||destIsInvestmentPercent(destination)||namedFormulaOperand(destination,'money'),
       positiveFeeOperand:destination.variant==='registered'&&destination.executionKey==='exec:compute:fee:fee_tariff'&&destination.path.length===1&&
        (destination.path[0]==='scenario.percent'||destination.path[0]==='scenario.fixedFee'),
       dottedAlternativePercent:alternative||destination.variant==='registered'&&destination.executionKey==='exec:compute:fee:fee_tariff'&&destination.path.length===1&&
        destination.path[0]==='scenario.percent'&&/^[0-9]{1,2}\.[0-9]{1,2}\s*%$/u.test(evidence.text.slice(rhs.start,rhs.end))||savingsRateDestination&&(!!noteUnqualifiedLoanRate||!!destination.confirmKnownSavingsAnnualRate)});
    if(candidate.status!=='one')return candidate;
    const {n}=candidate;
    if(n.end>=rhs.end)return unresolved('incomplete_value');
    const key=destination.path[trajectory||nestedTaxBase?1:relatedDepositRate||accountSchedule||depositContractSchedule||indexedCalendar||indexedAmount||indexedTax||indexedPriority||indexedDebt?2:0] as string;
    const registered = recognitionCalculatorSlot(destination.executionKey, destination.variant, destination.path, budget,
      accountSchedule&&(key==='savings_account.rateSchedule.limit'||key==='savings_account.rateSchedule.excessRate')?'explicit_savings_tier':
      indexedTax&&key==='tax.bands.upTo'?'explicit_tax_cap_rubles':
       destination.executionKey==='exec:compute:fee:fee_tariff_bounded'&&key==='scenario.maximumFee'?'explicit_fee_cap_rubles':
       key==='scenario.yearDays'&&hasRecognitionDayBasisOwner(destination.executionKey)?'explicit_year_day_basis':undefined);
    if (!registered || registered.slot.role !== key) return unresolved('slot_or_unit');
    const {slot}=registered,slotUnit=slot.type==='enum'&&key==='scenario.yearDays'?'day':slot.unit;
    if(alternative&&(slot.type!=='percentage'||slot.unit!=='percent'||slot.cadence!=='specified_by_slot'))return unresolved('slot_or_unit');
    let unit = trim(text, n.end, rhs.end);
    const units = new Set<string>();
    let hasScaleToken=false;
    for (const lex of evidence.lexical) {
      budget.tick();
      if (lex.kind === 'entity' && overlap(lex, rhs)) return unresolved('entity_alternative');
      if (!lex.quoted && lex.kind === 'unit' && lex.start === unit.start) {
        if(lex.end===unit.end)units.add(lex.key);
        if(destination.allowAbbreviatedMoneyScale&&abbreviatedScales.has(lex.key))hasScaleToken=true;
      }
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
    let scaled:ReturnType<typeof recognitionAbbreviatedMoneySuffixes>[number]|undefined;
    if(!units.size&&hasScaleToken&&destination.variant==='registered'&&
       slot.type==='money'&&slot.unit==='RUB'&&!n.consumedScale){
      const suffixes=recognitionAbbreviatedMoneySuffixes(source,unit.start,budget).filter(x=>x.unit.end===rhs.end);
      if(suffixes.length===1){
        scaled=suffixes[0]!;
        unit=scaled.unit;
        units.add(scaled.sourceUnit);
      }
    }
    // A named count has two explicit operands of the same subtype. The
    // enclosing binder separately rejects operations mixed with item counts.
    if(!units.size&&namedFormulaOperand(destination,'count')&&slot.type==='integer'&&slot.unit==='count'&&
       /^(?:операция|операции|операций|штука|штуки|штук|шт\.?)$/iu.test(text.slice(unit.start,unit.end)))units.add('count');
    // A piece count is a count of the instrument, not positions, lots,
    // transactions or units of currency. No implicit lot multiplier.
    if(!units.size&&destination.executionKey==='exec:compute:bond:bond_risk'&&destination.variant==='registered'&&
       key==='bond.quantity'&&slot.type==='integer'&&slot.unit==='count'&&
       /^(?:облигация|облигации|облигаций|бумага|бумаги|бумаг|штука|штуки|штук|шт\.?)$/iu.test(text.slice(unit.start,unit.end)))units.add('count');
    if(units.size!==1)return unresolved('slot_or_unit');
    const sourceUnit = [...units][0]!;
    const normalization = destination.normalizationScope && sourceUnit !== slot.unit ?
      registeredRecognitionLiteralNormalization({executionKey:destination.executionKey,variant:destination.variant,
        role:key,slot,sourceUnit,decimal:n.value,consumedScale:n.consumedScale,scope:destination.normalizationScope}) : null;
    if(normalization?.normalization==='explicit_zero_fixed_loan_rate_invariant'||
       normalization?.normalization==='explicit_zero_fixed_savings_goal_rate_invariant'||
       normalization?.normalization==='explicit_zero_goal_term_rate_invariant'||
       normalization?.normalization==='explicit_zero_savings_schedule_rate_invariant'||normalization?.normalization==='explicit_zero_bonus_goal_rate_invariant'){
      // An explicit cadence belongs to the entire literal, even if a caller
      // offered the shorter bare-percent prefix while testing role boundaries.
      if(hasRateCadence(source,unit,budget))return unresolved('explicit_rate_unit_outside_span');
    }
    const loanRate=destination.executionKey==='exec:compute:loan:loan'&&destination.variant==='registered'&&
      key==='loan.annualRate'&&slot.type==='percentage'&&slot.unit==='percent_per_year'&&slot.cadence==='year';
    const goalRate=savingsRateDestination&&key==='savings.annualRate'&&slot.type==='percentage'&&slot.unit==='percent_per_year'&&slot.cadence==='year';
    if(noteUnqualifiedLoanRate&&(loanRate||goalRate)&&sourceUnit==='percent'&&!normalization&&!n.consumedScale){
      if(hasRateCadence(source,unit,budget))return unresolved('explicit_rate_unit_outside_span');
      const value=canonicalDecimal(n.value);
      // Only ask when any exact same-number annual reply could be admitted.
      // Checking representability does not put this value in an annual slot.
      if(calculatorRateBasisPoints(value)>0n)noteUnqualifiedLoanRate(freezeRecognitionValue({value,unit:'percent',cadence:'unknown',
        spans:{value:span(n.start,n.end),unit}}));
    }
    const cadencePolicy=Object.hasOwn(monthlyCadencePolicies,destination.executionKey)?
      monthlyCadencePolicies[destination.executionKey as keyof typeof monthlyCadencePolicies]:
      isRegisteredMonthlyFinanceRole(key)&&destination.path.length===1?{role:key,normalization:registeredMonthlyFinanceRolePolicy}:undefined;
    const cadenceFromLabel=!scaled&&slot.type==='money'&&slot.cadence==='month'&&sourceUnit==='RUB'&&
      cadencePolicy?.role===key&&slot.role===key&&destination.variant==='registered'&&destination.cadenceRoleSpan&&
      ownsMonthlyCadence(source,destination.cadenceRoleSpan,rhs,unit,cadencePolicy.role,budget)?cadencePolicy.normalization:null;
    if (slot.type === 'money') {
      if (slot.unit !== 'RUB' || (slot.cadence === 'month' ? sourceUnit !== 'money_per_month' && !cadenceFromLabel :
        slot.cadence !== 'specified_by_slot' || sourceUnit !== 'RUB')) return unresolved('money_unit_or_cadence');
    } else if (sourceUnit !== slotUnit && !normalization&&!(annualChange&&slot.type==='percentage'&&slotUnit==='percent'&&sourceUnit==='percent_per_year')) return unresolved('unit_mismatch');
    const normalized = slot.type === 'money'
      ? (namedFormulaOperand(destination,'money')&&n.value.startsWith('-')&&slot.runtimeConstraints?.pattern==='^-?(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'
          ? (scaled?null:String(-BigInt(calculatorRublesMinor(n.value.slice(1)))))
          : scaled ? scaleExactRubles(n.value,scaled.places) : calculatorRublesMinor(n.value))
      : normalization?.canonical ??
      (((destination.confirmKnownLoanAnnualRate&&loanRate||destination.confirmKnownSavingsAnnualRate&&goalRate)&&sourceUnit==='percent_per_year'||indexedTax&&key==='tax.bands.rate'&&sourceUnit==='percent')&&
        !n.consumedScale?canonicalDecimal(n.value):n.value);
    if(normalized===null)return unresolved('invalid_value');
    const decoded = registered.decode(normalized);
    return freezeRecognitionValue({ status: 'scalar_proposal' as const, frame: { requestId: frame.requestId, sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest },
      executionKey: destination.executionKey, variant: destination.variant, path: [...destination.path], role: key,
      normalizedValue: normalized, legacyValue: decoded, sourceUnit, slotUnit, cadence: slot.cadence ?? null,
      ...(normalization ? {normalization:normalization.normalization} : scaled ? {normalization:abbreviatedMoneyScalePolicy} :
        cadenceFromLabel ? {normalization:cadenceFromLabel} : {}),
      consumedScale: n.consumedScale||!!scaled, spans: { value: span(n.start, n.end), ...(scaled?{scale:scaled.scale}:{}), unit } });
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return unresolved('work_limit');
    if (error instanceof TypeError && ['CALCULATOR_INPUT_INVALID', 'ANALYZER_CALCULATOR_CODEC_INVALID'].includes(error.message))
      return unresolved('invalid_value');
    throw error;
  }
}

/** Exact owned finite RUB cell for a complete hypothetical calculation. A
 * caller still proves the entire role/field or current signed edit. An exact
 * value from the registered slot cannot consume a recurring-money prefix or
 * introduce a Ref. The shared R22/R23 proposal applies at most one scale. */
export function proposeRecognitionFiniteRubleAmountAt(source:RecognitionExtractionSource,
  destination:Pick<Destination,'executionKey'|'path'>,budget:RecognitionWorkBudget,rhs:Span){
  const amount=proposeRecognitionScalarAt(source,{...destination,frame:source.frame,variant:'registered',
    mode:'hypothesis',allowAbbreviatedMoneyScale:true},budget,rhs);
  if(amount.status!=='scalar_proposal'||amount.sourceUnit!=='RUB'||amount.slotUnit!=='RUB'||
     amount.cadence!=='specified_by_slot'||typeof amount.normalizedValue!=='string')return null;
  try{
    const {text,lexical}=source.evidence,unit=amount.spans.unit;
    let next=unit.end;
    while(next<text.length&&horizontal.test(text[next]!)){budget.tick();next++;}
    for(const token of lexical){
      budget.tick();
      if(token.kind==='unit'&&!token.quoted&&recurringUnits.has(token.key)&&
         (token.start===unit.start&&token.end>unit.end||token.start===next))return null;
    }
    return amount;
  }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

/** Entire labeled assignment. The protocol may allow a space after the complete
 * dictionary label. Scalar proposals do not authorize execution. */
export function proposeRecognitionLiteral(source: RecognitionExtractionSource,
  destination: Destination, budget: RecognitionWorkBudget, {allowSpaceSeparator=false}={}) {
  if (!isIssuedRecognitionExtractionSource(source)) return unresolved('unissued_source');
  const { text, syntax, lexical } = source.evidence;
  const colon = text.indexOf(':');
  if (colon===0 || colon!==text.lastIndexOf(':') || (colon<0&&!allowSpaceSeparator) ||
      syntax.length || destination.path.length!==1) return unresolved('not_one_assignment');
  try {
    budget.tick(text.length);
    let split=colon;
    if(colon<0){
      const whole=trim(text,0,text.length);
      for(const token of lexical){
        budget.tick();
        if(!token.quoted&&token.kind==='parameter'&&token.start===whole.start&&token.end<whole.end&&
           horizontal.test(text[token.end]!))split=Math.max(split,token.end);
      }
      if(split<=whole.start)return unresolved('not_one_assignment');
    }
    const label = trim(text, 0, split), rhs = trim(text, colon<0?split:colon+1, text.length);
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
