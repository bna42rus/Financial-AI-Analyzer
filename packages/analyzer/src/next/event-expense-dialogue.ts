import {foldSource} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import type {PurchaseAnalyticsRequest} from './purchase-analytics.ts';
export type EventExpenseDraft={generation:string;accessRevision:string;globalRevision:number;eventDate?:string;days?:number};
type Fields=Pick<EventExpenseDraft,'eventDate'|'days'>;
type Resolution={kind:'waiting';fields:Fields;text:string}|{kind:'ready';request:PurchaseAnalyticsRequest};
/** The date belongs to the user-provided event, never an inferred bank
 * transaction. Date of the event belongs to the "after" interval. */
const shift=(date:string,n:number)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function eventExpenseWindow(eventDate:string,days:number,asOf:string):PurchaseAnalyticsRequest|null{
 if(!Number.isSafeInteger(days)||days<1||days>366||!isExactPeriodLiteral(eventDate,asOf))return null;
 try{
  const parsed=periodExpression(eventDate,eventDate,asOf);
  if(parsed.from!==eventDate||parsed.through!==eventDate)return null;
  const before={from:shift(eventDate,-days),through:shift(eventDate,-1)},after={from:eventDate,through:shift(eventDate,days-1)};
  if(after.through>asOf||!isExactPeriodLiteral(before.from,asOf))return null;
  return {kind:'purchase_analysis',analysis:'expense_period_change',before,after,eventDate};
 }catch{return null;}
}
export function eventExpenseDialogue(question:string,asOf:string,prior?:Fields):Resolution|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').replace(/^(?:а |теперь )+/u,'').trim();
 const initial=/^(?:сравни|сопоставь|покажи) (?:мои )?(?:расходы|траты) (?:за время )?до и после (?:смены работы|переезда|увольнения|события|свадьбы|покупки машины|"[^"]{1,100}")(?:[,:]?\s+(.+))?$/u.exec(q);
 const counted=/^(?:сравни|сопоставь|покажи) (?:мои )?(?:расходы|траты) за (две недели|одну неделю|\d{1,2} недель|\d{1,3} дней) до (?:переезда|смены работы|увольнения|свадьбы|события) и после (?:него|нее)(?:[,:]?\s+(.+))?$/u.exec(q);
 if(!initial&&!counted&&!prior)return null;
 const tail=counted?(counted[2]??''):initial?(initial[1]??''):q,fields:Fields=counted?{days:counted[1]==='две недели'?14:counted[1]==='одну неделю'?7:Number(counted[1]!.split(' ')[0])*(counted[1]!.endsWith('недель')?7:1)}:initial?{}:{...(prior?.eventDate?{eventDate:prior.eventDate}:{}),...(prior?.days?{days:prior.days}:{})};
 const clauses=tail?tail.split(/;\s*|,\s*|\s+и\s+(?=по \d|дата |событие )/u):[];
 let seenDate=false,seenDays=!!counted;
 for(const clause of clauses){
  const count=/^(?:по )?(\d{1,3}) (?:день|дню|дня|дней)(?: (?:с каждой стороны|до и после))?$/u.exec(clause);
  if(count){if(seenDays)return null;seenDays=true;fields.days=Number(count[1]);continue;}
  const date=clause.replace(/^(?:дата(?: события| смены работы)?[: ]+|событие (?:было |произошло )?|это было |от )/u,'');
  if(!/^\d{4}-\d{2}-\d{2}$|^\d{1,2} \p{L}+ \d{4}(?: года)?$/u.test(date))return null;
  if(seenDate)return null;seenDate=true;
  if(!isExactPeriodLiteral(date,asOf))return {kind:'waiting',fields,text:'Укажите действительную дату события, например 2026-11-01. Прежние подтверждённые условия сохранены.'};
  const p=periodExpression(date,date,asOf);
  if(!p.from||p.from!==p.through)return null;
  fields.eventDate=p.from;
 }
 if(fields.days!==undefined&&(fields.days<1||fields.days>366)){delete fields.days;return {kind:'waiting',fields,text:'Укажите от 1 до 366 календарных дней с каждой стороны события.'};}
 if(!fields.eventDate)return {kind:'waiting',fields,text:'Укажите точную дату события'+(fields.days?' (интервалы по '+fields.days+' дней сохранены)':' и сколько календарных дней сравнить до и после него')+'. Дату не определяю по банковским операциям.'};
 if(!fields.days)return {kind:'waiting',fields,text:'Дата события: '+fields.eventDate+'. Сколько календарных дней сравнить с каждой стороны? День события войдёт в период «после».'};
 const request=eventExpenseWindow(fields.eventDate,fields.days,asOf);
 if(!request)return {kind:'waiting',fields,text:'С такими условиями один из интервалов не завершён или выходит за допустимые даты. Уточните дату события или длительность.'};
 return {kind:'ready',request};
}
