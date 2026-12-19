import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,chmod,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {NextReadCache,nextReadCacheKey,nextReadCacheShared} from '../src/analyzer-next-read-cache.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import {taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {scope,catalog,id} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {emptyConversation} from '../../../packages/analyzer/src/assistant-conversation.ts';
import {sealNextSession,restoreNextSession,nextCheckpointVersion} from '../src/analyzer-next-checkpoint.ts';
import {nextModelCall,nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {validNextReceiptRoute,knownInvalidWire,confirmedTruncation} from '../src/analyzer-next-routing.ts';
import type {AssistantJournal,RunReceipt,CallReceipt} from '../src/assistant-workflow.ts';
import {withAssistantJournal,checkedAssistantReceipt} from '../src/assistant-journal.ts';
import {assistantWorkflowVersion} from '../src/assistant-workflow.ts';
import type {AssistantRequest,AssistantModel,CompletionInput} from '../src/assistant-workflow.ts';

const env=(n:number,question:string)=>({scope,requestId:id(n),question,date:'2026-11-28',global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog});
const intent=(action:string,parameters:unknown,binding:unknown={mode:'new'})=>({version:intentVersion,action,binding,parameters,presentation:{format:'auto',detail:'normal'}});
async function turn(session:PrototypeSession,n:number,question:string,value:unknown){
 const environment=env(n,question);
 return session.run(environment,{async understand(){return {relevance:'financial',intent:value};}},{current:()=>environment,async authorize(){},async review(){return true;},tools:{async guard(){},async read(){throw Error('No financial read for a hypothetical loan');}}});
}
test('a private checkpoint preserves pending clarification, explanation, and the resumed loan across fresh sessions',async()=>{
 const key=randomBytes(32),beforeKey=Buffer.from(key);let session=new PrototypeSession(scope);
 const waiting=await turn(session,1300,'Кредит 100000 на 12 месяцев',intent('calculate',{calculator:'loan',edits:[{field:'principalRubles',op:'set',value:'100000',quote:'100000'},{field:'months',op:'set',value:12,quote:'12 месяцев'}]}));assert.equal(waiting.status,'waiting');
 const saved=sealNextSession(session,key),pending=session.snapshot().pending!.handle;
 session=restoreNextSession(scope,JSON.parse(JSON.stringify(saved)),key);assert.equal(session.snapshot().pending!.handle,pending);
 const explanation=await turn(session,1301,'Что такое аннуитет?',intent('explain',{subject:{kind:'concept',question:'Что такое аннуитет?'}}));assert.equal(explanation.status,'explanation');assert.deepEqual(sealNextSession(session,key),saved);
 session=restoreNextSession(scope,saved,key);
 const completed=await turn(session,1302,'Ставка 10%',intent('calculate',{calculator:'loan',edits:[{field:'annualRatePercent',op:'set',value:'10',quote:'10%'}]},{mode:'answer',clarification:pending,option:null}));assert.equal(completed.status,'completed');
 const restored=restoreNextSession(scope,sealNextSession(session,key),key);assert.deepEqual(restored.snapshot(),session.snapshot());assert.equal(restored.snapshot().history.length,1);assert.equal(restored.snapshot().pending,null);assert.deepEqual(key,beforeKey);
});
test('a checkpoint refuses a foreign owner, chat, epoch, generation, key, version or altered payload',()=>{
 const key=randomBytes(32),checkpoint=sealNextSession(new PrototypeSession(scope),key);
 for(const changed of [{...scope,ownerId:'another-owner'},{...scope,chatId:id(99)},{...scope,chatEpoch:id(99)},{...scope,generation:id(99)}])assert.throws(()=>restoreNextSession(changed,checkpoint,key),/^TypeError: NEXT_CHECKPOINT_INVALID$/);
 for(const raw of [{...checkpoint,version:'cashneuro-assistant-workflow/7'},{...checkpoint,payload:checkpoint.payload+' '},{...checkpoint,mac:'f'.repeat(64)},{...checkpoint,sql:'private-value'},JSON.parse(checkpoint.payload)])assert.throws(()=>restoreNextSession(scope,raw,key),/^TypeError: NEXT_CHECKPOINT_INVALID$/);
 assert.throws(()=>restoreNextSession(scope,checkpoint,randomBytes(32)),/NEXT_CHECKPOINT_INVALID/);assert.throws(()=>sealNextSession(new PrototypeSession(scope),new Uint8Array(1)),/NEXT_CHECKPOINT_INVALID/);
 assert.equal(checkpoint.version,nextCheckpointVersion);assert.equal(JSON.stringify(checkpoint).includes(key.toString('hex')),false);
});
test('running work cannot be sealed or restored as a successful durable context',async()=>{
 const key=randomBytes(32),session=new PrototypeSession(scope),environment=env(1303,'Кредит 100000 под 10% на 12 месяцев');
 let release!:()=>void,entered!:()=>void;const waiting=new Promise<void>(r=>release=r),inside=new Promise<void>(r=>entered=r);
 const work=session.run(environment,{async understand(){return {relevance:'financial',intent:intent('calculate',{calculator:'loan',edits:[{field:'principalRubles',op:'set',value:'100000',quote:'100000'},{field:'annualRatePercent',op:'set',value:'10',quote:'10%'},{field:'months',op:'set',value:12,quote:'12 месяцев'}]})};}},{current:()=>environment,async authorize(){},async review(){return true;},tools:{async guard(){entered();await waiting;},async read(){throw Error('no read');}}});
 await inside;
 try{assert.throws(()=>sealNextSession(session,key),/NEXT_CHECKPOINT_BUSY/);assert.throws(()=>PrototypeSession.fromTrustedCheckpoint(scope,session.snapshot()),/TASK_CHECKPOINT_BUSY/);}
 finally{release();}
 assert.equal((await work).status,'completed');assert.deepEqual(restoreNextSession(scope,sealNextSession(session,key),key).snapshot(),session.snapshot());
});

const first:CompletionInput={phase:'understand',prompt:'Synthetic understanding',input:{question:'synthetic'},schema:{type:'object'}};
const review:CompletionInput={phase:'check_changes',prompt:'Synthetic semantic review',input:{question:'synthetic',intent:{synthetic:true}},schema:{type:'object'}};
const bound={modelVersion:'synthetic-next-model',inputTokens:1000,outputTokens:500},usage={modelVersion:bound.modelVersion,inputTokens:100,outputTokens:50};
const request:AssistantRequest={requestId:id(1400),scope,conversation:emptyConversation(scope),global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',question:'Учебный вопрос',now:new Date('2026-11-28T09:00:00Z'),timezone:'Europe/Moscow'};
async function directory(action:(path:string)=>Promise<void>){const path=await mkdtemp(join(tmpdir(),'cashneuro-next-'));try{await chmod(path,0o700);await action(path);}finally{await rm(path,{recursive:true,force:true});}}
test('fresh journal instances replay both durable call slots without a new reservation or transport',async()=>{
 await directory(async path=>{
  const events:string[]=[],accounting={async reserve(_id:string,index:number){events.push('reserve:'+index);},async settle(_id:string,index:number,value:unknown){events.push((value?'settle:':'hold:')+index);}};
  const model:AssistantModel={bound,async complete(input,before){await before();events.push('http:'+input.phase);return {value:{accepted:true},usage};}};
  await withAssistantJournal(path,request,accounting,async journal=>{await nextModelCall(model,journal,first);await nextModelCall(model,journal,review,1);});
  assert.deepEqual(events,['reserve:0','http:understand','settle:0','reserve:1','http:check_changes','settle:1']);events.length=0;
  model.complete=async()=>{throw Error('No transport is permitted during replay');};
  await withAssistantJournal(path,request,accounting,async journal=>{
   const a=await nextModelCall(model,journal,first,0,'replay_only'),b=await nextModelCall(model,journal,review,1,'replay_only');assert.ok(a.replayed&&b.replayed);
   (a.value as any).accepted=false;assert.equal((journal.receipt.calls[0]!.value as any).accepted,true);assert.equal(journal.receipt.calls[0]!.phase,'understand');assert.equal(journal.receipt.calls[1]!.phase,'check_changes');
   const reordered:CompletionInput={schema:{type:'object'},input:{intent:{synthetic:true},question:'synthetic'},prompt:review.prompt,phase:'check_changes'};
   assert.equal((await nextModelCall(model,journal,reordered,1,'replay_only')).replayed,true);
   assert.notEqual(nextCallFingerprint({...review,input:{scenarios:['t1','t2']}}),nextCallFingerprint({...review,input:{scenarios:['t2','t1']}}));
   assert.notEqual(nextCallFingerprint({...review,input:{comparison:null}}),nextCallFingerprint({...review,input:{}}));
   await assert.rejects(nextModelCall(model,journal,{...review,prompt:'changed'},1),/ASSISTANT_REQUEST_CHANGED/);
  });assert.deepEqual(events,[]);
 });
});
test('a saved sent review keeps its hold and never dispatches again after restart',async()=>{
 await directory(async path=>{
  let reserves=0,transports=0;const accounting={async reserve(){reserves++;},async settle(){}};
  const model:AssistantModel={bound,async complete(_input,before){await before();transports++;return {value:{accepted:true},usage};}};
  await withAssistantJournal(path,request,accounting,async journal=>{
   await nextModelCall(model,journal,first);await journal.reserve(1,bound);
   journal.receipt.calls.push({fingerprint:nextCallFingerprint(review),phase:'check_changes',state:'sent'});await journal.persist();
  });
  await withAssistantJournal(path,request,accounting,async journal=>{await assert.rejects(nextModelCall(model,journal,review,1),/ASSISTANT_DELIVERY_UNKNOWN/);assert.equal(journal.receipt.calls[1]!.state,'sent');});
  assert.equal(reserves,2);assert.equal(transports,1);
 });
});
test('review cannot dispatch without received understanding, exceed two calls, or fill a replay-only missing slot',async()=>{
 await directory(async path=>{
  let reserves=0,transports=0;const accounting={async reserve(){reserves++;},async settle(){}};
  const model:AssistantModel={bound,async complete(_input,before){await before();transports++;return {value:{accepted:true},usage};}};
  await withAssistantJournal(path,request,accounting,async journal=>{
   await assert.rejects(nextModelCall(model,journal,review,1),/ASSISTANT_CALL_LIMIT/);
   await nextModelCall(model,journal,first);
   await assert.rejects(nextModelCall(model,journal,review,1,'replay_only'),/PILOT_REPLAY_MISSING/);
   await assert.rejects(nextModelCall(model,journal,first,1),/ASSISTANT_CALL_LIMIT/);
   await assert.rejects(nextModelCall(model,journal,review,2 as never),/ASSISTANT_CALL_LIMIT/);
  });assert.equal(reserves,1);assert.equal(transports,1);
 });
});
test('review usage is settled in its own slot and provider drift cannot corrupt or repay understanding',async()=>{
 await directory(async path=>{
  const settled:number[]=[];let transports=0,reserves=0;
  const accounting={async reserve(){reserves++;},async settle(_id:string,index:number){settled.push(index);}};
  const model:AssistantModel={bound,async complete(input,before){await before();transports++;return {value:{accepted:true},usage:input.phase==='understand'?usage:{...usage,modelVersion:'unexpected-model'}};}};
  let firstReceipt:unknown;
  await withAssistantJournal(path,request,accounting,async journal=>{
   await nextModelCall(model,journal,first);firstReceipt=structuredClone(journal.receipt.calls[0]);
   await assert.rejects(nextModelCall(model,journal,review,1),/ASSISTANT_PROVIDER_CHANGED/);
   assert.deepEqual(journal.receipt.calls[0],firstReceipt);assert.equal(journal.receipt.calls[1]!.state,'failed');
  });
  await withAssistantJournal(path,request,accounting,async journal=>{
   await assert.rejects(nextModelCall(model,journal,review,1),/ASSISTANT_PROVIDER_CHANGED/);assert.deepEqual(journal.receipt.calls[0],firstReceipt);
  });assert.deepEqual(settled,[0,1]);assert.equal(transports,2);assert.equal(reserves,2);
 });
});


test('durable replay refuses another model or incompatible bounds without additional billing',async()=>{
 await directory(async path=>{
  let reserves=0,transports=0,settlements=0;
  const accounting={async reserve(){reserves++;},async settle(){settlements++;}};
  const model:AssistantModel={bound,async complete(_input,before){await before();transports++;return {value:{accepted:true},usage};}};
  await withAssistantJournal(path,request,accounting,async journal=>{await nextModelCall(model,journal,first);});
  await withAssistantJournal(path,request,accounting,async journal=>{
   const saved=structuredClone(journal.receipt);
   for(const incompatible of [{...bound,modelVersion:'another-model'},{...bound,inputTokens:99},{...bound,outputTokens:49}]){
    await assert.rejects(nextModelCall({...model,bound:incompatible},journal,first,0,'allow'),/ASSISTANT_MODEL_CHANGED/);
    assert.deepEqual(journal.receipt,saved);
   }
   assert.equal((await nextModelCall(model,journal,first,0,'replay_only')).replayed,true);
  });
  assert.deepEqual([reserves,transports,settlements],[1,1,1]);
 });
});
test('recovery journal rejects wrong route version, premature review and non-response failure',()=>{
 const received:CallReceipt={fingerprint:nextCallFingerprint(first),phase:'understand',state:'received',value:{},usage};
 const failed:CallReceipt={fingerprint:received.fingerprint,phase:'understand',state:'failed',usage,code:'ASSISTANT_RESPONSE_INVALID',transport:{code:'BENCH_RESPONSE_INVALID',responsePhase:'JSON'}};
 const truncated:CallReceipt={...failed,transport:{code:'BENCH_RESPONSE_INVALID',responsePhase:'FINISH',finishReason:'length'}};
 const verdict:CallReceipt={fingerprint:nextCallFingerprint(review),phase:'check_changes',state:'received',value:{},usage};
 const receipt:RunReceipt={fingerprint:'0'.repeat(64),calls:[received,verdict]};
 assert.ok(validNextReceiptRoute(receipt));
 for(const state of ['sent','unknown','failed'] as const)assert.equal(validNextReceiptRoute({...receipt,calls:[{...received,state},verdict]}),false);
 assert.ok(knownInvalidWire(failed));assert.ok(confirmedTruncation(truncated));
 for(const code of ['ASSISTANT_PROVIDER_CHANGED','ASSISTANT_DELIVERY_UNKNOWN','ASSISTANT_MODEL_ERROR']){
  assert.equal(knownInvalidWire({...failed,code}),false);assert.equal(confirmedTruncation({...truncated,code}),false);
  assert.equal(validNextReceiptRoute({fingerprint:receipt.fingerprint,calls:[{...truncated,code}],route:{version:'cashneuro-next-model-route/1',reason:'confirmed_truncation'}}),false);
 }
 assert.equal(validNextReceiptRoute({...receipt,calls:[received],route:{version:'cashneuro-next-model-route/1',reason:'invalid_interpretation'} as never}),false);
 assert.equal(validNextReceiptRoute({...receipt,calls:[failed,{...received,state:'sent'},verdict],route:{version:'cashneuro-next-model-route/3',reason:'invalid_interpretation'}}),false);
});
test('independent interpretation cannot reuse primary model identity or dispatch past deadline',async()=>{
 let reserves=0,posts=0;
 const model:AssistantModel={bound,async complete(_input,before){await before();posts++;return {value:{accepted:true},usage};}};
 const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},async reserve(){reserves++;},async settle(){}};
 await nextModelCall(model,journal,first);
 journal.receipt.route={version:'cashneuro-next-model-route/2',reason:'semantic_contradiction'};
 await assert.rejects(nextModelCall(model,journal,first,1),/ASSISTANT_MODEL_CHANGED/);
 const strongBound={...bound,modelVersion:'strong-independent-model'};
 const strong:AssistantModel={bound:strongBound,async complete(_input,before){await before();posts++;return {value:{accepted:true},usage:{...usage,modelVersion:strongBound.modelVersion}};}};
 await assert.rejects(nextModelCall(strong,journal,first,1,'allow',false,performance.now()-1),/ASSISTANT_TURN_DEADLINE/);
 assert.deepEqual([reserves,posts],[1,1]);
 assert.equal((await nextModelCall(strong,journal,first,1)).usage.modelVersion,strongBound.modelVersion);
 assert.deepEqual([reserves,posts],[2,2]);
 assert.equal(journal.receipt.calls.length,2);
});
test('failed transport with usage outside the reserved bound is not a recoverable decode failure',async()=>{
 const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}};
 const model:AssistantModel={bound,async complete(_input,before){
  await before();throw Object.assign(new Error('synthetic malformed response'),{usage:{...usage,modelVersion:'wrong-model'}});
 }};
 await assert.rejects(nextModelCall(model,journal,first),/ASSISTANT_PROVIDER_CHANGED/);
 const receipt=journal.receipt.calls[0]!;
 assert.equal(receipt.state,'failed');assert.equal(receipt.code,'ASSISTANT_PROVIDER_CHANGED');
 assert.equal(receipt.transport,undefined);assert.equal(knownInvalidWire(receipt),false);assert.equal(confirmedTruncation(receipt),false);
});


