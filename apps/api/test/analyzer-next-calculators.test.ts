import {test} from 'node:test';
import assert from 'node:assert/strict';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {nextReviewVersion} from '../src/analyzer-next-review.ts';
import type {AssistantJournal,AssistantModel} from '../src/assistant-workflow.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import {taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {understandingPrompt,understandingSchema} from '../../../packages/analyzer/src/next/understanding.ts';
import {calculationUnderstandingSchema} from '../../../packages/analyzer/src/next/calculation-understanding.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {calculatorExamples,exampleMatches} from '../../../packages/analyzer/test/fixtures/next-calculators.ts';
import {scope,catalog,id} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {connectedCases,runConnectedTurn} from '../src/analyzer-next-connected-pilot.ts';
const environment=(n:number,question:string)=>({scope,requestId:id(n),question,date:'2026-11-29',global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog});
const fakeUsage={modelVersion:'synthetic-connected',inputTokens:100,outputTokens:50};
function journal(){const counts={reserves:0,settles:0};const value:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){counts.reserves++;},async settle(){counts.settles++;}};return {value,counts};}
test('the HTTP engine executes all fourteen calculators through ordinary model review and replays both slots for free',async()=>{
 for(const [i,c]of calculatorExamples.entries()){
  const h=journal(),e=environment(8000+i,c.question);let calls=0;
  const reply={relevance:'financial',intent:{version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:c.input.kind,edits:Object.entries(c.input).filter(([field])=>field!=='kind').map(([field,value])=>({field,op:'set',value,quote:c.question}))},presentation:{format:'auto',detail:'normal'}}};
  const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(call,before){await before();calls++;
   for(const hidden of [scope.ownerId,scope.chatId,scope.generation,'numbers','expected','CalculatorExample'])assert.equal(JSON.stringify(call.input).includes(hidden),false,hidden);
   const value=call.phase==='understand'?reply:{version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};assertClosedSchema(value,call.schema);return {value,usage:fakeUsage};}};
  const run=(session:PrototypeSession,replay=false)=>executeNextTurn(session,e,()=>model,h.value,async()=>{},async()=>{throw Error('No financial read');},replay?'replay_only':'allow');
  const result=await run(new PrototypeSession(scope));if(result.result.status!=='completed'||result.result.outcome.kind!=='calculation')throw Error(c.id+JSON.stringify(result));
  assert.equal(exampleMatches(c,result.result.outcome.result),true,c.id);assert.deepEqual(result.answer.calculation,result.result.outcome.result);assert.equal(calls,2);assert.equal(h.counts.reserves,2);assert.equal(h.counts.settles,2);
  assert.equal((await run(new PrototypeSession(scope),true)).result.status,'completed');assert.equal(calls,2);assert.equal(h.counts.reserves,2);
 }
});
test('complete help and definitions use no model, reserve or tool, preserve active state and still recheck access',async()=>{
 for(const [i,q]of ['Что ты умеешь?','А какие функции у тебя пока недоступны?','Что означает капитализация процентов?','Ты умеешь посчитать вклад с капитализацией?'].entries()){
  const h=journal(),session=new PrototypeSession(scope),before=session.snapshot();let guards=0;
  const r=await executeNextTurn(session,environment(8100+i,q),()=>{throw Error('No model');},h.value,async()=>{guards++;},async()=>{throw Error('No read');});
  assert.equal(r.result.status,'explanation');assert.equal(r.answer.mode,'ai');assert.equal(r.result.understandingCalls,0);assert.equal(h.counts.reserves,0);assert.equal(h.value.receipt.calls.length,0);assert.deepEqual(session.snapshot(),before);assert.equal(guards,1);
  await assert.rejects(executeNextTurn(session,environment(8200+i,q),()=>{throw Error('No model');},journal().value,async()=>{throw Error('ACCESS_REVOKED');},async()=>{throw Error('No read');}),/ACCESS_REVOKED/);
 }
});
test('help phrases with a concrete calculation, negation or compound request continue through the ordinary reviewer',async()=>{
 for(const [i,q]of ['Если умеешь, посчитай вклад 1000 рублей под 12% на год.','Объясни капитализацию и посчитай вклад.','Можешь считать кредиты и отправить деньги?'].entries()){
  const h=journal();let calls=0;
  const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(input,before){await before();calls++;return {value:input.phase==='understand'?{relevance:'ambiguous',intent:null}:{version:nextReviewVersion,decision:'reject',conditions:[{quote:q,covered:false}]},usage:fakeUsage};}};
  const r=await executeNextTurn(new PrototypeSession(scope),environment(8300+i,q),()=>model,h.value,async()=>{},async()=>{throw Error('No read');});
  assert.equal(calls,2);assert.equal(r.result.status,'failed');assert.equal('code'in r.result?r.result.code:null,'SEMANTIC_REVIEW_REJECTED');
 }
});
test('received legacy understanding keeps its exact schema/prompt/fingerprint; changed inputs cannot use that contract',()=>{
 const s=new PrototypeSession(scope),input={version:workflowPrototypeVersion as typeof workflowPrototypeVersion,question:'Расходы за октябрь 2025',date:'2026-11-29',context:taskProjection(s.snapshot())},legacy={phase:'understand' as const,prompt:understandingPrompt,input,schema:understandingSchema};
 const stored={phase:'understand' as const,state:'received' as const,usage:fakeUsage,fingerprint:nextCallFingerprint(legacy),value:{}};
 assert.deepEqual(nextUnderstandingCall(input,stored),legacy);assert.deepEqual(nextUnderstandingCall(input,{...stored,state:'unknown'}),legacy);
 assert.deepEqual(nextUnderstandingCall(input).schema,calculationUnderstandingSchema);
 assert.notEqual(nextCallFingerprint(nextUnderstandingCall({...input,question:input.question+' другое'},stored)),stored.fingerprint);
});
test('the exact new live-wave manifest passes the ordinary engine offline, including typo help and dependent clarifications',async()=>{
 const sessions=new Map<string,PrototypeSession>();assert.equal(connectedCases.length,24);
 for(const [i,c]of connectedCases.entries()){
  const session=sessions.get(c.chain)??new PrototypeSession(scope);sessions.set(c.chain,session);
  let binding:unknown={mode:'new'},edits:unknown[]=[];
  let calculator=c.example?.input.kind??'deposit';
  if(c.example)edits=Object.entries(c.example.input).filter(([k])=>k!=='kind').map(([field,value])=>({field,op:'set',value,quote:c.question}));
  if(c.id==='connected-deposit-zero'){binding={mode:'continue',conditions:'pin'};edits=[{field:'annualRatePercent',op:'set',value:'0',quote:'0%'}];}
  if(c.id==='connected-reserve-months'){binding={mode:'continue',conditions:'pin'};edits=[{field:'reserveMonths',op:'set',value:3,quote:'3 месяца'}];}
  if(c.id==='connected-reserve-expenses'){binding={mode:'continue',conditions:'pin'};edits=[{field:'monthlyExpensesRubles',op:'set',value:'30000',quote:'30000 рублей'}];}
  if(c.missing){edits=Object.entries(calculatorExamples[0]!.input).filter(([k])=>!['kind','capitalization'].includes(k)).map(([field,value])=>({field,op:'set',value,quote:c.question}));}
  if(c.id==='connected-deposit-answer'){binding={mode:'answer',clarification:session.snapshot().pending!.handle,option:null};edits=[{field:'capitalization',op:'set',value:false,quote:'Без капитализации'}];}
  const h=journal();let calls=0;
  const model:AssistantModel={bound:{modelVersion:fakeUsage.modelVersion,inputTokens:1000,outputTokens:500},async complete(call,before){await before();calls++;const value=call.phase==='understand'?{relevance:'financial',intent:{version:intentVersion,action:'calculate',binding,parameters:{calculator,edits},presentation:{format:'auto',detail:'normal'}}}:{version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};assertClosedSchema(value,call.schema);return {value,usage:fakeUsage};}};
  const r=await runConnectedTurn(c,session,environment(8400+i,c.question),()=>{assert.equal(!!c.information,false);return model;},h.value,async()=>{});
  assert.equal(r.matches,true,c.id+': '+JSON.stringify(r.result));assert.equal(calls,c.information?0:2);
 }
});
