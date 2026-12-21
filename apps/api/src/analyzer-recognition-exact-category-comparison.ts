import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan,type RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proveRecognitionExactCategoryComparisonSource,readRecognitionExactCategoryComparisonSource} from './analyzer-recognition-exact-category-comparison-source.ts';
import {recognitionLedgerExecutionPorts} from './analyzer-recognition-ledger-execution.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';

type Context=Pick<NextRecognitionPublicationContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;

/** Two real registered native ledger roots. Each must obtain its own exact
 * certified current category population. The visible comparison is a separate
 * protected subtype, never a serializable Plan/ref or ordinary staged answer. */
export async function readExactExpenseCategoryComparison(context:Context,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {basis}=context,frame=source.frame;
 const live=()=>isIssuedRecognitionExtractionSource(source)&&frame.basisDigest===recognitionDigest(basis);
 if(!live()||!context.readExactLedgerCalendar)return null;
 try{
  const candidate=proveRecognitionExactCategoryComparisonSource(source,basis,budget);
  if(!candidate||candidate.metric!=='expenses'||candidate.nodes.length!==2||
    candidate.nodes.some(n=>n.action!=='compute'||n.subject!=='report'||n.operation!=='sum'||
     n.parameters?.['analysis.metric']!=='expenses'||n.parameters?.['analysis.grouping']!=='category'||
     n.requestedOutputs?.length!==1||n.requestedOutputs[0]!==recognitionResultKey))return null;
  const validSource=(work:RecognitionWorkBudget)=>live()&&readRecognitionExactCategoryComparisonSource(candidate,source,basis,work)===candidate;
  const current=async()=>live()&&await context.within(async()=>live());
  const {envelope}=await compileRecognitionPlan({...frame,basis,nodes:candidate.nodes,bindings:[]},{current,
   verifyBinding:async()=>false,
   async verifyNode(node,descriptor,f,work){
    return descriptor.owner==='ledger'&&candidate.nodes.some(n=>same(n,node))&&
     f.requestId===frame.requestId&&f.sourceDigest===frame.sourceDigest&&f.basisDigest===frame.basisDigest&&validSource(work);
   }},budget);
  if(!envelope||!same(envelope.visibleRoots,candidate.nodes.map(n=>n.id))||envelope.bindings.length||
     envelope.blocked.length||envelope.pruned.length||envelope.plan.steps.length!==2||!validSource(budget))return null;
  const ledger=recognitionLedgerExecutionPorts(context,false,false,undefined,undefined,undefined,undefined,undefined,source);
  let taken=false;
  const ports:RecognitionPlanPorts={...ledger,current,claimExecution:async plan=>{
   if(taken||plan!==envelope||!await current())return false;taken=true;return true;
  },
   verifyResultBinding:async()=>false,
   materialize:async()=>{throw new TypeError('OWNED_CATEGORY_PERIOD_COMPARISON_HAS_NO_REF');},
   validateMaterialized:async(step,descriptor,links,plan)=>taken&&plan===envelope&&links.length===0&&
    plan.plan.steps.some(s=>same(s,step)&&recognitionStepDescriptor(plan,s)===descriptor),
   classifyError:async()=> 'global'};
  const execution=await executeRecognitionPlan(envelope,ports,budget);
  if(execution.status!=='ok'||!same(execution.metrics,{invocations:2,materializations:0})||!validSource(budget))return null;
  const exact=await ledger.readVerifiedExactExpenseCategoryComparison(envelope,budget);
  if(!exact||exact.planDigest!==envelope.planDigest||!validSource(budget)||
     !exact.roots.every((root,i)=>root.rootId===envelope.visibleRoots[i]&&root.window.from===candidate.operands[i]?.period.start&&
       Date.parse(root.window.through)+86_400_000===Date.parse(candidate.operands[i]!.period.end)))return null;
  return freezeRecognitionValue({partitionDigest:candidate.partitionDigest,...exact});
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
