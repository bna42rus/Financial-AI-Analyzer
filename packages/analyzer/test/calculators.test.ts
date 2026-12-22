import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateFinancial,parseCalculatorInput,calculatorText} from '../src/calculators.ts';
import type {LoanInput,CalculatorResult} from '../src/calculators.ts';
import {expandCouponSchedule,annualizedBondYield} from '../src/bond-calendar.ts';
import {progressiveTaxDelta} from '../src/deposit-tax-rules.ts';
const base:LoanInput={kind:'loan',principalRubles:'5 000 000',annualRatePercent:'12',months:60,payment:'annuity'};
const loan=(input:LoanInput)=>calculateFinancial(input) as Extract<CalculatorResult,{kind:'loan'}>;
test('published CBR example: exact annuity and differentiated first payments, no float money',()=>{
 const annuity=loan(base),diff=loan({...base,payment:'differentiated'});
 assert.equal(annuity.rows[0]!.paymentMinor,'11122224');assert.equal(annuity.rows[0]!.interestMinor,'5000000');
 assert.equal(diff.rows[0]!.paymentMinor,'13333333');assert.equal(diff.rows[1]!.interestMinor,'4916667');
 for(const r of [annuity,diff]){assert.equal(r.rows.at(-1)!.closingMinor,'0');assert.equal(r.months,60);assert.equal(BigInt(r.totalPaidMinor)-BigInt(r.interestMinor),500_000_000n);}
});
test('zero rate, single month and exact cent rounding preserve principal',()=>{
 for(const principalRubles of ['0,01','100.01','12 000'])for(const payment of ['annuity','differentiated'] as const){
  const r=loan({...base,principalRubles,annualRatePercent:'0',months:3,payment});
  assert.equal(r.interestMinor,'0');assert.equal(r.totalPaidMinor,r.principalMinor);
 }
 const one=loan({...base,principalRubles:'100',annualRatePercent:'12',months:1});assert.equal(one.totalPaidMinor,'10100');assert.equal(one.interestMinor,'100');
});
test('prepayments reduce term or payment, multiple events and rate changes retain exact row conservation',()=>{
 for(const payment of ['annuity','differentiated'] as const)for(const strategy of ['reduce_term','reduce_payment'] as const){
  const input:LoanInput={...base,payment,prepayments:[{month:3,amountRubles:'200000',strategy},{month:8,amountRubles:'100000',strategy}],rateChanges:[{month:10,annualRatePercent:'10'}]};
  const r=loan(input);assert.ok(BigInt(r.interestSavedMinor)>0n);if(strategy==='reduce_term')assert.ok(r.monthsSaved>0);else assert.equal(r.months,60);
  assert.equal(r.rows[9]!.annualRateBps,1000);
  for(const row of r.rows){assert.equal(BigInt(row.openingMinor)-BigInt(row.principalMinor)-BigInt(row.extraMinor),BigInt(row.closingMinor));assert.equal(BigInt(row.principalMinor)+BigInt(row.interestMinor),BigInt(row.paymentMinor));}
  assert.deepEqual(input.prepayments?.map(e=>e.month),[3,8]);
 }
 const reduced=loan({...base,prepayments:[{month:1,amountRubles:'1000000',strategy:'reduce_payment'}]});assert.ok(BigInt(reduced.rows[1]!.paymentMinor)<BigInt(reduced.rows[0]!.paymentMinor));
});
test('overpayment is capped to remaining debt, unused amounts and later events remain explicit',()=>{
 const r=loan({...base,principalRubles:'100',months:12,prepayments:[{month:1,amountRubles:'500',strategy:'reduce_term'},{month:2,amountRubles:'50',strategy:'reduce_payment'}]});
 assert.equal(r.months,1);assert.ok(BigInt(r.rows[0]!.unusedExtraMinor)>0n);assert.deepEqual(r.unappliedPrepayments,[2]);assert.equal(r.rows[0]!.closingMinor,'0');
});
test('deposit monthly model distinguishes capitalization and month-end additions',()=>{
 const input={kind:'deposit' as const,principalRubles:'1000',annualRatePercent:'12',months:2,capitalization:true,monthlyAdditionRubles:'100'};
 const a=calculateFinancial(input),b=calculateFinancial({...input,capitalization:false});assert.equal(a.kind,'deposit');assert.equal(b.kind,'deposit');if(a.kind!=='deposit'||b.kind!=='deposit')return;
 assert.equal(a.contributedMinor,'120000');assert.equal(a.interestMinor,'2110');assert.equal(a.endingMinor,'122110');assert.equal(b.interestMinor,'2100');assert.equal(b.endingMinor,'122100');
 assert.ok(a.assumptions.some(s=>s.includes('не официальный')));assert.match(calculatorText(a),/налогов/);
});
test('real return uses ratio, including equal, negative return, deflation and zero denominator rejection',()=>{
 for(const [net,inflation,expected]of [['10','10','0.00'],['20','10','9.09'],['5','10','-4.55'],['-5','10','-13.64'],['0','-10','11.11']]){
  const r=calculateFinancial({kind:'real_return',netReturnPercent:net,inflationPercent:inflation});assert.equal(r.kind,'real_return');if(r.kind==='real_return')assert.equal(r.realReturnPercent,expected);
 }
 assert.throws(()=>calculateFinancial({kind:'real_return',netReturnPercent:'5',inflationPercent:'-100'}),/CALCULATOR_INPUT_INVALID/);
});
test('closed bounded calculators reject missing, conflicting, foreign or unsupported inputs',()=>{
 for(const bad of [{...base,sql:'SELECT 1'},{...base,months:601},{...base,months:1.5},{...base,annualRatePercent:'current'},{...base,principalRubles:'12 34'},{...base,principalRubles:'1e6'},{...base,principalRubles:'0'},{...base,principalRubles:'-100'},{...base,prepayments:[{month:0,amountRubles:'1',strategy:'reduce_term'}]},{...base,rateChanges:[{month:2,annualRatePercent:'10'},{month:2,annualRatePercent:'11'}]}])assert.throws(()=>parseCalculatorInput(bad),/CALCULATOR_INPUT_INVALID/);
});

