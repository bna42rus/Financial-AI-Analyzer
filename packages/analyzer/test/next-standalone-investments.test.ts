import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateFinancial,calculateRelatedFinancial,parseCalculatorInput} from '../src/calculators.ts';
import {localCalculatorIntent} from '../src/next/local-calculators.ts';
import {emptyState,compileTask,executeTask,finishTask} from '../src/next/tasks.ts';
import type {Environment} from '../src/next/tasks.ts';
import {scope,catalog,account,id} from './fixtures/next-finances.ts';
import type {BondCashflowInput,PortfolioCashflowInput} from '../src/standalone-investments.ts';
const bond:BondCashflowInput={kind:'bond_cashflow',quantity:10,nominalRubles:'1000',purchaseDate:'2025-01-01',exitDate:'2026-01-01',purchasePricePercent:'95',purchaseAccruedRubles:'20',exitKind:'sale',exitPricePercent:'90',exitAccruedRubles:'15',entryFeesRubles:'30',exitFeesRubles:'40',coupons:[{date:'2025-07-01',amountRubles:'50'},{date:'2026-01-01',amountRubles:'40'}],redemptions:[{date:'2025-07-01',amountRubles:'200'}],couponTaxPercent:'10',capitalTaxPercent:'10',depositComparison:{annualRatePercent:'10',feesRubles:'0',taxPercent:'10'}};
const result=(input:unknown)=>{const r=calculateFinancial(input);assert.ok('metrics'in r);if(!('metrics'in r))assert.fail('metrics');return r;};
test('bond settlement, coupon, amortization, sale and comparable simple deposit reconcile exactly',()=>{
 const r=result(bond);
 // 10*950 + 10*20 + 30 = 9730. 10*(50+40)=900 gross
 // coupons, tax 90, 2000 amortization, 10*(800*.9+15)=7350
 // exit, 40 fee. Capital gain negative => 0 tax. Net=947? 
 assert.equal(r.metrics[0]!.value,'973000');assert.equal(r.metrics[3]!.value,'90000');assert.equal(r.metrics[4]!.value,'200000');assert.equal(r.metrics[5]!.value,'735000');
 assert.equal(r.metrics[7]!.value,'9000');assert.equal(r.metrics[8]!.value,'0');
 assert.equal(r.metrics[9]!.value,'1012000');assert.equal(r.metrics[10]!.value,'39000');assert.equal(r.metrics[13]!.value,'800000');
 assert.deepEqual(r.days?.map(d=>[d.date,d.amountMinor,d.closingMinor]),[['2025-01-01','-973000','-973000'],['2025-07-01','245000','-728000'],['2026-01-01','767000','39000']]);
 assert.equal(r.metrics[14]!.value,'97300');assert.equal(r.metrics[15]!.value,'1060570');assert.equal(r.metrics[16]!.value,'-48570');
 assert.match(r.assumptions.join(' '),/не является годовой доходностью/);
});
test('redemption, positive capital gains and zero recovery are separate explicit scenarios',()=>{
 const input={...bond,exitKind:'redemption' as const,exitPricePercent:'100',exitAccruedRubles:'0',purchasePricePercent:'80',purchaseAccruedRubles:'0',entryFeesRubles:'0',exitFeesRubles:'0'};
 const r=result(input);assert.equal(r.metrics[0]!.value,'800000');assert.equal(r.metrics[5]!.value,'800000');assert.equal(r.metrics[8]!.value,'20000');assert.equal(r.metrics[10]!.value,'261000');
 const loss=result({...input,exitPricePercent:'0',coupons:[],redemptions:[]});assert.equal(loss.metrics[9]!.value,'0');assert.equal(loss.metrics[10]!.value,'-800000');
 assert.equal(loss.metrics[11]!.value,'-10000');
});
test('bond calendar and domain boundaries reject invalid dates, double amortization, unknown tax and dirty redemption',()=>{
 for(const patch of [
  {exitDate:'2025-02-30'},{exitDate:'2025-01-01'},{quantity:0},{quantity:1.5},{nominalRubles:'0'},{purchasePricePercent:'0'},
  {exitKind:'redemption'},{couponTaxPercent:'101'},{capitalTaxPercent:undefined},{coupons:[bond.coupons[0],bond.coupons[0]]},
  {coupons:[{date:bond.purchaseDate,amountRubles:'5'}]},{redemptions:[{date:bond.exitDate,amountRubles:'200'}]},
  {redemptions:[{date:'2025-07-01',amountRubles:'1000'}]},
  {coupons:[{date:'2026-01-02',amountRubles:'40'}]},
  {depositComparison:{annualRatePercent:'10',feesRubles:'0'}},
 ])assert.throws(()=>parseCalculatorInput({...bond,...patch}),/CALCULATOR_INPUT_INVALID/,JSON.stringify(patch));
 const partial=result({...bond,couponTaxPercent:null});
 assert.match(partial.assumptions.join(' '),/Налоги учтены несимметрично/);
});
test('standalone portfolio shares exactly the guarded goal cashflow arithmetic and preserves legacy input denial',()=>{
 const input:PortfolioCashflowInput={kind:'portfolio_cashflow',initialRubles:'50000',changePercent:'0',feesRubles:'100',months:2,monthlyAdditionRubles:'10000',annualFeePercent:'0',cashflow:{instrument:'portfolio',taxRatePercent:'10',inflationPercent:'12',returnBasis:'price',couponTreatment:'cash',coupons:[{month:1,amountRubles:'1000'},{month:2,amountRubles:'2000'}],priceShocks:[{month:2,changePercent:'-10'}]}};
 const legacy={kind:'investment_change',initialRubles:input.initialRubles,changePercent:input.changePercent,feesRubles:input.feesRubles,trajectory:{months:input.months,monthlyAdditionRubles:input.monthlyAdditionRubles,annualFeePercent:input.annualFeePercent,cashflow:input.cashflow}};
 const a=result(input),b=calculateRelatedFinancial(legacy);assert.ok('metrics'in b);if(!('metrics'in b))assert.fail('result');
 assert.deepEqual(a.metrics,b.metrics);assert.deepEqual(a.rows,b.rows);
 assert.equal(a.metrics[4]!.value,'6690000');assert.throws(()=>parseCalculatorInput(legacy),/CALCULATOR_INPUT_INVALID/);
});
test('standalone structured local intent uses registered roles, quotes and ordinary compilation',async()=>{
 const question='Облигации: количество 10 бумаг; номинал 1000 рублей; дата покупки 2025-01-01; дата выхода 2026-01-01; чистая цена покупки 95%; НКД при покупке 20 рублей; выход продажа; чистая цена выхода 90%; НКД при выходе 15 рублей; комиссия покупки 30 рублей; комиссия выхода 40 рублей; купоны на бумагу 2025-07-01 50 рублей / 2026-01-01 40 рублей; амортизация на бумагу 2025-07-01 200 рублей; условный налог с купонов 10%; условный налог с результата 10%; сравниваемый вклад 10% / 0 рублей / 10%';
 const state=emptyState(scope),env:Environment={scope,requestId:id(3031),question,date:'2026-12-05',timezone:'Europe/Moscow',global:{revision:0,filter:{accountIds:[account]},touched:{}},catalog,dataRevision:'1',accessRevision:'1'};
 const intent=localCalculatorIntent(question,state);assert.ok(intent);
 const p=compileTask(state,env,intent).preparation;if(p.status!=='ready'||p.task.kind!=='calculation')assert.fail('ready '+JSON.stringify(p));
 const out=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('read')});
 if(out.kind!=='calculation'||!('metrics'in out.result))assert.fail('result');
 assert.equal(out.result.metrics[10]!.value,'39000');
 const finished=finishTask(p.state,env,p.task,out);assert.ok(finished.applied);assert.ok(finished.state.history.length);
 assert.equal(localCalculatorIntent(question+'; удали операции',state),null);
});

