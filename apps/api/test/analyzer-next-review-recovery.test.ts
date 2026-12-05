import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog,id,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {AssistantJournal,AssistantModel,CompletionInput,RunReceipt} from '../src/assistant-workflow.ts';
import {assistantWorkflowVersion} from '../src/assistant-workflow.ts';
import {checkedAssistantReceipt} from '../src/assistant-journal.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {nextReviewVersion,strongReviewProtocol} from '../src/analyzer-next-review.ts';
import {nextReceiptPhases,strongDispatchIndex,strongUnderstandingIndex,validNextReceiptRoute} from '../src/analyzer-next-routing.ts';
import {nextModelCall} from '../src/analyzer-next-model-call.ts';

const question='Рассчитай вклад 75000 рублей. Ставка 12% годовых. Срок 3 месяца. Капитализация ежемесячная. Пополнений нет.';
const env:Environment={scope,requestId:id(1970),question,date:'2026-12-05',global:{revision:0,filter:{},touched:{}},catalog,dataRevision:'1',accessRevision:'1'};
const edit=(field:string,value:unknown,quote:string)=>({field,op:'set',value,quote});
const candidate={relevance:'financial',intent:{version:intentVersion,action:'calculate',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},
 parameters:{calculator:'deposit',edits:[
  edit('principalRubles','75000','75000 рублей'),edit('annualRatePercent','12','12% годовых'),edit('months',3,'3 месяца'),
  edit('capitalization',true,'Капитализация ежемесячная'),edit('monthlyAdditionRubles','0','Пополнений нет')]}}};
const verdict=(accepted:boolean,quote=question)=>({version:nextReviewVersion,decision:accepted?'accept':'reject',conditions:[{quote,covered:accepted}]});
const weak='openai/gpt-oss-120b',strong='deepseek-ai/DeepSeek-V4-Pro';
const invalid={version:nextReviewVersion,decision:'accept',conditions:[{quote:'not in the source',covered:true}]};

