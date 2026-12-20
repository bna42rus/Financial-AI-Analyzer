import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {localLedgerEvidenceIntent} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {NextRecognitionPublicationContext,NextRecognitionStaged} from './analyzer-next-store.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {bindRecognitionCategoryChildrenTarget} from './analyzer-recognition-entity-source.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import type {SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {expenseCategoryAdapterVersion,pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

export const categoryChildrenNodeId='ledger-category-children';
export const categoryChildrenLocator='ledger_subject.category_children/1';
const signature={action:'read',subject:'report',operation:'category_children'} as const;
const executionKey=recognitionExecutionKey(signature),owner='ledger_source:category_children',slot='analysis.source.categoryQuote';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const obj=(v:JsonValue|undefined):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);
const labelOK=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=120&&v===v.trim()&&!uuid.test(v)&&!/[\p{Cc}\p{Cf}]/u.test(v);
const caption=(v:string)=>v.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const maxChildren=100;
type Target=Readonly<{id:string;name:string;parentId:string|null}>;
export type CategoryChildrenGrant=Readonly<{source:RecognitionExtractionSource;scope:Readonly<{category:Target}>;period:null;
 node:VerifiedRecognitionNode;proof:Readonly<{kind:'children'}>}>;
type FactReceipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
const grants=new WeakSet<CategoryChildrenGrant>();
function basisOkay(basis:JsonObject){
 return basis.expenseCategoryAdapter===expenseCategoryAdapterVersion&&basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  basis.certificate===recognitionDigest(null)&&basis.checkpointHead===null&&basis.checkpointMac===null&&
  [basis.dataRevision,basis.accessRevision,basis.erasureRevision].every(pgRevision)&&
  [basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch].every(id=>typeof id==='string'&&id.length>0);
}
const nodeFor=(text:string):VerifiedRecognitionNode=>({id:categoryChildrenNodeId,...signature,proof:'true',visible:true,
 parameters:{[slot]:text},requestedOutputs:[recognitionResultKey]});

/** The fixture admission pins the user/session/turn. The older closed
 * source grammar only establishes what was asked; a unique current owned
 * category/leaf is proved separately by the issued catalog. */
export function bindRecognitionCategoryChildren(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):CategoryChildrenGrant|null{
 if(!basisOkay(basis)||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis))return null;
 try{
  const {text,syntax,incomplete}=source.evidence;
  budget.tick(text.length+1);
  if(text.length>512||incomplete.length||syntax.length!==1||/[\p{Cc}\p{Cf}]/u.test(text))return null;
  const q=syntax[0];if(q?.kind!=='quote')return null;
  const local=localLedgerEvidenceIntent(text);if(local?.action!=='explain')return null;
  const subject=local.parameters.subject;
  if(subject.kind!=='category_children'||subject.categoryQuote!==text.slice(q.start+1,q.end-1))return null;
  const category=bindRecognitionCategoryChildrenTarget(source,q,budget);
  if(!category||!uuid.test(category.id)||category.parentId!==null&&(!uuid.test(category.parentId)||category.parentId===category.id)||!labelOK(category.name))return null;
  const node=nodeFor(subject.categoryQuote),{proof:_proof,visible:_visible,requestedOutputs:_outputs,...task}=node;
  if(!same(decodeRecognitionSemantic(JSON.stringify({tasks:[task]})).tasks,[task]))return null;
  const grant=freezeRecognitionValue({source,scope:{category},period:null,node,proof:{kind:'children'}} as const);
  grants.add(grant);return grant;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function categoryChildrenGrantCurrent(g:CategoryChildrenGrant,basis:JsonObject){
 return grants.has(g)&&basisOkay(basis)&&isIssuedRecognitionExtractionSource(g.source)&&g.source.frame.basisDigest===recognitionDigest(basis);
}

/** Metadata only, scoped to the current authenticated owner; never loads
 * operations or statements. Parent and direct edges witness even an empty
 * known leaf. Hidden targets never bind; an owned hidden child is marked as
 * such, preserving the existing explicit category listing semantics. */
async function snapshot(db:PoolClient,ownerId:string,g:CategoryChildrenGrant){
 if(!grants.has(g))return null;
 const target=g.scope.category;
 const {rows:[current,...rows]}=await db.query(`SELECT id,name,parent_id AS "parentId",hidden FROM finance.category
  WHERE user_id=$1 AND (id=$2 OR parent_id=$2) ORDER BY (id=$2) DESC,id LIMIT $3 FOR SHARE`,[ownerId,target.id,maxChildren+2]);
 if(!same(current,{...target,hidden:false})||rows.length>maxChildren||target.parentId&&rows.length)return null;
 const seen=new Set<string>(),labels=new Set<string>(),children:{id:string;label:string;hidden:boolean}[]=[];
 for(const row of rows){
  if(typeof row.id!=='string'||!uuid.test(row.id)||row.id===target.id||row.parentId!==target.id||seen.has(row.id)||!labelOK(row.name)||typeof row.hidden!=='boolean'||labels.has(caption(row.name)))return null;
  seen.add(row.id);labels.add(caption(row.name));children.push({id:row.id,label:row.name,hidden:row.hidden});
 }
 children.sort((a,b)=>a.label.localeCompare(b.label,'ru-RU')||a.id.localeCompare(b.id));
 return freezeRecognitionValue({catalogDigest:recognitionDigest({target,children}),value:{category:target.name,
  children:children.map(({label,hidden})=>({label,hidden}))}});
}
function stageFact(stage:NextRecognitionStaged,expected?:CategoryChildrenGrant){
 const o=stage.outcomes.length===1?stage.outcomes[0]:undefined,n=o?.nodes?.length===1?o.nodes[0]:undefined,e=stage.execution;
 const root=e?.outputs.length===1?e.outputs[0]:undefined,out=root?.outputs.length===1?root.outputs[0]:undefined;
 if(!n||!e||!root||!out||!digest(stage.planDigest)||n.id!==categoryChildrenNodeId||o?.id!==n.id||o.status!=='semantic_ready'||
  !same(Object.keys(o).sort(),['id','nodes','status'])||root.id!==n.id||out.key!==recognitionResultKey||e.status!=='ok'||root.status!=='ok'||
  !same(e.nodeStates,[[n.id,'ok']])||e.metrics.invocations!==1||e.metrics.materializations!==0||expected&&!same(expected.node,n))return null;
 const q=n.parameters?.[slot],f=out.fact;
 if(!labelOK(q)||!same(n,nodeFor(q))||f.quality!=='exact'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible||
  !('basisDigest' in f)||!('output' in f)||f.output!==recognitionResultKey||!('producer' in f)||f.producer!==n.id||!obj(f.value))return null;
 const {category,children}=f.value;
 if(category!==q||!Array.isArray(children)||children.length>maxChildren||!same(f.value,{category,children}))return null;
 let prev:string|undefined;const labels=new Set<string>();
 for(const c of children){
  if(!obj(c)||!labelOK(c.label)||typeof c.hidden!=='boolean'||!same(c,{label:c.label,hidden:c.hidden})||labels.has(caption(c.label))||
    prev!==undefined&&prev.localeCompare(c.label,'ru-RU')>0)return null;
  labels.add(caption(c.label));prev=c.label;
 }
 const p=f.provenance;
 if(!digest(p.catalogDigest)||!digest(f.basisDigest)||!same(p,{locator:categoryChildrenLocator,owner,source:'current_owned_category_catalog',
   planDigest:stage.planDigest,basisDigest:f.basisDigest,registryHash:recognitionWire.registryHash,stepId:n.id,catalogDigest:p.catalogDigest}))return null;
 return {value:f.value,children:children as {label:string;hidden:boolean}[],basisDigest:f.basisDigest,catalogDigest:p.catalogDigest};
}
export function recognitionCategoryChildrenAnswer(stage:NextRecognitionStaged,g?:CategoryChildrenGrant):Answer|null{
 const f=stageFact(stage,g);if(!f)return null;
 const descriptions=f.children.map(c=>c.label+(c.hidden?' (скрыта)':''));
 return {registryVersion,mode:'deterministic',text:descriptions.length?'Дочерние категории: '+descriptions.join(', ')+'.':
  'У выбранной категории нет подкатегорий.'};
}
export function verifiesCategoryChildrenDependencies(stage:NextRecognitionStaged,transactions:readonly string[],files:readonly string[],basis:JsonObject){
 return basisOkay(basis)&&!transactions.length&&!files.length&&stageFact(stage)?.basisDigest===recognitionDigest(basis);
}
export async function activeRecognitionCategoryChildren(db:PoolClient,ownerId:string,g:CategoryChildrenGrant,stage:NextRecognitionStaged){
 const signed=stageFact(stage,g);if(!signed)return false;
 const live=await snapshot(db,ownerId,g);
 return !!live&&live.catalogDigest===signed.catalogDigest&&same(live.value,signed.value);
}

export function categoryChildrenExecutionPorts(context:NextRecognitionPublicationContext,g:CategoryChildrenGrant){
 const basis=context.basis;
 const read=new WeakMap<SealedRecognitionPlan,FactReceipt>(),verified=new WeakMap<FactReceipt,SealedRecognitionPlan>(),published=new WeakSet<SealedRecognitionPlan>();
 const fail=()=>{throw new TypeError('ANALYZER_CATEGORY_CHILDREN_PROOF_REQUIRED');};
 const live=()=>categoryChildrenGrantCurrent(g,basis);
 const accepts=(plan:SealedRecognitionPlan)=>live()&&same(plan.nodes,[g.node])&&!plan.bindings.length&&same(plan.visibleRoots,[g.node.id])&&
  plan.requestId===g.source.frame.requestId&&plan.basisDigest===g.source.frame.basisDigest&&plan.sourceDigest===g.source.frame.sourceDigest;
 const ports:Pick<RecognitionPlanPorts,'invoke'|'verifyResult'|'verifyOutput'>={
  async invoke(step,d,links,plan,budget){
   if(!accepts(plan)||d.key!==executionKey||d.owner!==owner||links.length||plan.plan.steps.length!==1||
      !same(plan.plan.steps[0],step)||recognitionStepDescriptor(plan,plan.plan.steps[0]!)!==d||read.has(plan))return fail();
   if(typeof basis.ownerId!=='string')return fail();
   const ownerId=basis.ownerId;
   const value=await context.within(db=>snapshot(db,ownerId,g));budget.tick((value?.value.children.length??0)+1);
   if(!value||!live())return fail();
   const receipt:FactReceipt=freezeRecognitionValue({stepId:g.node.id,executionKey,basisDigest:plan.basisDigest,status:'ok',
    outputs:{[recognitionResultKey]:{quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:value.value,
     provenance:{locator:categoryChildrenLocator,owner,source:'current_owned_category_catalog',catalogDigest:value.catalogDigest,
      planDigest:plan.planDigest,basisDigest:plan.basisDigest,registryHash:plan.registryHash,stepId:g.node.id}}}});
   read.set(plan,receipt);return receipt;
  },
  async verifyResult(receipt,step,d,plan){
   if(!accepts(plan)||!same(read.get(plan),receipt)||d.key!==executionKey||!same(step,plan.plan.steps[0]))return false;
   verified.set(receipt,plan);return true;
  },
  async verifyOutput(fact,descriptor,receipt,d,plan){
   if(!accepts(plan)||verified.get(receipt)!==plan||d.key!==executionKey||descriptor.key!==recognitionResultKey||
      descriptor.reference!==false||descriptor.type!=='display_result'||receipt.outputs[descriptor.key]!==fact)return false;
   published.add(plan);return true;
  },
 };
 return {...ports,async readVerifiedRootLineages(plan:SealedRecognitionPlan,ids:readonly string[]){
  if(!accepts(plan)||!same(ids,[g.node.id])||!published.has(plan))return null;
  return await context.within(async()=>new Map([[g.node.id,{transactions:[],statements:[]}]]));
 }};
}
