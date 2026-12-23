import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {bindRecognitionExpenseCategoryScope,isIssuedRecognitionExpenseCategoryScope} from './analyzer-recognition-expense-category-scope.ts';
import type {ExpenseCategoryScope} from './analyzer-recognition-expense-category-scope.ts';
import {bindRecognitionExpenseSubcategoryCandidate,expenseCategoryQuery} from './analyzer-recognition-expense-subcategory-candidate.ts';
import {isIssuedRecognitionExpenseSubcategoryScope} from './analyzer-recognition-expense-subcategory-scope.ts';
import type {ExpenseSubcategoryScope} from './analyzer-recognition-expense-subcategory-scope.ts';
import {readRecognitionExpenseCategoryPeriod,readRecognitionSubcategoryBreakdownPeriod} from './analyzer-recognition-ledger-binding.ts';
import {bindRecognitionSubcategoryBreakdownScope,isIssuedRecognitionSubcategoryBreakdownScope} from './analyzer-recognition-subcategory-breakdown-scope.ts';
import type {ExpenseSubcategoryBreakdownScope} from './analyzer-recognition-subcategory-breakdown-scope.ts';
import {verifiedExpenseSubcategoryGroupValues} from './analyzer-recognition-subcategory-breakdown-display.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import type {NextRecognitionStaged} from './analyzer-next-store.ts';
import {expenseCategoryAdapterVersion,recognitionHasUnfilteredLedgerScope,recognitionProtectedSubcategoryView,recognitionApplicationSubcategoryView,recognitionUnifiedProtectedComparisonProfile} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';
import {activeRecognitionCategoryChildren,bindRecognitionCategoryChildren,categoryChildrenGrantCurrent,categoryChildrenNodeId,
 recognitionCategoryChildrenAnswer,verifiesCategoryChildrenDependencies} from './analyzer-recognition-category-children.ts';
import type {CategoryChildrenGrant} from './analyzer-recognition-category-children.ts';
import {activeRecognitionCategoryOrigin,bindRecognitionCategoryOrigin,categoryOriginGrantCurrent,categoryOriginNodeId,
 recognitionCategoryOriginAnswer,verifiesCategoryOriginDependencies} from './analyzer-recognition-category-origin.ts';
import type {CategoryOriginGrant} from './analyzer-recognition-category-origin.ts';
import {activeRecognitionOperationDates,bindRecognitionOperationDates,operationDatesGrantCurrent,operationDatesNodeId,
 recognitionOperationDatesAnswer,verifiesOperationDatesDependencies} from './analyzer-recognition-operation-dates.ts';
import type {OperationDatesGrant} from './analyzer-recognition-operation-dates.ts';
import {activeRecognitionRefundOrigin,bindRecognitionRefundOrigin,refundOriginGrantCurrent,refundOriginNodeId,
 recognitionRefundOriginAnswer,verifiesRefundOriginDependencies} from './analyzer-recognition-refund-origin.ts';
import type {RefundOriginGrant} from './analyzer-recognition-refund-origin.ts';

export const expenseCategoryNodeId='ledger-expense-category';
export const expenseCategoryLocator='ledger.expense_category_observation/2';
export const expenseSubcategoryLocator='ledger.expense_subcategory_observation/1';
export const expenseSubcategoryBreakdownLocator='ledger.expense_subcategory_breakdown/1';
export const expenseCategoryUnavailable='ledger_expense_category_observation_unavailable';
const displayKey='result.display';
const amount=/^-?[1-9][0-9]{0,62}$(?![\s\S])/u;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const obj=(v:JsonValue|undefined):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);
const labelOK=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=120&&!uuid.test(v)&&v===v.trim()&&!/[\p{Cc}\p{Cf}]/u.test(v);
const format=(v:string)=>{const n=BigInt(v),p=n<0n?-n:n;return (n<0n?'−':'')+(p/100n).toLocaleString('ru-RU')+(p%100n?','+String(p%100n).padStart(2,'0'):'')+' ₽';};
type Period=Readonly<{start:string;end:string}>;
const nodeFor=(id:string,period:Period,leaf?:string,breakdown=false):VerifiedRecognitionNode=>({id:expenseCategoryNodeId,
 action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',parameters:{'analysis.metric':'expenses',
  ...(breakdown?{'analysis.grouping':'subcategory'}:{})},
 requestedOutputs:[displayKey],conditions:{rows:{and:[{field:'period',op:'eq',value:period},{field:'category',op:'eq',value:id},
  ...(leaf?[{field:'subcategory',op:'eq',value:leaf}]:[])]}}});
