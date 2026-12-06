import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectRecurringFlows} from '../src/recurring-flows.ts';
import type {FlowObservation} from '../src/recurring-flows.ts';
const d={unidentifiedCount:0,ambiguousCount:0,unusableDateCount:0};
const obs=(dates:string[],amounts:string[]=dates.map(()=> '10000'),extra:Partial<FlowObservation>={}):FlowObservation[]=>dates.map((date,i)=>({accountId:'a',identity:'merchant:x',label:'Synthetic',categoryId:'category',categoryLabel:'Synthetic category',kind:'expense_candidate',operationId:date+'-'+i,date,amountMinor:amounts[i]!,...extra}));
const detect=(a:FlowObservation[],asOf:string)=>detectRecurringFlows(a,asOf,d).flows;
test('distinct accounts, identities and categories cannot become one false schedule',()=>{
 const x=obs(['2026-08-15','2026-09-15','2026-10-15']);
 const y=obs(['2026-08-25','2026-09-25','2026-10-25'],undefined,{categoryId:'other',kind:'subscription_candidate'});
 const z=obs(['2026-08-12','2026-09-12','2026-10-12'],undefined,{accountId:'b'});
 const f=detect([...x,...y,...z],'2026-11-01');
 assert.equal(f.length,3);assert.ok(f.every(v=>v.count===3&&v.cadence==='monthly'));
 assert.deepEqual(f.map(v=>v.nextDate).sort(),['2026-11-12','2026-11-15','2026-11-25']);
});
test('calendar clamp, semimonthly salary, variable amounts and stale dates',()=>{
 const clamp=detect(obs(['2024-01-31','2024-02-29','2024-03-31']),'2024-04-01')[0]!;
 assert.equal(clamp.nextDate,'2024-04-30');assert.equal(clamp.monthlyEstimateMinor,'10000');
 const salary=obs(['2026-08-05','2026-08-20','2026-09-05','2026-09-20','2026-10-05','2026-10-20'],['40000','60000','40000','60000','50000','60000'],{kind:'salary_candidate'});
 const f=detect(salary,'2026-11-01')[0]!;
 assert.equal(f.cadence,'twice_monthly');assert.equal(f.observedMonthlyMinimumMinor,'100000');assert.equal(f.observedMonthlyMaximumMinor,'110000');assert.equal(f.nextDate,'2026-11-05');assert.equal(f.monthlyEstimateMinor,undefined);
 const stale=detect(salary,'2026-11-06')[0]!;assert.equal(stale.status,'overdue_or_stale');assert.equal(stale.nextDate,undefined);
 const approx=detect(obs(['2026-08-05','2026-09-07','2026-10-05']),'2026-11-01')[0]!;
 assert.equal(approx.cadence,'monthly');assert.equal(approx.nextDate,undefined);
});
test('weekly, quarterly and annual patterns; two annual dates only a candidate',()=>{
 const weekly=detect(obs(['2026-10-01','2026-10-08','2026-10-15']),'2026-10-16')[0]!;
 assert.equal(weekly.cadence,'weekly');assert.equal(weekly.monthlyEstimateMinor,'43452');assert.equal(weekly.nextDate,'2026-10-22');
 const q=detect(obs(['2026-01-10','2026-04-10','2026-07-10']),'2026-09-01')[0]!;
 assert.equal(q.cadence,'quarterly');assert.equal(q.monthlyEstimateMinor,'3333');assert.equal(q.nextDate,'2026-10-10');
 const annual=detect(obs(['2024-11-10','2025-11-10']),'2026-10-01')[0]!;
 assert.equal(annual.cadence,'annual_candidate');assert.equal(annual.monthlyEstimateMinor,undefined);assert.equal(annual.nextDate,undefined);
 const full=detect(obs(['2023-11-10','2024-11-10','2025-11-10']),'2026-10-01')[0]!;
 assert.equal(full.cadence,'annual');assert.equal(full.nextDate,'2026-11-10');
});
test('irregular, same-day, duplicate observations and future payments do not produce a schedule',()=>{
 assert.equal(detect(obs(['2026-08-01','2026-08-02','2026-10-17']),'2026-11-01')[0]!.cadence,'irregular');
 const x=obs(['2026-08-01','2026-08-01','2026-09-01']);
 assert.equal(detect(x,'2026-10-01')[0]!.cadence,'irregular');
 assert.throws(()=>detect([...x,x[0]!],'2026-10-01'),/RECURRING_DUPLICATE_OBSERVATION/);
 assert.equal(detect(obs(['2026-08-01','2026-09-01','2026-10-01']),'2026-09-01')[0]!.cadence,'irregular');
 const changed=detect(obs(['2026-08-01','2026-09-01','2026-10-01'],['9000','9000','11000']),'2026-11-01')[0]!;
 assert.deepEqual(changed.increase,{previousMinor:'9000',lastMinor:'11000'});
 assert.equal(changed.monthlyEstimateMinor,undefined);
});
