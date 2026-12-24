import {nativeExactMoneyCapture,nativeExactMoneyDescriptors,type ExactMoneyObserver} from './native-exact-money.ts';
import {nativeLoanText,nativeRublesText as rubles,nativeScenarioDisplayMetrics,nativeScenarioMetricsText} from './native-calculation-text.ts';
import {monthlyAccount} from './monthly-account-core.ts';
import {amortizingDebt,annuityPayment} from './debt-fixed-core.ts';
import {realReturnRate} from './calculator-math-core.ts';
import {parseSavingsAccountContract,calculateSavingsAccountContract} from './savings-account-calculator.ts';
import {parseRefinanceContract,calculateRefinanceContract} from './refinance-contract-calculator.ts';
import {expressionSchema,parseExpressionInput,calculateExpression,expressionResultText} from './next/financial-expression.ts';
import {extendedDecisionSchemas,isExtendedDecisionKind,parseExtendedDecision,calculateExtendedDecision,extendedDecisionResultText} from './next/extended-financial-decisions.ts';
import {scenarioSchemas,parseScenarioInput,calculateScenario} from './scenario-calculators.ts';
import type {ScenarioInput,ScenarioResult} from './scenario-calculators.ts';
import {assertClosedSchema} from './closed-schema.ts';
import {cashflowCalendarSchema,cashflowCalendarRuntimeSchema,parseCashflowCalendar,calculateCashflowCalendar} from './cashflow-calendar.ts';
import {parseInvestmentTrajectory,calculateInvestmentTrajectory} from './planning-calculators.ts';
import {explicitDecisionSchemas,isExplicitDecisionKind,parseExplicitDecision,calculateExplicitDecision,explicitDecisionResultText} from './next/explicit-decision-calculator.ts';
import {depositContractSchemas,isDepositContractKind,parseDepositContract,calculateDepositContract,depositContractResultText} from './deposit-contract-calculator.ts';
import {standaloneInvestmentSchemas,standaloneInvestmentRuntimeSchemas,standaloneInvestmentKinds,parseStandaloneInvestment,calculateStandaloneInvestment} from './standalone-investments.ts';

export const calculatorVersion='cashneuro-calculator/1';
const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const enumeration=(values:readonly string[])=>({type:'string',enum:values});
const decimal={type:'string',minLength:1,maxLength:40,pattern:'^[0-9][0-9 \\u00a0\\u202f]*(?:[.,][0-9]{1,2})?$'};
const month={type:'integer',minimum:1,maximum:600};
export const calculatorSchema={anyOf:[
 ...scenarioSchemas,
 closed({kind:enumeration(['loan']),principalRubles:decimal,annualRatePercent:decimal,months:month,payment:enumeration(['annuity','differentiated']),
  prepayments:{type:'array',maxItems:120,items:closed({month,amountRubles:decimal,strategy:enumeration(['reduce_term','reduce_payment'])})},
  rateChanges:{type:'array',maxItems:60,items:closed({month,annualRatePercent:decimal})}},['kind','principalRubles','annualRatePercent','months','payment']),
 closed({kind:enumeration(['deposit']),principalRubles:decimal,annualRatePercent:decimal,months:month,capitalization:{type:'boolean'},monthlyAdditionRubles:decimal},['kind','principalRubles','annualRatePercent','months','capitalization']),
 closed({kind:enumeration(['real_return']),netReturnPercent:{...decimal,pattern:'^-?[0-9][0-9 \\u00a0\\u202f]*(?:[.,][0-9]{1,2})?$'},inflationPercent:{...decimal,pattern:'^-?[0-9][0-9 \\u00a0\\u202f]*(?:[.,][0-9]{1,2})?$'}}),
]};
const relatedDepositSchema={anyOf:[closed({kind:enumeration(['deposit']),principalRubles:decimal,annualRatePercent:decimal,months:month,capitalization:{type:'boolean'},monthlyAdditionRubles:decimal,
 rateChanges:{type:'array',minItems:1,maxItems:60,items:closed({month,annualRatePercent:decimal})}},['kind','principalRubles','annualRatePercent','months','capitalization','rateChanges'])]};
