import {spokenInteger,spokenDurationMonths,spokenMoneyLiteral,spokenPercentLiteral} from '../next/spoken-numbers.ts';
import {percentageField,scalarUnit} from './operand-modes.ts';
/** Transport spelling is not financial meaning. Only fields with a registered
 * dimension are coerced. The closed native schema, provenance and authority
 * checks always see the normalized value. No field, unit or ref is guessed. */
import {assertClosedSchema} from '../closed-schema.ts';
type MapValue=Record<string,unknown>;
export type ParamShape={type?:string;enum?:unknown[];pattern?:string;properties?:Record<string,ParamShape>;items?:ParamShape;anyOf?:ParamShape[];minimum?:number;maximum?:number;maxLength?:number;maxItems?:number};
const record=(v:unknown):v is MapValue=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[null,Object.prototype].includes(Object.getPrototypeOf(v));
const key=(v:string)=>v.normalize('NFC').trim().toLowerCase().replace(/ё/gu,'е');
const safeKeys=(v:MapValue,names:string[])=>Object.keys(v).every(k=>names.includes(k));
export class FormatIssue extends Error{constructor(readonly path:string,readonly expected:string){super('AGENT_PARAMETER_FORMAT');}}
const fault=(path:string,want:string):never=>{throw new FormatIssue(path,want);};
type Dimension='rubles'|'percent'|'months'|'days'|'weeks'|'count';
export const parameterFormatHint='Schemas describe canonical args. Equivalent exact RUB, %, integer, boolean and civil date spellings are normalized by the server; citations and issued refs stay exact. Prefer the declared type and explicit units.';
/** The canonical shape is shown to the writer. This transport vocabulary is
 * emitted once (not copied into 393 fields) and tested against the decoder.
 * Do not confuse a rounding/domain check after decoding with JSON formatting. */
export const parameterFormats={
 RUB:{canonical:'1200.50',also:[1200.5,'1 200,50 ₽',{value:120050,unit:'kopecks'}]},
 percent:{canonical:'12.5',also:['12,5%',{value:0.125,unit:'ratio'}],note:'No implicit multiplication: 0.1 without ratio means 0.1 percentage points'},
 duration:{canonical:6,field:'months',also:['6 месяцев',{value:0.5,unit:'year'}]},
 boolean:{canonical:false,also:['нет','false',0]},
 civilDay:{canonical:'2026-10-01',also:['01.10.2026'],note:'no timezone shifting or guessing ambiguous slash dates'},
 period:{canonical:{literal:'октябрь 2026',quote:'за октябрь 2026'},also:['2026-10-01 — 2026-10-31',{from:'2026-10-01',through:'2026-10-31'}]},
 structure:'Lists stay lists, objects keep their declared keys. Enums: prefer published key. IDs/refs and verbatim quotes are not values to reformat. In a cited calculator slot put the canonical operand in value and original wording in quote.'
} as const;
const decimalType=(k:string):Dimension|undefined=>/Rubles$/u.test(k)?'rubles':percentageField(k)?'percent':undefined;
const integralType=(k:string):Dimension=>k==='weeks'?'weeks':scalarUnit(k,{type:'integer'})==='months'?'months':scalarUnit(k,{type:'integer'})==='days'?'days':'count';
const money=/^(?:₽|rub|руб\.?|рубл(?:ь|я|ей))$/u,kopeck=/^(?:коп\.?|копе(?:ек|йка|йки)|kopecks?)$/u,percentage=/^(?:%|percent|процент(?:а|ов)?)$/u;
const duration:(d:Dimension,u:string)=>bigint|undefined=(d,u)=>d==='months'?( /^(?:months?|мес\.?|месяц(?:а|ев)?)$/u.test(u)?1n:/^(?:years?|год(?:а)?|лет)$/u.test(u)?12n:/^(?:quarters?|квартал(?:а|ов)?)$/u.test(u)?3n:undefined):d==='days'?(/^(?:days?|день|дня|дней|дн\.?)$/u.test(u)?1n:/^(?:weeks?|недел(?:я|и|ь))$/u.test(u)?7n:undefined):d==='weeks'&&/^(?:weeks?|недел(?:я|и|ь))$/u.test(u)?1n:undefined;
const positiveUnits:Record<Dimension,string>={rubles:'RUB (or explicit kopecks)',percent:'percent points (or explicit ratio)',months:'whole months',days:'whole days',weeks:'whole weeks',count:'integer'};
/** Allows grouped spaces and unambiguous mixed decimal/thousands separators;
 * never guesses whether a lone comma with three trailing digits is thousands. */
