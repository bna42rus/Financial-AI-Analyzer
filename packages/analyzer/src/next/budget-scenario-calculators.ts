import type {ExactMoneyObserver} from '../native-exact-money.ts';
import {minimumMonthlyTopUp} from '../monthly-account-core.ts';
/** Integer-only scenario adapters. All monetary values are explicit inputs
 * or typed facts bound by the existing composition engine. No inference of
 * actual available balance or future contracts from transaction history. */
import {allocateStatedCash} from './ordered-allocation.ts';
import type {ScenarioResult} from '../scenario-calculators.ts';
import type {BasicCalculatorInput,BasicCalculatorResult} from '../calculators.ts';
const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const kind=(value:string)=>({type:'string',enum:[value]});
const decimal={type:'string',minLength:1,maxLength:40,pattern:'^[0-9][0-9 \\u00a0\\u202f]*(?:[.,][0-9]{1,2})?$'};
const months={type:'integer',minimum:1,maximum:600};
const count={type:'integer',minimum:0,maximum:1000};
const additions={type:'array',maxItems:120,items:closed({month:months,amountRubles:decimal})};
export const budgetScenarioSchemas=[
 closed({kind:kind('goal_budget_gap'),targetRubles:decimal,initialRubles:decimal,annualRatePercent:decimal,months,monthlyIncomeRubles:decimal,monthlyExpensesRubles:decimal,monthlyOtherCommitmentsRubles:decimal}),
 closed({kind:kind('loan_budget'),principalRubles:decimal,annualRatePercent:decimal,months,monthlyIncomeRubles:decimal,monthlyCashExpensesRubles:decimal,monthlyInsuranceRubles:decimal,upfrontFeesRubles:decimal,payment:{type:'string',enum:['annuity','differentiated']}}),
 closed({kind:kind('delivery_savings'),deliveryRubles:decimal,replacementRubles:decimal,weeklyCount:count,weeks:{type:'integer',minimum:1,maximum:520}}),
 closed({kind:kind('transit_savings'),taxiRubles:decimal,transitRubles:decimal,residualTaxiRubles:decimal,months}),
 closed({kind:kind('savings_alternatives'),baseRubles:decimal,percentA:decimal,percentB:decimal,percentC:decimal}),
 closed({kind:kind('bonus_goal'),targetRubles:decimal,initialRubles:decimal,annualRatePercent:decimal,months,additions}),
 closed({kind:kind('income_allocation'),monthlyIncomeRubles:decimal,monthlyExpensesRubles:decimal,reserveTargetRubles:decimal,goalTargetRubles:decimal}),
 closed({kind:kind('fee_tariff'),baseRubles:decimal,percent:decimal,fixedFeeRubles:decimal,actualFeeRubles:decimal}),
];
export type BudgetScenarioInput=
 |{kind:'goal_budget_gap';targetRubles:string;initialRubles:string;annualRatePercent:string;months:number;monthlyIncomeRubles:string;monthlyExpensesRubles:string;monthlyOtherCommitmentsRubles:string}
 |{kind:'loan_budget';principalRubles:string;annualRatePercent:string;months:number;monthlyIncomeRubles:string;monthlyCashExpensesRubles:string;monthlyInsuranceRubles:string;upfrontFeesRubles:string;payment:'annuity'|'differentiated'}
 |{kind:'delivery_savings';deliveryRubles:string;replacementRubles:string;weeklyCount:number;weeks:number}
 |{kind:'transit_savings';taxiRubles:string;transitRubles:string;residualTaxiRubles:string;months:number}
 |{kind:'savings_alternatives';baseRubles:string;percentA:string;percentB:string;percentC:string}
 |{kind:'bonus_goal';targetRubles:string;initialRubles:string;annualRatePercent:string;months:number;additions:{month:number;amountRubles:string}[]}
 |{kind:'income_allocation';monthlyIncomeRubles:string;monthlyExpensesRubles:string;reserveTargetRubles:string;goalTargetRubles:string}
 |{kind:'fee_tariff';baseRubles:string;percent:string;fixedFeeRubles:string;actualFeeRubles:string};
