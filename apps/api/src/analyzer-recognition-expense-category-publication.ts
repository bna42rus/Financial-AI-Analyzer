import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {readCapability,registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {bindRecognitionExpenseCategoryScope,isIssuedRecognitionExpenseCategoryScope} from './analyzer-recognition-expense-category-scope.ts';
import type {ExpenseCategoryScope} from './analyzer-recognition-expense-category-scope.ts';
import {readRecognitionExpenseCategoryPeriod} from './analyzer-recognition-ledger-binding.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import type {NextRecognitionStaged} from './analyzer-next-store.ts';
import {expenseCategoryAdapterVersion,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

export const expenseCategoryNodeId='ledger-expense-category';
export const expenseCategoryLocator='ledger.expense_category_observation/2';
export const expenseCategoryUnavailable='ledger_expense_category_observation_unavailable';
const displayKey='result.display';
const amount=/^-?[1-9][0-9]{0,62}$(?![\s\S])/u;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const obj=(v:JsonValue|undefined):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);
const labelOK=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=120&&!uuid.test(v)&&v===v.trim()&&!/[\p{Cc}\p{Cf}]/u.test(v);
const format=(v:string)=>{const n=BigInt(v),p=n<0n?-n:n;return (n<0n?'−':'')+(p/100n).toLocaleString('ru-RU')+(p%100n?','+String(p%100n).padStart(2,'0'):'')+' ₽';};
type Period=Readonly<{start:string;end:string}>;
const nodeFor=(id:string,period:Period):VerifiedRecognitionNode=>({id:expenseCategoryNodeId,
 action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',parameters:{'analysis.metric':'expenses'},
 requestedOutputs:[displayKey],conditions:{rows:{and:[{field:'period',op:'eq',value:period},{field:'category',op:'eq',value:id}]}}});
export type ExpenseCategoryGrant=Readonly<{source:RecognitionExtractionSource;scope:ExpenseCategoryScope;period:Period;node:VerifiedRecognitionNode}>;
const grants=new WeakSet<ExpenseCategoryGrant>();
export function bindRecognitionExpenseCategoryGrant(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):ExpenseCategoryGrant|null{
 if(basis.expenseCategoryAdapter!==expenseCategoryAdapterVersion||basis.globalScope!=='unfiltered'||
    basis.checkpointHead!==null||basis.checkpointMac!==null||basis.certificate!==recognitionDigest(null)||source.evidence.incomplete.length)return null;
 const scope=bindRecognitionExpenseCategoryScope(source,basis,budget),period=scope&&readRecognitionExpenseCategoryPeriod(source,basis,scope,budget);
 if(!scope||!period)return null;
 const grant=freezeRecognitionValue({source,scope,period,node:nodeFor(scope.category.id,period)});grants.add(grant);return grant;
}
export function expenseCategoryGrantCurrent(g:ExpenseCategoryGrant,basis:JsonObject){
 return grants.has(g)&&isIssuedRecognitionExpenseCategoryScope(g.scope,g.source,basis)&&basis.expenseCategoryAdapter===expenseCategoryAdapterVersion;
}
export function recognitionExpenseCategoryAnswer(stage:NextRecognitionStaged,expected?:ExpenseCategoryGrant):Answer|null{
 const o=stage.outcomes.length===1?stage.outcomes[0]:undefined,n=o?.nodes?.length===1?o.nodes[0]:undefined,e=stage.execution;
 const root=e?.outputs.length===1?e.outputs[0]:undefined,out=root?.outputs.length===1?root.outputs[0]:undefined;
 if(!n||!e||!root||!out||!digest(stage.planDigest)||n.id!==expenseCategoryNodeId||o?.id!==n.id||o.status!=='semantic_ready'||
  !same(Object.keys(o).sort(),['id','nodes','status'])||root.id!==n.id||out.key!==displayKey||e.status!==root.status||
  !same(e.nodeStates,[[n.id,root.status]])||e.metrics.invocations!==1||e.metrics.materializations!==0||expected&&!same(expected.node,n))return null;
 const rows=n.conditions?.rows;
 if(!Array.isArray(rows?.and)||rows.and.length!==2)return null;
 const [p,c]=rows.and;
 if(!obj(p)||!obj(p.value)||!obj(c)||typeof c.value!=='string'||!uuid.test(c.value))return null;
 const {start,end}=p.value;
 if(typeof start!=='string'||typeof end!=='string'||end<=start||!same(n,nodeFor(c.value,{start,end})))return null;
 const f=out.fact;
 try{
  dateFact({precision:'day',date:start});dateFact({precision:'day',date:end});
  const through=new Date(Date.parse(end)-86_400_000).toISOString().slice(0,10);
  if(e.status==='unavailable'&&same(f,{quality:'unavailable',reason:expenseCategoryUnavailable}))
   return {registryVersion,mode:'unavailable',text:'Не удалось подтвердить сумму расходов для указанной категории и периода.'};
  if(e.status!=='partial'||f.quality!=='partial'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible||
     !obj(f.value)||!('output' in f)||f.output!==displayKey||!('producer' in f)||f.producer!==n.id)return null;
  const {label,count,totalMinor}=f.value;
  if(!labelOK(label)||expected&&label!==expected.scope.category.name||typeof count!=='number'||!Number.isSafeInteger(count)||count<=0||count>1000||
     typeof totalMinor!=='string'||!amount.test(totalMinor)||!same(f.value,{label,count,totalMinor}))return null;
  const predicate=readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:'expenses',filter:{from:start,through,categoryIds:[c.value]}});
  const v=f.provenance;
  if(!digest(v.basisDigest)||!('basisDigest' in f)||f.basisDigest!==v.basisDigest||!digest(v.dependencyDigest)||!digest(v.fileDigest)||!digest(v.contributorDigest)||
    !same(v,{locator:expenseCategoryLocator,owner:'ledger',flow:'expense_category_observation',unit:'RUB',quality:'observed',
     period:{start,end},queryDigest:recognitionDigest(predicate),scopeDigest:recognitionDigest(rows),basisDigest:v.basisDigest,
     planDigest:stage.planDigest,registryHash:recognitionWire.registryHash,dependencyDigest:v.dependencyDigest,fileDigest:v.fileDigest,
     contributorDigest:v.contributorDigest,stepId:n.id}))return null;
  return {registryVersion,mode:'deterministic',text:`Расходы в категории «${label}» за ${start} – ${through}: ${format(totalMinor)} по ${count} учтённым операциям. Полнота выписок не подтверждена.`};
 }catch{return null;}
}