function decimalText(v:unknown,path:string,d:Dimension):{raw:string;unit:string}{
 let unit='';if(record(v)&&safeKeys(v,['value','unit'])&&Object.hasOwn(v,'value')&&typeof v.unit==='string'){if(v.unit.length>32)return fault(path,positiveUnits[d]);unit=key(v.unit);v=v.value;if(!unit)return fault(path,positiveUnits[d]);}
 if(typeof v==='number'){if(!Number.isFinite(v)||Math.abs(v)>Number.MAX_SAFE_INTEGER/(d==='rubles'||d==='percent'?100:1))return fault(path,positiveUnits[d]);v=String(v);}
 if(typeof v!=='string'||v.length>65)return fault(path,positiveUnits[d]);
 const s=key(v).replace(/\u2212/gu,'-'),m=/^([+-]?(?:\d[\d., \u202f\u00a0]*|[.,]\d+))(?:\s*([\p{L}%₽.]+))?$/u.exec(s);if(!m||m[2]&&unit)return fault(path,positiveUnits[d]);
 let n=m[1]!.trim().replace(/[\u00a0\u202f]/gu,' ');unit=unit||m[2]||'';
 if(n.includes('.')&&n.includes(',')){
  const dot=n.lastIndexOf('.')>n.lastIndexOf(','),pat=dot?/^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/u:/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/u;
  if(!pat.test(n))return fault(path,positiveUnits[d]);n=n.replace(dot?/,/gu:/\./gu,'');
 }
 if(n.includes(' ')){if(!/^[+-]?\d{1,3}(?: \d{3})+(?:[.,]\d+)?$/u.test(n))return fault(path,positiveUnits[d]);n=n.replace(/ /gu,'');}
 if(!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/u.test(n))return fault(path,positiveUnits[d]);
 return {raw:n.replace(',','.').replace(/^\+/u,'').replace(/^(-?)\./u,'$10.'),unit};
}
export function quantity(value:unknown,d:Dimension,path:string):string|number{
 if(typeof value==='string'&&value.length<=65){const t=key(value);
  if(/^[\p{L} ]+$/u.test(t)){
   const a=d==='months'?spokenDurationMonths(t):d==='count'?spokenInteger(t):d==='rubles'?spokenMoneyLiteral(t,true):d==='percent'?spokenPercentLiteral(t):null;
   if(a!==null)value=a;
  }
  if(d==='rubles'){const scaled=/^([+−-]?\d[\d., \u202f\u00a0]*?)\s*(тыс\.?|тысяч(?:а|и)?|млн\.?|миллион(?:а|ов)?)\s*(?:₽|руб\.?|рубл(?:ь|я|ей))?$/u.exec(t);if(scaled)value={value:scaled[1],unit:scaled[2]!.startsWith('тыс')?'thousand_rub':'million_rub'};}
 }
 const {raw,unit}=decimalText(value,path,d),sign=raw.startsWith('-')?-1n:1n,[w,f='']=raw.replace(/^-/u,'').split('.');
 let mult=1n,div=1n;
 if(unit){if(d==='rubles'&&money.test(unit)||d==='percent'&&percentage.test(unit)){}else if(d==='rubles'&&kopeck.test(unit)){if(f)return fault(path,'integer kopecks');div=100n;}
 else if(d==='rubles'&&unit==='thousand_rub')mult=1000n;else if(d==='rubles'&&unit==='million_rub')mult=1000000n;
 else if(d==='percent'&&unit==='ratio')mult=100n;
 else if(d==='count'&&/^(?:count|шт\.?|единиц(?:а|ы)?)$/u.test(unit)){}
 else{const factor=duration(d,unit);if(!factor)return fault(path,positiveUnits[d]);mult=factor;}}
 const mon=d==='rubles'||d==='percent';if(f.length>(unit==='ratio'?4:mon?2:unit&&mult>1n?2:0))return fault(path,positiveUnits[d]);
 const denom=10n**BigInt(f.length)*div,n=sign*BigInt(w!+f)*mult*(mon?100n:1n);
 if(n%denom)return fault(path,positiveUnits[d]);const out=n/denom;
 if(!mon){if(out>BigInt(Number.MAX_SAFE_INTEGER)||out< -BigInt(Number.MAX_SAFE_INTEGER))return fault(path,positiveUnits[d]);return Number(out);}
 const a=out<0?-out:out,frac=(a%100n).toString().padStart(2,'0').replace(/0+$/u,'');return (out<0n?'-':'')+(a/100n).toString()+(frac?'.'+frac:'');
}
export function civilDay(v:unknown):string|undefined{
 if(typeof v!=='string')return;const s=v.trim(),iso=/^(\d{4})-(\d{2})-(\d{2})$/u.exec(s),ru=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/u.exec(s);
 if(!iso&&!ru)return;const r=iso?iso[0]!:ru![3]+'-'+ru![2]!.padStart(2,'0')+'-'+ru![1]!.padStart(2,'0');
 const n=Date.parse(r+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===r?r:undefined;
}
const bools:Readonly<Record<string,boolean>>=Object.freeze({true:true,false:false,да:true,нет:false,yes:true,no:false,'0':false,'1':true});
export function rangeKey(v:unknown):string|undefined{
 const ends=record(v)&&safeKeys(v,['from','through'])?[v.from,v.through]:typeof v==='string'?/^\s*(\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4})\s*(?:[/—–]|\.\.|\s-\s)\s*(\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4})\s*$/u.exec(v)?.slice(1):undefined;
 if(!ends)return;const from=civilDay(ends[0]),through=civilDay(ends[1]);return from&&through&&from<=through?from+'/'+through:undefined;
}
export const logicalValue=(v:unknown):unknown=>{if(typeof v==='boolean')return v;if(typeof v!=='string'&&v!==0&&v!==1)return;const n=key(String(v));return Object.hasOwn(bools,n)?bools[n]:undefined;};
const enumKey=(v:string)=>key(v).replace(/[ -]+/gu,'_');
const operators:Readonly<Record<string,string>>={gt:'>',gte:'≥',lt:'<',lte:'≤',eq:'='};
/** Canonicalize a typed threshold only if it still carries BOTH its operator
 * and its cited source. An exact-cent equivalence of result sets does not
 * turn >=1000.01 into >1000, and a missing operator never defaults to =. */
