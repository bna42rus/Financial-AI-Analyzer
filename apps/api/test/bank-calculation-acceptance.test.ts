/** Generated regression, not an independently authored holdout.
 * Expected savings values use reduced fractions; loan payments use a
 * discounted-payment equation and an independently accumulated cashflow. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {calculateFinancial} from '../../../packages/analyzer/src/calculators.ts';
import type {SavingsAccountInput} from '../../../packages/analyzer/src/savings-account-calculator.ts';
import type {RefinanceContractInput} from '../../../packages/analyzer/src/refinance-contract-calculator.ts';
type Fraction={n:bigint;d:bigint};
const gcd=(a:bigint,b:bigint):bigint=>b===0n?a:gcd(b,a%b);
function fraction(n:bigint,d:bigint):Fraction{const divisor=gcd(n,d);return {n:n/divisor,d:d/divisor};}
const plus=(a:Fraction,b:Fraction)=>fraction(a.n*b.d+b.n*a.d,a.d*b.d);
const whole=(a:bigint)=>({n:a,d:1n});
const nearest=(a:Fraction)=>(2n*a.n+a.d)/(2n*a.d);
const minor=(s:string)=>BigInt(Math.round(Number(s)*100));
const lower=(a:bigint,b:bigint)=>a<b?a:b;
const zero=whole(0n);
const dayMs=86400000;
function days(p:SavingsAccountInput){
 const start=Date.parse(p.openingDate),end=Date.parse(p.closingDate)+(p.accrualEnd==='closing'?dayMs:0);
 return Array.from({length:(end-start)/dayMs},(_,i)=>new Date(start+i*dayMs).toISOString().slice(0,10));
}
function daysInYear(date:string){
 const year=Number(date.slice(0,4));return (Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/dayMs;
}
function savingsOracle(p:SavingsAccountInput){
 const timeline=days(p),months=[...new Set(timeline.map(d=>d.slice(0,7)))];
 const sum=(events:SavingsAccountInput['contributions'],date?:string,month?:string)=>events.filter(e=>(!date||e.date<=date)&&(!month||e.date.startsWith(month))).reduce((a,e)=>a+minor(e.amountRubles),0n);
 const principal=minor(p.principalRubles),contributed=principal+sum(p.contributions),withdrawn=sum(p.withdrawals);
 let account=principal,paid=0n,earned=0n,pending=zero;
 for(const month of months){
  const calendar=timeline.filter(d=>d.startsWith(month));
  const balanceByDay=calendar.map(d=>({d,balance:account+sum(p.contributions,d,month)-sum(p.withdrawals,d,month)}));
  const eligible=balanceByDay.filter(x=>p.accrualStart==='opening'||x.d!==p.openingDate);
  const min=eligible.reduce<bigint|undefined>((a,x)=>a===undefined?x.balance:lower(a,x.balance),undefined);
  for(const entry of eligible){
   const phase=p.rateSchedule.filter(r=>r.date<=entry.d).at(-1)!;
   const b=p.balanceBasis==='daily'?entry.balance:min!;
   const cap=phase.limitRubles===null?b:lower(b,minor(phase.limitRubles));
   const annual=cap*minor(phase.annualRatePercent)+(b-cap)*minor(phase.excessRatePercent??'0');
   const daily=fraction(annual,10000n*BigInt(p.dayBasis==='act365'?365:daysInYear(entry.d)));
   pending=plus(pending,p.rounding==='daily'?whole(nearest(daily)):daily);
  }
  account+=sum(p.contributions,undefined,month)-sum(p.withdrawals,undefined,month);
  if(p.creditPeriod==='monthly'||month===months.at(-1)){
   const credit=nearest(pending);earned+=credit;pending=zero;
   if(p.capitalization)account+=credit;else paid+=credit;
  }
 }
 return {contributed,withdrawn,interest:earned,paid_interest:paid,ending:account,total_received:account+paid+withdrawn};
}
function resultMetrics(raw:unknown){
 const result=calculateFinancial(raw);
 assert.ok('metrics'in result);
 return new Map(result.metrics.map(m=>[m.metricId,m.value]));
}
test('160 calendar savings scenarios agree with a reduced-fraction reference calculation',()=>{
 let count=0;
 for(const balanceBasis of ['daily','monthly_minimum'] as const)
 for(const dayBasis of ['act365','actact'] as const)
 for(const rounding of ['daily','at_credit'] as const)
 for(const creditPeriod of ['monthly','end'] as const)
 for(const capitalization of [false,true])
 for(let seed=0;seed<5;seed++){
  const year=seed%2===0?'2024':'2025',openingDate=year+'-02-26',closingDate=year+'-03-08';
  const p:SavingsAccountInput={kind:'savings_account_contract',principalRubles:String(25000+seed*127),openingDate,closingDate,
   balanceBasis,dayBasis,rounding,creditPeriod,capitalization,accrualStart:seed%2===0?'opening':'following_day',accrualEnd:seed%3===0?'closing':'before_closing',
   rateSchedule:[{date:openingDate,annualRatePercent:seed===0?'0':'17.37',limitRubles:'22000',excessRatePercent:'3.11'},
    {date:year+'-03-02',annualRatePercent:'8.91',limitRubles:seed%2===0?null:'30000',excessRatePercent:seed%2===0?null:'1.23'}],
   contributions:[{date:year+'-02-28',amountRubles:String(1200+seed*19)}],withdrawals:[{date:year+'-03-03',amountRubles:String(2000+seed*23)}]};
  const actual=resultMetrics(p),expected=savingsOracle(p);
  for(const [metric,value] of Object.entries(expected))assert.equal(actual.get(metric),String(value),JSON.stringify({seed,balanceBasis,dayBasis,rounding,creditPeriod,capitalization,metric}));
  count++;
 }
 assert.equal(count,160);
});
function payments(principal:bigint,rate:string,months:number,kind:'annuity'|'differentiated'){
 const bps=minor(rate),r=Number(bps)/120000;
 // Solve the present value of a unit annuity by summation, not the
 // implementation's closed-form BigInt exponentiation.
 const factor=Array.from({length:months},(_,i)=>1/(1+r)**(i+1)).reduce((a,b)=>a+b,0);
 const regular=BigInt(Math.round(Number(principal)/factor+1e-8));
 const principalPart=nearest(fraction(principal,BigInt(months)));
 let balance=principal;const rows:bigint[]=[];
 for(let m=1;m<=months&&balance>0n;m++){
  const interest=nearest(fraction(balance*bps,120000n));
  const paidPrincipal=m===months?balance:lower(balance,kind==='annuity'?regular-interest:principalPart);
  assert.ok(paidPrincipal>0n);
  rows.push(paidPrincipal+interest);balance-=paidPrincipal;
 }
 assert.equal(balance,0n);
 return rows;
}
function refinanceOracle(p:RefinanceContractInput){
 const principal=minor(p.principalRubles),fees=minor(p.upfrontFeesRubles);
 const old=payments(principal,p.currentRatePercent,p.currentMonths,p.currentPayment).map(n=>n+minor(p.currentMonthlyCostsRubles));
 const fresh=payments(principal,p.newRatePercent,p.newMonths,p.newPayment).map(n=>n+minor(p.newMonthlyCostsRubles));
 const total=(a:bigint[])=>a.reduce((s,n)=>s+n,0n);
 const oldTotal=total(old),newTotal=total(fresh)+fees,net=oldTotal-newTotal;
 let balance=-fees,lastNegative=balance<0n?0:-1;
 for(let i=0;i<Math.max(old.length,fresh.length);i++){
  balance+=(old[i]??0n)-(fresh[i]??0n);
  if(balance<0n)lastNegative=i+1;
 }
 assert.equal(balance,net);
 return {current_payment:old[0]!,payment:fresh[0]!,change:old[0]!-fresh[0]!,current_total:oldTotal,new_total:newTotal,cost:fees,net_result:net,
  ...(net>=0n?{breakeven_months:BigInt(lastNegative+1)}:{})};
}
test('64 refinance scenarios compare both payment types, different terms and all declared costs',()=>{
 let count=0;
 for(const currentPayment of ['annuity','differentiated'] as const)
 for(const newPayment of ['annuity','differentiated'] as const)
 for(let old=0;old<4;old++)
 for(let fresh=0;fresh<4;fresh++){
  const p:RefinanceContractInput={kind:'refinance_contract',principalRubles:String(120000+old*1731+fresh*893),
   currentRatePercent:['0','7.25','12','21.3'][old]!,currentMonths:[9,18,24,30][old]!,currentPayment,currentMonthlyCostsRubles:String(old*97),
   newRatePercent:['0','6.7','10.5','22'][fresh]!,newMonths:[12,15,24,36][fresh]!,newPayment,newMonthlyCostsRubles:String(fresh*43),upfrontFeesRubles:String(fresh*1200)};
  const actual=resultMetrics(p),expected=refinanceOracle(p);
  for(const [metric,value] of Object.entries(expected))assert.equal(actual.get(metric),String(value),JSON.stringify({old,fresh,currentPayment,newPayment,metric}));
  if(expected.net_result<0n)assert.equal(actual.has('breakeven_months'),false);
  count++;
 }
 assert.equal(count,64);
});