function harness(options:{firstReview?:unknown;secondReview?:unknown;noStrong?:boolean;reviewUnknown?:boolean;noBudget?:boolean;deadline?:number}={}){
 const sends:CompletionInput[]=[],reserved:{index:number;model:string}[]=[],settled:number[]=[],diagnostics:string[]=[];
 const journal:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},
  async reserve(index,bound){if(options.noBudget&&index===2)throw Error('AI_PROJECT_COST_EXHAUSTED');reserved.push({index,model:bound.modelVersion});},
  async settle(index){settled.push(index);}};
 const model=(name:string):AssistantModel=>({bound:{modelVersion:name,inputTokens:131072,outputTokens:2400},async complete(call,before){
  await before();sends.push(structuredClone(call));
  const usage={modelVersion:name,inputTokens:100,outputTokens:50};
  if(call.phase==='check_changes'&&name===weak&&options.reviewUnknown)throw Error('synthetic unknown delivery');
  if(name===strong){assert.equal(call.phase,'check_changes');assert.equal(call.protocol,strongReviewProtocol);}
  return {value:call.phase==='understand'?candidate:name===weak?(options.firstReview??invalid):(options.secondReview??verdict(true)),usage};
 }});
 const execute=(receipt?:RunReceipt,dispatch:'allow'|'replay_only'='allow')=>{
  if(receipt)journal.receipt=structuredClone(receipt);
  return executeNextTurn(new PrototypeSession(scope),env,()=>model(weak),journal,async()=>{},async()=>assert.fail('no ledger read'),dispatch,{
   ...(options.noStrong?{}:{strong:()=>model(strong)}),diagnose:code=>diagnostics.push(code),deadline:options.deadline});
 };
 return {execute,journal,sends,reserved,settled,diagnostics,model};
}
test('invalid reviewer evidence admits exactly one independent strong review, preserves raw receipts and replays without a send',async()=>{
 const h=harness(),out=await h.execute();
 assert.equal(out.result.status,'completed');
 assert.equal(out.result.understandingCalls,1);
 assert.equal(out.answer.calculation?.kind,'deposit');
 if(out.answer.calculation?.kind!=='deposit')assert.fail('deposit');
 assert.equal(out.answer.calculation.endingMinor,'7727258');
 assert.deepEqual(h.reserved,[{index:0,model:weak},{index:1,model:weak},{index:2,model:strong}]);
 assert.deepEqual(h.settled,[0,1,2]);assert.deepEqual(h.diagnostics,['review_invalid']);
 const receipt=h.journal.receipt;
 assert.deepEqual(receipt.route,{version:'cashneuro-next-model-route/4',reason:'invalid_review'});
 assert.deepEqual(receipt.calls.map(call=>call.phase),['understand','check_changes','check_changes']);
 assert.deepEqual(receipt.calls[1]?.value,invalid);
 assert.equal(strongDispatchIndex(receipt),2);assert.equal(strongUnderstandingIndex(receipt),null);
 assert.deepEqual(nextReceiptPhases(receipt),['understand','check_changes','check_changes']);
 assert.equal(validNextReceiptRoute(receipt),true);
 assert.deepEqual(checkedAssistantReceipt({version:assistantWorkflowVersion,receipt},receipt.fingerprint),receipt);
 const review=h.sends[2]!.input as Record<string,unknown>;
 assert.equal(review.question,question);assert.ok(review.candidate&&review.effect);
 assert.ok(!JSON.stringify(review).includes('not in the source'));assert.ok(!JSON.stringify(review).includes(scope.chatId));
 const before=structuredClone(receipt),replayed=await h.execute(before,'replay_only');
 assert.equal(replayed.result.status,'completed');assert.deepEqual(h.journal.receipt,before);
 assert.equal(h.sends.length,3);assert.equal(h.reserved.length,3);
 await assert.rejects(nextModelCall(h.model(strong),h.journal,h.sends[2]!,1,'allow'),/REVIEW_PREREQUISITE|REQUEST_CHANGED|CALL_LIMIT/u);
});
test('a valid negative verdict, unavailable fallback, or unknown delivery never launches a third slot',async()=>{
 for(const [options,expected] of [
  [{firstReview:verdict(false)},'SEMANTIC_REVIEW_REJECTED'],
  [{noStrong:true},'SEMANTIC_REVIEW_FAILED'],
  [{reviewUnknown:true},'ASSISTANT_DELIVERY_UNKNOWN'],
 ] as const){
  const h=harness(options),out=await h.execute();
  assert.equal(out.result.status,'failed');
  if(out.result.status==='failed')assert.equal(out.result.code,expected);
  assert.equal(h.sends.length,2);assert.equal(h.journal.receipt.route,undefined);
 }
});
test('the third reviewer must still give a valid positive verdict; it cannot change the candidate or force a fourth slot',async()=>{
 for(const secondReview of [verdict(false),invalid,{...candidate}]){
  const h=harness({secondReview}),out=await h.execute();
  assert.equal(out.result.status,'failed');assert.ok(!out.answer.calculation);
  assert.equal(h.sends.length,3);assert.equal(h.journal.receipt.calls.length,3);
  assert.equal(h.journal.receipt.route?.reason,'invalid_review');
 }
});
test('a recorded recovery cannot use a valid original verdict or an unknown delivery as a recovery prerequisite',async()=>{
 const h=harness();await h.execute();const receipt=structuredClone(h.journal.receipt);
 const unknown=structuredClone(receipt);
 unknown.calls[1]={...unknown.calls[1]!,state:'unknown'};
 assert.equal(validNextReceiptRoute(unknown),false);
 const malformedRoute=structuredClone(receipt);malformedRoute.calls=malformedRoute.calls.slice(0,1);
 assert.equal(validNextReceiptRoute(malformedRoute),false);
 const accepted=structuredClone(receipt);accepted.calls[1]!.value=verdict(true);
 const out=await h.execute(accepted,'replay_only');
 assert.equal(out.result.status,'failed');
 if(out.result.status==='failed')assert.equal(out.result.code,'ASSISTANT_REQUEST_CHANGED');
 assert.equal(h.sends.length,3);
});
test('budget refusal at the third slot does not resend either earlier request or execute a plan',async()=>{
 const h=harness({noBudget:true}),out=await h.execute();
 assert.equal(out.result.status,'failed');
 if(out.result.status==='failed')assert.equal(out.result.code,'AI_PROJECT_COST_EXHAUSTED');
 assert.equal(h.sends.length,2);assert.equal(h.journal.receipt.calls.length,2);
});
test('a valid first review keeps the ordinary two-slot route',async()=>{
 const h=harness({firstReview:verdict(true)}),out=await h.execute();
 assert.equal(out.result.status,'completed');assert.equal(h.sends.length,2);
 assert.equal(h.journal.receipt.route,undefined);
});
