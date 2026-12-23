/** Fixed selection proposals: prove the entire semantics of the current text.
 * The catalogue label and the list scope are different typed operands; users
 * never supply UUIDs or an unverified "selection". */
import type {NextChange} from '../../../packages/analyzer/src/next/change.ts';
import {parseNextChange} from '../../../packages/analyzer/src/next/change.ts';
import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionProposalPolicy} from './analyzer-recognition-proposal-policy.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import type {RelationSelectionKind} from './analyzer-recognition-relation-selection-source.ts';
export type {RelationSelectionKind};
import {recognitionPreviewStep,recognitionFixedProposalPreview,recognitionRelationProposalPreview,recognitionApplicationRelationSelectionView,recognitionUnifiedProtectedComparisonProfile} from './analyzer-recognition-read-contract.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
export type SelectedProposal=Extract<NextChange,{kind:'split_purchase'|'link_refund'|'selected_shop_rule'|'categorize_purchases'|'similar_purchase_category'|'register_selected_counterparty'|'remember_answer'|'apply_rule'}>;
const label='«([^«»\\r\\n]{1,160})»',list='из (?:последнего|предыдущего) списка',
 amount='((?:0|[1-9][0-9]{0,15}|[1-9][0-9]{0,2}(?:[ \\u00a0\\u202f][0-9]{3})+)(?:[,.][0-9]{1,2})?) +(?:₽|RUB|руб(?:ля|лей|ль)?\\.?)';
const closed=(s:string)=>new RegExp('^'+s+'[.!]?$(?![\\s\\S])','iu');
const apply=closed('(?:проверь|примени|применить) правило '+label+' (?:к операциям|для операций) '+list),
 category=closed('(?:назначь|назначить|поставь|поставить) покупкам '+list+' категорию '+label+'(?: и подкатегорию '+label+')?'),
 shop=closed('(?:все )?будущие покупки в магазине '+list+' (?:относить|относи) к категории '+label),
 split=closed('(?:раздели|разделить) покупку '+list+': (.+?)'),
 part=new RegExp(label+' +[—–-] +'+amount,'iyu'),
 refund=closed('(?:свяжи|связать) возврат с покупкой '+list+' (?:на сумму '+amount+'|на полную сумму возврата)'),
 similar=closed('(?:назначь|назначить) похожим покупкам '+list+' категорию подтвержд[её]нного образца'),
 remember=closed('(?:запомни|создай|создать) будущее правило '+label+' по операциям '+list+': (?:назначь|назначить) (категорию|контрагента) '+label),
 register=closed('(?:зарегистрируй|зарегистрировать) получателя '+label+' для переводов '+list+' и создай правило для будущих переводов');
export const selectedProposalNodeId=recognitionPreviewStep(recognitionFixedProposalPreview);
export const relationProposalNodeId=recognitionPreviewStep(recognitionRelationProposalPreview);
export const selectedProposalRelation=(c:SelectedProposal):RelationSelectionKind|null=>c.kind==='link_refund'?'purchase_refund':c.kind==='register_selected_counterparty'?'bank_transfer':null;
export function isRelationSelectionParent(expected:{protectedLedgerView?:unknown;protectedComparisonProfile?:unknown}):boolean{
 // This is a cheap admission prefilter only. The nominal reader must still
 // validate the dedicated profile, subtype, physical scope and signed lease.
 return expected.protectedLedgerView===recognitionApplicationRelationSelectionView&&expected.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile;
}
export function explicitRecognitionFixedProposal(text:string):SelectedProposal|null{
 if(text.length>2400||/[\u0000-\u001f\u007f]/u.test(text))return null;
 let m,raw:SelectedProposal;
 try{
  if((m=apply.exec(text)))raw={kind:'apply_rule',name:m[1]!};
  else if((m=category.exec(text)))raw={kind:'categorize_purchases',category:m[1]!,subcategory:m[2]??null};
  else if((m=shop.exec(text)))raw={kind:'selected_shop_rule',category:m[1]!};
  else if((m=split.exec(text))){
   const body=m[1]!,parts=[];let at=0;
   while(at<body.length){
    part.lastIndex=at;const p=part.exec(body);if(!p)return null;
    const minor=calculatorRublesMinor(p[2]!);if(BigInt(minor)<=0n)return null;
    parts.push({category:p[1]!,amountMinor:minor});at=part.lastIndex;
    if(at===body.length)break;const sep=/ *; */yu;sep.lastIndex=at;if(!sep.test(body)||sep.lastIndex===body.length)return null;at=sep.lastIndex;
   }
   raw={kind:'split_purchase',parts};
  }else if((m=refund.exec(text)))raw={kind:'link_refund',amountMinor:m[1]?calculatorRublesMinor(m[1]):null};
  else if(similar.test(text))raw={kind:'similar_purchase_category'};
  else if((m=remember.exec(text)))raw={kind:'remember_answer',name:m[1]!,assignments:m[2]!.toLocaleLowerCase('ru-RU')==='категорию'?{categoryName:m[3]!}:{counterpartyName:m[3]!}};
  else if((m=register.exec(text)))raw={kind:'register_selected_counterparty',name:m[1]!};
  else return null;
  if(!recognitionProposalPolicy(raw.kind)?.fixedSelectionRequired)return null;
  return parseNextChange(raw) as SelectedProposal;
 }catch(error){if(error instanceof TypeError)return null;throw error;}
}
export function recognitionFixedProposalNode(text:string){
 const c=explicitRecognitionFixedProposal(text);if(!c)return null;
 const inputs:JsonObject={};
 for(const [k,v] of Object.entries(c))if(k!=='kind')inputs['change.'+k]=k==='parts'?
  (v as Extract<SelectedProposal,{kind:'split_purchase'}>['parts']).map(p=>({'change.parts.category':p.category,'change.parts.amountMinor':p.amountMinor})):k==='assignments'?
  Object.fromEntries(Object.entries(v).map(([field,val])=>['change.assignments.'+field,val])):v;
 return {id:selectedProposalRelation(c)?relationProposalNodeId:selectedProposalNodeId,action:'propose_change',subject:'change',operation:c.kind,visible:true,proof:'true' as const,parameters:inputs,requestedOutputs:[recognitionResultKey]};
}
