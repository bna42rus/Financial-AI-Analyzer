import test from 'node:test';
import assert from 'node:assert/strict';
import {parseObligationEntry,clipObligation,calculateObligationPlan} from '../src/obligations.ts';
import type {CalendarEntry} from '../src/cashflow-calendar.ts';
const rent:CalendarEntry={label:'Аренда',kind:'mandatory',certainty:'confirmed',amountRubles:'100',firstDate:'2024-01-31',repeat:'months',interval:1,endDate:'2030-01-31',dayRule:'anchor'};
test('long-lived saved recurrence is clipped without losing original month day or skipping leap day',()=>{
 const parsed=parseObligationEntry(rent);assert.equal(parsed.endDate,'2030-01-31');
 const clipped=clipObligation(parsed,'2024-02-01','2024-05-31');
 assert.deepEqual(clipped.map(e=>[e.firstDate,e.endDate]),[['2024-02-29','2024-02-29'],['2024-03-31','2024-05-31']]);
 const plan=calculateObligationPlan({initialRubles:'1000',reserveRubles:'100',asOf:'2024-02-01',through:'2024-05-31',planCoverage:'partial'},[{id:'rent',revision:'0',enabled:true,entry:rent}]);
 const r=plan.result;if(!('metrics'in r)||!r.calendar)assert.fail('calendar');
 assert.deepEqual(r.calendar.rows.filter(row=>row.mandatoryMinor!=='0').map(row=>row.date),['2024-02-29','2024-03-31','2024-04-30','2024-05-31']);
});
test('daily series is clipped by original phase and EOM keeps calendar convention',()=>{
 const daily:CalendarEntry={label:'Доход',kind:'income',certainty:'conditional',amountRubles:'50',firstDate:'2024-01-01',repeat:'days',interval:3,endDate:'2030-01-01'};
 assert.deepEqual(clipObligation(daily,'2024-01-02','2024-01-09').map(e=>[e.firstDate,e.endDate]),[['2024-01-04','2024-01-07']]);
 assert.deepEqual(clipObligation({...rent,dayRule:'end_of_month'},'2024-02-01','2024-05-31').map(e=>[e.firstDate,e.endDate]),[['2024-02-29','2024-05-31']]);
 assert.deepEqual(clipObligation(rent,'2031-01-01','2031-02-01'),[]);
 for(const invalid of [{...rent,firstDate:'2024-02-30'},{...rent,endDate:'2023-01-01'},{...rent,amountRubles:'0'},{...rent,dayRule:undefined},{...rent,label:'карта 1234567890123456'},{...rent,extra:true}])assert.throws(()=>parseObligationEntry(invalid));
});
test('no disabled, duplicate, or inferred money inputs; selected rows outside period are explicit',()=>{
 const row={id:'rent',revision:'0',enabled:true,entry:rent},p={initialRubles:'1000',reserveRubles:'100',asOf:'2031-01-01',through:'2031-01-02',planCoverage:'partial'};
 const result=calculateObligationPlan(p,[row]);assert.deepEqual(result.included,[]);assert.deepEqual(result.outsideWindow,['rent']);
 assert.throws(()=>calculateObligationPlan(p,[row,row]));assert.throws(()=>calculateObligationPlan(p,[{...row,enabled:false}]));
 assert.throws(()=>calculateObligationPlan({...p,initialRubles:undefined},[row]));
 assert.throws(()=>calculateObligationPlan({...p,through:'2035-01-01'},[row]));
});

test('confirmed actuals: split payments, overpayment, early and late, no double count or stale application',()=>{
 const row={id:'rent',revision:'0',enabled:true,entry:{...rent,firstDate:'2024-01-31',endDate:'2024-04-30'}};
 const actuals=[{id:'early',obligationId:'rent',dueDate:'2024-02-29',actualDate:'2024-01-30',amountMinor:'4000',valid:true},{id:'paid',obligationId:'rent',dueDate:'2024-02-29',actualDate:'2024-02-29',amountMinor:'7000',valid:true},{id:'late',obligationId:'rent',dueDate:'2024-01-31',actualDate:'2024-02-02',amountMinor:'10000',valid:true},{id:'partial',obligationId:'rent',dueDate:'2024-03-31',actualDate:'2024-03-01',amountMinor:'3000',valid:true},{id:'stale',obligationId:'rent',dueDate:'2024-04-30',actualDate:'2024-04-01',amountMinor:'10000',valid:false}];
 const plan=calculateObligationPlan({initialRubles:'1000',reserveRubles:'0',asOf:'2024-02-01',through:'2024-04-30',planCoverage:'partial'},[row],actuals);
 const r=plan.result;if(!('metrics'in r)||!r.calendar)assert.fail('calendar');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-02-29')?.mandatoryMinor,'7000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-02-02')?.mandatoryMinor,'10000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-03-01')?.mandatoryMinor,'3000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-03-31')?.mandatoryMinor,'7000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-04-30')?.mandatoryMinor,'10000');
 assert.deepEqual(plan.settlementSummary,{linkedOperations:4,reflectedBeforeOpening:1,actualWithinWindow:3,staleLinks:1,dependencyIds:['early','paid','late','partial']});
 assert.throws(()=>calculateObligationPlan({initialRubles:'1000',reserveRubles:'0',asOf:'2024-02-01',through:'2024-04-30',planCoverage:'partial'},[row],[actuals[0]!,actuals[0]!]));
});
