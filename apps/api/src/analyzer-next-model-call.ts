/** Bounded understanding and review slots. A committed sent marker prevents
 * retries even if the worker loses ownership before recording the result. */
import {createHash} from 'node:crypto';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import type {AssistantJournal,AssistantModel,CallReceipt,CompletionInput} from './assistant-workflow.ts';
import type {Usage} from '../../../packages/analyzer/src/cost.ts';
import {BenchmarkFailure,isDeadlineBeforeSemanticFetch,transportDiagnostic} from './benchmark-transport.ts';
import {nextReceiptPhases,validNextReceiptRoute,strongDispatchIndex} from './analyzer-next-routing.ts';
function usageFitsBound(usage:Usage,bound:AssistantModel['bound']){
 return usage.modelVersion===bound.modelVersion&&Number.isSafeInteger(usage.inputTokens)&&usage.inputTokens>=0&&usage.inputTokens<=bound.inputTokens&&
  Number.isSafeInteger(usage.outputTokens)&&usage.outputTokens>=0&&usage.outputTokens<=bound.outputTokens;
}
export function nextCallFingerprint(input:CompletionInput){
 // PostgreSQL jsonb may reorder object keys. Array order and explicit nulls
 // retain their meaning; equivalent object key order never means a new call.
 const stable=JSON.stringify(input,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0)):value);
 return createHash('sha256').update('cashneuro-next-call/1\0'+stable).digest('hex');
}
export async function nextModelCall(model:AssistantModel,journal:AssistantJournal,input:CompletionInput,index:0|1|2=0,dispatch:'allow'|'replay_only'='allow',legacyPilot=false,deadline?:number){
 const exactRecognition=input.protocol==='cashneuro-semantic-http/2'||input.protocol==='cashneuro-minimized-proposal-http/1';
 if(journal.receipt.agent||input.protocol==='cashneuro-agent/1')throw new AssistantError('ASSISTANT_CALL_LIMIT');
 if(exactRecognition&&(index!==0||journal.receipt.route||journal.receipt.calls.length>1||legacyPilot||
   !journal.recordDispatch||!journal.recordSettlement)){
  throw new AssistantError('ASSISTANT_CALL_LIMIT');
 }
 if(![0,1,2].includes(index)||!['allow','replay_only'].includes(dispatch)||typeof legacyPilot!=='boolean'||legacyPilot&&index!==0||
   !validNextReceiptRoute(journal.receipt)||input.phase!==nextReceiptPhases(journal.receipt)[index]||journal.receipt.calls.length<index)throw new AssistantError('ASSISTANT_CALL_LIMIT');
 const recoveryReview=journal.receipt.route?.reason==='invalid_review'&&index===2;
 if(recoveryReview?(input.phase!=='check_changes'||input.protocol!=='cashneuro-strong-review/1'):
    input.protocol==='cashneuro-strong-review/1')throw new AssistantError('ASSISTANT_REVIEW_PREREQUISITE');
 const interpretation=journal.receipt.calls[recoveryReview?0:index-1];
 if(input.phase==='check_changes'&&(interpretation?.state!=='received'||interpretation.phase!=='understand'||
    !interpretation.usage))throw new AssistantError('ASSISTANT_REVIEW_PREREQUISITE');
 const independentSlot=strongDispatchIndex(journal.receipt);
 if((recoveryReview&&model.bound.modelVersion===interpretation?.usage?.modelVersion)||
   (index===1&&independentSlot===1&&model.bound.modelVersion===journal.receipt.calls[0]?.usage?.modelVersion))
  throw new AssistantError('ASSISTANT_MODEL_CHANGED');
 return recordedModelCall(model,journal,input,index,dispatch,legacyPilot,deadline,exactRecognition);
}

/** Same transport, atomic reserve, settle and unknown-delivery rules. A new
 * protocol never gains access to the three-slot legacy review/recovery lane. */
