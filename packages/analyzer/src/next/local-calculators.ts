import {savedComparison} from './saved-scenario-comparison.ts';
import {stripRetainedFields} from './condition-coverage.ts';
import {cashBufferLexical} from '../cash-buffer-lexical.ts';
import {expressionLabels,expressionPatch} from './financial-expression.ts';
import {isExtendedDecisionKind,extendedDecisionLabels} from './extended-financial-decisions.ts';
import {decisionCalculatorKinds,decisionScenarioMetadata} from './decision-scenario-calculators.ts';
import {scalarContextIntent} from './scalar-context.ts';
import {independentReportClauses,explicitNewTaskBody,freshTaskParsingState,maxCompositionSections} from './independent-composition.ts';
import {assertClosedSchema} from '../closed-schema.ts';
import {localExplicitDecisionProof} from './explicit-decision-proof.ts';
import {isExplicitDecisionKind,explicitDecisionLabels} from './explicit-decision-calculator.ts';
import {localDepositContractProof} from './deposit-contract-proof.ts';
import {depositContractLabels,isDepositContractKind} from '../deposit-contract-calculator.ts';
import {calculateFinancial,calculatorCapabilities,calculatorRublesMinor,defaultDepositMonthlyAdditionRubles,parseCalculatorInput} from '../calculators.ts';
import type {CalculatorInput,LoanInput} from '../calculators.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {savingsGoalLexical} from '../savings-goal-lexical.ts';
import {cashScheduleLexical} from './cash-schedule-lexical.ts';
import {localLoanMonths,localLoanRate,localLoanTerms} from '../local-plan.ts';
import {intentVersion} from './intent.ts';
import type {Binding,CalculationParameters,SimpleIntent} from './intent.ts';
import type {State} from './tasks.ts';
import {compositionPendingTarget} from './tasks.ts';
import {foldSource} from './source-literals.ts';
import {contextualRate} from './contextual-rate.ts';
import {resolveLexeme} from './lexicon.ts';
import {asksForCapitalizationComparison} from './source-intent.ts';
import {explicitlyWithoutDepositContributions,requiredCalculatorFields} from './calculation.ts';
import {scalarClarificationEdits,resolveScalarClarification,sameScalar,registeredScalarValue} from './clarification-scalars.ts';
import {preservesCompositionClarification} from './clarification-guard.ts';

import type {CalendarEntry,CalendarAmendment} from '../cashflow-calendar.ts';

type Values=Record<string,unknown>;
type Parse=(literal:string)=>unknown;
type Field=readonly [key:string,label:string,parse:Parse];
type Calculator={kind:CalculatorInput['kind'];names:readonly string[];fields:readonly Field[];requiredPhrases?:readonly string[]};

