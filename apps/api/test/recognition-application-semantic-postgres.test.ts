/** Independent client of the ordinary Finance API only. Synthetic transport
 * sees exactly one public clause; the application's data and history come
 * from independently issued PostgreSQL statement attestations. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {createSyntheticSharedBudgetTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionApplicationSemanticRuntime} from '../src/analyzer-recognition-application-semantic-runtime.ts';
import {retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';
const port=39768,local='Покажи сумму расходов за январь 2024 года',publicQ='Термин: аннуитетный платёж. О чём тут вообще речь?',mixed=local+'; отдельно: '+publicQ;
const definition=findFinancialGlossaryTerm('аннуитетный платёж')?.definition??assert.fail('missing shared public glossary');

for(const scenario of ['unknown','budget'] as const)test('stock public-only interpretation, real local sum, selected history, cold current source: '+scenario,
 {timeout:140_000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,generation,owner}=h;
 let calls=0,outbound=0,unknown=false;
 const project='test/scoped-concept/shared-ai-budget/standard-app';
 const messages:string[]=[];
 async function start(){
  const provider=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36',project,async()=>{outbound++;throw Error('OUTBOUND_FORBIDDEN');});
  const rt=await createRecognitionApplicationSemanticRuntime(config,h.open(),provider,owner.id,async(publicWire:string)=>{
   calls++;messages.push(publicWire);
   const q=JSON.parse(JSON.parse(publicWire).messages[1].content).original;
   if(unknown)return null;
   return JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:q}}]});
  });
  const s=await createServer(config,undefined,rt);
  try{assert.equal(await s.fastify.listen({host:'127.0.0.1',port}),config.baseURL);}
  catch(e){await s.close();retireRecognitionDeterministicRuntime(rt);throw e;}
  return async()=>{try{await s.close();}finally{retireRecognitionDeterministicRuntime(rt);}};
 }
 let stop=await start();
 try{
  const post=async(path:string,body:object,cookie='')=>{
   const r=await fetch(config.baseURL+path,{method:'POST',headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})},
    body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20_000)});
   return {s:r.status,v:await r.json(),cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};
  };
  const login=async(p:typeof owner)=>{const r=await post('/auth/sign-in/email',{email:p.email,password:p.password});assert.equal(r.s,200,JSON.stringify(r.v));assert.ok(r.cookie);return r.cookie;};
  const self=await login(owner),foreign=await login(h.other);
  const g=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},self);
  assert.equal(g.s,200,JSON.stringify(g.v));const globalRevision=g.v.revision;assert.ok(Number.isSafeInteger(globalRevision));
  async function fresh(text:string){const chatId=randomUUID(),c=await post('/finance/analyzer-chat',{id:chatId,create:true},self);
   assert.equal(c.s,200);assert.equal(c.v.id,chatId);return {id:randomUUID(),chatId,chatEpoch:String(c.v.chatEpoch),generation,globalRevision,text};}
  type Turn=Awaited<ReturnType<typeof fresh>>;
  const send=(b:Turn)=>post('/finance/analyzer-task',b,self);
  async function selected(b:Turn){const r=await post('/finance/analyzer-state',{chatId:b.chatId,search:''},self);assert.equal(r.s,200,JSON.stringify(r.v));
   const m=r.v.chats.find((c:{id:string})=>c.id===b.chatId)?.messages.find((m:{id:string})=>m.id===b.id);assert.ok(m);return m;}
  async function cost(b:Turn){return (await pg.owner.query(`SELECT c.state AS state,c.reserved_atoms::text AS held,c.settled_atoms::text AS actual,
   c.reported_input_tokens AS input,c.reported_output_tokens AS output,a.usage_state,a.step FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request a
   ON (a.user_id,a.request_id,a.step)=(c.user_id,c.request_id,c.step) WHERE c.user_id=$1 AND c.request_id=$2`,[owner.id,b.id])).rows;}
  function publicOnly(b:Turn,i:number){const shown=messages[i]!;assert.equal(JSON.parse(JSON.parse(shown).messages[1].content).original,publicQ);
   for(const secret of [local,'январь 2024','2024-01-01','2024-02-01','41000',owner.id,generation,b.id,b.chatId,b.chatEpoch,
    'Учебный счёт архива','Карта для поездок','Накопительный карман',...h.records.flatMap(r=>[r.seed.fileId,r.seed.accountId,...r.txs])])assert.ok(!shown.includes(secret),'private field reached interpreter: '+secret);}
  const native=await fresh(local),n=await send(native);assert.equal(n.s,200,JSON.stringify(n.v));assert.equal(n.v.answer.mode,'deterministic');assert.equal(n.v.answer.analysis.value,'41000');
  assert.equal(n.v.result.understandingCalls,0);assert.equal(calls,0);assert.deepEqual(await cost(native),[]);
  const b=await fresh(mixed),r=await send(b);assert.equal(r.s,200,JSON.stringify({error:r.v.code,calls,cost:await cost(b)}));assert.equal(r.v.id,b.id);assert.equal(r.v.result.understandingCalls,1);
  assert.equal(r.v.answer.mode,'ai');assert.equal(r.v.result.status,'ok');assert.equal(r.v.result.replayed,false);assert.equal(calls,1);publicOnly(b,0);
  assert.match(r.v.answer.text,/410,00/u);assert.ok(r.v.answer.text.includes(definition));
  const one=await cost(b);assert.equal(one.length,1);assert.equal(one[0].step,'assistant_0');assert.deepEqual([one[0].held,one[0].actual,one[0].input,one[0].output],['36000000000','11840000000',1200,40]);
  // One ordinary server carries both the new Codex savings dialogue and the
  // D66 authorized glossary route. Its mere possession of an interpreter
  // must not dispatch the user's hypothetical numbers or charge native edits.
  const savedNative: {turn:Turn,shown:Record<string,unknown>}[]=[];
  if(scenario==='budget'){
   const joined='График накоплений: начальная сумма 2357 рублей; срок 2 месяца; цель 7421 рубль; ставка 0%; пополнения в конце месяца 1:81 рубль / 2:183 рубля.';
   // R19 leaves the compact `1:81` with a ratio interpretation: do not split its source.
   const ambiguous=await fresh(joined),unsplit=await send(ambiguous);
   assert.equal(unsplit.s,200,JSON.stringify(unsplit.v));assert.equal(unsplit.v.result.status,'planless');
   assert.equal(unsplit.v.result.understandingCalls,0);assert.equal(unsplit.v.answer.calculation,undefined);
   assert.deepEqual(await cost(ambiguous),[]);assert.equal(calls,1);
   const start=await fresh(joined.replace('1:81','1: 81').replace('2:183','2: 183'));
   const edit={...start,id:randomUUID(),text:'Замени список пополнений в конце месяца: 1: 90 рублей / 2: 0 рублей'};
   for(const [turn,final,gap] of [[start,'262100','480000'],[edit,'244700','497400']] as const){
    const reply=await send(turn);assert.equal(reply.s,200,JSON.stringify(reply.v));assert.equal(reply.v.result.status,'ok',JSON.stringify(reply.v));
    assert.equal(reply.v.answer.mode,'deterministic');assert.equal(reply.v.result.understandingCalls,0);
    assert.deepEqual(reply.v.answer.calculation.metrics.map((m:{value:string})=>m.value),[final,'0',final,gap]);
    const message=await selected(turn);assert.equal(message.recognitionDisplay.kind,'current_verified');assert.deepEqual(message.answer,reply.v.answer);
    assert.deepEqual(await cost(turn),[]);assert.equal(calls,1);savedNative.push({turn,shown:message.answer});
   }
  }
  async function checkSavedNative(){
   const before=calls;
   for(const [index,{turn,shown}] of savedNative.entries()){
    const x=await selected(turn);
    if(index===0){ // The edit is now the signed head; superseded estimates are not current.
     assert.equal(x.recognitionDisplay.kind,'historical_unavailable');assert.equal(x.answer.mode,'unavailable');
     assert.equal(x.answer.calculation,undefined);assert.deepEqual(await cost(turn),[]);continue;
    }
    assert.equal(x.recognitionDisplay.kind,'current_verified');assert.deepEqual(x.answer,shown);
    const replay=await send(turn);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);
    assert.equal(replay.v.result.understandingCalls,0);assert.deepEqual(replay.v.answer,shown);assert.deepEqual(await cost(turn),[]);
   }
   assert.equal(calls,before);for(const wire of messages)assert.ok(!wire.includes('7421')&&!wire.includes('2357')&&!wire.includes('Замени список'));
  }
  const live=async()=>{const m=await selected(b);assert.equal(m.recognitionDisplay.kind,'current_verified');assert.deepEqual(m.answer,r.v.answer);};
  await live();
  const deny=await post('/finance/analyzer-state',{chatId:b.chatId,search:''},foreign);assert.ok([403,404].includes(deny.s));assert.ok(!JSON.stringify(deny.v).includes(definition));
  await stop();stop=await start();await live();const cold=await send(b);assert.equal(cold.s,200,JSON.stringify(cold.v));assert.deepEqual(cold.v.answer,r.v.answer);
  assert.equal(cold.v.result.replayed,true);assert.equal(cold.v.result.understandingCalls,0);assert.equal(calls,1);assert.deepEqual(await cost(b),one);
  await checkSavedNative();
  if(scenario==='unknown'){
   unknown=true;const u=await fresh(mixed),failed=await send(u);assert.equal(failed.s,409,JSON.stringify(failed.v));assert.equal(failed.v.code,'ASSISTANT_DELIVERY_UNKNOWN');
   assert.equal(calls,2);publicOnly(u,1);const hold=await cost(u);assert.equal(hold.length,1);assert.equal(hold[0].state,'unknown');assert.equal(hold[0].actual,null);
   const duplicate=await send(u);assert.equal(duplicate.s,409);assert.equal(duplicate.v.code,'ASSISTANT_DELIVERY_UNKNOWN');assert.equal(calls,2);assert.deepEqual(await cost(u),hold);
   const pending=await fresh(mixed),blocked=await send(pending);assert.equal(blocked.s,409,JSON.stringify(blocked.v));assert.equal(blocked.v.code,'AI_COST_RECONCILIATION_REQUIRED');
   assert.deepEqual(await cost(pending),[]);assert.equal(calls,2);assert.equal(outbound,0);
  }else{
   // Six genuine, independently asked, settled 11.84 RUB requests fit;
   // 71.04 RUB + the next 36 RUB quote would exceed the 100 RUB budget.
   for(let i=1;i<6;i++){
    const paid=await fresh(mixed),ok=await send(paid);assert.equal(ok.s,200,JSON.stringify(ok.v));assert.equal(ok.v.answer.text,r.v.answer.text);
    assert.equal(calls,i+1);publicOnly(paid,i);assert.deepEqual(await cost(paid),one);
   }
   const over=await fresh(mixed),denied=await send(over);assert.equal(denied.s,409,JSON.stringify(denied.v));assert.equal(denied.v.code,'AI_USER_COST_EXHAUSTED');
   assert.deepEqual(await cost(over),[]);assert.equal(calls,6);assert.equal(outbound,0);
  }
  await h.withdraw(1,'01');const gone=await selected(b);assert.equal(gone.recognitionDisplay.kind,'historical_unavailable');assert.equal(gone.answer.mode,'unavailable');
  assert.ok(!JSON.stringify(gone.answer).includes(definition));assert.doesNotMatch(gone.answer.text,/410,00/u);
  await checkSavedNative(); // Unrelated bank withdrawal must not invalidate a hypothetical plan.
  const no=await send(b);assert.ok(no.s!==200||no.v.answer?.mode==='unavailable',JSON.stringify(no.v));assert.deepEqual(await cost(b),one);assert.equal(calls,scenario==='budget'?6:2);assert.equal(outbound,0);
 }finally{await stop();}
});