export async function agentModelCall(model:AssistantModel,journal:AssistantJournal,input:CompletionInput,index:number,deadline:number){
 const policy=journal.receipt.agent;
 if(input.protocol!=='cashneuro-agent/1'||input.phase!=='agent_action'||policy?.version!=='cashneuro-agent/1'||journal.receipt.route||
  !journal.recordDispatch||!journal.recordSettlement||!Number.isSafeInteger(index)||index<0||index>=policy.maxModelCalls||index>7||
  journal.receipt.calls.length<index||journal.receipt.calls.slice(0,index).some(c=>c.phase!=='agent_action'||c.state!=='received')||
  !Number.isFinite(deadline))throw new AssistantError('ASSISTANT_CALL_LIMIT');
 return recordedModelCall(model,journal,input,index,'allow',false,deadline,false);
}
async function recordedModelCall(model:AssistantModel,journal:AssistantJournal,input:CompletionInput,index:number,dispatch:'allow'|'replay_only',legacyPilot:boolean,deadline:number|undefined,exactRecognition:boolean){
 const fingerprint=legacyPilot?createHash('sha256').update(JSON.stringify(input)).digest('hex'):nextCallFingerprint(input),old=journal.receipt.calls[index];
 if(old){
  if(old.fingerprint!==fingerprint||old.phase!==input.phase)throw new AssistantError('ASSISTANT_REQUEST_CHANGED');
  if(old.state==='sent'||old.state==='unknown')throw new AssistantError('ASSISTANT_DELIVERY_UNKNOWN');
  if(old.state!=='received')throw new AssistantError(old.code??'ASSISTANT_MODEL_ERROR');
  if(!old.usage)throw new AssistantError('ASSISTANT_JOURNAL_INVALID');
  // Never attribute another model's stored interpretation to this model.
  // This is a replay failure, not grounds for another paid call.
  if(!usageFitsBound(old.usage,model.bound))throw new AssistantError('ASSISTANT_MODEL_CHANGED');
  return {value:structuredClone(old.value),usage:structuredClone(old.usage),replayed:true};
 }
 if(dispatch==='replay_only')throw new AssistantError('PILOT_REPLAY_MISSING');
 if(deadline!==undefined&&performance.now()>=deadline)throw new AssistantError('ASSISTANT_TURN_DEADLINE');
 let attempted=false,sent=false,usage:Usage|undefined;
 async function recordSettlement(call:CallReceipt){
  if(journal.recordSettlement)await journal.recordSettlement(index,call);
  else{
   await journal.settle(index,call.usage);
   journal.receipt.calls[index]=call;
   await journal.persist();
  }
 }
 try{
  const result=await model.complete(input,async()=>{
   if(deadline!==undefined&&performance.now()>=deadline)throw new AssistantError('ASSISTANT_TURN_DEADLINE');
   if(attempted)throw new AssistantError('ASSISTANT_DUPLICATE_DISPATCH');attempted=true;
   const call:CallReceipt={fingerprint,phase:input.phase,state:'sent'};
   if(journal.recordDispatch){
    await journal.recordDispatch(index,model.bound,call,deadline);
   }else{
    await journal.reserve(index,model.bound);journal.receipt.calls.push(call);await journal.persist();
   }
   sent=true;
  },undefined,deadline);
  if(!sent)throw new AssistantError('ASSISTANT_DISPATCH_NOT_RECORDED');
  usage=structuredClone(result.usage);const value=structuredClone(result.value);
  const changed=!usageFitsBound(usage,model.bound);
  await recordSettlement({...journal.receipt.calls[index]!,state:changed?'failed':'received',
   value,usage:structuredClone(usage),...(changed?{code:'ASSISTANT_PROVIDER_CHANGED'}:{})});
  if(changed)throw new AssistantError('ASSISTANT_PROVIDER_CHANGED');
  return {value:structuredClone(value),usage:structuredClone(usage),replayed:false};
 }catch(error){
  if(!attempted&&!sent&&error instanceof BenchmarkFailure&&error.code==='BENCH_CONTEXT_LIMIT')throw new AssistantError('ASSISTANT_REQUEST_CONTEXT_LIMIT');
  if(sent&&journal.receipt.calls[index]!.state==='sent'){
   if(exactRecognition&&isDeadlineBeforeSemanticFetch(error)&&journal.recordSettlement){
    await journal.recordSettlement(index,{...journal.receipt.calls[index]!,state:'failed',code:'ASSISTANT_TURN_DEADLINE'},'not_sent');
    throw new AssistantError('ASSISTANT_TURN_DEADLINE');
   }
   usage??=(error as {usage?:Usage})?.usage;
   const changed=usage!==undefined&&!usageFitsBound(usage,model.bound);
   const transport=changed?undefined:transportDiagnostic(error);
   await recordSettlement({...journal.receipt.calls[index]!,state:usage?'failed':'unknown',...(usage?{usage:structuredClone(usage)}:{}),
    ...(transport?{transport}:{}),code:changed?'ASSISTANT_PROVIDER_CHANGED':usage?'ASSISTANT_RESPONSE_INVALID':'ASSISTANT_DELIVERY_UNKNOWN'});
   if(changed)throw new AssistantError('ASSISTANT_PROVIDER_CHANGED');
  }
  throw new AssistantError(sent&&journal.receipt.calls[index]?.state==='unknown'?'ASSISTANT_DELIVERY_UNKNOWN':error instanceof AssistantError?error.code:error instanceof Error&&/^(?:AI_|ASSISTANT_|PILOT_)[A-Z0-9_]{1,70}$/.test(error.message)?error.message:'ASSISTANT_MODEL_ERROR');
 }
}