test('historical deposit tax uses the year-specific exemption, marginal aggregate base, carryover and residency',()=>{
 const input={kind:'ru_deposit_tax',taxYear:2025,residency:'resident',eligibleInterestRubles:'300000',eligibleCarryoverRubles:'0',otherAggregateBaseRubles:'0'};
 const a=result(input);assert.equal(a.metrics[1]!.value,'21000000');assert.equal(a.metrics[3]!.value,'9000000');assert.equal(a.metrics[6]!.value,'1170000');
 const b=result({...input,otherAggregateBaseRubles:'2350000'});assert.equal(b.metrics[4]!.value,'5000000');assert.equal(b.metrics[5]!.value,'4000000');assert.equal(b.metrics[6]!.value,'1250000');
 const non=result({...input,residency:'nonresident',otherAggregateBaseRubles:'2350000'});assert.equal(non.metrics[6]!.value,'1350000');
 const carry=result({...input,eligibleCarryoverRubles:'100000'});assert.equal(carry.metrics[2]!.value,'9000000');assert.equal(carry.metrics[6]!.value,'0');
 assert.throws(()=>calculateFinancial({...input,taxYear:2026}),/CALCULATOR_TAX_YEAR_UNVERIFIED/);
 assert.throws(()=>calculateFinancial({...input,taxYear:2027}),/CALCULATOR_TAX_YEAR_UNVERIFIED/);
 assert.throws(()=>calculateFinancial({...input,taxYear:2022}),/CALCULATOR_INPUT_INVALID/);
 assert.match(a.assumptions.join(' '),/https:\/\/www\.nalog\.gov\.ru/);
 assert.match(a.assumptions.join(' '),/не зарплата/);
});

