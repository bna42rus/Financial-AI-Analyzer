import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import { parseMoneyLiteral } from '../../../packages/analyzer/src/money-literals.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';

export type NamedSourceSpan = Readonly<{ start:number; end:number }>;
type Span = NamedSourceSpan;
type Source = RecognitionExtractionSource;
export type NamedSourceValue<T> = Readonly<Span & { value:T }>;
const space = /[ \t\r\n\u00a0\u202f]/u;

export function trimNamedSource(text:string,start:number,end:number):Span {
  while(start<end&&space.test(text[start]!))start++;
  while(start<end&&space.test(text[end-1]!))end--;
  return {start,end};
}

export function splitNamedSource(text:string,span:Span,delimiter:string,max:number,budget:RecognitionWorkBudget):Span[]|null {
  const result:Span[]=[];
  let start=span.start;
  for(let i=span.start;i<span.end;i++){
    budget.tick();
    if(text[i]!==delimiter)continue;
    const piece=trimNamedSource(text,start,i);
    if(piece.end===piece.start||result.length>=max-1)return null;
    result.push(piece);start=i+1;
  }
  const last=trimNamedSource(text,start,span.end);
  if(last.start===last.end)return null;
  result.push(last);return result;
}

type NamedStructure<K extends string>={operation:Span;intent:Span;fields:Map<K,{label:Span;rhs:Span}>};
const maxNamedSource=1000;
const header=/^(?:(посчитай|рассчитай) )?([^:]+): */du;
/** One title and a bounded set of exact, non-repeating, semicolon-delimited
 * field declarations. "purpose: actual/reference" cannot be cropped away.
 * Nested slots get their own local delimiters only inside the chosen field. */
export function readRecognitionNamedSource<K extends string>(
  source:Source,titles:readonly string[],labels:Readonly<Record<K,string>>,budget:RecognitionWorkBudget,
  permitsEntityShadows?:(structure:NamedStructure<K>)=>boolean,frame?:FlatTermsFrame|null,
) {
  if(!isIssuedRecognitionExtractionSource(source))return null;
  const {text,lexical,syntax}=source.evidence;
  const colon=text.indexOf(':');
  if(text.length>maxNamedSource||colon<1||colon>70)return null;
  budget.tick(text.length+lexical.length);
  const hasEntities=lexical.some(x=>x.kind==='entity');
  if(syntax.length||hasEntities&&!permitsEntityShadows)return null;
  const {value,spans}=foldRecognitionText(text);
  const sourceSpan=(a:number,b:number):Span=>({start:spans[a]!.start,end:spans[b-1]!.end});
  let operation:Span,intent:Span,bodyStart:number;
  if(frame){
    if(!hasFlatTermsFrame(source,frame)||colon!==frame.colon)return null;
    operation=frame.operation;intent=frame.intent;
    // Keep absolute UTF-16 offsets: never create or reissue a cropped source.
    bodyStart=spans.findIndex(s=>s.start>colon);if(bodyStart<0)return null;
  }else{
    const title=header.exec(value);if(!title||!titles.includes(title[2]!.trim()))return null;
    const [a,b]=title.indices![2]!;operation=sourceSpan(a,trimNamedSource(value,a,b).end);
    const verb=title.indices![1];intent=verb?sourceSpan(...verb):operation;bodyStart=title[0].length;
  }
  let end=value.length;
  if(/[!?]/u.test(value[end-1]!)||(value[end-1]==='.'&&!lexical.some(x=>x.kind==='unit'&&x.end===spans[end-1]!.end)))
    end=trimNamedSource(value,0,end-1).end;
  if(end<=bodyStart)return null;
  const keys=Object.keys(labels) as K[];
  const clauses=splitNamedSource(value,{start:bodyStart,end},';',keys.length,budget);
  if(!clauses)return null;
  const fields=new Map<K,{label:Span;rhs:Span}>();
  for(const clause of clauses){
    const raw=value.slice(clause.start,clause.end);
    budget.tick(raw.length+keys.length);
    const matches=keys.filter(k=>raw.startsWith(labels[k])&&/[ :=]/u.test(raw[labels[k].length]??''));
    if(matches.length!==1||fields.has(matches[0]!))return null;
    const key=matches[0]!, stop=clause.start+labels[key].length;
    const separation=/^ *(?:[:=] *)?/u.exec(value.slice(stop,clause.end))![0];
    const rhs=stop+separation.length;
    if(rhs>=clause.end)return null;
    fields.set(key,{label:sourceSpan(clause.start,stop),rhs:sourceSpan(rhs,clause.end)});
  }
  const result={operation,intent,fields};
  return hasEntities&&permitsEntityShadows?.(result)!==true?null:result;
}

