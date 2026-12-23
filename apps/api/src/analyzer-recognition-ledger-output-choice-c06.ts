import {bindRecognitionLedgerOutputChoice,bindRecognitionLedgerOutputChoiceSegment,isRecognitionLedgerOutputChoice,readRecognitionStandaloneStatisticPeriod} from './analyzer-recognition-ledger-binding.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {ledgerMerchantRegroupSource} from './analyzer-recognition-ledger-regroup.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
export const recognitionLedgerOutputChoiceVersion='cashneuro-recognition-ledger-output-choice/1' as const;
export const recognitionOperationListMaxDays=366;
export type RecognitionLedgerOutputChoiceSelector=Readonly<{metric:'expenses'|'income';period:Readonly<{start:string;end:string}>}>;
export type RecognitionLedgerOutputSelection='total'|'rows'|'merchant_groups';
export const recognitionLedgerOutputChoiceRowsNotice='ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED';
const invalidChars=/[\r\n\v\f\p{Cf}]/u;
const h='[ \\t\\u00a0\\u202f]';
const outputReply=new RegExp(`^${h}*(?:(?<total>(?:общ(?:ая|ую)${h}+)?сумм[ау])|(?<rows>список(?:${h}+операций)?))[.!?]?${h}*$`,'iu');
export const recognitionExplicitListCore=new RegExp(`^${h}*(?:(?:покажи(?:те)?|выведи(?:те)?|отобрази(?:те)?)${h}+)?список${h}+(?:(?<direct>расходных|доходных)${h}+операций|операций(?:,${h}*учт[её]нных${h}+в${h}+(?<included>расходах|доходах)|${h}+по${h}+(?<metric>расходам|доходам)))${h}+`,'iu');
const complete=(basis:JsonObject)=>basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  pgRevision(basis.accessRevision)&&pgRevision(basis.dataRevision)&&pgRevision(basis.erasureRevision)&&
  basis.registryVersion===recognitionWire.registry.version&&basis.registryHash===recognitionWire.registryHash&&
  typeof basis.timezone==='string'&&typeof basis.asOf==='string'&&typeof basis.ownerId==='string'&&typeof basis.generation==='string'&&
  typeof basis.chatId==='string'&&typeof basis.chatEpoch==='string';
