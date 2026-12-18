/** Independent oracle for the original public first-turn manual cash schedule
 * profile. No runtime binder, lexicon, calculator, renderer or data source. */
import { isDeepStrictEqual as same } from 'node:util';
import { evaluateChecks } from '../../../scripts/analyzer-acceptance-fixture.ts';
import type { Native10AExpected } from './recognition-public-10a-native.ts';

type Obj=Record<string,unknown>;
type Span=Readonly<{start:number;end:number}>;
type Capture=Readonly<Span&{text:string}>;
const field='answer.calculation.';
const initial='calendar.initial',from='calendar.asOf',through='calendar.through',events='calendar.events';
const at='calendar.events.date',kind='calendar.events.kind',amount='calendar.events.amount';
const record=(x:unknown):x is Obj=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const fields=(x:unknown,names:readonly string[]):x is Obj=>record(x)&&Object.keys(x).length===names.length&&
 names.every(k=>Object.hasOwn(x,k));
const signed=/^(?:0|-?[1-9][0-9]{0,20})$(?![\s\S])/u;
const bound=1_000_000_000_000_000n;
const positiveMinor=(x:unknown)=>typeof x==='string'&&signed.test(x)&&!x.startsWith('-')&&BigInt(x)<=bound?BigInt(x):null;
const major=(n:bigint)=>String(n/100n)+(n%100n===0n?'':'.'+String(n%100n).padStart(2,'0').replace(/0$/u,''));
const money=/^([0-9]{1,3}(?:[ \u00a0\u202f][0-9]{3})+|[0-9]{1,14})(?:[,.]([0-9]{1,2}))?[ \t\u00a0\u202f]+(рублей)$(?![\s\S])/diu;
const heading=/^[ \t\u00a0\u202f]*(?:(посчитай|рассчитай)[ \t\u00a0\u202f]+)?(кассовый[ \t\u00a0\u202f]+план):/diu;
const declaration=/^(начальная сумма|начиная с|по дату|события)[ \t\u00a0\u202f]+(.+)$(?![\s\S])/diu;
const row=/^([0-9]{4}-[0-9]{2}-[0-9]{2})[ \t\u00a0\u202f]+(доход|расход)[ \t\u00a0\u202f]+(.+)$(?![\s\S])/diu;
const labels=new Map([['начальная сумма',initial],['начиная с',from],['по дату',through],['события',events]]);

function calendarDay(text:unknown):text is string{
 if(typeof text!=='string')return false;
 const a=/^([0-9]{4})-([0-9]{2})-([0-9]{2})$(?![\s\S])/u.exec(text);
 if(!a)return false;
 const y=Number(a[1]),m=Number(a[2]),d=Number(a[3]);
 if(!y||m<1||m>12||d<1)return false;
 const leap=y%4===0&&(y%100!==0||y%400===0);
 return d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1]!;
}
function capture(text:string, match:RegExpExecArray, group:number, offset=0):Capture {
 const [start,end]=match.indices![group]!;
 return {start:start+offset,end:end+offset,text};
}
function tokens(input:Capture, separator:string):Capture[]{
 let at=input.start;
 return input.text.split(separator).map(raw=>{
  const leading=/^[ \t\u00a0\u202f]*/u.exec(raw)![0].length;
  const text=raw.slice(leading).replace(/[ \t\u00a0\u202f]+$/u,'');
  const start=at+leading;at+=raw.length+1;
  return {text,start,end:start+text.length};
 });
}
function cashMoney(part:Capture){
 const match=money.exec(part.text);if(!match)return null;
 const n=BigInt(match[1]!.replace(/[ \u00a0\u202f]/gu,''))*100n+BigInt((match[2]??'').padEnd(2,'0'));
 return n<=bound?{value:String(n),unit:capture(match[3]!,match,3,part.start)}:null;
}
function cashInput(params:Obj){
 if(!fields(params,[initial,from,through,events]))return null;
 const start=params[from],end=params[through],balance=positiveMinor(params[initial]),flows=params[events];
 if(balance===null||!calendarDay(start)||!calendarDay(end)||start>end||!Array.isArray(flows)||!flows.length||flows.length>64)return null;
 const rows:{date:string;kind:'income'|'expense';amountRubles:string;minor:bigint}[]=[];
 for(const entry of flows){
  if(!fields(entry,[at,kind,amount]))return null;
  const date=entry[at],type=entry[kind],value=positiveMinor(entry[amount]);
  if(!calendarDay(date)||date<start||date>end||(type!=='income'&&type!=='expense')||value===null)return null;
  rows.push({date,kind:type,amountRubles:major(value),minor:value});
 }
 return {balance,rows,native:{kind:'cash_schedule',initialRubles:major(balance),asOf:start,through:end,
  events:rows.map(({date,kind,amountRubles})=>({date,kind,amountRubles}))}};
}

