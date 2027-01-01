import {dateFact} from '../../finance-core/src/model.ts';
import {parseOperationsFilter} from '../../finance-core/src/operations.ts';
import {analyzerLexicon,resolveLexeme} from './next/lexicon.ts';

/** Latest occurrence of a month as of a specified local civil day, for
 * one historical read only. Not for goals, forecasts or comparisons. */
export function lastObservedMonthYear(localDay:string,month:number){
 dateFact({precision:'day',date:localDay});if(!Number.isInteger(month)||month<1||month>12)throw new TypeError('TASK_PERIOD_MONTH_INVALID');
 const y=Number(localDay.slice(0,4))-Number(month>Number(localDay.slice(5,7)));if(y<1)throw new TypeError('TASK_PERIOD_MONTH_INVALID');return y;
}
/** Closed civil calendar bounds. The caller supplies its authorized local
 * day, not the current process or database clock. Only a sole rolling
 * reference may choose the last occurrence of a month without a year. */
export function civilDayWindow(localDay:string,first:number,last:number,month:number,year?:number){
 const anchor=dateFact({precision:'day',date:localDay});
 if(anchor.precision!=='day')throw new TypeError('TASK_PERIOD_DAY_RANGE_DATE');
 const actualYear=year??lastObservedMonthYear(localDay,month);
 if(!Number.isInteger(actualYear)||actualYear<1||actualYear>9999||
    !Number.isInteger(month)||month<1||month>12||!Number.isInteger(first)||!Number.isInteger(last)||
    first<1||last>31||last<first)throw new TypeError('TASK_PERIOD_DAY_RANGE_DATE');
 const prefix=String(actualYear).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-';
 try{return parseOperationsFilter({from:prefix+String(first).padStart(2,'0'),through:prefix+String(last).padStart(2,'0')});}
 catch(error){if(error instanceof TypeError)throw new TypeError('TASK_PERIOD_DAY_RANGE_DATE');throw error;}
}

/** Half-open interval for the last N completed calendar months on the
 * caller's civil day. This is date arithmetic, not statement coverage. */
export function completedCivilMonthWindow(localDay:string,count:number){
 if(!/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(localDay)||
    !Number.isSafeInteger(count)||count<1||count>120)return null;
 try{dateFact({precision:'day',date:localDay});}catch(error){if(error instanceof TypeError)return null;throw error;}
 const end=localDay.slice(0,7)+'-01',start=new Date(end+'T00:00:00.000Z');
 start.setUTCMonth(start.getUTCMonth()-count);
 if(start.getUTCFullYear()<1)return null;
 return {start:start.toISOString().slice(0,10),end};
}

/** Equal calendar days at the start of this and the previous month, capped
 * once by the shorter available prefix. Civil ordinal arithmetic is independent
 * of the length of a real day; the caller separately verifies its time zone. */
export function matchedCivilMonthPeriods(localDay:string, policy:'inclusive'|'completed'='inclusive'){
 const previous=completedCivilMonthWindow(localDay,1);
 if(!previous)return null;
 const lastPrevious=new Date(Date.parse(previous.end)-86_400_000).getUTCDate();
 const days=Math.min(Number(localDay.slice(8,10))-Number(policy==='completed'),lastPrevious);
 if(days<1)return null;
 const ordinal=String(days).padStart(2,'0');
 return {days,current:{from:previous.end,through:localDay.slice(0,7)+'-'+ordinal},
   base:{from:previous.start,through:previous.start.slice(0,7)+'-'+ordinal}};
}

