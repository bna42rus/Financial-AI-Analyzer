import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan,type RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proveRecognitionExactCategoryComparisonSource,readRecognitionExactCategoryComparisonSource} from './analyzer-recognition-exact-category-comparison-source.ts';
import {proveRecognitionExactCategoryComparisonHistorySource,readRecognitionExactCategoryComparisonHistorySource} from './analyzer-recognition-exact-category-comparison-history-source.ts';
import {recognitionLedgerCategoryMetadata} from './analyzer-recognition-ledger-category.ts';
import {recognitionLedgerExecutionPorts} from './analyzer-recognition-ledger-execution.ts';
import {compileRecognitionPlan,recognitionStepDescriptor,type VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {readAuthorizedRecognitionCategoryHistoryPair,type RecognitionAuthorizedCategoryHistoryPair} from './analyzer-recognition-publication-reader.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';

type Context=Pick<NextRecognitionPublicationContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
type Period=Readonly<{start:string;end:string}>;
const windowMatches=(root:{window:{from:string;through:string}},period:Period)=>root.window.from===period.start&&
 Date.parse(root.window.through)+86_400_000===Date.parse(period.end);

/** Finite internal executor shared by two different admission/receipt
 * policies. The caller must pass a live independent role proof; node shape
 * alone never grants scope or decides what was requested. */
async function executeExactExpenseCategoryPair(context:Context,source:RecognitionExtractionSource,
 nodes:readonly VerifiedRecognitionNode[],validSource:(work:RecognitionWorkBudget)=>boolean,budget:RecognitionWorkBudget){
 const {basis}=context,frame=source.frame;
 const live=()=>isIssuedRecognitionExtractionSource(source)&&frame.basisDigest===recognitionDigest(basis);
 if(!live()||!context.readExactLedgerCalendar||nodes.length!==2||
    nodes.some(n=>n.action!=='compute'||n.subject!=='report'||n.operation!=='sum'||
     n.parameters?.['analysis.metric']!=='expenses'||n.parameters?.['analysis.grouping']!=='category'||
     n.requestedOutputs?.length!==1||n.requestedOutputs[0]!==recognitionResultKey))return null;
  const liveSource=(work:RecognitionWorkBudget)=>live()&&validSource(work);
  const current=async()=>live()&&await context.within(async()=>live());
  const {envelope}=await compileRecognitionPlan({...frame,basis,nodes,bindings:[]},{current,
   verifyBinding:async()=>false,
   async verifyNode(node,descriptor,f,work){
    return descriptor.owner==='ledger'&&nodes.some(n=>same(n,node))&&
     f.requestId===frame.requestId&&f.sourceDigest===frame.sourceDigest&&f.basisDigest===frame.basisDigest&&liveSource(work);
   }},budget);
  if(!envelope||!same(envelope.visibleRoots,nodes.map(n=>n.id))||envelope.bindings.length||
     envelope.blocked.length||envelope.pruned.length||envelope.plan.steps.length!==2||!liveSource(budget))return null;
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
  if(execution.status!=='ok'||!same(execution.metrics,{invocations:2,materializations:0})||!liveSource(budget))return null;
  const exact=await ledger.readVerifiedExactExpenseCategoryComparison(envelope,budget);
  if(!exact||exact.planDigest!==envelope.planDigest||!liveSource(budget)||
     !exact.roots.every((root,i)=>root.rootId===envelope.visibleRoots[i]))return null;
  return {exact,execution};
}

/** Explicit physical two-period input: preserve the previously signed /3
 * source grammar, plan identity and evidence shape unchanged. */
export async function readExactExpenseCategoryComparison(context:Context,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {basis}=context;
 try{
  const candidate=proveRecognitionExactCategoryComparisonSource(source,basis,budget);
  if(!candidate||candidate.metric!=='expenses')return null;
  const actual=await executeExactExpenseCategoryPair(context,source,candidate.nodes,
   work=>readRecognitionExactCategoryComparisonSource(candidate,source,basis,work)===candidate,budget);
  return actual&&actual.exact.roots.every((root,i)=>windowMatches(root,candidate.operands[i]!.period))?
   freezeRecognitionValue({partitionDigest:candidate.partitionDigest,...actual.exact}):null;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

/** Relative source resolves only to the nominal same-transaction adjacent
 * pair minted by the C10 reader. Prior financial values are comparison pins,
 * not operands: both current roots must independently verify and match. */
export async function readExactExpenseCategoryHistory(context:Context,source:RecognitionExtractionSource,
 grant:RecognitionAuthorizedCategoryHistoryPair,budget:RecognitionWorkBudget){
 const {basis}=context;
 try{
  const intent=proveRecognitionExactCategoryComparisonHistorySource(source,basis,budget);
  const pair=intent&&await context.within(async db=>readAuthorizedRecognitionCategoryHistoryPair(grant,db,source,basis));
  if(!intent||!pair)return null;
  const calendar=pair.members[0].period.start<pair.members[1].period.start?pair.members:[pair.members[1],pair.members[0]] as const;
  if(calendar[0].period.end>calendar[1].period.start)return null;
  const nodes=calendar.map((member,i)=>({...member.node,id:i?'ledger-category-history-current':'ledger-category-history-base'}));
  const actual=await executeExactExpenseCategoryPair(context,source,nodes,
   work=>readRecognitionExactCategoryComparisonHistorySource(intent,source,basis,work)===intent,budget);
  if(!actual||!actual.exact.roots.every((root,i)=>{
   const original=calendar[i]!,output=actual.execution.outputs[i]?.outputs[0];
   return windowMatches(root,original.period)&&root.manifestDigest===original.manifestDigest&&
    root.transactionsDigest===original.transactionsDigest&&root.statementFilesDigest===original.statementFilesDigest&&
    !!output&&recognitionDigest(recognitionLedgerCategoryMetadata(output,'category'))===original.displayDigest;
  })||await context.within(async db=>readAuthorizedRecognitionCategoryHistoryPair(grant,db,source,basis))!==pair)return null;
  const memberPin=({checkpoint,planDigest,manifestDigest,displayDigest}:typeof pair.members[number])=>
   ({checkpoint,planDigest,manifestDigest,displayDigest});
  const roots:[...typeof actual.exact.roots]=[actual.exact.roots[0],actual.exact.roots[1]];
  const members:[ReturnType<typeof memberPin>,ReturnType<typeof memberPin>]=[memberPin(pair.members[0]),memberPin(pair.members[1])];
  const pins=freezeRecognitionValue({planDigest:actual.exact.planDigest,partitionDigest:intent.partitionDigest,
   accountsDigest:pair.accountsDigest,members,roots});
  return freezeRecognitionValue({pins,...actual.exact});
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