test('rounded annuity never stalls at the interest boundary, including long and high rate schedules',()=>{
 for(const annualRatePercent of ['0','6','100','600','1000'])for(const principalRubles of ['0.01','0.03','1','10000'])for(const months of [1,12,120,600]){
  const r=loan({...base,annualRatePercent,principalRubles,months});
  let balance=BigInt(r.principalMinor),interest=0n,total=0n;
  for(const row of r.rows){
   const charged=(balance*BigInt(row.annualRateBps)+60000n)/120000n;
   assert.equal(BigInt(row.openingMinor),balance);assert.equal(BigInt(row.interestMinor),charged);
   assert.ok(BigInt(row.principalMinor)>0n);balance-=BigInt(row.principalMinor);
   assert.equal(BigInt(row.closingMinor),balance);interest+=charged;total+=BigInt(row.paymentMinor);
  }
  assert.equal(balance,0n);assert.equal(BigInt(r.interestMinor),interest);assert.equal(BigInt(r.totalPaidMinor),total);
  assert.equal(total,BigInt(r.principalMinor)+interest);assert.ok(r.months<=months);
 }
});
test('capacity agrees with an exhaustive small-principal oracle, including last-payment rounding',()=>{
 const rubles=(p:number)=>(Math.floor(p/100))+'.'+String(p%100).padStart(2,'0');
 for(const annualRatePercent of ['0','6','100','600','1000'])for(const months of [1,2,7,12])for(const cap of [1,2,7,20]){
  let expected=0;
  // Principal cannot exceed total capped payments with nonnegative interest.
  for(let p=1;p<=cap*months;p++){
   const schedule=loan({...base,principalRubles:rubles(p),annualRatePercent,months});
   if(schedule.rows.every(row=>BigInt(row.paymentMinor)<=BigInt(cap)))expected=p;
  }
  const input={kind:'loan_capacity',monthlyPaymentRubles:rubles(cap),annualRatePercent,months};
  if(!expected){assert.throws(()=>calculateFinancial(input),/CALCULATOR_PAYMENT_TOO_SMALL/);continue;}
  const result=calculateFinancial(input);
  if(!('metrics' in result))assert.fail('capacity');
  assert.equal(result.metrics[0]!.value,String(expected),JSON.stringify(input));
  const schedule=result.scenarios?.[0];if(schedule?.kind!=='loan')assert.fail('schedule');
  assert.ok(schedule.rows.every(row=>BigInt(row.paymentMinor)<=BigInt(cap)));
 }
});
test('capacity honors every payment for long loans, with independently checkable zero-rate ceiling',()=>{
 const input={kind:'loan_capacity',monthlyPaymentRubles:'1234.56',annualRatePercent:'0',months:600};
 const r=calculateFinancial(input);if(!('metrics'in r))assert.fail('capacity');
 assert.equal(r.metrics[0]!.value,String(123456n*600n));
 const high=calculateFinancial({...input,annualRatePercent:'1000'});if(!('metrics'in high))assert.fail('capacity');
 const schedule=high.scenarios?.[0];if(schedule?.kind!=='loan')assert.fail('schedule');
 assert.ok(schedule.rows.every(row=>BigInt(row.paymentMinor)<=123456n));
 const greater=BigInt(high.metrics[0]!.value)+1n;
 const next=loan({...base,principalRubles:String(greater/100n)+'.'+String(greater%100n).padStart(2,'0'),annualRatePercent:'1000',months:600});
 assert.ok(next.rows.some(row=>BigInt(row.paymentMinor)>123456n));
});
test('debt budget uses actual minimum and permits covered interest-only minimums',()=>{
 for(const debts of [
  [{balanceRubles:'100',annualRatePercent:'12',minimumRubles:'1'},{balanceRubles:'20',annualRatePercent:'0',minimumRubles:'5'}],
  [{balanceRubles:'1',annualRatePercent:'0',minimumRubles:'100'},{balanceRubles:'20',annualRatePercent:'0',minimumRubles:'5'}],
 ]){
  const r=calculateFinancial({kind:'debt_strategies',monthlyBudgetRubles:'10',debts});
  if(!('metrics'in r))assert.fail('debt');
  const opening=debts[0]!.balanceRubles==='100'?12000n:2100n;
  for(const [index,s] of (r.debtSchedules??[]).entries()){
   const paid=s.rows.reduce((sum,row)=>sum+BigInt(row.amountMinor),0n);
   assert.ok(s.rows.every(row=>BigInt(row.amountMinor)<=1000n));
   assert.equal(s.rows.at(-1)?.closingMinor,'0');
   assert.equal(paid,opening+BigInt(r.metrics[index*2]!.value));
  }
  assert.equal(r.debtSchedules?.length,2);
 }
 assert.throws(()=>calculateFinancial({kind:'debt_strategies',monthlyBudgetRubles:'1',debts:[{balanceRubles:'100',annualRatePercent:'0',minimumRubles:'1'},{balanceRubles:'20',annualRatePercent:'0',minimumRubles:'1'}]}),/CALCULATOR_DEBT_BUDGET_INSUFFICIENT/);
});