export function verifiesRecognitionExpenseCategoryDependencies(stage:NextRecognitionStaged,transactions:readonly string[],files:readonly string[],basis:JsonObject):boolean{
 if(basis.expenseCategoryAdapter!==expenseCategoryAdapterVersion||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis))return false;
 const f=stage.execution?.outputs[0]?.outputs[0]?.fact;
 if(!f)return false;
 if(f.quality==='unavailable')return !transactions.length&&!files.length;
 const sorted=(ids:readonly string[])=>ids.length<=1000&&ids.every(id=>uuid.test(id))&&same(ids,[...new Set(ids)].sort());
 return f.quality==='partial'&&transactions.length>0&&sorted(transactions)&&sorted(files)&&f.provenance.basisDigest===recognitionDigest(basis)&&
  f.provenance.dependencyDigest===recognitionDigest(transactions)&&f.provenance.fileDigest===recognitionDigest(files);
}

/** A final locked identity check, never a search by user-supplied UUID. */
export async function activeRecognitionExpenseCategory(db:PoolClient,ownerId:string,g:ExpenseCategoryGrant){
 const {rows}=await db.query('SELECT name,role,hidden,parent_id FROM finance.category WHERE user_id=$1 AND id=$2 FOR SHARE',[ownerId,g.scope.category.id]);
 return rows.length===1&&rows[0].name===g.scope.category.name&&rows[0].role==='expense'&&rows[0].hidden===false&&rows[0].parent_id===null;
}
