/** Exact bounded Russian integer grammar for typed scalar replies.
 * No fuzzy correction of amounts or units. A token must be consumed once. */
const ones=new Map<string,number>([
 ['ноль',0],['нуль',0],['один',1],['одна',1],['одно',1],['два',2],['две',2],['три',3],['четыре',4],['пять',5],['шесть',6],['семь',7],['восемь',8],['девять',9],
 ['десять',10],['одиннадцать',11],['двенадцать',12],['тринадцать',13],['четырнадцать',14],['пятнадцать',15],['шестнадцать',16],['семнадцать',17],['восемнадцать',18],['девятнадцать',19]
]);
const tens=new Map<string,number>([['двадцать',20],['тридцать',30],['сорок',40],['пятьдесят',50],['шестьдесят',60],['семьдесят',70],['восемьдесят',80],['девяносто',90]]);
const hundreds=new Map<string,number>([['сто',100],['двести',200],['триста',300],['четыреста',400],['пятьсот',500],['шестьсот',600],['семьсот',700],['восемьсот',800],['девятьсот',900]]);
export function spokenInteger(raw:string):number|null{
 const words=raw.trim().split(/\s+/u);if(!words[0]||words.length>3)return null;
 let result=0;
 const hundred=hundreds.get(words[0]!);if(hundred!==undefined){result+=hundred;words.shift();}
 const ten=tens.get(words[0]!);if(ten!==undefined){result+=ten;words.shift();}
 if(words.length){const one=ones.get(words[0]!);if(one===undefined||one===0&&result!==0||ten!==undefined&&one>=10)return null;result+=one;words.shift();}
 return words.length?null:result;
}
export function spokenPercentLiteral(raw:string):string|null{
 const m=/^([\p{L} ]+) (?:процент(?:а|ов)?|%)\s*(?:годовых)?$/u.exec(raw);
 if(!m)return null;
 const n=spokenInteger(m[1]!);return n===null?null:String(n)+'%';
}
export function spokenDurationMonths(raw:string):number|null{
 if(raw==='год')return 12;
 if(raw==='месяц')return 1;
 if(raw==='полгода'||raw==='пол года')return 6;
 if(raw==='полтора года')return 18;
 const m=/^([\p{L} ]+) (месяц(?:а|ев)?|год(?:а)?|лет)$/u.exec(raw);
 if(!m)return null;
 const n=spokenInteger(m[1]!);
 return n===null?null:n*(m[2]!.startsWith('месяц')?1:12);
}
/** Only whole rubles are normalized here. Decimal/cents and numeric values
 * continue through the existing exact money parser, not a second formula. */
export function spokenMoneyLiteral(raw:string,explicit:boolean):string|null{
 const words=raw.trim().split(/\s+/u);if(!words[0]||words.length>14)return null;
 const unit=/^(?:рубль|рубля|рублей|руб\.?|р\.?|₽)$/u;
 const hasUnit=unit.test(words.at(-1)!);if(hasUnit)words.pop();
 if(!words.length)return null;
 let result=0n,lastScale=1_000_000_000_000n,start=0,hasScale=false;
 for(let i=0;i<words.length;i++){
  const w=words[i]!,scale=/^миллиард(?:а|ов)?$/u.test(w)?1_000_000_000n:/^миллион(?:а|ов)?$/u.test(w)?1_000_000n:/^тысяч(?:а|и)?$/u.test(w)?1000n:null;
  if(scale===null)continue;
  if(scale>=lastScale)return null;
  if(i===start&&(hasScale||!['миллиард','миллион','тысяча'].includes(w)))return null;
  const n=i===start?1:spokenInteger(words.slice(start,i).join(' '));
  if(n===null||n<=0)return null;
  result+=BigInt(n)*scale;lastScale=scale;start=i+1;hasScale=true;
 }
 if(start<words.length){const n=spokenInteger(words.slice(start).join(' '));if(n===null||n===0&&hasScale)return null;result+=BigInt(n);}
 if(!hasUnit&&!hasScale&&!explicit)return null;
 return result.toString()+' рублей';
}