test('deposits and minimum savings contributions agree with an independent minor-unit recurrence',()=>{
 const rubles=(p:bigint)=>String(p/100n)+'.'+String(p%100n).padStart(2,'0');
 const nearest=(n:bigint,d:bigint)=>n/d+(2n*(n%d)>=d?1n:0n);
 for(const annualRatePercent of ['0','6','12','1000'])for(const months of [1,3,12,60])for(const capitalization of [false,true]){
  const principal=12345n,addition=567n,bps=BigInt(annualRatePercent)*100n;
  const r=calculateFinancial({kind:'deposit',principalRubles:rubles(principal),annualRatePercent,months,capitalization,monthlyAdditionRubles:rubles(addition)});
  if(r.kind!=='deposit')assert.fail('deposit');
  let balance=principal,interest=0n;
  for(const row of r.rows){
   const gain=nearest(balance*bps,120000n);assert.equal(row.openingMinor,String(balance));
   assert.equal(row.interestMinor,String(gain));interest+=gain;
   balance+=addition+(capitalization?gain:0n);assert.equal(row.closingMinor,String(balance));
  }
  assert.equal(BigInt(r.interestMinor),interest);assert.equal(BigInt(r.endingMinor),principal+BigInt(months)*addition+interest);
 }
 for(const months of [1,3,12,60])for(const annualRatePercent of ['0','12','100']){
  const target=123456n,initial=2345n,bps=BigInt(annualRatePercent)*100n;
  const r=calculateFinancial({kind:'savings_goal',targetRubles:rubles(target),initialRubles:rubles(initial),annualRatePercent,months});
  if(!('metrics'in r))assert.fail('goal');
  const addition=BigInt(r.metrics[1]!.value);
  const simulate=(a:bigint)=>{let b=initial;for(let i=0;i<months;i++)b+=nearest(b*bps,120000n)+a;return b;};
  assert.ok(simulate(addition)>=target);if(addition)assert.ok(simulate(addition-1n)<target);
  assert.equal(r.metrics[3]!.value,String(simulate(addition)));
 }
});
test('refinance break-even is permanent, not merely the first temporary saving',()=>{
 for(const newMonths of [6,12,24])for(const upfrontFeesRubles of ['0','100','10000']){
  const r=calculateFinancial({kind:'refinance',principalRubles:'12000',currentRatePercent:'12',currentMonths:12,newRatePercent:'6',newMonths,upfrontFeesRubles});
  if(!('metrics'in r))assert.fail('refinance');
  const [old,next]=r.scenarios??[];if(old?.kind!=='loan'||next?.kind!=='loan')assert.fail('schedules');
  let cumulative=-BigInt(upfrontFeesRubles)*100n;const history=[cumulative];
  for(let m=0;m<Math.max(old.months,next.months);m++){cumulative+=BigInt(old.rows[m]?.paymentMinor??'0')-BigInt(next.rows[m]?.paymentMinor??'0');history.push(cumulative);}
  assert.equal(r.metrics[3]!.value,String(cumulative));
  const breakEven=history.findIndex((_,i)=>history.slice(i).every(x=>x>=0n));
  if(breakEven<0)assert.equal(r.metrics.length,5);else assert.equal(r.metrics[5]?.value,String(breakEven));
 }
});
test('tax bands, incremental rounded liability and insurance deductible boundaries conserve money',()=>{
 const r=calculateFinancial({kind:'tax_by_rules',incomeRubles:'130',exemptionRubles:'10',rounding:'kopeck',bands:[{upToRubles:'100',ratePercent:'10'},{upToRubles:null,ratePercent:'20'}]});
 if(!('metrics'in r))assert.fail('tax');assert.equal(r.metrics[3]?.value,'1400');
 const threshold=240000000n,lower=1300n,upper=1500n;
 const tax=(n:bigint)=>((n<=threshold?n*lower:threshold*lower+(n-threshold)*upper)+500000n)/1000000n*100n;
 for(const other of [0n,threshold-1n,threshold,threshold+1n])for(const base of [0n,1n,99n,10000n,threshold]){
  const x=progressiveTaxDelta(base,other,threshold,lower,upper);
  assert.equal(x.tax,tax(other+base)-tax(other));assert.equal(x.lowerBase+x.upperBase,base);assert.ok(x.tax>=0n);
 }
 for(const deductibleKind of ['conditional','unconditional'])for(const lossRubles of ['99','100','101','500']){
  const v=calculateFinancial({kind:'insurance_case',premiumRubles:'10',insuredLimitRubles:'200',deductibleRubles:'100',deductibleKind,lossRubles});
  if(!('metrics'in v))assert.fail('insurance');
  const loss=BigInt(lossRubles)*100n,eligible=loss<=10000n?0n:deductibleKind==='conditional'?loss:loss-10000n;
  const expected=eligible>20000n?20000n:eligible;
  assert.equal(v.metrics[1]?.value,String(expected));assert.equal(v.metrics[2]?.value,String(loss-expected));assert.equal(v.metrics[4]?.value,String(loss-expected+1000n));
 }
});
test('bond coupon calendars preserve actual anchor years, leap months and end-of-month rules',()=>{
 const schedule={firstDate:'0099-01-31',lastDate:'0099-04-30',interval:1,intervalUnit:'months' as const,dayRule:'anchor' as const,amountRubles:'1'};
 const money=(s:string)=>String(BigInt(s)*100n);
 assert.deepEqual(expandCouponSchedule(schedule,'0099-01-01','0099-05-01',money).map(e=>e.date),['0099-01-31','0099-02-28','0099-03-31','0099-04-30']);
 assert.deepEqual(expandCouponSchedule({...schedule,firstDate:'2024-01-31',lastDate:'2024-04-30',dayRule:'end_of_month'},'2024-01-01','2024-05-01',money).map(e=>e.date),['2024-01-31','2024-02-29','2024-03-31','2024-04-30']);
 assert.deepEqual(annualizedBondYield([{date:'2025-01-01',amountMinor:'-10000'},{date:'2026-01-01',amountMinor:'10500'}]),{basisPoints:'500'});
 assert.deepEqual(annualizedBondYield([{date:'2025-01-01',amountMinor:'-10000'},{date:'2026-01-01',amountMinor:'9500'}]),{basisPoints:'-500'});
});
test('bond spread cash cost equals separately rounded bid and ask unit prices',()=>{
 const r=calculateFinancial({kind:'bond_risk',quantity:100,nominalRubles:'0.03',referencePricePercent:'100',priceDropPercent:'0',recoveryPercent:'100',quoteSnapshot:{asOf:'2025-01-01',bidPercent:'20',askPercent:'40',bidQuantity:100,averageDailyQuantity:100,averageDays:1}});
 if(!('metrics'in r))assert.fail('bond risk');
 assert.equal(r.metrics.find(m=>m.label.startsWith('Разница цены покупки'))?.value,'0');
 assert.equal(r.metrics.find(m=>m.label.startsWith('Теоретическая чистая выручка'))?.value,'100');
});
test('bond cash flows and cashflow calendar preserve totals, reserve stress and conditional income boundaries',()=>{
 const r=calculateFinancial({kind:'bond_cashflow',quantity:2,nominalRubles:'1000',purchaseDate:'2025-01-01',exitDate:'2026-01-01',purchasePricePercent:'100',purchaseAccruedRubles:'0',exitKind:'redemption',exitPricePercent:'100',exitAccruedRubles:'0',entryFeesRubles:'0',exitFeesRubles:'0',coupons:[{date:'2026-01-01',amountRubles:'50'}],redemptions:[],couponTaxPercent:null,capitalTaxPercent:null});
 if(!('metrics'in r))assert.fail('bond');
 assert.equal(r.days?.reduce((s,d)=>s+BigInt(d.amountMinor),0n),10000n);assert.equal(r.days?.at(-1)?.closingMinor,'10000');
 assert.equal(r.metrics.find(m=>m.label.startsWith('Расчётная годовая доходность'))?.value,'500');
 const input={kind:'cashflow_calendar',initialRubles:'100',asOf:'2025-01-01',through:'2025-01-03',reserveRubles:'50',planCoverage:'declared_complete',entries:[
  {label:'Платеж',kind:'mandatory',certainty:'confirmed',amountRubles:'120',firstDate:'2025-01-02',repeat:'once'},
  {label:'Премия',kind:'income',certainty:'conditional',amountRubles:'100',firstDate:'2025-01-02',repeat:'once'},
 ]};
 const c=calculateFinancial(input);if(!('metrics'in c)||!c.calendar)assert.fail('calendar');
 assert.equal(c.metrics[0]?.value,'8000');assert.equal(c.metrics[1]?.value,'-2000');assert.equal(c.metrics[2]?.value,'7000');assert.equal(c.metrics[3]?.value,'-2000');
 assert.equal(c.calendar.firstShortageDate,'2025-01-02');assert.equal(c.calendar.conservativeFirstShortageDate,'2025-01-02');
 assert.equal(c.calendar.conditionalFreeMinor,'0');
 const partial=calculateFinancial({...input,planCoverage:'partial'});if(!('metrics'in partial))assert.fail('calendar');
 assert.equal(partial.calendar?.conditionalFreeMinor,null);
});


