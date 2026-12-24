import type {ExactMoneyObserver} from './native-exact-money.ts';
import {monthlyAccount,minimumMonthlyTopUp} from './monthly-account-core.ts';
import {fixedPaymentDebt} from './debt-fixed-core.ts';
import type {ExpressionInput} from './next/financial-expression.ts';
import type {SavingsAccountInput} from './savings-account-calculator.ts';
import type {RefinanceContractInput} from './refinance-contract-calculator.ts';
import type {ExtendedDecisionInput} from './next/extended-financial-decisions.ts';
import {planningSchemas,calculatePlanning} from './planning-calculators.ts';
import type {ExplicitCalculatorInput} from './next/explicit-decision-calculator.ts';
import type {DepositContractInput} from './deposit-contract-calculator.ts';
import type {StandaloneInvestmentInput} from './standalone-investments.ts';
import type {CashflowCalendarInput,CashflowCalendarDetails} from './cashflow-calendar.ts';
import type {PlanningInput} from './planning-calculators.ts';
import {assertClosedSchema} from './closed-schema.ts';
import type {BasicCalculatorInput,BasicCalculatorResult} from './calculators.ts';
import {calculateExtraScenario,extraScenarioSchemas,extraCalculatorKinds} from './next/scenario-tools.ts';
import type {ExtraScenarioInput} from './next/scenario-tools.ts';
import {decisionScenarioSchemas,decisionCalculatorKinds,calculateDecisionScenario} from './next/decision-scenario-calculators.ts';
import type {DecisionScenarioInput} from './next/decision-scenario-calculators.ts';
const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const k=(v:string)=>({type:'string',enum:[v]}),decimal={type:'string',minLength:1,maxLength:40,pattern:'^[0-9][0-9 \\u00a0\\u202f]*(?:[.,][0-9]{1,2})?$'},months={type:'integer',minimum:1,maximum:600};
export const scenarioSchemas=[...planningSchemas,
 closed({kind:k('loan_capacity'),monthlyPaymentRubles:decimal,annualRatePercent:decimal,months}),
 closed({kind:k('loan_term'),principalRubles:decimal,annualRatePercent:decimal,monthlyPaymentRubles:decimal}),
 closed({kind:k('savings_goal'),targetRubles:decimal,initialRubles:decimal,annualRatePercent:decimal,months}),
 closed({kind:k('goal_term'),targetRubles:decimal,initialRubles:decimal,annualRatePercent:decimal,monthlyAdditionRubles:decimal}),
 closed({kind:k('refinance'),principalRubles:decimal,currentRatePercent:decimal,currentMonths:months,newRatePercent:decimal,newMonths:months,upfrontFeesRubles:decimal}),
 closed({kind:k('affordability'),priceRubles:decimal,availableRubles:decimal,monthlyIncomeRubles:decimal,monthlyExpensesRubles:decimal,reserveRubles:decimal,months}),
 closed({kind:k('reserve'),monthlyExpensesRubles:decimal,reserveMonths:months,availableRubles:decimal}),
 closed({kind:k('percentage'),baseRubles:decimal,percent:decimal}),
 ...extraScenarioSchemas,
 ...decisionScenarioSchemas,
];
export type BaseScenarioInput=
 |{kind:'loan_capacity';monthlyPaymentRubles:string;annualRatePercent:string;months:number}
 |{kind:'loan_term';principalRubles:string;annualRatePercent:string;monthlyPaymentRubles:string}
 |{kind:'savings_goal';targetRubles:string;initialRubles:string;annualRatePercent:string;months:number}
 |{kind:'goal_term';targetRubles:string;initialRubles:string;annualRatePercent:string;monthlyAdditionRubles:string}
 |{kind:'refinance';principalRubles:string;currentRatePercent:string;currentMonths:number;newRatePercent:string;newMonths:number;upfrontFeesRubles:string}
 |{kind:'affordability';priceRubles:string;availableRubles:string;monthlyIncomeRubles:string;monthlyExpensesRubles:string;reserveRubles:string;months:number}
 |{kind:'reserve';monthlyExpensesRubles:string;reserveMonths:number;availableRubles:string}
 |{kind:'percentage';baseRubles:string;percent:string};
