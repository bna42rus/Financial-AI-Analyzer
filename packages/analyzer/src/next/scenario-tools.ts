import type {ExactMoneyObserver} from '../native-exact-money.ts';
import {monthlyInterest} from '../monthly-account-core.ts';
import {dateFact} from '../../../finance-core/src/model.ts';
import type {BasicCalculatorInput,BasicCalculatorResult} from '../calculators.ts';
import type {ScenarioResult} from '../scenario-calculators.ts';
import {budgetScenarioSchemas,budgetScenarioKinds,calculateBudgetScenario} from './budget-scenario-calculators.ts';
import type {BudgetScenarioInput} from './budget-scenario-calculators.ts';

const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const kind=(value:string)=>({type:'string',enum:[value]});
const decimal={type:'string',minLength:1,maxLength:40,pattern:'^[0-9][0-9 \\u00a0\\u202f]*(?:[.,][0-9]{1,2})?$'};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const months={type:'integer',minimum:1,maximum:600};
export const extraScenarioSchemas=[...budgetScenarioSchemas,
 closed({kind:kind('secured_loan'),priceRubles:decimal,downPaymentRubles:decimal,annualRatePercent:decimal,months,
  upfrontFeesRubles:decimal,monthlyInsuranceRubles:decimal}),
 closed({kind:kind('card_grace'),statementRubles:decimal,alreadyPaidRubles:decimal,graceThrough:date,asOf:date}),
 closed({kind:kind('income_stress'),initialRubles:decimal,monthlyIncomeRubles:decimal,monthlyExpensesRubles:decimal,
  incomeDropPercent:decimal,months}),
 closed({kind:kind('debt_strategies'),monthlyBudgetRubles:decimal,debts:{type:'array',minItems:2,maxItems:12,
  items:closed({balanceRubles:decimal,annualRatePercent:decimal,minimumRubles:decimal})}}),
 closed({kind:kind('cash_schedule'),initialRubles:decimal,asOf:date,through:date,events:{type:'array',minItems:1,maxItems:64,
  items:closed({date,kind:{type:'string',enum:['income','expense']},amountRubles:decimal})}}),
 closed({kind:kind('deposit_net'),principalRubles:decimal,annualRatePercent:decimal,months,capitalization:{type:'boolean'},monthlyAdditionRubles:decimal,feesRubles:decimal,taxRubles:decimal}),
 closed({kind:kind('deposit_early_close'),principalRubles:decimal,annualRatePercent:decimal,months,capitalization:{type:'boolean'},elapsedMonths:months,earlyRatePercent:decimal,earlyCapitalization:{type:'boolean'},feesRubles:decimal}),
 closed({kind:kind('savings_rate_change'),principalRubles:decimal,annualRatePercent:decimal,newRatePercent:decimal,daysBefore:{type:'integer',minimum:0,maximum:3650},daysAfter:{type:'integer',minimum:1,maximum:3650},yearDays:{type:'integer',enum:[365,366]}}),
 closed({kind:kind('deposit_or_prepay'),principalRubles:decimal,annualRatePercent:decimal,months,cashRubles:decimal,depositRatePercent:decimal,capitalization:{type:'boolean'},feesRubles:decimal,taxRubles:decimal}),
 closed({kind:kind('deposit_bond'),principalRubles:decimal,months,depositPayoutRubles:decimal,depositCostsRubles:decimal,bondPayoutRubles:decimal,bondCostsRubles:decimal}),
 closed({kind:kind('cash_runway'),initialRubles:decimal,monthlyExpensesRubles:decimal}),
 closed({kind:kind('rent_increase'),initialRubles:decimal,monthlyIncomeRubles:decimal,monthlyExpensesRubles:decimal,currentRentRubles:decimal,newRentRubles:decimal,months}),
];
export const extraCalculatorKinds=extraScenarioSchemas.map(schema=>(schema.properties.kind as ReturnType<typeof kind>).enum[0]!);
export const depositAndCashCalculatorKinds=['deposit_net','deposit_early_close','savings_rate_change','deposit_or_prepay','cash_runway','rent_increase'] satisfies string[];
export type ExtraScenarioInput=BudgetScenarioInput
 |{kind:'secured_loan';priceRubles:string;downPaymentRubles:string;annualRatePercent:string;months:number;upfrontFeesRubles:string;monthlyInsuranceRubles:string}
 |{kind:'card_grace';statementRubles:string;alreadyPaidRubles:string;graceThrough:string;asOf:string}
 |{kind:'income_stress';initialRubles:string;monthlyIncomeRubles:string;monthlyExpensesRubles:string;incomeDropPercent:string;months:number}
 |{kind:'debt_strategies';monthlyBudgetRubles:string;debts:{balanceRubles:string;annualRatePercent:string;minimumRubles:string}[]}
 |{kind:'cash_schedule';initialRubles:string;asOf:string;through:string;events:{date:string;kind:'income'|'expense';amountRubles:string}[]}
 |{kind:'deposit_net';principalRubles:string;annualRatePercent:string;months:number;capitalization:boolean;monthlyAdditionRubles:string;feesRubles:string;taxRubles:string}
 |{kind:'deposit_early_close';principalRubles:string;annualRatePercent:string;months:number;capitalization:boolean;elapsedMonths:number;earlyRatePercent:string;earlyCapitalization:boolean;feesRubles:string}
 |{kind:'savings_rate_change';principalRubles:string;annualRatePercent:string;newRatePercent:string;daysBefore:number;daysAfter:number;yearDays:365|366}
 |{kind:'deposit_or_prepay';principalRubles:string;annualRatePercent:string;months:number;cashRubles:string;depositRatePercent:string;capitalization:boolean;feesRubles:string;taxRubles:string}
 |{kind:'deposit_bond';principalRubles:string;months:number;depositPayoutRubles:string;depositCostsRubles:string;bondPayoutRubles:string;bondCostsRubles:string}
 |{kind:'cash_runway';initialRubles:string;monthlyExpensesRubles:string}
 |{kind:'rent_increase';initialRubles:string;monthlyIncomeRubles:string;monthlyExpensesRubles:string;currentRentRubles:string;newRentRubles:string;months:number};