function money(value:string):string|null{
 try{
  const minor=BigInt(parseMoneyLiteral(value));
  if(minor<0n||minor>1_000_000_000_000_000n)return null;
  const remainder=minor%100n;
  return (minor/100n).toString()+(remainder?'.'+remainder.toString().padStart(2,'0'):'');
 }catch{return null;}
}
function months(value:string):number|null{
 const result=localLoanMonths(value);
 return result!==null&&result>=1&&result<=600?result:null;
}
function signedRate(value:string):string|null{
 const sign=/^(?:минус |[-−])/u.exec(value);
 const rate=localLoanRate(value.slice(sign?.[0].length??0));
 return rate===null?null:sign&&!/^0(?:\.0+)?$/u.test(rate)?'-'+rate:rate;
}
function capitalization(value:string){
 if(/^(?:да|ежемесячная|ежемесячно)$/u.test(value))return true;
 if(/^(?:нет|без капитализации)$/u.test(value))return false;
 return null;
}
function list<T>(text:string,parse:(part:string)=>T|null,max:number):T[]|null{
 const parts=text.split(/\s*\/\s*/u);
 if(!parts.length||parts.length>max)return null;
 const result:T[]=[];
 for(const part of parts){const parsed=parse(part);if(parsed===null)return null;result.push(parsed);}
 return result;
}
function taxBands(value:string){
 return list(value,part=>{
  const match=/^(?:до (.+?)|остальное)\s+(?:[—–-]\s+)?(\d+(?:[.,]\d{1,2})?\s*%)$/u.exec(part);
  if(!match)return null;
  const limit=match[1]?money(match[1]):null,rate=localLoanRate(match[2]!);
  if(match[1]&&limit===null||rate===null)return null;
  return {upToRubles:limit,ratePercent:rate};
 },20);
}
function contributions(value:string){
 return list(value,part=>{
  const match=/^(\d{1,3})\s*[:=]\s*(.+)$/u.exec(part);
  if(!match)return null;
  const month=Number(match[1]),amount=money(match[2]!);
  return month>=1&&month<=600&&amount!==null?{month,amountRubles:amount}:null;
 },120);
}
function prepayments(value:string){
 return list(value,part=>{
  const match=/^(\d{1,3})\s*[:=]\s*(.+?) (уменьшить срок|уменьшить платеж)$/u.exec(part);
  if(!match)return null;
  const month=Number(match[1]),amount=money(match[2]!);
  return month>=1&&month<=600&&amount!==null&&amount!=='0'?
   {month,amountRubles:amount,strategy:match[3]==='уменьшить срок'?'reduce_term':'reduce_payment'}:null;
 },120);
}
function rateChanges(value:string){
 return list(value,part=>{
  const match=/^(\d{1,3})\s*[:=]\s*(.+)$/u.exec(part);
  if(!match)return null;
  const month=Number(match[1]),rate=localLoanRate(match[2]!);
  return month>=1&&month<=600&&rate!==null?{month,annualRatePercent:rate}:null;
 },60);
}
function calendarEntries(value:string):CalendarEntry[]|null{
 if(value==='нет'||value==='нет событий')return [];
 return list(value,part=>{
  const [label,role,status,first,amount,repetition,...extra]=part.split(/\s*\|\s*/u);
  if(!label||label.length>80||!role||!status||!first||!amount||extra.length)return null;
  const kind=({доход:'income',обязательный:'mandatory',необязательный:'discretionary',накопления:'savings'} as Record<string,CalendarEntry['kind']>)[role];
  const certainty=status==='подтверждено'?'confirmed':status==='условно'?'conditional':null;
  const firstDate=day(first),amountRubles=money(amount);
  if(!kind||!certainty||!firstDate||!amountRubles||amountRubles==='0')return null;
  const base={label,kind,certainty,firstDate,amountRubles} as const;
  if(repetition==='разово')return {...base,repeat:'once'};
  if(!repetition)return null;
  const m=/^каждые? (\d{1,3}) (день|дня|дней|месяц|месяца|месяцев) до (\d{4}-\d{2}-\d{2})(?: (по дню|конец месяца))?$/u.exec(repetition);
  if(!m)return null;
  const interval=Number(m[1]),endDate=day(m[3]!);
  if(!endDate||interval<1||interval>366)return null;
  if(m[2]!.startsWith('месяц'))return m[4]?{...base,repeat:'months',interval,endDate,dayRule:m[4]==='по дню'?'anchor':'end_of_month'}:null;
  return m[4]?null:{...base,repeat:'days',interval,endDate};
 },120);
}
const annual:Field=['annualRatePercent','ставка',localLoanRate];
const term:Field=['months','срок',months];
const initial:Field=['initialRubles',savingsGoalLexical.fields.initialRubles,money];
const target:Field=['targetRubles',savingsGoalLexical.fields.targetRubles,money];
const addition:Field=['monthlyAdditionRubles',savingsGoalLexical.fields.monthlyAdditionRubles,money];
const payment:Field=['monthlyPaymentRubles','ежемесячный платеж',money];
const principal:Field=['principalRubles','сумма',money];
const expense:Field=['monthlyExpensesRubles',cashBufferLexical.fields.monthlyExpensesRubles,money];
const available:Field=['availableRubles',cashBufferLexical.fields.availableRubles,money];
const capital:Field=['capitalization','капитализация',capitalization];
const fees:Field=['feesRubles','комиссии',money];
const tax:Field=['taxRubles','налог',money];
const income:Field=['monthlyIncomeRubles','ежемесячные доходы',money];
const days=(value:string)=>/^\d{1,4} (?:день|дня|дней)$/u.test(value)?Number(value.split(' ')[0]):null;
function day(value:string){
 if(!/^\d{4}-\d{2}-\d{2}$/u.test(value))return null;
 const date=new Date(value+'T00:00:00Z');
 return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===value?value:null;
}
function debtItems(value:string){
 return list(value,part=>{
  const fields=/^(.+?) под (.+?) минимум (.+)$/u.exec(part);
  if(!fields)return null;
  const balanceRubles=money(fields[1]!),annualRatePercent=localLoanRate(fields[2]!),minimumRubles=money(fields[3]!);
  return balanceRubles!==null&&annualRatePercent!==null&&minimumRubles!==null?{balanceRubles,annualRatePercent,minimumRubles}:null;
 },12);
}
function debts(value:string){const parsed=debtItems(value);return parsed&&parsed.length>=2?parsed:null;}
function bondCouponSchedule(value:string){
 const parts=value.split(/\s*\/\s*/u);
 if(parts.length!==5)return null;
 const firstDate=day(parts[0]!),lastDate=day(parts[1]!),interval=/^(\d{1,3}) (день|дня|дней|месяц|месяца|месяцев)$/u.exec(parts[2]!);
 const amountRubles=money(parts[3]!),dayRule=parts[4]==='по дню'?'anchor':parts[4]==='конец месяца'?'end_of_month':null;
 return firstDate&&lastDate&&interval&&amountRubles!==null&&dayRule?{firstDate,lastDate,interval:Number(interval[1]),intervalUnit:interval[2]!.startsWith('месяц')?'months':'days',dayRule,amountRubles}:null;
}
function documentedSecuritiesBase(value:string){
 const parts=value.split(/\s*\/\s*/u);
 if(parts.length!==4)return null;
 const [incomeRubles,eligibleExpensesRubles,eligibleCarryoverLossRubles,eligibleDeductionRubles]=parts.map(money);
 return incomeRubles!==null&&eligibleExpensesRubles!==null&&eligibleCarryoverLossRubles!==null&&eligibleDeductionRubles!==null?{mode:'documented_components',incomeRubles,eligibleExpensesRubles,eligibleCarryoverLossRubles,eligibleDeductionRubles}:null;
}
function confirmedSecuritiesBase(value:string){const baseRubles=money(value);return baseRubles===null?null:{mode:'confirmed_base',baseRubles};}
function bondSnapshot(value:string){
 const parts=value.split(/\s*\/\s*/u);
 if(parts.length!==6)return null;
 const asOf=day(parts[0]!),none=(v:string)=>v==='нет данных'||v==='неизвестно';
 const rate=(v:string)=>none(v)?null:localLoanRate(v),num=(v:string)=>/^\d{1,10}(?: (?:шт\.?|бумаг))?$/u.test(v)?Number(v.split(' ')[0]):null;
 const bidPercent=rate(parts[1]!),askPercent=rate(parts[2]!),bidQuantity=none(parts[3]!)?null:num(parts[3]!),averageDailyQuantity=none(parts[4]!)?null:num(parts[4]!),averageDays=/^\d{1,3} (?:день|дня|дней)$/u.test(parts[5]!)?Number(parts[5]!.split(' ')[0]):null;
 if(!asOf||averageDays===null||[bidPercent,askPercent,bidQuantity,averageDailyQuantity].some((v,i)=>v===null&&!none(parts[i+1]!)))return null;
 return {asOf,bidPercent,askPercent,bidQuantity,averageDailyQuantity,averageDays};
}
function bondRating(value:string){
 const parts=value.split(/\s*\/\s*/u);if(parts.length!==3)return null;
 const agency=({акра:'acra','эксперт ра':'expert_ra',нкр:'nkr',нра:'nra',другое:'other'} as Record<string,string>)[parts[0]!],asOf=day(parts[2]!);
 return agency&&asOf&&/^[a-z0-9а-я+(). -]{1,24}$/u.test(parts[1]!)?{agency,grade:parts[1]!,asOf}:null;
}
function bondEvents(value:string){
 if(value==='нет'||value==='без выплат')return [];
 return list(value,part=>{
  const match=/^(\d{4}-\d{2}-\d{2})\s*[:=]?\s+(.+)$/u.exec(part);
  if(!match)return null;const date=day(match[1]!),amountRubles=money(match[2]!);
  return date&&amountRubles!==null&&amountRubles!=='0'?{date,amountRubles}:null;
 },600);
}
const omittedTax=Symbol('explicitly omitted tax');
const nullableTax=(value:string)=>value==='не учитывать'||value==='не задан'?omittedTax:localLoanRate(value);
const parsedField=(value:unknown)=>value===omittedTax?null:value;
function bondDepositComparison(value:string){
 const parts=value.split(/\s*\/\s*/u);
 if(parts.length!==3)return null;
 const annualRatePercent=localLoanRate(parts[0]!),feesRubles=money(parts[1]!),tax=nullableTax(parts[2]!);
 return annualRatePercent!==null&&feesRubles!==null&&tax!==null?{annualRatePercent,feesRubles,taxPercent:parsedField(tax)}:null;
}
// Field readers are shared by initial full-object parsing and subsequent
// surgical patches. Keep the instrument outside the mutable subfields.
const portfolioFieldReaders:readonly Field[]=[
 ['taxRatePercent','налог',localLoanRate],['inflationPercent','инфляция',localLoanRate],
 ['coupons','купоны',contributions],
 ['couponTreatment','режим купонов',v=>v==='отдельно'?'cash':v==='реинвестировать'?'reinvest':null],
 ['returnBasis','база доходности',v=>v==='без купонов'?'price':null],
 ['priceShocks','изменения цены',v=>list(v,part=>{const match=/^(\d{1,3})\s*[:=]\s*(.+)$/u.exec(part);if(!match)return null;const changePercent=signedRate(match[2]!),month=Number(match[1]);return month>=1&&month<=600&&changePercent!==null?{month,changePercent}:null;},120)],
];
function portfolioTerms(value:string){
 const parts=value.split(/\s*\|\s*/u);
 if(parts.length<1||parts.length>7)return null;
 const instrument=({деньги:'cash',вклад:'deposit',портфель:'portfolio'} as Record<string,string>)[parts[0]!];
 if(!instrument)return null;
 const out:Record<string,unknown>={instrument};
 for(const part of parts.slice(1)){
  const [label,...rest]=part.split(':'),field=portfolioFieldReaders.find(f=>f[1]===label);
  if(!field||Object.hasOwn(out,field[0]))return null;
  const parsed=field[2](rest.join(':').trim());
  if(parsed===null||parsed===undefined)return null;
  out[field[0]]=parsed;
 }
 return out;
}
function cashEvents(value:string){
 return list(value,part=>{
  const fields=/^(\d{4}-\d{2}-\d{2}) (доход|расход) (.+)$/u.exec(part);
  if(!fields)return null;
  const date=day(fields[1]!),amountRubles=money(fields[3]!);
  return date&&amountRubles!==null?{date,kind:cashScheduleLexical.eventKinds[fields[2] as keyof typeof cashScheduleLexical.eventKinds],amountRubles}:null;
 },64);
}
const boundedCount=(value:string,max:number)=>{const m=/^(\d{1,4})(?: (?:недел\p{L}*|раз|достав\p{L}*))?$/u.exec(value);const n=m?Number(m[1]):NaN;return Number.isSafeInteger(n)&&n>=0&&n<=max?n:null;};
const calculators:readonly Calculator[]=[
 // Registration supplies the heading, all field labels and typed parser.
 ...Object.entries(decisionScenarioMetadata).map(([kind,meta]):Calculator=>({
  kind:kind as CalculatorInput['kind'],names:meta.names,
  fields:Object.entries(meta.fields).map(([key,labels]):Field=>[key,labels[0]!,literal=>registeredScalarValue(kind,key,literal,true)]),
 })),
 
 {kind:'goal_budget_gap',names:['цель и бюджет','сравнение бюджета с планом накоплений'],fields:[target,initial,annual,term,income,expense,['monthlyOtherCommitmentsRubles','дополнительные обязательства в месяц',money]]},
 {kind:'loan_budget',names:['новый кредит и бюджет','новый кредит после обычных трат'],fields:[principal,annual,term,income,['monthlyCashExpensesRubles','кассовые ежемесячные расходы',money],['monthlyInsuranceRubles','ежемесячная страховка',money],['upfrontFeesRubles','разовые комиссии',money],['payment','схема',v=>v==='аннуитетная'||v==='аннуитетный'?'annuity':v==='дифференцированная'||v==='дифференцированный'?'differentiated':null]]},
 {kind:'delivery_savings',names:['экономия на доставке','замена доставок'],fields:[['deliveryRubles','стоимость доставки',money],['replacementRubles','стоимость замены',money],['weeklyCount','доставок в неделю',v=>boundedCount(v,1000)],['weeks','недель',v=>{const n=boundedCount(v,520);return n===0?null:n;}]]},
 {kind:'transit_savings',names:['такси или проездной','замена такси проездным'],fields:[['taxiRubles','такси в месяц',money],['transitRubles','проездной в месяц',money],['residualTaxiRubles','оставшееся такси в месяц',money],term]},
 {kind:'savings_alternatives',names:['три сценария экономии','три варианта экономии'],fields:[['baseRubles','сумма',money],['percentA','первый процент',localLoanRate],['percentB','второй процент',localLoanRate],['percentC','третий процент',localLoanRate]]},
 {kind:'bonus_goal',names:['ежемесячный взнос с премиями','цель с премиями'],fields:[target,initial,annual,term,['additions','премии в конце месяца',v=>v==='нет'?[]:contributions(v)]]},
 {kind:'income_allocation',names:['распределение дохода по целям','распределение зарплаты между резервом и целью'],fields:[income,expense,['reserveTargetRubles','взнос в резерв',money],['goalTargetRubles','взнос на цель',money]]},
 {kind:'fee_tariff',names:['сверка комиссии по тарифу','проверка комиссии по заданному тарифу'],fields:[['baseRubles','сумма операции',money],['percent','процент комиссии',localLoanRate],['fixedFeeRubles','фиксированная комиссия',money],['actualFeeRubles','фактическая комиссия',money]]},
 {kind:'loan',names:['кредит'],fields:[principal,annual,term,
  ['payment','схема',v=>v==='аннуитетная'||v==='аннуитетный'?'annuity':v==='дифференцированная'||v==='дифференцированный'?'differentiated':null],
  ['prepayments','досрочные взносы',prepayments],['rateChanges','изменения ставки',rateChanges],
 ]},
 {kind:'deposit',names:['вклад'],fields:[principal,annual,term,['capitalization','капитализация',capitalization],addition]},
 {kind:'deposit_net',names:['чистый доход по вкладу'],fields:[principal,annual,term,capital,addition,fees,tax]},
 {kind:'deposit_early_close',names:['досрочное закрытие вклада'],fields:[principal,annual,term,capital,
  ['elapsedMonths','прошло',months],['earlyRatePercent','ставка при закрытии',localLoanRate],['earlyCapitalization','капитализация при закрытии',capitalization],fees,
 ]},
 {kind:'savings_rate_change',names:['смена ставки накопительного счета'],fields:[['principalRubles','остаток',money],annual,
  ['newRatePercent','новая ставка',localLoanRate],['daysBefore','до изменения',days],['daysAfter','после изменения',days],['yearDays','база',days],
 ]},
 {kind:'deposit_or_prepay',names:['вклад или досрочное погашение'],fields:[['principalRubles','сумма кредита',money],['annualRatePercent','ставка кредита',localLoanRate],term,
  ['cashRubles','доступная сумма',money],['depositRatePercent','ставка вклада',localLoanRate],capital,fees,tax,
 ]},
 {kind:'cash_runway',names:cashBufferLexical.titles.cash_runway,fields:[initial,expense]},
 {kind:'rent_increase',names:['повышение аренды'],fields:[initial,income,expense,['currentRentRubles','прежняя аренда',money],['newRentRubles','новая аренда',money],term]},
 {kind:'real_return',names:['реальная доходность'],fields:[['netReturnPercent','чистая доходность',signedRate],['inflationPercent','инфляция',signedRate]]},
 {kind:'loan_capacity',names:['доступная сумма кредита'],fields:[payment,annual,term]},
 {kind:'loan_term',names:['срок погашения кредита','кредитка с фиксированным минимальным платежом'],fields:[principal,annual,payment]},
 {kind:'savings_goal',names:savingsGoalLexical.titles,fields:[target,initial,annual,term]},
 {kind:'goal_term',names:savingsGoalLexical.termTitles,fields:[target,initial,annual,addition]},
 {kind:'refinance',names:['рефинансирование'],fields:[
  ['principalRubles','остаток',money],['currentRatePercent','текущая ставка',localLoanRate],['currentMonths','оставшийся срок',months],
  ['newRatePercent','новая ставка',localLoanRate],['newMonths','новый срок',months],['upfrontFeesRubles','разовые расходы',money],
 ]},
 {kind:'secured_loan',names:['ипотека','автокредит'],fields:[
  ['priceRubles','цена',money],['downPaymentRubles','первоначальный взнос',money],annual,term,
  ['upfrontFeesRubles','разовые комиссии',money],['monthlyInsuranceRubles','ежемесячная страховка',money],
 ]},
 {kind:'card_grace',names:['льготный период кредитки','льготный период кредитной карты'],fields:[
  ['statementRubles','по выписке',money],['alreadyPaidRubles','уже внесено',money],
  ['graceThrough','оплатить до',day],['asOf','на дату',day],
 ]},
 {kind:'income_stress',names:['сценарий снижения дохода'],fields:[
  initial,['monthlyIncomeRubles','ежемесячные доходы',money],expense,
  ['incomeDropPercent','снижение дохода',localLoanRate],term,
 ]},
 {kind:'debt_strategies',names:['очередность погашения долгов'],fields:[
  ['monthlyBudgetRubles','бюджет на месяц',money],['debts','долги',debts],
 ]},
 {kind:'cashflow_calendar',names:['календарь денежных потоков','план денежных потоков','календарь обязательств'],fields:[initial,['asOf','начиная с',day],['through','по дату',day],['reserveRubles','резерв',money],['planCoverage','полнота плана',v=>v==='все события указаны'?'declared_complete':v==='частичный'?'partial':null],['entries','события',calendarEntries]]},
 {kind:'cash_schedule',names:cashScheduleLexical.titles,fields:[
  ['initialRubles',cashScheduleLexical.fields.initialRubles,money],['asOf',cashScheduleLexical.fields.asOf,day],
  ['through',cashScheduleLexical.fields.through,day],['events',cashScheduleLexical.fields.events,cashEvents],
 ]},
 {kind:'affordability',names:['доступность покупки','покупка'],fields:[
  ['priceRubles','цена',money],available,['monthlyIncomeRubles','ежемесячные доходы',money],expense,
  ['reserveRubles','резерв',money],['months','горизонт',months],
 ]},
 {kind:'reserve',names:cashBufferLexical.titles.reserve,fields:[expense,['reserveMonths',cashBufferLexical.fields.reserveMonths,months],available]},
 {kind:'percentage',names:['процент от суммы'],fields:[['baseRubles','сумма',money],['percent','процент',localLoanRate]]},
 {kind:'investment_change',names:['сценарий вложения'],fields:[initial,['changePercent','изменение стоимости',signedRate],['feesRubles','комиссии',money]]},
 {kind:'portfolio_cashflow',names:['инвестиционная траектория','инвестиционный денежный поток'],fields:[initial,['changePercent','годовая доходность',signedRate],['feesRubles','комиссия при выходе',money],term,addition,['annualFeePercent','годовая комиссия',localLoanRate],['cashflow','условия выплат',portfolioTerms]]},
 {kind:'ru_deposit_tax',names:['ндфл с процентов по вкладам','налог с процентов по вкладам','налог на вклады'],fields:[
  ['taxYear','налоговый год',v=>/^20\d{2}$/u.test(v)?Number(v):null],['residency','статус',v=>v==='резидент рф'||v==='налоговый резидент рф'?'resident':v==='нерезидент рф'||v==='налоговый нерезидент рф'?'nonresident':null],
  ['eligibleInterestRubles','учитываемые проценты по всем банкам',money],['eligibleCarryoverRubles','применимый остаток превышения',money],['otherAggregateBaseRubles','прочая налоговая база по пункту 6 статьи 210',money],['otherAggregateBaseRubles','прочая соответствующая налоговая база',money],['appliedDeductionRubles','подтвержденный применимый вычет',money]
 ]},
 {kind:'ru_securities_tax',names:['ндфл с ценных бумаг','налог с ценных бумаг','налог по операциям с ценными бумагами'],fields:[
  ['taxYear','налоговый год',v=>/^20\d{2}$/u.test(v)?Number(v):null],['residency','статус',v=>v==='резидент рф'||v==='налоговый резидент рф'?'resident':null],
  ['securitiesTaxBase','подтвержденная база',confirmedSecuritiesBase],['securitiesTaxBase','документированный состав базы',documentedSecuritiesBase],
  ['otherAggregateBaseRubles','прочая налоговая база по пункту 6 статьи 210',money],['withheldRubles','удержано по этой базе',money]
 ]},
 {kind:'bond_risk',names:['риск облигаций','ликвидность облигаций','стресс сценарий облигаций'],fields:[
  ['quantity','количество',v=>/^\d{1,8}(?: (?:шт\.?|бумаг|облигаций))?$/u.test(v)?Number(v.split(' ')[0]):null],['nominalRubles','оставшийся номинал',money],
  ['referencePricePercent','базовая чистая цена',localLoanRate],['priceDropPercent','падение цены',localLoanRate],['recoveryPercent','возмещение при дефолте',localLoanRate],
  ['quoteSnapshot','снимок котировок',bondSnapshot],['rating','рейтинг',bondRating]
 ]},
 {kind:'bond_cashflow',names:['облигации','расчет облигаций','денежные потоки облигаций'],fields:[
  ['quantity','количество',v=>/^\d{1,8}(?: (?:шт\.?|бумаг|облигаций))?$/u.test(v)?Number(v.split(' ')[0]):null],
  ['nominalRubles','номинал',money],['purchaseDate','дата покупки',day],['exitDate','дата выхода',day],
  ['purchasePricePercent','чистая цена покупки',localLoanRate],['purchaseAccruedRubles','нкд при покупке',money],
  ['exitKind','выход',v=>v==='продажа'?'sale':v==='погашение'?'redemption':null],['exitPricePercent','чистая цена выхода',localLoanRate],['exitAccruedRubles','нкд при выходе',money],
  ['entryFeesRubles','комиссия покупки',money],['exitFeesRubles','комиссия выхода',money],
  ['coupons','купоны на бумагу',bondEvents],['couponSchedule','купонный график',bondCouponSchedule],['redemptions','амортизация на бумагу',bondEvents],
  ['couponTaxPercent','условный налог с купонов',nullableTax],['capitalTaxPercent','условный налог с результата',nullableTax],
  ['depositComparison','сравниваемый вклад',bondDepositComparison]
 ]},
 {kind:'deposit_bond',names:['вклад и облигации','сравни вклад и облигации'],fields:[principal,term,
  ['depositPayoutRubles','выплаты по вкладу',money],['depositCostsRubles','расходы по вкладу',money],
  ['bondPayoutRubles','выплаты по облигациям',money],['bondCostsRubles','расходы по облигациям',money]]},
 {kind:'tax_by_rules',names:['налог по заданным правилам'],fields:[
  ['incomeRubles','доход',money],['exemptionRubles','необлагаемая сумма',money],
  ['rounding','округление',v=>v==='до копеек'?'kopeck':v==='до рубля'?'ruble':null],['bands','ступени',taxBands],
 ]},
 {kind:'insurance_case',names:['страховой сценарий'],requiredPhrases:['событие признано страховым','других исключений нет'],fields:[
  ['premiumRubles','премия',money],['insuredLimitRubles','лимит',money],['deductibleRubles','франшиза',money],
  ['deductibleKind','вид франшизы',v=>v==='условная'?'conditional':v==='безусловная'?'unconditional':null],['lossRubles','убыток',money],
 ]},
 {kind:'savings_schedule',names:['накопления с нерегулярными взносами','график накоплений'],fields:[
  initial,annual,term,target,['additions','пополнения в конце месяца',contributions],
 ]},
];

