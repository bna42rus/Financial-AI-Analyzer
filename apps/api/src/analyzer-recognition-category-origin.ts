import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {RecognitionWorkLimit,recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {NextRecognitionPublicationContext,NextRecognitionStaged} from './analyzer-next-store.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {readCategoryOriginObservation} from './analyzer-recognition-category-origin-read.ts';
import {bindRecognitionCategoryOriginScope,categoryOriginBasis,categoryOriginLiteral,isIssuedRecognitionCategoryOriginScope} from './analyzer-recognition-category-origin-scope.ts';
import type {CategoryOriginScope} from './analyzer-recognition-category-origin-scope.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {readRecognitionCategoryOriginPeriod} from './analyzer-recognition-ledger-binding.ts';
import {recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import type {SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

export const categoryOriginNodeId='ledger-category-origin';
export const categoryOriginLocator='ledger_subject.category_origin/1';
const signature={action:'read',subject:'report',operation:'category_origin'} as const;
const key=recognitionExecutionKey(signature),owner='ledger_source:category_origin',unconfirmed='ledger_category_origin_unconfirmed';
const slots=['analysis.source.merchantQuote','analysis.source.categoryQuote','analysis.source.periodQuote'] as const;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const obj=(v:JsonValue|undefined):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nodeFor=(m:string,c:string,p:string):VerifiedRecognitionNode=>({id:categoryOriginNodeId,...signature,visible:true,proof:'true',
 parameters:{[slots[0]]:m,[slots[1]]:c,[slots[2]]:p},requestedOutputs:[recognitionResultKey]});
export type CategoryOriginGrant=Readonly<{source:RecognitionExtractionSource;scope:CategoryOriginScope;
 period:Readonly<{start:string;end:string}>;node:VerifiedRecognitionNode;proof:Readonly<{kind:'origin'}>}>;
type Observation=NonNullable<Awaited<ReturnType<typeof readCategoryOriginObservation>>>;
type Receipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
const grants=new WeakSet<CategoryOriginGrant>();
export function bindRecognitionCategoryOrigin(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):CategoryOriginGrant|null{
 try{
  const scope=bindRecognitionCategoryOriginScope(source,basis,budget),period=scope&&readRecognitionCategoryOriginPeriod(source,basis,scope,budget);
  if(!scope||!period)return null;
  const node=nodeFor(scope.merchant,scope.category.name,scope.periodQuote),{proof:_proof,visible:_visible,requestedOutputs:_outputs,...task}=node;
  if(!same(decodeRecognitionSemantic(JSON.stringify({tasks:[task]})).tasks,[task]))return null;
  const grant=freezeRecognitionValue({source,scope,period,node,proof:{kind:'origin'}} as const);
  grants.add(grant);return grant;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function categoryOriginGrantCurrent(g:CategoryOriginGrant,basis:JsonObject){
 return grants.has(g)&&isIssuedRecognitionCategoryOriginScope(g.scope,g.source,basis);
}

function stageFact(stage:NextRecognitionStaged,expected?:CategoryOriginGrant){
 const o=stage.outcomes.length===1?stage.outcomes[0]:undefined,n=o?.nodes?.length===1?o.nodes[0]:undefined,e=stage.execution;
 const root=e?.outputs.length===1?e.outputs[0]:undefined,out=root?.outputs.length===1?root.outputs[0]:undefined;
 if(!o||!n||!e||!root||!out||!digest(stage.planDigest)||n.id!==categoryOriginNodeId||o.id!==n.id||o.status!=='semantic_ready'||
   !same(Object.keys(o).sort(),['id','nodes','status'])||root.id!==n.id||out.key!==recognitionResultKey||e.status!==root.status||
   !same(e.nodeStates,[[n.id,root.status]])||e.metrics.invocations!==1||e.metrics.materializations!==0||expected&&!same(expected.node,n))return null;
 const [m,c,p]=slots.map(name=>n.parameters?.[name]);
 if(!categoryOriginLiteral(m)||!categoryOriginLiteral(c)||typeof p!=='string'||p.length<1||p.length>160||!same(n,nodeFor(m,c,p)))return null;
 const f=out.fact;
 if(e.status==='unavailable'&&same(f,{quality:'unavailable',reason:unconfirmed}))return {kind:'unconfirmed' as const};
 if(e.status!=='ok'||f.quality!=='exact'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible||
   !('basisDigest' in f)||!('output' in f)||f.output!==recognitionResultKey||!('producer' in f)||f.producer!==n.id||!obj(f.value))return null;
 const {category,day}=f.value;
 if(category!==c||typeof day!=='string'||!same(f.value,{category,day,source:'user',userVerified:true})||
    expected&&(day<expected.period.start||day>=expected.period.end))return null;
 try{dateFact({precision:'day',date:day});}catch{return null;}
 const pr=f.provenance;
 if(!digest(pr.assignmentDigest)||!digest(pr.dependencyDigest)||!digest(pr.fileDigest)||!digest(f.basisDigest)||
    !same(pr,{locator:categoryOriginLocator,owner,source:'current_owned_committed_assignment_event',planDigest:stage.planDigest,
      basisDigest:f.basisDigest,registryHash:recognitionWire.registryHash,stepId:n.id,assignmentDigest:pr.assignmentDigest,
      dependencyDigest:pr.dependencyDigest,fileDigest:pr.fileDigest}))return null;
 return {kind:'proved' as const,value:{category,day,source:'user',userVerified:true},basisDigest:f.basisDigest,assignmentDigest:pr.assignmentDigest,
   dependencyDigest:pr.dependencyDigest,fileDigest:pr.fileDigest};
}
export function recognitionCategoryOriginAnswer(stage:NextRecognitionStaged,expected?:CategoryOriginGrant):Answer|null{
 const fact=stageFact(stage,expected);if(!fact)return null;
 if(fact.kind==='unconfirmed')return {registryVersion,mode:'unavailable',text:'Не нашёл однозначного списания с таким получателем и категорией либо подтверждённой записи назначения. По совпадению названий причину назначения установить нельзя.'};
 return {registryVersion,mode:'deterministic',text:`В операции от ${fact.value.day} категория «${fact.value.category}» назначена вручную. Это сохранённый источник назначения. Подтверждена запись ручного изменения, а не причина, по которой его сделали.`};
}
export function verifiesCategoryOriginDependencies(stage:NextRecognitionStaged,transactions:readonly string[],files:readonly string[],basis:JsonObject){
 const fact=stageFact(stage);if(!fact||!categoryOriginBasis(basis))return false;
 if(fact.kind==='unconfirmed')return !transactions.length&&!files.length;
 return transactions.length===1&&uuid.test(transactions[0]!)&&files.length<=100&&files.every(id=>uuid.test(id))&&same(files,[...new Set(files)].sort())&&
  fact.basisDigest===recognitionDigest(basis)&&fact.dependencyDigest===recognitionDigest(transactions)&&fact.fileDigest===recognitionDigest(files);
}
export async function activeRecognitionCategoryOrigin(db:PoolClient,ownerId:string,g:CategoryOriginGrant,basis:JsonObject,stage:NextRecognitionStaged){
 const fact=stageFact(stage,g);
 if(!fact||!categoryOriginGrantCurrent(g,basis))return false;
 const live=await readCategoryOriginObservation(db,ownerId,g.scope,g.period,basis,recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
 if(!categoryOriginGrantCurrent(g,basis))return false;
 if(fact.kind==='unconfirmed')return live===null;
 return !!live&&fact.assignmentDigest===live.assignmentDigest&&same(fact.value,live.value)&&
  fact.dependencyDigest===recognitionDigest(live.transactions)&&fact.fileDigest===recognitionDigest(live.statements);
}

export function categoryOriginExecutionPorts(context:NextRecognitionPublicationContext,g:CategoryOriginGrant){
 const basis=context.basis;
 const read=new WeakMap<SealedRecognitionPlan,{receipt:Receipt;observation:Observation|null}>(),verified=new WeakMap<Receipt,SealedRecognitionPlan>(),published=new WeakSet<SealedRecognitionPlan>();
 const fail=()=>{throw new TypeError('ANALYZER_CATEGORY_ORIGIN_PROOF_REQUIRED');};
 const accepts=(plan:SealedRecognitionPlan)=>categoryOriginGrantCurrent(g,basis)&&same(plan.nodes,[g.node])&&!plan.bindings.length&&
  same(plan.visibleRoots,[g.node.id])&&plan.requestId===g.source.frame.requestId&&plan.basisDigest===g.source.frame.basisDigest&&
  plan.sourceDigest===g.source.frame.sourceDigest;
 const ports:Pick<RecognitionPlanPorts,'invoke'|'verifyResult'|'verifyOutput'>={
  async invoke(step,d,links,plan,budget){
   if(!accepts(plan)||d.key!==key||d.owner!==owner||links.length||plan.plan.steps.length!==1||
      !same(plan.plan.steps[0],step)||recognitionStepDescriptor(plan,plan.plan.steps[0]!)!==d||read.has(plan)||typeof basis.ownerId!=='string')return fail();
   const ownerId=basis.ownerId;
   const observation=await context.within(db=>readCategoryOriginObservation(db,ownerId,g.scope,g.period,basis,budget));
   if(!accepts(plan))return fail();
   const base={stepId:g.node.id,executionKey:key,basisDigest:plan.basisDigest};
   const receipt:Receipt=freezeRecognitionValue(observation?{...base,status:'ok',outputs:{[recognitionResultKey]:{
    quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:observation.value,
    provenance:{locator:categoryOriginLocator,owner,source:'current_owned_committed_assignment_event',planDigest:plan.planDigest,
     registryHash:plan.registryHash,basisDigest:plan.basisDigest,stepId:g.node.id,assignmentDigest:observation.assignmentDigest,
     dependencyDigest:recognitionDigest(observation.transactions),fileDigest:recognitionDigest(observation.statements)}}}}:
    {...base,status:'unavailable',outputs:{[recognitionResultKey]:{quality:'unavailable',reason:unconfirmed}}});
   read.set(plan,{receipt,observation});return receipt;
  },
  async verifyResult(receipt,step,d,plan){
   if(!accepts(plan)||!same(read.get(plan)?.receipt,receipt)||d.key!==key||!same(step,plan.plan.steps[0]))return false;
   verified.set(receipt,plan);return true;
  },
  async verifyOutput(fact,descriptor,receipt,d,plan){
   if(!accepts(plan)||verified.get(receipt)!==plan||d.key!==key||descriptor.key!==recognitionResultKey||
      descriptor.reference!==false||descriptor.type!=='display_result'||receipt.outputs[descriptor.key]!==fact)return false;
   published.add(plan);return true;
  },
 };
 return {...ports,async readVerifiedRootLineages(plan:SealedRecognitionPlan,ids:readonly string[]){
  const o=read.get(plan)?.observation;
  if(!o||!accepts(plan)||!same(ids,[g.node.id])||!published.has(plan))return null;
  return await context.within(async()=>new Map([[g.node.id,{transactions:o.transactions,statements:o.statements}]]));
 }};
}