const decimalRubles=(n:bigint)=>(n/100n)+'.'+(n%100n).toString().padStart(2,'0');
const fail=(code:string):never=>{throw new TypeError(code);};
const min=(a:bigint,b:bigint)=>a<b?a:b;
const interestForMonth=monthlyInterest;

function debtSchedule(input:Extract<ExtraScenarioInput,{kind:'debt_strategies'}>,money:(v:string)=>bigint,method:'rate'|'balance'){
 const budget=money(input.monthlyBudgetRubles);
 const active=input.debts.map((debt,index)=>({index,balance:money(debt.balanceRubles),rate:money(debt.annualRatePercent),minimum:money(debt.minimumRubles)}));
 if(!budget||active.some(debt=>debt.balance===0n||debt.rate>100000n))fail('CALCULATOR_DEBT_BUDGET_INSUFFICIENT');
 const rows:ScenarioResult['rows']=[];
 let interestTotal=0n;
 for(let month=1;month<=600;month++){
  let spare=budget;
  for(const debt of active){
   if(debt.balance===0n)continue;
   const interest=interestForMonth(debt.balance,debt.rate);
   debt.balance+=interest;interestTotal+=interest;
   const regular=min(debt.balance,debt.minimum);
   // A nominal minimum may exceed the balance plus accrued interest.
   // Check the actual required payments before allocating any extra money.
   if(regular>spare)fail('CALCULATOR_DEBT_BUDGET_INSUFFICIENT');
   debt.balance-=regular;spare-=regular;
  }
  const ordered=active.filter(debt=>debt.balance>0n).sort((a,b)=>{
   const sort=method==='rate'?b.rate-a.rate:a.balance-b.balance;
   return sort>0n?1:sort<0n?-1:a.index-b.index;
  });
  for(const debt of ordered){const extra=min(debt.balance,spare);debt.balance-=extra;spare-=extra;if(!spare)break;}
  const closing=active.reduce((n,debt)=>n+debt.balance,0n);
  rows.push({month,amountMinor:String(budget-spare),closingMinor:String(closing)});
  if(closing===0n)return {rows,interestTotal};
 }
 return fail('CALCULATOR_TERM_EXCEEDS_600_MONTHS');
}

