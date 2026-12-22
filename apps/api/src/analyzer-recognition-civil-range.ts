import { dateFact } from '../../../packages/finance-core/src/model.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';

type Evidence = RecognitionExtractionSource['evidence'];
type Span = Readonly<{start:number;end:number}>;
const months = new Map([
  'january','february','march','april','may','june','july','august','september','october','november','december',
].map((m,i)=>['calendar.month.'+m,i+1]));
// Only unambiguously genitive civil-date names, no implicit duration meaning.
const calendarMonths = new Set([
  'января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря',
]);
const yearNames = new Set(['года','год','г.']);
const horizontal = /[ \t\u00a0\u202f]/u, word = /[\p{L}\p{M}\p{N}_]/u;
const normalize = (text: string) => text.toLocaleLowerCase('ru-RU').replaceAll('ё','е');
const dayMs=86_400_000;

/** One explicit civil date, or two day-of-month endpoints with an explicitly
 * stated ending month/year.
 * A left endpoint may omit month only when the right endpoint supplies its
 * unique month in this same interval. Never assume a cross-year roll-over.
 * This only returns candidates; the caller must consume the remainder and
 * perform chronology, UTC/local-midnight, scope and maximum-span checks. */
function candidates(evidence: Evidence,budget: RecognitionWorkBudget,begin: number,end: number,options?:{allowBareDay:boolean;detachedQuotes?:readonly Span[]}) {
  const {text}=evidence;
  const detached=options?.detachedQuotes??[];
  if(begin<0||end>text.length||begin>=end||evidence.incomplete.length||evidence.syntax.length!==detached.length||
     evidence.syntax.some((token,i)=>token.kind!=='quote'||token.start!==detached[i]?.start||token.end!==detached[i]?.end||
      token.start<end&&token.end>begin))return [];
  let at=begin;
  function skip(){while(at<end&&horizontal.test(text[at]!)){budget.tick();at++;}return at;}
  function keyword(options: readonly string[]){
    const start=skip();
    for(const option of options){
      budget.tick();
      const last=start+option.length;
      if(last<=end&&normalize(text.slice(start,last))===option&&!word.test(text[last]??'')){
        at=last;return option;
      }
    }
    return null;
  }
  function tag(kind:string,allowed:(key:string,surface:string)=>boolean){
    const start=skip();
    for(const row of evidence.lexical){
      budget.tick();
      if(row.start!==start||row.end>end||row.kind!==kind||row.quoted||
          !allowed(row.key,normalize(text.slice(row.start,row.end)))) continue;
      at=row.end;return row;
    }
    return null;
  }
  function integer(regex:RegExp){
    const start=skip();
    for(const n of evidence.numbers){
      budget.tick();
      if(n.start!==start||n.end>end||n.quoted||n.wordNumberSpan||!regex.test(n.raw)||
          n.alternatives.length!==1||n.alternatives[0]?.kind!=='decimal')continue;
      at=n.end;return Number(n.raw);
    }
    return null;
  }
  function month(){return tag('enum',(key,surface)=>months.has(key)&&calendarMonths.has(surface));}
  const dayNumber=/^(?:0?[1-9]|[12][0-9]|3[01])$/u,yearNumber=/^[0-9]{4}$/u;
  const iso=(y:number,m:number,d:number)=>String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  function readYearLabel(){
    const afterYear=at;
    if(!tag('unit',(key,surface)=>key==='year'&&yearNames.has(surface)))at=afterYear;
  }
  const start=skip(),dayPrefix=options&&keyword(['за','в']);
  if(dayPrefix||!keyword(['со','с'])){
    if(!dayPrefix&&!options?.allowBareDay)return [];
    const day=integer(dayNumber);
    if(day===null||!horizontal.test(text[at]??''))return [];
    const named=month();
    if(!named||!horizontal.test(text[at]??''))return [];
    const year=integer(yearNumber);
    if(!year)return [];
    readYearLabel();
    const from=iso(year,months.get(named.key)!,day);
    try{
      dateFact({precision:'day',date:from});
      const through=new Date(Date.parse(from)+dayMs).toISOString().slice(0,10);
      dateFact({precision:'day',date:through});
      return [{start,end:at,period:{start:from,end:through}}];
    }catch{return [];}
  }
  const left=integer(dayNumber);
  if(left===null)return [];
  const leftMonth=month(), join=keyword(['по','до']);
  if(!join)return [];
  const right=integer(dayNumber);
  const rightMonth=month(), year=integer(yearNumber);
  if(right===null||!rightMonth||!year)return [];
  readYearLabel();
  const rightEdge=at;
  const inclusion=tag('marker',key=>key==='inclusive'||key==='exclusive');
  if(!inclusion)at=rightEdge;
  if(join==='до'&&!inclusion||join==='по'&&inclusion?.key==='exclusive')return [];
  const from=iso(year,months.get(leftMonth?.key??rightMonth.key)!,left), to=iso(year,months.get(rightMonth.key)!,right);
  try{
    dateFact({precision:'day',date:from});dateFact({precision:'day',date:to});
    if(to<from)return [];
    const through=inclusion?.key==='exclusive'?to:new Date(Date.parse(to)+dayMs).toISOString().slice(0,10);
    if(through<=from)return [];
    dateFact({precision:'day',date:through});
    return [{start,end:at,period:{start:from,end:through}}];
  }catch{return [];}
}

/** Range-only service for the authenticated recurring-history extractor. */
export function recognitionCivilRangeCandidates(evidence:Evidence,budget:RecognitionWorkBudget,begin:number,end:number){
  return candidates(evidence,budget,begin,end);
}

/** An explicit standalone date may include «за» or «в». Only the enclosing
 * comparison-period parser may supply the meaning for a bare date. */
export function recognitionExplicitCivilCandidates(evidence:Evidence,budget:RecognitionWorkBudget,begin:number,end:number,allowBareDay=false,
 detachedQuotes?:readonly Span[]){
  return candidates(evidence,budget,begin,end,{allowBareDay,detachedQuotes});
}

/** A fully stated day in one physical field. No relative clock, timezone,
 * range endpoint, current year or default can supply a scenario boundary. */
export function recognitionExplicitDayAt(evidence:Evidence,budget:RecognitionWorkBudget,{start,end}:Span):string|null{
  if(start<0||end>evidence.text.length||end<=start||evidence.incomplete.length||evidence.syntax.some(x=>x.start<end&&x.end>start))return null;
  budget.tick(end-start);
  const raw=evidence.text.slice(start,end);
  if(/^\d{4}-\d{2}-\d{2}$/u.test(raw)&&!raw.startsWith('0000-')){
    try{dateFact({precision:'day',date:raw});return raw;}catch{return null;}
  }
  if(!/^\d{1,2}[ \t\u00a0\u202f]+[а-я]+[ \t\u00a0\u202f]+\d{4}(?:[ \t\u00a0\u202f]+(?:года|год|г\.))?$/u.test(normalize(raw)))return null;
  const rows=recognitionExplicitCivilCandidates(evidence,budget,start,end,true);
  return rows.length===1&&rows[0]!.start===start&&rows[0]!.end===end?rows[0]!.period.start:null;
}
