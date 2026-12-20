import { isDeepStrictEqual as same } from 'node:util';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { NextRecognitionPublicationContext } from './analyzer-next-store.ts';
import { prepareRecognitionExpenseLoanComposition } from './analyzer-recognition-expense-loan-composition.ts';
import { recognitionExpenseLoanAnswer } from './analyzer-recognition-expense-loan-window.ts';
import { recognitionLedgerExecutionPorts } from './analyzer-recognition-ledger-execution.ts';
import { coordinateRecognitionTurn } from './analyzer-recognition-turn.ts';
import type { RecognitionCoordinatorPorts } from './analyzer-recognition-turn.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import { HttpError } from './types.ts';

/** Explicit one-request synthetic path. No default dispatch, model call,
 * paid recovery, command capability or historical fallback is present. */
export async function executeRecognitionExpenseLoanFixture(context:NextRecognitionPublicationContext,deadline:number,
  beforePublication?:()=>Promise<void>):Promise<void>{
  const admitted=context.expenseLoanFixture;
  if(!admitted||!context.readExactLedgerCalendar||context.savingsTargetEdit||context.requiresSavedView||
    context.requiresStrictCalculatorReply||context.plannedObligationView)throw new HttpError(409,'AI_STATE_CHANGED');
  const {source,proof}=admitted;
  const ticket=Object.freeze({});
  let claimed=false;
  const refused=async():Promise<never>=>{throw new TypeError('ANALYZER_EXPENSE_LOAN_FIXTURE_DENIED');};
  const current=async()=>{
    try{return await context.within(async()=>performance.now()<deadline);}catch{return false;}
  };
  const ledger=recognitionLedgerExecutionPorts(context,false,source);
  const c=prepareRecognitionExpenseLoanComposition(source,proof,ledger,{current,claimExecution:current});
  if(!c)throw new HttpError(409,'AI_STATE_CHANGED');
  const ports:RecognitionCoordinatorPorts<object>={
    now:()=>performance.now(),
    authorize:(frame,t)=>same(source.frame,{requestId:frame.requestId,sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest})&&
      (t===undefined||t===ticket)?current():Promise.resolve(false),
    async claim(){if(claimed||!await current())return {state:'blocked'};claimed=true;return {state:'claimed',ticket};},
    async extract(_text,frame,budget){
      const live=await context.readRecognitionExtraction(budget);
      if(live.status!=='issued'||live.source!==source)return refused();
      return {sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest,evidence:{authority:'issued'}};
    },
    async bind(receipt){return {...receipt,partition:'exact_partition',branches:proof.nodes.map(node=>({id:node.id,nodes:[node],
      facts:{origin:'local',access:'allowed',proof:'true',sourceIntact:true,modelPermitted:false,budgetAvailable:false,
        proofPossible:true,schemaOK:true,catalogComplete:true,representable:'true',action:'compute'}}))};},
    resolve:refused,project:refused,countTokens:refused,dispatch:refused,sourceCase:()=>null,
    verifyCandidate:refused,resolveData:refused,resolveViewsAndCommands:refused,
    async graph(outcomes){
      if(outcomes.length!==proof.nodes.length||!outcomes.every((r,i)=>r.status==='semantic_ready'&&
        r.id===proof.nodes[i]!.id&&same(r.nodes,[proof.nodes[i]!])) )return refused();
      return {nodes:proof.nodes,bindings:[proof.binding]};
    },
    planProof:{...c.planProof,current},
    execution:offered=>{if(offered!==ticket)throw new TypeError('ANALYZER_EXPENSE_LOAN_WRONG_TICKET');return c.execution;},
    async commit(offered,staged,stillCurrent){
      if(offered!==ticket||!await stillCurrent())return false;
      const evidence=await c.readPublicationEvidence(staged,admitted.windows(),recognitionWorkBudget(deadline,()=>performance.now()));
      if(!evidence)return false;
      const answer=recognitionExpenseLoanAnswer(staged,evidence.receipt.version);
      if(!answer)return false;
      await beforePublication?.();
      if(!await stillCurrent())return false;
      return context.commit(staged,answer,evidence.transactions,deadline,evidence.statementFiles,evidence.receipt);
    },
    async release(){},
  };
  const result=await coordinateRecognitionTurn({requestId:source.frame.requestId,original:context.environment.question,
    basis:context.basis,deadline,tailMs:1000,certificate:null,deploymentScope:'test',primaryProfileId:'no-model',maxOutputTokens:1},ports);
  if(result.status!=='committed')throw new HttpError(409,'AI_STATE_CHANGED');
}