type NamedScope=Readonly<{category:Readonly<{id:string;name:string}>;subcategory?:Readonly<{id:string;name:string}>}>;
export type ExpenseCategoryObservationGrant=Readonly<{source:RecognitionExtractionSource;scope:NamedScope;period:Period;node:VerifiedRecognitionNode;
 proof:Readonly<{kind:'category';value:ExpenseCategoryScope}|{kind:'subcategory';value:ExpenseSubcategoryScope}|{kind:'breakdown';value:ExpenseSubcategoryBreakdownScope}>}>;
export type ExpenseCategoryGrant=ExpenseCategoryObservationGrant|CategoryChildrenGrant|CategoryOriginGrant|OperationDatesGrant|RefundOriginGrant;
export const isCategoryChildrenGrant=(g:ExpenseCategoryGrant):g is CategoryChildrenGrant=>g.proof.kind==='children';
export const isCategoryOriginGrant=(g:ExpenseCategoryGrant):g is CategoryOriginGrant=>g.proof.kind==='origin';
export const isOperationDatesGrant=(g:ExpenseCategoryGrant):g is OperationDatesGrant=>g.proof.kind==='dates';
export const isRefundOriginGrant=(g:ExpenseCategoryGrant):g is RefundOriginGrant=>g.proof.kind==='refund-origin';
const grants=new WeakMap<ExpenseCategoryObservationGrant,'fixture'|'protected_subcategory'|'application_subcategory'>();
function bindBreakdown(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,
 groups:ExpenseSubcategoryBreakdownScope,kind:'fixture'|'protected_subcategory'|'application_subcategory'){
 const period=readRecognitionSubcategoryBreakdownPeriod(source,basis,groups,budget);
 if(!period)return null;
 const grant:ExpenseCategoryObservationGrant=freezeRecognitionValue({source,scope:{category:groups.category},proof:{kind:'breakdown',value:groups},period,
  node:nodeFor(groups.category.id,period,undefined,true)});
 grants.set(grant,kind);
 return grant;
}
/** Only the scoped vocabulary survives the transition from fixture observation to
 * a protected view. A caller cannot turn the fixture grant into this proof. */
export function bindRecognitionProtectedSubcategory(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(basis.protectedLedgerView!==recognitionProtectedSubcategoryView||Object.hasOwn(basis,'expenseCategoryAdapter')||
    basis.checkpointHead!==null||basis.checkpointMac!==null||basis.certificate!==recognitionDigest(null))return null;
 const groups=bindRecognitionSubcategoryBreakdownScope(source,basis,budget);
 return groups&&bindBreakdown(source,basis,budget,groups,'protected_subcategory');
}
/** Probe the whole source before stamping; the returned candidate is not executable
 * unless it is re-issued on the current application's signed profile and source. */
export function bindApplicationSubcategory(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(Object.hasOwn(basis,'expenseCategoryAdapter')||basis.checkpointHead!==null||basis.checkpointMac!==null||basis.certificate!==recognitionDigest(null)||
   Object.hasOwn(basis,'protectedLedgerView')&&(basis.protectedLedgerView!==recognitionApplicationSubcategoryView||
    basis.protectedComparisonProfile!==recognitionUnifiedProtectedComparisonProfile))return null;
 const groups=bindRecognitionSubcategoryBreakdownScope(source,basis,budget);
 return groups&&bindBreakdown(source,basis,budget,groups,'application_subcategory');
}
export const isRecognitionProtectedSubcategoryGrant=(g:ExpenseCategoryObservationGrant)=>grants.get(g)==='protected_subcategory'||grants.get(g)==='application_subcategory';
export const isApplicationSubcategoryGrant=(g:ExpenseCategoryObservationGrant)=>grants.get(g)==='application_subcategory';
export const expenseCategoryObservationKind=(leaf:boolean,breakdown=false)=>breakdown?
 {locator:expenseSubcategoryBreakdownLocator,flow:'expense_subcategory_breakdown'}:leaf?{locator:expenseSubcategoryLocator,flow:'expense_subcategory_observation'}:
 {locator:expenseCategoryLocator,flow:'expense_category_observation'};