test('saved truncation recovery proves original question and eligibility before spending another slot',async()=>{
 const question='Сделай отдельные отчёты по расходам и доходам за октябрь 2026 года.';
 for(const scenario of ['wrong_fingerprint','pending'] as const){
  const session=new PrototypeSession(scope);
  if(scenario==='pending'){
   const pending=await turn(session,1450,'Кредит 100000 на 12 месяцев',intent('calculate',{calculator:'loan',edits:[
    {field:'principalRubles',op:'set',value:'100000',quote:'100000'},
    {field:'months',op:'set',value:12,quote:'12 месяцев'}]}));
   assert.equal(pending.status,'waiting');
  }
  const environment=env(1451,question);
  const input={version:workflowPrototypeVersion,question,date:environment.date,context:taskProjection(session.snapshot(),question)} as const;
  const fingerprint=scenario==='wrong_fingerprint'?'a'.repeat(64):nextCallFingerprint(nextUnderstandingCall(input));
  const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),route:{version:'cashneuro-next-model-route/1',reason:'confirmed_truncation'},calls:[
   {fingerprint,phase:'understand',state:'failed',usage,code:'ASSISTANT_RESPONSE_INVALID',transport:{code:'BENCH_RESPONSE_INVALID',responsePhase:'FINISH',finishReason:'length'}}
  ]},async persist(){assert.fail('no journal change');},async reserve(){assert.fail('no reservation');},async settle(){assert.fail('no settlement');}};
  const before=session.snapshot();
  const result=await executeNextTurn(session,environment,()=>assert.fail('no weak model'),journal,async()=>{},async()=>assert.fail('no financial read'),'allow',{strong:()=>assert.fail('no strong model')});
  assert.equal(result.result.status,'failed');
  if(result.result.status==='failed')assert.equal(result.result.code,'ASSISTANT_REQUEST_CHANGED');
  assert.deepEqual(session.snapshot(),before);assert.equal(journal.receipt.calls.length,1);
 }
});

