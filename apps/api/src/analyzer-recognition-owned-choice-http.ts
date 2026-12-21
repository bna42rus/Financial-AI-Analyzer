import {isDeepStrictEqual as same} from 'node:util';
import {calculatorText} from '../../../packages/analyzer/src/calculators.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionCalculatorExecutionPorts} from './analyzer-recognition-calculator-execution.ts';
import {exactRecognitionDeposit} from './analyzer-recognition-deposit-edit.ts';
import {recognitionNativeCalculator,recognitionNativeCalculatorVariant} from './analyzer-recognition-native-calculators.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
import type {SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {isIssuedRecognitionOwnedChoice,ownedChoiceQuestionAnswer} from './analyzer-recognition-owned-choice.ts';
import type {RecognitionOwnedChoiceGrant} from './analyzer-recognition-owned-choice.ts';
import {recognitionDepositCapitalizationChoice} from './analyzer-recognition-read-contract.ts';
import {coordinateRecognitionTurn} from './analyzer-recognition-turn.ts';
import type {RecognitionCoordinatorPorts} from './analyzer-recognition-turn.ts';
import type {RecognitionHttpStageObservation} from './analyzer-recognition-engine.ts';
import {HttpError} from './types.ts';

const denied=()=>new HttpError(409,'AI_STATE_CHANGED');
const blocked=async():Promise<never>=>{throw denied();};
export async function executeRecognitionOwnedChoiceHttp(context:NextRecognitionPublicationContext,grant:RecognitionOwnedChoiceGrant,
 deadline:number,beforePublication?:()=>Promise<void>,captureStage?:(stage:RecognitionHttpStageObservation)=>void){
 if(!isIssuedRecognitionOwnedChoice(grant)||context.requiresSavedView||context.requiresStrictCalculatorReply||
   context.requiresSectionChainContinuation||context.expenseLoanFixture||context.purchaseAmountProof||context.plannedObligationView||
   context.savingsTargetEdit||context.depositEdit||context.loanTermsC10)throw denied();
 if(grant.kind!=='open'&&grant.version!==recognitionDepositCapitalizationChoice){
  const m=await import('./analyzer-recognition-ledger-output-choice-http.ts');
  return m.executeRecognitionLedgerOutputChoiceHttp(context,grant,deadline,beforePublication,grant.selection==='merchant_groups'?captureStage:undefined);
 }
 const {source}=grant,frame=source.frame,leaf=recognitionNativeCalculator('deposit')!,ticket=Object.freeze({});
 const node:VerifiedRecognitionNode|undefined=grant.kind==='complete'?
  {id:'calculator',...leaf.leaf,visible:true,variant:leaf.variant,proof:'true',parameters:grant.parameters}:undefined;
 const live=()=>isIssuedRecognitionOwnedChoice(grant)&&performance.now()<deadline;
 const current=async()=>{try{return live()&&await context.within(async()=>live());}catch{return false;}};
 let claimed=false,compiled:SealedRecognitionPlan|undefined;
 const native=recognitionCalculatorExecutionPorts();
 const ports:RecognitionCoordinatorPorts<object>={
  now:()=>performance.now(),
  authorize:(f,t)=>same(frame,{requestId:f.requestId,sourceDigest:f.sourceDigest,basisDigest:f.basisDigest})&&
   (t===undefined||t===ticket)?current():Promise.resolve(false),
  async claim(){if(claimed||!await current())return {state:'blocked'};claimed=true;return {state:'claimed',ticket};},
  async extract(_s,f,b){
   const issued=await context.readRecognitionExtraction(b);
   if(issued.status!=='issued'||issued.source!==source||!live())return blocked();
   return {sourceDigest:f.sourceDigest,basisDigest:f.basisDigest,evidence:{authority:'issued'}};
  },
  async bind(r){
   if(!live())return blocked();
   return {...r,partition:'exact_partition',branches:[node?{id:'request',nodes:[node],facts:{
    origin:'local',access:'allowed',schemaOK:true,proof:'true',sourceIntact:true,effect:false,action:'compute',
    modelPermitted:false,budgetAvailable:false,proofPossible:true,catalogComplete:true,representable:'true'}}:
    {id:'request',nodes:[],facts:{origin:'local',access:'allowed',schemaOK:true,proof:'unknown',sourceIntact:true,
     affectedIntent:true,materialGap:true,noSourceOrPolicy:true,requestedUnknown:false,userCanResolve:true,
     catalogComplete:true,representable:'true',effect:false}}]};
  },
  resolve:blocked,project:blocked,countTokens:blocked,dispatch:blocked,sourceCase:()=>null,
  verifyCandidate:blocked,resolveData:blocked,resolveViewsAndCommands:blocked,
  async graph(outcomes){
   if(!node||!live()||!same(outcomes,[{id:'request',status:'semantic_ready',nodes:[node]}]))return blocked();
   return {nodes:[node],bindings:[]};
  },
  planProof:{current,verifyBinding:async()=>false,verifyNode:async(n,d,f)=>live()&&same(n,node)&&
   recognitionNativeCalculatorVariant(d,n.variant)===leaf&&same(frame,{requestId:f.requestId,sourceDigest:f.sourceDigest,basisDigest:f.basisDigest})},
  execution(t){if(t!==ticket||!node)throw denied();
   return {...native,current:async p=>live()&&(!compiled||compiled===p)&&await current(),
    async claimExecution(p){if(compiled||!await current()||!same(p.nodes,[node])||p.bindings.length||!same(p.visibleRoots,[node.id]))return false;
     compiled=p;return true;},
    validateMaterialized:async(s,_d,links,p)=>live()&&compiled===p&&!links.length&&same(compiled.plan.steps,[s]),
    verifyResultBinding:async()=>false,materialize:blocked,classifyError:async()=>'global' as const};
  },
  async commit(t,s,again){
   if(t!==ticket||!await again()||!live())return false;
   let answer:Answer;
   if(grant.kind==='open'){
    const request=ownedChoiceQuestionAnswer(grant.draft);
    if(!request)return false;
    answer=request;
   }
   else{
    const output=s.execution?.outputs[0]?.outputs[0]?.fact;
    const calculation=output?.quality==='exact'?output.value as Answer['calculation']:undefined;
    if(calculation?.kind!=='deposit'||!compiled||s.planDigest!==compiled.planDigest)return false;
    answer={registryVersion,mode:'deterministic',calculation,text:calculatorText(calculation)};
    const exact=exactRecognitionDeposit(s,answer,frame.basisDigest,true,recognitionWorkBudget(deadline,()=>performance.now()));
    if(!exact||!same(exact.node,node))return false;
   }
   await beforePublication?.();
   return live()&&await again()&&await context.commit(s,answer,[],deadline);
  },
  async release(){},
 };
 const result=await coordinateRecognitionTurn({requestId:frame.requestId,original:context.environment.question,basis:context.basis,
  deadline,tailMs:1000,certificate:null,deploymentScope:'test',primaryProfileId:'no-model',maxOutputTokens:1},ports);
 if(result.status!=='committed')throw denied();
}