export function bindRecognitionExpenseCategoryGrant(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):ExpenseCategoryGrant|null{
 if(basis.expenseCategoryAdapter!==expenseCategoryAdapterVersion||basis.globalScope!=='unfiltered'||
    basis.checkpointHead!==null||basis.checkpointMac!==null||basis.certificate!==recognitionDigest(null)||source.evidence.incomplete.length)return null;
 const children=source.evidence.syntax.length===1?bindRecognitionCategoryChildren(source,basis,budget):null;
 if(children)return children;
 const origin=source.evidence.syntax.length===2?bindRecognitionCategoryOrigin(source,basis,budget):null;
 if(origin)return origin;
 const dates=source.evidence.syntax.length===0?bindRecognitionOperationDates(source,basis,budget):null;
 if(dates)return dates;
 const refund=source.evidence.syntax.length===0?bindRecognitionRefundOrigin(source,basis,budget):null;
 if(refund)return refund;
 const leaf=source.evidence.syntax.length===2?bindRecognitionExpenseSubcategoryCandidate(source,basis,budget):null;
 const groups=source.evidence.syntax.length===1&&source.evidence.lexical.some(x=>x.kind==='enum'&&x.key==='analysis.grouping.subcategory')?
  bindRecognitionSubcategoryBreakdownScope(source,basis,budget):null;
 if(groups)return bindBreakdown(source,basis,budget,groups,'fixture');
 let grant:ExpenseCategoryObservationGrant;
 if(leaf){
  const {scope:s,period}=leaf;
  if(!labelOK(s.categoryName)||!labelOK(s.subcategoryName))return null;
  grant=freezeRecognitionValue({source,scope:{category:{id:s.categoryId,name:s.categoryName},subcategory:{id:s.subcategoryId,name:s.subcategoryName}},
    proof:{kind:'subcategory',value:s},period,node:nodeFor(s.categoryId,period,s.subcategoryId)});
 }else{
  const scope=bindRecognitionExpenseCategoryScope(source,basis,budget),period=scope&&readRecognitionExpenseCategoryPeriod(source,basis,scope,budget);
  if(!scope||!period)return null;
  grant=freezeRecognitionValue({source,scope:{category:scope.category},proof:{kind:'category',value:scope},period,node:nodeFor(scope.category.id,period)});
 }
 grants.set(grant,'fixture');return grant;
}
export function expenseCategoryGrantCurrent(g:ExpenseCategoryGrant,basis:JsonObject){
 if(isCategoryChildrenGrant(g))return categoryChildrenGrantCurrent(g,basis);
 if(isCategoryOriginGrant(g))return categoryOriginGrantCurrent(g,basis);
 if(isOperationDatesGrant(g))return operationDatesGrantCurrent(g,basis);
 if(isRefundOriginGrant(g))return refundOriginGrantCurrent(g,basis);
 const origin=grants.get(g);
 if(origin==='application_subcategory')return g.proof.kind==='breakdown'&&basis.protectedLedgerView===recognitionApplicationSubcategoryView&&
  basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile&&!Object.hasOwn(basis,'expenseCategoryAdapter')&&
  isIssuedRecognitionSubcategoryBreakdownScope(g.proof.value,g.source,basis);
 if(origin==='protected_subcategory')return g.proof.kind==='breakdown'&&basis.protectedLedgerView===recognitionProtectedSubcategoryView&&
  !Object.hasOwn(basis,'expenseCategoryAdapter')&&isIssuedRecognitionSubcategoryBreakdownScope(g.proof.value,g.source,basis);
 return origin==='fixture'&&basis.expenseCategoryAdapter===expenseCategoryAdapterVersion&&
  (g.proof.kind==='breakdown'?isIssuedRecognitionSubcategoryBreakdownScope(g.proof.value,g.source,basis):
   g.proof.kind==='subcategory'?isIssuedRecognitionExpenseSubcategoryScope(g.proof.value,g.source,basis):
   isIssuedRecognitionExpenseCategoryScope(g.proof.value,g.source,basis));
}
export function recognitionExpenseCategoryAnswer(stage:NextRecognitionStaged,expected?:ExpenseCategoryGrant):Answer|null{
 if(expected&&isCategoryChildrenGrant(expected))return recognitionCategoryChildrenAnswer(stage,expected);
 if(expected&&isCategoryOriginGrant(expected))return recognitionCategoryOriginAnswer(stage,expected);
 if(expected&&isOperationDatesGrant(expected))return recognitionOperationDatesAnswer(stage,expected);
 if(expected&&isRefundOriginGrant(expected))return recognitionRefundOriginAnswer(stage,expected);
 if(!expected&&stage.outcomes.some(o=>o.nodes?.some(n=>n.id===refundOriginNodeId)))return recognitionRefundOriginAnswer(stage);
 if(!expected&&stage.outcomes.some(o=>o.nodes?.some(n=>n.id===operationDatesNodeId)))return recognitionOperationDatesAnswer(stage);
 if(!expected&&stage.outcomes.some(o=>o.nodes?.some(n=>n.id===categoryOriginNodeId)))return recognitionCategoryOriginAnswer(stage);
 if(!expected&&stage.outcomes.some(o=>o.nodes?.some(n=>n.id===categoryChildrenNodeId)))return recognitionCategoryChildrenAnswer(stage);
 const o=stage.outcomes.length===1?stage.outcomes[0]:undefined,n=o?.nodes?.length===1?o.nodes[0]:undefined,e=stage.execution;
 const root=e?.outputs.length===1?e.outputs[0]:undefined,out=root?.outputs.length===1?root.outputs[0]:undefined;
 if(!n||!e||!root||!out||!digest(stage.planDigest)||n.id!==expenseCategoryNodeId||o?.id!==n.id||o.status!=='semantic_ready'||
  !same(Object.keys(o).sort(),['id','nodes','status'])||root.id!==n.id||out.key!==displayKey||e.status!==root.status||
  !same(e.nodeStates,[[n.id,root.status]])||e.metrics.invocations!==1||e.metrics.materializations!==0||expected&&!same(expected.node,n))return null;
 const rows=n.conditions?.rows;
 if(!Array.isArray(rows?.and)||rows.and.length!==2&&rows.and.length!==3)return null;
 const [p,c,s]=rows.and,subcategory=rows.and.length===3&&obj(s)?s.value:undefined;
 if(!obj(p)||!obj(p.value)||!obj(c)||typeof c.value!=='string'||!uuid.test(c.value)||
    rows.and.length===3&&(typeof subcategory!=='string'||!uuid.test(subcategory)||subcategory===c.value))return null;
 const leaf=typeof subcategory==='string'?subcategory:undefined,breakdown=n.parameters?.['analysis.grouping']==='subcategory';
 const {start,end}=p.value;
 if(typeof start!=='string'||typeof end!=='string'||end<=start||breakdown&&!!leaf||!same(n,nodeFor(c.value,{start,end},leaf,breakdown)))return null;
 const f=out.fact;
 try{
  dateFact({precision:'day',date:start});dateFact({precision:'day',date:end});
  const predicate=expenseCategoryQuery({start,end},c.value,leaf,breakdown),through=predicate.filter.through;
  if(e.status==='unavailable'&&same(f,{quality:'unavailable',reason:expenseCategoryUnavailable}))
   return {registryVersion,mode:'unavailable',text:breakdown?'Не удалось подтвердить расходы по подкатегориям указанной категории и периода.':leaf?'Не удалось подтвердить сумму расходов для указанной подкатегории и периода.':'Не удалось подтвердить сумму расходов для указанной категории и периода.'};
  if(e.status!=='partial'||f.quality!=='partial'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible||
     !obj(f.value)||!('output' in f)||f.output!==displayKey||!('producer' in f)||f.producer!==n.id)return null;
  const {label,count,totalMinor,categoryLabel,groups}=f.value;
  if(!labelOK(label)||expected&&label!==(expected.scope.subcategory??expected.scope.category).name||
     leaf&&(!labelOK(categoryLabel)||expected&&categoryLabel!==expected.scope.category.name)||
     typeof count!=='number'||!Number.isSafeInteger(count)||count<=0||count>1000||
     typeof totalMinor!=='string'||!amount.test(totalMinor)||!same(f.value,{label,count,totalMinor,...(leaf?{categoryLabel}:{}),...(breakdown?{groups}:{})}))return null;
  const partition=breakdown?verifiedExpenseSubcategoryGroupValues(groups,totalMinor):null;
  if(breakdown&&!partition)return null;
  const v=f.provenance;
  if(!digest(v.basisDigest)||!('basisDigest' in f)||f.basisDigest!==v.basisDigest||!digest(v.dependencyDigest)||!digest(v.fileDigest)||!digest(v.contributorDigest)||
    !same(v,{...expenseCategoryObservationKind(!!leaf,breakdown),owner:'ledger',unit:'RUB',quality:'observed',
     period:{start,end},queryDigest:recognitionDigest(predicate),scopeDigest:recognitionDigest(rows),basisDigest:v.basisDigest,
     planDigest:stage.planDigest,registryHash:recognitionWire.registryHash,dependencyDigest:v.dependencyDigest,fileDigest:v.fileDigest,
     contributorDigest:v.contributorDigest,stepId:n.id}))return null;
  if(partition)return {registryVersion,mode:'deterministic',text:`Расходы по подкатегориям категории «${label}» за ${start} – ${through}: `+
   partition.map(row=>`${row.label}: ${format(row.amountMinor)}`).join('; ')+`. Итого: ${format(totalMinor)}. Полнота выписок не подтверждена.`};
  const scope=leaf?`подкатегории «${label}» категории «${categoryLabel}»`:`категории «${label}»`;
  return {registryVersion,mode:'deterministic',text:`Расходы в ${scope} за ${start} – ${through}: ${format(totalMinor)} по ${count} учтённым операциям. Полнота выписок не подтверждена.`};
 }catch{return null;}
}

