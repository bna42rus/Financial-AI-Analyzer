import { isDeepStrictEqual as same } from 'node:util';
import type { PoolClient } from 'pg';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { isIssuedRecognitionExtractionSource, retireRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { readRecognitionPlannedObligationListLocked } from './analyzer-recognition-obligation-list-reader.ts';
import { decodeRecognitionPlannedObligationReceipt, plannedObligationOnlyBasis, recognitionPlannedObligationReceiptVersion } from './analyzer-recognition-obligation-list-receipt.ts';
import type { RecognitionPlannedObligationReceipt } from './analyzer-recognition-obligation-list-receipt.ts';
import type { RecognitionPlannedObligationSource } from './analyzer-recognition-obligation-list-source.ts';
import { proveRecognitionPlannedObligationSource, verifyRecognitionPlannedObligationSource } from './analyzer-recognition-obligation-list-source.ts';
import { compileRecognitionPlan, recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

// A descriptor's JSON, even with exact valid fields, never confers this
// request-local capability. The only issuer performs the real locked read.
export type RecognitionPlannedObligationWitness = RecognitionPlannedObligationReceipt;
type Read=NonNullable<Awaited<ReturnType<typeof readRecognitionPlannedObligationListLocked>>>;
const witnesses=new WeakMap<RecognitionPlannedObligationWitness,Readonly<{
 source:RecognitionExtractionSource;proof:RecognitionPlannedObligationSource;comparison:Read['lineage'];
}>>();
const used=new WeakSet<RecognitionPlannedObligationWitness>();

/** Shared C04 recipe identity. This issues no read witness, returns no Plan
 * and never invokes an execution port. Both fresh and active replay require
 * the same exact source-bound compiler, not a copied recipe digest. */
export async function compileRecognitionPlannedObligationRecipe(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!plannedObligationOnlyBasis(basis))return null;
 const proof=proveRecognitionPlannedObligationSource(source,basis,budget);
 if(!proof)return null;
 try{
  const key=recognitionExecutionKey(proof.node);
  const expected={steps:[{id:proof.node.id,action:'read',source:key,inputs:proof.node.parameters!}],
   outputs:[{ref:proof.node.id,output:recognitionResultKey}]};
  const {requestId,sourceDigest}=source.frame;
  const current=async(frame:RecognitionSourceFrame)=>same(source.frame,{requestId:frame.requestId,sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest})&&
   verifyRecognitionPlannedObligationSource(proof,source,basis);
  const compiled=await compileRecognitionPlan({requestId,sourceDigest,basis,nodes:[proof.node],bindings:[]},{current,
   verifyNode:async(node,descriptor,frame)=>await current(frame)&&same(node,proof.node)&&descriptor.key===key&&
    descriptor.owner==='obligation_list'&&descriptor.adapter==='registry'&&!descriptor.internal&&
    same(descriptor.outputs,[{key:recognitionResultKey,type:'display_result',reference:false}]),
   verifyBinding:async()=>false,
  },budget);
  const plan=compiled.envelope;
  if(!plan||plan.bindings.length||plan.blocked.length||plan.pruned.length||!same(plan.visibleRoots,[proof.node.id])||
   !same(plan.plan,expected)||recognitionStepDescriptor(plan,plan.plan.steps[0]!).adapter!=='registry'||
   plan.planDigest!==recognitionDigest(expected))return null;
  return Object.freeze({proof,recipeDigest:plan.planDigest});
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

/** Synthetic C10 admission seam. Existing authenticated workspace lock and
 * an exact source-bound recipe are required. No financial values are retained
 * on either the private witness or the comparison (apart from its digest). */
export async function prepareRecognitionPlannedObligationViewLocked(db:PoolClient,scope:Readonly<TaskScope>,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const compiled=await compileRecognitionPlannedObligationRecipe(source,basis,budget);
 if(!compiled)return null;
 const preRead=await readRecognitionPlannedObligationListLocked(db,scope,compiled.proof,source,basis,budget);
 if(!preRead||!verifyRecognitionPlannedObligationSource(compiled.proof,source,basis))return null;
 const witness=decodeRecognitionPlannedObligationReceipt({version:recognitionPlannedObligationReceiptVersion,
  frame:source.frame,recipeDigest:compiled.recipeDigest},source.frame);
 if(!witness)return null;
 witnesses.set(witness,{source,proof:compiled.proof,comparison:preRead.lineage});
 return Object.freeze({witness,comparison:preRead.lineage});
}

export function isRecognitionPlannedObligationWitness(value:unknown,frame:RecognitionSourceFrame):value is RecognitionPlannedObligationWitness{
 if(!value||typeof value!=='object')return false;
 const source=witnesses.get(value as RecognitionPlannedObligationWitness)?.source;
 return !!source&&isIssuedRecognitionExtractionSource(source)&&same(source.frame,frame)&&!!decodeRecognitionPlannedObligationReceipt(value,frame);
}
export function takeRecognitionPlannedObligationWitness(value:unknown,frame:RecognitionSourceFrame):value is RecognitionPlannedObligationWitness{
 if(!isRecognitionPlannedObligationWitness(value,frame)||used.has(value))return false;
 used.add(value);return true;
}
export function retireRecognitionPlannedObligationWitness(value:RecognitionPlannedObligationWitness){
 const source=witnesses.get(value)?.source;witnesses.delete(value);
 if(source)retireRecognitionExtractionSource(source);
}

/** The final transaction calls this while still owning the exact live
 * source, basis and lease. No fabricated read DTO, replay, or re-issuance.
 * Return fresh current rows to the private commit caller only; it must
 * publish no text if its transaction fails. */
export async function recheckRecognitionPlannedObligationViewLocked(db:PoolClient,scope:Readonly<TaskScope>,
 witness:RecognitionPlannedObligationWitness,basis:JsonObject,budget:RecognitionWorkBudget){
 const entry=witnesses.get(witness);
 if(!entry||!used.has(witness)||!plannedObligationOnlyBasis(basis)||!verifyRecognitionPlannedObligationSource(entry.proof,entry.source,basis))return null;
 const fresh=await readRecognitionPlannedObligationListLocked(db,scope,entry.proof,entry.source,basis,budget);
 return fresh&&same(entry.comparison,fresh.lineage)&&isRecognitionPlannedObligationWitness(witness,entry.source.frame)?fresh:null;
}
