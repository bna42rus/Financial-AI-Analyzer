import type {ScenarioResult} from '../scenario-calculators.ts';
import type {BasicCalculatorInput,BasicCalculatorResult} from '../calculators.ts';

const money={type:'string',minLength:1,maxLength:40,pattern:'^[0-9][0-9 \\u00a0\\u202f]*(?:[.,][0-9]{1,2})?$'};
const months={type:'integer',minimum:1,maximum:600};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const enumeration=(values:readonly string[])=>({type:'string',enum:values});
const closed=(kind:string,fields:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties:{kind:enumeration([kind]),...fields},required:['kind',...Object.keys(fields)]});
export const decisionScenarioSchemas=[
 closed('reserve_vacation_split',{availableRubles:money,reserveCurrentRubles:money,reserveTargetRubles:money,vacationCurrentRubles:money,vacationTargetRubles:money,months}),
 closed('reserve_debt_compare',{availableRubles:money,reserveRubles:money,principalRubles:money,annualRatePercent:money,monthlyPaymentRubles:money,months}),
 closed('minimum_down_payment',{priceRubles:money,monthlyPaymentRubles:money,annualRatePercent:money,months,monthlyInsuranceRubles:money,upfrontFeesRubles:money}),
 closed('credit_or_save',{priceRubles:money,initialRubles:money,annualRatePercent:money,savingsRatePercent:money,months,monthlyInsuranceRubles:money,upfrontFeesRubles:money}),
 closed('credit_holiday',{principalRubles:money,annualRatePercent:money,months,holidayMonths:months,newMonths:months,interestTreatment:enumeration(['capitalized','accrued_once','interest_paid']),feesRubles:money}),
 closed('payoff_deadline',{principalRubles:money,annualRatePercent:money,monthlyPaymentRubles:money,asOf:date,through:date}),
 closed('card_loan_compare',{availableRubles:money,cardBalanceRubles:money,cardRatePercent:money,cardPaymentRubles:money,loanBalanceRubles:money,loanRatePercent:money,loanPaymentRubles:money,months}),
 closed('missed_payment_budget',{monthlyPaymentRubles:money,monthlyIncomeRubles:money,monthlyExpensesRubles:money,penaltyBaseRubles:money,penaltyRatePercent:money,daysLate:{type:'integer',minimum:0,maximum:3660},yearDays:{type:'integer',enum:[365,366]},feesRubles:money,additionalInterestRubles:money}),
 closed('daily_allowance',{availableRubles:money,commitmentsRubles:money,reserveRubles:money,asOf:date,through:date,availabilityBasis:enumeration(['cash','budget'])}),
];
export type DecisionScenarioInput=
 |{kind:'reserve_vacation_split';availableRubles:string;reserveCurrentRubles:string;reserveTargetRubles:string;vacationCurrentRubles:string;vacationTargetRubles:string;months:number}
 |{kind:'reserve_debt_compare';availableRubles:string;reserveRubles:string;principalRubles:string;annualRatePercent:string;monthlyPaymentRubles:string;months:number}
 |{kind:'minimum_down_payment';priceRubles:string;monthlyPaymentRubles:string;annualRatePercent:string;months:number;monthlyInsuranceRubles:string;upfrontFeesRubles:string}
 |{kind:'credit_or_save';priceRubles:string;initialRubles:string;annualRatePercent:string;savingsRatePercent:string;months:number;monthlyInsuranceRubles:string;upfrontFeesRubles:string}
 |{kind:'credit_holiday';principalRubles:string;annualRatePercent:string;months:number;holidayMonths:number;newMonths:number;interestTreatment:'capitalized'|'accrued_once'|'interest_paid';feesRubles:string}
 |{kind:'payoff_deadline';principalRubles:string;annualRatePercent:string;monthlyPaymentRubles:string;asOf:string;through:string}
 |{kind:'card_loan_compare';availableRubles:string;cardBalanceRubles:string;cardRatePercent:string;cardPaymentRubles:string;loanBalanceRubles:string;loanRatePercent:string;loanPaymentRubles:string;months:number}
 |{kind:'missed_payment_budget';monthlyPaymentRubles:string;monthlyIncomeRubles:string;monthlyExpensesRubles:string;penaltyBaseRubles:string;penaltyRatePercent:string;daysLate:number;yearDays:365|366;feesRubles:string;additionalInterestRubles:string}
 |{kind:'daily_allowance';availableRubles:string;commitmentsRubles:string;reserveRubles:string;asOf:string;through:string;availabilityBasis:'cash'|'budget'};
