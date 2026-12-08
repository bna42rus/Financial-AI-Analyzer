import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateFinancial,parseCalculatorInput} from '../src/calculators.ts';
import type {CashflowCalendarInput,CalendarEntry,CalendarAmendment} from '../src/cashflow-calendar.ts';
const entry=(label:string,kind:CalendarEntry['kind'],amountRubles:string,firstDate:string,certainty:CalendarEntry['certainty']='confirmed'):CalendarEntry=>({label,kind,amountRubles,firstDate,certainty,repeat:'once'});
const base:CashflowCalendarInput={kind:'cashflow_calendar',initialRubles:'500',asOf:'2026-12-01',through:'2026-12-31',reserveRubles:'100',planCoverage:'declared_complete',entries:[]};
function result(input:CashflowCalendarInput){const r=calculateFinancial(input);assert.ok('metrics'in r&&r.calendar);return r;}
test('calendar detects intraday shortfall even when same-day net is positive; excludes conditional income only in stress',()=>{
 const r=result({...base,entries:[entry('bonus','income','1000','2026-12-02','conditional'),entry('rent','mandatory','700','2026-12-02'),entry('salary','income','800','2026-12-02'),entry('saving','savings','300','2026-12-10')]});
 assert.deepEqual(r.metrics.slice(0,6).map(m=>m.value),['130000','-20000','30000','30000','-20000','10000']);
 assert.equal(r.calendar!.firstShortageDate,'2026-12-02');assert.equal(r.calendar!.conservativeFirstReserveBreachDate,'2026-12-02');
 assert.equal(r.calendar!.rows[1]!.closingMinor,'160000');assert.equal(r.calendar!.conditionalFreeMinor,'0');
});
test('conditional free amount is one-time conservative withdrawal, absent in incomplete plan',()=>{
 const entries=[entry('expense','mandatory','150','2026-12-10'),entry('bonus','income','1000','2026-12-03','conditional')];
 const r=result({...base,entries});
 assert.equal(r.calendar!.conditionalFreeMinor,'25000');
 assert.equal(result({...base,entries,planCoverage:'partial'}).calendar!.conditionalFreeMinor,null);
 assert.equal(result({...base,entries:[]}).calendar!.conditionalFreeMinor,'40000');
});
test('monthly anchors restore day after February, annual and weekly rules preserve exact calendar',()=>{
 const entries:CalendarEntry[]=[{...entry('rent','mandatory','10','2024-01-31'),repeat:'months',interval:1,endDate:'2024-03-31',dayRule:'anchor'},
 {...entry('annual','mandatory','50','2024-02-29'),repeat:'months',interval:12,endDate:'2025-03-01',dayRule:'end_of_month'},
 {...entry('weekly','discretionary','1','2024-02-01'),repeat:'days',interval:7,endDate:'2024-02-15'}];
 const r=result({...base,asOf:'2024-01-01',through:'2025-03-01',entries});
 assert.equal(r.calendar!.expandedEntries,8);assert.ok(r.calendar!.rows.some(row=>row.date==='2025-02-28'&&row.mandatoryMinor==='5000'));
 assert.ok(r.calendar!.rows.some(row=>row.date==='2024-03-31'&&row.mandatoryMinor==='1000'));
});
test('reject ambiguous repeats, impossible dates, duplicate same-day streams and unsupported fields',()=>{
 const a=entry('Rent','mandatory','10','2026-12-01');
 for(const patch of [{entries:[a,{...a,label:'rent',kind:'discretionary'}]},{entries:[{...a,interval:1}]},{entries:[{...a,repeat:'months',interval:1,endDate:'2026-12-31',dayRule:'end_of_month'}]},{entries:[{...a,firstDate:'2026-11-30'}]},{entries:[{...a,firstDate:'2026-02-30'}]},{entries:[{...a,amountRubles:'0'}]},{through:'2032-01-01'}]){
  assert.throws(()=>parseCalculatorInput({...base,...patch}));
 }
});

