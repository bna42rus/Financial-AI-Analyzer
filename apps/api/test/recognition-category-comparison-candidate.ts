/** Nonactive compatibility preflight. There is deliberately no C10 or public formatter. */
import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {NextRecognitionStoreContext} from '../src/analyzer-next-store.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {proveRecognitionExactCategoryComparisonSource,readRecognitionExactCategoryComparisonSource,
 type RecognitionExactCategoryComparisonSource as Candidate} from '../src/analyzer-recognition-exact-category-comparison-source.ts';
import {executeRecognitionPlan,type RecognitionPlanPorts} from '../src/analyzer-recognition-execute.ts';
import {recognitionLedgerExecutionPorts} from '../src/analyzer-recognition-ledger-execution.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';

export const proveCategoryComparisonCandidate=proveRecognitionExactCategoryComparisonSource;

type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
/** Authenticated private preflight, not an Answer: reuses existing real
 * ledger ports and reauthorizes both exact population witnesses together. */
export async function inspectCandidateCategoryComparison(candidate:Candidate,source:RecognitionExtractionSource,context:Context,
 budget:RecognitionWorkBudget){
 const live=(work:RecognitionWorkBudget)=>readRecognitionExactCategoryComparisonSource(candidate,source,context.basis,work)===candidate;
 if(!live(budget)||!context.readExactLedgerCalendar)return null;
 const current=async()=>live(budget)&&await context.within(async()=>true);
 const {envelope}=await compileRecognitionPlan({...source.frame,basis:context.basis,nodes:candidate.nodes,bindings:[]},{current,
  verifyBinding:async()=>false,
  async verifyNode(node,d,frame,work){
   return live(work)&&frame.requestId===source.frame.requestId&&frame.basisDigest===source.frame.basisDigest&&
    frame.sourceDigest===source.frame.sourceDigest&&d.owner==='ledger'&&candidate.nodes.some(n=>same(n,node));
  }},budget);
 if(!envelope)return null;
 const ledger=recognitionLedgerExecutionPorts(context,false,false,undefined,undefined,undefined,undefined,undefined,source);
 const ports:RecognitionPlanPorts={...ledger,current,claimExecution:current,verifyResultBinding:async()=>false,
  materialize:async()=>{throw new TypeError('DRAFT_CATEGORY_PAIR_HAS_NO_REF');},
  validateMaterialized:async(step,d,links,p)=>links.length===0&&p===envelope&&p.plan.steps.some(s=>same(s,step)&&recognitionStepDescriptor(p,s)===d),
  classifyError:async()=> 'global'};
 const execution=await executeRecognitionPlan(envelope,ports,budget);
 return {execution,readVerified:()=>ledger.readVerifiedExactCategoryComparison(envelope,budget)};
}