export type ScenarioInput=BaseScenarioInput|PlanningInput|ExtraScenarioInput|DecisionScenarioInput|StandaloneInvestmentInput|CashflowCalendarInput|DepositContractInput|ExplicitCalculatorInput|ExtendedDecisionInput|ExpressionInput|SavingsAccountInput|RefinanceContractInput;
type ScenarioRow={month:number;amountMinor:string;closingMinor:string};
export type ScenarioResult={version:'cashneuro-scenario/1';kind:ScenarioInput['kind'];input:ScenarioInput;title:string;metrics:{metricId?:string;label:string;value:string;unit:'money'|'count'|'percent'}[];rows:ScenarioRow[];assumptions:string[];scenarios?:BasicCalculatorResult[];
 debtSchedules?:{label:string;rows:ScenarioRow[]}[];days?:{date:string;amountMinor:string;closingMinor:string}[];calendar?:CashflowCalendarDetails};
export function parseScenarioInput(raw:unknown):ScenarioInput{assertClosedSchema(raw,{anyOf:scenarioSchemas});return structuredClone(raw) as ScenarioInput;}
const round=(a:bigint,b:bigint)=>(a+b/2n)/b,decimalRubles=(n:bigint)=>(n/100n)+'.'+(n%100n).toString().padStart(2,'0');
const fail=(code:string):never=>{throw new TypeError(code);};
const maxPrincipal=1_000_000_000_000_000n,monthDenominator=120000n;
/** Greatest opening balance with opening + rounded monthly interest <= cash.
 * The inequality is exact for nonnegative integer minor units, half-up rounding. */
const openingLimit=(cash:bigint,bps:bigint)=>(cash*monthDenominator+monthDenominator/2n-1n)/(monthDenominator+bps);
/** Maximal principal under the ordinary annuity formula AND the final adjusted payment.
 * For a candidate bound U, all smaller principals have regular payment <= A(U).
 * Invert the capped final payment and the preceding A(U) payments. Any principal
 * above the resulting bound is infeasible, even if its own regular payment is lower.
 * Repeat only when that bound decreases; no repeated generation of full loan schedules. */
