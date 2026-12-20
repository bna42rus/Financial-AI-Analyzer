import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCatalogExpenseSubcategoryPair} from './analyzer-recognition-entity-source.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

type Span=Readonly<{start:number;end:number}>;
export type ExpenseSubcategoryScope=Readonly<{frame:RecognitionSourceFrame;core:Span;quotes:readonly [Span,Span];
  categoryId:string;subcategoryId:string;categoryName:string;subcategoryName:string}>;
const issuedScopes=new WeakMap<ExpenseSubcategoryScope,RecognitionExtractionSource>();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const space=/^[ \t\u00a0\u202f]+$/u;
function current(source:RecognitionExtractionSource,basis:JsonObject){
  return isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&
    basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
    [basis.dataRevision,basis.accessRevision,basis.erasureRevision].every(pgRevision)&&
    [basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch].every(id=>typeof id==='string'&&id.length>0);
}
/** One explicit conjunction: «<closed sum> в подкатегории … категории …».
 * Parent and leaf names occupy two distinct original quoted roles. No
 * ordinary route, SQL scope, previous context or visible result is granted. */
export function bindRecognitionExpenseSubcategoryScope(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!current(source,basis))return null;
  try{
    const {text,syntax}=source.evidence;
    budget.tick(text.length+syntax.length+1);
    if(syntax.length!==2||syntax.some(x=>x.kind!=='quote'))return null;
    const pair=bindRecognitionCatalogExpenseSubcategoryPair(source,budget);
    if(!pair)return null;
    const {parent,child}=pair;
    if(![parent.id,child.id].every(id=>uuid.test(id))||parent.id===child.id||
       child.quote.start!==syntax[0]!.start||child.quote.end!==syntax[0]!.end||
       parent.quote.start!==syntax[1]!.start||parent.quote.end!==syntax[1]!.end||
       !space.test(text.slice(child.quote.end,parent.anchor.start))||
       !/^[ \t\u00a0\u202f]*[.?]?[ \t\u00a0\u202f]*$(?![\s\S])/u.test(text.slice(parent.quote.end))||
       text.slice(child.anchor.start,child.anchor.end).toLocaleLowerCase('ru-RU')!=='подкатегории'||
       text.slice(parent.anchor.start,parent.anchor.end).toLocaleLowerCase('ru-RU')!=='категории')return null;
    const connector=/[ \t\u00a0\u202f]+в[ \t\u00a0\u202f]+$(?![\s\S])/iu.exec(text.slice(0,child.anchor.start));
    if(!connector||connector.index===0)return null;
    const proof=freezeRecognitionValue({frame:source.frame,core:{start:0,end:connector.index},quotes:[child.quote,parent.quote],
      categoryId:parent.id,subcategoryId:child.id,categoryName:parent.name,subcategoryName:child.name} as const);
    issuedScopes.set(proof,source);
    return proof;
  }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function isIssuedRecognitionExpenseSubcategoryScope(proof:ExpenseSubcategoryScope,source:RecognitionExtractionSource,basis:JsonObject){
  return issuedScopes.get(proof)===source&&proof.frame===source.frame&&current(source,basis);
}