/** Shared registration for every existing calculator grammar. Keep the
 * executable schema authoritative; labels are never permission to add a field.
 * Some structured readers have multiple names for one field. */
export function calculatorGrammarInventory(){
 return calculators.map(spec=>{
  const capability=calculatorCapabilities.find(c=>c.kind===spec.kind);
  if(!capability)throw new TypeError('CALCULATOR_GRAMMAR_UNREGISTERED');
  return {kind:spec.kind,names:[...spec.names],fields:Object.entries(Object.fromEntries(
   spec.fields.map(([field])=>[field,spec.fields.filter(f=>f[0]===field).map(f=>f[1])])
  )).map(([field,labels])=>({field,labels})),required:[...capability.requiredFields],
   requiredPhrases:[...spec.requiredPhrases??[]]};
 });
}
export function calculatorFieldLabel(kind:string,field:string){
 if(kind==='financial_expression')return expressionLabels[field];
 if(isExtendedDecisionKind(kind))return extendedDecisionLabels[field];
 if(isExplicitDecisionKind(kind))return explicitDecisionLabels[field];
 if(isDepositContractKind(kind))return depositContractLabels[field];
 return decisionScenarioMetadata[kind]?.fields[field]?.[0]??calculators.find(c=>c.kind===kind)?.fields.find(f=>f[0]===field)?.[1];
}
function labelled(calculator:Calculator,body:string):Values|null{
 const values:Values={},claims=new Set(calculator.requiredPhrases??[]);
 // A decimal comma has no following space. Slash separates items within a field.
 const clauses=body.split(/\s*(?:;|,\s+)\s*/u);
 if(clauses.length>calculator.fields.length+claims.size)return null;
 for(const clause of clauses){
  if(claims.delete(clause))continue;
  const field=calculator.fields.filter(([,label])=>clause.startsWith(label+' ')||clause.startsWith(label+':')||clause.startsWith(label+'=')).sort((a,b)=>b[1].length-a[1].length)[0];
  if(!field||Object.hasOwn(values,field[0]))return null;
  const literal=clause.slice(field[1].length).replace(/^\s*[:=]?\s*/u,'');
  const value=field[2](literal);
  if(value===null)return null;
  values[field[0]]=parsedField(value);
 }
 return claims.size||!Object.keys(values).length?null:values;
}
/** Field-level references are parsed by the same label/value readers as
 * standalone calculators. No placeholder value is created for a binding. */
