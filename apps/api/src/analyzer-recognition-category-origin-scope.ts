import {localLedgerEvidenceIntent} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {bindRecognitionCategoryOriginTarget} from './analyzer-recognition-entity-source.ts';
import {expenseCategoryAdapterVersion,pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

type Span=Readonly<{start:number;end:number}>;
export type CategoryOriginScope=Readonly<{frame:RecognitionSourceFrame;category:Readonly<{id:string;name:string;parentId:string|null}>;
 merchant:string;metric:'purchase'|'debit';periodQuote:string;periodSpan:Span;quotes:readonly [Span,Span]}>;
const issued=new WeakMap<CategoryOriginScope,RecognitionExtractionSource>();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const space=/[ \t\u00a0\u202f]/u;
export const categoryOriginLiteral=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=120&&v===v.trim()&&
 !uuid.test(v)&&!/[\p{Cc}\p{Cf}]/u.test(v);
export function categoryOriginBasis(basis:JsonObject){
 return basis.expenseCategoryAdapter===expenseCategoryAdapterVersion&&basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  basis.certificate===recognitionDigest(null)&&basis.checkpointHead===null&&basis.checkpointMac===null&&
  [basis.dataRevision,basis.accessRevision,basis.erasureRevision].every(pgRevision)&&
  [basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch].every(id=>typeof id==='string'&&id.length>0);
}
const current=(source:RecognitionExtractionSource,basis:JsonObject)=>categoryOriginBasis(basis)&&isIssuedRecognitionExtractionSource(source)&&
 source.frame.basisDigest===recognitionDigest(basis);

/** The current owned category can establish the selector role, but is not
 * proof that this category was assigned by a user, bank or rule. That proof
 * must come from the later selected operation's actual assignment history. */
export function bindRecognitionCategoryOriginScope(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!current(source,basis))return null;
 try {
  const {text,syntax,incomplete}=source.evidence;
  budget.tick(text.length+1);
  if(text.length>512||incomplete.length||syntax.length!==2||/[\p{Cc}\p{Cf}]/u.test(text))return null;
  const [m,q]=syntax;
  if(m?.kind!=='quote'||q?.kind!=='quote')return null;
  const local=localLedgerEvidenceIntent(text);
  if(local?.action!=='explain')return null;
  const subject=local.parameters.subject;
  if(subject.kind!=='category_origin'||subject.merchantQuote!==text.slice(m.start+1,m.end-1)||
    subject.categoryQuote!==text.slice(q.start+1,q.end-1)||!categoryOriginLiteral(subject.merchantQuote)||!categoryOriginLiteral(subject.categoryQuote))return null;
  const startOfSubject=/^[ \t\u00a0\u202f]*(?:почему|объясни, почему) +(покупка|плат[её]ж|списание) +/iu.exec(text);
  if(!startOfSubject||startOfSubject[0].length>=m.start)return null;
  let start=q.end;
  while(start<text.length&&space.test(text[start]!)){budget.tick();start++;}
  if(start===q.end||text.slice(start).trimEnd().replace(/[?!.]+$/u,'').trimEnd()!==subject.periodQuote)return null;
  const category=bindRecognitionCategoryOriginTarget(source,m,q,budget);
  if(!category||!uuid.test(category.id)||category.parentId!==null&&(!uuid.test(category.parentId)||category.parentId===category.id))return null;
  const span=({start,end}:Span)=>({start,end});
  const proof=freezeRecognitionValue({frame:source.frame,category,merchant:subject.merchantQuote,
   metric:startOfSubject[1]!.toLocaleLowerCase('ru-RU')==='покупка'?'purchase':'debit',periodQuote:subject.periodQuote,
   periodSpan:{start,end:start+subject.periodQuote.length},quotes:[span(m),span(q)]} as const);
  issued.set(proof,source);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function isIssuedRecognitionCategoryOriginScope(proof:CategoryOriginScope,source:RecognitionExtractionSource,basis:JsonObject){
 return issued.get(proof)===source&&proof.frame===source.frame&&current(source,basis);
}