test('bounded read cache keeps immutable entries, refreshes identifiers, expires without extending TTL and enforces LRU size',()=>{
 let now=0;
 const cache=new NextReadCache(()=>now);
 const widgetId=randomUUID();
 const result={answer:{registryVersion:'test',mode:'deterministic' as const,text:'first',widget:{id:widgetId},result:{id:widgetId}},dependencyIds:[randomUUID()]} as unknown as Parameters<NextReadCache['put']>[1];
 const expected=structuredClone(result);
 cache.put('first',result);result.answer.text='changed outside cache';result.dependencyIds.length=0;
 const one=cache.get('first','2026-12-07T10:00:00Z')!;
 assert.equal(one.answer.text,expected.answer.text);assert.deepEqual(one.dependencyIds,expected.dependencyIds);
 assert.notEqual(one.answer.widget!.id,expected.answer.widget!.id);assert.equal(one.answer.result!.id,one.answer.widget!.id);
 assert.equal(one.answer.computedAt,'2026-12-07T10:00:00Z');
 one.answer.text='changed copy';now=29999;
 assert.equal(cache.get('first','later')!.answer.text,'first');
 now=30000;assert.equal(cache.get('first','later'),undefined);
 for(let i=0;i<128;i++)cache.put('entry'+i,expected);
 assert.ok(cache.get('entry0','now'));cache.put('entry128',expected);
 assert.equal(cache.get('entry1','now'),undefined);assert.ok(cache.get('entry0','now'));assert.ok(cache.get('entry128','now'));
 cache.put('oversized',{...expected,answer:{...expected.answer,text:'я'.repeat(9000)}});
 assert.equal(cache.get('oversized','now'),undefined);assert.ok(cache.get('entry0','now'));
 cache.put('entry0',{...expected,answer:{...expected.answer,text:'я'.repeat(9000)}});
 assert.equal(cache.get('entry0','now'),undefined);
 const inconsistent=structuredClone(expected);inconsistent.answer.result!.id=randomUUID();cache.put('inconsistent',inconsistent);
 assert.equal(cache.get('inconsistent','now'),undefined);
});