// The same kind/field inventory serves the calculator validator and the
// semantic edit schema. These entries describe executable formulas, not live coverage.
const capabilitiesFor=(schemas:typeof calculatorSchema.anyOf)=>schemas.map(schema=>({
 kind:(schema.properties.kind as {enum:readonly string[]}).enum[0]!,
 version:calculatorVersion,
 effect:'pure_calculation' as const,
 schema,
 requiredFields:schema.required.filter(field=>field!=='kind'),
}));
export const legacyCalculatorCapabilities=capabilitiesFor(calculatorSchema.anyOf);
// Frozen pre-extension wire inventory. The executable registry remains open to
// registered calculators; adding one must never silently rewrite an old wire.
const baseWireKinds=new Set(["investment_change","tax_by_rules","insurance_case","savings_schedule","loan_capacity","loan_term","savings_goal","goal_term","refinance","affordability","reserve","percentage","goal_budget_gap","loan_budget","delivery_savings","transit_savings","savings_alternatives","bonus_goal","income_allocation","fee_tariff","secured_loan","card_grace","income_stress","debt_strategies","cash_schedule","deposit_net","deposit_early_close","savings_rate_change","deposit_or_prepay","deposit_bond","cash_runway","rent_increase","loan","deposit","real_return"]);
export const baseWireCalculatorCapabilities=legacyCalculatorCapabilities.filter(c=>baseWireKinds.has(c.kind));
export const registeredExtensionCapabilities=legacyCalculatorCapabilities.filter(c=>!baseWireKinds.has(c.kind));
export const standaloneInvestmentCapabilities=capabilitiesFor(standaloneInvestmentSchemas);
export const standaloneInvestmentRuntimeCapabilities=capabilitiesFor(standaloneInvestmentRuntimeSchemas);
export const cashflowCalendarCapabilities=capabilitiesFor([cashflowCalendarSchema]);
export const cashflowCalendarRuntimeCapabilities=capabilitiesFor([cashflowCalendarRuntimeSchema]);
export const depositContractCapabilities=capabilitiesFor(depositContractSchemas);
export const explicitDecisionCapabilities=capabilitiesFor(explicitDecisionSchemas);
export const extendedDecisionCapabilities=capabilitiesFor(extendedDecisionSchemas);
export const expressionCapabilities=capabilitiesFor([expressionSchema]);
export const calculatorCapabilities=[...legacyCalculatorCapabilities,...standaloneInvestmentRuntimeCapabilities,...cashflowCalendarCapabilities,...depositContractCapabilities,...explicitDecisionCapabilities,...extendedDecisionCapabilities,...expressionCapabilities];
export type LoanInput={kind:'loan';principalRubles:string;annualRatePercent:string;months:number;payment:'annuity'|'differentiated';prepayments?:{month:number;amountRubles:string;strategy:'reduce_term'|'reduce_payment'}[];rateChanges?:{month:number;annualRatePercent:string}[]};
export type BasicCalculatorInput=LoanInput|{kind:'deposit';principalRubles:string;annualRatePercent:string;months:number;capitalization:boolean;monthlyAdditionRubles?:string;rateChanges?:{month:number;annualRatePercent:string}[]}|{kind:'real_return';netReturnPercent:string;inflationPercent:string};
export const defaultDepositMonthlyAdditionRubles='0';
export type CalculatorInput=BasicCalculatorInput|ScenarioInput;
export type LoanRow={month:number;openingMinor:string;annualRateBps:number;interestMinor:string;principalMinor:string;paymentMinor:string;extraMinor:string;unusedExtraMinor:string;closingMinor:string};
export function uniformPrepaymentStrategy(input:LoanInput){
 const first=input.prepayments?.[0]?.strategy;
 return first&&input.prepayments?.every(event=>event.strategy===first)?first:null;
}
export type DepositRow={month:number;annualRateBps?:number;openingMinor:string;interestMinor:string;additionMinor:string;closingMinor:string};
export type BasicCalculatorResult={version:typeof calculatorVersion;kind:'loan';input:LoanInput;principalMinor:string;regularPaymentMinor:string;totalPaidMinor:string;interestMinor:string;months:number;interestSavedMinor:string;monthsSaved:number;unappliedPrepayments:number[];rows:LoanRow[];assumptions:string[]}
 |{version:typeof calculatorVersion;kind:'deposit';input:Extract<CalculatorInput,{kind:'deposit'}>;contributedMinor:string;interestMinor:string;endingMinor:string;rows:DepositRow[];assumptions:string[]}
 |{version:typeof calculatorVersion;kind:'real_return';input:Extract<CalculatorInput,{kind:'real_return'}>;realReturnPercent:string;assumptions:string[]};