export const decisionCalculatorKinds=decisionScenarioSchemas.map(s=>s.properties.kind.enum[0]!);
// A single semantic registration for this family. All consumers derive names,
// field roles, clarification text and model guidance from the same descriptor.
export type RegisteredScenarioMetadata={names:readonly string[];fields:Readonly<Record<string,readonly string[]>>;guidance:string;enumLabels?:Readonly<Record<string,Readonly<Record<string,string>>>>};
export const decisionScenarioMetadata:Readonly<Record<string,RegisteredScenarioMetadata>>=Object.freeze({
 "reserve_vacation_split": {
  "names": [
   "резерв и отпуск",
   "подушка и отпуск",
   "распределить деньги между подушкой и отпуском"
  ],
  "fields": {
   "availableRubles": [
    "доступно",
    "свободные деньги"
   ],
   "reserveCurrentRubles": [
    "уже в резерве",
    "накоплено в подушке"
   ],
   "reserveTargetRubles": [
    "цель резерва",
    "размер подушки"
   ],
   "vacationCurrentRubles": [
    "уже на отпуск",
    "накоплено на отпуск"
   ],
   "vacationTargetRubles": [
    "цель отпуска",
    "стоимость отпуска"
   ],
   "months": [
    "срок",
    "срок до отпуска"
   ]
  },
  "guidance": "Доступные деньги сверх уже отложенных; сначала довести резерв до цели, затем отпуск."
 },
 "reserve_debt_compare": {
  "names": [
   "резерв или долг",
   "подушка или досрочное погашение",
   "сохранить подушку или погасить долг"
  ],
  "fields": {
   "availableRubles": [
    "доступно",
    "свободные деньги"
   ],
   "reserveRubles": [
    "целевой резерв",
    "размер подушки"
   ],
   "principalRubles": [
    "сумма",
    "остаток долга"
   ],
   "annualRatePercent": [
    "ставка",
    "ставка долга"
   ],
   "monthlyPaymentRubles": [
    "ежемесячный платеж",
    "платеж в месяц"
   ],
   "months": [
    "срок",
    "горизонт сравнения"
   ]
  },
  "guidance": "Сравни две очередности при одинаковых обычных платежах из отдельного бюджета."
 },
 "minimum_down_payment": {
  "names": [
   "минимальный первоначальный взнос",
   "взнос под лимит платежа",
   "какой первоначальный взнос нужен",
   "сколько нужно на первоначальный взнос"
  ],
  "fields": {
   "priceRubles": [
    "цена",
    "стоимость квартиры",
    "стоимость покупки"
   ],
   "monthlyPaymentRubles": [
    "ежемесячный платеж",
    "максимальный платеж",
    "лимит платежа"
   ],
   "annualRatePercent": [
    "ставка",
    "ставка кредита"
   ],
   "months": [
    "срок",
    "срок кредита"
   ],
   "monthlyInsuranceRubles": [
    "ежемесячная страховка",
    "страховка в месяц"
   ],
   "upfrontFeesRubles": [
    "разовые комиссии",
    "разовые расходы"
   ]
  },
  "guidance": "Аннуитет, лимит включает ежемесячную страховку, разовые комиссии отдельно."
 },
 "credit_or_save": {
  "names": [
   "кредит или накопление",
   "купить в кредит или накопить",
   "копить или брать кредит"
  ],
  "fields": {
   "priceRubles": [
    "цена",
    "стоимость покупки"
   ],
   "initialRubles": [
    "начальная сумма",
    "уже накоплено"
   ],
   "annualRatePercent": [
    "ставка",
    "ставка кредита"
   ],
   "savingsRatePercent": [
    "ставка накоплений",
    "ставка вклада"
   ],
   "months": [
    "срок",
    "горизонт сравнения"
   ],
   "monthlyInsuranceRubles": [
    "ежемесячная страховка",
    "страховка в месяц"
   ],
   "upfrontFeesRubles": [
    "разовые комиссии",
    "разовые расходы"
   ]
  },
  "guidance": "Одинаковая цена и горизонт; накопление с ежемесячной капитализацией; страхование и комиссии явно."
 },
 "credit_holiday": {
  "names": [
   "кредитные каникулы",
   "стоимость кредитных каникул",
   "сколько стоят кредитные каникулы"
  ],
  "fields": {
   "principalRubles": [
    "сумма",
    "остаток долга"
   ],
   "annualRatePercent": [
    "ставка",
    "ставка кредита"
   ],
   "months": [
    "срок",
    "оставшийся срок"
   ],
   "holidayMonths": [
    "каникулы",
    "срок каникул"
   ],
   "newMonths": [
    "срок после каникул"
   ],
   "interestTreatment": [
    "проценты",
    "начисление процентов"
   ],
   "feesRubles": [
    "комиссии",
    "комиссия"
   ]
  },
  "guidance": "Сравнение с исходным аннуитетом. interestTreatment только по договору: capitalized, accrued_once или interest_paid.",
  "enumLabels": {
   "interestTreatment": {
    "капитализируются ежемесячно": "capitalized",
    "прибавляются в конце": "accrued_once",
    "плачу ежемесячно": "interest_paid"
   }
  }
 },
 "payoff_deadline": {
  "names": [
   "закрыть долг к дате",
   "досрочный взнос к сроку",
   "погасить кредит к дате"
  ],
  "fields": {
   "principalRubles": [
    "сумма",
    "остаток долга"
   ],
   "annualRatePercent": [
    "ставка",
    "ставка кредита"
   ],
   "monthlyPaymentRubles": [
    "ежемесячный платеж",
    "платеж в месяц"
   ],
   "asOf": [
    "первый платеж",
    "дата первого платежа"
   ],
   "through": [
    "закрыть до",
    "погасить до"
   ]
  },
  "guidance": "Досрочный взнос до первого начисления. asOf — дата первого обычного платежа, through — последний допустимый день."
 },
 "card_loan_compare": {
  "names": [
   "кредитка или кредит",
   "очередность погашения карты и кредита",
   "что погасить сначала кредитку или кредит"
  ],
  "fields": {
   "availableRubles": [
    "доступно",
    "свободные деньги"
   ],
   "cardBalanceRubles": [
    "долг по карте",
    "остаток по кредитке"
   ],
   "cardRatePercent": [
    "ставка карты",
    "ставка кредитки"
   ],
   "cardPaymentRubles": [
    "платеж карты",
    "платеж по кредитке"
   ],
   "loanBalanceRubles": [
    "долг по кредиту",
    "остаток кредита"
   ],
   "loanRatePercent": [
    "ставка кредита"
   ],
   "loanPaymentRubles": [
    "платеж кредита",
    "платеж по кредиту"
   ],
   "months": [
    "срок",
    "горизонт сравнения"
   ]
  },
  "guidance": "Одинаковый доступный взнос, обычные платежи отдельно. Без новых покупок и льготного периода."
 },
 "missed_payment_budget": {
  "names": [
   "пропуск платежа",
   "пропуск платежа и бюджет",
   "что будет если пропустить платеж"
  ],
  "fields": {
   "monthlyPaymentRubles": [
    "ежемесячный платеж",
    "платеж в месяц"
   ],
   "monthlyIncomeRubles": [
    "ежемесячные доходы",
    "доход в месяц"
   ],
   "monthlyExpensesRubles": [
    "ежемесячные расходы",
    "расходы без этого платежа"
   ],
   "penaltyBaseRubles": [
    "база неустойки",
    "сумма для неустойки"
   ],
   "penaltyRatePercent": [
    "годовая неустойка",
    "ставка неустойки"
   ],
   "daysLate": [
    "дней просрочки",
    "просрочка"
   ],
   "yearDays": [
    "база года",
    "дней в году"
   ],
   "feesRubles": [
    "комиссии",
    "фиксированный штраф"
   ],
   "additionalInterestRubles": [
    "дополнительные проценты"
   ]
  },
  "guidance": "Расходы не включают данный кредитный платеж; просрочка и договорная неустойка заданы явно, платеж переносится на следующий месяц."
 },
 "daily_allowance": {
  "names": [
   "дневной лимит до зарплаты",
   "сколько тратить до зарплаты",
   "сколько могу тратить в день до зарплаты"
  ],
  "fields": {
   "availableRubles": [
    "доступно",
    "оставшаяся сумма"
   ],
   "commitmentsRubles": [
    "обязательства",
    "предстоящие платежи"
   ],
   "reserveRubles": [
    "резерв",
    "неприкосновенный остаток"
   ],
   "asOf": [
    "сегодня",
    "дата начала"
   ],
   "through": [
    "зарплата",
    "дата зарплаты"
   ],
   "availabilityBasis": [
    "основа",
    "тип доступной суммы"
   ]
  },
  "guidance": "availabilityBasis: cash — остаток средств, budget — остаток бюджета; не подменять одно другим. День зарплаты исключен.",
  "enumLabels": {
   "availabilityBasis": {
    "остаток средств": "cash",
    "остаток бюджета": "budget"
   }
  }
 }
});
export function decisionFieldSchema(kind:string,field:string):unknown{
 return (decisionScenarioSchemas.find(schema=>schema.properties.kind.enum[0]===kind)?.properties as Record<string,unknown>|undefined)?.[field];
}
export function decisionMetadata(kind:string):RegisteredScenarioMetadata|undefined{
 return Object.hasOwn(decisionScenarioMetadata,kind)?decisionScenarioMetadata[kind]:undefined;
}
const min=(a:bigint,b:bigint)=>a<b?a:b,max=(a:bigint,b:bigint)=>a>b?a:b;
const round=(a:bigint,b:bigint)=>(a+b/2n)/b;
const interest=(b:bigint,r:bigint)=>round(b*r,120000n);
const decimal=(n:bigint)=>String(n/100n)+'.'+String(n%100n).padStart(2,'0');
const fail=(code='CALCULATOR_INPUT_INVALID'):never=>{throw new TypeError(code);};
function day(s:string){const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==s)fail();return d;}
function paymentDates(first:string,through:string){
 const start=day(first),end=day(through),dates:string[]=[];
 for(let i=0;i<=600;i++){
  const d=new Date(start);d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+i);
  const last=new Date(d);last.setUTCMonth(last.getUTCMonth()+1,0);d.setUTCDate(Math.min(start.getUTCDate(),last.getUTCDate()));
  if(d>end)break;if(i===600)fail('CALCULATOR_TERM_EXCEEDS_600_MONTHS');dates.push(d.toISOString().slice(0,10));
 }return dates;
}
function fixedDebt(balance:bigint,rate:bigint,payment:bigint,n:number){
 let paid=0n,cost=0n;const rows:ScenarioResult['rows']=[];
 for(let month=1;month<=n;month++){
  const fee=interest(balance,rate);
  if(balance&&payment<=fee)fail('CALCULATOR_PAYMENT_BELOW_INTEREST');
  const actual=min(balance+fee,payment);balance+=fee-actual;cost+=fee;paid+=actual;
  rows.push({month,amountMinor:String(actual),closingMinor:String(balance)});
 }return {balance,paid,cost,rows};
}
export function calculateDecisionScenario(input:DecisionScenarioInput,tools:{money:(v:string)=>string;calculate:(i:BasicCalculatorInput)=>BasicCalculatorResult},capacity:(cap:bigint,bps:bigint,n:number,limit:bigint)=>bigint):ScenarioResult{
 const a=(s:string)=>BigInt(tools.money(s));
 const r:ScenarioResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'',metrics:[],rows:[],assumptions:['Условный сценарий по явно заданным суммам. Операции, счета, бюджеты и обязательства не изменяются.']};
 const m=(metricId:string,label:string,value:bigint,unit:'money'|'count'='money')=>r.metrics.push({metricId,label,value:String(value),unit});
 const loan=(p:bigint,rate:string,n:number)=>tools.calculate({kind:'loan',principalRubles:decimal(p),annualRatePercent:rate,months:n,payment:'annuity'}) as Extract<BasicCalculatorResult,{kind:'loan'}>;
 const loanCosts=(p:bigint,rate:string,n:number,insurance:bigint,fees:bigint)=>{
  if(!p)return {paid:0n,interest:0n,maxPayment:0n,fees:0n,rows:[] as ScenarioResult['rows']};
  const x=loan(p,rate,n),rows=x.rows.map(y=>({month:y.month,amountMinor:String(BigInt(y.paymentMinor)+insurance),closingMinor:y.closingMinor}));
  return {paid:BigInt(x.totalPaidMinor)+insurance*BigInt(rows.length)+fees,interest:BigInt(x.interestMinor),maxPayment:rows.reduce((v,y)=>max(v,BigInt(y.amountMinor)),0n),fees,rows};
 };
 if(input.kind==='reserve_vacation_split'){
  const available=a(input.availableRubles),rc=a(input.reserveCurrentRubles),rt=a(input.reserveTargetRubles),vc=a(input.vacationCurrentRubles),vt=a(input.vacationTargetRubles);
  const reserve=min(available,max(0n,rt-rc)),vacation=min(available-reserve,max(0n,vt-vc)),gap=max(0n,vt-vc-vacation);
  r.title='Распределение между резервом и отпуском';m('reserve','В резерв',reserve);m('vacation','На отпуск',vacation);m('unallocated','Не распределено',available-reserve-vacation);m('reserve_gap','Недостаёт до резерва',max(0n,rt-rc-reserve));m('vacation_gap','Недостаёт до отпуска',gap);m('monthly_addition','Пополнение на отпуск в месяц',(gap+BigInt(input.months)-1n)/BigInt(input.months));
  r.assumptions.push('Доступная сумма задана сверх уже распределённых накоплений. Приоритет в этом варианте — сначала резерв до целевой суммы, затем отпуск. Доходность не предполагается.');
 }else if(input.kind==='reserve_debt_compare'){
  const available=a(input.availableRubles),reserve=a(input.reserveRubles),p=a(input.principalRubles),rate=a(input.annualRatePercent),payment=a(input.monthlyPaymentRubles);
  r.title='Резерв или досрочное погашение';
  r.debtSchedules=[];
  for(const [id,label,extra] of [['reserve','Сначала резерв',min(p,max(0n,available-reserve))],['debt','Сначала долг',min(p,available)]] as const){
   const f=fixedDebt(p-extra,rate,payment,input.months),cash=available-extra;
   m(id+'_prepayment',label+': досрочно',extra);m(id+'_cash',label+': ликвидные средства',cash);m(id+'_gap',label+': дефицит резерва',max(0n,reserve-cash));m(id+'_interest',label+': проценты за горизонт',f.cost);m(id+'_balance',label+': остаток долга',f.balance);
   r.debtSchedules.push({label,rows:f.rows});
  }
  r.assumptions.push('Досрочный платёж до первого начисления. Обычные платежи финансируются отдельно; освободившийся платёж не перераспределяется. Ставка постоянна, равные месяцы. Снижение процентов сопоставляется с потерей ликвидности, а не с гарантированной выгодой.');
 }else if(input.kind==='minimum_down_payment'){
  const price=a(input.priceRubles),cap=a(input.monthlyPaymentRubles),ins=a(input.monthlyInsuranceRubles),fees=a(input.upfrontFeesRubles);
  if(!price)fail();
  const p=cap>ins?capacity(cap-ins,a(input.annualRatePercent),input.months,price):0n;
  const x=loanCosts(p,input.annualRatePercent,input.months,ins,fees);
  if(x.maxPayment>cap)fail('CALCULATOR_CAPACITY_INVARIANT');
  r.title='Минимальный первоначальный взнос';m('down_payment','Минимальный взнос',price-p);m('principal','Сумма кредита',p);m('payment','Максимальный платёж со страховкой',x.maxPayment);m('initial_cash','Взнос и разовые расходы',price-p+x.fees);m('interest','Проценты',x.interest);r.rows=x.rows;
  r.assumptions.push('Аннуитет, фиксированная ставка, равные месяцы. Лимит включает ежемесячную страховку и последний выравнивающий платёж; комиссия оплачивается отдельно. Если кредит не нужен, кредитные расходы равны нулю. Не одобрение банка.');
 }else if(input.kind==='credit_or_save'){
  const price=a(input.priceRubles),initial=min(price,a(input.initialRubles)),rate=a(input.savingsRatePercent),n=BigInt(input.months);
  if(!price)fail();
  const credit=loanCosts(price-initial,input.annualRatePercent,input.months,a(input.monthlyInsuranceRubles),a(input.upfrontFeesRubles));
  const simulate=(v:bigint)=>{let b=initial;const rows:ScenarioResult['rows']=[];for(let month=1;month<=input.months;month++){b+=interest(b,rate)+v;rows.push({month,amountMinor:String(v),closingMinor:String(b)});}return {b,rows};};
  let l=0n,h=price;while(l<h){const mid=(l+h)/2n;if(simulate(mid).b>=price)h=mid;else l=mid+1n;}
  const s=simulate(l);if(s.b<price||l>0n&&simulate(l-1n).b>=price)fail();
  r.title='Покупка сейчас в кредит или накопление';m('credit_cash','Кредит: собственные выплаты',initial+credit.paid);m('credit_payment','Кредит: максимальный платёж',credit.maxPayment);m('credit_cost','Кредит: расходы сверх цены',initial+credit.paid-price);m('savings_addition','Накопление: взнос в месяц',l);m('savings_cash','Накопление: собственные взносы',initial+l*n);m('savings_end','Накопление к сроку',s.b);m('savings_remainder','Остаток после покупки',s.b-price);m('cash_difference','Разница собственных выплат',initial+credit.paid-initial-l*n);
  r.debtSchedules=[{label:'Кредит',rows:credit.rows},{label:'Накопления',rows:s.rows}];r.rows=s.rows;
  r.assumptions.push('Одинаковые цена и горизонт, покупка по кредиту сразу, при накоплении — в конце срока. Цена не прогнозируется, взносы в конце месяца, капитализация ежемесячно. Не включены инфляция, эксплуатация, налог на проценты и неизвестные издержки; доступность ежемесячных взносов требует отдельного бюджета.');
 }else if(input.kind==='credit_holiday'){
  const p=a(input.principalRubles),rate=a(input.annualRatePercent),fee=a(input.feesRubles);
  if(!p||input.holidayMonths+input.newMonths>600)fail();
  const old=loan(p,input.annualRatePercent,input.months);let b=p,accrued=0n,paid=0n;
  for(let month=1;month<=input.holidayMonths;month++){const i=interest(input.interestTreatment==='capitalized'?b:p,rate);accrued+=i;if(input.interestTreatment==='capitalized')b+=i;const cash=input.interestTreatment==='interest_paid'?i:0n;paid+=cash;if(month===input.holidayMonths&&input.interestTreatment==='accrued_once')b+=accrued;r.rows.push({month,amountMinor:String(cash),closingMinor:String(b)});}
  const next=loan(b,input.annualRatePercent,input.newMonths),total=paid+BigInt(next.totalPaidMinor)+fee;
  r.rows.push(...next.rows.map(y=>({month:y.month+input.holidayMonths,amountMinor:y.paymentMinor,closingMinor:y.closingMinor})));
  r.title='Стоимость кредитных каникул по заданной схеме';m('baseline','Без каникул: выплаты',BigInt(old.totalPaidMinor));m('holiday_interest','Проценты за каникулы',accrued);m('balance','Долг после каникул',b);m('payment','Первый платёж после каникул',BigInt(next.rows[0]!.paymentMinor));m('total','С каникулами: выплаты и комиссия',total);m('difference','Изменение общей стоимости',total-BigInt(old.totalPaidMinor));
  r.assumptions.push('Ставка неизменна. Во время каникул основной долг не погашается; проценты обрабатываются только по выбранному режиму. После каникул новый аннуитетный срок задан явно. Разовая комиссия вне графика. Это расчётная договорная модель, не банковский график или обещание предоставления каникул.');
 }else if(input.kind==='payoff_deadline'){
  const p=a(input.principalRubles),rate=a(input.annualRatePercent),payment=a(input.monthlyPaymentRubles),dates=paymentDates(input.asOf,input.through);
  if(day(input.through)<day(input.asOf))fail('CALCULATOR_INPUT_INVALID');
  let limit=0n;
  for(const _ of dates)limit=min(p,((limit+payment)*120000n+59999n)/(120000n+rate));
  const extra=p-limit,f=fixedDebt(p-extra,rate,payment,dates.length);
  if(f.balance!==0n)fail('CALCULATOR_CAPACITY_INVARIANT');
  if(extra>0n){let b=p-extra+1n;for(const _ of dates)b=max(0n,b+interest(b,rate)-payment);if(!b)fail('CALCULATOR_CAPACITY_INVARIANT');}
  r.title='Досрочный взнос для закрытия к дате';m('payments','Число платежных дат',BigInt(dates.length),'count');m('prepayment','Минимальный досрочный взнос',extra);m('interest','Проценты до закрытия',f.cost);m('total','Всего выплат',extra+f.paid);m('balance','Остаток к сроку',f.balance);r.rows=f.rows;
  r.assumptions.push('Досрочный взнос в начале первого полного процентного месяца до начисления. Первая дата обычного платежа '+input.asOf+', последний допустимый день '+input.through+'. Далее тот же день месяца с ограничением последним днём. Фиксированный платёж, сокращение срока, не ежедневная банковская модель.');
 }else if(input.kind==='card_loan_compare'){
  const available=a(input.availableRubles),cb=a(input.cardBalanceRubles),lb=a(input.loanBalanceRubles),cr=a(input.cardRatePercent),lr=a(input.loanRatePercent),cp=a(input.cardPaymentRubles),lp=a(input.loanPaymentRubles);
  r.title='Сравнение очередности погашения карты и кредита';r.debtSchedules=[];
  for(const cardFirst of [true,false]){
   const x=cardFirst?min(cb,available):min(cb,max(0n,available-lb)),y=cardFirst?min(lb,available-x):min(lb,available),c=fixedDebt(cb-x,cr,cp,input.months),l=fixedDebt(lb-y,lr,lp,input.months),id=cardFirst?'card':'loan',label=cardFirst?'Сначала карта':'Сначала кредит';
   m(id+'_card',label+': досрочно на карту',x);m(id+'_loan',label+': досрочно на кредит',y);m(id+'_interest',label+': проценты',c.cost+l.cost);m(id+'_balance',label+': остаток обоих долгов',c.balance+l.balance);m(id+'_cash',label+': все выплаты',x+y+c.paid+l.paid);
   r.debtSchedules.push({label:label+' — карта',rows:c.rows},{label:label+' — кредит',rows:l.rows});
  }
  r.assumptions.push('Одинаковая сумма досрочного взноса и горизонт; сначала выбранный долг, остаток суммы — другой. Фиксированные платежи из отдельного бюджета, без новых покупок, льготного периода, комиссий и перераспределения высвободившихся платежей. Применимо только если эти условия соответствуют обоим договорам.');
 }else if(input.kind==='missed_payment_budget'){
  const p=a(input.monthlyPaymentRubles),income=a(input.monthlyIncomeRubles),expense=a(input.monthlyExpensesRubles),penalty=round(a(input.penaltyBaseRubles)*a(input.penaltyRatePercent)*BigInt(input.daysLate),BigInt(input.yearDays)*10000n),cost=penalty+a(input.feesRubles)+a(input.additionalInterestRubles),flow=income-expense;
  r.title='Пропуск платежа и бюджет двух месяцев';m('normal','Обычный остаток месяца',flow-p);m('first','Остаток первого месяца при пропуске',flow);m('penalty','Расчётная неустойка',penalty);m('cost','Дополнительные расходы',cost);m('next','Остаток следующего месяца',flow-2n*p-cost);m('deficit','Дефицит следующего месяца',max(0n,2n*p+cost-flow));m('total','Остаток за два месяца',2n*flow-2n*p-cost);
  r.rows=[{month:1,amountMinor:String(flow),closingMinor:String(flow)},{month:2,amountMinor:String(flow-2n*p-cost),closingMinor:String(2n*flow-2n*p-cost)}];
  r.assumptions.push('Пропущенный платёж переносится на следующий месяц сверх обычного. Неустойка — простая годовая ставка на явно заданную базу и число дней, база года указана. Ежемесячные расходы заданы без этого кредитного платежа. Дополнительные обычные проценты и фиксированный штраф заданы отдельно, не придуманы. Остатки — денежный поток, а не баланс. Не совет пропускать платёж.');
 }else if(input.kind==='daily_allowance'){
  const start=day(input.asOf),end=day(input.through),days=BigInt(Math.max(0,Math.round((end.valueOf()-start.valueOf())/86400000))),available=a(input.availableRubles),required=a(input.commitmentsRubles)+a(input.reserveRubles),free=max(0n,available-required);
  r.title='Дневной лимит до зарплаты';m('days','Дней до зарплаты',days,'count');m('available','Остаток после обязательств и резерва',free);m('deficit','Дефицит',max(0n,required-available));m('daily','Лимит в день',days?free/days:0n);
  r.assumptions.push((input.availabilityBasis==='cash'?'Исходная сумма — подтверждённые доступные средства.':'Исходная сумма — оставшийся лимит бюджета, не банковский остаток.')+' Включён текущий день, день зарплаты исключён. Округление дневного лимита вниз до копейки. При нуле дней или прошедшей дате дневной лимит не применяется. Обязательства и резерв не должны дублироваться.');
 }else fail('CALCULATOR_KIND_UNREGISTERED');
 return r;
}
