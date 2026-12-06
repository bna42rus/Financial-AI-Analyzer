/** Explicit relative months only; never infer absolute calendar dates.
 * The entire clause is consumed, including the direction and percent unit. */
import {scalarValue} from './clarification-scalars.ts';
const ordinal=['первого','второго','третьего','четвертого','пятого','шестого','седьмого','восьмого','девятого','десятого','одиннадцатого','двенадцатого'];
const cardinal=['один','два','три','четыре','пять','шесть','семь','восемь','девять','десять','одиннадцать','двенадцать'];
const genitive=['одного','двух','трех','четырех','пяти','шести','семи','восьми','девяти','десяти','одиннадцати','двенадцати'];
function number(raw:string,kind:'ordinal'|'duration'){
 if(/^\d{1,3}$/u.test(raw))return Number(raw);
 const index=kind==='ordinal'?ordinal.indexOf(raw):Math.max(cardinal.indexOf(raw),genitive.indexOf(raw));
 return index<0?null:index+1;
}
function duration(raw:string){
 if(raw==='полгода'||raw==='пол года')return 6;
 if(raw==='год'||raw==='одного года'||raw==='первый год')return 12;
 if(raw==='месяц'||raw==='первый месяц')return 1;
 const m=/^(\d{1,3}|[\p{L}]+)\s+(месяц(?:а|ев)?|год(?:а)?|лет)$/u.exec(raw);
 if(!m)return null;
 const n=number(m[1]!,'duration');return n===null?null:n*(m[2]!.startsWith('месяц')?1:12);
}
export type DepositRateClause={kind:'initial';through:number;annualRatePercent:string}|{kind:'change';month:number;annualRatePercent:string};
export function depositRateClause(clause:string,calendarContext:boolean):DepositRateClause|null{
 const m=/^(.+?)\s*(?:(?:ставка(?: вклада)?|будет(?: ставка)?|составит)\s*|[—–:-]\s*)?(\d+(?:[.,]\d{1,2})?\s*%)(?:\s+годовых)?$/u.exec(clause);
 if(!m)return null;
 const prefix=m[1]!.trim(),rate=scalarValue('annualRatePercent',m[2]!,true);
 if(typeof rate!=='string')return null;
 const first=/^первые\s+(.+)$/u.exec(prefix);
 const firstDuration=first?duration(first[1]!):prefix==='первый год'?12:prefix==='первый месяц'?1:null;
 if(firstDuration!==null)return firstDuration>=1&&firstDuration<=600?{kind:'initial',through:firstDuration,annualRatePercent:rate}:null;
 const from=/^(?:ставка(?: вклада)? )?с (\d{1,3}|[\p{L}]+)(?:-го)?(?: (месяца|мес\.?))?$/u.exec(prefix);
 const after=/^(?:ставка(?: вклада)? )?(?:после|через) (.+)$/u.exec(prefix);
 let month:number|null=null;
 if(from&&(from[2]||calendarContext))month=number(from[1]!,'ordinal');
 else if(after){const n=duration(after[1]!);if(n!==null)month=n+1;}
 return month!==null&&month>=2&&month<=600?{kind:'change',month,annualRatePercent:rate}:null;
}