export const budgetScenarioKinds=budgetScenarioSchemas.map(s=>(s.properties.kind as {enum:string[]}).enum[0]!);
const max=(a:bigint,b:bigint)=>a>b?a:b;
const round=(a:bigint,b:bigint)=>(a+b/2n)/b;
const fail=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};
export function calculateBudgetScenario(input:BudgetScenarioInput,tools:{exact?:ExactMoneyObserver;money:(v:string)=>string;calculate:(input:BasicCalculatorInput)=>BasicCalculatorResult}):ScenarioResult{
 const money=(s:string)=>{const n=BigInt(tools.money(s));if(n<0n||n>1000000000000000n)return fail();return n;};
 const rate=(s:string)=>{const n=money(s);if(n>100000n)return fail();return n;};
 const result:ScenarioResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Условный финансовый сценарий',metrics:[],rows:[],assumptions:[]};
 const metric=(metricId:string,label:string,value:bigint,unit:'money'|'percent'|'count'='money',exact=false)=>{
  if(exact&&unit==='money')tools.exact?.(input.kind,metricId,value);
  result.metrics.push({metricId,label,value:String(value),unit});};
 const savingsPlan=(target:bigint,initial:bigint,bps:bigint,months:number,additions:Map<number,bigint>)=>{
  const x=minimumMonthlyTopUp({initial,rateBps:bps,months,capitalization:true,additions},target);
  return {...x,rows:x.rows.map(y=>({month:y.month,amountMinor:String(y.addition),closingMinor:String(y.closing)}))};
 };
 if(input.kind==='goal_budget_gap'||input.kind==='bonus_goal'){
  const target=money(input.targetRubles),initial=money(input.initialRubles),bps=rate(input.annualRatePercent);
  const additions=new Map<number,bigint>();
  if(input.kind==='bonus_goal')for(const e of input.additions){if(e.month<1||e.month>input.months||additions.has(e.month))return fail();additions.set(e.month,money(e.amountRubles));}
  const plan=savingsPlan(target,initial,bps,input.months,additions);
  result.rows=plan.rows;
  result.title=input.kind==='bonus_goal'?'План накоплений с разовыми премиями':'Цель накоплений и ежемесячный денежный поток';
  metric('target','Цель',target);metric('monthly_addition','Минимальный регулярный взнос в конце месяца',plan.regular);
  metric('ending','Итог по графику',plan.balance);
  if(input.kind==='bonus_goal'){
   metric('bonuses','Разовые пополнения',sum(additions.values()));metric('interest','Начисленные проценты',plan.interest);
   result.assumptions.push('Премии вносятся только в явно указанных месяцах вместе с регулярным взносом после начисления процентов. Повторяющиеся номера месяцев не допускаются. Срок и ставка — условия сценария, доходность не гарантирована.');
  }else{
   const free=money(input.monthlyIncomeRubles)-money(input.monthlyExpensesRubles)-money(input.monthlyOtherCommitmentsRubles);
   metric('cashflow','Денежный поток после заданных расходов и дополнительных обязательств',free);
   metric('shortfall','Недостаёт в месяц для цели',max(0n,plan.regular-free));
   metric('after_goal','Денежный поток после взноса',free-plan.regular);
   result.assumptions.push('Дополнительные обязательства включаются только если ещё не входят в заданные расходы. Поток за месяц не является текущим банковским остатком. Неполные сведения о доходах и платежах делают оценку условной.');
  }
  result.assumptions.push('Равные месяцы, годовая ставка / 12, проценты округляются до копейки; налоги, комиссии и изменение цены цели не включены.');
  return result;
 }
 if(input.kind==='loan_budget'){
  const principal=money(input.principalRubles);if(!principal)return fail();
  const income=money(input.monthlyIncomeRubles),expenses=money(input.monthlyCashExpensesRubles),insurance=money(input.monthlyInsuranceRubles),fees=money(input.upfrontFeesRubles);
  const loan=tools.calculate({kind:'loan',principalRubles:input.principalRubles,annualRatePercent:input.annualRatePercent,months:input.months,payment:input.payment});
  if(loan.kind!=='loan')return fail();
  const free=income-expenses;let worst:bigint|null=null,total=0n,deficitMonths=0;
  result.rows=loan.rows.map(row=>{
   const cost=BigInt(row.paymentMinor)+insurance+(row.month===1?fees:0n),remaining=free-cost;total+=cost;
   if(worst===null||remaining<worst)worst=remaining;if(remaining<0n)deficitMonths++;
   return {month:row.month,amountMinor:String(cost),closingMinor:row.closingMinor};
  });
  result.title='Новый кредит и ежемесячный бюджет';
  metric('cashflow','Денежный поток до нового кредита',free);metric('payment','Первый платёж с указанной страховкой и комиссией',BigInt(result.rows[0]!.amountMinor));
  metric('remaining','Остаток денежного потока в первый месяц',free-BigInt(result.rows[0]!.amountMinor));metric('minimum_remaining','Минимальный ежемесячный поток после платежа',worst??free);
  metric('deficit_months','Месяцев с дефицитом',BigInt(deficitMonths),'count');metric('total_cost','Все выплаты по новому кредиту с указанными издержками',total);
  result.scenarios=[loan];
  result.assumptions.push('Ежемесячные расходы должны быть кассовыми и уже включать все существующие платежи, включая тело действующих кредитов; новый кредит в них не включён. Страховка добавляется каждый месяц, разовые комиссии — в первом месяце. Доход и расходы постоянны только по условиям сценария. Это денежный поток, а не остаток счёта или решение банка.');
  return result;
 }
 if(input.kind==='delivery_savings'){
  const old=money(input.deliveryRubles),replacement=money(input.replacementRubles),weekly=BigInt(input.weeklyCount),weeks=BigInt(input.weeks),count=weekly*weeks;
  result.title='Экономия при замене доставок';
  metric('avoided_count','Предполагаемое число замен',count,'count');metric('weekly_saving','Изменение затрат за неделю',(old-replacement)*weekly);
  metric('before','Стоимость доставок за заданный срок',old*count,'money',true);metric('after','Стоимость замены за заданный срок',replacement*count,'money',true);metric('saving','Экономия за заданный срок',(old-replacement)*count,'money',true);
  result.assumptions.push('Цена заказа и цена замены указаны за одну доставку. Число замен за неделю и недель — явные условия. Если столько доставок фактически не было или замена дороже, обещания экономии нет.');
 }else if(input.kind==='transit_savings'){
  const taxi=money(input.taxiRubles),pass=money(input.transitRubles),residual=money(input.residualTaxiRubles),replacement=pass+residual;
  result.title='Такси или проездной';
  metric('before','Такси за месяц',taxi,'money',true);metric('after','Проездной и оставшееся такси за месяц',replacement,'money',true);metric('monthly_saving','Экономия за месяц',taxi-replacement);metric('saving','Экономия за заданный срок',(taxi-replacement)*BigInt(input.months),'money',true);
  result.assumptions.push('Проездной, остаточные поездки на такси и срок заданы пользователем. Периоды одинаковые, заменяемые расходы не суммируются с исходными. Неизвестные поездки и тарифы не восстановлены.');
 }else if(input.kind==='savings_alternatives'){
  const base=money(input.baseRubles),percents=[money(input.percentA),money(input.percentB),money(input.percentC)];
  if(percents.some(v=>v>10000n)||new Set(percents.map(String)).size!==3)return fail();
  result.title='Три независимых варианта экономии';
  metric('base','Одна и та же исходная сумма',base);
  for(const [i,p] of percents.entries()){
   const numerator=base*p,saving=round(numerator,10000n),exact=numerator%10000n===0n;metric('percent_'+(i+1),'Сокращение, вариант '+(i+1),p,'percent');
   metric('saving_'+(i+1),'Экономия, вариант '+(i+1),saving,'money',exact);metric('remaining_'+(i+1),'Оставшиеся расходы, вариант '+(i+1),base-saving,'money',exact);
  }
  result.assumptions.push('Все три сценария применяются независимо к одной исходной сумме, не складываются. Округление экономии до копейки; оставшиеся расходы — точная разность. Исходная сумма должна исключать защищённые расходы, которые нельзя сократить.');
 }else if(input.kind==='income_allocation'){
  const income=money(input.monthlyIncomeRubles),essential=money(input.monthlyExpensesRubles),reserveTarget=money(input.reserveTargetRubles),goalTarget=money(input.goalTargetRubles);
  const {flow,assignments,remaining:unallocated,deficit}=allocateStatedCash(income,essential,[reserveTarget,goalTarget]);
  const reserve=assignments[0]!,goal=assignments[1]!;
  result.title='Распределение ежемесячного дохода по приоритетам';
  metric('cashflow','Денежный поток после обязательств',flow,'money',true);metric('reserve','В резерв',reserve,'money',true);metric('goal','На цель',goal,'money',true);metric('remaining','Нераспределённая сумма',unallocated,'money',true);
  metric('deficit','Дефицит обязательных расходов',deficit,'money',true);metric('reserve_shortfall','Не хватает до взноса в резерв',reserveTarget-reserve,'money',true);metric('goal_shortfall','Не хватает до взноса на цель',goalTarget-goal,'money',true);
  result.assumptions.push('Сначала обязательные расходы, затем заданный взнос в резерв, потом цель. Суммы резерв/цель — целевые ежемесячные взносы, не накопленные остатки. При дефиците взносы нулевые. Никаких переводов или сохранения бюджета.');
 }else if(input.kind==='fee_tariff'){
  const base=money(input.baseRubles),bps=rate(input.percent),fixed=money(input.fixedFeeRubles),actual=money(input.actualFeeRubles),numerator=base*bps,expected=round(numerator,10000n)+fixed,exact=numerator%10000n===0n;
  result.title='Сверка комиссии по указанной тарифной формуле';
  metric('expected','Расчётная комиссия',expected,'money',exact);metric('actual','Указанная фактическая комиссия',actual);metric('difference','Фактическая минус расчётная',actual-expected,'money',exact);
  result.assumptions.push('Формула только для одной явно заданной тарифной базы: процент от суммы с округлением до копейки плюс фиксированная комиссия. Льготы, пороги, минимумы, максимумы и дата действия тарифа должны быть проверены отдельно. Разница не доказывает ошибку банка.');
 }else return fail();
 return result;
}
const sum=(values:Iterable<bigint>)=>[...values].reduce((a,b)=>a+b,0n);
