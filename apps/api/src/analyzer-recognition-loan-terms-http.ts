import {isDeepStrictEqual as same} from 'node:util';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
import {coordinateRecognitionTurn} from './analyzer-recognition-turn.ts';
import type {RecognitionCoordinatorPorts} from './analyzer-recognition-turn.ts';
import {recognitionCalculatorExecutionPorts} from './analyzer-recognition-calculator-execution.ts';
import {prepareRecognitionLoanPaymentPair,verifyRecognitionLoanPaymentPairNode,isIssuedRecognitionLoanPaymentPairPlan}
 from './analyzer-recognition-loan-payment-pair.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {explicitLoanTermsNode,loanTermsAnswerFromStage,loanTermsCurrent,loanTermsResolutionCurrent} from './analyzer-recognition-loan-terms-c10.ts';
import type {SealedRecognitionPlan} from './analyzer-recognition-plan.ts';
import {HttpError} from './types.ts';
import {recognitionNativeCalculator,recognitionNativeCalculatorVariant} from './analyzer-recognition-native-calculators.ts';
import {loanTermsResolutionVersion} from './analyzer-recognition-loan-terms-gap.ts';
import {verifyRecognitionLoanTermsSemantic} from './analyzer-recognition-loan-terms-semantics.ts';
import type {RecognitionHttpStageObservation} from './analyzer-recognition-engine.ts';
import {recognitionWire} from './analyzer-recognition-wire.ts';