test('new budget calculators reject inconsistent evidence and preserve zero scenarios',()=>{
 const goal={kind:'bonus_goal',targetRubles:'10000',initialRubles:'0',annualRatePercent:'0',months:2};
 assert.throws(()=>calculateFinancial({...goal,additions:[{month:1,amountRubles:'100'},{month:1,amountRubles:'200'}]}));
 assert.throws(()=>calculateFinancial({...goal,additions:[{month:3,amountRubles:'100'}]}));
 const loan={kind:'loan_budget',principalRubles:'12000',annualRatePercent:'0',months:12,monthlyIncomeRubles:'20000',monthlyInsuranceRubles:'0',upfrontFeesRubles:'0',payment:'annuity'};
 assert.throws(()=>calculateFinancial({...loan,monthlyExpensesRubles:'10000'}));
 assert.throws(()=>calculateFinancial({...loan,monthlyCashExpensesRubles:'10000',monthlyExpensesRubles:'10000'}));
 assert.throws(()=>calculateFinancial({kind:'savings_alternatives',baseRubles:'10000',percentA:'5',percentB:'5',percentC:'10'}));
 assert.throws(()=>calculateFinancial({kind:'savings_alternatives',baseRubles:'10000',percentA:'5',percentB:'10',percentC:'101'}));
});

test('an upper limit of the input codec is not the proved mathematical maximum under a payment limit',()=>{
 const query={kind:'loan_capacity',monthlyPaymentRubles:'5000000000000.00',annualRatePercent:'0',months:2};
 const at=calculateFinancial(query);assert.ok('metrics' in at);assert.equal(at.metrics[0]!.value,'1000000000000000');
 assert.throws(()=>calculateFinancial({...query,monthlyPaymentRubles:'5000000000000.01'}),/CALCULATOR_CAPACITY_OUTSIDE_DOMAIN/);
 // cap * months above the input ceiling is not by itself a rejection: a
 // positive rate can reduce the true supported principal below that ceiling.
 const below=calculateFinancial({...query,monthlyPaymentRubles:'5000000000000.01',annualRatePercent:'12'});
 assert.ok('metrics' in below);assert.ok(BigInt(below.metrics[0]!.value)<1000000000000000n);
});
