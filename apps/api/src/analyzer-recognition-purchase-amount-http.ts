import {isDeepStrictEqual as same} from 'node:util';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
import {coordinateRecognitionTurn,isIssuedRecognitionStaged} from './analyzer-recognition-turn.ts';
import type {RecognitionCoordinatorPorts} from './analyzer-recognition-turn.ts';
import {isIssuedRecognitionPurchaseAmount} from './analyzer-recognition-purchase-amount.ts';
import {purchaseAmountAnswer} from './analyzer-recognition-purchase-amount-display.ts';
import {recognitionLedgerExecutionPorts} from './analyzer-recognition-ledger-execution.ts';
import type {SealedRecognitionPlan} from './analyzer-recognition-plan.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import {HttpError} from './types.ts';

/** Explicit one-request capability, never a production resolver or generic
 * fallback. No imported recipe, SQL supplied by a caller, Ref or model call. */
export async function executeRecognitionPurchaseAmount(context:NextRecognitionPublicationContext,deadline:number,before?:()=>Promise<void>){
 const a=context.purchaseAmountProof;if(!a)throw new HttpError(409,'AI_STATE_CHANGED');
 const {source,proof}=a,ticket=Object.freeze({});
 const live=()=>isIssuedRecognitionPurchaseAmount(proof,source,context.basis);
 const refused=async():Promise<never>=>{throw new TypeError('RECOGNITION_PURCHASE_AMOUNT_UNAVAILABLE');};
 const current=async()=>{try{return live()&&performance.now()<deadline&&await context.within(async()=>true);}catch{return false;}};
 let claimed=false,plan:SealedRecognitionPlan|undefined;
 const ledger=recognitionLedgerExecutionPorts(context,false,false,()=>live()?a:null);
 const node=proof.node;
 const ports:RecognitionCoordinatorPorts<object>={
  now:()=>performance.now(),
  authorize:async(f,t)=>source.frame.requestId===f.requestId&&source.frame.sourceDigest===f.sourceDigest&&
   source.frame.basisDigest===f.basisDigest&&(t===undefined||t===ticket)&&await current(),
  async claim(){if(claimed||!await current())return {state:'blocked'};claimed=true;return {state:'claimed',ticket};},
  async extract(_s,f,b){
   const read=await context.readRecognitionExtraction(b);
   if(read.status!=='issued'||read.source!==source||!live())return refused();
   return {sourceDigest:f.sourceDigest,basisDigest:f.basisDigest,evidence:{authority:'issued'}};
  },
  async bind(r){return {...r,partition:'exact_partition',branches:[{id:node.id,nodes:[node],
   facts:{origin:'local',access:'allowed',proof:'true',sourceIntact:true,modelPermitted:false,budgetAvailable:false,
    proofPossible:true,schemaOK:true,catalogComplete:true,representable:'true',action:'compute'}}]};},
  resolve:refused,project:refused,countTokens:refused,dispatch:refused,sourceCase:()=>null,
  verifyCandidate:refused,resolveData:refused,resolveViewsAndCommands:refused,
  async graph(o){if(o.length!==1||o[0]?.status!=='semantic_ready'||o[0].id!==node.id||!same(o[0].nodes,[node])||!live())return refused();
   return {nodes:[node],bindings:[]};},
  planProof:{current,verifyBinding:async()=>false,verifyNode:async(n,d,f)=>live()&&same(n,node)&&d.owner==='ledger'&&d.key===recognitionExecutionKey(node)&&
   f.requestId===source.frame.requestId&&f.sourceDigest===source.frame.sourceDigest&&f.basisDigest===source.frame.basisDigest},
  execution:t=>({
   current,async claimExecution(p){if(t!==ticket||plan||!await current()||!same(p.nodes,[node])||p.bindings.length||!same(p.visibleRoots,[node.id]))return false;
    plan=p;return true;},verifyResultBinding:async()=>false,materialize:refused,
   validateMaterialized:async(s,d,links,p)=>live()&&plan===p&&p.plan.steps.length===1&&same(p.plan.steps[0],s)&&s.id===node.id&&d.owner==='ledger'&&
    d.key===recognitionExecutionKey(node)&&!links.length,
   invoke:ledger.invoke,verifyResult:ledger.verifyResult,verifyOutput:ledger.verifyOutput,verifyIndependentOutput:async()=>false,classifyError:async()=>'global',
  }),
  async commit(t,s,again){
   if(t!==ticket||!plan||s.planDigest!==plan.planDigest||!isIssuedRecognitionStaged(s,source.frame)||!await again())return false;
   const answer=purchaseAmountAnswer(s,node,proof.view);if(!answer)return false;
   const deps=answer.mode==='unavailable'?{transactions:[],statements:[]}:(await ledger.readVerifiedRootLineages(plan,[node.id]))?.get(node.id);if(!deps)return false;
   await before?.();if(!await again())return false;
   return context.commit(s,answer,deps.transactions,deadline,deps.statements);
  },async release(){},
 };
 const r=await coordinateRecognitionTurn({requestId:source.frame.requestId,original:context.environment.question,basis:context.basis,deadline,
  tailMs:1000,certificate:null,deploymentScope:'test',primaryProfileId:'no-model',maxOutputTokens:1},ports);
 if(r.status!=='committed')throw new HttpError(409,'AI_STATE_CHANGED');
}
