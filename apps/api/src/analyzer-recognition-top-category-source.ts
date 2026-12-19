import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {foldRecognitionText} from './analyzer-recognition-extraction.ts';
import {readRecognitionLedgerComparisonPeriod} from './analyzer-recognition-ledger-binding.ts';
import {pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {recognitionUnsignedWordCardinal} from './analyzer-recognition-word-numbers.ts';

export const topCategoryScopeVersion='cashneuro-recognition-top-expense-category-scope/1';
type Span=Readonly<{start:number;end:number}>;
export type TopCategoryScope=Readonly<{
 version:typeof topCategoryScopeVersion;frame:RecognitionSourceFrame;metric:'expenses'|'gross_expenses';grouping:'category';
 denominator:'all_in_same_scope';source:'workspace_ledger';unit:'RUB';topN:number;period:Readonly<{start:string;end:string}>;
 spans:Readonly<{intent:Span;rank:Span;count:Span;base:Span;period:Span}>;
}>;
const issued=new WeakMap<TopCategoryScope,RecognitionExtractionSource>();
const rank=String.raw`(?<rank>(?<count>[0-9A-Za-z\p{L}\p{M} ]{1,40}?) (?:крупнейш(?:ую категорию|ие категории|их категорий|ей категории)|сам(?:ую крупную категорию|ые крупные категории|ых крупных категорий|ой крупной категории)))`;
// Exact semantic roles, not whole-query aliases: only the ratio intent,
// ranking, count, all-expense basis and one explicit historical window.
const surfaces=[
 new RegExp(String.raw`^(?<intent>какая доля|какой процент) (?<base>(?:всех |общих )?(?:(?<gross>валовых) |чистых )?расходов) (?:приходится на|забирают|составляют) ${rank} (?<period>.+)$`,'du'),
 new RegExp(String.raw`^(?<intent>(?:покажи(?:те)?|посчитай(?:те)?|рассчитай(?:те)?|вычисли(?:те)?) долю) ${rank} (?<base>(?:в общих|во всех) (?:(?<gross>валовых) |чистых )?расходах) (?<period>.+)$`,'du'),
];
const countWire=/^(?:[1-9]|[1-4][0-9]|50)$(?![\s\S])/u;
const cashBasis=(source:RecognitionExtractionSource,basis:JsonObject)=>isIssuedRecognitionExtractionSource(source)&&
 source.frame.basisDigest===recognitionDigest(basis)&&typeof basis.ownerId==='string'&&!!basis.ownerId&&typeof basis.generation==='string'&&
 pgRevision(basis.accessRevision)&&pgRevision(basis.dataRevision)&&basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
 basis.checkpointHead===null&&basis.checkpointMac===null;
function countAt(source:RecognitionExtractionSource,span:Span,budget:RecognitionWorkBudget){
 const {numbers,wordNumbers,text}=source.evidence,raw=text.slice(span.start,span.end);
 budget.tick(numbers.length+wordNumbers.length+1);
 if(countWire.test(raw)){
  const n=numbers.filter(n=>!n.quoted&&!n.wordNumberSpan&&n.start===span.start&&n.end===span.end);
  return n.length===1&&n[0]?.alternatives.length===1&&n[0].alternatives[0]?.kind==='decimal'&&
    n[0].alternatives[0].value===raw?Number(raw):null;
 }
 const w=wordNumbers.filter(n=>!n.quoted&&n.start===span.start&&n.end===span.end);
 const count=w.length===1?recognitionUnsignedWordCardinal(w[0]!):null;
 return count!==null&&count>=1&&count<=50?count:null;
}
export function bindRecognitionTopCategoryShare(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):TopCategoryScope|null{
 if(!cashBasis(source,basis))return null;
 const {text,lexical,syntax}=source.evidence;
 if(text.length>512||syntax.length||/[\r\n\v\f\p{Cf}]/u.test(text))return null;
 try{
  budget.tick(text.length+lexical.length+1);
  if(lexical.some(o=>o.kind==='entity'))return null;
  const folded=foldRecognitionText(text),value=folded.value.trimEnd();
  // Terminal punctuation is not a predicate or a second clause.
  const end=/[.?]$/u.test(value)?value.length-1:value.length;
  const matches=surfaces.flatMap(phrase=>{const m=phrase.exec(value.slice(0,end));return m?.indices?.groups?[m]:[];});
  if(matches.length!==1)return null;
  const m=matches[0]!,g=m.indices!.groups!;
  const at=(key:string):Span=>{const [start,end]=g[key]!;return {start:folded.spans[start]!.start,end:folded.spans[end-1]!.end};};
  const spans={intent:at('intent'),rank:at('rank'),count:at('count'),base:at('base'),period:at('period')};
  const topN=countAt(source,spans.count,budget);
  if(topN===null)return null;
  const window=readRecognitionLedgerComparisonPeriod(source,basis,{id:'top-category-expense-window',...spans.period},budget);
  if(window.status!=='proved_period'||window.span.start!==spans.period.start||window.span.end!==spans.period.end)return null;
  const scope=freezeRecognitionValue({version:topCategoryScopeVersion,frame:source.frame,metric:g.gross?'gross_expenses':'expenses',grouping:'category',
   denominator:'all_in_same_scope',source:'workspace_ledger',unit:'RUB',topN,period:window.period,spans} as const);
  issued.set(scope,source);return scope;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function currentRecognitionTopCategoryScope(scope:TopCategoryScope,source:RecognitionExtractionSource,basis:JsonObject){
 return issued.get(scope)===source&&cashBasis(source,basis)&&scope.frame===source.frame;
}
