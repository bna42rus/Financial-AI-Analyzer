import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCatalogNames,isRecognitionCatalogExpenseRoot} from './analyzer-recognition-entity-source.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

export const expenseCategoryScopeVersion='cashneuro-recognition-expense-category-scope/1';
type Span=Readonly<{start:number;end:number}>;
export type ExpenseCategoryScope=Readonly<{
 version:typeof expenseCategoryScopeVersion;frame:RecognitionSourceFrame;core:Span;connector:Span;role:Span;quote:Span;
 category:Readonly<{id:string;name:string}>;
}>;
const scopes=new WeakMap<ExpenseCategoryScope,RecognitionExtractionSource>();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;

/** Close exactly one original proposition: <expense aggregate and period>
 * в категории «<canonical name>». No prefix-list, group-by, inherited scope,
 * extra quoted value or fallback to the metric's wider scope. */
export function bindRecognitionExpenseCategoryScope(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):ExpenseCategoryScope|null{
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    !recognitionHasUnfilteredLedgerScope(basis))return null;
 try{
  const {text,syntax,lexical}=source.evidence;
  budget.tick(text.length+lexical.length+1);
  if(syntax.length!==1||syntax[0]?.kind!=='quote')return null;
  const quote=syntax[0];
  if(!/^[ \t\u00a0\u202f]*[.?]?[ \t\u00a0\u202f]*$(?![\s\S])/u.test(text.slice(quote.end)))return null;
  const names=bindRecognitionCatalogNames(source,source.frame,budget),m=names.mentions[0];
  if(!names.scanComplete||names.mentions.length!==1||m?.role!=='category'||m.status!=='bound_name'||
     m.parentId!==undefined||m.quote.start!==quote.start||m.quote.end!==quote.end||!uuid.test(m.entityId)||
     text.slice(m.anchor.start,m.anchor.end).toLocaleLowerCase('ru-RU')!=='категории')return null;
  const prefix=text.slice(0,m.anchor.start);
  const marker=/[ \t\u00a0\u202f]+в[ \t\u00a0\u202f]+$(?![\s\S])/iu.exec(prefix);
  if(!marker||marker.index===0)return null;
  // Only a whole quoted name can denote an operand. Shorter known names
  // inside it (e.g. a known category word in a longer exact name) are not
  // separate operands. No entity outside this one quoted span is ignored,
  // and a second full-span identity or role remains ambiguous.
  const entities=lexical.filter(x=>x.kind==='entity');
  if(entities.some(x=>!x.quoted||x.start<m.name.start||x.end>m.name.end))return null;
  const full=entities.filter(x=>x.start===m.name.start&&x.end===m.name.end),e=full[0];
  if(full.length!==1||!e||e.entityRef!==m.entityId||e.key!=='category'||!isRecognitionCatalogExpenseRoot(source,e,budget))return null;
  const name=text.slice(m.name.start,m.name.end);
  if(!name||name.length>120||uuid.test(name)||name.trim()!==name||/[\p{Cc}\p{Cf}]/u.test(name))return null;
  const scope=freezeRecognitionValue({version:expenseCategoryScopeVersion,frame:source.frame,
   core:{start:0,end:marker.index},connector:{start:marker.index,end:m.anchor.start},role:m.anchor,quote:m.quote,category:{id:m.entityId,name}} as const);
  scopes.set(scope,source);
  return scope;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

export function isIssuedRecognitionExpenseCategoryScope(scope:ExpenseCategoryScope,source:RecognitionExtractionSource,basis:JsonObject){
 return scopes.get(scope)===source&&isIssuedRecognitionExtractionSource(source)&&scope.frame===source.frame&&
   source.frame.basisDigest===recognitionDigest(basis)&&recognitionHasUnfilteredLedgerScope(basis);
}