export function verifiesRecognitionExpenseCategoryDependencies(stage:NextRecognitionStaged,transactions:readonly string[],files:readonly string[],basis:JsonObject):boolean{
 if(stage.outcomes.some(o=>o.nodes?.some(n=>n.id===categoryOriginNodeId)))return verifiesCategoryOriginDependencies(stage,transactions,files,basis);
 if(stage.outcomes.some(o=>o.nodes?.some(n=>n.id===operationDatesNodeId)))return verifiesOperationDatesDependencies(stage,transactions,files,basis);
 if(stage.outcomes.some(o=>o.nodes?.some(n=>n.id===refundOriginNodeId)))return verifiesRefundOriginDependencies(stage,transactions,files,basis);
 if(stage.outcomes.some(o=>o.nodes?.some(n=>n.id===categoryChildrenNodeId)))return verifiesCategoryChildrenDependencies(stage,transactions,files,basis);
 if(basis.expenseCategoryAdapter!==expenseCategoryAdapterVersion||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis))return false;
 const f=stage.execution?.outputs[0]?.outputs[0]?.fact;
 if(!f)return false;
 if(f.quality==='unavailable')return !transactions.length&&!files.length;
 const sorted=(ids:readonly string[])=>ids.length<=1000&&ids.every(id=>uuid.test(id))&&same(ids,[...new Set(ids)].sort());
 return f.quality==='partial'&&transactions.length>0&&sorted(transactions)&&sorted(files)&&f.provenance.basisDigest===recognitionDigest(basis)&&
  f.provenance.dependencyDigest===recognitionDigest(transactions)&&f.provenance.fileDigest===recognitionDigest(files);
}

