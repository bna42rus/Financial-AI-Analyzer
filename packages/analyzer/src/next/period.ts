/** Evidence-backed period formatting. A normalized value never supplies its
 * own evidence: the current question must independently resolve to that period.
 * This is a literal adapter, not an intent/relevance classifier. */
import {dateFact} from '../../../finance-core/src/model.ts';
import {parseOperationsFilter} from '../../../finance-core/src/operations.ts';
import type {OperationsFilter} from '../../../finance-core/src/operations.ts';
import {lastObservedMonthYear,civilDayWindow,civilDayWindowSurfaces,matchedCivilMonthPeriods} from '../civil-day-window.ts';
import type {CivilDayWindowSurface} from '../civil-day-window.ts';
import {periodLiteral} from '../task-literals.ts';
import {analyzerLexicon,resolveLexeme} from './lexicon.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
type Period=Pick<OperationsFilter,'from'|'through'>;
const same=(a:Period,b:Period)=>a.from===b.from&&a.through===b.through;
const monthAdjectives=['январский','февральский','мартовский','апрельский','майский','июньский',
 'июльский','августовский','сентябрьский','октябрьский','ноябрьский','декабрьский'];
export function matchedMonthPeriods(date:string){
 const matched=matchedCivilMonthPeriods(date);
 if(!matched)throw new TypeError('TASK_PERIOD_MATCHED_MONTH_DATE');
 return {current:matched.current,base:matched.base};
}
const partialMonth=/^(?:этот|текущий) неполный месяц$/u;
export function requestsMatchedMonths(question:string){
 return /(?:этот|текущий) неполный месяц.{0,55}так(?:им|ое) же (?:числ(?:ом|о)|количеств(?:ом|о)) дней (?:прошлого|предыдущего) месяца/iu.test(foldSource(question));
}
function fail(code:string):never{throw new TypeError(code);}
const sameYearForms=analyzerLexicon.find(e=>e.family==='year_reference'&&e.key==='same')!.forms.map(foldSource).sort((a,b)=>b.length-a.length);
function sameYearBody(value:string):string|null{
 for(const form of sameYearForms){
  if(value.endsWith(' '+form))return value.slice(0,-form.length-1);
  if(value.startsWith(form+' '))return value.slice(form.length+1).replace(/^[:,]\s*/u,'');
  if(value.startsWith(form+', ')||value.startsWith(form+': '))return value.slice(form.length+2);
 }
 return null;
}
/** A contextual year is a separate source from the current calendar year or
 * the UI's merged period. Only a selected, bounded one-year task supplies it. */