export function localBoundCalculation(question:string){
 const quote=question.trim(),phrase=foldSource(quote).replace(/[.!?]+$/u,'').replace(/^(?:посчитай|рассчитай) /u,'');
 const heading=/^([^:]+):\s*(.+)$/u.exec(phrase),spec=heading&&calculators.find(c=>c.names.includes(heading[1]!.trim()));
 if(!heading||!spec||spec.requiredPhrases?.length)return null;
 const fields=heading[2]!.split(/\s*(?:;|,\s+)\s*/u),literal:string[]=[],references:{field:string;index:number;factPhrase:string}[]=[];
 const used=new Set<string>();
 for(const part of fields){
  const field=spec.fields.filter(([,label])=>part.startsWith(label+' ')||part.startsWith(label+':')||part.startsWith(label+'=')).sort((a,b)=>b[1].length-a[1].length)[0];
  if(!field||used.has(field[0]))return null;used.add(field[0]);
  const body=part.slice(field[1].length).replace(/^\s*[:=]?\s*/u,'');
  const source=/^из раздела\s+(\d+)\s*\(([^()]+)\)$/u.exec(body);
  if(!source){literal.push(part);continue;}
  const index=Number(source[1])-1;
  if(!Number.isSafeInteger(index)||index<0||index>=maxCompositionSections)return null;
  references.push({field:field[0],index,factPhrase:source[2]!.trim()});
 }
 if(!references.length)return null;
 const values=literal.length?labelled(spec,literal.join('; ')):{};
 if(!values)return null;
 const intent=calculation(spec.kind,values,quote);
 return intent.action==='calculate'?{intent,references}:null;
}
export type ContextEdit={field:string;op:'set';value:unknown;quote:string};
export type ContextEditResolution={kind:'resolved';edits:ContextEdit[]}|{kind:'conflict'}|{kind:'unrecognized'};
/** An explicit list/object operation is a patch of server-owned inputs,
 * never an instruction to replace a list with the mentioned item alone.
 * The existing field readers parse exactly the same item formats as a
 * new calculation. The closed calculator schema validates the result. */
const listOperation=/^(?:замени список|добавь в список|замени элемент \d+ в списке|удали элемент \d+ из списка|измени настройки)(?=$|\s)/u;
function structuredPhrase(question:string){return foldSource(question).replace(/^без ии[.!?;,:]\s*/u,'').replace(/[.!?]+$/u,'').trim().replace(/^(?:а |и )?затем\s+/u,'');}
function singleStructuredSignal(question:string){return listOperation.test(structuredPhrase(question));}
export function structuredEditSignal(question:string){
 return singleStructuredSignal(question)||!!independentReportClauses(question)?.some(singleStructuredSignal);
}
function singleStructuredEdit(calculator:string,question:string,known:Readonly<Record<string,unknown>>,allowed:readonly string[]):ContextEditResolution{
 const quote=question.trim(),q=structuredPhrase(quote);
 if(!singleStructuredSignal(q))return {kind:'unrecognized'};
 const bad:ContextEditResolution={kind:'conflict'};
 if(q.length>1000)return bad;
 const spec=calculators.find(c=>c.kind===calculator);
 if(!spec)return bad;
 const m=/^(замени список|добавь в список|замени элемент (\d+) в списке|удали элемент (\d+) из списка|измени настройки)\s+([^:]+?)(?:\s*:\s*(.+))?$/u.exec(q);
 if(!m)return bad;
 const label=m[4]!.trim(),nestedLabel=/^(.+?) в условиях выплат$/u.exec(label);
 const nested=calculator==='portfolio_cashflow'&&nestedLabel&&allowed.includes('cashflow')?portfolioFieldReaders.find(f=>f[1]===nestedLabel[1]):undefined;
 const outer=nested?spec.fields.find(f=>f[0]==='cashflow'):spec.fields.find(([key,name])=>name===label&&allowed.includes(key));
 if(!outer||outer[0]==='registrySelection'||outer[0]==='scheduleAnchors'||outer[0]==='manualEntries')return bad;
 const key=outer[0],root=known[key];
 const parent=nested&&root&&typeof root==='object'&&!Array.isArray(root)?root as Record<string,unknown>:null;
 if(nested&&!parent)return bad;
 const existing=nested?parent![nested[0]]:root,literal=m[5],op=m[1]!;
 const parse=nested?nested[2]:key==='debts'?debtItems:outer[2];
 let value:unknown;
 if(op==='измени настройки'){
  // Portfolio's existing parser already knows the typed nested fields.
  // Never change instrument implicitly or replace a missing object.
  if(nested||key!=='cashflow'||!existing||typeof existing!=='object'||Array.isArray(existing)||!literal)return bad;
  const previous=existing as Record<string,unknown>;
  const name=({cash:'деньги',deposit:'вклад',portfolio:'портфель'} as Record<string,string>)[String(previous.instrument)];
  if(!name)return bad;
  const parsed=parse(name+' | '+literal);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||Object.keys(parsed).length<2)return bad;
  value={...structuredClone(previous),...parsed};
 }else if(op==='замени список'){
  if(!literal)return bad;
  const parsed=/^(?:нет|пусто)$/u.test(literal)?[]:parse(literal);
  if(!Array.isArray(parsed)||existing!==undefined&&!Array.isArray(existing))return bad;
  // Empty list is only accepted for an array-valued capability.
  const schema=calculatorCapabilities.find(c=>c.kind===calculator)?.schema.properties as Record<string,{type?:string;properties?:Record<string,{type?:string}>}>|undefined;
  if(nested?!['coupons','priceShocks'].includes(nested[0]):schema?.[key]?.type!=='array')return bad;
  value=parsed;
 }else{
  if(!Array.isArray(existing))return bad;
  const next=structuredClone(existing);
  if(m[3]){
   const index=Number(m[3])-1;
   if(literal||!Number.isSafeInteger(index)||index<0||index>=next.length)return bad;
   next.splice(index,1);
  }else{
   if(!literal)return bad;
   const items=parse(literal);
   if(!Array.isArray(items)||!items.length||m[2]&&items.length!==1)return bad;
   if(m[2]){
    const index=Number(m[2])-1;
    if(!Number.isSafeInteger(index)||index<0||index>=next.length)return bad;
    next[index]=items[0];
   }else next.push(...items);
  }
  value=next;
 }
 if(nested)value={...structuredClone(parent!),[nested[0]]:value};
 if(sameScalar(key,known[key],value))return bad;
 // The whole resulting field must satisfy the capability's own bounds.
 const schema=calculatorCapabilities.find(c=>c.kind===calculator)?.schema.properties as Record<string,unknown>|undefined;
 try{assertClosedSchema(value,schema?.[key]);}catch{return bad;}
 return {kind:'resolved',edits:[{field:key,op:'set',value,quote}]};
}
/** A batch is an ordered, atomic edit of server-owned inputs. Validate
 * the final full input, not intermediate values (a changed horizon may
 * make a formerly invalid event valid). Only an explicit "затем" permits
 * repeated edits of the same top-level field; otherwise require a single
 * unambiguous change per field. No unknown clause is silently discarded. */
export function resolveStructuredEdits(calculator:string,question:string,known:Readonly<Record<string,unknown>>,allowed:readonly string[],missing:readonly string[]=[]):ContextEditResolution{
 if(!structuredEditSignal(question))return {kind:'unrecognized'};
 const bad:ContextEditResolution={kind:'conflict'};
 if(question.length>1000)return bad;
 const parts=independentReportClauses(question)??[question.trim()];
 const next=structuredClone(known) as Record<string,unknown>,edits=new Map<string,ContextEdit>();
 for(const part of parts){
  const sequential=/^(?:а |и )?затем\s+/u.test(foldSource(part));
  const body=structuredPhrase(part);
  const proof=singleStructuredSignal(body)?singleStructuredEdit(calculator,body,next,allowed):resolveScalarClarification(
   /^(?:измени|исправь|поменяй|замени|на самом деле|поправка|теперь)\b/u.test(body)?body:'измени '+body,allowed,missing.filter(f=>next[f]===undefined),next,calculator);
  if(proof.kind!=='resolved'||!proof.edits.length)return bad;
  for(const edit of proof.edits){
   if(edits.has(edit.field)&&!sequential)return bad;
   next[edit.field]=structuredClone(edit.value);
   edits.set(edit.field,{...edit,quote:question.trim()});
  }
 }
 if(!edits.size)return bad;
 // Closed field schemas already checked; full calculation checks schedule
 // relationships only after every requested change has been applied.
 let complete=false;
 try{parseCalculatorInput({...known,kind:calculator});complete=true;}catch{/* incomplete drafts remain incomplete */}
 if(complete){try{calculateFinancial({...next,kind:calculator});}catch{return bad;}}
 const changed=[...edits.values()].filter(e=>!sameScalar(e.field,known[e.field],e.value));
 return changed.length?{kind:'resolved',edits:changed}:bad;
}
/** A single proof is shared by the standalone, pending and graph compilers.
 * Unknown language can still use semantic review; a known invalid patch
 * must not be rescued by a model choosing a different element. */