/** A final locked identity check, never a search by user-supplied UUID. */
export async function activeRecognitionExpenseCategory(db:PoolClient,ownerId:string,g:ExpenseCategoryGrant,stage?:NextRecognitionStaged,basis?:JsonObject){
 if(isCategoryOriginGrant(g))return !!stage&&!!basis&&await activeRecognitionCategoryOrigin(db,ownerId,g,basis,stage);
 if(isOperationDatesGrant(g))return !!stage&&!!basis&&await activeRecognitionOperationDates(db,ownerId,g,basis,stage);
 if(isRefundOriginGrant(g))return !!stage&&!!basis&&await activeRecognitionRefundOrigin(db,ownerId,g,basis,stage);
 if(isCategoryChildrenGrant(g))return !!stage&&await activeRecognitionCategoryChildren(db,ownerId,g,stage);
 const {category,subcategory}=g.scope;
 const ids=subcategory?[category.id,subcategory.id]:[category.id];
 const {rows}=await db.query('SELECT id,name,role,hidden,parent_id FROM finance.category WHERE user_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR SHARE',[ownerId,ids]);
 const matches=(item:NamedScope['category'],parent:string|null)=>rows.some(row=>row.id===item.id&&row.name===item.name&&
  row.role==='expense'&&row.hidden===false&&row.parent_id===parent);
 return rows.length===ids.length&&matches(category,null)&&(!subcategory||matches(subcategory,category.id));
}
