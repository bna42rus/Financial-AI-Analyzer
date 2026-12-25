import {parseMoneyLiteral,parseMoneyRange} from '../money-literals.ts';

// A proposed sign is *not* finance evidence. Its operator and exact original
// operand must both agree with an independently delimited source predicate.
// For example >=1000.01 is never treated as a quoted >1000, even though their
// cent-level membership can coincide. A naked model number is not an operator.
type Kind='gt'|'gte'|'lt'|'lte'|'eq'|'range';
type Meaning={kind:Kind;low:string;high?:string};
const ops:Record<string,Kind>={
 '>':'gt','больше':'gt','более':'gt','свыше':'gt','дороже':'gt','выше':'gt','крупнее':'gt',
 '<':'lt','меньше':'lt','менее':'lt','дешевле':'lt','ниже':'lt','мельче':'lt',
 '>=':'gte','≥':'gte','от':'gte','не менее':'gte','не меньше':'gte','не ниже':'gte','не дешевле':'gte','как минимум':'gte','больше или равно':'gte',
 '<=':'lte','≤':'lte','не выше':'lte','не более':'lte','не больше':'lte','не дороже':'lte','как максимум':'lte','меньше или равно':'lte',
 '=':'eq','==':'eq','ровно':'eq','равно':'eq',
};
const forms=Object.keys(ops).sort((a,b)=>b.length-a.length).join('|');
const single=new RegExp('^(строго )?('+forms+')\\s*([+]?\\d.*)$','u');
export function amountMeaning(expression:string,requireUnit=false):Meaning|null{
 if(expression.length>160)return null;
 const s=expression.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim().replace(/[.?]$/u,'');
 if(requireUnit&&!/(?:₽|руб(?:ль|ля|лей)?|коп(?:еек|ейк[а-я]*)?|(?<!\p{L})р)\.?($|\s)/u.test(s))return null;
 try{
  const inclusive=s.endsWith(' включительно'),bare=inclusive?s.slice(0,-' включительно'.length):s;
  const pair=/^(?:(?:от|с) )?(.+) (?:до|по) (.+)$/u.exec(bare)??/^(.+?)\s*\.\.\s*(.+)$/u.exec(bare);
  if(pair){const a=parseMoneyRange(pair[1],pair[2]);return BigInt(a.from)>=0n&&BigInt(a.from)<=BigInt(a.through)?{kind:'range',low:a.from,high:a.through}:null;}
  const end=inclusive&&/^до (.+)$/u.exec(bare);
  if(end){const low=parseMoneyLiteral(end[1]);return BigInt(low)>=0n?{kind:'lte',low}:null;}
  const m=single.exec(bare);if(!m)return null;
  const kind=ops[m[2]!]!;
  if(m[1]&&!['gt','lt'].includes(kind)||inclusive&&['gt','lt'].includes(kind))return null;
  const low=parseMoneyLiteral(m[3]);return BigInt(low)>=0n?{kind,low}:null;
 }catch{return null;}
}
export function equivalentAmountBound(proposed:string,source:string){
 const a=amountMeaning(proposed),b=amountMeaning(source,true);
 return !!a&&!!b&&a.kind===b.kind&&a.low===b.low&&a.high===b.high;
}
