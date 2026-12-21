/** D59 independent TCP diagnostic. A caller submits one exact, mode-free
 * body to one deliberately private URI. Nothing is mounted on the stock API. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import Fastify from 'fastify';
import {createSyntheticSharedMonthlyCostGrant} from '../src/analyzer-synthetic-shared-monthly-cost.ts';
import {recognitionScopedCompoundPublicationPlaceholder} from '../src/analyzer-recognition-scoped-compound-publication-record.ts';
import {syntheticCalendarLookupCount} from './recognition-synthetic-window-evidence.ts';
import {budgetedUnifiedPrivatePath,installBudgetedUnifiedPrivateHttpFixture} from './recognition-budgeted-unified-private-http-fixture.ts';
import {ACTUAL,CLASSIFIER,HOLD,STABLE,mixed,native,publicOnly,receipt,reg,sha,withheld} from './recognition-budgeted-observation-assertions.ts';
import {exactAtoms,nativeQuestion,post,scopedQuestion,semanticReply,sensitiveSentinels,
 setupBudgetedUnifiedObserved,wireData,type D58Request,type D58Response} from './recognition-budgeted-unified-compound-observer.ts';

type H=Awaited<ReturnType<typeof setupBudgetedUnifiedObserved>>;
type P=H['assistant'];
type Enrollments=Parameters<typeof installBudgetedUnifiedPrivateHttpFixture>[2]['entries'];
const local='127.0.0.1',stockTask='/finance/analyzer-task',stockState='/finance/analyzer-state';
const ownedPair='Сравни расходы по счетам «'+sensitiveSentinels[0]+'» и «'+sensitiveSentinels[1]+
 '» за январь 2024 года. Покажи разницу в рублях';
const originType=(value:string)=>new URL(value).hostname;

async function start(h:H,entries:Enrollments,p:P=h.assistant,port=0){
 const server=Fastify({logger:false,trustProxy:false,bodyLimit:8192});
 const stop=h.trackFixture(()=>server.close());
 const monthlyCost=createSyntheticSharedMonthlyCostGrant(p,h.owner.id)??assert.fail('native capped test grant not issued');
 await installBudgetedUnifiedPrivateHttpFixture(server,{...h.config,assistantProvider:p},
  {ownerId:h.owner.id,sessionId:h.auth.sessionId,provider:p,monthlyCost,runtime:h.runtime,entries});
 const address=await server.listen({host:local,port});
 assert.equal(originType(address),local);
 const uri=address+budgetedUnifiedPrivatePath;
 return {uri,address,stop,send:(body:object,cookie=h.auth.cookie)=>post(address,budgetedUnifiedPrivatePath,body,cookie)};
}
function modeFree(scope:D58Request){
 assert.deepEqual(Object.keys(scope).sort(),['id','chatId','chatEpoch','generation','globalRevision','text'].sort());
 return scope;
}
function protectedNative(r:D58Response,p:D58Request,replayed=false){
 assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.id,p.id);
 const answer=wireData(r.value.answer),result=wireData(r.value.result);
 assert.equal(answer.mode,'deterministic');assert.equal(answer.generation,p.generation);
 assert.equal(result.understandingCalls,0);assert.equal(result.status,'planless');assert.equal(result.planDigest,null);
 assert.equal(result.replayed,replayed);
 assert.match(String(answer.text),/^Чистые расходы по двум счетам за 2024-01-01 – 2024-01-31/u);
 const text=String(answer.text).replace(/[\u00a0\u202f]/gu,' ');
 assert.ok(text.includes('«'+sensitiveSentinels[0]+'»: 1 280,00 ₽.'),text);
 assert.ok(text.includes('«'+sensitiveSentinels[1]+'»: 0,00 ₽.'),text);
 assert.ok(text.endsWith('Разница между счетами: 1 280,00 ₽.'),text);
 for(const key of ['analysis','query','categoryGroups','report','result','widget','proposal'])
  assert.ok(!Object.hasOwn(answer,key),key);
 return r.value;
}

test('D59 one mode-free private TCP URI routes genuine deterministic, protected and capped public work and replays only the signed current lane',
 {timeout:140_000},async t=>{
 const h=await setupBudgetedUnifiedObserved(t,'exact');
 const ordinary=modeFree(await h.opening(nativeQuestion)),sliced=modeFree(await h.opening(ownedPair));
 const scoped=modeFree(await h.opening(scopedQuestion));
 // A separately spelled but admissible whole source really reaches the
 // native cap below; using it for an old ID must not unlock that transcript.
 const alteredText=scopedQuestion.replace('Покажи сумму','Рассчитай сумму');
 const capped=modeFree(await h.opening(alteredText));
 const noScript=modeFree(await h.opening(scopedQuestion)),scriptedNative=modeFree(await h.opening(nativeQuestion));
 const ambiguous=modeFree(await h.opening('Сравни мои расходы за январь и объясни это как раньше.'));
 const twoSeparators=modeFree(await h.opening(scopedQuestion+'; отдельно: '+nativeQuestion));
 const notEnrolled=modeFree(await h.opening(scopedQuestion));
 await h.stageClassifier();await h.initializeNativeContext(ordinary.id);await h.closeBootstrap();
 const before=await h.cost(),protectedBefore=await h.protectedFinance();
 assert.equal(exactAtoms(before),CLASSIFIER);assert.deepEqual(h.counters(),{classifier:1,outbound:0});
 let publicCalls=0,unexpected=0,coldCalls=0,observerError:unknown;
 const denials:string[]=[];
 const live=await start(h,[{request:ordinary},{request:sliced},
  {request:scoped,script:{reply:semanticReply},observeDispatch:async(count,wire)=>{
   publicCalls+=count;
   try{
    publicOnly(wire,h);
    const held=await h.cost(),row=held.find(x=>x.request_id===scoped.id);
    assert.equal(row?.state,'reserved');assert.equal(row?.reserved_atoms,HOLD.toString());
    assert.equal(exactAtoms(held),STABLE);
   }catch(error){observerError=error;throw error;}
  }},
  {request:capped,script:{reply:semanticReply},observeDispatch:n=>{unexpected+=n;},observeDenial:code=>{denials.push(code);}},
  {request:noScript},
  {request:scriptedNative,script:{reply:semanticReply},observeDispatch:n=>{unexpected+=n;}},
  {request:ambiguous,script:{reply:semanticReply},observeDispatch:n=>{unexpected+=n;}},
  {request:twoSeparators,script:{reply:semanticReply},observeDispatch:n=>{unexpected+=n;}},
 ]);
 const natural=await live.send(ordinary);
 native(natural,ordinary);
 const slicedReply=protectedNative(await live.send(sliced),sliced);
 for(const illegal of [
  noScript,scriptedNative,ambiguous,twoSeparators,notEnrolled,
  {...scoped,mode:'model'},
  {...scoped,text:scoped.text+'!'},
  {...scoped,chatEpoch:sliced.chatEpoch},
 ]){
  withheld(await live.send(illegal));
 }
 const outsider=await live.send(scoped,h.foreign.cookie);assert.equal(outsider.status,401);withheld(outsider);
 assert.equal(publicCalls,0);assert.equal(unexpected,0);assert.deepEqual(await h.cost(),before);
 for(const never of [noScript,scriptedNative,ambiguous,twoSeparators,notEnrolled])assert.equal(await receipt(h,never),undefined);
 const clear=await receipt(h,ordinary),guarded=await receipt(h,sliced);
 assert.ok(clear&&guarded);
 assert.deepEqual(clear.receipt.calls,[]);assert.deepEqual(guarded.receipt.calls,[]);
 assert.equal(clear.units,null);assert.equal(guarded.units,null);
 assert.equal(guarded.receipt.result.staged.outcomes[0].output.version,'cashneuro-recognition-protected-ledger-view/5');
 assert.equal(guarded.receipt.result.staged.outcomes[0].output.view,'expense_entity_period_comparison');
 assert.deepEqual(guarded.files,[...h.seed.files].sort());
 assert.deepEqual(guarded.operations,[...h.seed.transactionIds].sort());
 assert.notEqual(guarded.answer.text,wireData(slicedReply.answer).text);
 assert.equal(wireData(guarded.reply.answer).text,guarded.answer.text);
 const actual=await live.send(scoped);assert.ifError(observerError);
 const combined=mixed(actual,scoped),saved=await receipt(h,scoped);
 assert.ok(saved);assert.equal(saved.receipt.calls.length,1);assert.equal(saved.units,1);
 assert.match(String(saved.receipt.conversation.publication.mac),sha);
 assert.deepEqual(saved.receipt.result.presentation.answer.sections,[
  {kind:'certified_ledger_total',metric:'expenses',period:{start:'2024-01-01',end:'2024-02-01'},totalMinor:'128000',count:2},
  {kind:'public_catalog_definition',concept:reg.term,definition:reg.definition},
 ]);
 assert.equal(saved.answer.text,recognitionScopedCompoundPublicationPlaceholder);assert.equal(saved.no_ordinary_context,true);
 assert.deepEqual(saved.files,[...h.seed.files].sort());assert.deepEqual(saved.operations,[...h.seed.transactionIds].sort());
 assert.equal(publicCalls,1);assert.equal(unexpected,0);
 const committed=await h.cost();assert.equal(exactAtoms(committed),CLASSIFIER+ACTUAL);
 withheld(await live.send(capped));
 assert.deepEqual(denials,['AI_USER_COST_EXHAUSTED']);assert.equal(await receipt(h,capped),undefined);
 withheld(await live.send(scoped));
 assert.deepEqual(await h.cost(),committed);assert.equal(publicCalls,1);assert.equal(unexpected,0);

 const port=Number(new URL(live.address).port);await live.stop();
 const wrongCold=await start(h,[{request:scoped},{request:ordinary,script:{replayOnly:true},observeDispatch:n=>{coldCalls+=n;}}],
  h.makeAssistant(),port);
 assert.equal(wrongCold.uri,live.uri);
 withheld(await wrongCold.send(scoped));withheld(await wrongCold.send(ordinary));
 assert.deepEqual(await h.cost(),committed);assert.equal(coldCalls,0);
 assert.deepEqual(await receipt(h,ordinary),clear);assert.deepEqual(await receipt(h,scoped),saved);
 await wrongCold.stop();
 const alteredEnrolled=modeFree({...scoped,text:alteredText});
 const wrongOriginalCold=await start(h,[{request:alteredEnrolled,script:{replayOnly:true},observeDispatch:n=>{coldCalls+=n;}}],
  h.makeAssistant(),port);
 assert.equal(wrongOriginalCold.uri,live.uri);
 withheld(await wrongOriginalCold.send(alteredEnrolled));
 assert.deepEqual(await receipt(h,scoped),saved);assert.deepEqual(await h.cost(),committed);assert.equal(coldCalls,0);
 await wrongOriginalCold.stop();
 const coldProvider=h.makeAssistant();
 const fresh=await start(h,[{request:ordinary},{request:sliced},{request:scoped,script:{replayOnly:true},
  observeDispatch:n=>{coldCalls+=n;}}],coldProvider,port);
 assert.equal(fresh.uri,live.uri,'new real listener rebinds the unchanged single HTTP URI');
 const readNative=await fresh.send(ordinary);native(readNative,ordinary);
 assert.equal(wireData(readNative.value.result).replayed,true);assert.deepEqual(readNative.value.answer,natural.value.answer);
 const one=syntheticCalendarLookupCount(h.assistant);
 assert.deepEqual(protectedNative(await fresh.send(sliced),sliced,true).answer,slicedReply.answer);
 assert.ok(syntheticCalendarLookupCount(h.assistant)>one,'signed named view reattests its scoped statements');
 const two=syntheticCalendarLookupCount(h.assistant);
 assert.deepEqual(mixed(await fresh.send(scoped),scoped,true).answer,combined.answer);
 assert.ok(syntheticCalendarLookupCount(h.assistant)>two,'signed scoped result reattests its own bank statements');
 const differentSameID=await fresh.send({...scoped,text:scoped.text+' Уточни.'});withheld(differentSameID);
 const foreignAgain=await fresh.send(scoped,h.foreign.cookie);assert.equal(foreignAgain.status,401);withheld(foreignAgain);
 assert.deepEqual(await receipt(h,ordinary),clear);assert.deepEqual(await receipt(h,sliced),guarded);
 assert.deepEqual(await receipt(h,scoped),saved);assert.deepEqual(await h.cost(),committed);
 const stock=await h.server(coldProvider,true),stockAddress=await stock.fastify.listen({host:local,port:0});
 assert.equal((await post(stockAddress,budgetedUnifiedPrivatePath,scoped,h.auth.cookie)).status,404);
 withheld(await post(stockAddress,stockTask,scoped,h.auth.cookie));
 const transcript=await post(stockAddress,stockState,{chatId:scoped.chatId},h.auth.cookie);
 assert.equal(transcript.status,200);assert.ok(!JSON.stringify(transcript.value).includes(String(wireData(combined.answer).text)));
 h.calendar.forget(h.seed.emptyFile);
 withheld(await fresh.send(scoped));withheld(await fresh.send(sliced));
 assert.deepEqual(await receipt(h,scoped),saved);assert.deepEqual(await receipt(h,sliced),guarded);
 assert.deepEqual(await h.cost(),committed);assert.equal(coldCalls,0);assert.equal(publicCalls,1);assert.equal(unexpected,0);
 assert.deepEqual(h.counters(),{classifier:1,outbound:0});assert.equal(await h.protectedFinance(),protectedBefore);
 console.log('D59_ONE_URI_EXACT_MODE_FREE_TCP; NATIVE_AND_PROTECTED_ZERO; LOCAL_SCOPED_BOUNDED_ONE; STAMP_ONLY_COLD_AND_REVOCATION');
});

test('D59 the same private URI holds unknown delivery once and will not route it or an unenrolled or over-limit retry through either lane',
 {timeout:100_000},async t=>{
 const h=await setupBudgetedUnifiedObserved(t,'exact');
 const lost=modeFree(await h.opening(scopedQuestion)),next=modeFree(await h.opening(scopedQuestion));
 const off=modeFree(await h.opening(scopedQuestion));
 await h.stageClassifier();await h.initializeNativeContext(lost.id);await h.closeBootstrap();
 let calls=0,second=0,observerError:unknown;
 const live=await start(h,[{request:lost,script:{deliveryUnknown:true},observeDispatch(n,wire){
  calls+=n;try{publicOnly(wire,h);}catch(e){observerError=e;throw e;}
 }},{request:next,script:{reply:semanticReply},observeDispatch:n=>{second+=n;}}]);
 withheld(await live.send(lost));assert.ifError(observerError);assert.equal(calls,1);
 const pending=await h.cost(),r=pending.find(x=>x.request_id===lost.id);
 assert.equal(r?.state,'unknown');assert.equal(r?.request_state,'unknown');assert.equal(r?.settled_atoms,null);
 assert.equal(exactAtoms(pending),STABLE);assert.equal(await receipt(h,lost),undefined);
 withheld(await live.send(lost));withheld(await live.send(next));withheld(await live.send(off));
 assert.equal(calls,1);assert.equal(second,0);assert.deepEqual(await h.cost(),pending);assert.equal(await receipt(h,next),undefined);
 const port=Number(new URL(live.address).port);await live.stop();
 const fresh=await start(h,[{request:lost,script:{replayOnly:true},observeDispatch:n=>{second+=n;}}],h.makeAssistant(),port);
 assert.equal(fresh.uri,live.uri);withheld(await fresh.send(lost));
 assert.deepEqual(await h.cost(),pending);assert.equal(await receipt(h,lost),undefined);
 assert.equal(calls,1);assert.equal(second,0);assert.deepEqual(h.counters(),{classifier:1,outbound:0});
 console.log('D59_UNKNOWN_STAYS_HELD; SAME_ID_NEW_ID_AND_RESTART_BOTH_FAIL_CLOSED');
});