test('read cache identity separates users, chats, epochs, revisions, timezone, dictionary and read semantics',()=>{
 const e=env(3500,'Расходы'),q={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter:{from:'2026-10-01',through:'2026-10-31'},options:{}} as Query;
 const options={followUp:false,periodFromQuestion:true,modelVersion:null,monthlyEvidence:false};
 const basis={settingsRevision:'7',erasureRevision:'0'};
 const key=(environment=e,query=q,timezone='Europe/Moscow',dictionary='d1',o:{followUp:boolean;periodFromQuestion:boolean;modelVersion:string|null;monthlyEvidence:boolean}=options,b=basis)=>nextReadCacheKey(environment,query,timezone,dictionary,o,b);
 const first=key();
 for(const changed of [
  {...e,scope:{...e.scope,ownerId:'another'}},{...e,scope:{...e.scope,chatId:id(3501)}},{...e,scope:{...e.scope,chatEpoch:id(3502)}},{...e,scope:{...e.scope,generation:id(3503)}},
  {...e,dataRevision:'2'},{...e,accessRevision:'2'},{...e,global:{...e.global,revision:1}},{...e,date:'2026-11-29'},
 ])assert.notEqual(key(changed),first);
 assert.notEqual(key(e,{...q,filter:{...q.filter,through:'2026-10-30'}}),first);
 assert.notEqual(key(e,q,'Etc/UTC'),first);assert.notEqual(key(e,q,'Europe/Moscow','d2'),first);
 for(const o of [{...options,followUp:true},{...options,periodFromQuestion:false},{...options,monthlyEvidence:true},{...options,modelVersion:'synthetic-model'}])
  assert.notEqual(key(e,q,'Europe/Moscow','d1',o),first);
 assert.equal(key({...e,question:'Другая формулировка',requestId:id(3504)}),first);
 assert.equal(key(e,{...q,filter:{through:'2026-10-31',from:'2026-10-01'}}),first);
 for(const b of [{...basis,settingsRevision:'8'},{...basis,erasureRevision:'1'}])
  assert.notEqual(key(e,q,'Europe/Moscow','d1',options,b),first);
 const changed={...e,global:{...e.global,filter:{search:'synthetic-private-filter-marker'}}};
 assert.notEqual(key(changed),first);assert.doesNotMatch(key(changed),/synthetic-private-filter-marker/u);
 assert.notEqual(key({...e,global:{...e.global,touched:{period:0}}}),first);
 assert.equal(key({...changed,global:{touched:{},filter:{search:'synthetic-private-filter-marker'},revision:e.global.revision}}),key(changed));
 assert.equal(nextReadCacheShared(q,options,basis,false),true);
 assert.equal(nextReadCacheShared(q,options,undefined,false),false);
 assert.equal(nextReadCacheShared(q,options,basis,true),false);
 for(const o of [{...options,followUp:true},{...options,monthlyEvidence:true},{...options,modelVersion:'synthetic'}])
  assert.equal(nextReadCacheShared(q,o,basis,false),false);
 assert.equal(nextReadCacheShared({...q,options:{purpose:'recurring'}},options,basis,false),false);
 assert.equal(nextReadCacheShared({...q,filter:{operationIds:[randomUUID()]}},options,basis,false),false);

});


