import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {literalReadFilter} from '../../../packages/analyzer/src/next/read-filters.ts';
import {bindRecognitionQuarterExpenseRoot,isIssuedRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isRecognitionLedgerBank,type RecognitionLedgerBank} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,type JsonObject,type JsonValue} from './analyzer-recognition-wire.ts';

type Span=Readonly<{start:number;end:number}>;
type Category=Readonly<{id:string;label:string}>;
export type QuarterScope=Readonly<{bankId?:RecognitionLedgerBank;category?:Category}>;
export type QuarterScopeEdit=Readonly<{field:'bank';value:RecognitionLedgerBank;span:Span;intent:Span}|
 {field:'category';value:Category;span:Span;intent:Span}>;
export const quarterScopeDepthLimit=8;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const object=(x:JsonValue|undefined):x is JsonObject=>!!x&&typeof x==='object'&&!Array.isArray(x);
const ws=String.raw`[ \t\u00a0\u202f]`;
const q=String.raw`(?:«[^»]+»|"[^"]+"|“[^”]+”)`;
const bare=String.raw`[\p{L}\p{N}]+(?:[ \t\u00a0\u202f\-‑–]+[\p{L}\p{N}]+)*`;
const grammar=new RegExp('^'+ws+'*(?<intent>(?:(?:а(?:'+ws+'+теперь)?|теперь)'+ws+'+)?(?:только'+ws+'+)?по'+ws+
 '+(?:(?<role>категории|банку)'+ws+'+)?)(?<name>'+q+'|'+bare+')[.!?]?'+ws+'*$','diu');
export function quarterScopeSyntax(text:string){
 if(text.length>180||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 const hit=grammar.exec(text),groups=hit?.groups,g=hit?.indices?.groups;
 if(!groups?.name||!g?.name||!g.intent)return null;
 const quoted=/^[«"“]/u.test(groups.name),name=groups.name.slice(quoted?1:0,quoted?-1:undefined);
 if(!name||name!==name.trim()||name.length>120||!quoted&&/(?:^|[ \t\u00a0\u202f])(?:и|или|кроме|без|не)(?=$|[ \t\u00a0\u202f])/iu.test(name))return null;
 return {raw:name,quoted,role:groups.role?.toLocaleLowerCase('ru-RU'),extent:{start:g.name[0],end:g.name[1]},
  span:{start:g.name[0]+Number(quoted),end:g.name[1]-Number(quoted)},intent:{start:g.intent[0],end:g.intent[1]}};
}
export function readQuarterScopeEdit(source:RecognitionExtractionSource,budget:RecognitionWorkBudget):QuarterScopeEdit|null{
 if(!isIssuedRecognitionCatalogSource(source))return null;
 const {text,syntax,incomplete}=source.evidence,edit=quarterScopeSyntax(text);
 if(!edit||incomplete.length||syntax.length!==Number(edit.quoted)||
  edit.quoted&&(syntax[0]?.kind!=='quote'||syntax[0].start!==edit.extent.start||syntax[0].end!==edit.extent.end))return null;
 budget.tick(text.length+1);
 const category=edit.role==='банку'?null:bindRecognitionQuarterExpenseRoot(source,edit.span,edit.quoted,budget);
 const bank=edit.role==='категории'?null:literalReadFilter('bank',edit.raw)?.bankId;
 if(category&&bank)return null;
 if(category)return freezeRecognitionValue({field:'category',value:category,span:edit.span,intent:edit.intent});
 if(!isRecognitionLedgerBank(bank)||edit.role===undefined&&source.evidence.lexical.some(x=>x.kind==='entity'&&
   x.start===edit.span.start&&x.end===edit.span.end))return null;
 return freezeRecognitionValue({field:'bank',value:bank,span:edit.span,intent:edit.intent});
}
export function applyQuarterScope(before:QuarterScope,edit:QuarterScopeEdit):QuarterScope|null{
 // A category refinement intersects ownership. Do not silently replace an
 // already selected category or clear it in a later bank change.
 if(edit.field==='category'&&before.category&&!same(before.category,edit.value))return null;
 return freezeRecognitionValue(edit.field==='bank'?{...before,bankId:edit.value}:{...before,category:edit.value});
}
export function decodeQuarterScope(v:JsonValue|undefined):QuarterScope|null{
 if(!object(v)||Object.keys(v).some(k=>k!=='bankId'&&k!=='category'))return null;
 const {bankId,category}=v;
 if(bankId!==undefined&&!isRecognitionLedgerBank(bankId))return null;
 if(category!==undefined&&(!object(category)||Object.keys(category).length!==2||typeof category.id!=='string'||!uuid.test(category.id)||
  typeof category.label!=='string'||!category.label.length||category.label.length>120||category.label.trim()!==category.label||
  /[\p{Cc}\p{Cf}]/u.test(category.label)||uuid.test(category.label)))return null;
 return v as QuarterScope;
}
export function quarterScopeRows(scope:QuarterScope):JsonObject{
 const clauses:JsonObject[]=[];
 if(scope.bankId)clauses.push({field:'bank',op:'eq',value:scope.bankId});
 if(scope.category)clauses.push({field:'category',op:'eq',value:scope.category.id});
 return clauses.length>1?{rows:{and:clauses}}:clauses.length?{rows:clauses[0]!}:{};
}