export function boundEncoding(v:unknown,path='args.amount'):{literal:string;quote:string}|undefined{
 if(!record(v)||!Object.hasOwn(v,'op'))return;
 if(!safeKeys(v,['op','value','through','unit','quote'])||typeof v.op!=='string'||typeof v.quote!=='string'||!v.quote.trim()||v.quote.length>300||!Object.hasOwn(v,'value')||
    (v.op==='range')!==Object.hasOwn(v,'through')||v.op!=='range'&&!Object.hasOwn(operators,v.op))return fault(path,'op, exact amount, original quote');
 const n=(x:unknown)=>String(quantity(Object.hasOwn(v,'unit')?{value:x,unit:v.unit}:x,'rubles',path));
 const lo=n(v.value);if(lo.startsWith('-'))return fault(path,'nonnegative amount');
 if(v.op==='range'){const hi=n(v.through);return {literal:'от '+lo+' ₽ до '+hi+' ₽',quote:v.quote};}
 return {literal:operators[v.op]+' '+lo+' ₽',quote:v.quote};
}
const symbolic=new Set('kind order view metric grouping payment rounding deductibleKind strategy exitKind intervalUnit dayRule instrument couponTreatment returnBasis residency mode agency planCoverage certainty repeat scope settlementMode interestTreatment closePolicy capitalizationType closeCapitalization dayBasis accrualRounding availabilityBasis formulaOperation formulaOutput op product topic currency topics[]'.split(' '));
const pay:Record<string,string>={аннуитетный:'annuity',аннуитет:'annuity',дифференцированный:'differentiated'};
export function finiteEnum(k:string,s:string,allowed:readonly unknown[]){if(!symbolic.has(k))return s;const n=enumKey(s),canonical=k==='payment'&&Object.hasOwn(pay,n)?pay[n]:n;const v=allowed.filter(x=>typeof x==='string'&&enumKey(x)===canonical);return v.length===1?v[0]:s;}
const passthrough=new Set(['quote','reportClause','ref','sourceRefs','sourceEvidence','scopeRef','candidate','scenario','result','resultId','id','names','formulaExpression']);
const matches=(v:unknown,s:ParamShape)=>{try{assertClosedSchema(v,s);return true;}catch{return false;}};
const unitMap:Record<string,Dimension>={RUB:'rubles',percent:'percent',months:'months',days:'days',count:'count'};
/** Normalize only intended scalar positions before the existing native checks.
 * Unknown keys and shapes are left for closed-schema rejection, never stripped. */