test('saved receipts reject contradictory states and malformed reported model identity',()=>{
 const fingerprint='a'.repeat(64),usage={inputTokens:100,outputTokens:50,modelVersion:'synthetic-model'};
 const read=(call:unknown)=>checkedAssistantReceipt({version:assistantWorkflowVersion,receipt:{fingerprint,calls:[call]}},fingerprint);
 const sent={phase:'understand',state:'sent',fingerprint};
 assert.doesNotThrow(()=>read(sent));
 assert.doesNotThrow(()=>read({...sent,state:'unknown',code:'ASSISTANT_DELIVERY_UNKNOWN'}));
 assert.doesNotThrow(()=>read({...sent,state:'received',usage,value:{relevance:'unrelated',intent:null}}));
 assert.doesNotThrow(()=>read({...sent,state:'failed',usage:{...usage,modelVersion:null},code:'ASSISTANT_PROVIDER_CHANGED'}));
 for(const bad of [{...sent,usage},{...sent,value:{}},{...sent,state:'unknown',usage},{...sent,state:'unknown',value:{}},
  {...sent,state:'received',usage:{...usage,modelVersion:42},value:{}},{...sent,state:'received',usage:{...usage,modelVersion:''},value:{}},
  {...sent,state:'received',usage:{...usage,modelVersion:'x\nprivate'},value:{}},{...sent,state:'received',usage:{...usage,modelVersion:'a'.repeat(257)},value:{}},
  {...sent,state:'received',usage:null,value:{}},{...sent,state:'failed',code:'arbitrary private error'}])assert.throws(()=>read(bad));
});