/** Parse complete original raw role extents independently, with UTF-16
 * offsets directly from the raw ranges. A prior answer is not a source. */
export function public10aCashScheduleSource(original:string,id:string){
 if(original.length>1000)return null;
 const head=heading.exec(original);if(!head)return null;
 const title=capture(head[2]!,head,2),verb=head[1]&&capture(head[1],head,1);
 const tail=head[0].length, clauses=tokens({text:original.slice(tail),start:tail,end:original.length},';');
 if(clauses.length!==4)return null;
 const declared=new Map<string,{label:Capture;value:Capture}>();
 for(const clause of clauses){
  const m=declaration.exec(clause.text);
  const slot=m&&labels.get(m[1]!.toLocaleLowerCase('ru'));
  if(!m||!slot||declared.has(slot))return null;
  declared.set(slot,{label:capture(m[1]!,m,1,clause.start),value:capture(m[2]!,m,2,clause.start)});
 }
 const opening=declared.get(initial)!,f=declared.get(from)!,t=declared.get(through)!,items=declared.get(events)!;
 const first=cashMoney(opening.value);if(!first)return null;
 const legs=tokens(items.value,'/').map(token=>{
  const m=row.exec(token.text);if(!m)return null;
  const date=capture(m[1]!,m,1,token.start),direction=capture(m[2]!,m,2,token.start),value=capture(m[3]!,m,3,token.start);
  const parsed=cashMoney(value);if(!parsed)return null;
  return {date,direction,value,parsed,event:{[at]:date.text,[kind]:direction.text.toLocaleLowerCase('ru')==='доход'?'income':'expense',
   [amount]:parsed.value}};
 });
 if(legs.some(x=>x===null))return null;
 const complete=legs.filter(x=>x!==null);
 const params={[initial]:first.value,[from]:f.value.text,[through]:t.value.text,[events]:complete.map(x=>x.event)};
 const input=cashInput(params);if(!input)return null;
 const obligations:Obj[]=[];
 function claim(suffix:string,code:string,path:readonly (string|number)[],normalized:unknown,role:string,unit:string|null,span:Span){
  obligations.push({id:id+':'+suffix,start:span.start,end:span.end,
   atom:{branch:id,owner:'cash_schedule',kind:code,path,normalized,role,unit,polarity:'positive',scope:'hypothetical'}});
 }
 claim('intent','intent',['action'],'compute',verb?'arithmetic_calculation':'complete_hypothetical_cash_schedule',null,verb||title);
 claim('subject','subject',['subject'],'cashflow','typed_subject',null,title);
 claim('operation','operation',['operation'],'cash_schedule','registry_operation',null,title);
 for(const [key,ext,unit] of [[initial,opening,'RUB'],[from,f,'local_date'],[through,t,'local_date']] as const){
  claim(key+':role','parameter',['parameters',key],params[key],key,unit,ext.label);
  claim(key+':value','parameter',['parameters',key],params[key],key,unit,ext.value);
 }
 claim(initial+':unit','parameter',['parameters',initial],first.value,initial,'RUB',first.unit);
 claim(events+':role','parameter',['parameters',events],params[events],events,null,items.label);
 for(const [i,x] of complete.entries()){
  claim(at+':'+i,'parameter',['parameters',events,i,at],x.date.text,at,'local_date',x.date);
  claim(kind+':'+i,'parameter',['parameters',events,i,kind],x.event[kind],kind,null,x.direction);
  claim(amount+':'+i,'parameter',['parameters',events,i,amount],x.parsed.value,amount,'RUB',x.value);
  claim(amount+':'+i+':unit','parameter',['parameters',events,i,amount],x.parsed.value,amount,'RUB',x.parsed.unit);
 }
 return {params,native:input.native,obligations};
}

