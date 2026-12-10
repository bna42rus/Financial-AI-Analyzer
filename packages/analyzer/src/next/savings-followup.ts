import {foldSource} from './source-literals.ts';
import {fullCalendarMonths} from '../../../finance-core/src/monthly-flow-evidence.ts';
export type SavingsFollowup={kind:'explain'|'compare';category?:string};
export function savingsFollowup(question:string):SavingsFollowup|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const explain=/^(?:почему (?:ты )?выбрал (?:эту статью|эту категорию) для сокращения|почему (?:ты )?выбрал категорию "([^"\r\n]{1,160})" для сокращения|объясни основание экономии по категории "([^"\r\n]{1,160})")$/u.exec(q);
 if(explain)return {kind:'explain',...((explain[1]??explain[2])?{category:explain[1]??explain[2]}:{})};
 const compare=/^(?:проверь,? сработал ли (?:прошлый|предыдущий) план экономии через месяц|сравни фактическую экономию с прошлым планом через месяц|проверь экономию по категории "([^"\r\n]{1,160})" через месяц)(?: по категории "([^"\r\n]{1,160})")?$/u.exec(q);
 if(compare&&!(compare[1]&&compare[2]))return {kind:'compare',...((compare[1]??compare[2])?{category:compare[1]??compare[2]}:{})};
 return null;
}
export function nextComparableSavingsMonth(from:string|undefined,through:string|undefined,asOf:string){
 if(!from||!through||fullCalendarMonths({from,through})!==1)return null;
 const start=new Date(from+'T00:00:00Z');start.setUTCMonth(start.getUTCMonth()+1,1);
 const end=new Date(start);end.setUTCMonth(end.getUTCMonth()+1,0);
 const range={from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};
 return {...range,complete:range.through<asOf};
}