test('private read values are physically expired without another cache request; LRU and clear cancel timers',()=>{
 let now=0,scheduled:(()=>void)|undefined,armed=0;
 const cache=new NextReadCache(()=>now,(fn,ms)=>{
  assert.ok(ms>=1&&ms<=30000);armed++;scheduled=fn;
  return ()=>{if(scheduled===fn)scheduled=undefined;};
 });
 const result={answer:{registryVersion:'test',mode:'deterministic' as const,text:'first',widget:{id:randomUUID()}},dependencyIds:[randomUUID()]} as unknown as Parameters<NextReadCache['put']>[1];
 cache.put('first',result);now=10000;cache.put('second',result);
 assert.equal(cache.size().entries,2);
 const fire=()=>{const fn=scheduled!;scheduled=undefined;fn();};
 now=30000;fire();assert.equal(cache.size().entries,1);
 now=40000;fire();assert.deepEqual(cache.size(),{entries:0,bytes:0});assert.equal(scheduled,undefined);
 cache.put('third',result);assert.ok(armed>0);cache.clear();assert.deepEqual(cache.size(),{entries:0,bytes:0});assert.equal(scheduled,undefined);
});

test('route metrics account for failed paid attempts, holds, cache and replay separately; monthly projection is conditional',async()=>{
 const {summarizeAnalyzerRun}=await import('../../../scripts/analyzer-run-metrics.ts');
 const local={ok:true,ms:20,calls:0,inputTokens:0,outputTokens:0,spentAtoms:'0',heldAtoms:'0',route:'server',readCache:'hit'};
 const paid={ok:true,ms:1200,calls:1,inputTokens:100,outputTokens:20,spentAtoms:'200000000',heldAtoms:'0',route:'primary'};
 const failed={...paid,ok:false,ms:4000,calls:3,spentAtoms:'400000000',route:'strong_escalated',routeReason:'invalid_interpretation'};
 const replay={...local,replayed:true,ms:10};
 const summary=summarizeAnalyzerRun([local,paid,failed,replay],4,'synthetic');
 assert.equal(summary.fresh.settledAtoms,'600000000');assert.equal(summary.fresh.settledPerCorrectAtoms,'300000000');
 assert.equal(summary.fresh.settledPerAttemptAtoms,'200000000');assert.equal(summary.fresh.p95Ms,4000);
 assert.equal(summary.replay.n,1);assert.equal(summary.routes.primary_one?.calls,1);
 assert.equal(summary.routes.strong_escalated?.fail,1);assert.equal(summary.cache.hit?.n,1);assert.equal(summary.recovery.invalid_interpretation?.n,1);
 assert.deepEqual(summary.projections.map(p=>[p.requests,p.projectedAtoms,p.withinBaseBudget]),[[100,'20000000000',true],[300,'60000000000',true],[1000,'200000000000',false]]);
 assert.equal(summarizeAnalyzerRun([paid,{...failed,heldAtoms:'1'}],2,'synthetic').projections.length,0);
 assert.equal(summarizeAnalyzerRun([local],2,'synthetic').notRun,1);
 assert.equal(summarizeAnalyzerRun([local],2,'synthetic').projections.length,0);
 assert.throws(()=>summarizeAnalyzerRun([{...local,spentAtoms:'1'}],1,'synthetic'),/METRIC_RECEIPT_INVALID/);
});


test('run metrics reconcile every billed slot, distinguish quoted and reported identity, and include failed costs per correct answer',async()=>{
 const {summarizeAnalyzerRun}=await import('../../../scripts/analyzer-run-metrics.ts');
 const slot={slot:'assistant_0',state:'settled' as const,model:'weak',reportedModel:'weak',inputTokens:10,outputTokens:5,reservedAtoms:'1000000000',settledAtoms:'200000000'};
 const paid={ok:true,ms:100,calls:1,inputTokens:10,outputTokens:5,spentAtoms:'200000000',heldAtoms:'0',route:'primary',billing:[slot]};
 const failure={...paid,ok:false,ms:500,spentAtoms:'500000000',billing:[{...slot,model:'strong',reportedModel:'unexpected-model',settledAtoms:'500000000'}]};
 const result=summarizeAnalyzerRun([paid,failure],2,'synthetic');
 assert.equal(result.billingComplete,true);assert.equal(result.byQuotedModel.weak?.settledAtoms,'200000000');assert.equal(result.byQuotedModel.strong?.reportedIdentityMismatch,1);
 assert.equal(result.correctAnswerProjections[0]?.projectedAtoms,'70000000000');assert.equal(result.projections[0]?.projectedAtoms,'35000000000');
 assert.match(result.projectionScope,/excludes_classification/u);
 assert.equal(summarizeAnalyzerRun([{...paid,billing:undefined}],1,'synthetic').billingComplete,false);
 const pending={...paid,ok:false,inputTokens:0,outputTokens:0,spentAtoms:'0',heldAtoms:'1000000000',billing:[{...slot,state:'unknown' as const,reportedModel:null,inputTokens:null,outputTokens:null,settledAtoms:null}]};
 const unknown=summarizeAnalyzerRun([pending],1,'synthetic');assert.equal(unknown.byQuotedModel.weak?.heldAtoms,'1000000000');assert.equal(unknown.projections.length,0);assert.equal(unknown.correctAnswerProjections.length,0);
 for(const invalid of [{...paid,spentAtoms:'1'},{...paid,billing:[{...slot,slot:'assistant_1'}]},{...paid,billing:[{...slot,reportedModel:'private invalid text'}]}])assert.throws(()=>summarizeAnalyzerRun([invalid],1,'synthetic'),/METRIC_RECEIPT_INVALID/);
});