export function canonicalArgs(tool:string,input:unknown,schema:unknown):unknown{
 function forField(value:unknown,field:string,d:Dimension,path:string){
  const monthly=/^monthly[A-Z].*Rubles$/u.test(field),annual=/^annual[A-Z].*Percent$/u.test(field);
  if(typeof value==='string'){
   if(monthly)value=value.replace(/(?:\s+в месяц|\s*\/\s*(?:мес\.?|месяц|month))$/iu,'');
   else if(annual)value=value.replace(/(?:\s+годовых|\s+per year|\s*\/\s*(?:год|year))$/iu,'');
  }else if(record(value)&&safeKeys(value,['value','unit'])&&typeof value.unit==='string'){
   if(monthly&&/^(?:RUB|₽)\/(?:month|месяц|мес\.?)$/iu.test(value.unit))value={value:value.value,unit:'RUB'};
   else if(annual&&/^(?:%|percent)\/(?:year|год)$/iu.test(value.unit))value={value:value.value,unit:'percent'};
  }
  return quantity(value,d,path);
 }
 function node(v:unknown,s:ParamShape,k:string,path:string,depth:number):unknown{
  if(!s||depth>12||passthrough.has(k))return v;
  if(s.anyOf){const results:unknown[]=[];let err:unknown;for(const arm of s.anyOf){try{const y=node(v,arm,k,path,depth+1);if(matches(y,arm)&&!results.some(x=>JSON.stringify(x)===JSON.stringify(y)))results.push(y);}catch(x){err=x;}}
   if(results.length>1)return fault(path,'one unambiguous registered form');if(results.length===1)return results[0];if(err instanceof FormatIssue)throw err;return v;}
  if(v===null)return v;
  if(s.type==='array'&&Array.isArray(v)){if(v.length>(s.maxItems??600))return v;return v.map((x,i)=>node(x,s.items!,k+'[]',path+'['+i+']',depth+1));}
  if(s.type==='object'&&record(v)&&s.properties){
   if(tool==='history.revise'&&typeof v.field==='string'&&typeof v.unit==='string'&&Object.hasOwn(v,'value')){
    const u=key(v.unit),base=money.test(u)||kopeck.test(u)?'RUB':percentage.test(u)||u==='ratio'?'percent':duration('months',u)?'months':duration('days',u)?'days':undefined;
    // A second conflicting annotation is not an alternative spelling.
    if(base&&v.unit!==base){const orig=v;v={...orig,unit:base,value:quantity({value:orig.value,unit:orig.unit},unitMap[base]!,path+'.value')};}
   }
   const fields=v as MapValue,out:MapValue={...fields};
   if(tool==='sources.reference'&&typeof fields.currency==='string'&&s.properties.currency&&s.properties.amount&&Object.hasOwn(fields,'amount')){
    const currency=fields.currency.trim().toUpperCase();if(!/^[A-Z]{3}$/u.test(currency))return fault(path+'.currency','ISO 4217 code');
    const a=fields.amount;if(typeof a==='string'||typeof a==='number'||record(a)){
     const {raw,unit}=decimalText(a,path+'.amount','rubles');
     if(unit&&unit!==currency.toLowerCase())return fault(path+'.amount','amount in '+currency);
     out.amount=quantity(raw,'rubles',path+'.amount');
    }
   }
   if(tool==='calculator.run'&&s.properties.key&&s.properties.label&&s.properties.unit&&s.properties.value&&Object.hasOwn(fields,'value')){
    const original=fields.value,unit=fields.unit;
    if(unit==='money'||unit==='monthly_money')out.value=quantity(original,'rubles',path+'.value');
    else if(unit==='count')out.value=String(quantity(original,'count',path+'.value'));
    else if(['percent','months','number'].includes(String(unit))&&(typeof original==='number'||typeof original==='string')){
     const d=unit==='percent'?'percent':unit==='months'?'months':'count',{raw,unit:u}=decimalText(original,path+'.value',d);
     if(u){if(d==='count')return fault(path+'.value','unitless scalar');out.value=String(quantity(original,d,path+'.value'));}
     else if(/^-?\d+(?:\.\d{1,6})?$/u.test(raw)){const [w,f='']=raw.split('.');const a=f.replace(/0+$/u,'');out.value=String(BigInt(w!))+(a?'.'+a:'');if(raw.startsWith('-')&&BigInt(w!)===0n&&a)out.value='-'+out.value;}
     else return fault(path+'.value','exact scalar with at most 6 decimals');
    }
   }
   for(const [f,sub]of Object.entries(s.properties)){if(!Object.hasOwn(fields,f))continue;
    if((f==='value'||f==='amount')&&out[f]!==fields[f])continue;
    if(f==='amount'&&tool==='ledger.select'&&record(fields[f])&&Object.hasOwn(fields[f] as MapValue,'op')){out[f]=boundEncoding(fields[f],path+'.amount');continue;}
    if(f==='value'&&tool==='scenario.assume'&&typeof fields.field==='string'&&(/(?:Rubles|Percent)$/u.test(fields.field)||fields.field==='months')){out[f]=String(quantity(fields[f],fields.field==='months'?'months':decimalType(fields.field)!,path+'.value'));continue;}
    if(f==='value'&&tool==='history.revise'&&typeof fields.unit==='string'&&Object.hasOwn(unitMap,fields.unit)){out[f]=forField(fields[f],String(fields.field),unitMap[fields.unit]!,path+'.value');continue;}
    if(f==='value'&&tool==='history.revise'&&fields.unit==='enum'&&fields.field==='payment'&&typeof fields[f]==='string'){out[f]=finiteEnum('payment',fields[f] as string,['annuity','differentiated']);continue;}
    if(f==='value'&&tool==='history.revise'&&fields.unit==='boolean'){out[f]=logicalValue(fields[f])??fields[f];continue;}
    out[f]=node(fields[f],sub,f,path+'.'+f,depth+1);
   }return out;
  }
  if(s.type==='integer')return quantity(v,integralType(k),path);
  if(s.type==='boolean')return logicalValue(v)??v;
  if(s.type==='string'){
   if(s.enum?.length&&s.enum.every(x=>typeof x==='string'&&civilDay(x)===x)&&['date','asOf','from','through'].includes(k)){const day=civilDay(v);return day&&s.enum.includes(day)?day:v;}
   if(k==='window'&&s.enum){const n=rangeKey(v);if(n&&s.enum.includes(n))return n;if(typeof v==='string'&&s.enum.includes(enumKey(v)))return enumKey(v);}
   if(k==='currency'&&s.pattern==='^[A-Z]{3}$'&&typeof v==='string'&&/^[A-Za-z]{3}$/u.test(v.trim()))return v.trim().toUpperCase();
   if(s.enum&&typeof v==='string')return finiteEnum(k,v,s.enum);
   if(s.pattern==='^\\d{4}-\\d{2}-\\d{2}$'||s.pattern==='^[0-9]{4}-[0-9]{2}-[0-9]{2}$')return civilDay(v)??fault(path,'civil date: YYYY-MM-DD or DD.MM.YYYY');
   const d=decimalType(k);if(d&&s.pattern&&matches('1.25',s))return forField(v,k,d,path);
  }return v;
 }
 return node(input,schema as ParamShape,'','args',0);
}