export function resolveContextEdits(calculator:string,question:string,fields:readonly string[],missing:readonly string[],known:Readonly<Record<string,unknown>>):ContextEditResolution{
 if(calculator==='financial_expression'){const patch=expressionPatch(question,known);if(patch.kind!=='unrecognized')return patch;}
 const structured=resolveStructuredEdits(calculator,question,known,fields,missing);
 if(structured.kind!=='unrecognized')return structured;
 // A labelled list supplied after an existing calculation is a replacement,
 // not an append or a new loan. Reuse the same closed field reader and proof
 // used by explicit list operations, including the compiler's validation.
 const q=structuredPhrase(question),now=/^(?:а )?теперь\s+(.+)$/u.exec(q);
 const spec=calculators.find(c=>c.kind===calculator);
 const schema=calculatorCapabilities.find(c=>c.kind===calculator)?.schema.properties as Record<string,{type?:string}>|undefined;
 if(now&&spec){
  const field=spec.fields.filter(([key,label])=>schema?.[key]?.type==='array'&&(now[1]!.startsWith(label+' ')||now[1]!.startsWith(label+':')||now[1]!.startsWith(label+'='))).sort((a,b)=>b[1].length-a[1].length)[0];
  if(field){
   const [key,label]=field;
   if(!fields.includes(key))return {kind:'conflict'};
   const literal=now[1]!.slice(label.length).replace(/^\s*[:=]?\s*/u,'');
   const result=resolveStructuredEdits(calculator,'замени список '+label+': '+literal,known,fields,missing);
   return result.kind==='resolved'?{kind:'resolved',edits:result.edits.map(edit=>({...edit,quote:question.trim()}))}:result;
  }
 }
 return resolveScalarClarification(question,fields,missing,known,calculator);
}
export function matchesContextEdits(proof:readonly ContextEdit[],edits:CalculationParameters['edits']){
 return proof.length===edits.length&&proof.every(a=>edits.some(e=>e.op==='set'&&e.field===a.field&&sameScalar(a.field,a.value,e.value)));
}
function calculation(kind:CalculatorInput['kind'],values:Values,quote:string,binding:Binding={mode:'new'}):SimpleIntent{
 // Values originate only from the field-specific readers and are checked again
 // by the current intent, calculator and application contracts.
 const parameters={calculator:kind,edits:Object.entries(values).map(([field,value])=>({field,op:'set',value,quote}))} as CalculationParameters;
 return {version:intentVersion,action:'calculate',binding,parameters,presentation:{format:'auto',detail:'normal'}};
}
/** Complete explicit-input requests in ordinary Russian. Every clause must
 * match a financial role; extra instructions and missing assumptions fall
 * through to the normal clarification/model route, never an implicit zero. */
function naturalBudgetScenario(phrase:string,quote:string):SimpleIntent|null{
 const count=(max:number)=> (value:string)=>boundedCount(value,max);
 const positiveWeeks=(value:string)=>{const n=boundedCount(value,520);return n===0?null:n;};
 const bonusEvents=(value:string)=>{
  if(value==='премий не будет')return [];
  const events=value.split(' и ').map(part=>{
   const m=/^в конце (\d{1,3})(?:-го)? месяца (?:получу|ожидаю) (.+)$/u.exec(part);
   const month=m?Number(m[1]):0,amountRubles=m?money(m[2]!):null;
   return month>=1&&month<=600&&amountRubles!==null?{month,amountRubles}:null;
  });
  return events.length<=120&&events.every(e=>e!==null)&&new Set(events.map(e=>e?.month)).size===events.length?events:null;
 };
 type NaturalSpec={kind:CalculatorInput['kind'];pattern:RegExp;fields:readonly (readonly [string,Parse])[]};
 const specs:NaturalSpec[]=[
  {kind:'goal_budget_gap',pattern:/^(?:хочу|планирую) накопить (.+?) за (.+?), (?:сейчас есть|уже накоплено) (.+?), ставка (.+?), (?:зарабатываю|получаю) (.+?) в месяц, трачу (.+?) в месяц и еще плачу (.+?) в месяц отдельно от этих расходов, (?:хватит ли денег на цель|сравни с моим бюджетом)$/u,fields:[['targetRubles',money],['months',months],['initialRubles',money],['annualRatePercent',localLoanRate],['monthlyIncomeRubles',money],['monthlyExpensesRubles',money],['monthlyOtherCommitmentsRubles',money]]},
  {kind:'loan_budget',pattern:/^(?:беру|планирую взять) новый кредит на (.+?) под (.+?) на (.+?) с (аннуитетными|дифференцированными) платежами, (?:зарабатываю|получаю) (.+?) в месяц, все текущие кассовые расходы (.+?) в месяц, страховка по новому кредиту (.+?) в месяц, разовая комиссия (.+?), сколько (?:денег )?останется$/u,fields:[['principalRubles',money],['annualRatePercent',localLoanRate],['months',months],['payment',v=>v==='аннуитетными'?'annuity':'differentiated'],['monthlyIncomeRubles',money],['monthlyCashExpensesRubles',money],['monthlyInsuranceRubles',money],['upfrontFeesRubles',money]]},
  {kind:'delivery_savings',pattern:/^если заменять (\d{1,4}) достав(?:ку|ки|ок) в неделю в течение (\d{1,3}) недел(?:и|ь), один заказ стоит (.+?), замена (?:стоит|обойдется в) (.+?), сколько (?:я )?сэкономлю$/u,fields:[['weeklyCount',count(1000)],['weeks',positiveWeeks],['deliveryRubles',money],['replacementRubles',money]]},
  {kind:'transit_savings',pattern:/^сейчас на такси уходит (.+?) в месяц, проездной стоит (.+?) в месяц, на оставшиеся поездки на такси уйдет (.+?) в месяц, сколько (?:я )?сэкономлю за (.+)$/u,fields:[['taxiRubles',money],['transitRubles',money],['residualTaxiRubles',money],['months',months]]},
  {kind:'savings_alternatives',pattern:/^сравни три независимых варианта сокращения расходов на (.+?), (.+?) и (.+?) от одной суммы (.+)$/u,fields:[['percentA',localLoanRate],['percentB',localLoanRate],['percentC',localLoanRate],['baseRubles',money]]},
  {kind:'bonus_goal',pattern:/^(?:хочу|планирую) накопить (.+?) за (.+?) с учетом премий, (?:сейчас есть|уже накоплено) (.+?), ставка (.+?), (.+?), сколько откладывать ежемесячно$/u,fields:[['targetRubles',money],['months',months],['initialRubles',money],['annualRatePercent',localLoanRate],['additions',bonusEvents]]},
  {kind:'income_allocation',pattern:/^(?:зарабатываю|получаю) (.+?) в месяц, обязательные расходы (.+?) в месяц, хочу откладывать (.+?) в резерв и (.+?) на цель каждый месяц, как распределить деньги$/u,fields:[['monthlyIncomeRubles',money],['monthlyExpensesRubles',money],['reserveTargetRubles',money],['goalTargetRubles',money]]},
  {kind:'fee_tariff',pattern:/^с операции на (.+?) по тарифу берут (.+?) плюс (.+?), фактически списали (.+?) комиссии, совпадает ли комиссия с тарифом$/u,fields:[['baseRubles',money],['percent',localLoanRate],['fixedFeeRubles',money],['actualFeeRubles',money]]},
 ];
 for(const spec of specs){
  const m=spec.pattern.exec(phrase);
  if(!m)continue;
  const values:Values={};
  for(const [i,[field,parse]] of spec.fields.entries()){
   const value=parse(m[i+1]!);
   if(value===null||value===undefined)return null;
   values[field]=value;
  }
  // Reject unsupported precision, horizons, conflicting percentages and
  // duplicate/out-of-range bonus dates before selecting a local calculation.
  try{parseCalculatorInput({kind:spec.kind,...values});}catch{return null;}
  return calculation(spec.kind,values,quote);
 }
 return null;
}

/** The API may prefer this complete explicit grammar to a broad goal hint.
 * A caller must still check the pending-task boundary and normal authorization. */
/** Parse the complete labelled request once, for old and new families.
 * Unknown clauses, duplicate fields and incompatible conditions cannot be
 * discarded by the proof. Only this entry point can outrank fuzzy routing. */
