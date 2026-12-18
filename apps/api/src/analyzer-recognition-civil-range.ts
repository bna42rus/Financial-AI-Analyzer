import { dateFact } from '../../../packages/finance-core/src/model.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';

type Evidence = RecognitionExtractionSource['evidence'];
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

/** Two day-of-month endpoints with an explicitly stated ending month/year.
 * A left endpoint may omit month only when the right endpoint supplies its
 * unique month in this same interval. Never assume a cross-year roll-over.
 * This only returns candidates; the caller must consume the remainder and
 * perform chronology, UTC/local-midnight, scope and maximum-span checks. */
export function recognitionCivilRangeCandidates(evidence: Evidence,budget: RecognitionWorkBudget,begin: number,end: number) {
  const {text}=evidence;
  if (begin<0||end>text.length||begin>=end||evidence.syntax.length||evidence.incomplete.length) return [];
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
  const start=skip();
  if(!keyword(['со','с']))return [];
  const left=integer(/^(?:0?[1-9]|[12][0-9]|3[01])$/u);
  if(left===null)return [];
  const leftMonth=month(), join=keyword(['по','до']);
  if(!join)return [];
  const right=integer(/^(?:0?[1-9]|[12][0-9]|3[01])$/u);
  const rightMonth=month(), year=integer(/^[0-9]{4}$/u);
  if(right===null||!rightMonth||!year)return [];
  // try optional year noun; failed optional scans may consume whitespace only.
  const afterYear=at;
  const noun=tag('unit',(key,surface)=>key==='year'&&yearNames.has(surface));
  if(!noun)at=afterYear;
  const rightEdge=at;
  const inclusion=tag('marker',key=>key==='inclusive'||key==='exclusive');
  if(!inclusion)at=rightEdge;
  if(join==='до'&&!inclusion||join==='по'&&inclusion?.key==='exclusive')return [];
  const iso=(m:number,d:number)=>String(year).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  const from=iso(months.get(leftMonth?.key??rightMonth.key)!,left), to=iso(months.get(rightMonth.key)!,right);
  try{
    dateFact({precision:'day',date:from});dateFact({precision:'day',date:to});
    if(to<from)return [];
    const through=inclusion?.key==='exclusive'?to:new Date(Date.parse(to)+dayMs).toISOString().slice(0,10);
    if(through<=from)return [];
    dateFact({precision:'day',date:through});
    return [{start,end:at,period:{start:from,end:through}}];
  }catch{return [];}
}
