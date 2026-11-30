import {dateFact} from '../../../finance-core/src/model.ts';
import type {BasicCalculatorInput,BasicCalculatorResult} from '../calculators.ts';
import type {ScenarioResult} from '../scenario-calculators.ts';

const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const kind=(value:string)=>({type:'string',enum:[value]});
const decimal={type:'string',minLength:1,maxLength:40,pattern:'^[0-9][0-9 \\u00a0\\u202f]*(?:[.,][0-9]{1,2})?$'};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const months={type:'integer',minimum:1,maximum:600};
export const extraScenarioSchemas=[
 closed({kind:kind('secured_loan'),priceRubles:decimal,downPaymentRubles:decimal,annualRatePercent:decimal,months,
  upfrontFeesRubles:decimal,monthlyInsuranceRubles:decimal}),
 closed({kind:kind('card_grace'),statementRubles:decimal,alreadyPaidRubles:decimal,graceThrough:date,asOf:date}),
 closed({kind:kind('income_stress'),initialRubles:decimal,monthlyIncomeRubles:decimal,monthlyExpensesRubles:decimal,
  incomeDropPercent:decimal,months}),
 closed({kind:kind('debt_strategies'),monthlyBudgetRubles:decimal,debts:{type:'array',minItems:2,maxItems:12,
  items:closed({balanceRubles:decimal,annualRatePercent:decimal,minimumRubles:decimal})}}),
 closed({kind:kind('cash_schedule'),initialRubles:decimal,asOf:date,through:date,events:{type:'array',minItems:1,maxItems:64,
  items:closed({date,kind:{type:'string',enum:['income','expense']},amountRubles:decimal})}}),
];
export const extraCalculatorKinds=extraScenarioSchemas.map(schema=>(schema.properties.kind as ReturnType<typeof kind>).enum[0]!);
export type ExtraScenarioInput=
 |{kind:'secured_loan';priceRubles:string;downPaymentRubles:string;annualRatePercent:string;months:number;upfrontFeesRubles:string;monthlyInsuranceRubles:string}
 |{kind:'card_grace';statementRubles:string;alreadyPaidRubles:string;graceThrough:string;asOf:string}
 |{kind:'income_stress';initialRubles:string;monthlyIncomeRubles:string;monthlyExpensesRubles:string;incomeDropPercent:string;months:number}
 |{kind:'debt_strategies';monthlyBudgetRubles:string;debts:{balanceRubles:string;annualRatePercent:string;minimumRubles:string}[]}
 |{kind:'cash_schedule';initialRubles:string;asOf:string;through:string;events:{date:string;kind:'income'|'expense';amountRubles:string}[]};
const decimalRubles=(n:bigint)=>(n/100n)+'.'+(n%100n).toString().padStart(2,'0');
const fail=(code:string):never=>{throw new TypeError(code);};
const min=(a:bigint,b:bigint)=>a<b?a:b;
const interestForMonth=(balance:bigint,rate:bigint)=>(balance*rate+60000n)/120000n;

