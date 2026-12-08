/** Explicit liquidity scenario, never an inferred bank balance or payment order. */
import {assertClosedSchema} from './closed-schema.ts';
import {dateFact} from '../../finance-core/src/model.ts';
import type {ScenarioResult} from './scenario-calculators.ts';
const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const en=(values:readonly string[])=>({type:'string',enum:values});
const amount={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const kinds=['income','mandatory','discretionary','savings'] as const;
const certainties=['confirmed','conditional'] as const;
const amendmentSchema=closed({op:en(['cancel','change','add']),label:{type:'string',minLength:1,maxLength:80},kind:en(kinds),from:date,through:date,date,amountRubles:amount,remainingPercent:amount,certainty:en(certainties)},['op','label','kind']);
export const calendarScheduleFacts=['payment_schedule','contribution_schedule','deposit_maturity'] as const;
// Historical inventory is immutable for receipt fingerprints.
export const runtimeCalendarScheduleFacts=[...calendarScheduleFacts,'deposit_opening'] as const;
export type CalendarScheduleFact=typeof runtimeCalendarScheduleFacts[number];
const calendarEntriesSchema={type:'array',maxItems:120,items:closed({label:{type:'string',minLength:1,maxLength:80},kind:en(['income','mandatory','discretionary','savings']),certainty:en(['confirmed','conditional']),amountRubles:amount,firstDate:date,repeat:en(['once','days','months']),interval:{type:'integer',minimum:1,maximum:366},endDate:date,dayRule:en(['anchor','end_of_month'])},['label','kind','certainty','amountRubles','firstDate','repeat'])};
const scheduleAnchorSchema=closed({step:{type:'string',pattern:'^[a-z][a-z0-9_]{0,31}$'},fact:en(calendarScheduleFacts),label:{type:'string',minLength:1,maxLength:80},firstDate:date,dayRule:en(['anchor','end_of_month'])},['step','fact','label','firstDate','dayRule']);
const fundedMaturitySchema=closed({...scheduleAnchorSchema.properties,fact:en(['deposit_maturity']),funding:en(['already_funded','new_opening'])},[...scheduleAnchorSchema.required,'funding']);
const nonMaturityAnchorSchema=closed({...scheduleAnchorSchema.properties,fact:en(['payment_schedule','contribution_schedule','deposit_opening'])});
export const calendarFundingAnchorsSchema={type:'array',minItems:1,maxItems:12,items:{anyOf:[nonMaturityAnchorSchema,fundedMaturitySchema]}};
export type CalendarScheduleAnchor={step:string;fact:CalendarScheduleFact;label:string;firstDate:string;dayRule:'anchor'|'end_of_month';funding?:'already_funded'|'new_opening'};
export const registrySelectionSchema=closed({scope:en(['all','include','exclude']),names:{type:'array',maxItems:120,items:{type:'string',minLength:1,maxLength:80}},settlementMode:en(['planned','actual'])});
export type RegistrySelection={scope:'all'|'include'|'exclude';names:string[];settlementMode:'planned'|'actual'};
export const cashflowCalendarSchema=closed({
 kind:en(['cashflow_calendar']),initialRubles:amount,asOf:date,through:date,reserveRubles:amount,planCoverage:en(['declared_complete','partial']),
 entries:calendarEntriesSchema,
 // Draft-only source mapping; resolved by the graph before calculator execution.
 registrySelection:registrySelectionSchema,
 manualEntries:calendarEntriesSchema,scheduleAnchors:{type:'array',minItems:1,maxItems:12,items:scheduleAnchorSchema},
 amendments:{type:'array',minItems:1,maxItems:120,items:amendmentSchema}
},['kind','initialRubles','asOf','through','reserveRubles','planCoverage','entries']);
// Runtime accepts historical anchors as well as the new funding contract.
export const cashflowCalendarRuntimeSchema={...cashflowCalendarSchema,properties:{...cashflowCalendarSchema.properties,scheduleAnchors:{...calendarFundingAnchorsSchema,items:{anyOf:[scheduleAnchorSchema,...calendarFundingAnchorsSchema.items.anyOf]}}}};
export type CalendarEntry={label:string;kind:'income'|'mandatory'|'discretionary'|'savings';certainty:'confirmed'|'conditional';amountRubles:string;firstDate:string;repeat:'once'|'days'|'months';interval?:number;endDate?:string;dayRule?:'anchor'|'end_of_month'};
export type CalendarAmendment={op:'cancel'|'change'|'add';label:string;kind:CalendarEntry['kind'];from?:string;through?:string;date?:string;amountRubles?:string;remainingPercent?:string;certainty?:CalendarEntry['certainty']};
export type CashflowCalendarInput={kind:'cashflow_calendar';initialRubles:string;asOf:string;through:string;reserveRubles:string;planCoverage:'declared_complete'|'partial';entries:CalendarEntry[];amendments?:CalendarAmendment[];manualEntries?:CalendarEntry[];scheduleAnchors?:CalendarScheduleAnchor[];registrySelection?:RegistrySelection};
export type CashflowCalendarRow={date:string;confirmedIncomeMinor:string;conditionalIncomeMinor:string;mandatoryMinor:string;discretionaryMinor:string;savingsMinor:string;closingMinor:string;conservativeClosingMinor:string;minimumIntradayMinor:string;conservativeMinimumIntradayMinor:string};
export type CashflowCalendarDetails={version:'cashflow-calendar/1';rows:CashflowCalendarRow[];firstShortageDate:string|null;firstReserveBreachDate:string|null;conservativeFirstShortageDate:string|null;conservativeFirstReserveBreachDate:string|null;conditionalFreeMinor:string|null;expandedEntries:number;amendments?:{affectedEvents:number;addedEvents:number;cancelledEvents:number;baselineClosingMinor:string;baselineStressClosingMinor:string;baselineRequiredOpeningMinor:string;requiredOpeningMinor:string;closingDeltaMinor:string;stressClosingDeltaMinor:string;requiredOpeningDeltaMinor:string}};
const fail=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};
const dayMs=86400000;
function index(s:string){dateFact({precision:'day',date:s});const n=Date.parse(s+'T00:00:00Z')/dayMs;if(!Number.isSafeInteger(n))return fail();return n;}
const iso=(n:number)=>new Date(n*dayMs).toISOString().slice(0,10);
const min=(a:bigint,b:bigint)=>a<b?a:b;
const max=(a:bigint,b:bigint)=>a>b?a:b;
const folded=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
export function recurringDay(first:string,offset:number,rule:'anchor'|'end_of_month'){
 const d=new Date(first+'T00:00:00Z'),anchor=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+offset+1,0);
 if(rule==='anchor')d.setUTCDate(Math.min(anchor,d.getUTCDate()));
 if(d.getUTCFullYear()>9999)return null;
 return d.toISOString().slice(0,10);
}
type ExpandedDay={confirmed:bigint;conditional:bigint;mandatory:bigint;discretionary:bigint;savings:bigint};
const empty=():ExpandedDay=>({confirmed:0n,conditional:0n,mandatory:0n,discretionary:0n,savings:0n});
type Occurrence={label:string;kind:CalendarEntry['kind'];certainty:CalendarEntry['certainty'];date:string;amount:bigint};
const occurrenceKey=(e:Occurrence)=>JSON.stringify([folded(e.label),e.kind==='income'?'income':'outflow',e.date]);
function validLabel(label:string){return !!folded(label)&&!/[^ \p{L}\p{N}\p{P}\p{S}]/u.test(label);}
function aggregate(events:readonly Occurrence[]){
 const days=new Map<string,ExpandedDay>(),seen=new Set<string>();
 if(events.length>4000)return fail();
 for(const e of events){
  const key=occurrenceKey(e);if(seen.has(key))return fail();seen.add(key);
  const v=days.get(e.date)??empty();
  if(e.kind==='income')v[e.certainty==='confirmed'?'confirmed':'conditional']+=e.amount;
  else v[e.kind]+=e.amount;
  days.set(e.date,v);
 }
 return days;
}
function amend(original:Occurrence[],input:CashflowCalendarInput,money:(v:string)=>string){
 const a=index(input.asOf),b=index(input.through),updates=new Map<number,Occurrence|null>(),added:Occurrence[]=[];
 const inRange=(s:string)=>{const n=index(s);if(n<a||n>b)return fail();return n;};
 for(const m of input.amendments??[]){
  if(!validLabel(m.label))return fail();
  const amount=m.amountRubles===undefined?undefined:BigInt(money(m.amountRubles));
  if(amount!==undefined&&amount<=0n)return fail();
  if(m.op==='add'){
   if(m.from!==undefined||m.through!==undefined||m.remainingPercent!==undefined||m.date===undefined||amount===undefined||m.certainty===undefined)return fail();
   inRange(m.date);added.push({label:m.label,kind:m.kind,certainty:m.certainty,date:m.date,amount});continue;
  }
  if(m.from===undefined||m.through===undefined)return fail();
  const from=inRange(m.from),through=inRange(m.through);if(through<from)return fail();
  const selected=original.map((e,i)=>({e,i})).filter(({e})=>folded(e.label)===folded(m.label)&&e.kind===m.kind&&e.date>=m.from!&&e.date<=m.through!);
  if(!selected.length||selected.some(({i})=>updates.has(i)))return fail();
  if(m.op==='cancel'){
   if(m.date!==undefined||amount!==undefined||m.remainingPercent!==undefined||m.certainty!==undefined)return fail();
   for(const {i} of selected)updates.set(i,null);continue;
  }
  if(m.date===undefined&&amount===undefined&&m.remainingPercent===undefined&&m.certainty===undefined||amount!==undefined&&m.remainingPercent!==undefined)return fail();
  if(m.date!==undefined){inRange(m.date);if(selected.length!==1)return fail();}
  const remaining=m.remainingPercent===undefined?undefined:BigInt(money(m.remainingPercent));
  if(remaining!==undefined&&remaining>10000n)return fail();
  for(const {e,i} of selected){
   const nextAmount=amount??(remaining===undefined?e.amount:(e.amount*remaining+5000n)/10000n);
   updates.set(i,nextAmount===0n?null:{...e,date:m.date??e.date,amount:nextAmount,certainty:m.certainty??e.certainty});
  }
 }
 const events=original.flatMap((e,i)=>{const next=updates.has(i)?updates.get(i):e;return next?[next]:[];}).concat(added);
 return {events,affectedEvents:updates.size,addedEvents:added.length,cancelledEvents:[...updates.values()].filter(e=>e===null).length};
}
function expand(input:CashflowCalendarInput,money:(v:string)=>string){
 const a=index(input.asOf),b=index(input.through);
 if(b<a||b-a+1>1096)return fail();
 const initial=BigInt(money(input.initialRubles)),reserve=BigInt(money(input.reserveRubles));
 const original:Occurrence[]=[];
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
   if(original.length>=4000)return fail();original.push({label:entry.label,kind:entry.kind,certainty:entry.certainty,date,amount});
   if(entry.repeat==='once')break;
  }
 }
 const baseline=aggregate(original),changes=amend(original,input,money);
 return {initial,reserve,days:input.amendments?aggregate(changes.events):baseline,baseline,expanded:changes.events.length,changes};
}
export function parseCashflowCalendar(raw:unknown,money:(v:string)=>string):CashflowCalendarInput{
 try{assertClosedSchema(raw,cashflowCalendarSchema);}catch{return fail();}
 const input=structuredClone(raw) as CashflowCalendarInput;
 // A model cannot pass a draft-only mapping directly into the executor.
 if(input.scheduleAnchors!==undefined||input.manualEntries!==undefined||input.registrySelection!==undefined)return fail();
 expand(input,money);
 return input;
}
export function calculateCashflowCalendar(input:CashflowCalendarInput,money:(v:string)=>string):ScenarioResult{
 const {initial,reserve,days,expanded,baseline,changes}=expand(input,money);
 let balance=initial,conservative=initial,lowest=initial,stressLowest=initial,endOfDayLowest=initial;
 let firstShortageDate:string|null=null,firstReserveBreachDate:string|null=initial<reserve?input.asOf:null,
  conservativeFirstShortageDate:string|null=null,conservativeFirstReserveBreachDate:string|null=initial<reserve?input.asOf:null;
 let confirmed=0n,conditional=0n,mandatory=0n,discretionary=0n,savings=0n;
 const rows:CashflowCalendarRow[]=[],result:ScenarioResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Календарь денежных потоков и защищённого резерва',metrics:[],rows:[],days:[],assumptions:[]};
 const metric=(metricId:string|null,label:string,value:bigint,unit:'money'|'count'='money')=>result.metrics.push({...(metricId?{metricId}:{}),label,value:String(value),unit});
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
 // Different labels alone do not prove distinct obligations. Never silently
 // merge user events; withhold free funds when identity remains ambiguous.
 const sameMoney=new Map<string,number>();
 for(const e of changes.events){const key=JSON.stringify([e.date,e.kind==='income'?'income':'outflow',String(e.amount)]);sameMoney.set(key,(sameMoney.get(key)??0)+1);}
 const possibleDuplicateGroups=[...sameMoney.values()].filter(n=>n>1).length;
 const free=input.planCoverage==='declared_complete'&&!possibleDuplicateGroups?max(0n,stressLowest-reserve):null;
 metric("ending",'Остаток к концу срока (все заданные доходы)',balance);
 metric(null,'Минимальный остаток при списаниях до поступлений',lowest);
 metric("shortfall",'Дополнительные средства для сохранения резерва без условных доходов',max(0n,reserve-stressLowest));
 metric(null,'Итог без условных доходов',conservative);
 metric(null,'Минимум без условных доходов при списаниях до поступлений',stressLowest);
 metric("reserve",'Заданный защищённый резерв',reserve);
 metric(null,'Подтверждённые пользователем поступления',confirmed);
 metric(null,'Условные поступления',conditional);
 metric(null,'Заданные обязательные расходы',mandatory);
 metric(null,'Заданные необязательные расходы',discretionary);
 metric(null,'Вывод средств в накопления',savings);
 metric(null,'Минимальный остаток на конец дня (все заданные доходы)',endOfDayLowest);
 metric(null,'Развёрнутых событий',BigInt(expanded),'count');
 if(free!==null)metric(null,'Условно можно изъять в начале плана без нарушения резерва',free);
 result.calendar={version:'cashflow-calendar/1',rows,firstShortageDate,firstReserveBreachDate,conservativeFirstShortageDate,conservativeFirstReserveBreachDate,conditionalFreeMinor:free===null?null:String(free),expandedEntries:expanded};
 result.assumptions=[
  'Начальная сумма — явно заданные ликвидные средства до событий первой даты, не вычисленный банковский остаток. Даты включены с обеих сторон. Накопления — отдельный отток, не повторные потребительские расходы.',
  'Подтверждённость — заявленное пользователем условие, не проверка договора или гарантированная выплата. Базовый сценарий включает все указанные поступления. Консервативный исключает все условные поступления, но сохраняет все указанные оттоки.',
  'Внутри дня списания условно происходят раньше поступлений: положительный остаток вечером не исключает кассового разрыва утром. Периодические даты определяются от первого события, конец повторения включительно; выходные и переносы не предполагаются. Дата на 29–31 число при коротком месяце ограничивается его последним днём; далее восстанавливается исходный день.',
  firstShortageDate?'Первый возможный кассовый разрыв базового сценария: '+firstShortageDate+'.':'Базовый сценарий не показывает кассового разрыва.',
  conservativeFirstShortageDate?'Первый возможный кассовый разрыв без условных доходов: '+conservativeFirstShortageDate+'.':'Консервативный сценарий не показывает кассового разрыва.',
  conservativeFirstReserveBreachDate?'Первое нарушение защищённого резерва без условных доходов: '+conservativeFirstReserveBreachDate+'.':'В консервативном сценарии заданный резерв не нарушается.',
  ...(possibleDuplicateGroups?['В '+possibleDuplicateGroups+' группах событий совпадают дата, сумма и направление движения денег при разных названиях. Проверьте, не один ли это платёж. Все заданные события сохранены, автоматически не объединены; свободные средства до уточнения не рассчитаны.']:[]),
  free===null?(input.planCoverage==='partial'?'Полнота плана не заявлена. Свободные средства не рассчитаны; неизвестные платежи не подменены нулём.':'Свободные средства не рассчитаны из-за возможного повторного учёта событий.'):'Условное изъятие рассчитывается только в начале заданного плана при его заявленной полноте. Это не подтверждённая сумма на банковском счёте и не рекомендация совершить платёж. Неучтённые обязательства меняют результат.'
 ];
 if(input.amendments){
  let originalBalance=initial,originalStress=initial,originalMinimum=initial;
  for(const date of [...baseline.keys()].sort()){
   const v=baseline.get(date)!,out=v.mandatory+v.discretionary+v.savings;
   originalMinimum=min(originalMinimum,originalStress-out);
   originalBalance+=v.confirmed+v.conditional-out;originalStress+=v.confirmed-out;
  }
  const required=max(0n,initial+reserve-stressLowest),before=max(0n,initial+reserve-originalMinimum);
  result.calendar.amendments={affectedEvents:changes.affectedEvents,addedEvents:changes.addedEvents,cancelledEvents:changes.cancelledEvents,baselineClosingMinor:String(originalBalance),baselineStressClosingMinor:String(originalStress),baselineRequiredOpeningMinor:String(before),requiredOpeningMinor:String(required),closingDeltaMinor:String(balance-originalBalance),stressClosingDeltaMinor:String(conservative-originalStress),requiredOpeningDeltaMinor:String(required-before)};
  metric(null,'Исходный итог без изменений (все доходы)',originalBalance);
  metric(null,'Изменение итогового остатка',balance-originalBalance);
  metric(null,'Исходный итог без условных доходов',originalStress);
  metric(null,'Изменение итога без условных доходов',conservative-originalStress);
  metric(null,'Минимальная начальная сумма для резерва без условных доходов, исходный план',before);
  metric(null,'Минимальная начальная сумма для резерва без условных доходов, изменённый план',required);
  metric(null,'Изменение необходимой начальной суммы',required-before);
  result.assumptions.push('Изменения применены к исходным событиям одновременно. Перенос не изменяет остальные повторы, потеря дохода на 100% отменяет выбранные поступления. Сценарий не меняет реальные договоры и платежи. Минимальная начальная сумма рассчитана только для указанных потоков и резерва; при неполном плане это не полноценная финансовая подушка.');
 }
 return result;
}