export type CalculatorResult=BasicCalculatorResult|ScenarioResult;
const fail=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};
/** Decimal rubles/percent to hundredths. Grouping is accepted only in triples. */
function hundredths(text:string):bigint{
 const m=/^((?:0|[1-9][0-9]*|[1-9][0-9]{0,2}(?:[ \u00a0\u202f][0-9]{3})+))(?:[.,]([0-9]{1,2}))?$/.exec(text);
 if(!m)return fail();return BigInt(m[1]!.replace(/[ \u00a0\u202f]/g,''))*100n+BigInt((m[2]??'').padEnd(2,'0'));
}
/** Upper bound for nonnegative RUB input in the native calculator. This
 * does not bound an output balance after accrual or additional deposits. */
export const calculatorMoneyInputMaximumMinor=1_000_000_000_000_000n;
const amount=(s:string,positive=false)=>{const n=hundredths(s);if(n>calculatorMoneyInputMaximumMinor||positive&&n===0n)fail();return n;};
const rate=(s:string)=>{const n=hundredths(s);if(n>100_000n)fail();return n;};
const signedPercent=(s:string)=>{const n=(s.startsWith('-')?-1n:1n)*hundredths(s.replace(/^-/u,''));if(n< -10_000n||n>100_000n)fail();return n;};
/** Same scalar domain checked by the registered native input parser. The
 * caller may validate a percent before a separately proved base exists. */
