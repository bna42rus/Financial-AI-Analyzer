import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateFinancial,parseCalculatorInput} from '../src/calculators.ts';
import type {CashflowCalendarInput,CalendarEntry} from '../src/cashflow-calendar.ts';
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
