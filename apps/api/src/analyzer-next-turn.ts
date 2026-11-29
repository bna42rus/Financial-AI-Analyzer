/** Ordinary turn assembly, shared by HTTP and synthetic acceptance. No DB
 * driver or acceptance oracle; callers provide guarded transaction callbacks. */
import {nextModelCall} from './analyzer-next-model-call.ts';
import {reviewNextUnderstanding} from './analyzer-next-review.ts';
import {presentNextResult} from './analyzer-next-presenter.ts';
import {nextUnderstandingCall} from './analyzer-next-understanding.ts';
import {nextInformationText} from '../../../packages/analyzer/src/next/information.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {TurnResult,PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Prepared,Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {AssistantModel,AssistantJournal} from './assistant-workflow.ts';

/** Same ordinary engine for HTTP and synthetic acceptance. The caller owns
 * authorization/read transactions; expectations are never execution services. */
export async function executeNextTurn(session:PrototypeSession,env:Environment,getModel:()=>AssistantModel,journal:AssistantJournal,authorize:()=>Promise<void>,readTool:(query:Query,task:Prepared,modelVersion:string)=>Promise<{answer:Answer;dependencyIds?:string[]}>,dispatch:'allow'|'replay_only'='allow'){
  const information=journal.receipt.calls.length?null:nextInformationText(env.question);
  if(information){
   await authorize();
   const result:TurnResult={status:'explanation',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false,preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
   const answer:Answer={registryVersion,mode:'ai',text:information};return {result,answer};
  }
  const model=getModel();let prepared:Prepared|undefined,read:{answer:Answer;dependencyIds?:string[]}|undefined;
  const result=await session.run(env,{async understand(input){return (await nextModelCall(model,journal,nextUnderstandingCall(input,journal.receipt.calls[0]),0,dispatch)).value;}},{
   current:()=>env,authorize,
   review:(input,reply)=>reviewNextUnderstanding(input,reply,session.snapshot(),env,model,journal,dispatch),
   tools:{guard:async task=>{await authorize();prepared=task;},read:async(query,task)=>{
    read=await readTool(query,task,model.bound.modelVersion);
    return read.answer.result!;
   }},
  });
  const answer=presentNextResult(result,prepared,read?.answer);if(prepared)answer.presentation=prepared.presentation;
  return {result,answer,dependencyIds:read?.dependencyIds};
}
