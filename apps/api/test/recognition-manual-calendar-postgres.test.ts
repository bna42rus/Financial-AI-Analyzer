import assert from 'node:assert/strict';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {calendarHead,incoming,manualCalendar,outgoing} from './recognition-manual-calendar-examples.ts';

type View={firstShortageDate:string|null;conservativeFirstReserveBreachDate:string|null;conditionalFreeMinor:string|null;expandedEntries:number};
const calendar=(b:Record<string,unknown>)=>{const a=b.answer as {text:string;calculation:{calendar:View}};assert.match(a.text,/По введённому плану/u);return a.calculation.calendar;};
const full=(b:Record<string,unknown>)=>{const c=calendar(b);assert.deepEqual([c.firstShortageDate,c.conservativeFirstReserveBreachDate,c.conditionalFreeMinor,c.expandedEntries],['2027-01-31','2027-01-31','0',4]);};
const partial=(b:Record<string,unknown>)=>assert.equal(calendar(b).conditionalFreeMinor,null);
const duplicate=calendarHead+'; '+incoming+'; '+incoming.replace('«Перевод»','«Второй»');
const days=calendarHead+'; '+incoming.replace('повтор: разово','повтор: по дням | интервал: 2 дня | последняя дата: 2027-02-05');
registerStockFinancialScenarios('manual plan dates, coverage, certainty and recurrence do not read accounts or place payments',[
 [manualCalendar,'cashflow_calendar','ending','50000',full],
 [manualCalendar.replace('полный заявленный план','частичный план'),'cashflow_calendar','shortfall','60000',partial],
 [calendarHead+'; события: нет','cashflow_calendar','ending','100000',b=>assert.equal(calendar(b).conditionalFreeMinor,'90000')],
 [duplicate,'cashflow_calendar','ending','280000',partial],
 [days,'cashflow_calendar','ending','370000',b=>assert.equal(calendar(b).expandedEntries,3)],
],[
 manualCalendar.replace('2027-02-28','2027-02-29'),manualCalendar.replace('2027-01-31','2027-01-30'),
 manualCalendar.replace('1 месяц','1 день'),days.replace('2 дня','2 месяца'),
 manualCalendar.replace('сумма: 1200 рублей','сумма: 1200 рублей в месяц'),manualCalendar.replace('1200 рублей','0 рублей'),
 manualCalendar.replace('повтор: по месяцам | интервал: 1 месяц','повтор: однократно | интервал: 1 месяц'),
 calendarHead,calendarHead+'; события: нет; '+incoming,manualCalendar.replace('полный заявленный план','не знаю'),
 manualCalendar+'; проведи эти платежи по моему счету',manualCalendar+'; получи фактический остаток',
 calendarHead+'; '+outgoing.replace(' | правило даты: в последний день месяца',''),days.replace('2027-02-05','2027-04-05'),
 calendarHead+'; событие «Без параметров»: тип: поступление',
],39766);
