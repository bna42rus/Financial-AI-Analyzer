/** Explicit liquidity scenario, never an inferred bank balance or payment order. */
import {assertClosedSchema} from './closed-schema.ts';
import {dateFact} from '../../finance-core/src/model.ts';
import type {ScenarioResult} from './scenario-calculators.ts';
const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const en=(values:readonly string[])=>({type:'string',enum:values});
const amount={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
export const cashflowCalendarSchema=closed({
 kind:en(['cashflow_calendar']),initialRubles:amount,asOf:date,through:date,reserveRubles:amount,planCoverage:en(['declared_complete','partial']),
 entries:{type:'array',maxItems:120,items:closed({label:{type:'string',minLength:1,maxLength:80},kind:en(['income','mandatory','discretionary','savings']),certainty:en(['confirmed','conditional']),amountRubles:amount,firstDate:date,repeat:en(['once','days','months']),interval:{type:'integer',minimum:1,maximum:366},endDate:date,dayRule:en(['anchor','end_of_month'])},['label','kind','certainty','amountRubles','firstDate','repeat'])}
});
export type CalendarEntry={label:string;kind:'income'|'mandatory'|'discretionary'|'savings';certainty:'confirmed'|'conditional';amountRubles:string;firstDate:string;repeat:'once'|'days'|'months';interval?:number;endDate?:string;dayRule?:'anchor'|'end_of_month'};
export type CashflowCalendarInput={kind:'cashflow_calendar';initialRubles:string;asOf:string;through:string;reserveRubles:string;planCoverage:'declared_complete'|'partial';entries:CalendarEntry[]};
export type CashflowCalendarRow={date:string;confirmedIncomeMinor:string;conditionalIncomeMinor:string;mandatoryMinor:string;discretionaryMinor:string;savingsMinor:string;closingMinor:string;conservativeClosingMinor:string;minimumIntradayMinor:string;conservativeMinimumIntradayMinor:string};
export type CashflowCalendarDetails={version:'cashflow-calendar/1';rows:CashflowCalendarRow[];firstShortageDate:string|null;firstReserveBreachDate:string|null;conservativeFirstShortageDate:string|null;conservativeFirstReserveBreachDate:string|null;conditionalFreeMinor:string|null;expandedEntries:number};
const fail=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};
const dayMs=86400000;
function index(s:string){dateFact({precision:'day',date:s});const n=Date.parse(s+'T00:00:00Z')/dayMs;if(!Number.isSafeInteger(n))return fail();return n;}
const iso=(n:number)=>new Date(n*dayMs).toISOString().slice(0,10);
const min=(a:bigint,b:bigint)=>a<b?a:b;
const max=(a:bigint,b:bigint)=>a>b?a:b;
const folded=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
function recurringDay(first:string,offset:number,rule:'anchor'|'end_of_month'){
 const d=new Date(first+'T00:00:00Z'),anchor=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+offset+1,0);
 if(rule==='anchor')d.setUTCDate(Math.min(anchor,d.getUTCDate()));
 if(d.getUTCFullYear()>9999)return null;
 return d.toISOString().slice(0,10);
}
type ExpandedDay={confirmed:bigint;conditional:bigint;mandatory:bigint;discretionary:bigint;savings:bigint};
const empty=():ExpandedDay=>({confirmed:0n,conditional:0n,mandatory:0n,discretionary:0n,savings:0n});
function expand(input:CashflowCalendarInput,money:(v:string)=>string){
 const a=index(input.asOf),b=index(input.through);
 if(b<a||b-a+1>1096)return fail();
 const initial=BigInt(money(input.initialRubles)),reserve=BigInt(money(input.reserveRubles));
 const days=new Map<string,ExpandedDay>(),seen=new Set<string>();
 let expanded=0;
 for(const entry of input.entries){
  const first=index(entry.firstDate),amount=BigInt(money(entry.amountRubles)),label=folded(entry.label);
  if(!label||/[^\p{L}\p{N}\p{P}\p{S} ]/u.test(entry.label)||amount<=0n||first<a||first>b)return fail();
  let end=first;
  if(entry.repeat==='once'){
   if(entry.interval!==undefined||entry.endDate!==undefined||entry.dayRule!==undefined)return fail();
  }else{
   if(entry.interval===undefined||entry.endDate===undefined)return fail();
   end=index(entry.endDate);if(end<first||end>b)return fail();
   if(entry.repeat==='months'){
    if(entry.interval>120||entry.dayRule===undefined)return fail();
    if(entry.dayRule==='end_of_month'&&recurringDay(entry.firstDate,0,'end_of_month')!==entry.firstDate)return fail();
   }else if(entry.dayRule!==undefined)return fail();
  }
  for(let n=0;;n++){
   if(entry.repeat==='days'&&first+n*entry.interval!>end)break;
   const date=entry.repeat==='months'?recurringDay(entry.firstDate,n*entry.interval!,entry.dayRule!):
    entry.repeat==='days'?iso(first+n*entry.interval!):entry.firstDate;
   if(!date||index(date)>end)break;
   const key=JSON.stringify([label,entry.kind==='income'?'income':'outflow',date]);
   if(seen.has(key)||++expanded>4000)return fail();seen.add(key);
   const v=days.get(date)??empty();
   if(entry.kind==='income')v[entry.certainty==='confirmed'?'confirmed':'conditional']+=amount;
   else v[entry.kind]+=amount;
   days.set(date,v);
   if(entry.repeat==='once')break;
  }
 }
 return {initial,reserve,days,expanded};
}
export function parseCashflowCalendar(raw:unknown,money:(v:string)=>string):CashflowCalendarInput{
 try{assertClosedSchema(raw,cashflowCalendarSchema);}catch{return fail();}
 const input=structuredClone(raw) as CashflowCalendarInput;
 expand(input,money);
 return input;
}
export function calculateCashflowCalendar(input:CashflowCalendarInput,money:(v:string)=>string):ScenarioResult{
 const {initial,reserve,days,expanded}=expand(input,money);
 let balance=initial,conservative=initial,lowest=initial,stressLowest=initial,endOfDayLowest=initial;
 let firstShortageDate:string|null=null,firstReserveBreachDate:string|null=initial<reserve?input.asOf:null,
  conservativeFirstShortageDate:string|null=null,conservativeFirstReserveBreachDate:string|null=initial<reserve?input.asOf:null;
 let confirmed=0n,conditional=0n,mandatory=0n,discretionary=0n,savings=0n;
 const rows:CashflowCalendarRow[]=[],result:ScenarioResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Календарь денежных потоков и защищённого резерва',metrics:[],rows:[],days:[],assumptions:[]};
 const metric=(label:string,value:bigint,unit:'money'|'count'='money')=>result.metrics.push({label,value:String(value),unit});
 const dates=[...new Set([input.asOf,...days.keys(),input.through])].sort();
 for(const date of dates){
  const v=days.get(date)??empty(),out=v.mandatory+v.discretionary+v.savings;
  const intraday=balance-out,stressIntraday=conservative-out;
  balance=intraday+v.confirmed+v.conditional;conservative=stressIntraday+v.confirmed;
  lowest=min(lowest,intraday);stressLowest=min(stressLowest,stressIntraday);endOfDayLowest=min(endOfDayLowest,balance);
  if(intraday<0n&&firstShortageDate===null)firstShortageDate=date;
  if(stressIntraday<0n&&conservativeFirstShortageDate===null)conservativeFirstShortageDate=date;
  if(intraday<reserve&&firstReserveBreachDate===null)firstReserveBreachDate=date;
  if(stressIntraday<reserve&&conservativeFirstReserveBreachDate===null)conservativeFirstReserveBreachDate=date;
  confirmed+=v.confirmed;conditional+=v.conditional;mandatory+=v.mandatory;discretionary+=v.discretionary;savings+=v.savings;
  result.days!.push({date,amountMinor:String(v.confirmed+v.conditional-out),closingMinor:String(balance)});
  rows.push({date,confirmedIncomeMinor:String(v.confirmed),conditionalIncomeMinor:String(v.conditional),mandatoryMinor:String(v.mandatory),discretionaryMinor:String(v.discretionary),savingsMinor:String(v.savings),closingMinor:String(balance),conservativeClosingMinor:String(conservative),minimumIntradayMinor:String(intraday),conservativeMinimumIntradayMinor:String(stressIntraday)});
 }
 const free=input.planCoverage==='declared_complete'?max(0n,stressLowest-reserve):null;
 metric('Остаток к концу срока (все заданные доходы)',balance);
 metric('Минимальный остаток при списаниях до поступлений',lowest);
 metric('Дополнительные средства для сохранения резерва без условных доходов',max(0n,reserve-stressLowest));
 metric('Итог без условных доходов',conservative);
 metric('Минимум без условных доходов при списаниях до поступлений',stressLowest);
 metric('Заданный защищённый резерв',reserve);
 metric('Подтверждённые пользователем поступления',confirmed);
 metric('Условные поступления',conditional);
 metric('Заданные обязательные расходы',mandatory);
 metric('Заданные необязательные расходы',discretionary);
 metric('Вывод средств в накопления',savings);
 metric('Минимальный остаток на конец дня (все заданные доходы)',endOfDayLowest);
 metric('Развёрнутых событий',BigInt(expanded),'count');
 if(free!==null)metric('Условно можно изъять в начале плана без нарушения резерва',free);
 result.calendar={version:'cashflow-calendar/1',rows,firstShortageDate,firstReserveBreachDate,conservativeFirstShortageDate,conservativeFirstReserveBreachDate,conditionalFreeMinor:free===null?null:String(free),expandedEntries:expanded};
 result.assumptions=[
  'Начальная сумма — явно заданные ликвидные средства до событий первой даты, не вычисленный банковский остаток. Даты включены с обеих сторон. Накопления — отдельный отток, не повторные потребительские расходы.',
  'Подтверждённость — заявленное пользователем условие, не проверка договора или гарантированная выплата. Базовый сценарий включает все указанные поступления. Консервативный исключает все условные поступления, но сохраняет все указанные оттоки.',
  'Внутри дня списания условно происходят раньше поступлений: положительный остаток вечером не исключает кассового разрыва утром. Периодические даты определяются от первого события, конец повторения включительно; выходные и переносы не предполагаются. Дата на 29–31 число при коротком месяце ограничивается его последним днём; далее восстанавливается исходный день.',
  firstShortageDate?'Первый возможный кассовый разрыв базового сценария: '+firstShortageDate+'.':'Базовый сценарий не показывает кассового разрыва.',
  conservativeFirstShortageDate?'Первый возможный кассовый разрыв без условных доходов: '+conservativeFirstShortageDate+'.':'Консервативный сценарий не показывает кассового разрыва.',
  conservativeFirstReserveBreachDate?'Первое нарушение защищённого резерва без условных доходов: '+conservativeFirstReserveBreachDate+'.':'В консервативном сценарии заданный резерв не нарушается.',
  free===null?'Полнота плана не заявлена. Свободные средства не рассчитаны; неизвестные платежи не подменены нулём.':'Условное изъятие рассчитывается только в начале заданного плана при его заявленной полноте. Это не подтверждённая сумма на банковском счёте и не рекомендация совершить платёж. Неучтённые обязательства меняют результат.'
 ];
 return result;
}