/** The ISO date is the whole span of a registered date role, including when
 * the parent grammar proved an entire dated-money row. Never split arbitrary
 * R18 expressions into apparent dates or require a current clock. */
export function readNamedIsoDate(source:Source,span:Span):NamedSourceValue<string>|null {
  const original=source.evidence.text.slice(span.start,span.end);
  if(original.startsWith('0000-')||!/^\d{4}-\d{2}-\d{2}$/u.test(original))return null;
  try{dateFact({precision:'day',date:original});}catch{return null;}
  return {...span,value:original};
}

const namedMoney=/^(?:0|[1-9]\d{0,15}|[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3}){1,5})(?:[.,]\d{1,2})?[ \t\u00a0\u202f]*(руб(?:ль|ля|лей)?\.?|р\.?|₽)$/diu;
const perPaperSuffix=/[ \t\u00a0\u202f]+(на[ \t\u00a0\u202f]+(?:одну[ \t\u00a0\u202f]+)?бумагу)$/diu;
export function readNamedRubles(source:Source,span:Span,budget:RecognitionWorkBudget,allowPerPaper=false) {
  const literal=source.evidence.text.slice(span.start,span.end);
  if(literal.length>64)return null;
  budget.tick(literal.length+source.evidence.lexical.length);
  const suffix=allowPerPaper?perPaperSuffix.exec(literal):null;
  const raw=suffix?literal.slice(0,suffix.index):literal;
  const pair=suffix?.indices?.[1];
  const denomination=pair?{start:span.start+pair[0],end:span.start+pair[1]}:undefined;
  const match=namedMoney.exec(raw);
  if(!match)return null;
  const [a,b]=match.indices![1]!;
  const unit={start:span.start+a,end:span.start+b};
  if(!source.evidence.lexical.some(x=>x.kind==='unit'&&x.key==='RUB'&&!x.quoted&&x.start===unit.start&&x.end===unit.end))return null;
  try{
    const value=parseMoneyLiteral(raw);
    return BigInt(value)<=1_000_000_000_000_000n?{...span,value,unit,denomination}:null;
  }catch{return null;}
}

const barePercentage=/^((?:0|[1-9]\d{0,3})(?:[.,]\d{1,2})?)[ \t\u00a0\u202f]*(%|процент(?:а|ов)?)$/diu;
type NamedPercent=NamedSourceValue<string>&{unit:Span;cadence?:Span};
export function readNamedBarePercent(source:Source,span:Span,budget:RecognitionWorkBudget):NamedPercent|null {
  const raw=source.evidence.text.slice(span.start,span.end);
  if(raw.length>32)return null;
  budget.tick(raw.length+source.evidence.lexical.length);
  const match=barePercentage.exec(raw);
  if(!match)return null;
  const [a,b]=match.indices![2]!;
  const unit={start:span.start+a,end:span.start+b};
  if(!source.evidence.lexical.some(x=>x.kind==='unit'&&x.key==='percent'&&!x.quoted&&x.start===unit.start&&x.end===unit.end))return null;
  const decimal=match[1]!.replace(',','.');
  return {...span,value:decimal.includes('.')?decimal.replace(/0+$/u,'').replace(/\.$/u,''):decimal,unit};
}

const explicitlyAnnual=/[ \t\u00a0\u202f]+(годовых)$/diu;
/** In an already owned annual slot, a qualified percent and its actual
 * cadence are different original subspans; a legal bare tuple rate keeps
 * its role-based annual denomination, with no invented source span. */
export function readNamedAnnualPercent(source:Source,span:Span,budget:RecognitionWorkBudget):NamedPercent|null {
  const raw=source.evidence.text.slice(span.start,span.end);
  if(raw.length>48)return null;
  budget.tick(raw.length);
  const suffix=explicitlyAnnual.exec(raw);
  if(!suffix)return readNamedBarePercent(source,span,budget);
  const [a,b]=suffix.indices![1]!;
  const cadence={start:span.start+a,end:span.start+b};
  budget.tick(source.evidence.lexical.length);
  if(!source.evidence.lexical.some(x=>x.kind==='unit'&&x.key==='percent_per_year'&&!x.quoted&&
      x.start===cadence.start&&x.end===cadence.end))return null;
  const percent=readNamedBarePercent(source,{start:span.start,end:span.start+suffix.index},budget);
  return percent?{...span,value:percent.value,unit:percent.unit,cadence}:null;
}