test('fixed coupon schedules use anchored calendar dates, day intervals and no overlapping payments',()=>{
 const input={...bond,coupons:[],couponSchedule:{firstDate:'2025-07-01',lastDate:'2026-01-01',interval:6,intervalUnit:'months' as const,dayRule:'anchor' as const,amountRubles:'50'}};
 const a=result(input);assert.equal(a.metrics[3]!.value,'100000');
 assert.deepEqual(a.days?.map(d=>d.date),['2025-01-01','2025-07-01','2026-01-01']);
 const eom={...input,exitDate:'2025-05-31',redemptions:[],couponSchedule:{firstDate:'2025-01-31',lastDate:'2025-05-31',interval:1,intervalUnit:'months' as const,dayRule:'end_of_month' as const,amountRubles:'10'}};
 assert.deepEqual(result(eom).days?.map(d=>d.date),['2025-01-01','2025-01-31','2025-02-28','2025-03-31','2025-04-30','2025-05-31']);
 const days={...input,exitDate:'2025-04-01',redemptions:[],couponSchedule:{firstDate:'2025-01-31',lastDate:'2025-04-01',interval:30,intervalUnit:'days' as const,dayRule:'anchor' as const,amountRubles:'10'}};
 assert.deepEqual(result(days).days?.map(d=>d.date),['2025-01-01','2025-01-31','2025-03-02','2025-04-01']);
 assert.throws(()=>result({...input,coupons:[{date:'2025-07-01',amountRubles:'50'}]}),/CALCULATOR_INPUT_INVALID/);
 assert.throws(()=>result({...input,couponSchedule:{...input.couponSchedule,lastDate:'2026-01-02'}}),/CALCULATOR_INPUT_INVALID/);
});
test('unique ACT/365 XIRR uses actual cashflow dates, rejects no-return and nonconventional cases',async()=>{
 const {annualizedBondYield}=await import('../src/bond-calendar.ts');
 const flow=(date:string,amountMinor:string)=>({date,amountMinor});
 assert.deepEqual(annualizedBondYield([flow('2025-01-01','-100000'),flow('2026-01-01','110000')]),{basisPoints:'1000'});
 assert.deepEqual(annualizedBondYield([flow('2025-01-01','-100000'),flow('2026-01-01','80000')]),{basisPoints:'-2000'});
 assert.deepEqual(annualizedBondYield([flow('2024-01-01','-100000'),flow('2024-12-31','110000'),flow('2025-12-31','0')]),{basisPoints:'1000'});
 assert.deepEqual(annualizedBondYield([flow('2025-01-01','-100000'),flow('2026-01-01','0')]),{unavailable:'no_payout'});
 assert.deepEqual(annualizedBondYield([flow('2025-01-01','-100000'),flow('2025-07-01','200000'),flow('2026-01-01','-10000')]),{unavailable:'nonconventional'});
 const {depositComparison:ignored,...base}=bond;
 const r=result({...base,quantity:1,nominalRubles:'1000',purchasePricePercent:'100',purchaseAccruedRubles:'0',exitKind:'redemption',exitPricePercent:'100',exitAccruedRubles:'0',entryFeesRubles:'0',exitFeesRubles:'0',coupons:[{date:'2026-01-01',amountRubles:'100'}],redemptions:[],couponTaxPercent:'10',capitalTaxPercent:'0'});
 assert.equal(r.metrics.find(m=>m.label.startsWith('Расчётная годовая доходность к погашению'))?.value,'1000');
 assert.equal(r.metrics.find(m=>m.label.startsWith('Годовая XIRR'))?.value,'900');
});

