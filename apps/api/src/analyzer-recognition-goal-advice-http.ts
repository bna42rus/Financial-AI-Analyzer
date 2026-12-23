import {isDeepStrictEqual as same} from 'node:util';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
import {coordinateRecognitionTurn} from './analyzer-recognition-turn.ts';
import type {RecognitionCoordinatorPorts} from './analyzer-recognition-turn.ts';
import {recognitionCalculatorExecutionPorts} from './analyzer-recognition-calculator-execution.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {goalAdviceCurrent,goalAdviceTarget,goalAdviceAnswerFromStage} from './analyzer-recognition-goal-advice-c10.ts';
import type {SealedRecognitionPlan} from './analyzer-recognition-plan.ts';
import {recognitionNativeCalculator,recognitionNativeCalculatorVariant} from './analyzer-recognition-native-calculators.ts';
import {recognitionWire} from './analyzer-recognition-wire.ts';
import {HttpError} from './types.ts';
import type {RecognitionHttpStageObservation} from './analyzer-recognition-engine.ts';

const denied=()=>new HttpError(409,'AI_STATE_CHANGED');
const blocked=async():Promise<never>=>{throw denied();};
export async function executeRecognitionGoalAdviceHttp(context:NextRecognitionPublicationContext,deadline:number,deploymentScope:string,
 beforePublication?:()=>Promise<void>,captureStage?:(value:RecognitionHttpStageObservation)=>void){
 const a=context.goalAdvice;
 if(!a||!goalAdviceCurrent(a)||context.requiresSavedView||context.requiresStrictCalculatorReply||context.requiresSectionChainContinuation||
  context.expenseLoanFixture||context.purchaseAmountProof||context.plannedObligationView||context.savingsTargetEdit||context.loanTermsC10||context.ownedChoice)throw denied();
 const {source}=a,basis=context.basis,ticket=Object.freeze({}),budget=recognitionWorkBudget(deadline,()=>performance.now());
 const target=goalAdviceTarget(a.record.draft,budget);if(!target)throw denied();
 const node=target.node,native=recognitionCalculatorExecutionPorts();
 let claimed=false,compiled:SealedRecognitionPlan|undefined;
 const live=()=>goalAdviceCurrent(a)&&performance.now()<deadline;
 const current=async()=>{if(!live())return false;try{return await context.within(async()=>live());}catch{return false;}};
 const ports:RecognitionCoordinatorPorts<object>={
  now:()=>performance.now(),
  ...(captureStage?{observeTrace:(trace,frame)=>captureStage({stage:'coordinator_trace',...frame,trace})}:{}),
  authorize:(frame,t)=>same(source.frame,{requestId:frame.requestId,sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest})&&
   (t===undefined||t===ticket)?current():Promise.resolve(false),
  async claim(){if(claimed||!await current())return {state:'blocked'};claimed=true;return {state:'claimed',ticket};},
  async extract(_text,frame,b){
   const issued=await context.readRecognitionExtraction(b);if(issued.status!=='issued'||issued.source!==source)return blocked();
   return {sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest,evidence:{authority:'issued'}};
  },
  async bind(receipt){
   if(!live())return blocked();
   return {...receipt,partition:'exact_partition',branches:[node?{id:'request',nodes:[node],facts:{origin:'local',access:'allowed',
    proof:'true',sourceIntact:true,modelPermitted:false,budgetAvailable:false,proofPossible:true,schemaOK:true,catalogComplete:true,representable:'true',action:'compute'}}:
    {id:'request',nodes:[],facts:{origin:'local',access:'allowed',schemaOK:true,proof:'unknown',sourceIntact:true,affectedIntent:true,materialGap:true,
     noSourceOrPolicy:true,requestedUnknown:false,userCanResolve:true,catalogComplete:true,representable:'true',effect:false}}]};
  },
  resolve:blocked,project:blocked,countTokens:blocked,dispatch:blocked,sourceCase:()=>null,
  verifyCandidate:blocked,resolveData:blocked,resolveViewsAndCommands:blocked,
  async graph(outcomes){if(!node||!live()||!same(outcomes,[{id:'request',status:'semantic_ready',nodes:[node]}]))return blocked();return {nodes:[node],bindings:[]};},
  planProof:{current,verifyNode:async(n,d,frame)=>!!node&&live()&&frame.registryHash===recognitionWire.registryHash&&
   same(source.frame,{requestId:frame.requestId,sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest})&&
   recognitionNativeCalculatorVariant(d,n.variant)===recognitionNativeCalculator(node.operation!)&&same(n,node),verifyBinding:async()=>false},
  execution:(offered)=>{
   if(offered!==ticket||!node)throw denied();
   return {...native,current:async p=>live()&&(!compiled||compiled===p)&&await current(),claimExecution:async p=>{
    if(compiled||!await current()||!live()||p.bindings.length||!same(p.nodes,[node]))return false;compiled=p;return true;},
    validateMaterialized:async(step,_execution,sources,plan)=>live()&&compiled===plan&&!sources.length&&same(step,compiled.plan.steps.find(x=>x.id===step.id)),
    verifyResultBinding:async()=>false,materialize:blocked,classifyError:async()=>'global' as const};
  },
  async commit(offered,staged,stillCurrent){
   if(offered!==ticket||!live()||!await stillCurrent())return false;
   const answer=goalAdviceAnswerFromStage(a.record.draft,staged,budget);
   if(!answer||node&&(!compiled||compiled.planDigest!==staged.planDigest))return false;
   await beforePublication?.();if(!live()||!await stillCurrent())return false;
   return context.commit(staged,answer,[],deadline);
  },
  async release(){},
 };
 const result=await coordinateRecognitionTurn({requestId:source.frame.requestId,original:context.environment.question,basis,
  deadline,tailMs:1000,certificate:null,deploymentScope,primaryProfileId:'no-model',maxOutputTokens:1},ports);
 if(result.status!=='committed')throw denied();
}
