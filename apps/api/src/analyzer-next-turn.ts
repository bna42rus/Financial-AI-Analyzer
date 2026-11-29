/** Ordinary turn assembly, shared by HTTP and synthetic acceptance. No DB
 * driver or acceptance oracle; callers provide guarded transaction callbacks. */
import {nextModelCall} from './analyzer-next-model-call.ts';
import {reviewNextUnderstanding} from './analyzer-next-review.ts';
import {presentNextResult} from './analyzer-next-presenter.ts';
import {nextUnderstandingCall} from './analyzer-next-understanding.ts';
import {nextInformationText} from '../../../packages/analyzer/src/next/information.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import type {SimpleIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {requiredCalculatorFields} from '../../../packages/analyzer/src/next/calculation.ts';
import type {State} from '../../../packages/analyzer/src/next/tasks.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {TurnResult,PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Prepared,Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {AssistantModel,AssistantJournal} from './assistant-workflow.ts';

function depositClarification(state:State,question:string):SimpleIntent|null{
 const pending=state.pending;
 if(!pending||pending.draft.kind!=='calculation'||pending.draft.calculator!=='deposit')return null;
 const draft=pending.draft;
 const missing=requiredCalculatorFields('deposit').filter(field=>draft.input[field]===undefined);
 if(draft.unresolvedFields?.length||missing.length!==1||missing[0]!=='capitalization')return null;
 // Resolve only a whole, explicit answer to this exact pending condition.
 const phrase=question.trim().toLocaleLowerCase('ru-RU').replace(/\s+/gu,' ').replace(/[.!?]+$/u,'').trimEnd();
 if(phrase!=='с капитализацией'&&phrase!=='без капитализации')return null;
 return {version:intentVersion,action:'calculate',binding:{mode:'answer',clarification:pending.handle,option:null},
  parameters:{calculator:'deposit',edits:[{field:'capitalization',op:'set',value:phrase==='с капитализацией',quote:question.trim()}]},
  presentation:{format:'auto',detail:'normal'}};
}

/** Same ordinary engine for HTTP and synthetic acceptance. The caller owns
 * authorization/read transactions; expectations are never execution services. */
export async function executeNextTurn(session:PrototypeSession,env:Environment,getModel:()=>AssistantModel,journal:AssistantJournal,authorize:()=>Promise<void>,readTool:(query:Query,task:Prepared,modelVersion:string)=>Promise<{answer:Answer;dependencyIds?:string[]}>,dispatch:'allow'|'replay_only'='allow'){
  const information=journal.receipt.calls.length?null:nextInformationText(env.question);
  if(information){
   await authorize();
   const result:TurnResult={status:'explanation',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false,preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
   const answer:Answer={registryVersion,mode:'ai',text:information};return {result,answer};
  }
  const clarification=journal.receipt.calls.length?null:depositClarification(session.snapshot(),env.question);
  const model=clarification?null:getModel();
  let prepared:Prepared|undefined,read:{answer:Answer;dependencyIds?:string[]}|undefined;
  const result=await session.run(env,{async understand(input){
   if(clarification)return {relevance:'financial',intent:clarification};
   return (await nextModelCall(model!,journal,nextUnderstandingCall(input,journal.receipt.calls[0]),0,dispatch)).value;
  }},{
   current:()=>env,authorize,
   review:async(input,reply)=>clarification!==null||reviewNextUnderstanding(input,reply,session.snapshot(),env,model!,journal,dispatch),
   tools:{guard:async task=>{await authorize();prepared=task;},read:async(query,task)=>{
    if(!model)throw Error('TASK_CONTEXT_INCOMPATIBLE');
    read=await readTool(query,task,model.bound.modelVersion);
    return read.answer.result!;
   }},
  });
  const answer=presentNextResult(result,prepared,read?.answer);if(prepared)answer.presentation=prepared.presentation;
  return {result:clarification?{...result,understandingCalls:0}:result,answer,dependencyIds:read?.dependencyIds,localClarification:clarification!==null};
}
