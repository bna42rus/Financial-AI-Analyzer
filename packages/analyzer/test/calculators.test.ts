import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateFinancial,parseCalculatorInput,calculatorText} from '../src/calculators.ts';
import type {LoanInput,CalculatorResult} from '../src/calculators.ts';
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
