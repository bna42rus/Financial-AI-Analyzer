import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateAdvancedDepositClose,advancedDepositRequest,calculateDailyDepositClose,dailyDepositRequest,presentAdvancedDepositClose} from '../src/next/advanced-deposit-close.ts';
import type {AdvancedDepositCloseInput,DailyDepositCloseInput} from '../src/next/advanced-deposit-close.ts';
import {emptyState} from '../src/next/tasks.ts';
const input:AdvancedDepositCloseInput={principalMinor:10000000n,months:6,elapsedMonths:3,capitalization:true,rates:[{month:1,annualRateBps:1200n},{month:3,annualRateBps:600n}],additions:[{month:1,minor:1000000n},{month:3,minor:500000n},{month:5,minor:2000000n}],early:{kind:'recalculate',annualRateBps:0n,capitalization:false},paidMinor:0n,feesMinor:10000n,taxMinor:0n};
test('early deposit contract retains contributions and rates, without counting future contributions as a loss',()=>{
 const r=calculateAdvancedDepositClose(input);
 assert.equal(r.normalAccruedMinor,'267055');assert.equal(r.contributedMinor,'11500000');assert.equal(r.payoutMinor,'11490000');assert.equal(r.plannedContributedMinor,'13500000');assert.equal(r.earlyRows.length,3);
 assert.throws(()=>calculateAdvancedDepositClose({...input,rates:[...input.rates,{month:3,annualRateBps:800n}]}));
 assert.throws(()=>calculateAdvancedDepositClose({...input,elapsedMonths:6}));
 assert.throws(()=>calculateAdvancedDepositClose({...input,paidMinor:1n}));
 assert.throws(()=>calculateAdvancedDepositClose({...input,feesMinor:999999999n}));
});
test('explicit noncapitalized prior distributions can exceed recalculated interest but never create extra cash',()=>{
 const r=calculateAdvancedDepositClose({...input,capitalization:false,paidMinor:100000n});
 assert.equal(r.payoutMinor,'11390000');assert.equal(r.totalNetMinor,'11490000');
});

const daily:DailyDepositCloseInput={
 principalMinor:3660000n,opening:'2024-02-28',closing:'2024-03-02',maturity:'2024-03-04',
 basis:'actact',capitalization:'none',rounding:'at_credit',
 rates:[{date:'2024-02-28',annualRateBps:1000n},{date:'2024-03-02',annualRateBps:2000n}],
 additions:[{date:'2024-02-29',minor:366000n}],withdrawals:[{date:'2024-03-01',minor:366000n}],
 early:{kind:'recalculate',annualRateBps:500n,capitalization:'none'},paidMinor:500n,feesMinor:100n,taxMinor:50n
};
test('daily deposit closure accounts for actual leap days, dated cashflows, changed rates, prior withdrawals and previous interest',()=>{
 const r=calculateDailyDepositClose(daily);
 assert.equal(r.days,3);assert.equal(r.contributedMinor,'4026000');assert.equal(r.withdrawnMinor,'366000');
 assert.equal(r.normalAccruedMinor,'3100');assert.equal(r.earlyAccruedMinor,'1550');
 assert.equal(r.payoutMinor,'3660900');assert.equal(r.totalNetMinor,'4027400');assert.equal(r.plannedMaturityMinor,'3667100');
 const closureDayAddition=calculateDailyDepositClose({...daily,additions:[...daily.additions,{date:'2024-03-02',minor:10000n}]});
 assert.equal(closureDayAddition.payoutMinor,r.payoutMinor);
 assert.equal(closureDayAddition.plannedContributedMinor,'4036000');
});
test('daily day-count and rounding rules are explicit, not treated as identical',()=>{
 const p:DailyDepositCloseInput={...daily,principalMinor:100n,opening:'2025-01-01',closing:'2025-01-11',maturity:'2025-01-12',basis:'act365',rates:[{date:'2025-01-01',annualRateBps:3650n}],additions:[],withdrawals:[],early:{kind:'preserve'},paidMinor:0n,feesMinor:0n,taxMinor:0n};
 assert.equal(calculateDailyDepositClose(p).normalAccruedMinor,'1');
 assert.equal(calculateDailyDepositClose({...p,rounding:'daily'}).normalAccruedMinor,'0');
 const leapYear:DailyDepositCloseInput={...p,principalMinor:3660000n,opening:'2024-02-28',closing:'2024-03-01',maturity:'2024-03-02',basis:'actact',rates:[{date:'2024-02-28',annualRateBps:1000n}]};
 assert.equal(calculateDailyDepositClose(leapYear).normalAccruedMinor,'2000');
 assert.equal(calculateDailyDepositClose({...leapYear,basis:'act365'}).normalAccruedMinor,'2005');
});
test('monthly capitalization on calendar boundary does not treat the whole term as equal months',()=>{
 const p:DailyDepositCloseInput={...daily,principalMinor:10000000n,opening:'2025-01-30',closing:'2025-02-02',maturity:'2025-02-03',basis:'act365',rates:[{date:'2025-01-30',annualRateBps:365n}],additions:[],withdrawals:[],capitalization:'monthly',early:{kind:'preserve'},paidMinor:0n,feesMinor:0n,taxMinor:0n};
 assert.equal(calculateDailyDepositClose(p).normalAccruedMinor,'3000');
 assert.equal(calculateDailyDepositClose(p).plannedMaturityMinor,'10004000');
});
test('daily contract refuses impossible dates, contradictory clauses, insufficient balance, unknown conditions and negative payout',()=>{
 assert.throws(()=>calculateDailyDepositClose({...daily,opening:'2024-02-30'}));
 assert.throws(()=>calculateDailyDepositClose({...daily,closing:daily.maturity}));
 assert.throws(()=>calculateDailyDepositClose({...daily,rates:[{date:'2024-02-29',annualRateBps:1000n}]}));
 assert.throws(()=>calculateDailyDepositClose({...daily,withdrawals:[{date:'2024-02-28',minor:3660001n}]}));
 assert.throws(()=>calculateDailyDepositClose({...daily,rates:[...daily.rates,{date:'02.03.2024',annualRateBps:800n}]}));
 assert.throws(()=>calculateDailyDepositClose({...daily,feesMinor:999999999n}));
 const text='Сколько получу при досрочном закрытии вклада по фактическим датам: сумма вклада: 36600 рублей; открытие 28.02.2024; плановое окончание 04.03.2024; досрочное закрытие 02.03.2024; дневная база ACT/ACT; округление при капитализации и выплате; график ставок 28.02.2024: 10% / 02.03.2024: 20%; график пополнений 29.02.2024: 3660 рублей; частичные снятия 01.03.2024: 3660 рублей; капитализация нет; правило закрытия пересчёт по 5%; капитализация при закрытии нет; выплачено процентов 5 рублей; комиссия 1 рубль; налог 0,50 рубля';
 const q=dailyDepositRequest(text);assert.ok(q&&q.kind==='daily');
 assert.equal(calculateDailyDepositClose(q.input).payoutMinor,'3660900');
 assert.equal(presentAdvancedDepositClose(q).clarification,false);
 assert.equal(dailyDepositRequest(text+'; дата открытия 2024-02-28')?.kind,'missing');
 assert.equal(dailyDepositRequest(text.replace('ACT/ACT','неизвестна'))?.kind,'missing');
 assert.equal(dailyDepositRequest('Когда закрыть вклад?'),null);
});