function explicitCalculatorProof(question:string,onlyExtensions=false):SimpleIntent|null{
 const quote=(explicitNewTaskBody(question)??question).trim();
 if(!quote||quote.length>1000)return null;
 const phrase=foldSource(quote).replace(/[.!?]+$/u,'').trimEnd().replace(/^(?:посчитай|рассчитай) /u,'');
 const heading=/^([^:]+):\s*(.+)$/u.exec(phrase);
 const spec=heading?calculators.find(c=>(!onlyExtensions||decisionCalculatorKinds.includes(c.kind))&&c.names.includes(heading[1]!.trim())):undefined;
 if(spec){
  const capability=calculatorCapabilities.find(c=>c.kind===spec.kind);
  if(!capability)return null;
  let values=labelled(spec,heading![2]!);
  if(!values&&!spec.requiredPhrases?.length){
   const fields=[...new Set(spec.fields.map(([field])=>field))];
   const edits=scalarClarificationEdits(heading![2]!,fields,fields,{},spec.kind);
   if(edits?.length)values=Object.fromEntries(edits.map(e=>[e.field,e.value]));
  }
  if(!values)return null;
  const properties=capability.schema.properties as Record<string,unknown>;
  try{for(const [field,value] of Object.entries(values)){
   if(!Object.hasOwn(properties,field)||field==='kind')return null;
   assertClosedSchema(value,properties[field]);
  }}catch{return null;}
  return calculation(spec.kind,values,quote);
 }
 // Bare extension headings intentionally ask for missing values. Existing
 // natural loan, deposit and concept grammar retains its own behavior.
 const bare=calculators.find(c=>decisionCalculatorKinds.includes(c.kind)&&c.names.includes(phrase));
 if(bare&&(/^(?:посчитай|рассчитай) /u.test(foldSource(quote))||/^(?:сколько|какой) /u.test(phrase)))return calculation(bare.kind,{},quote);
 return null;
}
export function localRegisteredCalculatorIntent(question:string):SimpleIntent|null{return explicitCalculatorProof(question,true);}
export function localExplicitCalculatorIntent(question:string):SimpleIntent|null{return explicitCalculatorProof(question);}
export function localNaturalBudgetScenario(question:string):SimpleIntent|null{
 const registered=localRegisteredCalculatorIntent(question);if(registered)return registered;
 const quote=question.trim();
 if(!quote||quote.length>1000)return null;
 const phrase=foldSource(quote).replace(/[.!?]+$/u,'').trimEnd().replace(/^(?:посчитай|рассчитай) /u,'');
 return naturalBudgetScenario(phrase,quote);
}

function naturalDeposit(phrase:string,quote:string):SimpleIntent|null{
 const match=/^вклад (.+?) под (.+?) на (.+?)(?: (с (?:ежемесячной )?капитализацией|без капитализации))?(?: и пополнением (.+?) в конце каждого месяца|(?:,| и)? (без (?:ежемесячных )?пополнений))?$/u.exec(phrase);
 if(!match)return null;
 const principalRubles=money(match[1]!),annualRatePercent=localLoanRate(match[2]!),duration=months(match[3]!);
 const monthlyAddition=match[5]?money(match[5]):match[6]?defaultDepositMonthlyAdditionRubles:undefined;
 if(principalRubles===null||annualRatePercent===null||duration===null||monthlyAddition===null)return null;
 return calculation('deposit',{principalRubles,annualRatePercent,months:duration,
  ...(match[4]?{capitalization:match[4].startsWith('с ')}:{}),
  ...(monthlyAddition!==undefined?{monthlyAdditionRubles:monthlyAddition}:{})},quote);
}
const monthOrdinals='первом втором третьем четвертом пятом шестом седьмом восьмом девятом десятом одиннадцатом двенадцатом'.split(' ');
function loanPayment(word:string):LoanInput['payment']|null{
 const term=resolveLexeme('payment',word);
 return term.status==='known'&&(term.key==='annuity'||term.key==='differentiated')?term.key:null;
}
function naturalPrepayment(clauses:string[],quote:string):SimpleIntent|null{
 const [credit,scheme,...rest]=clauses;
 if(!credit||!scheme||rest.length<2||rest.length>121)return null;
 const terms=localLoanTerms(credit.replace(/^смоделируй /u,''),loanPayment);
 const name=/^платеж(?:и)? (.+)$/u.exec(scheme)?.[1];
 const payment=name?loanPayment(name):null;
 if(!terms||!payment||terms.payment&&terms.payment!==payment)return null;
 const choice=rest.pop()!;
 const shorter=/^(?:(?:уменьши|сократи) срок(?: кредита)?|хочу закрыть кредит раньше)$/u.test(choice);
 const keepPrincipal=choice==='хочу закрыть кредит раньше, сохрани основную часть обычного платежа'&&payment==='differentiated';
 const lower=/^(?:уменьши|снизь) (?:ежемесячный )?платеж(?:,? срок оставь прежним)?$/u.test(choice);
 if(!shorter&&!keepPrincipal&&!lower)return null;
 const events:NonNullable<LoanInput['prepayments']>=[];
 for(const clause of rest){
  const event=/^после (?:обычного|ежемесячного) платежа в(?:о)? (.+?) месяце (?:дополнительно внесу|досрочно внесу|внесу досрочно) (.+)$/u.exec(clause);
  if(!event)return null;
  const ordinal=event[1]!;
  const month=/^[1-9]\d{0,2}(?:-м)?$/u.test(ordinal)?Number.parseInt(ordinal,10):monthOrdinals.indexOf(ordinal)+1;
  const amountRubles=money(event[2]!);
  if(month<1||month>terms.months||amountRubles===null||amountRubles==='0')return null;
  events.push({month,amountRubles,strategy:lower?'reduce_payment':'reduce_term'});
 }
 const values={...terms,payment,prepayments:events};
 try{parseCalculatorInput({...values,kind:'loan'});}catch{return null;}
 return calculation('loan',values,quote);
}
function naturalRefinance(clauses:string[],quote:string):SimpleIntent|null{
 if(clauses.length!==4)return null;
 const old=/^на (?:старом|текущем|действующем) кредите осталось (.+?) на (.+?) под (.+)$/u.exec(clauses[0]!);
 const next=/^новый кредит (?:на этот же остаток|на ту же сумму) на (.+?) под (.+)$/u.exec(clauses[1]!);
 const fee=/^(?:за оформление (?:возьмут|заплачу) (.+?) (?:сразу|единовременно)|разовая комиссия за рефинансирование (.+))$/u.exec(clauses[2]!);
 const request=/^(?:выгодно ли рефинансирование|сравни (?:старый и новый кредит|условия)|сколько сэкономлю(?: за весь срок)?(?: и когда окупятся расходы)?|когда окупятся расходы)$/u.test(clauses[3]!);
 if(!old||!next||!fee||!request)return null;
 const principalRubles=money(old[1]!),currentMonths=months(old[2]!),currentRatePercent=localLoanRate(old[3]!);
 const newMonths=months(next[1]!),newRatePercent=localLoanRate(next[2]!),upfrontFeesRubles=money(fee[1]??fee[2]!);
 if(principalRubles===null||principalRubles==='0'||currentMonths===null||currentRatePercent===null||
    newMonths===null||newRatePercent===null||upfrontFeesRubles===null)return null;
 return calculation('refinance',{principalRubles,currentMonths,currentRatePercent,newMonths,newRatePercent,upfrontFeesRubles},quote);
}
function naturalCardGrace(clauses:string[],quote:string):SimpleIntent|null{
 if(clauses.length!==4)return null;
 const [balance,credited,deadline,request]=clauses;
 const statement=/^по выписке (?:для|по условиям) льготного периода (?:моей )?кредитной карты (?:надо|нужно) (?:погасить|внести) (.+)$/u.exec(balance!);
 const paid=/^банк уже (?:зачел|учел) (.+)$/u.exec(credited!);
 const until=/^(?:последний день|окончание льготного периода) (?:[—–-] )?(\d{4}-\d{2}-\d{2})$/u.exec(deadline!);
 const asOf=/^(?:посчитай|рассчитай|покажи) (?:остаток и (?:дни|срок)|сколько (?:осталось внести|еще нужно внести) и сколько дней осталось) (?:по состоянию на|на дату) (\d{4}-\d{2}-\d{2})$/u.exec(request!);
 if(!statement||!paid||!until||!asOf)return null;
 const statementRubles=money(statement[1]!),alreadyPaidRubles=money(paid[1]!),graceThrough=day(until[1]!),date=day(asOf[1]!);
 if(statementRubles===null||alreadyPaidRubles===null||!graceThrough||!date)return null;
 return calculation('card_grace',{statementRubles,alreadyPaidRubles,graceThrough,asOf:date},quote);
}
function depositCapitalization(phrase:string):boolean|null{
 const normalized=stripRetainedFields(phrase,{сумму:'principal',ставку:'rate',срок:'months',пополнение:'addition',пополнения:'addition',капитализацию:'capitalization'},'capitalization');
 if(normalized===null)return null;
 const change=normalized
  .replace(/^(?:(?:оставь|возьми) (?:тот же|прежний) (?:вклад|депозит)[.!;]\s+|оставь (?:тот же|прежний) (?:вклад|депозит), (?:но )?)/u,'')
  .replace(/^(?:а )?теперь /u,'');
 if(change==='с капитализацией'||change==='с ежемесячной капитализацией')return true;
 if(change==='без капитализации')return false;
 if(/^(?:считай,? что )?(?:эти же )?проценты (?:банк )?выплачивает отдельно(?: и на них проценты не идут)?(?:[.;] (?:больше ничего (?:в расчете )?не меняй|остальные условия сохрани))?(?:[.;] сколько процентов и сколько всего денег получу)?$/u.test(change))return false;

 // The changed relation consists of four typed components, not their order.
 // No residual clause, new amount, conflicting polarity or invented cadence.
 const cadence='(?:в конце каждого месяца|каждый месяц|ежемесячно)',subject='(?:начисленные )?проценты';
 const relation='(не )?(?:прибавляй(?:те)?|добавляй(?:те)?|причисляй(?:те)?|прибавляются|добавляются|причисляются)';
 const target='к (?:остатку|сумме(?: вклада)?|вкладу|телу вклада)';
 const surface=change.replace(/^пусть /u,'');
 const atoms=[cadence,subject,relation,target];
 for(const order of [[0,1,2,3],[1,0,2,3],[2,1,0,3],[2,1,3,0],[1,2,3,0],[0,2,1,3]]){
  const found=new RegExp('^'+order.map(i=>atoms[i]).join(' ')+'$','u').exec(surface);
  if(found)return !found[1];
 }
 const interest=/^(?:пусть )?(?:в конце каждого месяца|каждый месяц) проценты (не )?(?:прибавляются|добавляются|причисляются) к (?:остатку|сумме|вкладу)( и в следующем месяце тоже приносят проценты)?$/u.exec(change);
 if(!interest||interest[1]&&interest[2])return null;
 return !interest[1];
}
function depositComparison(phrase:string,state:State):SimpleIntent|null{
 const explicit=phrase==='сравни последние два вклада'||phrase==='сравни последние два вклада с разными сроками';
 const contextual=/^(?:возьми (?:оба|два) только что рассчитанных варианта вклада[.?!;]\s+где|в каком из этих двух вкладов) (?:начислится|будет) (больше|меньше) процентов(?: за весь срок)?(?: и на сколько)?$/u.exec(phrase);
 if(!explicit&&!contextual)return null;
 const pair=explicit?state.history.filter(t=>t.kind==='calculation'&&t.calculator==='deposit').slice(-2):state.history.slice(-2);
 // “Эти два” can refer to the pair just shown. Do not reach past another
 // result type or choose a previous deposit while a different result is active.
 if(pair.length!==2||!explicit&&pair[1]?.handle!==state.active||
    pair.some(t=>t.kind!=='calculation'||t.calculator!=='deposit'))return null;
 return {version:intentVersion,action:'compare',binding:{mode:'new'},
  parameters:{scenarios:pair.map(t=>t.handle),criterion:'interest',objective:contextual?.[1]==='меньше'?'min':'max'},
  presentation:{format:'auto',detail:'normal'}};
}
/** Fully recognized calculations, explicit comparisons and single-field changes. */
/** A pending calculation supplies the calculator and the finite set of
 * fields. A bare value needs both an unambiguous target and its own unit. */