function capacityPrincipal(cap:bigint,bps:bigint,months:number,payment:(p:bigint,b:bigint,m:number)=>bigint,limit=maxPrincipal){
 let lo=0n,hi=cap*BigInt(months);if(hi>limit)hi=limit;
 while(lo<hi){const mid=(lo+hi+1n)/2n;if(payment(mid,bps,months)<=cap)lo=mid;else hi=mid-1n;}
 while(lo){
  const ordinary=payment(lo,bps,months);let allowed=openingLimit(cap,bps);
  for(let m=1;m<months;m++){allowed=openingLimit(allowed+ordinary,bps);if(allowed>=lo)break;}
  if(allowed>=lo)return lo;
  lo=allowed;
 }
 return 0n;
}
export function calculateScenario(rawInput:ScenarioInput,tools:{exact?:ExactMoneyObserver;money:(v:string)=>string;payment:(principal:bigint,rate:bigint,months:number)=>bigint;calculate:(input:BasicCalculatorInput)=>BasicCalculatorResult}):ScenarioResult{
 if(decisionCalculatorKinds.includes(rawInput.kind))return calculateDecisionScenario(rawInput as DecisionScenarioInput,tools,(cap,bps,n,limit)=>capacityPrincipal(cap,bps,n,tools.payment,limit>maxPrincipal?maxPrincipal:limit));
 if(extraCalculatorKinds.includes(rawInput.kind))return calculateExtraScenario(rawInput as ExtraScenarioInput,tools);
 if(['investment_change','tax_by_rules','insurance_case','savings_schedule'].includes(rawInput.kind))return calculatePlanning(rawInput as PlanningInput,tools.money,tools.exact);
 const input=rawInput as BaseScenarioInput;
 const amount=(s:string)=>BigInt(tools.money(s)),rate=(s:string)=>{const n=amount(s);if(n>100000n)fail('CALCULATOR_INPUT_INVALID');return n;};
 for(const [key,v]of Object.entries(input))if(typeof v==='string'&&key!=='kind'){amount(v);if(/RatePercent$|^percent$/u.test(key))rate(v);}
 const r:ScenarioResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Расчётный сценарий',metrics:[],rows:[],assumptions:['Сценарий по введённым условиям не меняет операции и обязательства. Равные месяцы, годовая ставка / 12, округление до копейки.']};
 const metric=(metricId:string|null,label:string,value:bigint,unit:'money'|'count'|'percent'='money')=>r.metrics.push({...(metricId?{metricId}:{}),label,value:value.toString(),unit});
 const loan=(p:bigint,rate:string,n:number)=>tools.calculate({kind:'loan',principalRubles:decimalRubles(p),annualRatePercent:rate,months:n,payment:'annuity'}) as Extract<BasicCalculatorResult,{kind:'loan'}>;
 if(input.kind==='loan_capacity'){
  const payment=amount(input.monthlyPaymentRubles),bps=rate(input.annualRatePercent);if(!payment)fail('CALCULATOR_POSITIVE_PAYMENT_REQUIRED');
  // A finite engine INPUT ceiling is not the answer to an unconstrained
  // maximum. Establish the mathematical maximum under the payment cap
  // first (bounded by 600 payments), then decide whether we can model it.
  const principal=capacityPrincipal(payment,bps,input.months,tools.payment,payment*BigInt(input.months));
  if(principal>maxPrincipal)fail('CALCULATOR_CAPACITY_OUTSIDE_DOMAIN');
  if(!principal)fail('CALCULATOR_PAYMENT_TOO_SMALL');const schedule=loan(principal,input.annualRatePercent,input.months);
  if(schedule.rows.some(r=>BigInt(r.paymentMinor)>payment))fail('CALCULATOR_CAPACITY_INVARIANT');
  r.title='Сумма кредита под заданный платёж';metric("principal",'Расчётная сумма кредита',principal);metric("payment",'Обычный платёж',BigInt(schedule.regularPaymentMinor));metric("interest",'Проценты',BigInt(schedule.interestMinor));r.scenarios=[schedule];r.assumptions.push('Ограничение платежа действует и на последний выравнивающий платёж. Это не одобрение банка. Страховки, комиссии и долговая нагрузка не включены.');
 }else if(input.kind==='loan_term'){
  const principal=amount(input.principalRubles),payment=amount(input.monthlyPaymentRubles),bps=rate(input.annualRatePercent);if(!principal||!payment)fail('CALCULATOR_POSITIVE_PAYMENT_REQUIRED');
  const x=fixedPaymentDebt({initial:principal,payment,rateBps:bps,months:600,stopAtPayoff:true,includeRows:true,onNonAmortizing:()=>fail('CALCULATOR_PAYMENT_BELOW_INTEREST')});
  if(x.balance)fail('CALCULATOR_TERM_EXCEEDS_600_MONTHS');r.rows=x.rows;r.title='Срок погашения при заданном платеже';metric("months",'Срок, месяцев',BigInt(x.months),'count');metric("interest",'Проценты',x.cost);metric("total_paid",'Всего выплат',principal+x.cost);
 }else if(input.kind==='savings_goal'||input.kind==='goal_term'){
  const target=amount(input.targetRubles),initial=amount(input.initialRubles),bps=rate(input.annualRatePercent);
  const x=input.kind==='savings_goal'?minimumMonthlyTopUp({initial,rateBps:bps,months:input.months,capitalization:true},target):{...monthlyAccount({initial,rateBps:bps,months:600,capitalization:true,regular:amount(input.monthlyAdditionRubles),stopAt:target,includeRows:true}),regular:amount(input.monthlyAdditionRubles)};
  if(x.balance<target)fail('CALCULATOR_GOAL_NOT_REACHED');
  const months=x.months,addition=x.regular,balance=x.balance;
  r.rows=x.rows.map(y=>({month:y.month,amountMinor:String(y.addition),closingMinor:String(y.closing)}));
  r.title='План накопления на цель';metric("target",'Цель',target);metric("monthly_addition",'Пополнение в конце месяца',addition);metric("months",'Срок, месяцев',BigInt(months),'count');metric("ending",'Итог накоплений',balance);r.assumptions.push('Ставка — условие сценария, не гарантированная доходность. Налоги, комиссии и изменение цены цели не включены.');
 }else if(input.kind==='refinance'){
  const principal=amount(input.principalRubles);if(!principal)fail('CALCULATOR_INPUT_INVALID');const old=loan(principal,input.currentRatePercent,input.currentMonths),next=loan(principal,input.newRatePercent,input.newMonths),fees=amount(input.upfrontFeesRubles);
  const saving=BigInt(old.totalPaidMinor)-BigInt(next.totalPaidMinor)-fees;
  r.title='Сравнение рефинансирования';metric(null,'Текущий платёж',BigInt(old.regularPaymentMinor));metric("payment",'Новый платёж',BigInt(next.regularPaymentMinor));metric("change",'Снижение платежа',BigInt(old.regularPaymentMinor)-BigInt(next.regularPaymentMinor));metric("net_result",'Экономия процентов за вычетом разовых расходов',saving);metric("cost",'Разовые расходы',fees);r.scenarios=[old,next];r.assumptions.push('Сравниваются полные оставшиеся сроки. Это не официальная ПСК; дополнительные страховки и комиссии следует включить в разовые расходы. Уменьшение платежа само по себе не означает экономию.');
  if(saving>=0n){
   // Find the first month after which cumulative savings stay nonnegative.
   // A temporary benefit can disappear again when the new term is longer.
   let month=Math.max(old.rows.length,next.rows.length),cumulative=saving;
   while(month){
    const index=month-1;
    cumulative-=BigInt(old.rows[index]?.paymentMinor??'0')-BigInt(next.rows[index]?.paymentMinor??'0');
    if(cumulative<0n)break;
    month--;
   }
   metric(null,'Срок окупаемости, месяцев',BigInt(month),'count');
   r.assumptions.push('Окупаемость — первый месяц, после которого накопленная экономия за вычетом разовых расходов остаётся неотрицательной до конца обоих графиков. Ноль означает окупаемость с начала расчёта.');
  }else r.assumptions.push('Разовые расходы и платежи по новому графику не окупаются за весь срок сравнения.');
 }else if(input.kind==='affordability'){
  const reserve=amount(input.reserveRubles),flow=amount(input.monthlyIncomeRubles)-amount(input.monthlyExpensesRubles);let balance=amount(input.availableRubles)-amount(input.priceRubles);const sufficient=balance>=reserve;
  r.title='Влияние покупки на запас денег';metric(null,'После покупки',balance);metric("cashflow",'Ежемесячный денежный поток',flow);metric(null,'Требуемый резерв',reserve);for(let m=1;m<=input.months;m++){balance+=flow;r.rows.push({month:m,amountMinor:flow.toString(),closingMinor:balance.toString()});}metric("ending",'В конце сценария',balance);r.assumptions.push(sufficient&&r.rows.every(p=>BigInt(p.closingMinor)>=reserve)?'В заданном сценарии резерв сохраняется.':'В заданном сценарии резерв нарушается.');r.assumptions.push('Доходы и расходы заданы явно. Неизвестные обязательства и изменения не предсказываются.');
 }else if(input.kind==='reserve'){
  const target=amount(input.monthlyExpensesRubles)*BigInt(input.reserveMonths),current=amount(input.availableRubles);r.title='Расчёт финансового резерва';metric("target",'Целевой резерв',target);metric(null,'Уже доступно',current);metric("shortfall",'Осталось накопить',target>current?target-current:0n);r.assumptions.push('Число месяцев резерва задано пользователем, а не считается универсально достаточным.');
 }else{r.title='Расчёт процента от суммы';metric(null,'Исходная сумма',amount(input.baseRubles));metric("share",'Доля от суммы',round(amount(input.baseRubles)*rate(input.percent),10000n));}
 return r;
}