test('amend original calendar by occurrence and range; compare original with income loss, extra cost, moved and changed payment',()=>{
 const entries:CalendarEntry[]=[
  {...entry('salary','income','1000','2026-12-05'),repeat:'days',interval:10,endDate:'2026-12-25'},
  {...entry('rent','mandatory','300','2026-12-03'),repeat:'days',interval:10,endDate:'2026-12-23'},
  entry('bonus','income','100','2026-12-20','conditional')];
 const amendments:CalendarAmendment[]=[
  {op:'change',label:'SALARY',kind:'income',from:'2026-12-15',through:'2026-12-31',remainingPercent:'50'},
  {op:'change',label:'rent',kind:'mandatory',from:'2026-12-03',through:'2026-12-03',date:'2026-12-06',amountRubles:'400'},
  {op:'cancel',label:'rent',kind:'mandatory',from:'2026-12-23',through:'2026-12-23'},
  {op:'add',label:'repair',kind:'mandatory',date:'2026-12-02',amountRubles:'700',certainty:'confirmed'}];
 const input={...base,entries,amendments},before=structuredClone(input),r=result(input);
 assert.deepEqual(input,before);
 assert.equal(r.calendar!.expandedEntries,7);
 assert.deepEqual(r.calendar!.amendments,{affectedEvents:4,addedEvents:1,cancelledEvents:1,baselineClosingMinor:'270000',baselineStressClosingMinor:'260000',baselineRequiredOpeningMinor:'40000',requiredOpeningMinor:'80000',closingDeltaMinor:'-150000',stressClosingDeltaMinor:'-150000',requiredOpeningDeltaMinor:'40000'});
 assert.equal(r.calendar!.firstShortageDate,'2026-12-02');
 assert.equal(r.calendar!.rows.find(x=>x.date==='2026-12-06')?.mandatoryMinor,'40000');
 assert.equal(r.calendar!.rows.find(x=>x.date==='2026-12-15')?.confirmedIncomeMinor,'50000');
 assert.equal(r.calendar!.rows.find(x=>x.date==='2026-12-23'),undefined);
});
test('partial calendar never exposes conditional free funds after amendment; zero percent and per-event rounding',()=>{
 const entries=[entry('salary','income','0.03','2026-12-02'),entry('bonus','income','1000','2026-12-03')];
 const amendments:CalendarAmendment[]=[{op:'change',label:'salary',kind:'income',from:'2026-12-02',through:'2026-12-02',remainingPercent:'50'},{op:'change',label:'bonus',kind:'income',from:'2026-12-03',through:'2026-12-03',remainingPercent:'0'}];
 const r=result({...base,entries,amendments,planCoverage:'partial'});
 assert.equal(r.calendar!.rows.find(x=>x.date==='2026-12-02')?.confirmedIncomeMinor,'2');
 assert.equal(r.calendar!.conditionalFreeMinor,null);assert.equal(r.calendar!.amendments?.cancelledEvents,1);
});
test('reject unknown or conflicting amendments, ambiguous move, collision and out-of-horizon changes',()=>{
 const entries:CalendarEntry[]=[{...entry('rent','mandatory','100','2026-12-03'),repeat:'days',interval:10,endDate:'2026-12-23'}];
 const change:CalendarAmendment={op:'change',label:'rent',kind:'mandatory',from:'2026-12-03',through:'2026-12-03',amountRubles:'50'};
 for(const amendments of [[{...change,label:'other'}],[{...change,kind:'income'}],[change,{...change,amountRubles:'60'}],[{...change,through:'2026-12-23',date:'2026-12-06'}],[{...change,date:'2026-12-13'}],[{...change,date:'2027-01-01'}],[{...change,remainingPercent:'50'}],[{...change,amountRubles:'0'}],[{...change,op:'cancel'}],[{op:'add',label:'rent',kind:'discretionary',date:'2026-12-13',amountRubles:'10',certainty:'confirmed'}]]){
  assert.throws(()=>parseCalculatorInput({...base,entries,amendments}));
 }
});

test('same-date same-direction equal events are not merged but prevent a free-funds recommendation',()=>{
 const r=result({...base,entries:[entry('rent','mandatory','100','2026-12-05'),entry('other rent','discretionary','100','2026-12-05')]});
 assert.equal(r.metrics[0]!.value,'30000');assert.equal(r.calendar!.conditionalFreeMinor,null);
 assert.ok(r.assumptions.some(x=>x.includes('не один ли это платёж')));
 const distinct=result({...base,entries:[entry('rent','mandatory','100','2026-12-05'),entry('other rent','discretionary','100','2026-12-06')]});
 assert.equal(distinct.calendar!.conditionalFreeMinor,'20000');
});
