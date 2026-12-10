import {foldSource} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import {fullCalendarMonths} from '../../../finance-core/src/monthly-flow-evidence.ts';
export type MonthlyFinancialReport={kind:'month';from:string;through:string;observedThrough:string}|{kind:'clarify';reason:'period'|'future'};
/** One shared calendar month, not separate guessed periods per section. */
export function monthlyFinancialReport(question:string,date:string):MonthlyFinancialReport|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const a=/^(?:собери|составь|покажи|сделай) (?:один |единый |общий |сводный |комплексный )?отчет (.+?): (?:расходы|траты), бюджеты и (?:выплаты|платежи) по кредитам$/u.exec(q);
 const b=/^(?:собери|составь|покажи|сделай) (?:один |единый |общий |сводный |комплексный )?(?:месячный отчет по|отчет по) (?:расходам|тратам), бюджетам и (?:выплатам|платежам) по кредитам(?: (за .+|с .+))?$/u.exec(q);
 if(!a&&!b)return null;
 const period=a?.[1]??b?.[1]??'за месяц';
 if(period==='за месяц'||period==='за прошлый месяц'||period==='за предыдущий месяц'){
  const d=new Date(date+'T00:00:00Z');d.setUTCDate(0);const through=d.toISOString().slice(0,10);return {kind:'month',from:through.slice(0,7)+'-01',through,observedThrough:through};
 }
 try{
  if(!isExactPeriodLiteral(period,date))return {kind:'clarify',reason:'period'};
  const {from,through}=periodExpression(period,period,date);
  if(!from||!through||fullCalendarMonths({from,through})!==1)return {kind:'clarify',reason:'period'};
  return from>date?{kind:'clarify',reason:'future'}:{kind:'month',from,through,observedThrough:through<date?through:date};
 }catch{return {kind:'clarify',reason:'period'};}
}
