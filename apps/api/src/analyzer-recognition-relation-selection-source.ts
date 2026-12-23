import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {literalReadFilter} from '../../../packages/analyzer/src/next/read-filters.ts';
import {isIssuedRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionStandaloneStatisticPeriod} from './analyzer-recognition-ledger-binding.ts';
import {recognitionOperationListRange} from './analyzer-recognition-ledger-output-choice-c06.ts';
import {recognitionApplicationRelationSelectionView,recognitionUnifiedProtectedComparisonProfile,pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';
export type RelationSelectionKind='purchase_refund'|'bank_transfer';
const h='[ \\t\\u00a0\\u202f]';
const grammar=new RegExp(`^${h}*(?:(?:покажи(?:те)?|выведи(?:те)?|отобрази(?:те)?)${h}+)?(?<list>список)${h}+(?:(?<first>покупок|возвратов)${h}+(?<join>и)${h}+(?<second>покупок|возвратов)|(?:(?:банковских)${h}+)?(?<transfer>переводов))${h}+`,'diu');
export function potentialApplicationRelationSelection(text:string){return text.length<=512&&grammar.test(text);}
const minted=new WeakMap<object,RecognitionExtractionSource>();
function basisCurrent(source:RecognitionExtractionSource,basis:JsonObject){
 return isIssuedRecognitionCatalogSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&basis.certificate===recognitionDigest(null)&&
  basis.registryHash===recognitionWire.registryHash&&basis.registryVersion===recognitionWire.registry.version&&basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  basis.checkpointHead===null&&basis.checkpointMac===null&&[basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch].every(v=>typeof v==='string'&&v.length>0)&&
  [basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision)&&
  (!Object.hasOwn(basis,'protectedLedgerView')&&!Object.hasOwn(basis,'protectedComparisonProfile')||
   basis.protectedLedgerView===recognitionApplicationRelationSelectionView&&basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile);
}
/** An explicit union of physical kinds, not an income/expense metric or a
 * hidden search for any pair fitting a later mutation. It authorizes exactly
 * one complete period for a separate, bounded read. */
export function bindApplicationRelationSelection(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!basisCurrent(source,basis))return null;
 try{
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>512||syntax.length||incomplete.length||/[\p{Cf}\r\n\v\f]/u.test(text)||lexical.some(x=>x.quoted||x.kind==='entity'))return null;
  budget.tick(text.length+lexical.length+1);
  const core=grammar.exec(text),p=core?.indices?.groups;if(!core?.groups||!p?.list)return null;
  const has=(bounds:[number,number],kind:string,key:string)=>lexical.some(x=>x.start===bounds[0]&&x.end===bounds[1]&&x.kind===kind&&x.key===key);
  if(!has(p.list,'action','read'))return null;
  let kind:RelationSelectionKind,kinds:readonly ('purchase'|'refund'|'transfer_in'|'transfer_out'|'own_transfer')[];
  if(p.first&&p.second&&p.join){
   const first=literalReadFilter('kind',text.slice(...p.first))?.kind,second=literalReadFilter('kind',text.slice(...p.second))?.kind;
   if(!first||!second||first===second||!['purchase','refund'].includes(first)||!['purchase','refund'].includes(second)||!has(p.join,'marker','and'))return null;
   kind='purchase_refund';kinds=['purchase','refund'];
  }else if(p.transfer&&has(p.transfer,'subject','transfer')){
   kind='bank_transfer';kinds=['transfer_in','transfer_out','own_transfer'];
  }else return null;
  const period=readRecognitionStandaloneStatisticPeriod(source,basis,{id:'relation-selection-period',start:core[0].length,end:text.length},budget);
  if(period.status!=='proved_period'||period.span.start!==core[0].length||!recognitionOperationListRange(period.period))return null;
  const node:VerifiedRecognitionNode={id:'ledger-relation-selection',action:'read',subject:'report',operation:'filter',visible:true,proof:'true',
   parameters:{'analysis.metric':'operation_count'},conditions:{rows:{and:[{field:'period',op:'eq',value:period.period},
    {or:kinds.map(value=>({field:'kind',op:'eq',value}))}]}},requestedOutputs:[recognitionResultKey]};
  const proof=freezeRecognitionValue({frame:source.frame,kind,kinds,period:period.period,node,claimsDigest:recognitionDigest({frame:source.frame,kind,kinds,
   period:period.period,core:{start:0,end:core[0].length},periodSpan:period.span})});minted.set(proof,source);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export type RelationSelectionGrant=NonNullable<ReturnType<typeof bindApplicationRelationSelection>>;
export const currentApplicationRelationSelection=(g:RelationSelectionGrant,source:RecognitionExtractionSource,basis:JsonObject)=>
 minted.get(g)===source&&g.frame===source.frame&&basisCurrent(source,basis)&&basis.protectedLedgerView===recognitionApplicationRelationSelectionView&&basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile;
