/** Compare complete remaining contractual cashflows without silently
 * replacing differentiated payments, costs or a variable rate with an
 * annuity/zero-fee assumption. Existing legacy refinance stays unchanged. */
import {assertClosedSchema} from './closed-schema.ts';
import type {LoanInput,BasicCalculatorResult} from './calculators.ts';
import type {ScenarioResult} from './scenario-calculators.ts';
const en=(...values:string[])=>({type:'string',enum:values});
const decimal={type:'string',minLength:1,maxLength:32,pattern:'^(0|[1-9][0-9]*)(\\.[0-9]{1,2})?$'};
const months={type:'integer',minimum:1,maximum:600};
const payment=en('annuity','differentiated');
const properties={kind:en('refinance_contract'),principalRubles:decimal,currentRatePercent:decimal,currentMonths:months,currentPayment:payment,currentMonthlyCostsRubles:decimal,
 newRatePercent:decimal,newMonths:months,newPayment:payment,newMonthlyCostsRubles:decimal,upfrontFeesRubles:decimal};
export const refinanceContractSchema={type:'object',additionalProperties:false,properties,required:Object.keys(properties)};
export type RefinanceContractInput={
 kind:'refinance_contract';principalRubles:string;currentRatePercent:string;currentMonths:number;currentPayment:LoanInput['payment'];currentMonthlyCostsRubles:string;
 newRatePercent:string;newMonths:number;newPayment:LoanInput['payment'];newMonthlyCostsRubles:string;upfrontFeesRubles:string;
};
const invalid=():never=>{throw new TypeError('REFINANCE_CONTRACT_CONDITIONS_INVALID');};
function minor(value:string){
 const [whole,fraction='']=value.split('.');
 const n=BigInt(whole!)*100n+BigInt(fraction.padEnd(2,'0'));
 if(n>1_000_000_000_000_000n)invalid();return n;
}
export function parseRefinanceContract(raw:unknown):RefinanceContractInput{
 assertClosedSchema(raw,refinanceContractSchema);
 const p=structuredClone(raw) as RefinanceContractInput;
 if(!minor(p.principalRubles)||minor(p.currentRatePercent)>10000n||minor(p.newRatePercent)>10000n)invalid();
 for(const amount of [p.upfrontFeesRubles,p.currentMonthlyCostsRubles,p.newMonthlyCostsRubles])minor(amount);
 return p;
}
type LoanResult=Extract<BasicCalculatorResult,{kind:'loan'}>;
export function calculateRefinanceContract(raw:unknown,loan:(input:LoanInput)=>LoanResult):ScenarioResult{
 const p=parseRefinanceContract(raw);
 const old=loan({kind:'loan',principalRubles:p.principalRubles,annualRatePercent:p.currentRatePercent,months:p.currentMonths,payment:p.currentPayment});
 const next=loan({kind:'loan',principalRubles:p.principalRubles,annualRatePercent:p.newRatePercent,months:p.newMonths,payment:p.newPayment});
 const fees=minor(p.upfrontFeesRubles),oldMonthly=minor(p.currentMonthlyCostsRubles),newMonthly=minor(p.newMonthlyCostsRubles);
 const oldTotal=BigInt(old.totalPaidMinor)+oldMonthly*BigInt(old.rows.length);
 const newTotal=BigInt(next.totalPaidMinor)+newMonthly*BigInt(next.rows.length)+fees;
 const saving=oldTotal-newTotal,oldFirst=BigInt(old.rows[0]!.paymentMinor)+oldMonthly,newFirst=BigInt(next.rows[0]!.paymentMinor)+newMonthly;
 const r:ScenarioResult={version:'cashneuro-scenario/1',kind:p.kind,input:p,title:'Сравнение рефинансирования по полным денежным потокам',metrics:[],rows:[],scenarios:[old,next],assumptions:[
  'Сравнивается один и тот же остаток долга. Ставки фиксированы для соответствующего оставшегося срока. Прежний и новый графики рассчитываются независимо по выбранным типам платежей.',
  'Ежемесячные расходы добавляются к каждому обычному платежу; все разовые расходы на переход учитываются в начале расчёта и не финансируются новым кредитом.',
  'Это условная месячная модель, не банковский график или ПСК. Неизвестные переменные расходы, изменения ставки, досрочное погашение и переносы дат не предполагаются.',
 ]};
 const metric=(metricId:string,label:string,value:bigint,unit:'money'|'count'='money')=>r.metrics.push({metricId,label,value:String(value),unit});
 metric('current_payment','Первый платёж по старому графику с расходами',oldFirst);
 metric('payment','Первый платёж по новому графику с расходами',newFirst);
 metric('change','Изменение первого платежа (старый минус новый)',oldFirst-newFirst);
 metric('current_total','Все оставшиеся выплаты по старому договору',oldTotal);
 metric('new_total','Все выплаты по новому договору с переходом',newTotal);
 metric('cost','Разовые расходы на переход',fees);
 metric('net_result','Чистая экономия за весь срок сравнения',saving);
 if(saving>=0n){
  let month=Math.max(old.rows.length,next.rows.length),cumulative=saving;
  while(month){
   const i=month-1;
   cumulative-=(old.rows[i]?BigInt(old.rows[i]!.paymentMinor)+oldMonthly:0n)-(next.rows[i]?BigInt(next.rows[i]!.paymentMinor)+newMonthly:0n);
   if(cumulative<0n)break;
   month--;
  }
  metric('breakeven_months','Срок устойчивой окупаемости, месяцев',BigInt(month),'count');
  r.assumptions.push('Окупаемость — первый месяц, после которого накопленная экономия остаётся неотрицательной до конца обоих графиков.');
 }else r.assumptions.push('Переход не окупается за весь срок сравнения. Меньший платёж сам по себе не означает экономию.');
 return r;
}