const denied=()=>new HttpError(409,'AI_STATE_CHANGED');
const blocked=async():Promise<never>=>{throw denied();};
const leaf=recognitionNativeCalculator('loan')!;
/** An isolated, explicit, no-provider HTTP diagnostic; always through the common C09 executor and C10 store. */
export async function executeRecognitionLoanTermsHttp(context:NextRecognitionPublicationContext,deadline:number,deploymentScope:string,
 beforePublication?:()=>Promise<void>,captureStage?:(value:RecognitionHttpStageObservation)=>void){
 const a=context.loanTermsC10;
 if(!a||!loanTermsCurrent(a)||context.requiresSavedView||context.requiresStrictCalculatorReply||
   context.requiresSectionChainContinuation||context.expenseLoanFixture||context.purchaseAmountProof||context.plannedObligationView||
   context.savingsTargetEdit)throw denied();
 const {source}=a,basis=context.basis,ticket=Object.freeze({}), budget=recognitionWorkBudget(deadline,()=>performance.now());
 const pair=a.kind==='complete'&&a.result.payment.kind!=='explicit'?
  prepareRecognitionLoanPaymentPair(a.result,source,basis,loanTermsResolutionCurrent,budget):null;
 const single=a.kind==='complete'&&a.result.payment.kind==='explicit'?explicitLoanTermsNode(a.result):null;
 const nodes=pair?.nodes??(single?[single]:[]);
 if(a.kind==='complete'&&!nodes.length)throw denied();
 const native=recognitionCalculatorExecutionPorts();
 let claimed=false,compiled:SealedRecognitionPlan|undefined;
 let checked:NonNullable<ReturnType<typeof verifyRecognitionLoanTermsSemantic>>|undefined;
 const live=()=>loanTermsCurrent(a)&&performance.now()<deadline;
 const current=async()=>{
  if(!live())return false;
  try{return await context.within(async()=>live());}catch{return false;}
 };
 const gates:RecognitionCoordinatorPorts<object>={
  now:()=>performance.now(),
  ...(captureStage?{observeTrace:(trace,frame)=>captureStage({stage:'coordinator_trace',...frame,trace})}:{}),
  authorize:(frame,t)=>same(source.frame,{requestId:frame.requestId,sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest})&&
    (t===undefined||t===ticket)?current():Promise.resolve(false),
  async claim(){if(claimed||!await current())return {state:'blocked'};claimed=true;return {state:'claimed',ticket};},
  async extract(_text,frame,b){
   const issued=await context.readRecognitionExtraction(b);
   if(issued.status!=='issued'||issued.source!==source)return blocked();
   return {sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest,evidence:{authority:'issued'}};
  },
  async bind(receipt,frame,b){
   if(!live())return blocked();
   if(a.kind==='complete'&&a.result.version===loanTermsResolutionVersion){
    checked=verifyRecognitionLoanTermsSemantic(a,frame.basis,nodes,b)??undefined;
    if(!checked?.proofs[0]||!live())return blocked();
    const {requestId,sourceDigest,basisDigest}=frame;
    captureStage?.({stage:'verified_local_semantic',requestId,sourceDigest,basisDigest,mode:'loan_terms_continuation',
     semantic:checked.semantic,sourceProof:checked.proofs[0],sourceProofs:checked.proofs});
   }
   return {...receipt,partition:'exact_partition',branches:a.kind!=='complete'?[{id:a.kind==='information'?a.branch:'request',nodes:[],
    ...(a.kind==='open'?{pendingClarification:a.gap}:{}),
    facts:{origin:'local',access:'allowed',schemaOK:true,proof:'unknown',sourceIntact:true,affectedIntent:true,materialGap:true,
     noSourceOrPolicy:true,requestedUnknown:false,userCanResolve:true,catalogComplete:true,representable:'true',effect:false}}]:
    nodes.map(node=>({id:node.id,nodes:[node],facts:{origin:'local',access:'allowed',proof:'true',sourceIntact:true,
     modelPermitted:false,budgetAvailable:false,proofPossible:true,schemaOK:true,catalogComplete:true,representable:'true',action:'compute'}}))};
  },
  resolve:blocked,project:blocked,countTokens:blocked,dispatch:blocked,sourceCase:()=>null,
  verifyCandidate:blocked,resolveData:blocked,resolveViewsAndCommands:blocked,
  async graph(outcomes){
   if(a.kind!=='complete'||!live()||!same(outcomes,nodes.map(node=>({id:node.id,status:'semantic_ready',nodes:[node]}))))return blocked();
   return {nodes,bindings:[]};
  },
  planProof:{current,
   verifyNode:async(node,descriptor,frame)=>live()&&(pair?verifyRecognitionLoanPaymentPairNode(pair,node,descriptor,frame):
    frame.registryHash===recognitionWire.registryHash&&
    same(source.frame,{requestId:frame.requestId,sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest})&&
    recognitionNativeCalculatorVariant(descriptor,node.variant)===leaf&&same(node,single)),
   verifyBinding:async()=>false},
  execution:(offered)=>{
   if(offered!==ticket)throw denied();
   return {
    ...native,current:async p=>live()&&(!compiled||compiled===p)&&await current(),
    claimExecution:async p=>{
     if(compiled||!await current()||!live()||p.bindings.length||!same(nodes,p.nodes)||pair&&!isIssuedRecognitionLoanPaymentPairPlan(pair,p))return false;
     compiled=p;
     if(captureStage&&checked?.proofs[0]){
      const {requestId,sourceDigest,basisDigest,plan,planDigest,registryHash,nodes,bindings,visibleRoots,blocked,pruned}=p;
      captureStage({stage:'compiled_plan',requestId,sourceDigest,basisDigest,plan,planDigest,registryHash,
       nodes,bindings,visibleRoots,blocked,pruned,sourceProof:checked.proofs[0],sourceProofs:checked.proofs});
     }
     return true;
    },
    validateMaterialized:async (step,_execution,sources,plan)=>live()&&compiled===plan&&!sources.length&&
     same(step,compiled.plan.steps.find(x=>x.id===step.id)),
    verifyResultBinding:async()=>false,materialize:blocked,classifyError:async()=>'global' as const,
   };
  },
  async commit(offered,staged,stillCurrent){
   if(offered!==ticket||!live()||!await stillCurrent())return false;
   const proposal=loanTermsAnswerFromStage(staged,source.frame,
    {loanTermsVersion:a.kind==='open'?a.gap.version:a.parent.gap.version,
     loanTermsTargetDigest:a.kind==='open'?undefined:a.parent.digest},source.evidence.text);
   if(!proposal||proposal.kind!==a.kind)return false;
   if(a.kind==='complete'&&(!compiled||staged.planDigest!==compiled.planDigest))return false;
   await beforePublication?.();
   if(!live()||!await stillCurrent())return false;
   return context.commit(staged,proposal.answer,[],deadline);
  },
  async release(){},
 };
 const result=await coordinateRecognitionTurn({requestId:source.frame.requestId,original:context.environment.question,basis,
  deadline,tailMs:1000,certificate:null,deploymentScope,primaryProfileId:'no-model',maxOutputTokens:1},gates);
 if(result.status!=='committed')throw denied();
}
