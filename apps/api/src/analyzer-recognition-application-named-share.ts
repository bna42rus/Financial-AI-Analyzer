import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan} from './analyzer-recognition-execute.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionLedgerExecutionPorts} from './analyzer-recognition-ledger-execution.ts';
import {bindRecognitionNamedCategoryShare,currentRecognitionNamedCategoryShare} from './analyzer-recognition-named-category-share-source.ts';
import {compileRecognitionPlan,recognitionStepDescriptor,type VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {recognitionApplicationNamedShareView,recognitionUnifiedProtectedComparisonProfile} from './analyzer-recognition-read-contract.ts';
import {recognitionNamedShareLineage,type readRecognitionNamedCategoryShare} from './analyzer-recognition-top-category-share.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
type Context=Pick<NextRecognitionPublicationContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
type Selection=Extract<Awaited<ReturnType<typeof readRecognitionNamedCategoryShare>>,{status:'verified_preflight_only'}>;
/** Only a presentation projection. Independently computed terminal selections
 * must agree with the whole registered category-sum partition on the same
 * calendar and retired-source lineage. Neither the ratio nor display is a Ref. */
export async function readApplicationNamedSharePartition(context:Context,source:RecognitionExtractionSource,
 selection:Selection,budget:RecognitionWorkBudget){
 const {basis}=context,scope=bindRecognitionNamedCategoryShare(source,basis,budget),lineage=recognitionNamedShareLineage(selection);
 if(!scope||!lineage||!context.readExactLedgerCalendar||basis.protectedLedgerView!==recognitionApplicationNamedShareView||
   basis.protectedComparisonProfile!==recognitionUnifiedProtectedComparisonProfile)return null;
 const live=()=>currentRecognitionNamedCategoryShare(scope,source,basis),current=async()=>live(),no=async()=>false;
 const node:VerifiedRecognitionNode={id:'ledger-named-share-partition',action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',
  parameters:{'analysis.metric':'expenses','analysis.grouping':'category'},conditions:{rows:{field:'period',op:'eq',value:scope.period}},
  requestedOutputs:[recognitionResultKey]};
 const {envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:[node],bindings:[]},{current,verifyBinding:no,
  async verifyNode(n,d,f){return live()&&same(n,node)&&d.owner==='ledger'&&d.key===recognitionExecutionKey(node)&&f.requestId===source.frame.requestId&&
   f.sourceDigest===source.frame.sourceDigest&&f.basisDigest===source.frame.basisDigest;}},budget);
 if(!envelope||!same(envelope.visibleRoots,[node.id])||envelope.bindings.length||envelope.blocked.length||envelope.pruned.length||envelope.plan.steps.length!==1)return null;
 const ledger=recognitionLedgerExecutionPorts(context,false,false,undefined,undefined,undefined,undefined,undefined,source);
 const step=envelope.plan.steps[0]!,descriptor=recognitionStepDescriptor(envelope,step);let taken=false;
 const run=await executeRecognitionPlan(envelope,{...ledger,current,claimExecution:async p=>{
  if(taken||p!==envelope||!live())return false;taken=true;return true;
 },verifyResultBinding:no,materialize:async()=>{throw new TypeError('NAMED_CATEGORY_SHARE_HAS_NO_REF');},
  validateMaterialized:async(s,d,links,p)=>taken&&p===envelope&&d===descriptor&&!links.length&&same(step,s),classifyError:async()=>'global'},budget);
 const fact=run.outputs[0]?.outputs[0]?.fact;
 if(!live()||run.status!=='ok'||!same(run.metrics,{invocations:1,materializations:0})||fact?.quality!=='exact'||fact.referenceEligible)return null;
 const exact=await ledger.readVerifiedExactExpenseCategoryPartition(envelope,budget);
 if(!exact||!live()||exact.window.from!==scope.period.start||Date.parse(exact.window.through)+86400000!==Date.parse(scope.period.end)||
  exact.manifestDigest!==selection.evidence.windowDigest||exact.transactionsDigest!==recognitionDigest(lineage.transactions)||
  exact.statementFilesDigest!==recognitionDigest(lineage.statementFiles)||exact.totalMinor!==selection.display.denominatorMinor||
  !same(selection.display.period,scope.period)||selection.display.category!==scope.category.name)return null;
 const found=exact.rows.find(r=>r.key===scope.category.id);
 if(found&&found.label!==scope.category.name||(found?.amountMinor??'0')!==selection.display.numeratorMinor)return null;
 return {planDigest:envelope.planDigest,contributorDigest:exact.contributorDigest,categoryPartitionDigest:recognitionDigest(exact.rows)};
}