export function localCalculatorClarification(question:string,state:State):SimpleIntent|null{
 const pending=state.pending;
 if(!pending||state.running)return null;
 const shared=scalarContextIntent(state,question);if(shared?.action==='calculate')return shared;
 const composition=pending.draft.kind==='composed_report'?compositionPendingTarget(pending.draft):null;
 const loanDraft=pending.draft.kind==='loan'?pending.draft:composition?.section.kind==='pending_loan'||composition?.section.kind==='bound_loan'?{kind:'loan' as const,input:composition.section.input,unresolvedFields:[]}:null;
 if(loanDraft&&!loanDraft.unresolvedFields?.length){
  const missing=composition?composition.missing:['principalRubles','annualRatePercent','months'].filter(field=>(loanDraft.input as Record<string,unknown>)[field]===undefined);
  const edits=scalarClarificationEdits(question,['principalRubles','annualRatePercent','months','payment'],missing,loanDraft.input as Record<string,unknown>);
  if(edits?.length&&(!composition||preservesCompositionClarification(loanDraft.input as Record<string,unknown>,missing,edits as CalculationParameters['edits'],question,['principalRubles','annualRatePercent','months','payment'],composition.section.kind==='bound_loan'?composition.section.bindings.map(b=>b.field):[])))return calculation('loan',Object.fromEntries(edits.map(edit=>[edit.field,edit.value])),question.trim(),{mode:'answer',clarification:pending.handle,option:null});
 }
 const draft=pending.draft.kind==='calculation'?pending.draft:composition?.section.kind==='bound_calculation'?
  {kind:'calculation' as const,calculator:composition.section.calculator,input:composition.section.input,unresolvedFields:[]}:null;
 if(!draft)return null;
 const spec=calculators.find(entry=>entry.kind===draft.calculator);
 if(!spec)return null;
 const quote=question.trim();
 const phrase=foldSource(quote).replace(/[.!?]+$/u,'');
 const targets=new Set(composition?composition.missing:[...requiredCalculatorFields(draft.calculator).filter(key=>draft.input[key]===undefined),...draft.unresolvedFields??[]]);
 if(!targets.size)return null;
 const scalar=scalarClarificationEdits(question,spec.fields.map(([field])=>field),[...targets],draft.input,draft.calculator);
 if(scalar?.length&&(!composition||preservesCompositionClarification(draft.input,[...targets],scalar as CalculationParameters['edits'],question,spec.fields.map(([field])=>field),composition.section.kind==='bound_calculation'?composition.section.bindings.map(b=>b.field):[])))return calculation(draft.calculator,Object.fromEntries(scalar.map(edit=>[edit.field,edit.value])),quote,{mode:'answer',clarification:pending.handle,option:null});
 const named=/^([^:]+):\s*(.+)$/u.exec(phrase);
 const bareField=targets.size===1?[...targets][0]:undefined;
 const field=spec.fields.find(([key,label])=>targets.has(key)&&(named?label===named[1]:key===bareField));
 if(!field)return null;
 const [key,,parse]=field;
 const literal=named?.[2]??phrase;
 const explicitCapitalization=key==='capitalization'&&/^(?:с (?:ежемесячной )?капитализацией|без капитализации)$/u.test(literal);
 const explicitZero=key==='monthlyAdditionRubles'&&explicitlyWithoutDepositContributions(literal);
 if(!named&&!explicitCapitalization&&!explicitZero&&
  !(/Rubles$/u.test(key)&&/^\d[\d ,.]*(?:руб(?:лей|ля|ль)?|₽)$/u.test(literal)||
   (key==='percent'||/Percent$/u.test(key))&&/^\d+(?:[.,]\d+)?\s*%(?: годовых)?$/u.test(literal)||
   (key==='months'||/Months$/u.test(key))&&/^\d+\s*(?:месяц(?:а|ев)?|год(?:а)?|лет)$/u.test(literal)))return null;
 const value=explicitCapitalization?literal.startsWith('с '):explicitZero?defaultDepositMonthlyAdditionRubles:parse(literal);
 return value===null||value===undefined?null:calculation(draft.calculator,{[key]:parsedField(value)},quote,{mode:'answer',clarification:pending.handle,option:null});
}