test('historical deposit tax versions preserve distinct allowances, prior progressive threshold and documented deductions',()=>{
 const input={kind:'ru_deposit_tax',taxYear:2023,residency:'nonresident',eligibleInterestRubles:'300000',eligibleCarryoverRubles:'0',otherAggregateBaseRubles:'0'};
 const a=result(input);assert.equal(a.metrics[1]!.value,'15000000');assert.equal(a.metrics[6]!.value,'1950000');
 const b=result({...input,taxYear:2024,residency:'resident',otherAggregateBaseRubles:'4950000'});assert.equal(b.metrics[1]!.value,'21000000');assert.equal(b.metrics[6]!.value,'1250000');
 const c=result({...input,taxYear:2024,appliedDeductionRubles:'50000'});assert.equal(c.metrics[3]!.value,'4000000');assert.equal(c.metrics[6]!.value,'520000');
 assert.throws(()=>result({...input,taxYear:2025,appliedDeductionRubles:'50000'}),/CALCULATOR_INPUT_INVALID/);
 assert.match(a.assumptions.join(' '),/не заданы и не учтены/);
});

test('securities tax calculates from confirmed base or documented homogeneous components without taxing sale turnover',()=>{
 const input={kind:'ru_securities_tax',taxYear:2025,residency:'resident',securitiesTaxBase:{mode:'documented_components',incomeRubles:'1000000',eligibleExpensesRubles:'800000',eligibleCarryoverLossRubles:'50000',eligibleDeductionRubles:'20000'},otherAggregateBaseRubles:'2350000',withheldRubles:'12000'};
 const r=result(input);assert.equal(r.metrics[0]!.value,'13000000');assert.equal(r.metrics[1]!.value,'5000000');assert.equal(r.metrics[2]!.value,'8000000');assert.equal(r.metrics[3]!.value,'1850000');assert.equal(r.metrics.at(-1)!.value,'650000');
 const c=result({...input,securitiesTaxBase:{mode:'confirmed_base',baseRubles:'130000'}});assert.deepEqual(c.metrics.slice(0,6),r.metrics.slice(0,6));
 const p=result({...input,taxYear:2026});assert.match(p.assumptions.join(' '),/предварительная оценка/);
 assert.throws(()=>result({...input,residency:'nonresident'}),/CALCULATOR_INPUT_INVALID/);
 assert.throws(()=>result({...input,taxYear:2027}),/CALCULATOR_TAX_YEAR_UNVERIFIED/);
 const loss=result({...input,securitiesTaxBase:{...input.securitiesTaxBase,eligibleExpensesRubles:'1100000'}});assert.equal(loss.metrics[0]!.value,'0');assert.equal(loss.metrics[3]!.value,'0');
});
test('bond liquidity indicators and independent stress outcomes use the provided quote only',()=>{
 const input={kind:'bond_risk',quantity:100,nominalRubles:'1000',referencePricePercent:'100',priceDropPercent:'20',recoveryPercent:'30',quoteSnapshot:{asOf:'2026-12-01',bidPercent:'98',askPercent:'102',bidQuantity:40,averageDailyQuantity:200,averageDays:20},rating:{agency:'acra',grade:'AA(RU)',asOf:'2026-11-01'}};
 const r=result(input);
 assert.deepEqual(r.metrics.slice(0,5).map(x=>x.value),['10000000','8000000','2000000','3000000','7000000']);
 assert.equal(r.metrics[5]!.value,'400');assert.equal(r.metrics[7]!.value,'40');assert.equal(r.metrics[8]!.value,'4000');assert.equal(r.metrics[9]!.value,'3920000');assert.equal(r.metrics[10]!.value,'5000');
 assert.match(r.assumptions.join(' '),/не получены с биржи/);
 assert.throws(()=>result({...input,quoteSnapshot:{...input.quoteSnapshot,bidPercent:'103'}}),/CALCULATOR_INPUT_INVALID/);
 assert.throws(()=>result({...input,quoteSnapshot:{...input.quoteSnapshot,bidPercent:null}}),/CALCULATOR_INPUT_INVALID/);
 const {quoteSnapshot,rating,...noSnapshot}=input;
 const stress=result(noSnapshot);assert.equal(stress.metrics.length,5);assert.match(stress.assumptions.join(' '),/ликвидность не оценивается/);
});