test('account project-period economics includes classification but never asserts entitlement or complete monthly forecast',async()=>{
 const {accountProjectPeriodCost}=await import('../../../scripts/analyzer-run-metrics.ts');
 const cost=accountProjectPeriodCost({accountAssistantSpentAtoms:'80000000000',accountAssistantHeldAtoms:'5000000000',accountClassificationSpentAtoms:'10000000000',accountClassificationHeldAtoms:'1000000000'});
 assert.equal(cost.settledAtoms,'90000000000');assert.equal(cost.heldAtoms,'6000000000');assert.equal(cost.occupiedAtoms,'96000000000');assert.equal(cost.remainingToBusinessTargetAtoms,'4000000000');assert.equal(cost.accountingComplete,false);assert.equal(cost.overBusinessTarget,false);
 assert.match(cost.scope,/not_global_user_budget/u);
 const over=accountProjectPeriodCost({accountAssistantSpentAtoms:'90000000000',accountAssistantHeldAtoms:'0',accountClassificationSpentAtoms:'12000000000',accountClassificationHeldAtoms:'0'});
 assert.equal(over.overBusinessTarget,true);assert.equal(over.remainingToBusinessTargetAtoms,'0');assert.equal(over.accountingComplete,true);
 assert.throws(()=>accountProjectPeriodCost({accountAssistantSpentAtoms:'-1',accountAssistantHeldAtoms:'0',accountClassificationSpentAtoms:'0',accountClassificationHeldAtoms:'0'}),/METRIC_RECEIPT_INVALID/);
});


test('acceptance fixture freezes exact bytes, checks all conditions and isolates dialogues',async()=>{
 const {parseAcceptanceFixture,acceptanceFixtureCases,evaluateFixtureTurn}=await import('../../../scripts/analyzer-acceptance-fixture.ts');
 const input={version:'cashneuro-acceptance-fixture/1',id:'public-fixture',dataSet:'empty_workspace',corpus:'public_dev',scenarios:[{id:'deposit-base',links:['A14-01'],variant:'baseline',turns:[
  {text:'Вклад 1000 рублей под 12% годовых на 2 месяца с капитализацией.',status:'completed',route:'server',checks:[{id:'ending',path:'answer.calculation.endingMinor',op:'eq',value:'102010'},{id:'no-write',path:'answer.proposal',op:'absent'}]},
  {text:'Без капитализации.',status:'completed',route:'server',checks:[{id:'ending',path:'answer.calculation.endingMinor',op:'eq',value:'102000'}]}]}]};
 const fixture=parseAcceptanceFixture(JSON.stringify(input));
 assert.notEqual(fixture.sha256,parseAcceptanceFixture(JSON.stringify(input,null,2)).sha256);
 const cases=await acceptanceFixtureCases(fixture,async title=>({chatId:title,chatEpoch:title}));
 assert.equal(cases.length,2);assert.equal(cases[0]!.chat.chatId,cases[1]!.chat.chatId);assert.equal(cases[1]!.independent,false);
 const receipt={calls:0,billing:[],heldAtoms:'0',timings:{route:'server',calls:[]}};
 const result=evaluateFixtureTurn(cases[0]!.acceptance,{result:{status:'completed'},answer:{calculation:{endingMinor:'102010'}}},receipt);
 assert.equal(result.routeOk,true);assert.equal(result.statusOk,true);assert.deepEqual(result.checks,[]);
 assert.equal(evaluateFixtureTurn(cases[0]!.acceptance,{result:{status:'completed'},answer:{calculation:{endingMinor:'102000'},proposal:{}}},receipt).checks.length,2);
 for(const changed of [{...input,dataSet:'private'}, {...input,scenarios:[...input.scenarios,...input.scenarios]}, {...input,scenarios:[{...input.scenarios[0],turns:[{...input.scenarios[0]!.turns[0],checks:[{id:'bad',path:'answer.constructor.name',op:'eq',value:'Object'}]}]}]}])assert.throws(()=>parseAcceptanceFixture(JSON.stringify(changed)),/ACCEPTANCE_FIXTURE_INVALID/);
});

test('acceptance route evidence distinguishes server, both models and every recovery class from unobserved or blocked',async()=>{
 const {observedAcceptanceRoute,routeObservationSummary}=await import('../../../scripts/analyzer-acceptance-fixture.ts');
 const {cloudOssModel:w,deepSeekStrongPilotProfile:{model:s}}=await import('../../../packages/analyzer/src/cloud-model-prices.ts');
 const u=(model:string)=>({model,phase:'understand',reserved:true}),r=(model:string)=>({model,phase:'check_changes',reserved:true});
 const receipt=(route:string,routeReason:string|undefined,calls:ReturnType<typeof u>[],reviewDecision='server_proof')=>({calls:calls.length,heldAtoms:'0',timings:{route,routeReason,calls,reviewDecision},billing:calls.map((c,i)=>({slot:'assistant_'+i,state:'settled',model:c.model,reportedModel:c.model}))});
 for(const [expected,actual] of [
  ['server',receipt('server',undefined,[])],['weak_one',receipt('primary',undefined,[u(w)])],['weak_review',receipt('primary',undefined,[u(w),r(w)])],
  ['strong_direct',receipt('strong_direct','complex_scope',[u(s)])],['strong_direct_review',receipt('strong_direct','complex_scope',[u(s),r(w)])],
  ['recovery_truncation',receipt('strong_escalated','confirmed_truncation',[u(w),u(s),r(w)])],
  ['recovery_invalid_interpretation',receipt('strong_escalated','invalid_interpretation',[u(w),u(s)])],
  ['recovery_semantic',receipt('strong_escalated','semantic_contradiction',[u(w),u(s)])],
  ['recovery_invalid_review',receipt('strong_escalated','invalid_review',[u(w),r(w),r(s)])],
 ] as const)assert.equal(observedAcceptanceRoute(actual),expected);
 const wrong=receipt('strong_direct','complex_scope',[u(s)]);wrong.billing[0]!.reportedModel=w;assert.equal(observedAcceptanceRoute(wrong),'unclassified');
 const selected=[{expected:'server',actual:'server' as const,ok:true},{expected:'weak_one',ok:false},{expected:'strong_direct',actual:'strong_direct' as const,ok:false}];
 const summary=routeObservationSummary(selected,false);assert.equal(summary.server?.status,'PASS');assert.equal(summary.weak_one?.status,'NOT_OBSERVED');assert.equal(summary.strong_direct?.status,'FAIL');assert.equal(summary.recovery_semantic?.status,'NOT_SELECTED');assert.equal(routeObservationSummary(selected,true).weak_one?.status,'BLOCKED');
});