export function localCalculatorIntent(question:string,state:State):SimpleIntent|null{
 const decision=localExplicitDecisionProof(question,state);if(decision)return decision.intent;
 const contract=localDepositContractProof(question,state);if(contract)return contract.intent;
 const fresh=explicitNewTaskBody(question);
 if(fresh!==null){
  const result=localCalculatorIntent(fresh,freshTaskParsingState(state));
  return result?.binding.mode==='new'?result:null;
 }
 const quote=question.trim();
 if(!quote||quote.length>1000)return null;
 const phrase=foldSource(quote).replace(/[.!?]+$/u,'').trimEnd().replace(/^(?:посчитай|рассчитай) /u,'');
 const heading=/^([^:]+):\s*(.+)$/u.exec(phrase);
 const spec=heading?calculators.find(c=>c.names.includes(heading[1]!.trim())):undefined;
 if(spec){
  const proved=localExplicitCalculatorIntent(quote);if(proved)return proved;
  const values=labelled(spec,heading![2]!);
  if(values)return calculation(spec.kind,values,quote);
  if(spec.requiredPhrases?.length)return null;
  const fields=spec.fields.map(([field])=>field),edits=scalarClarificationEdits(heading![2]!,fields,fields,{},spec.kind);
  return edits?.length?calculation(spec.kind,Object.fromEntries(edits.map(e=>[e.field,e.value])),quote):null;
 }
 const naturalBudget=!state.pending&&!state.running&&!state.failure?naturalBudgetScenario(phrase,quote):null;
 if(naturalBudget)return naturalBudget;
 const barePlanning:Record<string,CalculatorInput['kind']>={'сколько нужно откладывать с учетом разовых премий':'bonus_goal','если отказаться от одной доставки в неделю какой эффект за год':'delivery_savings','сколько я сэкономлю если заменю такси проездным':'transit_savings','разбей зарплату после обязательств по целям':'income_allocation','сколько денег останется после нового кредита и обычных трат':'loan_budget'};
 const planning=barePlanning[phrase.replace(/,/gu,'')];if(planning)return calculation(planning,phrase.startsWith('если отказаться')?{weeklyCount:1}: {},quote);
 const percentage=/^(\d+(?:[.,]\d{1,2})?\s*%) от (.+)$/u.exec(phrase);
 if(percentage){
  const percent=localLoanRate(percentage[1]!),baseRubles=money(percentage[2]!);
  return percent!==null&&baseRubles!==null?calculation('percentage',{percent,baseRubles},quote):null;
 }
 const affordability=/^могу ли я позволить себе покупку за (.+)$/u.exec(phrase);
 if(affordability){
  const priceRubles=money(affordability[1]!)??(/^сто тысяч рублей$/u.test(affordability[1]!)?'100000':null);
  if(priceRubles!==null)return calculation('affordability',{priceRubles},quote);
 }
 const runway=/^(?:сколько месяцев|на сколько месяцев) хватит(?: накоплений в размере)? (.+?) при (?:ежемесячных расходах (.+)|расходах (.+?) (?:в месяц|ежемесячно))$/u.exec(phrase);
 if(runway){
  const initialRubles=money(runway[1]!),monthlyExpensesRubles=money(runway[2]??runway[3]!);
  if(initialRubles!==null&&monthlyExpensesRubles!==null)
   return calculation('cash_runway',{initialRubles,monthlyExpensesRubles},quote);
 }
 if(/^на сколько месяцев хватит накоплений без дохода$/u.test(phrase))return calculation('cash_runway',{},quote);
 if(/^что будет с бюджетом при увеличении аренды$/u.test(phrase))return calculation('rent_increase',{},quote);
 if(/^составь кассовый план до следующей зарплаты$/u.test(phrase))return calculation('cash_schedule',{},quote);
 if(/^что будет при досрочном закрытии вклада по условиям договора$/u.test(phrase))return calculation('deposit_early_close',{},quote);
 if(/^как влияет изменение ставки накопительного счета$/u.test(phrase))return calculation('savings_rate_change',{},quote);
 const pending=state.pending;
 if(pending?.draft.kind==='calculation'&&!pending.draft.unresolvedFields?.length){
  const {draft}=pending;
  const missing=requiredCalculatorFields(draft.calculator).filter(field=>draft.input[field]===undefined);
  const binding={mode:'answer',clarification:pending.handle,option:null} as const;
  if(draft.calculator==='secured_loan'&&missing.length===2&&missing.includes('upfrontFeesRubles')&&missing.includes('monthlyInsuranceRubles')&&
     phrase==='без комиссий и страховки'){
   return calculation('secured_loan',{upfrontFeesRubles:'0',monthlyInsuranceRubles:'0'},quote,binding);
  }
  if(missing.length){
   const spec=calculators.find(c=>c.kind===draft.calculator);
   // Normalize only role labels at the start of each typed clause. A monthly
   // percentage, APR/full credit cost or another bank term does not become an
   // annual nominal rate. Never override a value that the parent already has.
   const namedTerms=phrase.split(/(;\\s*|,\\s+)/u).map(clause=>
    clause.replace(/^(?:номинальная|годовая) (?:процентная )?ставка(?=[:= ])/u,'ставка')
     .replace(/^срок (?:по договору|договора)(?=[:= ])/u,'срок')).join('');
   const values=spec&&!spec.requiredPhrases?labelled(spec,namedTerms):null;
   if(values&&Object.keys(values).length&&Object.keys(values).every(field=>missing.includes(field)))return calculation(draft.calculator,values,quote,binding);
  }
 }
 const deposit=naturalDeposit(phrase,quote);
 if(deposit)return deposit;
 const clauses=phrase.replace(/(?<=\d )(тыс|млн)\.(?= (?:руб|₽))/gu,'$1').split(/[.!?;]\s+/u);
 const loan=naturalCardGrace(clauses,quote)??naturalRefinance(clauses,quote)??naturalPrepayment(clauses,quote);
 if(loan)return loan;
 if(state.pending||state.running||state.failure)return null;
 const comparison=savedComparison(phrase,state)??depositComparison(phrase,state);
 if(comparison)return comparison;
 if(/^сравни (?:эти варианты|(?:оба |два )?варианта) (?:автокредита|ипотеки) со страховкой и без нее$/u.test(phrase)){
  const pair=state.history.slice(-2);
  const [before,after]=pair;
  if(before?.kind!=='calculation'||after?.kind!=='calculation'||after.handle!==state.active||
     before.result.input.kind!=='secured_loan'||after.result.input.kind!=='secured_loan')return null;
  const {monthlyInsuranceRubles:first,...left}=before.result.input,{monthlyInsuranceRubles:second,...right}=after.result.input;
  if(/^0(?:\.0+)?$/u.test(first)===/^0(?:\.0+)?$/u.test(second)||Object.entries(left).some(([key,value])=>value!==right[key as keyof typeof right]))return null;
  return {version:intentVersion,action:'compare',binding:{mode:'new'},parameters:{scenarios:pair.map(task=>task.handle),criterion:'value',objective:'min'},presentation:{format:'table',detail:'normal'}};
 }
 const scenarios=/^сравни (?:два последних|последние два) (?:сценария вложения|страховых сценария|варианта ипотеки|варианта автокредита|сценария снижения дохода|сценария номинальной и реальной доходности)$/u.exec(phrase);
 if(scenarios){
  const kind=phrase.includes('вложения')?'investment_change':phrase.includes('страховых')?'insurance_case':phrase.includes('дохода')?'income_stress':phrase.includes('доходности')?'real_return':'secured_loan';
  const pair=state.history.filter(task=>task.kind==='calculation'&&task.calculator===kind).slice(-2);
  if(pair.length===2)return {version:intentVersion,action:'compare',binding:{mode:'new'},
   parameters:{scenarios:pair.map(task=>task.handle),criterion:'value',objective:'max'},presentation:{format:'table',detail:'normal'}};
 }
 const active=state.history.find(task=>task.handle===state.active);
 const calendar=active?.kind==='composed_report'?active.calendar?.input:active?.kind==='calculation'&&active.result.input.kind==='cashflow_calendar'?active.result.input:undefined;
 if(calendar){
  const cancel=/^отмени в плане поток "([^"]+)"$/u.exec(phrase);
  if(cancel){
   const label=cancel[1]!,matching=calendar.entries.filter(e=>foldSource(e.label)===label),roles=new Set(matching.map(e=>e.kind));
   for(const a of calendar.amendments??[])if(a.op==='add'&&foldSource(a.label)===label)roles.add(a.kind);
   if(matching.length&&roles.size===1){
    const kind=matching[0]!.kind;
    const amendments:CalendarAmendment[]=[...(calendar.amendments??[]).filter(a=>foldSource(a.label)!==label||a.kind!==kind),{op:'cancel',label:matching[0]!.label,kind,from:calendar.asOf,through:calendar.through}];
    try{parseCalculatorInput({...calendar,amendments});return calculation('cashflow_calendar',{amendments},quote,{mode:'continue',conditions:'pin'});}catch{return null;}
   }
   return null;
  }
 }
 if(active?.kind!=='calculation')return null;
 if(active.calculator==='tax_by_rules'){
  const exemption=/^(?:теперь |пересчитай,? если )необлагаемая сумма(?: будет| составит)? (.+)$/u.exec(phrase);
  const amount=exemption?money(exemption[1]!):null;
  if(amount!==null)return calculation('tax_by_rules',{exemptionRubles:amount},quote,{mode:'continue',conditions:'pin'});
  const brackets=/^(?:теперь )?новые ступени налога: (.+)$/u.exec(phrase);
  const bands=brackets?taxBands(brackets[1]!):null;
  if(bands)return calculation('tax_by_rules',{bands},quote,{mode:'continue',conditions:'pin'});
  const rounding=/^(?:теперь )?округляй налог до (рубля|копеек)$/u.exec(phrase);
  if(rounding)return calculation('tax_by_rules',{rounding:rounding[1]==='рубля'?'ruble':'kopeck'},quote,{mode:'continue',conditions:'pin'});
 }
 // One or several explicitly named changes inherit only the same active
 // calculator. The existing per-field validators handle signs, units and bounds.
 if(!active.unresolvedFields?.length){
  const spec=calculators.find(c=>c.kind===active.calculator&&!c.requiredPhrases?.length);
  const named=/^(?:измени(?:те)?|поменяй(?:те)?|пересчитай(?:те)?|обнови(?:те)?) (?:условия: ?|параметры: ?)?(.+?)$/u.exec(phrase);
  if(spec&&named){const values=labelled(spec,named[1]!);
   if(values)return calculation(active.calculator,values,quote,{mode:'continue',conditions:'pin'});
  }
 }
 if(active.calculator==='secured_loan'){
  const down=/^(?:(?:а )?если |теперь )?первоначальный взнос (?:будет |составит )?(.+)$/u.exec(phrase);
  const amount=down?money(down[1]!):null;
  const change=amount!==null?{downPaymentRubles:amount}:/^(?:(?:а )?теперь |а если )?без страховки$/u.test(phrase)?{monthlyInsuranceRubles:'0'}:null;
  if(change)return calculation('secured_loan',change,quote,{mode:'continue',conditions:'pin'});
 }
 if(active.calculator==='deposit'){
  if(active.result.input.kind==='deposit'&&!active.unresolvedFields?.length){
   const next=contextualRate(quote,active.result.input.annualRatePercent);
   if(next?.kind==='set')return calculation('deposit',{annualRatePercent:next.value},quote,{mode:'continue',conditions:'pin'});
  }
  if(explicitlyWithoutDepositContributions(phrase))return calculation('deposit',{monthlyAdditionRubles:defaultDepositMonthlyAdditionRubles},quote,{mode:'continue',conditions:'pin'});
  if(asksForCapitalizationComparison(quote)&&!active.unresolvedFields?.length)return calculation('deposit',{},quote,{mode:'continue',conditions:'pin'});
  const addition=/^(?:(?:а )?если |теперь )пополнять (?:вклад )?по (.+?) в конце каждого месяца$/u.exec(phrase);
  const amount=addition?money(addition[1]!):null;
  if(amount!==null)return calculation('deposit',{monthlyAdditionRubles:amount},quote,{mode:'continue',conditions:'pin'});
  const capitalization=depositCapitalization(phrase);
  if(capitalization!==null)return calculation('deposit',{capitalization},quote,{mode:'continue',conditions:'pin'});
 }
 if(active.result.input.kind==='cash_schedule'){
  if(/^(?:сколько нужно держать на счете с учетом ближайших обязательств|в какие дни может не хватить денег на известные платежи)$/u.test(phrase))
   return calculation('cash_schedule',{},quote,{mode:'continue',conditions:'pin'});
  const cancel=/^отмени в расчете расход (.+?) на (\d{4}-\d{2}-\d{2})$/u.exec(phrase);
  const amount=cancel?money(cancel[1]!):null;
  if(cancel&&amount!==null&&day(cancel[2]!)){
   const {events}=active.result.input;
   const kept=events.filter(event=>event.kind!=='expense'||event.date!==cancel[2]||calculatorRublesMinor(event.amountRubles)!==calculatorRublesMinor(amount));
   if(kept.length&&events.length-kept.length===1)return calculation('cash_schedule',{events:kept},quote,{mode:'continue',conditions:'pin'});
  }
 }
 if(active.calculator==='refinance'){
  const fees=/^(?:а если|теперь) (?:комиссия за рефинансирование|разовые расходы на рефинансирование) (.+)$/u.exec(phrase);
  const amount=fees?money(fees[1]!):null;
  if(amount!==null)return calculation('refinance',{upfrontFeesRubles:amount},quote,{mode:'continue',conditions:'pin'});
 }
 if(!/^теперь /u.test(phrase))return null;
 const schema=calculators.find(c=>c.kind===active.calculator);
 const values=schema&&!schema.requiredPhrases?labelled(schema,phrase.slice(7)):null;
 if(!values||Object.keys(values).length!==1)return null;
 try{parseCalculatorInput({...active.input,...values,kind:active.calculator});}catch{return null;}
 return calculation(active.calculator,values,quote,{mode:'continue',conditions:'pin'});
}
