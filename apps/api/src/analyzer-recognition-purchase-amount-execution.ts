import {POSTGRES_BIGINT_MAX} from '../../../packages/finance-core/src/money.ts';
import { isDeepStrictEqual } from 'node:util';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { isIssuedRecognitionPurchaseAmount, recognitionPurchaseAmountVersion } from './analyzer-recognition-purchase-amount.ts';
import type { RecognitionPurchaseAmountProof } from './analyzer-recognition-purchase-amount.ts';
import type { SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

export type PurchaseAmountGrant=Readonly<{source:RecognitionExtractionSource;proof:RecognitionPurchaseAmountProof}>;
type Period=Readonly<{start:string;end:string}>;
type Entry=Readonly<{range:{from:string;through:string};period:Period}>;
export const purchaseAmountDisplayLocator='ledger.operation_amount_display/1';
export const partialPurchaseAmountNote='Полнота выписок не подтверждена; учтены только известные операции.';
const maxi=POSTGRES_BIGINT_MAX;
const minor=/^(?:0|[1-9][0-9]{0,18})$(?![\s\S])/u;
/** Recompute the signed read bounds from the typed money literal. Never
 * accept or reinterpret raw user text, a model number, or a leaf in isolation. */
export function purchaseAmountReadBounds(op:string,amount:string){
 if(typeof amount!=='string'||!minor.test(amount))return null;
 const n=BigInt(amount);if(n>maxi)return null;
 switch(op){
  case 'eq':return {amountFrom:amount,amountThrough:amount};
  case 'lt':return n===0n?null:{amountThrough:String(n-1n)};
  case 'lte':return {amountThrough:amount};
  case 'gt':return n===maxi?null:{amountFrom:String(n+1n)};
  case 'gte':return {amountFrom:amount};
  default:return null;
 }
}
/** The grant, source and fully lowered node must all belong to this same
 * guarded request. A valid financial filter alone is never authorization. */
export function verifiedPurchaseAmountQuery(grant:PurchaseAmountGrant,source:RecognitionExtractionSource,
 basis:JsonObject,plan:SealedRecognitionPlan,stepId:string,input:JsonObject,
 window:(period:Period)=>Entry|null){
 const {proof}=grant;
 if(grant.source!==source||basis.purchaseAmountAdapter!==recognitionPurchaseAmountVersion||
   !isIssuedRecognitionPurchaseAmount(proof,source,basis)||proof.node.id!==stepId||
   plan.nodes.length!==1||!isDeepStrictEqual(plan.nodes[0],proof.node)||plan.plan.steps.length!==1||
   plan.bindings.length||plan.blocked.length||plan.pruned.length||
   !isDeepStrictEqual(plan.visibleRoots,[stepId])||!isDeepStrictEqual(plan.plan.outputs,[{ref:stepId,output:recognitionResultKey}])||
   (proof.grouping!=='none'&&proof.grouping!=='operation')||(proof.view!=='purchase_sum'&&proof.view!=='purchase_list'))return null;
 const bounds=purchaseAmountReadBounds(proof.op,proof.minor);
 if(!bounds)return null;
 const filter={kind:'purchase' as const,amountBasis:'absolute_operation' as const,...bounds};
 const amountPredicate={field:'operationAmount',op:proof.op,value:{basis:'absolute_operation',unit:'RUB',minor:proof.minor}};
 const rows={and:[{field:'period',op:'eq',value:proof.period},{field:'kind',op:'eq',value:'purchase'},amountPredicate]};
 if(!isDeepStrictEqual(filter,proof.filter)||!isDeepStrictEqual(input,{
   'analysis.metric':'expenses',...(proof.grouping==='operation'?{'analysis.grouping':'operation'}:{}),rows}))return null;
 const civil=window(proof.period);
 if(!civil)return null;
 return {...civil,view:proof.view,amountPredicate,query:readCapability.parse({name:'query_finances',metric:'expenses',
  grouping:proof.grouping,comparison:'none',filter:{...civil.range,...filter}})};
}
