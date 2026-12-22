import {maxStatementCoverageDays} from '../../../packages/finance-core/src/statement-coverage.ts';

const dayMs=86_400_000;
function civilDay(s:unknown):s is string{
 return typeof s==='string'&&s.length===10&&/^\d{4}-\d{2}-\d{2}$/u.test(s)&&s>='0001-01-01'&&
  Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s;
}

/** One bounded inclusive archive selector. Calendar shape does NOT establish
 * that either owner/account actually has reconciled statements for it. */
export function expenseEntityWindowKind(from:unknown,through:unknown):'calendar_month'|'bounded_range'|null{
 if(!civilDay(from)||!civilDay(through))return null;
 const n=(Date.parse(through)-Date.parse(from))/dayMs+1;
 if(!Number.isInteger(n)||n<1||n>maxStatementCoverageDays)return null;
 const next=new Date(Date.parse(from));next.setUTCMonth(next.getUTCMonth()+1);
 return from.endsWith('-01')&&Date.parse(through)+dayMs===+next?'calendar_month':'bounded_range';
}
export function expenseEntityWindowFromPeriod(period:{start:string;end:string}){
 if(!civilDay(period.start)||!civilDay(period.end)||period.start>=period.end)return null;
 const through=new Date(Date.parse(period.end)-dayMs).toISOString().slice(0,10);
 return expenseEntityWindowKind(period.start,through)?{from:period.start,through}:null;
}
export function expenseEntityCalendarMonth(period:{start:string;end:string}){
 const w=expenseEntityWindowFromPeriod(period);
 return !!w&&expenseEntityWindowKind(w.from,w.through)==='calendar_month';
}
