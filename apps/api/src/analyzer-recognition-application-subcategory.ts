import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan} from './analyzer-recognition-execute.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {bindApplicationSubcategory,expenseCategoryGrantCurrent} from './analyzer-recognition-expense-category-publication.ts';
import {recognitionLedgerExecutionPorts,type ApplicationBreakdownObservation} from './analyzer-recognition-ledger-execution.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
type Context=Pick<NextRecognitionPublicationContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
/** A standard registered sum with two source-bound filters (period AND parent).
 * The C09 fact stays display-only, partial in isolation; a matching same-read
 * attested calendar, membership proof and conserved child partition authorize
 * only the C10 presentation, never a downstream money reference. */
export async function readApplicationSubcategoryBreakdown(context:Context,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {basis}=context,grant=bindApplicationSubcategory(source,basis,budget);
 if(!grant||!context.readExactLedgerCalendar)return null;
 const live=()=>expenseCategoryGrantCurrent(grant,basis),current=async()=>live(),no=async()=>false,n=grant.node;
 const {envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:[n],bindings:[]},{current,verifyBinding:no,
  async verifyNode(node,d,f){return live()&&same(node,n)&&d.owner==='ledger'&&d.key===recognitionExecutionKey(n)&&f.requestId===source.frame.requestId&&f.sourceDigest===source.frame.sourceDigest&&f.basisDigest===source.frame.basisDigest;}},budget);
 if(!envelope||!same(envelope.visibleRoots,[n.id])||envelope.bindings.length||envelope.blocked.length||envelope.pruned.length||envelope.plan.steps.length!==1)return null;
 const samples:ApplicationBreakdownObservation[]=[];
 const ledger=recognitionLedgerExecutionPorts(context,false,false,undefined,grant,undefined,undefined,undefined,undefined,o=>samples.push(o));
 const step=envelope.plan.steps[0]!,descriptor=recognitionStepDescriptor(envelope,step);let taken=false;
 const run=await executeRecognitionPlan(envelope,{...ledger,current,claimExecution:async p=>{
  if(taken||p!==envelope||!live())return false;taken=true;return true;
 },verifyResultBinding:no,materialize:async()=>{throw new TypeError('SUBCATEGORY_PRESENTATION_HAS_NO_REF');},
  validateMaterialized:async(s,d,links,p)=>taken&&p===envelope&&d===descriptor&&!links.length&&same(step,s),classifyError:async()=>'global'},budget);
 const observed=samples[0],root=run.outputs[0],out=root?.outputs[0],f=out?.fact;
 if(!live()||samples.length!==1||!observed?.exactBreakdown||!observed.display.groups||!observed.statementFiles.length||
   run.status!=='partial'||!same(run.metrics,{invocations:1,materializations:0})||run.outputs.length!==1||root?.id!==n.id||
   root.outputs.length!==1||out?.key!==recognitionResultKey||f?.quality!=='partial'||f.referenceEligible||f.role!=='display'||
   f.provenance.planDigest!==envelope.planDigest||f.provenance.queryDigest!==observed.queryDigest||
   f.provenance.dependencyDigest!==recognitionDigest(observed.dependencies)||f.provenance.fileDigest!==recognitionDigest(observed.statementFiles)||
   f.provenance.contributorDigest!==recognitionDigest(observed.contributors)||!same(f.value,{label:observed.display.label,count:observed.display.count,
    totalMinor:observed.display.totalMinor,groups:observed.display.groups}))return null;
 return {observed,proof:{nativePlanDigest:envelope.planDigest,nativeQueryDigest:observed.queryDigest,
  contributorDigest:recognitionDigest(observed.contributors),scopeDigest:recognitionDigest({categoryId:grant.scope.category.id,period:grant.period}),
  ...observed.exactBreakdown}};
}