const metricRoles=[
 ['ending','Остаток на конец срока'],[null,'Минимальный остаток на конец дня'],
 ['shortfall','Резерв для покрытия дефицита'],[null,'Минимальный остаток на начало плана'],
] as const;
const daysPath=field+'days',openingPath=field+'input.initialRubles';
const valuePath=(i:number)=>field+'metrics.'+i+'.value';
// Require an actual frozen economic oracle, not simply a type or render check.
function hasCashScheduleOracle(expected:Native10AExpected){
 const map=new Map(expected.checks.map(c=>[c.path,c]));
 if(map.size!==8||expected.checks.length!==map.size||map.get('answer.proposal')?.op!=='absent'||
    map.get(field+'kind')?.op!=='eq'||map.get(field+'kind')?.value!=='cash_schedule')return false;
 const start=map.get(openingPath),days=map.get(daysPath);
 return start?.op==='eq'&&typeof start.value==='string'&&/^(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,2})?$(?![\s\S])/u.test(start.value)&&
  days?.op==='eq'&&Array.isArray(days.value)&&days.value.length>0&&days.value.length<=64&&
  days.value.every(d=>fields(d,['date','amountMinor','closingMinor'])&&calendarDay(d.date)&&
   [d.amountMinor,d.closingMinor].every(v=>typeof v==='string'&&signed.test(v)))&&
  metricRoles.every((_,i)=>{const check=map.get(valuePath(i));return check?.op==='eq'&&typeof check.value==='string'&&signed.test(check.value);});
}

export function grade10ACashScheduleFacts(params:Obj,actual:Obj,expected:Native10AExpected):'PASS'|'FAIL'|'NOT_RUN'{
 if(!hasCashScheduleOracle(expected))return 'NOT_RUN';
 const x=cashInput(params);
 if(!x||!fields(actual,['version','kind','input','title','metrics','rows','days','assumptions'])||
    actual.kind!=='cash_schedule'||actual.version!=='cashneuro-scenario/1'||!same(actual.input,x.native)||
    typeof actual.title!=='string'||!actual.title.trim()||!same(actual.rows,[]))return 'FAIL';
 const dates=[...new Set(x.rows.map(r=>r.date))].sort();
 const nets=dates.map(date=>x.rows.reduce((total,row)=>row.date!==date?total:
  total+(row.kind==='income'?row.minor:-row.minor),0n));
 // Derive the minimum prefix independently of the starting balance.
 let prefix=0n,minimum=0n,firstShortage:string|null=null;
 const daily=dates.map((date,i)=>{
  const net=nets[i]!; prefix+=net;
  if(prefix<minimum)minimum=prefix;
  const closing=x.balance+prefix;
  if(closing<0n&&firstShortage===null)firstShortage=date;
  return {date,amountMinor:String(net),closingMinor:String(closing)};
 });
 const lowest=x.balance+minimum;
 const values=[x.balance+prefix,lowest,lowest<0n?-lowest:0n,-minimum];
 const metrics=metricRoles.map(([id,label],i)=>({...(id===null?{}:{metricId:id}),label,value:String(values[i]),unit:'money'}));
 const assumptions=[firstShortage?'Первый дефицит на конец дня — '+firstShortage+'.':'На конец каждого указанного дня средств достаточно.',
  'Внутридневной порядок поступлений и списаний не задан. Учтены только указанные события.'];
 return same(actual.days,daily)&&same(actual.metrics,metrics)&&same(actual.assumptions,assumptions)&&
  evaluateChecks({answer:{calculation:actual}},expected.checks,{orderedPointValues:true}).length===0?'PASS':'FAIL';
}