function debtSchedule(input:Extract<ExtraScenarioInput,{kind:'debt_strategies'}>,money:(v:string)=>bigint,method:'rate'|'balance'){
 const budget=money(input.monthlyBudgetRubles);
 const active=input.debts.map((debt,index)=>({index,balance:money(debt.balanceRubles),rate:money(debt.annualRatePercent),minimum:money(debt.minimumRubles)}));
 if(active.some(debt=>debt.balance===0n||debt.rate>100000n||debt.minimum<=interestForMonth(debt.balance,debt.rate))||
    active.reduce((n,debt)=>n+debt.minimum,0n)>budget)fail('CALCULATOR_DEBT_BUDGET_INSUFFICIENT');
 const rows:ScenarioResult['rows']=[];
 let interestTotal=0n;
 for(let month=1;month<=600;month++){
  let spare=budget;
  for(const debt of active){
   if(debt.balance===0n)continue;
   const interest=interestForMonth(debt.balance,debt.rate);
   debt.balance+=interest;interestTotal+=interest;
   const regular=min(debt.balance,debt.minimum);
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

export function calculateExtraScenario(input:ExtraScenarioInput,tools:{money:(v:string)=>string;calculate:(input:BasicCalculatorInput)=>BasicCalculatorResult}):ScenarioResult{
 const money=(value:string)=>BigInt(tools.money(value));
 const result:ScenarioResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Расчёт по заданным условиям',metrics:[],rows:[],assumptions:[]};
 const metric=(label:string,value:bigint,unit:'money'|'count'='money')=>result.metrics.push({label,value:String(value),unit});
 if(input.kind==='secured_loan'){
  const price=money(input.priceRubles),down=money(input.downPaymentRubles),fees=money(input.upfrontFeesRubles),insurance=money(input.monthlyInsuranceRubles);
  if(down>=price)fail('CALCULATOR_DOWN_PAYMENT_MUST_BE_BELOW_PRICE');
  const credit=tools.calculate({kind:'loan',principalRubles:decimalRubles(price-down),annualRatePercent:input.annualRatePercent,months:input.months,payment:'annuity'});
  if(credit.kind!=='loan')return fail('CALCULATOR_INPUT_INVALID');
  const insuranceTotal=insurance*BigInt(credit.months),interest=BigInt(credit.interestMinor);
  result.title='Покупка с первоначальным взносом';
  metric('Тело кредита',price-down);
  metric('Регулярный платёж со страховкой',BigInt(credit.regularPaymentMinor)+insurance);
  metric('Проценты',interest);metric('Вся страховка',insuranceTotal);metric('Разовые комиссии',fees);
  metric('Расходы сверх цены покупки',interest+insuranceTotal+fees);
  metric('Итого вместе с первоначальным взносом',down+BigInt(credit.totalPaidMinor)+insuranceTotal+fees);
  result.rows=credit.rows.map(row=>({month:row.month,amountMinor:String(BigInt(row.paymentMinor)+insurance),closingMinor:row.closingMinor}));
  result.assumptions.push('Аннуитетный график с постоянной ставкой. Взнос и комиссии платятся сразу, страховка ежемесячно по указанной цене.');
 }else if(input.kind==='card_grace'){
  const statement=money(input.statementRubles),paid=money(input.alreadyPaidRubles);
  dateFact({precision:'day',date:input.asOf});dateFact({precision:'day',date:input.graceThrough});
  const days=(Date.parse(input.graceThrough)-Date.parse(input.asOf))/86_400_000;
  result.title='Платёж по условиям льготного периода';
  metric('Осталось внести по сумме выписки',statement>paid?statement-paid:0n);
  metric(days<0?'Дней с окончания указанного срока':'Дней до указанного срока',BigInt(Math.abs(days)),'count');
  result.assumptions.push('Дата окончания — '+input.graceThrough+'. Уже внесённые платежи должны быть зачтены банком в погашение этой выписки.');
  if(days<0)result.assumptions.push('Указанный срок прошёл. Для проверки начисленных процентов нужны условия договора и фактические даты проводок.');
 }else if(input.kind==='income_stress'){
  const initial=money(input.initialRubles),income=money(input.monthlyIncomeRubles),expense=money(input.monthlyExpensesRubles),drop=money(input.incomeDropPercent);
  if(drop>10000n)fail('CALCULATOR_INCOME_DROP_OUT_OF_RANGE');
  const changed=(income*(10000n-drop)+5000n)/10000n,net=changed-expense;
  result.title='Сценарий снижения дохода';
  metric('Доход после снижения',changed);metric('Изменение за месяц',net);
  let balance=initial,firstShortage:number|null=null;
  for(let month=1;month<=input.months;month++){
   balance+=net;
   if(balance<0n&&firstShortage===null)firstShortage=month;
   result.rows.push({month,amountMinor:String(net),closingMinor:String(balance)});
  }
  metric('Остаток на конец сценария',balance);
  if(firstShortage!==null)metric('Первый месяц с дефицитом',BigInt(firstShortage),'count');
  result.assumptions.push('Доходы и расходы постоянны в каждом месяце. Дефицит рассчитан на конец месяца, фактические даты отдельных платежей не заданы.');
 }else if(input.kind==='debt_strategies'){
  result.title='Очередность погашения долгов';
  const expensive=debtSchedule(input,money,'rate'),small=debtSchedule(input,money,'balance');
  metric('Сначала дорогие · проценты',expensive.interestTotal);metric('Сначала дорогие · месяцев',BigInt(expensive.rows.length),'count');
  metric('Сначала небольшие · проценты',small.interestTotal);metric('Сначала небольшие · месяцев',BigInt(small.rows.length),'count');
  result.debtSchedules=[{label:'По наибольшей ставке',rows:expensive.rows},{label:'По наименьшему остатку',rows:small.rows}];
  result.assumptions.push('У каждого долга фиксированная ставка и обязательный минимальный платёж. Проценты начисляются до платежа. Оставшиеся деньги идут на выбранный долг. Комиссии и новые заимствования отсутствуют.');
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
  metric('Остаток на конец срока',balance);metric('Минимальный остаток на конец дня',lowest);metric('Резерв для покрытия дефицита',lowest<0n?-lowest:0n);
  metric('Минимальный остаток на начало плана',initial-lowest);
  result.assumptions.push(firstShortage?'Первый дефицит на конец дня — '+firstShortage+'.':'На конец каждого указанного дня средств достаточно.',
   'Внутридневной порядок поступлений и списаний не задан. Учтены только указанные события.');
 }
 return result;
}
