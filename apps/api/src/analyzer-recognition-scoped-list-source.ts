import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {literalReadFilter} from '../../../packages/analyzer/src/next/read-filters.ts';
import {bindRecognitionCatalogNames,isIssuedRecognitionCatalogSource,recognitionCatalogQuotedRoot} from './analyzer-recognition-entity-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionScopedListPeriod} from './analyzer-recognition-ledger-binding.ts';
import {recognitionExplicitListCore,recognitionOperationListRange} from './analyzer-recognition-ledger-output-choice-c06.ts';
import {isRecognitionLedgerBank,recognitionLedgerBankLabel,recognitionApplicationScopedListView,recognitionUnifiedProtectedComparisonProfile,pgRevision,recognitionHasUnfilteredLedgerScope,type RecognitionLedgerBank} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
type Span=Readonly<{start:number;end:number}>;
type Scope=Readonly<{kind:'category'|'merchant'|'bank';value:string;label:string}>;
const h='[ \\t\\u00a0\\u202f]',role='(?:банку|категории|магазину|продавцу)';
const scopedSuffix=new RegExp(`${h}*по${h}+(?<role>${role})${h}+$`,'iu');
const gap=new RegExp('^'+h+'+$','u');
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const trim=(text:string,start:number,end:number)=>{while(start<end&&/[ \t\u00a0\u202f]/u.test(text[start]!))start++;while(end>start&&/[ \t\u00a0\u202f]/u.test(text[end-1]!))end--;return {start,end};};
const same=(a:Span,b:Span)=>a.start===b.start&&a.end===b.end,inside=(outer:Span,v:Span)=>outer.start<=v.start&&outer.end>=v.end;
const candidates=new WeakMap<object,RecognitionExtractionSource>();
/** Admission hint only. The exact whole original, including every modifier,
 * must be re-proved in the fresh stamped C04 source. */
export function potentialApplicationScopedList(text:string){
 return text.length<=512&&recognitionExplicitListCore.test(text)&&new RegExp(`(?:^|${h})по${h}+${role}${h}+`,'iu').test(text);
}
function basisCurrent(source:RecognitionExtractionSource,basis:JsonObject){
 return isIssuedRecognitionCatalogSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&
  basis.certificate===recognitionDigest(null)&&basis.registryVersion===recognitionWire.registry.version&&basis.registryHash===recognitionWire.registryHash&&
  basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&basis.checkpointHead===null&&basis.checkpointMac===null&&
  [basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch].every(v=>typeof v==='string'&&v.length>0)&&
  [basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision)&&
  (!Object.hasOwn(basis,'protectedLedgerView')&&!Object.hasOwn(basis,'protectedComparisonProfile')||
   basis.protectedLedgerView===recognitionApplicationScopedListView&&basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile);
}
export function bindApplicationScopedList(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!basisCurrent(source,basis))return null;
 try {
  const {text,syntax,lexical,incomplete,numbers,wordNumbers}=source.evidence;
  if(!potentialApplicationScopedList(text)||incomplete.length||syntax.length!==1||syntax[0]?.kind!=='quote'||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
  budget.tick(text.length+lexical.length+numbers.length+wordNumbers.length);
  const core=recognitionExplicitListCore.exec(text),quote=syntax[0],name={start:quote.start+1,end:quote.end-1};
  if(!core?.groups||core[0].length>=quote.start||!lexical.some(x=>x.kind==='action'&&x.key==='read'&&x.end<=core[0].length&&text.slice(x.start,x.end).toLowerCase()==='список'))return null;
  const expr=scopedSuffix.exec(text.slice(core[0].length,quote.start));
  if(!expr?.groups?.role||expr.index>0&&!/\s/u.test(text[core[0].length+expr.index]!))return null;
  const label=text.slice(name.start,name.end);
  if(!label||label!==label.trim()||label.length>120||uuid.test(label)||/[\p{Cc}\p{Cf}]/u.test(label))return null;
  const surface=(core.groups.direct??core.groups.included??core.groups.metric)!.toLowerCase(),metric:'income'|'expenses'=surface==='расходных'||surface==='расходах'||surface==='расходам'?'expenses':'income';
  const before=trim(text,core[0].length,core[0].length+expr.index),after=trim(text,quote.end,text.length);
  let periodSpan:Span;
  if(before.start<before.end){
   if(!/^[.!?]?$/u.test(text.slice(after.start,after.end)))return null;periodSpan=before;
  }else{
   if(after.start===quote.end||after.start===after.end||!gap.test(text.slice(quote.end,after.start)))return null;periodSpan=after;
  }
  const scopeText=expr.groups.role.toLowerCase(),kind:Scope['kind']=scopeText==='банку'?'bank':scopeText==='категории'?'category':'merchant';
  const entities=lexical.filter(x=>x.kind==='entity');
  if(entities.some(x=>!x.quoted||!inside(name,x)))return null;
  const full=entities.filter(x=>same(x,name));
  let value=label,caption=label;
  if(kind==='category'){
   const names=bindRecognitionCatalogNames(source,source.frame,budget),m=names.mentions[0],hit=full[0];
   if(!names.scanComplete||names.mentions.length!==1||m?.status!=='bound_name'||m.role!=='category'||m.parentId||!same(m.quote,quote)||
    full.length!==1||!hit||hit.entityRef!==m.entityId||!uuid.test(m.entityId)||!recognitionCatalogQuotedRoot(source,hit,metric==='expenses'?'expense':'income',budget))return null;
   value=m.entityId;
  }else{
   // A registered bank or authored exact merchant is not an account, category
   // or counterparty selector. Catalog collisions never silently change scope.
   if(full.length)return null;
   if(kind==='bank'){
    const bank=literalReadFilter('bank',label)?.bankId;
    if(!isRecognitionLedgerBank(bank))return null;value=bank;caption=recognitionLedgerBankLabel(bank as RecognitionLedgerBank);
   }
  }
  const period=readRecognitionScopedListPeriod(source,basis,{id:'explicit-scoped-list-period',...periodSpan},quote,budget);
  if(period.status!=='proved_period'||period.span.start!==periodSpan.start||!recognitionOperationListRange(period.period))return null;
  const scope:Scope={kind,value,label:caption};
  const node:VerifiedRecognitionNode={id:'ledger-scoped-operation-list',action:'read',subject:'report',operation:'filter',visible:true,proof:'true',
   parameters:{'analysis.metric':metric},conditions:{rows:{and:[{field:'period',op:'eq',value:period.period},{field:kind,op:'eq',value}]}},requestedOutputs:[recognitionResultKey]};
  const proof=freezeRecognitionValue({frame:source.frame,metric,period:period.period,scope,node,
   claimsDigest:recognitionDigest({frame:source.frame,metric,period:period.period,scope,core:{start:0,end:core[0].length},quote:{start:quote.start,end:quote.end},periodSpan:period.span})});
  candidates.set(proof,source);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export type ApplicationScopedListGrant=NonNullable<ReturnType<typeof bindApplicationScopedList>>;
export const currentApplicationScopedList=(proof:ApplicationScopedListGrant,source:RecognitionExtractionSource,basis:JsonObject)=>
 candidates.get(proof)===source&&proof.frame===source.frame&&basisCurrent(source,basis)&&basis.protectedLedgerView===recognitionApplicationScopedListView&&basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile;
