import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {localLedgerEvidenceIntent} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import {quotedRolePeriod} from '../../../packages/analyzer/src/next/period.ts';
import {RecognitionWorkLimit,recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {NextRecognitionPublicationContext,NextRecognitionStaged} from './analyzer-next-store.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {exactLedgerSubjectPorts} from './analyzer-recognition-exact-ledger-subject.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {pinnedLedgerSubjectBasis} from './analyzer-recognition-ledger-subject-fixture.ts';
import {operationDatesId,verifiedOperationDatesDay} from './analyzer-recognition-operation-dates-read.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {readRecognitionRefundOrigin,refundOriginMinor} from './analyzer-recognition-refund-origin-read.ts';
import type {RefundOriginScope} from './analyzer-recognition-refund-origin-read.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

export const refundOriginNodeId='ledger-refund-origin';
export const refundOriginLocator='ledger_subject.refund_origin/1';
const signature={action:'read',subject:'report',operation:'refund_origin'} as const;
const owner='ledger_source:refund_origin',sourceLabel='current_owned_confirmed_refund_allocation',unconfirmed='ledger_refund_origin_unconfirmed';
const purchaseRole='analysis.source.purchaseQuote',refundRole='analysis.source.refundQuote';
const explicitMonth=/^(\p{L}{3,16}) ([1-9][0-9]{3})$(?![\s\S])/u;
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const obj=(v:JsonValue|undefined):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nodeFor=(purchase:string,refund:string):VerifiedRecognitionNode=>({id:refundOriginNodeId,...signature,visible:true,proof:'true',
 parameters:{[purchaseRole]:purchase,[refundRole]:refund},requestedOutputs:[recognitionResultKey]});
export type RefundOriginGrant=Readonly<{source:RecognitionExtractionSource;scope:RefundOriginScope;node:VerifiedRecognitionNode;proof:Readonly<{kind:'refund-origin'}>}>;
const grants=new WeakSet<RefundOriginGrant>();
const current=(source:RecognitionExtractionSource,basis:JsonObject)=>pinnedLedgerSubjectBasis(basis)&&isIssuedRecognitionExtractionSource(source)&&
 source.frame.basisDigest===recognitionDigest(basis);

/** Two distinct original month/year positions, never the older yearless
 * adjective fallback and never a period borrowed from the other role. */
export function bindRecognitionRefundOrigin(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RefundOriginGrant|null{
 if(!current(source,basis)||typeof basis.asOf!=='string'||typeof basis.timezone!=='string')return null;
 try{
  const {text,syntax,lexical,numbers,incomplete}=source.evidence;
  budget.tick(text.length+lexical.length+numbers.length+1);
  if(text.length>512||syntax.length||incomplete.length||/[\p{Cc}\p{Cf}]/u.test(text))return null;
  const intent=localLedgerEvidenceIntent(text),subject=intent?.action==='explain'?intent.parameters.subject:null;
  if(subject?.kind!=='refund_origin')return null;
  const {purchaseQuote,refundQuote}=subject,purchaseStart=text.indexOf(purchaseQuote),refundStart=text.lastIndexOf(refundQuote);
  if(purchaseStart<0||refundStart<=purchaseStart+purchaseQuote.length)return null;
  const today=profileCalendar(new Date(basis.asOf),basis.timezone).currentDate;
  const window=(quote:string,start:number)=>{
   const match=explicitMonth.exec(quote);if(!match)return null;
   const yearAt=start+match[1]!.length+1;
   if(!lexical.some(x=>x.kind==='enum'&&x.key.startsWith('calendar.month.')&&!x.quoted&&x.start===start&&x.end===yearAt-1)||
      !numbers.some(n=>n.start===yearAt&&n.end===start+quote.length&&!n.quoted&&n.raw===match[2]))return null;
   const range=quotedRolePeriod(quote,text,today);
   const {from,through}=range;
   return verifiedOperationDatesDay(from)&&verifiedOperationDatesDay(through)&&from.slice(0,4)===match[2]&&through.slice(0,7)===from.slice(0,7)&&
    from.slice(8)==='01'&&from<=through?{from,through}:null;
  };
  if(!verifiedOperationDatesDay(today))return null;
  const purchase=window(purchaseQuote,purchaseStart),refund=window(refundQuote,refundStart);
  if(!purchase||!refund||purchase.from>refund.through||refund.from>today)return null;
  const node=nodeFor(purchaseQuote,refundQuote),{proof:_proof,visible:_visible,requestedOutputs:_outputs,...task}=node;
  if(!same(decodeRecognitionSemantic(JSON.stringify({tasks:[task]})).tasks,[task]))return null;
  const grant=freezeRecognitionValue({source,scope:{purchase,refund,today},node,proof:{kind:'refund-origin'}} as const);
  grants.add(grant);return grant;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof RangeError||error instanceof TypeError)return null;throw error;}
}
export function refundOriginGrantCurrent(g:RefundOriginGrant,basis:JsonObject){return grants.has(g)&&current(g.source,basis);}

function stageFact(stage:NextRecognitionStaged,expected?:RefundOriginGrant){
 const o=stage.outcomes.length===1?stage.outcomes[0]:undefined,n=o?.nodes?.length===1?o.nodes[0]:undefined,e=stage.execution;
 const root=e?.outputs.length===1?e.outputs[0]:undefined,out=root?.outputs.length===1?root.outputs[0]:undefined;
 if(!o||!n||!e||!root||!out||!digest(stage.planDigest)||n.id!==refundOriginNodeId||o.id!==n.id||o.status!=='semantic_ready'||
   !same(Object.keys(o).sort(),['id','nodes','status'])||root.id!==n.id||out.key!==recognitionResultKey||e.status!==root.status||
   !same(e.nodeStates,[[n.id,root.status]])||e.metrics.invocations!==1||e.metrics.materializations!==0||expected&&!same(expected.node,n))return null;
 const purchase=n.parameters?.[purchaseRole],refund=n.parameters?.[refundRole];
 if(typeof purchase!=='string'||typeof refund!=='string'||!explicitMonth.test(purchase)||!explicitMonth.test(refund)||!same(n,nodeFor(purchase,refund)))return null;
 const f=out.fact;
 if(e.status==='unavailable'&&same(f,{quality:'unavailable',reason:unconfirmed}))return {kind:'unconfirmed' as const};
 if(e.status!=='ok'||f.quality!=='exact'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible||
   !('basisDigest' in f)||!('output' in f)||f.output!==recognitionResultKey||!('producer' in f)||f.producer!==n.id||!obj(f.value))return null;
 const {purchaseDay,refundDay,reductionMinor}=f.value;
 if(!verifiedOperationDatesDay(purchaseDay)||!verifiedOperationDatesDay(refundDay)||purchaseDay>refundDay||typeof reductionMinor!=='string'||
   !refundOriginMinor.test(reductionMinor)||expected&&(purchaseDay<expected.scope.purchase.from||purchaseDay>expected.scope.purchase.through||
    refundDay<expected.scope.refund.from||refundDay>expected.scope.refund.through||refundDay>expected.scope.today))return null;
 const value={purchaseDay,refundDay,reductionMinor};if(!same(f.value,value))return null;
 const pr=f.provenance;
 if(!digest(pr.sourceFactDigest)||!digest(pr.dependencyDigest)||!digest(pr.fileDigest)||!digest(f.basisDigest)||
    !same(pr,{locator:refundOriginLocator,owner,source:sourceLabel,planDigest:stage.planDigest,
      basisDigest:f.basisDigest,registryHash:recognitionWire.registryHash,stepId:n.id,sourceFactDigest:pr.sourceFactDigest,
      dependencyDigest:pr.dependencyDigest,fileDigest:pr.fileDigest}))return null;
 return {kind:'proved' as const,value,basisDigest:f.basisDigest,sourceFactDigest:pr.sourceFactDigest,
   dependencyDigest:pr.dependencyDigest,fileDigest:pr.fileDigest};
}
const reportRule='В отчёте по датам операций чистые расходы уменьшаются в день возврата, а не задним числом в день покупки.';
export function recognitionRefundOriginAnswer(stage:NextRecognitionStaged,expected?:RefundOriginGrant):Answer|null{
 const fact=stageFact(stage,expected);if(!fact)return null;
 if(fact.kind==='unconfirmed')return {registryVersion,mode:'unavailable',text:`${reportRule} Не удалось однозначно подтвердить один учитываемый возврат. Уточните даты; без подтверждённой связи причину не предполагаю.`};
 const {purchaseDay,refundDay,reductionMinor}=fact.value,n=BigInt(reductionMinor);
 const money=(n/100n).toLocaleString('ru-RU').replace(/\s/gu,' ')+(n%100n?','+(n%100n).toString().padStart(2,'0'):'')+' ₽';
 return {registryVersion,mode:'deterministic',text:`Подтверждена связь: покупка от ${purchaseDay}, возврат от ${refundDay}. Возврат уменьшает чистые расходы на ${money}. ${reportRule}`};
}
export function verifiesRefundOriginDependencies(stage:NextRecognitionStaged,transactions:readonly string[],files:readonly string[],basis:JsonObject){
 const fact=stageFact(stage);if(!fact||!pinnedLedgerSubjectBasis(basis))return false;
 if(fact.kind==='unconfirmed')return !transactions.length&&!files.length;
 const valid=(ids:readonly string[],cap:number)=>ids.length<=cap&&ids.every(id=>operationDatesId.test(id))&&same(ids,[...new Set(ids)].sort());
 return transactions.length>=2&&valid(transactions,32)&&valid(files,100)&&fact.basisDigest===recognitionDigest(basis)&&
  fact.dependencyDigest===recognitionDigest(transactions)&&fact.fileDigest===recognitionDigest(files);
}
export async function activeRecognitionRefundOrigin(db:PoolClient,ownerId:string,g:RefundOriginGrant,basis:JsonObject,stage:NextRecognitionStaged){
 const fact=stageFact(stage,g);
 if(!fact||!refundOriginGrantCurrent(g,basis))return false;
 const live=await readRecognitionRefundOrigin(db,ownerId,g.scope,basis,recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
 if(!refundOriginGrantCurrent(g,basis))return false;
 if(fact.kind==='unconfirmed')return live===null;
 return !!live&&fact.sourceFactDigest===live.sourceFactDigest&&same(fact.value,live.value)&&
  fact.dependencyDigest===recognitionDigest(live.transactions)&&fact.fileDigest===recognitionDigest(live.statements);
}
export function refundOriginExecutionPorts(context:NextRecognitionPublicationContext,g:RefundOriginGrant){
 return exactLedgerSubjectPorts(context,g.source,g.node,{owner,locator:refundOriginLocator,sourceLabel,unconfirmed,
  current:()=>refundOriginGrantCurrent(g,context.basis),read:(db,userId,budget)=>readRecognitionRefundOrigin(db,userId,g.scope,context.basis,budget)});
}