// Russian civil intervals whose second endpoint supplies the same month.
// Match their whole exposed span once, including invalid shape, so that no
// caller can promote an interior month name to a whole-month period.
const space='[ \\t\\u00a0\\u202f]';
const digit='[+−-]?[0-9]+(?:[.,][0-9]+)?';
const yearToken=String.raw`[0-9][\p{L}\p{M}\p{N}_]*`;
const dash='[-‐‑‒–—−/]';
const re=new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}_.,/\x2d–—−])(?:(?<prefix>в том же году|за|в|со|с)`+space+`+)?`+
 `(?<left>${digit})?${space}*`+String.raw`(?<join>по(?![\p{L}\p{N}_])|до(?![\p{L}\p{N}_])|`+
 `${dash}(?:${space}*${dash}){0,5})${space}*(?<right>${digit})?${space}+`+
 String.raw`(?<month>[\p{L}\p{M}]+)`+
 `(?:(?:${space}*(?<yearSeparator>[.,–—-])${space}*|${space}+)(?<year>${yearToken})(?:${space}+`+
 String.raw`(?:года?|г\.)(?![\p{L}\p{N}_]))?|`+
 `${space}*(?<parenthesizedStop>[.])?${space}*`+String.raw`\(`+`${space}*(?<parenthesizedYear>${yearToken})${space}*`+String.raw`\)|`+
 `${space}+`+String.raw`(?<yearRel>того же года|[\p{L}\p{M}]+ (?:года|году))(?![\p{L}\p{N}_]))?`+
 `(?:${space}+`+String.raw`(?<inclusion>не включительно|включительно|исключительно|не включая)(?![\p{L}\p{N}_]))?`,'giu');
export type CivilDayWindowSurface=Readonly<{start:number;end:number;first:number;last:number;month:number;year?:number;
 yearRel?:string;prefixContext:boolean;exactMonth:boolean;valid:boolean}>;
const monthKeys='january february march april may june july august september october november december'.split(' ');
const dottedMonthNames=new Set(analyzerLexicon.filter(entry=>entry.family==='calendar_month')
 .flatMap(entry=>entry.forms.filter(form=>form.endsWith('.')).map(form=>form.slice(0,-1))));
export function civilDayWindowSurfaces(original:string):CivilDayWindowSurface[]{
 if(!original||original.length>2000)return [];
 const masked=original.replace(/«[^»\n]*»|["“][^"”\n]*["”]|'[^'\n]*'/gu,span=>' '.repeat(span.length));
 return [...masked.matchAll(re)].flatMap(m=>{
  if(!m.groups)return [];
  const monthName=m.groups.month!;
  const exact=resolveLexeme('calendar_month',monthName,false);
  // A dictionary-shaped typo can suppress an unsafe fallback. Only the
  // support already present for exact-year «с N по M» can normalize it.
  const possible=exact.status==='known'?exact:resolveLexeme('calendar_month',monthName,true);
  const month=possible.status==='known'?monthKeys.indexOf(possible.key)+1:0;if(!month)return [];
  const {left,right,join,yearRel,inclusion,prefix}=m.groups;
  const year=m.groups.year??m.groups.parenthesizedYear;
  const point=join!.toLocaleLowerCase('ru-RU'),inclusionWord=inclusion?.toLocaleLowerCase('ru-RU');
  // «по 8 апреля» also occurs as the tail of a cross-month interval.
  if(!left&&['до','по'].includes(point)&&!(/^(?:с|со)$/iu.test(prefix??'')&&right))return [];
  const start=m.index!+m[0].length-m[0].trimStart().length,end=m.index!+m[0].length;
  const tail=masked.slice(end,end+64);
  const incompleteYear=/^[ \t\u00a0\u202f]*\([ \t\u00a0\u202f]*[+−-]?[0-9]/u.test(tail);
  const secondYear=!!year&&/^[ \t\u00a0\u202f,]+[0-9]{4}(?=[.!?,;:]|$|[ \t\u00a0\u202f]+г(?:ода)?(?:[.!?,;:]|$|\s))/u.test(tail);
  const exactMonth=exact.status==='known';
  const stops=m.groups.yearSeparator==='.'||m.groups.parenthesizedStop==='.';
  // A registered abbreviation owns its stop. A full month followed by
  // a stop and an unexplained year is ambiguous, not a basis to pick today.
  const allowedStop=!stops||dottedMonthNames.has(monthName.toLocaleLowerCase('ru-RU'));
  const legacySpelling=point==='по'&&year!==undefined&&/^(?:с|со)$/iu.test(prefix??'');
  const valid=(exactMonth||legacySpelling)&&allowedStop&&!incompleteYear&&!secondYear&&masked.slice(start,end)===original.slice(start,end)&&
   !!left&&!!right&&/^[0-9]{1,2}$/u.test(left)&&/^[0-9]{1,2}$/u.test(right)&&(!year||/^[0-9]{4}$/u.test(year))&&
   (['по','-','‐','‑','–','—'].includes(point)&&(!inclusion||inclusionWord==='включительно')||
    point==='до'&&inclusionWord==='включительно');
  const prefixContext=/^в том же году\s/iu.test(masked.slice(start,end));
  return [{start,end,first:Number(left),last:Number(right),month,valid,prefixContext,exactMonth,
   ...(year?{year:Number(year)}:{}),...(yearRel?{yearRel:yearRel.toLocaleLowerCase('ru-RU')}:{})}];
 });
}
