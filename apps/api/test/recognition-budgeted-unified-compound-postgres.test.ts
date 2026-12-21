/** D58: actual native and scoped lanes, one test-only loopback Fastify
 * listener, one real owner/session. No provider or financial mutation. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import Fastify from 'fastify';
import {createSyntheticSharedMonthlyCostGrant} from '../src/analyzer-synthetic-shared-monthly-cost.ts';
import {recognitionScopedCompoundPublicationPlaceholder} from '../src/analyzer-recognition-scoped-compound-publication-record.ts';
import {syntheticCalendarLookupCount} from './recognition-synthetic-window-evidence.ts';
import {budgetedScopedCompoundPath,installBudgetedScopedCompoundHttpFixture} from './recognition-budgeted-scoped-compound-http-fixture.ts';
import {budgetedNativeDiagnosticPath,installBudgetedNativeDiagnostic} from './recognition-budgeted-standalone-native-fixture.ts';
import {exactAtoms,nativeQuestion,post,semanticReply,setupBudgetedUnifiedObserved,wireData,type D58Request} from './recognition-budgeted-unified-compound-observer.ts';
import {ACTUAL,CLASSIFIER,HOLD,STABLE,mixed,native,publicOnly,receipt,reg,sha,withheld} from './recognition-budgeted-observation-assertions.ts';

const local='127.0.0.1',task='/finance/analyzer-task',state='/finance/analyzer-state';
type H=Awaited<ReturnType<typeof setupBudgetedUnifiedObserved>>;
type P=H['assistant'];
type Bindings=Parameters<typeof installBudgetedScopedCompoundHttpFixture>[2]['entries'];

async function start(h:H,entries:Bindings,p:P=h.assistant,port=0,nativeRequests:readonly D58Request[]=[]){
 const server=Fastify({logger:false,trustProxy:false,bodyLimit:8192});
 const close=h.trackFixture(()=>server.close());
 const monthlyCost=createSyntheticSharedMonthlyCostGrant(p,h.owner.id)??assert.fail('D58 budget grant not issued');
 const config={...h.config,assistantProvider:p},scope={ownerId:h.owner.id,sessionId:h.auth.sessionId};
 await installBudgetedScopedCompoundHttpFixture(server,config,{...scope,provider:p,monthlyCost,runtime:h.runtime,entries});
 installBudgetedNativeDiagnostic(server,config,h.runtime,{...scope,requests:nativeRequests});
 const address=await server.listen({host:local,port});
 assert.equal(new URL(address).hostname,local);
 return {address,close,post:(path:string,body:object,cookie=h.auth.cookie)=>post(address,path,body,cookie)};
}

test('D58 a native total and one budget-bound public compound share a real listener, while the actual hold denies overlap and cold never sends',
 {timeout:140_000},async t=>{
 const h=await setupBudgetedUnifiedObserved(t,'exact');
 const normal=await h.opening(nativeQuestion),scope=await h.opening(),next=await h.opening(),
  ambiguous=await h.opening('Сравни мои расходы за январь и объясни это как раньше.');
 await h.stageClassifier();
 await h.queueCompetingClassifier();
 await h.initializeNativeContext(normal.id);
 assert.equal(await h.classifierState(),'queued');
 const prior=await h.cost(),finance=await h.protectedFinance();
 assert.equal(prior.length,1);assert.equal(exactAtoms(prior),CLASSIFIER);
 assert.deepEqual(h.counters(),{classifier:1,outbound:0});
 await h.closeBootstrap();
 let calls=0,nextCalls=0,coldSends=0,overlap=0,observerError:unknown;
 const nextDenials:string[]=[];
 const first=await start(h,[{request:scope,script:{reply:semanticReply},observeDispatch:async(count,wire)=>{
  calls+=count;
  try{
   publicOnly(wire,h);
   const held=await h.cost(),model=held.find(row=>row.request_id===scope.id);
   assert.equal(model?.step,'assistant_0');assert.equal(model?.state,'reserved');assert.equal(model?.reserved_atoms,HOLD.toString());
   assert.equal(exactAtoms(held),STABLE);
   assert.equal(await h.attemptCompetingClassifier(),true);
   assert.equal(await h.classifierState(),'blocked');
   assert.deepEqual(await h.cost(),held,'the genuinely queued other lane booked no extra atom during the actual hold');
   assert.deepEqual(h.counters(),{classifier:1,outbound:0});
   overlap++;
  }catch(error){observerError=error;throw error;}
 }},{request:next,script:{reply:semanticReply},observeDispatch:n=>{nextCalls+=n;},observeDenial:code=>{nextDenials.push(code);}}],
 h.assistant,0,[normal,ambiguous]);
 native(await first.post(budgetedNativeDiagnosticPath,normal),normal);
 assert.deepEqual(await h.cost(),prior,'the ordinary native turn must not book model usage');
 assert.equal(calls,0);
 const unsupported=await first.post(budgetedNativeDiagnosticPath,ambiguous);
 assert.ok([200,409].includes(unsupported.status),JSON.stringify(unsupported.value));
 const unsupportedAnswer=wireData(unsupported.value.answer);
 for(const key of ['analysis','query','categoryGroups','report','result','widget','proposal'])
  assert.ok(!Object.hasOwn(unsupportedAnswer,key),key);
 assert.doesNotMatch(JSON.stringify(unsupportedAnswer),/\d(?:[\s,.]*\d)*\s*₽/u);
 assert.equal(wireData(unsupported.value.result).understandingCalls??0,0);
 withheld(await first.post(budgetedScopedCompoundPath,{...scope,text:scope.text+'!'}));
 const foreign=await first.post(budgetedScopedCompoundPath,scope,h.foreign.cookie);
 assert.equal(foreign.status,401);withheld(foreign);
 assert.deepEqual(await h.cost(),prior);
 const original=await first.post(budgetedScopedCompoundPath,scope);
 assert.ifError(observerError);
 const written=mixed(original,scope);assert.equal(overlap,1);assert.equal(calls,1);
 const published=await receipt(h,scope);assert.ok(published);assert.equal(published.units,1);
 assert.equal(published.answer.text,recognitionScopedCompoundPublicationPlaceholder);
 assert.equal(wireData(published.reply.answer).text,recognitionScopedCompoundPublicationPlaceholder);
 assert.equal(published.receipt.calls.length,1);assert.match(String(published.receipt.conversation.publication.mac),sha);
 assert.equal(published.no_ordinary_context,true);
 assert.deepEqual(published.files,[...h.seed.files].sort());assert.deepEqual(published.operations,[...h.seed.transactionIds].sort());
 assert.deepEqual(published.receipt.result.presentation.answer.sections,[
  {kind:'certified_ledger_total',metric:'expenses',period:{start:'2024-01-01',end:'2024-02-01'},totalMinor:'128000',count:2},
  {kind:'public_catalog_definition',concept:reg.term,definition:reg.definition},
 ]);
 const accounted=await h.cost(),cost=accounted.find(r=>r.request_id===scope.id);
 assert.equal(cost?.state,'settled');assert.equal(cost?.settled_atoms,ACTUAL.toString());
 assert.equal(exactAtoms(accounted),CLASSIFIER+ACTUAL);
 const already=await first.post(budgetedScopedCompoundPath,scope);
 assert.equal(already.value.code,'FIXTURE_WRITE_ALREADY_ATTEMPTED');withheld(already);
 withheld(await first.post(budgetedScopedCompoundPath,next));
 assert.deepEqual(nextDenials,['AI_USER_COST_EXHAUSTED']);
 assert.equal(nextCalls,0);assert.deepEqual(await h.cost(),accounted);
 assert.equal(await receipt(h,next),undefined);
 const notNative=await first.post(budgetedNativeDiagnosticPath,scope);withheld(notNative);
 const oldPort=Number(new URL(first.address).port);await first.close();
 const p=h.makeAssistant();
 const fresh=await start(h,[{request:scope,script:{replayOnly:true},observeDispatch:n=>{coldSends+=n;}}],p,oldPort);
 assert.equal(fresh.address,first.address);
 const beforeReads=syntheticCalendarLookupCount(h.assistant);
 const reread=mixed(await fresh.post(budgetedScopedCompoundPath,scope),scope,true);
 assert.deepEqual(reread.answer,written.answer);
 assert.ok(syntheticCalendarLookupCount(h.assistant)>beforeReads);
 assert.deepEqual(await receipt(h,scope),published);assert.deepEqual(await h.cost(),accounted);
 const foreignCold=await fresh.post(budgetedScopedCompoundPath,scope,h.foreign.cookie);
 assert.equal(foreignCold.status,401);withheld(foreignCold);
 h.calendar.forget(h.seed.emptyFile);
 withheld(await fresh.post(budgetedScopedCompoundPath,scope));
 assert.deepEqual(await receipt(h,scope),published);assert.deepEqual(await h.cost(),accounted);
 const stock=await h.server(p,true),stockAddress=await stock.fastify.listen({host:local,port:0});
 assert.equal((await post(stockAddress,budgetedScopedCompoundPath,scope,h.auth.cookie)).status,404);
 assert.equal((await post(stockAddress,budgetedNativeDiagnosticPath,normal,h.auth.cookie)).status,404);
 const hiddenStock=await post(stockAddress,task,scope,h.auth.cookie);withheld(hiddenStock);
 const transcript=await post(stockAddress,state,{chatId:scope.chatId},h.auth.cookie);assert.equal(transcript.status,200);
 assert.ok(!JSON.stringify(transcript.value).includes(String(wireData(written.answer).text)));
 assert.equal(await h.protectedFinance(),finance);assert.equal(coldSends,0);assert.equal(calls,1);
 assert.deepEqual(h.counters(),{classifier:1,outbound:0});
 console.log('D58_ONE_LISTENER_ZERO_NATIVE_CALL; PUBLIC_WIRE_ONLY; EXACT_100_HOLD_AND_REAL_BLOCKED_OVERLAP; ONE_SETTLED_AND_COLD_NO_SEND');
});

test('D58 one atom above the exact native combined boundary denies the scoped request before any scripted call',
 {timeout:70_000},async t=>{
 const h=await setupBudgetedUnifiedObserved(t,'over'),scope=await h.opening();
 await h.stageClassifier();
 const accountant=await h.cost();assert.equal(exactAtoms(accountant)+HOLD,STABLE+1n);
 await h.closeBootstrap();let calls=0;const denials:string[]=[];
 const app=await start(h,[{request:scope,script:{reply:semanticReply},observeDispatch:n=>{calls+=n;},observeDenial:code=>{denials.push(code);}}]);
 withheld(await app.post(budgetedScopedCompoundPath,scope));
 assert.deepEqual(denials,['AI_USER_COST_EXHAUSTED']);
 assert.equal(calls,0);assert.deepEqual(await h.cost(),accountant);assert.equal(await receipt(h,scope),undefined);
 assert.deepEqual(h.counters(),{classifier:1,outbound:0});
 console.log('D58_ONE_ATOM_ABOVE_COMBINED_NATIVE_LIMIT_NO_SEND_OR_COST_MUTATION');
});

test('D58 unknown delivery is held exactly once and cannot publish or re-arm through replay, another ID, or restart',
 {timeout:90_000},async t=>{
 const h=await setupBudgetedUnifiedObserved(t,'exact'),scope=await h.opening(),next=await h.opening();
 await h.stageClassifier();
 const paid=await h.cost();assert.equal(exactAtoms(paid),CLASSIFIER);
 await h.closeBootstrap();
 let lost=0,other=0;let observerError:unknown;
 const first=await start(h,[{request:scope,script:{deliveryUnknown:true},observeDispatch:(n,wire)=>{
  lost+=n;try{publicOnly(wire,h);}catch(e){observerError=e;throw e;}
 }},{request:next,script:{reply:semanticReply},observeDispatch:n=>{other+=n;}}]);
 const failed=await first.post(budgetedScopedCompoundPath,scope);withheld(failed);assert.ifError(observerError);
 assert.equal(lost,1);assert.equal(await receipt(h,scope),undefined);
 const held=await h.cost(),record=held.find(r=>r.request_id===scope.id);
 assert.equal(record?.state,'unknown');assert.equal(record?.request_state,'unknown');assert.equal(record?.settled_atoms,null);
 assert.equal(exactAtoms(held),STABLE);
 withheld(await first.post(budgetedScopedCompoundPath,scope));
 withheld(await first.post(budgetedScopedCompoundPath,next));
 assert.deepEqual(await h.cost(),held);assert.equal(lost,1);assert.equal(other,0);
 const port=Number(new URL(first.address).port);await first.close();
 const cold=await start(h,[{request:scope,script:{replayOnly:true},observeDispatch:n=>{other+=n;}}],h.makeAssistant(),port);
 withheld(await cold.post(budgetedScopedCompoundPath,scope));
 assert.deepEqual(await h.cost(),held);assert.equal(await receipt(h,scope),undefined);assert.equal(other,0);
 assert.deepEqual(h.counters(),{classifier:1,outbound:0});
 console.log('D58_UNKNOWN_NATIVE_HOLD_RETAINS_36_AT_EXACT_100; NO_SECOND_DISPATCH_OR_AUTHENTICATED_COLD_OUTPUT');
});
