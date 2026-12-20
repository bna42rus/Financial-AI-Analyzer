import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import type {SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

type ExactSubjectObservation=Readonly<{value:JsonObject;sourceFactDigest:string;transactions:readonly string[];statements:readonly string[]}>;
type Receipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;

/** A single approved read root and one display result, not a way to issue
 * source or financial authority. The caller must supply a current issued
 * grant, use the normal allowlisted C09/C10 coordinator and revalidate the
 * selected fact separately at publication and replay. */
export function exactLedgerSubjectPorts(context:NextRecognitionPublicationContext,source:RecognitionExtractionSource,node:VerifiedRecognitionNode,
 proof:Readonly<{owner:string;locator:string;sourceLabel:string;unconfirmed:string;current:()=>boolean;
 read:(db:PoolClient,ownerId:string,budget:RecognitionWorkBudget)=>Promise<ExactSubjectObservation|null>}>){
 const basis=context.basis,key=recognitionExecutionKey(node);
 const read=new WeakMap<SealedRecognitionPlan,{receipt:Receipt;observation:ExactSubjectObservation|null}>(),verified=new WeakMap<Receipt,SealedRecognitionPlan>(),published=new WeakSet<SealedRecognitionPlan>();
 const fail=()=>{throw new TypeError('ANALYZER_EXACT_LEDGER_SUBJECT_PROOF_REQUIRED');};
 const accepts=(plan:SealedRecognitionPlan)=>node.action==='read'&&node.subject==='report'&&proof.current()&&same(plan.nodes,[node])&&!plan.bindings.length&&
  same(plan.visibleRoots,[node.id])&&plan.requestId===source.frame.requestId&&plan.basisDigest===source.frame.basisDigest&&plan.sourceDigest===source.frame.sourceDigest;
 const ports:Pick<RecognitionPlanPorts,'invoke'|'verifyResult'|'verifyOutput'>={
  async invoke(step,d,links,plan,budget){
   if(!accepts(plan)||d.key!==key||d.owner!==proof.owner||d.adapter!=='ledger_subject'||links.length||plan.plan.steps.length!==1||
      !same(plan.plan.steps[0],step)||recognitionStepDescriptor(plan,plan.plan.steps[0]!)!==d||read.has(plan)||typeof basis.ownerId!=='string')return fail();
   const ownerId=basis.ownerId,observation=await context.within(db=>proof.read(db,ownerId,budget));
   if(!accepts(plan))return fail();
   const base={stepId:node.id,executionKey:key,basisDigest:plan.basisDigest};
   const receipt:Receipt=freezeRecognitionValue(observation?{...base,status:'ok',outputs:{[recognitionResultKey]:{
    quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:observation.value,
    provenance:{locator:proof.locator,owner:proof.owner,source:proof.sourceLabel,planDigest:plan.planDigest,
     registryHash:plan.registryHash,basisDigest:plan.basisDigest,stepId:node.id,sourceFactDigest:observation.sourceFactDigest,
     dependencyDigest:recognitionDigest(observation.transactions),fileDigest:recognitionDigest(observation.statements)}}}}:
    {...base,status:'unavailable',outputs:{[recognitionResultKey]:{quality:'unavailable',reason:proof.unconfirmed}}});
   read.set(plan,{receipt,observation});return receipt;
  },
  async verifyResult(receipt,step,d,plan){
   if(!accepts(plan)||!same(read.get(plan)?.receipt,receipt)||d.key!==key||d.owner!==proof.owner||!same(step,plan.plan.steps[0]))return false;
   verified.set(receipt,plan);return true;
  },
  async verifyOutput(fact,descriptor,receipt,d,plan){
   if(!accepts(plan)||verified.get(receipt)!==plan||d.key!==key||d.owner!==proof.owner||descriptor.key!==recognitionResultKey||
      descriptor.reference!==false||descriptor.type!=='display_result'||receipt.outputs[descriptor.key]!==fact)return false;
   published.add(plan);return true;
  },
 };
 return {...ports,async readVerifiedRootLineages(plan:SealedRecognitionPlan,ids:readonly string[]){
  const o=read.get(plan)?.observation;
  if(!o||!accepts(plan)||!same(ids,[node.id])||!published.has(plan))return null;
  return await context.within(async()=>new Map([[node.id,{transactions:o.transactions,statements:o.statements}]]));
 }};
}