function qualifiedYear(value:string,date:string,reference:Period,strict:boolean):{text:string}|null{
 const inclusive=value.endsWith(' включительно');if(inclusive)value=value.slice(0,-13);
 const contextual=sameYearBody(value);
 let body=contextual??value,year:number|null=null,calendar=false;
 if(contextual===null){
  const match=/^(.+?) (?:в )?([\p{L}]+) (?:год|года|году)$/u.exec(value);
  if(match){const relation=resolveLexeme('time_relation',match[2]!);body=match[1]!;calendar=true;if(relation.status==='known')year=Number(date.slice(0,4))+(relation.key==='previous'?-1:relation.key==='next'?1:0);}
 }
 if(contextual===null&&!calendar)return null;
 const match=/^(?:(с \d{1,2} по \d{1,2}) )?([\p{L}]+)\.?(?: (\d{4}))?$/u.exec(body);
 if(!match)return null;
 const month=resolveLexeme('calendar_month',match[2]!,!strict);if(month.status!=='known')return null;
 if(contextual!==null){
  if(!reference.from||!reference.through)fail('TASK_PERIOD_YEAR_CONTEXT_REQUIRED');
  try{parseOperationsFilter(reference);}catch{fail('TASK_PERIOD_YEAR_CONTEXT_REQUIRED');}
  if(reference.from.slice(0,4)!==reference.through.slice(0,4))fail('TASK_PERIOD_YEAR_AMBIGUOUS');
  year=Number(reference.from.slice(0,4));
 }
 if(year===null)fail('TASK_PERIOD_YEAR_QUALIFIER_UNSUPPORTED');
 if(match[3]&&Number(match[3])!==year)fail('TASK_PERIOD_YEAR_CONFLICT');
 if(inclusive&&!match[1])fail('TASK_PERIOD_YEAR_VALUE_UNSUPPORTED');
 return {text:(match[1]?match[1]+' ':'')+month.canonical+' '+String(year).padStart(4,'0')+(inclusive?' включительно':'')};
}
function canonical(expression:string):Period|null{
 const month=/^(\d{4})-(\d{2})$/.exec(expression);
 if(month){
  const from=expression+'-01';dateFact({precision:'day',date:from});
  const end=new Date(from+'T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+1,0);
  return {from,through:end.toISOString().slice(0,10)};
 }
 if(/^\d{4}-\d{2}-\d{2}$/.test(expression))return parseOperationsFilter({from:expression,through:expression});
 const range=/^(?:(?:с|на\s+даты)\s+)?(\d{4}-\d{2}-\d{2})\s*(?:\/|по|до|—|–|-|\.\.)\s*(\d{4}-\d{2}-\d{2})(?:\s+включительно)?$/u.exec(expression);
 if(range)return parseOperationsFilter({from:range[1],through:range[2]});
 return null;
}
// Calendar seasons are whole calendar months, independent of the current
// day or inherited UI dates. Winter needs both years to disambiguate it.
const seasonStart:Record<string,string>={весна:'03',весну:'03',весной:'03',весны:'03',лето:'06',летом:'06',лета:'06',осень:'09',осенью:'09',осени:'09',зима:'12',зиму:'12',зимой:'12',зимы:'12'};
const seasonWords=Object.keys(seasonStart).join('|');
const hasSeasonWord=new RegExp('(?:^|[^\\p{L}])(?:'+seasonWords+')(?:$|[^\\p{L}])','u');
const seasonLiteral=new RegExp('^(?:с )?('+seasonWords+')(?: (\\d{4})(?:\\s*[-–—/]\\s*(\\d{4}))?(?: года| годов)?)?(?: (?:по|до) (?:конца )?феврал(?:ь|я)(?: (\\d{4})(?: года)?)?)?$','u');
function calendarSeason(value:string):Period|null{
 const match=seasonLiteral.exec(foldSource(value).replace(/^(?:за|в) /u,'').replace(/[.!?]+$/u,''));
 if(!match)return null;
 const [,name,year,yearPair,februaryYear]=match,start=seasonStart[name!]!;
 if(!year||start==='12'&&!yearPair&&!februaryYear)fail('TASK_PERIOD_SEASON_YEAR_REQUIRED');
 if(start!=='12'&&(yearPair||februaryYear||/феврал/u.test(value)))fail('TASK_PERIOD_SEASON_CONFLICT');
 const endYear=yearPair??februaryYear??year;
 if(Number(year)<1||Number(endYear)<1)fail('TASK_PERIOD_SEASON_CONFLICT');
 if(start==='12'&&(Number(endYear)!==Number(year)+1||februaryYear&&februaryYear!==endYear))
  fail('TASK_PERIOD_SEASON_CONFLICT');
 const last=start==='12'?'02':start==='03'?'05':start==='06'?'08':'11';
 return parseOperationsFilter({from:year+'-'+start+'-01',through:canonical(endYear+'-'+last)!.through});
}

/** Detect an explicit seasonal calendar requirement independently of a
 * candidate's optional period field. Keep complete source spans only. */
export function seasonSource(question:string){
 const source=foldSource(question);
 if(!hasSeasonWord.test(source))return [];
 // Quoted entity names such as «Лето» are catalogue values.
 const unquoted=source.replace(/"[^"]*"|'[^']*'/gu,span=>' '.repeat(span.length));
 const words=[...unquoted.matchAll(/[\p{L}\p{N}]+(?:[-–—/][\p{L}\p{N}]+)*|[-–—/]/gu)];
 const spans:{start:number;end:number;period?:Period;error?:string}[]=[];
 for(let i=0;i<words.length;i++){
  const first=words[i]!;
  if(!Object.hasOwn(seasonStart,first[0]))continue;
  for(let j=i;j<Math.min(words.length,i+7);j++){
   const last=words[j]!,start=first.index,end=last.index+last[0].length;
   try{const period=calendarSeason(source.slice(start,end));if(period)spans.push({start,end,period});}
   catch(error){if(error instanceof TypeError&&error.message.startsWith('TASK_PERIOD_SEASON_'))spans.push({start,end,error:error.message});}
  }
 }
 return spans.filter(s=>!spans.some(t=>t.start===s.start&&t.end>s.end)).filter(s=>
  !!s.period||source.slice(s.start,s.end).includes(' ')||
  /(?:^|\s)(?:за|с|в) $/u.test(source.slice(0,s.start))||
  ['зимой','весной','летом','осенью'].includes(source.slice(s.start,s.end)));
}
/** Paired calendar references licensed by a full period earlier in the
 * same question. Do not infer the year from an unrelated current filter. */
function pairedCalendarFacts(question:string){
 const source=foldSource(question);
 const sameSpan=/с (\d{1,2}) по (\d{1,2}) (\p{L}+) (\d{4})(?: года)?(?: включительно)? с (таким же (?:отрезком|периодом) (\p{L}+) того же года)/u.exec(source);
 if(sameSpan){
  const [,from,through,first,year,phrase,second]=sameSpan;
  const months=[first,second].map(name=>resolveLexeme('calendar_month',name!,false));
  if(months.some(month=>month.status!=='known'))return [];
  try{
   const firstMonth=months[0]!,secondMonth=months[1]!;
   if(firstMonth.status!=='known'||secondMonth.status!=='known'||firstMonth.key===secondMonth.key)return [];
   const range=`с ${from} по ${through} ${secondMonth.canonical} ${year}`;
   return [{source:phrase!,period:periodLiteral(range,range,year+'-01-01')}];
  }catch{return [];}
 }
 return [];
}
export function monthHalfPeriods(question:string):{first:Required<Period>;second:Required<Period>;boundary:string}|null{
 const match=/(?:первую и вторую половин(?:у|ы)|первой и второй половин(?:е|ы)) (\p{L}+) (\d{4})(?: года)?,? границ[уа] (?:поставь|проведи) на (\d{1,2})(?:-е|-ое)?/u.exec(foldSource(question));
 if(!match)return null;
 const month=resolveLexeme('calendar_month',match[1]!,false);if(month.status!=='known')return null;
 const quoted=month.canonical+' '+match[2];
 try{
  const {from,through}=periodLiteral(quoted,quoted,match[2]+'-01-01');
  const split=Number(match[3]);if(!from||!through||split<2||split>Number(through.slice(-2)))return null;
  const firstThrough=from.slice(0,8)+String(split-1).padStart(2,'0');
  const boundary=from.slice(0,8)+String(split).padStart(2,'0');
  return {first:{from,through:firstThrough},second:{from:boundary,through},boundary};
 }catch{return null;}
}
function resolveDayWindow(span:CivilDayWindowSurface,date:string,reference:Period):Period{
 if(!span.valid)fail('TASK_PERIOD_DAY_RANGE_UNSUPPORTED');
 const relation=span.yearRel??(span.prefixContext?'того же года':null);
 let year=span.year;
 if(relation){
  if(relation==='того же года'){
   if(!reference.from||!reference.through)fail('TASK_PERIOD_YEAR_CONTEXT_REQUIRED');
   try{parseOperationsFilter(reference);}catch{fail('TASK_PERIOD_YEAR_CONTEXT_REQUIRED');}
   if(reference.from.slice(0,4)!==reference.through.slice(0,4))fail('TASK_PERIOD_YEAR_AMBIGUOUS');
   const previous=Number(reference.from.slice(0,4));
   if(year!==undefined&&year!==previous)fail('TASK_PERIOD_YEAR_CONFLICT');
   year=previous;
  }else{
   const relative=resolveLexeme('time_relation',relation.split(' ')[0]!,false);
   if(relative.status!=='known')fail('TASK_PERIOD_YEAR_QUALIFIER_UNSUPPORTED');
   year=Number(date.slice(0,4))+(relative.key==='previous'?-1:relative.key==='next'?1:0);
  }
 }
 return civilDayWindow(date,span.first,span.last,span.month,year);
}
function literal(quote:string,date:string,previous:Period,allowBareTypos=true,reference:Period=previous,strict=false,
  civilAlreadyScanned=false):Period{
 if(!civilAlreadyScanned){
  const text=quote.trim().replace(/[.!?]$/u,'');
  const civilWindow=civilDayWindowSurfaces(text).find(span=>span.start===0&&span.end===text.length);
  if(civilWindow)return resolveDayWindow(civilWindow,date,reference);
 }
 const source=quote.normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/[(),]/gu,' ').replace(/\s+/gu,' ').trim();
 let normalized=source.replace(/^(?:за|в)\s+/u,'').replace(/[.?!]$/u,'').trim().replace(/^(\p{L}+)\s*[-–—]\s*(\d{4})$/u,'$1 $2')
  .replace(/^(январ|феврал|апрел|июн|июл|сентябр|октябр|ноябр|декабр)(?:[её]м|ю)(?=\s|$)/u,'$1ь')
  .replace(/^(март|август)(?:ом|у)(?=\s|$)/u,'$1').replace(/^ма(?:ем|ю)(?=\s|$)/u,'май');
 const season=calendarSeason(normalized);if(season)return season;
 const adjective=/^(\p{L}+ск)(?:их|ие|им|ими) (?:расход\p{L}*|трат\p{L}*|списан\p{L}*|операц\p{L}*|доход\p{L}*|исходящ(?:их|ие) перевод(?:ов|ы))(?: (?:на|по категории|в категории) [«"][^«»"]{1,160}[»"])? (?:за )?(\d{4})(?: год[ау]?| г\.?)?$/u.exec(normalized);
 const monthIndex=adjective?monthAdjectives.indexOf(adjective[1]+'ий'):-1;
 if(adjective&&monthIndex>=0)return canonical(adjective[2]+'-'+String(monthIndex+1).padStart(2,'0'))!;
 const dayList=/^(?:(?:на )?даты )?(\d{1,2}(?: \d{1,2})*) и (\d{1,2}) (\p{L}+) (\d{4})(?: года| г\.?)?(?: включительно)?$/u.exec(normalized);
 if(dayList){
  const month=resolveLexeme('calendar_month',dayList[3]!,false);
  const days=(dayList[1]+' '+dayList[2]).split(' ').map(Number);
  if(month.status!=='known'||days.some((day,i)=>i>0&&day!==days[i-1]!+1))fail('TASK_PERIOD_DAY_LIST_UNSUPPORTED');
  const range=`с ${days[0]} по ${days.at(-1)} ${month.canonical} ${dayList[4]}`;
  return periodLiteral(range,range,date);
 }
 const datedDay=/^(\d{1,2}) (\p{L}+) (\d{4})(?: года| г\.?)?$/u.exec(normalized);
 if(datedDay){
  const month=resolveLexeme('calendar_month',datedDay[2]!,false);
  if(month.status==='known'){
   const range=`с ${datedDay[1]} по ${datedDay[1]} ${month.canonical} ${datedDay[3]}`;
   return periodLiteral(range,range,date);
  }
 }
 if(partialMonth.test(normalized))return {from:date.slice(0,7)+'-01',through:date};
 if(/^(?:прошлый|предыдущий) год$/u.test(normalized)){
  const year=String(Number(date.slice(0,4))-1).padStart(4,'0');
  return parseOperationsFilter({from:year+'-01-01',through:year+'-12-31'});
 }
 const qualified=qualifiedYear(normalized,date,reference,strict);if(qualified)normalized=qualified.text;
 const month=/^([\p{L}]+)\.?(?:\s+(\d{4})(?: года| г\.?)?)?$/u.exec(normalized);
 if(month){const term=resolveLexeme('calendar_month',month[1]!,!strict&&(allowBareTypos||/^(?:за|в)\s/u.test(source)||!!month[2]));if(term.status==='known')normalized=term.canonical+(month[2]?' '+month[2]:'');}
 const range=/^(с \d{1,2} по \d{1,2} )([\p{L}]+)\.?( \d{4}(?: года)?(?: включительно)?)$/u.exec(normalized);
 if(range){const term=resolveLexeme('calendar_month',range[2]!,!strict);if(term.status==='known')normalized=range[1]+term.canonical+range[3];}
 const relative=/^([\p{L}]+) ([\p{L}]+)\.?$/u.exec(normalized);
 if(relative){const relation=resolveLexeme('time_relation',relative[1]!,!strict),unit=resolveLexeme('calendar_unit',relative[2]!,!strict);if(relation.status==='known'&&unit.status==='known'&&unit.key==='month'&&['previous','current'].includes(relation.key))normalized=(relation.key==='previous'?'предыдущий':'текущий')+' месяц';}
 let period:Period;
 try{period=canonical(normalized)??periodLiteral(normalized,normalized,date);}catch(error){if(qualified)fail('TASK_PERIOD_YEAR_VALUE_UNSUPPORTED');throw error;}
 if(/^\p{L}+$/u.test(normalized)&&period.from?.endsWith('-01')&&period.from!==period.through&&previous.from&&previous.through){
  if(previous.from.slice(0,4)!==previous.through.slice(0,4))fail('TASK_PERIOD_YEAR_AMBIGUOUS');
  return periodLiteral(normalized,normalized,previous.from.slice(0,4)+'-01-01');
 }
 return period;
}
export function isCompletePeriodLiteral(value:string,date:string,previous:Period={}):boolean{
 if(!value||value.length>2000)return false;try{literal(value,date,previous);return true;}catch{return false;}
}
export function isExactPeriodLiteral(value:string,date:string,previous:Period={}):boolean{
 if(!value||value.length>2000)return false;try{literal(value,date,previous,false,previous,true);return true;}catch{return false;}
}
export function periodFacts(question:string,date:string,previous:Period={},reference:Period=previous){
 if(!question||question.length>2000)fail('TASK_PERIOD_UNSUPPORTED');
 // Whole-token spans prevent YYYY-MM being treated as evidence inside a day.
 // Use the existing grammar and retain maximal spans so an explicit year or
 // larger range cannot disappear while matching a convenient smaller token.
 const tokens=[...question.matchAll(/[\p{L}\p{N}]+(?:[-./][\p{L}\p{N}]+)*|[—–]/gu)];
 const bareContext=/^(?:(?:а|теперь|тогда|покажи|выведи)\s+)*(?:(?:за|в)\s+)?[\p{L}]+\.?[?!]*$/iu.test(question.trim());
 const civilWindows=civilDayWindowSurfaces(question);
 const quotedWindows=[...question.matchAll(/«[^»\n]*»|["“][^"”\n]*["”]|'[^'\n]*'/gu)].flatMap(m=>
  civilDayWindowSurfaces(m[0].slice(1,-1)).length?[{start:m.index!,end:m.index!+m[0].length}]:[]);
 const reserved=[...civilWindows,...quotedWindows];
 const found:{start:number;end:number;period:Period}[]=civilWindows.map(span=>({...span,period:resolveDayWindow(span,date,reference)}));
 const blocked:{start:number;end:number}[]=[];
 for(let i=0;i<tokens.length;i++)for(let j=i;j<Math.min(tokens.length,i+8);j++){
  const start=tokens[i]!.index!,end=tokens[j]!.index!+tokens[j]![0].length;
  if(end-start>200)break;
  // A day window owns both endpoints, month and qualifier. Do not turn
  // an interior token into different evidence or expand via a second parse.
  if(reserved.some(span=>start<span.end&&end>span.start))continue;
  try{const period=literal(question.slice(start,end),date,previous,bareContext,reference,false,true);found.push({start,end,period});}catch(error){if(error instanceof TypeError&&/^TASK_PERIOD_(?:YEAR_|DAY_LIST_|SEASON_)/u.test(error.message))blocked.push({start,end});continue;}
  if(found.length>64)fail('TASK_PERIOD_EVIDENCE_AMBIGUOUS');
 }
 // An unresolved qualifier must not leave a smaller bare-month interpretation.
 for(const linked of pairedCalendarFacts(question)){
  const start=foldSource(question).indexOf(linked.source);
  // A separate reference can otherwise be mistaken for a full bare month.
  const source=question.match(/таким же (?:отрезком|периодом) \p{L}+ того же года/iu);
  if(start>=0&&source?.index!==undefined){
   found.push({start:source.index,end:source.index+source[0].length,period:linked.period});
   blocked.splice(0,blocked.length,...blocked.filter(span=>span.start<source.index!||span.end>source.index!+source[0].length));
  }
 }
 const proven=found.filter(a=>!blocked.some(b=>b.start<=a.start&&b.end>=a.end));
 const maximal=proven.filter(a=>!proven.some(b=>b!==a&&b.start<=a.start&&b.end>=a.end&&(b.start<a.start||b.end>a.end)));
 const inferred=civilWindows.some(s=>s.year===undefined&&!s.yearRel&&!s.prefixContext);
 if(inferred&&maximal.some(row=>!same(row.period,maximal[0]!.period)))fail('TASK_PERIOD_YEAR_AMBIGUOUS');
 return maximal.map(({start,end,period})=>({start,end,period,source:question.slice(start,end)}));
}
// Never attach a ledger year to an arbitrary user goal. We accept only a
// maximal standalone month span, not a month embedded in an explicit year,
// date interval, closing date, quoted name, or second independent calendar operand.
function loneMonth(source:string){
 const name=foldSource(source).replace(/^(?:в|за)\s+/u,'').replace(/\.$/u,'');
 const m=resolveLexeme('calendar_month',name,false);return m.status==='known'?m:null;
}
type PeriodFact=ReturnType<typeof periodFacts>[number];
function historicalBasis(question:string,date:string,previous:Period,reference:Period){
 const masks=[...question.matchAll(/«[^»\n]*»|"[^"\n]*"|“[^”\n]*”|'[^'\n]*'/gu)].map(m=>[m.index!,m.index!+m[0].length] as const);
 const covered=(p:PeriodFact)=>masks.some(([start,end])=>p.start>=start&&p.end<=end);
 const all=periodFacts(question,date,previous,reference).filter(p=>!covered(p));
 const bare=all.filter(p=>loneMonth(p.source));
 if(!bare.length)return {all};
 const pinned=previous.from&&previous.through&&previous.from.slice(0,4)===previous.through.slice(0,4);
 if(!pinned&&(all.length!==1||previous.from||previous.through))fail('TASK_PERIOD_YEAR_AMBIGUOUS');
 if(pinned)return {all}; // explicit active scope or already bound continuation
 const row=bare[0]!,m=Number(row.period.from!.slice(5,7));
 // Do not discard an unparsed adjacent year or relative-year qualification.
 const left=question.slice(0,row.start).match(/([\p{L}]+)\s*$/u)?.[1],right=question.slice(row.end).match(/^\s*([\p{L}]+)/u)?.[1];
 if([left,right].some(v=>v&&resolveLexeme('time_relation',v,false).status==='known'))fail('TASK_PERIOD_YEAR_AMBIGUOUS');
 const outside=(question.slice(0,row.start)+' '+question.slice(row.end)).replace(/«[^»]*»|"[^"]*"/gu,' ');
 if(/(?:^|[^\p{L}])(?:(?:в|к) \d{4}(?![\p{L}\d]|\s*(?:₽|руб|доллар|евро))|(?:за|до|после) \d{4} (?:году|год[ау]?)|(?:через|спустя|следующ\p{L}*|прошл\p{L}*|будущ\p{L}*|эт\p{L}*|предыдущ\p{L}*|текущ\p{L}*|того же) (?:год(?:а|у)?))(?![\p{L}\d])/iu.test(outside))fail('TASK_PERIOD_YEAR_AMBIGUOUS');
 const y=lastObservedMonthYear(date,m),period=canonical(String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0'))!;
 return {all:[{...row,period}],single:{source:row.source,period}};
}
export const historicalMonthLabel=(source:string,period:Period)=>loneMonth(source)&&period.from?source+' '+period.from.slice(0,4)+' года':source;
export function historicalReadPeriodFacts(question:string,date:string,previous:Period={},reference:Period=previous){
 return historicalBasis(question,date,previous,reference).all;
}
export function historicalReadPeriodExpression(expression:string,question:string,date:string,previous:Period={},reference:Period=previous):Period{
 const {single,all}=historicalBasis(question,date,previous,reference);
 if(!all.length&&periodFacts(question,date,previous,reference).length)fail('TASK_EVIDENCE_MISSING'); // only quoted entity labels supplied a month
 if(single){
  const c=canonical(expression.trim());if(c){if(!same(c,single.period))fail('TASK_PERIOD_EVIDENCE_MISMATCH');return c;}
  if(loneMonth(expression)?.key===loneMonth(single.source)?.key)return single.period;
 }
 return periodExpression(expression,question,date,previous,reference);
}
export function periodExpression(expression:string,question:string,date:string,previous:Period={},reference:Period=previous):Period{
 if(!question||question.length>2000||!expression||expression.length>2000)fail('TASK_PERIOD_UNSUPPORTED');
 let proposed:Period|null;
 try{proposed=canonical(expression.trim());}catch{fail('TASK_PERIOD_UNSUPPORTED');}
 const halves=monthHalfPeriods(question);
 if(halves){
  if(proposed&&(same(proposed,halves.first)||same(proposed,halves.second)))return proposed;
  const half=/^(?:за |в )?(перв\p{L}+|втор\p{L}+) половин\p{L}+ (\p{L}+) (\d{4})(?: года)?$/u.exec(foldSource(expression));
  const month=half?resolveLexeme('calendar_month',half[2]!,false):null;
  if(half&&month?.status==='known'){
   const match=periodLiteral(month.canonical+' '+half[3],month.canonical+' '+half[3],date);
   if(match.from===halves.first.from&&match.through===halves.second.through)return half[1]!.startsWith('перв')?halves.first:halves.second;
  }
 }
 if(!proposed){
  const quote=expression.replace(/[.?]$/u,'');
  const all=periodFacts(question,date,previous,reference);
  const quoted=all.filter(f=>sourceOccurrences(quote,f.source).length);
  if(/^\p{L}+ск(?:их|ие|им|ими)$/iu.test(quote)&&quoted.length===1)return quoted[0]!.period;
  const paired=pairedCalendarFacts(question).find(f=>foldSource(quote)===f.source);
  if(paired)return paired.period;
  let value:Period;
  try{value=literal(expression,date,previous,true,reference);}catch(error){
   // The planner may quote the middle of a complete calendar expression.
   // Restore its enclosing scope only when it is a single proven source span.
   if(error instanceof TypeError&&error.message==='TASK_PERIOD_UNSUPPORTED'&&quoted.length===1&&sourceOccurrences(quote,question).length===1&&
      /^\p{L}[\p{L}\p{N}\s-]+\s[\p{L}\p{N}]+$/u.test(quote))return quoted[0]!.period;
   throw error;
  }
  const facts=quoted.length?quoted:all;
  if(!quoted.length&&all.some(f=>!same(f.period,all[0]!.period)))fail('TASK_PERIOD_EVIDENCE_AMBIGUOUS');
  if(!facts.length)fail('TASK_EVIDENCE_MISSING');
  if(facts.some(f=>!same(value,f.period)))fail('TASK_PERIOD_EVIDENCE_MISMATCH');
  return value;
 }
 const maximal=periodFacts(question,date,previous,reference);
 if(!maximal.length)fail('TASK_EVIDENCE_MISSING');
 if(maximal.some(p=>!same(p.period,maximal[0]!.period)))fail('TASK_PERIOD_EVIDENCE_AMBIGUOUS');
 if(!same(proposed,maximal[0]!.period))fail('TASK_PERIOD_EVIDENCE_MISMATCH');
 return proposed;
}

/** A typed tool may own several non-overlapping date roles. Each quoted
 * period must match its own maximal source evidence, including ISO dates. */
export function quotedRolePeriod(quote:string,question:string,date:string,previous:Period={}):Period{
 if(!question.includes(quote)||!sourceOccurrences(quote,question).length)fail('TASK_EVIDENCE_MISSING');
 const matches=periodFacts(question,date,previous).filter(fact=>sourceOccurrences(quote,fact.source).length);
 if(!matches.length)return periodExpression(quote,question,date,previous);
 const value=periodExpression(quote,quote,date,previous);
 if(matches.some(fact=>!same(fact.period,value)))fail('TASK_PERIOD_EVIDENCE_MISMATCH');
 return value;
}
