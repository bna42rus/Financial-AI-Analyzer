import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCatalogExactExpenseComparisonPair,isIssuedRecognitionCatalogExactExpenseComparisonPair,
 isIssuedRecognitionCatalogSource,type RecognitionCatalogExactExpenseComparisonPair} from './analyzer-recognition-entity-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionNamedExpensePairPeriod} from './analyzer-recognition-ledger-binding.ts';
import {pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';

export const recognitionExactExpenseEntityComparisonSourceVersion='cashneuro-recognition-exact-expense-entity-comparison-source/1' as const;
type Span=Readonly<{start:number;end:number}>;
type Period=Readonly<{start:string;end:string}>;
type SelectorEntity=Readonly<{id:string;name:string}>;
type Lexeme=RecognitionExtractionSource['evidence']['lexical'][number];
type Role=RecognitionCatalogExactExpenseComparisonPair['role'];
type Pair<T>=readonly[T,T];
type Surface=Readonly<{verb:Span;metric:Span;roles:readonly Span[];quotes:Pair<Span>;join:Span;period:Span;
 difference?:Readonly<{whole:Span;verb:Span;unit:Span}>;
}>;
export type RecognitionExactExpenseEntityComparisonSource=Readonly<{
 version:typeof recognitionExactExpenseEntityComparisonSourceVersion;frame:RecognitionSourceFrame;
 selector:Readonly<{metric:'expenses';role:Role;period:Period;operands:Pair<SelectorEntity>;result:'pair'|'pair_and_ruble_difference'}>;
 spans:Readonly<Omit<Surface,'difference'>&{difference?:Span}>;partitionDigest:string;
}>;
const issued=new WeakMap<RecognitionExactExpenseEntityComparisonSource,{source:RecognitionExtractionSource;pair:RecognitionCatalogExactExpenseComparisonPair}>();
const h=String.raw`[ \t\u00a0\u202f]`,w=h+'+';
const sx=/[ \t\u00a0\u202f]/u;
const roles=String.raw`(?:сч[её]там|сч[её]ту|категориям|категории)`;
const verbs=String.raw`(?:сравни|сопоставь|сравнить|сопоставить)`;
const prefix=new RegExp('^'+h+'*(?<verb>'+verbs+')'+w+'(?<metric>[\\p{L}\\p{M}]+(?:'+w+'[\\p{L}\\p{M}]+){0,4})'+w+
 '(?<rolePhrase>по'+w+'(?<role>'+roles+'))'+w+'$(?![\\s\\S])','diu');
const middle=new RegExp('^'+w+'(?<join>и)'+w+'(?:(?<rolePhrase>по'+w+'(?<role>сч[её]ту|категории))'+w+')?$(?![\\s\\S])','diu');
const difference=new RegExp('[.;]'+w+'(?<verb>покажи|укажи|выведи)'+w+'разницу'+w+'в'+w+'(?<unit>рублях)'+h+'*[.!?]?'+h+'*$(?![\\s\\S])','diu');
const safe=/[\p{Cc}\p{Cf}]/u;
const inside=(a:Span,b:Span)=>a.start<=b.start&&a.end>=b.end;
const same=(a:Span,b:Span)=>a.start===b.start&&a.end===b.end;
const span=([start,end]:[number,number],off=0):Span=>({start:start+off,end:end+off});
const trim=(text:string,start:number,end:number)=>{
 while(start<end&&sx.test(text[start]!))start++;
 while(end>start&&sx.test(text[end-1]!))end--;
 return {start,end};
};
const shapeRole=(x:string):Readonly<{role:Role;plural:boolean}>=>{
 const s=x.toLocaleLowerCase('ru-RU').replaceAll('ё','е');
 return {role:s.startsWith('счет')?'account':'category',plural:s==='счетам'||s==='категориям'};
};
function basisMatches(source:RecognitionExtractionSource,basis:JsonObject){
 return isIssuedRecognitionCatalogSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&
  basis.registryHash===recognitionWire.registryHash&&basis.registryVersion===recognitionWire.registry.version&&
  basis.certificate===recognitionDigest(null)&&basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  basis.checkpointHead===null&&basis.checkpointMac===null&&
  [basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation].every(x=>typeof x==='string'&&x.length>0)&&
  [basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision);
}
function surface(text:string,quotes:Pair<Span>):Readonly<{role:Role;spans:Surface;rolePhrases:readonly Span[]}>|null{
 if(text.length>512||safe.test(text.replaceAll('\t','')))return null;
 const [a,b]=quotes;
 const before=prefix.exec(text.slice(0,a.start))?.indices?.groups;
 const between=middle.exec(text.slice(a.end,b.start))?.indices?.groups;
 if(!before?.verb||!before.metric||!before.role||!before.rolePhrase||!between?.join)return null;
 const first=shapeRole(text.slice(...before.role));
 const roleSpans=[span(before.role)],rolePhrases=[span(before.rolePhrase)];
 if(between.role&&between.rolePhrase){
  const next=span(between.role,a.end),second=shapeRole(text.slice(next.start,next.end));
  if(first.plural||second.plural||first.role!==second.role)return null;
  roleSpans.push(next);rolePhrases.push(span(between.rolePhrase,a.end));
 }else if(!first.plural)return null;
 const tail=text.slice(b.end),suffix=difference.exec(tail);
 if(!sx.test(tail[0]??''))return null;
 const period=trim(text,b.end,suffix?b.end+suffix.index:text.length);
 if(period.start>=period.end)return null;
 const diff=suffix?.indices?.groups;
 const spans={verb:span(before.verb),metric:span(before.metric),roles:roleSpans,quotes,join:span(between.join,a.end),period,
  ...(diff?.verb&&diff.unit?{difference:{whole:{start:b.end+suffix!.index,end:text.length},
   verb:span(diff.verb,b.end),unit:span(diff.unit,b.end)}}:{})};
 return {role:first.role,spans,rolePhrases};
}
const token=(all:readonly Lexeme[],p:Span,kind:string,key:string)=>all.some(x=>!x.quoted&&same(x,p)&&x.kind===kind&&x.key===key);

function fullCalendarMonth(p:Period){
 if(!/^\d{4}-\d{2}-01$/u.test(p.start)||!/^\d{4}-\d{2}-01$/u.test(p.end))return false;
 const next=new Date(p.start+'T00:00:00.000Z');
 if(!Number.isFinite(+next))return false;
 next.setUTCMonth(next.getUTCMonth()+1);
 return next.toISOString().slice(0,10)===p.end;
}

/** Whole C04 source-only proof for two different named entities of one
 * explicitly declared scope type and the same closed, independently dated
 * net-expense month. No financial fact, Plan, lookup, selection effect,
 * sign convention, or broader unquoted/relative interpretation is issued. */
export function proveRecognitionExactExpenseEntityComparisonSource(source:RecognitionExtractionSource,basis:JsonObject,
 budget:RecognitionWorkBudget):RecognitionExactExpenseEntityComparisonSource|null{
 if(!basisMatches(source,basis))return null;
 try{
  const {text,lexical,syntax,numbers,wordNumbers,incomplete}=source.evidence;
  if(text.length>512||incomplete.length||syntax.length!==2)return null;
  budget.tick(text.length+lexical.length+numbers.length+wordNumbers.length);
  const [a,b]=syntax;
  if(a?.kind!=='quote'||b?.kind!=='quote'||a.end>=b.start)return null;
  const quotes=[{start:a.start,end:a.end},{start:b.start,end:b.end}] as const;
  const f=surface(text,quotes);
  if(!f)return null;
  const {role,spans,rolePhrases}=f,display=spans.difference;
  if(!token(lexical,spans.verb,'operation','compare')||!token(lexical,spans.metric,'metric','expenses')||
     !token(lexical,spans.join,'marker','and')||!spans.roles.every(s=>token(lexical,s,'role',role))||
     display&&!token(lexical,display.unit,'unit','RUB'))return null;
  const literal=({start,end}:Span)=>quotes.some(q=>start>q.start&&end<q.end);
  for(const x of lexical){
   budget.tick();
   if(x.quoted&&literal(x))continue;
   if(x.quoted||x.kind==='entity'||x.entityRef!==undefined)return null;
   if(inside(spans.period,x)||same(spans.verb,x)&&(x.kind==='operation'&&x.key==='compare'||x.kind==='action'&&x.key==='compute')||
      same(spans.metric,x)&&(x.kind==='metric'||x.kind==='subject')&&x.key==='expenses'||
      same(spans.join,x)&&x.kind==='marker'&&x.key==='and'||
      x.kind==='role'&&x.key===role&&spans.roles.some(s=>same(s,x))||
      rolePhrases.some(s=>same(s,x))&&(x.kind==='enum'&&x.key==='analysis.grouping.'+role||x.kind==='field'&&x.key===role)||
      role==='category'&&x.kind==='source'&&x.key==='categories'&&spans.roles.some(s=>same(s,x))||
      display&&(same(display.verb,x)&&x.kind==='action'&&(x.key==='read'||x.key==='compute')||same(display.unit,x)&&x.kind==='unit'&&x.key==='RUB'))continue;
   return null;
  }
  if([...numbers,...wordNumbers].some(n=>!(n.quoted&&literal(n))&&!inside(spans.period,n)))return null;
  const pair=bindRecognitionCatalogExactExpenseComparisonPair(source,role,budget);
  if(!pair)return null;
  const p=readRecognitionNamedExpensePairPeriod(source,basis,{id:'named-expense-pair-period',...spans.period},pair,budget);
  if(p.status!=='proved_period'||!fullCalendarMonth(p.period)||
     !numbers.some(n=>!n.quoted&&inside(p.span,n)&&(/^[0-9]{4}$/u.test(n.raw)||n.alternatives.some(v=>v.kind==='date'&&typeof v.value==='string'))))return null;
  const publicOperand=({id,name}:SelectorEntity):SelectorEntity=>({id,name});
  const selector={metric:'expenses' as const,role,period:p.period,
   operands:[publicOperand(pair.operands[0]),publicOperand(pair.operands[1])] as const,
   result:display?'pair_and_ruble_difference' as const:'pair' as const};
  const {difference:_diff,...other}=spans;
  const positions={...other,period:p.span,...(display?{difference:display.whole}:{})};
  const proof=freezeRecognitionValue({version:recognitionExactExpenseEntityComparisonSourceVersion,frame:source.frame,
   selector,spans:positions,partitionDigest:recognitionDigest({frame:source.frame,selector,spans:positions})});
  issued.set(proof,{source,pair});
  return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

export function readRecognitionExactExpenseEntityComparisonSource(proof:RecognitionExactExpenseEntityComparisonSource,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionExactExpenseEntityComparisonSource|null{
 const owned=issued.get(proof);
 if(owned?.source!==source||proof.frame!==source.frame||!basisMatches(source,basis)||
    !isIssuedRecognitionCatalogExactExpenseComparisonPair(owned.pair,source))return null;
 try{budget.tick();return proof;}
 catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
