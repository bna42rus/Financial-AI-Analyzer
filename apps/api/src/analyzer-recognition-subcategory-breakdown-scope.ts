import {recognitionWorkBudget,RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCatalogNames,isRecognitionCatalogExpenseRoot} from './analyzer-recognition-entity-source.ts';
import {extractRecognitionEvidence} from './analyzer-recognition-extraction.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

type Span=Readonly<{start:number;end:number}>;
export type ExpenseSubcategoryBreakdownScope=Readonly<{frame:RecognitionSourceFrame;category:Readonly<{id:string;name:string}>;
 quote:Span;grouping:Span;period:Span}>;
const issued=new WeakMap<ExpenseSubcategoryBreakdownScope,RecognitionExtractionSource>();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const space=/[ \t\u00a0\u202f]/u,spaces=/^[ \t\u00a0\u202f]+$/u;
const groupedSurface=/[ \t\u00a0\u202f]+по[ \t\u00a0\u202f]+подкатегориям[ \t\u00a0\u202f]+категории[ \t\u00a0\u202f]+[«„“"]/iu;
const directive=/^[ \t\u00a0\u202f]*(?:(?:покажи(?:те)?|разбей(?:те)?|сгруппируй(?:те)?|выведи(?:те)?)[ \t\u00a0\u202f]+)?$/iu;
const normalized=(value:string)=>value.toLocaleLowerCase('ru-RU').replace(/[ \t\u00a0\u202f]+/gu,' ');
// A cheap structural admission hint. Read only the bounded metric prefix with
// the registered dictionary, not a second catalog or a list of example phrases.
export function potentialRecognitionSubcategoryBreakdown(value:string){
 if(value.length>512)return false;
 const group=groupedSurface.exec(value);
 if(!group||group.index<1||group.index>128)return false;
 const prefix=value.slice(0,group.index),budget=recognitionWorkBudget(performance.now()+100,()=>performance.now(),4096);
 const {lexical,incomplete}=extractRecognitionEvidence(prefix,{basisDigest:'',complete:true,entities:[]},'',budget);
 const choices=lexical.filter(x=>x.kind==='metric'&&!x.quoted&&x.end===prefix.length&&directive.test(prefix.slice(0,x.start)));
 return !incomplete.length&&choices.length===1&&choices[0]?.key==='expenses';
}
function current(source:RecognitionExtractionSource,basis:JsonObject){
 return isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&
  basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  [basis.dataRevision,basis.accessRevision,basis.erasureRevision].every(pgRevision)&&
  [basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch].every(id=>typeof id==='string'&&id.length>0);
}

/** A whole original proposition: <expense metric> <subcategory grouping>
 * категории «owned root» <period>. This authority cannot address a child
 * UUID, choose one of several names, or add undeclared dimensions. */
export function bindRecognitionSubcategoryBreakdownScope(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!current(source,basis))return null;
 try {
  const {text,lexical,syntax,incomplete}=source.evidence;
  budget.tick(text.length+lexical.length+1);
  if(incomplete.length||syntax.length!==1||syntax[0]?.kind!=='quote'||/[\r\n\v\f\p{Cf}]/u.test(text))return null;
  const names=bindRecognitionCatalogNames(source,source.frame,budget),mention=names.mentions[0],quote=syntax[0];
  if(!names.scanComplete||names.mentions.length!==1||mention?.role!=='category'||mention.status!=='bound_name'||mention.parentId||
    mention.quote.start!==quote.start||mention.quote.end!==quote.end||!uuid.test(mention.entityId)||
    normalized(text.slice(mention.anchor.start,mention.anchor.end))!=='категории')return null;
  const entities=lexical.filter(x=>x.kind==='entity');
  if(entities.some(x=>!x.quoted||x.start<mention.name.start||x.end>mention.name.end))return null;
  const full=entities.filter(x=>x.start===mention.name.start&&x.end===mention.name.end),hit=full[0];
  if(full.length!==1||!hit||hit.entityRef!==mention.entityId||!isRecognitionCatalogExpenseRoot(source,hit,budget))return null;
  const name=text.slice(mention.name.start,mention.name.end);
  if(!name||name!==name.trim()||name.length>120||uuid.test(name)||/[\p{Cc}\p{Cf}]/u.test(name))return null;
  const groups=lexical.filter(x=>x.kind==='enum'&&x.key==='analysis.grouping.subcategory'&&!x.quoted&&x.end<mention.anchor.start&&
    normalized(text.slice(x.start,x.end))==='по подкатегориям'&&spaces.test(text.slice(x.end,mention.anchor.start)));
  const group=groups[0];
  if(groups.length!==1||!group)return null;
  const metrics=lexical.filter(x=>x.kind==='metric'&&!x.quoted&&x.end<group.start&&directive.test(text.slice(0,x.start))&&
    spaces.test(text.slice(x.end,group.start)));
  if(metrics.length!==1||metrics[0]?.key!=='expenses')return null;
  let start=quote.end;
  while(start<text.length&&space.test(text[start]!)){budget.tick();start++;}
  if(start===quote.end||start===text.length)return null;
  const scope=freezeRecognitionValue({frame:source.frame,category:{id:mention.entityId,name},quote:{start:quote.start,end:quote.end},
   grouping:{start:group.start,end:group.end},period:{start,end:text.length}} as const);
  issued.set(scope,source);return scope;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function isIssuedRecognitionSubcategoryBreakdownScope(proof:ExpenseSubcategoryBreakdownScope,source:RecognitionExtractionSource,basis:JsonObject){
 return issued.get(proof)===source&&proof.frame===source.frame&&current(source,basis);
}