test('acceptance batches keep complete dialogues, frozen identity and verified wrapper revision',async()=>{
 const {parseAcceptanceFixture,selectAcceptanceScenarios,acceptanceFixtureCases,acceptanceReleaseEvidence}=await import('../../../scripts/analyzer-acceptance-fixture.ts');
 const turn={text:'Сколько?',status:'ambiguous',route:'server',checks:[{id:'no-query',path:'answer.query',op:'absent'}]};
 const fixture=parseAcceptanceFixture(JSON.stringify({version:'cashneuro-acceptance-fixture/1',id:'batch',dataSet:'empty_workspace',corpus:'public_dev',scenarios:[
  {id:'first',links:['D01'],variant:'baseline',turns:[turn,turn]},{id:'second',links:['D02'],variant:'structural',turns:[turn]}]}));
 const selected=selectAcceptanceScenarios(fixture,['first']);
 assert.equal(selected.sha256,fixture.sha256);assert.equal(fixture.scenarios.length,2);
 const cases=await acceptanceFixtureCases(selected,async title=>({chatId:title,chatEpoch:title}));
 assert.deepEqual(cases.map(c=>c.name),['first-t01','first-t02']);assert.equal(cases[1]!.independent,false);
 for(const invalid of [[],['first','first'],['first-t02'],['unknown']])assert.throws(()=>selectAcceptanceScenarios(fixture,invalid),/ACCEPTANCE_SCENARIO_SELECTION_INVALID/);
 const runner='a'.repeat(40),active='b'.repeat(40);
 assert.deepEqual(acceptanceReleaseEvidence(runner,active),{runnerSha:runner,deployedSha:active,deploymentVerification:'WRAPPER_PRECHECK_PASSED_POSTCHECK_REQUIRED'});
 for(const v of [undefined,'bad','A'.repeat(40)])assert.throws(()=>acceptanceReleaseEvidence(runner,v),/ACCEPTANCE_VERIFIED_WRAPPER_REQUIRED/);
});


test('acceptance section selection is fail closed, preserves exact labels and validates catalogue identifiers',async()=>{
 const {parseAcceptanceFixture,acceptanceFixtureCases,evaluateFixtureTurn}=await import('../../../scripts/analyzer-acceptance-fixture.ts');
 const path='answer.report.sections.0.answer.query';
 const input={version:'cashneuro-acceptance-fixture/1',id:'selection',dataSet:'standard_ledger',corpus:'public_dev',scenarios:[{id:'one',links:['A23-01','A24-10'],variant:'structural',turns:[{text:'Отчёт',status:'completed',route:'server',checks:[{id:'total',path:'answer.report.sections.0.answer.analysis.value',op:'eq',value:'60000'}],sectionSelections:[{path,labels:[1,3]}]}]}]};
 const f=parseAcceptanceFixture(JSON.stringify(input)),[c]=await acceptanceFixtureCases(f,async title=>({chatId:title,chatEpoch:title}));
 const response={result:{status:'completed'},answer:{report:{sections:[{answer:{analysis:{value:'60000'}}}]}}};
 const receipt={calls:0,billing:[],heldAtoms:'0',timings:{route:'server',calls:[]}};
 const evaluate=(selected?:ReadonlyMap<string,readonly number[]>)=>evaluateFixtureTurn(c!.acceptance,response,receipt,undefined,selected);
 assert.deepEqual(evaluate(new Map([[path,[3,1]]])).checks,[]);
 assert.equal(evaluate().checks.length,1);assert.equal(evaluate(new Map([[path,[1,3,4]]])).checks.length,1);
 for(const sections of [[{path:'answer.constructor.query',labels:[1]}],[{path,labels:[1,1]}],[{path,labels:[21]}],[{path,labels:[1]},{path,labels:[2]}]]){
  const bad=structuredClone(input);bad.scenarios[0]!.turns[0]!.sectionSelections=sections;
  assert.throws(()=>parseAcceptanceFixture(JSON.stringify(bad)),/ACCEPTANCE_FIXTURE_INVALID/);
 }
 const empty={...input,dataSet:'empty_workspace'};assert.throws(()=>parseAcceptanceFixture(JSON.stringify(empty)),/ACCEPTANCE_FIXTURE_INVALID/);
});
