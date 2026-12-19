import {dateFact} from '../../finance-core/src/model.ts';
import {parseOperationsFilter} from '../../finance-core/src/operations.ts';

/** Closed civil calendar bounds. The caller supplies its authorized local
 * day, not the current process or database clock. Only a sole rolling
 * reference may choose the last occurrence of a month without a year. */
export function civilDayWindow(localDay:string,first:number,last:number,month:number,year?:number){
 const anchor=dateFact({precision:'day',date:localDay});
 if(anchor.precision!=='day')throw new TypeError('TASK_PERIOD_DAY_RANGE_DATE');
 const actualYear=year??(Number(localDay.slice(0,4))-Number(month>Number(localDay.slice(5,7))));
 if(!Number.isInteger(actualYear)||actualYear<1||actualYear>9999||
    !Number.isInteger(month)||month<1||month>12||!Number.isInteger(first)||!Number.isInteger(last)||
    first<1||last>31||last<first)throw new TypeError('TASK_PERIOD_DAY_RANGE_DATE');
 const prefix=String(actualYear).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-';
 try{return parseOperationsFilter({from:prefix+String(first).padStart(2,'0'),through:prefix+String(last).padStart(2,'0')});}
 catch(error){if(error instanceof TypeError)throw new TypeError('TASK_PERIOD_DAY_RANGE_DATE');throw error;}
}

// Russian civil intervals whose second endpoint supplies the same month.
// Match their whole exposed span once, including invalid shape, so that no
// caller can promote an interior month name to a whole-month period.
const space='[ \\t\\u00a0\\u202f]';
const digit='[0-9]+(?:[.,][0-9]+)?';
const dash='[-‐‑‒–—−/]';
const re=new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}_.,/\x2d–—−])(?:(?<prefix>в том же году|за|в|со|с)`+space+`+)?`+
 `(?<left>${digit})?${space}*`+String.raw`(?<join>по(?![\p{L}\p{N}_])|до(?![\p{L}\p{N}_])|`+
 `${dash}(?:${space}*${dash}){0,5})${space}*(?<right>${digit})?${space}+`+
 String.raw`(?<month>[\p{L}\p{M}]+)`+
 `(?:(?:${space}*(?:,|[-–—])${space}*|${space}+)(?<year>[0-9]+)(?:${space}+`+
 String.raw`(?:года?|г\.)(?![\p{L}\p{N}_]))?|`+
 `${space}*`+String.raw`\(`+`${space}*(?<parenthesizedYear>[0-9]+)${space}*`+String.raw`\)|`+
 `${space}+`+String.raw`(?<yearRel>того же года|[\p{L}\p{M}]+ (?:года|году))(?![\p{L}\p{N}_]))?`+
 `(?:${space}+`+String.raw`(?<inclusion>не включительно|включительно|исключительно|не включая)(?![\p{L}\p{N}_]))?`,'giu');
export type CivilDayWindowSurface=Readonly<{start:number;end:number;first:number;last:number;month:number;year?:number;
 yearRel?:string;prefixContext:boolean;valid:boolean}>;
const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
export function civilDayWindowSurfaces(original:string):CivilDayWindowSurface[]{
 if(!original||original.length>2000)return [];
 const masked=original.replace(/«[^»\n]*»|["“][^"”\n]*["”]|'[^'\n]*'/gu,span=>' '.repeat(span.length));
 return [...masked.matchAll(re)].flatMap(m=>{
  if(!m.groups)return [];
  const month=months.indexOf(m.groups.month!.toLocaleLowerCase('ru-RU'))+1;if(!month)return [];
  const {left,right,join,yearRel,inclusion,prefix}=m.groups;
  const year=m.groups.year??m.groups.parenthesizedYear;
  const point=join!.toLocaleLowerCase('ru-RU'),inclusionWord=inclusion?.toLocaleLowerCase('ru-RU');
  // «по 8 апреля» also occurs as the tail of a cross-month interval.
  if(!left&&['до','по'].includes(point)&&!(/^(?:с|со)$/iu.test(prefix??'')&&right))return [];
  const start=m.index!+m[0].length-m[0].trimStart().length,end=m.index!+m[0].length;
  const valid=masked.slice(start,end)===original.slice(start,end)&&!!left&&!!right&&/^[0-9]{1,2}$/u.test(left)&&
   /^[0-9]{1,2}$/u.test(right)&&(!year||year.length===4)&&
   (['по','-','‐','‑','–','—'].includes(point)&&(!inclusion||inclusionWord==='включительно')||
    point==='до'&&inclusionWord==='включительно');
  const prefixContext=/^в том же году\s/iu.test(masked.slice(start,end));
  return [{start,end,first:Number(left),last:Number(right),month,valid,prefixContext,
   ...(year?{year:Number(year)}:{}),...(yearRel?{yearRel:yearRel.toLocaleLowerCase('ru-RU')}:{})}];
 });
}