function isBudgetScenario(input:ExtraScenarioInput):input is BudgetScenarioInput{return budgetScenarioKinds.includes(input.kind);}

export function calculateExtraScenario(input:ExtraScenarioInput,tools:{exact?:ExactMoneyObserver;money:(v:string)=>string;calculate:(input:BasicCalculatorInput)=>BasicCalculatorResult}):ScenarioResult{
 if(isBudgetScenario(input))return calculateBudgetScenario(input,tools);
 const money=(value:string)=>BigInt(tools.money(value));
 const result:ScenarioResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Расчёт по заданным условиям',metrics:[],rows:[],assumptions:[]};
 const metric=(metricId:string|null,label:string,value:bigint,unit:'money'|'count'='money')=>result.metrics.push({...(metricId?{metricId}:{}),label,value:String(value),unit});
 if(input.kind==='deposit_bond'){
  const principal=money(input.principalRubles);
  if(!principal)fail('CALCULATOR_INPUT_INVALID');
  const deposit=money(input.depositPayoutRubles)-money(input.depositCostsRubles);
  const bond=money(input.bondPayoutRubles)-money(input.bondCostsRubles);
  result.title='Вклад и облигации на одном горизонте';
  metric(null,'Сумма вложения',principal);metric(null,'Горизонт, месяцев',BigInt(input.months),'count');
  metric(null,'Чистый результат вклада',deposit-principal);metric(null,'Чистый результат облигаций',bond-principal);
  metric(null,'Разница в пользу облигаций',bond-deposit);
  result.assumptions=['Выплаты и расходы заданы для всего срока. В них учитываются возврат вложенной суммы, проценты или купоны, цена продажи и все указанные комиссии и налоги.',
   'Цена продажи и выплаты по облигациям — условия сценария. При досрочной продаже или проблемах у эмитента возможен убыток. Сравните доступность денег до конца срока.'];
  return result;
 }
 const deposit=(principalRubles:string,annualRatePercent:string,months:number,capitalization:boolean,monthlyAdditionRubles='0')=>{
  const value=tools.calculate({kind:'deposit',principalRubles,annualRatePercent,months,capitalization,monthlyAdditionRubles});
  if(value.kind!=='deposit')return fail('CALCULATOR_INPUT_INVALID');
  return value;
 };
 if(input.kind==='secured_loan'){
  const price=money(input.priceRubles),down=money(input.downPaymentRubles),fees=money(input.upfrontFeesRubles),insurance=money(input.monthlyInsuranceRubles);
  if(down>=price)fail('CALCULATOR_DOWN_PAYMENT_MUST_BE_BELOW_PRICE');
  const credit=tools.calculate({kind:'loan',principalRubles:decimalRubles(price-down),annualRatePercent:input.annualRatePercent,months:input.months,payment:'annuity'});
  if(credit.kind!=='loan')return fail('CALCULATOR_INPUT_INVALID');
  const insuranceTotal=insurance*BigInt(credit.months),interest=BigInt(credit.interestMinor);
  result.title='Покупка с первоначальным взносом';
  metric("principal",'Тело кредита',price-down);
  metric("payment",'Регулярный платёж со страховкой',BigInt(credit.regularPaymentMinor)+insurance);
  metric("interest",'Проценты',interest);metric(null,'Вся страховка',insuranceTotal);metric(null,'Разовые комиссии',fees);
  metric("cost",'Расходы сверх цены покупки',interest+insuranceTotal+fees);
  metric("total_cost",'Итого вместе с первоначальным взносом',down+BigInt(credit.totalPaidMinor)+insuranceTotal+fees);
  result.rows=credit.rows.map(row=>({month:row.month,amountMinor:String(BigInt(row.paymentMinor)+insurance),closingMinor:row.closingMinor}));
  result.assumptions.push('Аннуитетный график с постоянной ставкой. Взнос и комиссии платятся сразу, страховка ежемесячно по указанной цене.');
 }else if(input.kind==='card_grace'){
  const statement=money(input.statementRubles),paid=money(input.alreadyPaidRubles);
  dateFact({precision:'day',date:input.asOf});dateFact({precision:'day',date:input.graceThrough});
  const days=(Date.parse(input.graceThrough)-Date.parse(input.asOf))/86_400_000;
  result.title='Платёж по условиям льготного периода';
  metric("shortfall",'Осталось внести по сумме выписки',statement>paid?statement-paid:0n);
  metric(null,days<0?'Дней с окончания указанного срока':'Дней до указанного срока',BigInt(Math.abs(days)),'count');
  result.assumptions.push('Дата окончания — '+input.graceThrough+'. Уже внесённые платежи должны быть зачтены банком в погашение этой выписки.');
  if(days<0)result.assumptions.push('Указанный срок прошёл. Для проверки начисленных процентов нужны условия договора и фактические даты проводок.');
 }else if(input.kind==='income_stress'){
  const initial=money(input.initialRubles),income=money(input.monthlyIncomeRubles),expense=money(input.monthlyExpensesRubles),drop=money(input.incomeDropPercent);
  if(drop>10000n)fail('CALCULATOR_INCOME_DROP_OUT_OF_RANGE');
  const changed=(income*(10000n-drop)+5000n)/10000n,net=changed-expense;
  result.title='Сценарий снижения дохода';
  metric("monthly_income",'Доход после снижения',changed);metric("cashflow",'Изменение за месяц',net);
  let balance=initial,firstShortage:number|null=null;
  for(let month=1;month<=input.months;month++){
   balance+=net;
   if(balance<0n&&firstShortage===null)firstShortage=month;
   result.rows.push({month,amountMinor:String(net),closingMinor:String(balance)});
  }
  metric("ending",'Остаток на конец сценария',balance);
  if(firstShortage!==null)metric("first_shortage",'Первый месяц с дефицитом',BigInt(firstShortage),'count');
  result.assumptions.push('Доходы и расходы постоянны в каждом месяце. Дефицит рассчитан на конец месяца, фактические даты отдельных платежей не заданы.');
 }else if(input.kind==='debt_strategies'){
  result.title='Очередность погашения долгов';
  const expensive=debtSchedule(input,money,'rate'),small=debtSchedule(input,money,'balance');
  metric(null,'Сначала дорогие · проценты',expensive.interestTotal);metric(null,'Сначала дорогие · месяцев',BigInt(expensive.rows.length),'count');
  metric(null,'Сначала небольшие · проценты',small.interestTotal);metric(null,'Сначала небольшие · месяцев',BigInt(small.rows.length),'count');
  result.debtSchedules=[{label:'По наибольшей ставке',rows:expensive.rows},{label:'По наименьшему остатку',rows:small.rows}];
  result.assumptions.push('У каждого долга фиксированная ставка и обязательный минимальный платёж, ограниченный остатком с процентами. Проценты начисляются до платежа. Если минимум не покрывает проценты, непогашенная часть остаётся в долге. Оставшиеся деньги идут на выбранный долг. Комиссии и новые заимствования отсутствуют.');
 }else if(input.kind==='deposit_net'){
  const value=deposit(input.principalRubles,input.annualRatePercent,input.months,input.capitalization,input.monthlyAdditionRubles);
  const gross=BigInt(value.interestMinor),fees=money(input.feesRubles),tax=money(input.taxRubles),net=gross-fees-tax;
  result.title='Чистый доход по вкладу';
  metric("interest",'Начисленные проценты',gross);metric(null,'Указанные комиссии',fees);metric("tax",'Указанный налог',tax);metric("net_result",'Чистый доход',net);
  metric("ending",'Сумма взносов и чистого дохода',BigInt(value.contributedMinor)+net);
  const contributed=BigInt(value.contributedMinor);
  if(contributed>0n){const magnitude=( (net<0n?-net:net)*10000n+contributed/2n)/contributed;
   result.metrics.push({label:'Чистый доход в процентах от всех взносов за срок',value:String(net<0n?-magnitude:magnitude),unit:'percent'});}
  result.scenarios=[value];
  result.assumptions.push('Комиссии и налог заданы суммами и вычитаются в конце. Доля от общей суммы взносов относится ко всему сроку.');
 }else if(input.kind==='deposit_early_close'){
  if(input.elapsedMonths>=input.months)fail('CALCULATOR_EARLY_CLOSE_TERM');
  const planned=deposit(input.principalRubles,input.annualRatePercent,input.months,input.capitalization);
  const accrued=deposit(input.principalRubles,input.annualRatePercent,input.elapsedMonths,input.capitalization);
  const closed=deposit(input.principalRubles,input.earlyRatePercent,input.elapsedMonths,input.earlyCapitalization);
  const fees=money(input.feesRubles),earlyInterest=BigInt(closed.interestMinor);
  result.title='Досрочное закрытие вклада по указанному пересчёту';
  metric(null,'Проценты к исходному сроку',BigInt(planned.interestMinor));
  metric(null,'Проценты за прошедший срок по исходной ставке',BigInt(accrued.interestMinor));
  metric("interest",'Проценты после пересчёта',earlyInterest);metric(null,'Указанная комиссия при закрытии',fees);
  metric("ending",'Сумма к получению при закрытии',BigInt(closed.endingMinor)-fees);
  metric(null,'Разница процентов за прошедший срок',BigInt(accrued.interestMinor)-earlyInterest);
  result.assumptions.push('Весь прошедший срок пересчитан по указанной досрочной ставке. Модель считает полные месяцы без пополнений и частичных снятий. Налог и уже выплаченные вне вклада проценты в этот сценарий не входят.');
 }else if(input.kind==='savings_rate_change'){
  const balance=money(input.principalRubles),before=money(input.annualRatePercent),after=money(input.newRatePercent);
  const divisor=BigInt(input.yearDays)*10000n;
  const accrue=(n:bigint)=>(balance*n+divisor/2n)/divisor;
  const baseline=accrue(before*BigInt(input.daysBefore+input.daysAfter));
  const changed=accrue(before*BigInt(input.daysBefore)+after*BigInt(input.daysAfter));
  result.title='Влияние изменения ставки накопительного счёта';
  metric(null,'Проценты при неизменной ставке',baseline);metric("interest",'Проценты после изменения ставки',changed);metric("change",'Разница процентов',changed-baseline);
  result.assumptions.push('Фиксированный ежедневный остаток, база '+input.yearDays+' дней. Простые проценты округляются до копейки по итогу, без капитализации, комиссий и налога.');
 }else if(input.kind==='deposit_or_prepay'){
  const cash=money(input.cashRubles);
  if(input.months<2||cash===0n)fail('CALCULATOR_PREPAY_COMPARISON_INPUT');
  const loan={kind:'loan' as const,principalRubles:input.principalRubles,annualRatePercent:input.annualRatePercent,months:input.months,payment:'annuity' as const};
  const standard=tools.calculate(loan);
  if(standard.kind!=='loan'||cash>BigInt(standard.rows[0]!.closingMinor))return fail('CALCULATOR_PREPAY_COMPARISON_INPUT');
  const prepaid=tools.calculate({...loan,prepayments:[{month:1,amountRubles:input.cashRubles,strategy:'reduce_payment'}]});
  if(prepaid.kind!=='loan')return fail('CALCULATOR_INPUT_INVALID');
  const saved=BigInt(standard.interestMinor)-BigInt(prepaid.interestMinor);
  const stored=deposit(input.cashRubles,input.depositRatePercent,input.months-1,input.capitalization);
  const net=BigInt(stored.interestMinor)-money(input.feesRubles)-money(input.taxRubles);
  result.title='Вклад или досрочный взнос';
  metric("net_result",'Чистые проценты по вкладу',net);metric("interest_saved",'Проценты, сэкономленные на кредите',saved);metric("change",'Экономия процентов минус доход вклада',saved-net);
  result.scenarios=[standard,prepaid,stored];
  result.assumptions.push('Одна и та же сумма доступна после первого обычного платежа. Вклад действует до исходного срока кредита. Досрочный взнос уменьшает платёж. Суммы не дисконтируются, высвобожденные платежи не реинвестируются, комиссии за досрочный взнос не учитываются.');
 }else if(input.kind==='cash_runway'){
  const initial=money(input.initialRubles),expense=money(input.monthlyExpensesRubles);
  result.title='На сколько хватит накоплений без дохода';
  metric(null,'Сумма накоплений',initial);metric("monthly_expenses",'Расходы за месяц',expense);
  if(expense>0n){metric("months",'Полных месяцев',initial/expense,'count');metric(null,'Остаток после полных месяцев',initial%expense);}
  result.assumptions.push(expense===0n?'При указанных нулевых расходах накопления не уменьшаются.':'Расходы считаются постоянными, доходы отсутствуют. Точный день зависит от дат платежей.');
 }else if(input.kind==='rent_increase'){
  const initial=money(input.initialRubles),income=money(input.monthlyIncomeRubles),expense=money(input.monthlyExpensesRubles),oldRent=money(input.currentRentRubles),newRent=money(input.newRentRubles);
  if(oldRent>expense||newRent<oldRent)fail('CALCULATOR_RENT_INCREASE_INPUT');
  const delta=newRent-oldRent,net=income-expense,months=BigInt(input.months);
  result.title='Влияние повышения аренды на бюджет';
  metric("monthly_expenses",'Расходы за месяц после повышения',expense+delta);metric("change",'Изменение свободной суммы за месяц',-delta);
  metric(null,'Остаток без повышения аренды',initial+net*months);metric("ending",'Остаток после повышения аренды',initial+(net-delta)*months);
  result.assumptions.push('Исходные расходы уже включают прежнюю аренду. Доход и остальные расходы считаются постоянными.');
 }else{
  dateFact({precision:'day',date:input.asOf});dateFact({precision:'day',date:input.through});
  if(input.asOf>input.through)fail('CALCULATOR_INPUT_INVALID');
  const events=new Map<string,bigint>();
  for(const event of input.events){
   dateFact({precision:'day',date:event.date});
   if(event.date<input.asOf||event.date>input.through)fail('CALCULATOR_EVENT_OUTSIDE_PERIOD');
   const amount=money(event.amountRubles),signed=event.kind==='income'?amount:-amount;
   events.set(event.date,(events.get(event.date)??0n)+signed);
  }
  const initial=money(input.initialRubles);
  let balance=initial,lowest=balance,firstShortage:string|null=null;
  result.days=[];
  for(const [day,net] of [...events].sort(([a],[b])=>a.localeCompare(b))){
   balance+=net;lowest=min(lowest,balance);
   if(balance<0n&&firstShortage===null)firstShortage=day;
   result.days.push({date:day,amountMinor:String(net),closingMinor:String(balance)});
  }
  result.title='Календарь поступлений и платежей';
  const shortfall=lowest<0n?-lowest:0n;tools.exact?.(input.kind,'ending',balance);tools.exact?.(input.kind,'shortfall',shortfall);
  metric("ending",'Остаток на конец срока',balance);metric(null,'Минимальный остаток на конец дня',lowest);metric("shortfall",'Резерв для покрытия дефицита',shortfall);
  metric(null,'Минимальный остаток на начало плана',initial-lowest);
  result.assumptions.push(firstShortage?'Первый дефицит на конец дня — '+firstShortage+'.':'На конец каждого указанного дня средств достаточно.',
   'Внутридневной порядок поступлений и списаний не задан. Учтены только указанные события.');
 }
 return result;
}