export {rate as calculatorRateBasisPoints};
export function parseCalculatorInput(raw:unknown):CalculatorInput{return parseCalculatorInputInternal(raw);}
export function parseRelatedCalculatorInput(raw:unknown):CalculatorInput{return parseCalculatorInputInternal(raw,{relatedDepositSchedule:true});}
function parseCalculatorInputInternal(raw:unknown,options?:{relatedDepositSchedule:true}):CalculatorInput{
 if(raw!==null&&typeof raw==='object'&&(raw as {kind?:string}).kind==='refinance_contract')return parseRefinanceContract(raw);
 if(raw!==null&&typeof raw==='object'&&(raw as {kind?:string}).kind==='savings_account_contract')return parseSavingsAccountContract(raw);
 if(raw!==null&&typeof raw==='object'&&(raw as {kind?:string}).kind==='financial_expression')return parseExpressionInput(raw);
 if(raw!==null&&typeof raw==='object'&&isExtendedDecisionKind((raw as {kind?:string}).kind))return parseExtendedDecision(raw);
 if(raw!==null&&typeof raw==='object'&&isExplicitDecisionKind((raw as {kind?:string}).kind))return parseExplicitDecision(raw);
 if(raw!==null&&typeof raw==='object'&&isDepositContractKind((raw as {kind?:string}).kind))return parseDepositContract(raw,calculatorRublesMinor);
 if(raw!==null&&typeof raw==='object'&&(raw as {kind?:string}).kind==='cashflow_calendar')return parseCashflowCalendar(raw,calculatorRublesMinor);
 if(raw!==null&&typeof raw==='object'&&(standaloneInvestmentKinds as readonly string[]).includes(String((raw as {kind?:string}).kind)))return parseStandaloneInvestment(raw,calculatorRublesMinor);
 if(options?.relatedDepositSchedule===true&&raw!==null&&typeof raw==='object'&&(raw as {kind?:string}).kind==='investment_change'&&Object.hasOwn(raw,'trajectory'))return parseInvestmentTrajectory(raw,calculatorRublesMinor);
 const scheduled=options?.relatedDepositSchedule===true&&raw!==null&&typeof raw==='object'&&(raw as {kind?:string}).kind==='deposit'&&Object.hasOwn(raw,'rateChanges');
 try{assertClosedSchema(raw,scheduled?relatedDepositSchema:calculatorSchema);}catch{fail();}
 if(!['loan','deposit','real_return'].includes((raw as {kind:string}).kind)){const v=parseScenarioInput(raw);for(const [key,value]of Object.entries(v))if(typeof value==='string'&&key!=='kind'){if(key==='changePercent')signedPercent(value);else if(/RatePercent$|^percent$/u.test(key))rate(value);else if(/Rubles$/u.test(key))amount(value);}return v;}
 const v=structuredClone(raw) as BasicCalculatorInput;
 if(v.kind==='real_return'){signedPercent(v.netReturnPercent);if(signedPercent(v.inflationPercent)<=-10_000n)fail();return v;}
 amount(v.principalRubles,true);rate(v.annualRatePercent);
 if(v.kind==='deposit'){
  if(v.monthlyAdditionRubles!==undefined)amount(v.monthlyAdditionRubles);
  const seen=new Set<number>();for(const event of v.rateChanges??[]){rate(event.annualRatePercent);if(event.month<2||event.month>v.months||seen.has(event.month))fail();seen.add(event.month);}
  v.rateChanges?.sort((a,b)=>a.month-b.month);return v;
 }
 const months=new Set<number>();
 for(const event of v.prepayments??[]){amount(event.amountRubles,true);if(event.month>v.months||months.has(event.month))fail();months.add(event.month);}
 months.clear();for(const event of v.rateChanges??[]){rate(event.annualRatePercent);if(event.month>v.months||months.has(event.month))fail();months.add(event.month);}
 v.prepayments?.sort((a,b)=>a.month-b.month);v.rateChanges?.sort((a,b)=>a.month-b.month);return v;
}
export function calculateFinancial(raw:unknown):CalculatorResult{return calculateFinancialInternal(raw);}
export function calculateRelatedFinancial(raw:unknown):CalculatorResult{return calculateFinancialInternal(raw,{relatedDepositSchedule:true});}
/** No display-only owner changes its graph contract by being observed here. */
export function calculateFinancialWithNativeExactCandidates(raw:unknown){
 const k=raw&&typeof raw==='object'?(raw as {kind?:unknown}).kind:null;
 if(typeof k!=='string'||!nativeExactMoneyDescriptors.some(d=>d.owner===k))throw new TypeError('CALCULATOR_EXACT_OWNER_NOT_REGISTERED');
 const capture=nativeExactMoneyCapture(k),result=calculateFinancialInternal(raw,undefined,capture.observe);
 return {result,candidates:capture.finish(result.kind)};
}
function calculateFinancialInternal(raw:unknown,options?:{relatedDepositSchedule:true},exact?:ExactMoneyObserver):CalculatorResult{
 // This engine validates schema and arithmetic in one pass.
 if(raw!==null&&typeof raw==='object'&&(raw as {kind?:string}).kind==='savings_account_contract')return calculateSavingsAccountContract(raw);
 const kind=raw!==null&&typeof raw==='object'?(raw as {kind?:string}).kind:undefined;
 if(kind==='financial_expression')return calculateExpression(raw);
 if(isDepositContractKind(kind))return calculateDepositContract(raw,calculatorRublesMinor);
 if(kind==='cashflow_calendar')return calculateCashflowCalendar(raw,calculatorRublesMinor);
 if(kind==='investment_change'&&options?.relatedDepositSchedule===true&&Object.hasOwn(raw as object,'trajectory'))return calculateInvestmentTrajectory(raw,calculatorRublesMinor);
 const parsed=parseCalculatorInputInternal(raw,options);
 if(parsed.kind==='refinance_contract')return calculateRefinanceContract(parsed,input=>calculateFinancial(input) as Extract<BasicCalculatorResult,{kind:'loan'}>);
 if(parsed.kind==='savings_account_contract')return calculateSavingsAccountContract(parsed);
 if(isExtendedDecisionKind(parsed.kind))return calculateExtendedDecision(parsed);
 if(isExplicitDecisionKind(parsed.kind))return calculateExplicitDecision(parsed);
 if(parsed.kind==='bond_cashflow'||parsed.kind==='portfolio_cashflow'||parsed.kind==='ru_deposit_tax'||parsed.kind==='bond_risk'||parsed.kind==='ru_securities_tax')return calculateStandaloneInvestment(parsed,calculatorRublesMinor);
 if(!['loan','deposit','real_return'].includes(parsed.kind))return calculateScenario(parsed as ScenarioInput,{money:calculatorRublesMinor,payment:annuityPayment,exact,calculate:input=>calculateFinancial(input) as BasicCalculatorResult});
 const input=parsed as BasicCalculatorInput;
 if(input.kind==='real_return'){
  const real=realReturnRate(signedPercent(input.netReturnPercent),signedPercent(input.inflationPercent));
  return {version:calculatorVersion,kind:input.kind,input,realReturnPercent:real,assumptions:['Реальная доходность = (1 + чистая номинальная доходность) / (1 + инфляция) − 1.','Чистая доходность уже учитывает комиссии и налоги; оба процента относятся к одному периоду. Это введённые условия, не текущие рыночные данные.']};
 }
 if(input.kind==='deposit'){
  const x=monthlyAccount({initial:amount(input.principalRubles,true),rateBps:rate(input.annualRatePercent),months:input.months,capitalization:input.capitalization,regular:amount(input.monthlyAdditionRubles??defaultDepositMonthlyAdditionRubles),rates:new Map((input.rateChanges??[]).map(e=>[e.month,rate(e.annualRatePercent)])),includeRows:true});
  const balance=x.balance,contributed=x.contributed,totalInterest=x.interest;
  const rows:DepositRow[]=x.rows.map(r=>({month:r.month,...(input.rateChanges?.length?{annualRateBps:Number(r.rateBps)}:{}),openingMinor:String(r.opening),interestMinor:String(r.interest),additionMinor:String(r.addition),closingMinor:String(r.closing)}));
  return {version:calculatorVersion,kind:input.kind,input,contributedMinor:contributed.toString(),interestMinor:totalInterest.toString(),endingMinor:(balance+(input.capitalization?0n:totalInterest)).toString(),rows,assumptions:['Расчётная модель: годовая ставка / 12, равные месяцы; проценты округляются до копейки каждый месяц.','Пополнение поступает в конце месяца после начисления процентов. Без капитализации проценты выплачиваются отдельно и включены в общий итог.',...(input.rateChanges?.length?['Условная ставка изменяется перед начислением процентов за указанный месяц. Это сценарий реинвестирования/изменения условий, не обещание банка.']:[]),'Налоги, комиссии, ежедневный календарь и условия конкретного банка не включены. Это не официальный график банка.']};
 }
 const terms={principal:amount(input.principalRubles,true),rateBps:rate(input.annualRatePercent),months:input.months,payment:input.payment,
  rates:new Map((input.rateChanges??[]).map(event=>[event.month,rate(event.annualRatePercent)])),
  prepayments:new Map((input.prepayments??[]).map(event=>[event.month,{amount:amount(event.amountRubles),strategy:event.strategy}]))};
 const result=amortizingDebt(terms);
 const baseline=terms.prepayments.size?amortizingDebt({...terms,prepayments:new Map()}):result;
 return {version:calculatorVersion,kind:input.kind,input,principalMinor:result.principal.toString(),regularPaymentMinor:result.rows[0]!.paymentMinor,totalPaidMinor:result.total.toString(),interestMinor:result.interestTotal.toString(),months:result.rows.length,interestSavedMinor:(baseline.interestTotal-result.interestTotal).toString(),monthsSaved:baseline.rows.length-result.rows.length,unappliedPrepayments:(input.prepayments??[]).filter(e=>e.month>result.rows.length).map(e=>e.month),rows:result.rows,assumptions:['Расчётная модель: проценты на остаток долга по годовой ставке / 12, равные месяцы, округление до копейки; последний платёж выравнивает остаток. Аннуитетный платёж при необходимости увеличивается до суммы округлённых процентов и одной копейки основного долга.',...(input.rateChanges?.length?['Изменение ставки действует перед указанным ежемесячным платежом; платёж пересчитывается до текущего планового срока.']:[]),...(input.prepayments?.length?['Досрочное погашение — после обычного платежа в указанном месяце. Уменьшение срока сохраняет платёж (у дифференцированного — основной долг в платеже); уменьшение платежа сохраняет текущий плановый срок.']:[]),...(input.prepayments?.length?['Экономия сравнивается с той же последовательностью ставок без досрочных платежей. Неиспользованные досрочные суммы показаны отдельно.']:[]),'Комиссии, страховки, налоги, переносы дат и банковский ежедневный метод не включены. Это не официальный график банка; реальные операции и обязательства не изменяются.']};
}
export function calculatorText(r:CalculatorResult){
 if('metrics'in r&&r.kind==='financial_expression')return expressionResultText(r);
 if('metrics'in r&&isExtendedDecisionKind(r.kind))return extendedDecisionResultText(r);
 if('metrics'in r&&isExplicitDecisionKind(r.kind))return explicitDecisionResultText(r);
 if('metrics'in r&&isDepositContractKind(r.kind))return depositContractResultText(r);
 if('metrics'in r)return nativeScenarioMetricsText({title:r.title,metrics:nativeScenarioDisplayMetrics(r)});
 if(r.kind==='real_return')return `Реальная доходность по введённым условиям: ${r.realReturnPercent.replace('.',',')}%. Это расчётная модель, а не прогноз.`;
 if(r.kind==='deposit')return `По введённым условиям за ${r.input.months} мес.: внесено ${rubles(r.contributedMinor)}, проценты ${rubles(r.interestMinor)}, всего ${rubles(r.endingMinor)}. Расчётная модель без налогов и комиссий.`;
 return nativeLoanText(r);
}

export function calculatorRublesMinor(value:string){return amount(value).toString();}
