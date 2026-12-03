import {createHash} from 'node:crypto';
import type {LoanInput} from '../../../packages/analyzer/src/calculators.ts';
import type {CalculatorExample} from '../../../packages/analyzer/test/fixtures/next-calculators.ts';
import {pilotAttemptId} from './analyzer-next-connected-pilot.ts';
import type {runConnectedTurn} from './analyzer-next-connected-pilot.ts';

type Case=Parameters<typeof runConnectedTurn>[0];
type Refinance=Extract<CalculatorExample['input'],{kind:'refinance'}>;
const base={kind:'loan',principalRubles:'12000',annualRatePercent:'12',months:6,payment:'differentiated',rateChanges:[]} satisfies LoanInput;
const prepayments=[{month:1,amountRubles:'2000',strategy:'reduce_term'},{month:3,amountRubles:'1000',strategy:'reduce_term'}] satisfies NonNullable<LoanInput['prepayments']>;
const refinance={kind:'refinance',principalRubles:'12000',currentRatePercent:'12',currentMonths:3,newRatePercent:'0',newMonths:3,upfrontFeesRubles:'50'} as const;
function loan(id:string,chain:string,question:string,input:LoanInput,numbers:CalculatorExample['numbers'],requiresModel=false):Case{
 return {id,chain,question,requiresModel,loan:{id,question,input,numbers}};
}
function refi(id:string,chain:string,question:string,input:Refinance,numbers:CalculatorExample['numbers'],requiresModel=false):Case{
 return {id,chain,question,requiresModel,example:{id,question,input,numbers}};
}
export const loansPilotVersion='analyzer-next-loans/1';
export const loansPilotCases:readonly Case[]=[
 // Independent arithmetic: opening balances with term reduction are
 // 12000, 8000, 6000, 3000, 1000; sum times 1% = 300 RUB.
 loan('prepay-multiple','strategies','Кредит: сумма 12000 рублей; ставка 12%; срок 6 месяцев; схема дифференцированная; досрочные взносы 1:2000 рублей уменьшить срок / 3:1000 рублей уменьшить срок.',
  {...base,prepayments},{months:5,interestMinor:'30000',interestSavedMinor:'12000','rows.0.extraMinor':'200000','rows.2.extraMinor':'100000','rows.4.closingMinor':'0'}),
 loan('prepay-switch-strategy','strategies','Для всех досрочных взносов уменьши платёж.',
  {...base,prepayments:prepayments.map(event=>({...event,strategy:'reduce_payment'}))},
  {months:6,interestMinor:'34000',interestSavedMinor:'8000','rows.1.paymentMinor':'168000','rows.5.closingMinor':'0'}),
 {id:'prepay-compare-strategies',chain:'strategies',question:'Сравни сокращение срока и уменьшение платежа по процентам.',requiresModel:false,comparisonKind:'loan_comparison',
  comparison:{valuesMinor:['30000','34000'],deltasFromFirstMinor:['0','4000'],winnerIndexes:[0]}},
 loan('prepay-greater-than-balance','overpayment','Кредит: сумма 12000 рублей; ставка 0%; срок 4 месяца; схема аннуитетная; досрочные взносы 1:20000 рублей уменьшить срок / 2:1000 рублей уменьшить срок.',
  {...base,annualRatePercent:'0',months:4,payment:'annuity',prepayments:[{month:1,amountRubles:'20000',strategy:'reduce_term'},{month:2,amountRubles:'1000',strategy:'reduce_term'}]},
  {months:1,totalPaidMinor:'1200000','rows.0.extraMinor':'900000','rows.0.unusedExtraMinor':'1100000','unappliedPrepayments.0':2}),
 {id:'prepay-conflicting-events',chain:'conflict',question:'Кредит: сумма 12000 рублей; ставка 0%; срок 4 месяца; схема аннуитетная; досрочные взносы 1:1000 рублей уменьшить срок / 1:2000 рублей уменьшить платёж.',requiresModel:false,missing:['loan_conditions']},
 loan('prepay-free-form','context','Смоделируй кредит 12 000 рублей под 0% годовых на 4 месяца. Платежи дифференцированные. После обычного платежа во втором месяце дополнительно внесу 3 000 рублей. Хочу закрыть кредит раньше, сохрани основную часть обычного платежа.',
  {...base,annualRatePercent:'0',months:4,prepayments:[{month:2,amountRubles:'3000',strategy:'reduce_term'}]},
  {months:3,interestMinor:'0','rows.1.paymentMinor':'300000','rows.1.extraMinor':'300000',totalPaidMinor:'1200000'}),
 // Old annuity payments 4080.27, 4080.27, 4080.26 vs. 3 x 4000 RUB.
 refi('refinance-free-form','fees','На старом кредите осталось 12 000 рублей на 3 месяца под 12% годовых. Новый кредит на этот же остаток на 3 месяца под 0% годовых. За оформление возьмут 50 рублей сразу. Сколько сэкономлю за весь срок и когда окупятся расходы?',
  refinance,{'metrics.0.value':'408027','metrics.1.value':'400000','metrics.3.value':'19080','metrics.5.value':'1'}),
 refi('refinance-change-fee','fees','А если комиссия за рефинансирование 300 рублей?',
  {...refinance,upfrontFeesRubles:'300'},{'metrics.3.value':'-5920','metrics.4.value':'30000','metrics.length':5}),
 refi('refinance-lower-payment-higher-cost','longer','Рефинансирование: остаток 12000 рублей; текущая ставка 0%; оставшийся срок 3 месяца; новая ставка 0%; новый срок 6 месяцев; разовые расходы 50 рублей.',
  {...refinance,currentRatePercent:'0',newMonths:6},{'metrics.2.value':'200000','metrics.3.value':'-5000','metrics.length':5}),
];
const optimizedCases=new Set(['prepay-free-form','refinance-free-form']);
// The original paid run records the same questions and outcomes. Give the
// local replacements separate IDs so the paid receipts remain untouched.
const originalCases=loansPilotCases.map(c=>optimizedCases.has(c.id)?{...c,requiresModel:true}:c);
export const loansPilotSignature=createHash('sha256').update(JSON.stringify({version:loansPilotVersion,cases:originalCases})).digest('hex');
export function loansPilotPlan(ids:readonly string[]){
 return loansPilotCases.map((scenario,index)=>({
  scenario,index,requestId:optimizedCases.has(scenario.id)?pilotAttemptId(ids[index]!,'cashneuro-loans-local/1'):ids[index]!,
  dispatch:'replay_only' as const,
 }));
}