function intact(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||!complete(basis)||source.frame.basisDigest!==recognitionDigest(basis))return false;
 const {text,lexical,syntax,incomplete}=source.evidence;
 budget.tick(text.length+lexical.length+syntax.length+1);
 return !invalidChars.test(text)&&!incomplete.length&&!syntax.length&&!lexical.some(x=>x.kind==='entity'||x.quoted);
}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
export function recognitionOperationListRange(value:unknown){
 if(!record(value)||Object.keys(value).length!==2||typeof value.start!=='string'||typeof value.end!=='string'||
  !/^(?!0000)\d{4}-\d{2}-\d{2}$(?![\s\S])/u.test(value.start)||!/^(?!0000)\d{4}-\d{2}-\d{2}$(?![\s\S])/u.test(value.end)||value.end<=value.start)return null;
 try{
  dateFact({precision:'day',date:value.start});dateFact({precision:'day',date:value.end});
  if((Date.parse(value.end)-Date.parse(value.start))/86400000>recognitionOperationListMaxDays)return null;
  return {from:value.start,through:new Date(Date.parse(value.end)-86400000).toISOString().slice(0,10)};
 }catch{return null;}
}
export function isRecognitionLedgerOutputChoiceSelector(v:unknown):v is RecognitionLedgerOutputChoiceSelector{
 return record(v)&&Object.keys(v).length===2&&(v.metric==='expenses'||v.metric==='income')&&!!recognitionOperationListRange(v.period);
}
type LedgerChoiceProof=NonNullable<ReturnType<typeof bindRecognitionLedgerOutputChoice>>;
const choiceClaims=(source:RecognitionExtractionSource,proof:LedgerChoiceProof)=>{
 if(!isRecognitionLedgerOutputChoice(proof,source)||!recognitionOperationListRange(proof.period))return null;
 const selector=freezeRecognitionValue({metric:proof.metric,period:proof.period});
 const claimsDigest=recognitionDigest({frame:source.frame,selector,operator:proof.operator,mention:proof.mention,period:proof.periodSpan});
 return freezeRecognitionValue({selector,claimsDigest});
};
export function bindRecognitionLedgerOutputChoiceOpening(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 try{
  if(!intact(source,basis,budget))return null;
  const proof=bindRecognitionLedgerOutputChoice(source,basis,budget);
  return proof?choiceClaims(source,proof):null;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
/** Same native draft fields and closed alternatives, proved on an exact
 * physical prefix rather than by reissuing a synthetic ledger question. */
export function bindRecognitionLedgerOutputChoiceOpeningSegment(source:RecognitionExtractionSource,basis:JsonObject,
 segment:Parameters<typeof bindRecognitionLedgerOutputChoiceSegment>[2],budget:RecognitionWorkBudget){
 try{
  if(!intact(source,basis,budget))return null;
  const proof=bindRecognitionLedgerOutputChoiceSegment(source,basis,segment,budget);
  const inside=(span:LedgerChoiceProof['operator'])=>segment.start<=span.start&&span.start<span.end&&span.end<=segment.end;
  if(!proof||![proof.operator,proof.mention,proof.periodSpan].every(inside))return null;
  const claims=choiceClaims(source,proof);
  return claims?freezeRecognitionValue({...claims,operator:proof.operator,mention:proof.mention,periodSpan:proof.periodSpan}):null;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function classifyRecognitionLedgerOutputChoiceReply(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionLedgerOutputSelection|null{
 try{
  if(source.evidence.text.length>64||!intact(source,basis,budget))return null;
  if(basis.ownedChoiceMerchantGroups===true){
   const {text,lexical,numbers,wordNumbers}=source.evidence,request=ledgerMerchantRegroupSource(text);
   // No population/result exists yet: an explicit prior sum, subset,
   // single merchant, comparison or extra modifier cannot be implied.
   return request&&!request.target&&!numbers.length&&!wordNumbers.length&&lexical.some(x=>
    x.kind==='enum'&&x.key==='analysis.grouping.merchant'&&x.start===request.dimension.start&&x.end===request.dimension.end)?
     'merchant_groups':null;
  }
  const group=outputReply.exec(source.evidence.text)?.groups;
  return group?.total?'total':group?.rows?'rows':null;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function bindRecognitionExplicitOperationList(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 try{
  const text=source.evidence.text;
  if(text.length>512||!intact(source,basis,budget))return null;
  const core=recognitionExplicitListCore.exec(text);
  if(!core?.groups)return null;
  const span={start:core[0].length,end:text.length};
  const listAtom=source.evidence.lexical.some(x=>x.kind==='action'&&x.key==='read'&&x.end<=span.start&&text.slice(x.start,x.end).toLowerCase()==='список');
  if(!listAtom)return null;
  const parsed=readRecognitionStandaloneStatisticPeriod(source,basis,{id:'operation-list-period',...span},budget);
  if(parsed.status!=='proved_period'||parsed.span.start!==span.start||!recognitionOperationListRange(parsed.period))return null;
  const surface=(core.groups.direct??core.groups.included??core.groups.metric)!.toLowerCase();
  const selector=freezeRecognitionValue({metric:surface==='расходных'||surface==='расходах'||surface==='расходам'?'expenses':'income',period:parsed.period} satisfies RecognitionLedgerOutputChoiceSelector);
  return freezeRecognitionValue({selector,claimsDigest:recognitionDigest({frame:source.frame,selector,core:{start:0,end:span.start},period:parsed.span})});
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
