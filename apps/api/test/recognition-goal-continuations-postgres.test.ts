/** Isolated stock TCP/SQL sessions: no fixture request IDs or custom entry points. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createServer} from '../src/server.ts';
import {isOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';

test('ordinary goal horizon correction reopens both signed C06 origins, recalculates and refuses withdrawn input', {timeout:140_000},async t=>{
 const port=39761,h=await setupExactUnifiedArchiveTwoMonthFixture(t,port),user=h.enrollment.scope.ownerId;
 const start=async(provider=h.provider)=>{
  const archive=recognitionCalendarTrust(provider);assert.ok(isOperatorStatementArchive(archive));
  const runtime=await issueRecognitionApplicationRuntime(h.config,archive);
  const app=await createServer(h.config,undefined,runtime);
  try{assert.equal(await app.fastify.listen({host:'127.0.0.1',port}),h.config.baseURL);}
  catch(e){await app.close();retireRecognitionDeterministicRuntime(runtime);throw e;}
  return async()=>{try{await app.close();}finally{retireRecognitionDeterministicRuntime(runtime);}};
 };
 const send=async(path:string,body:object|null,cookie=h.ownerCookie)=>{
  const r=await fetch(h.config.baseURL+path,{method:body===null?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{origin:h.config.origin,cookie,...body===null?{}:{'content-type':'application/json'}},...body===null?{}:{body:JSON.stringify(body)}});
  assert.equal(r.headers.get('cache-control'),'no-store');const raw=await r.text();assert.ok(raw.length<1_048_576);
  return {status:r.status,value:JSON.parse(raw)};
 };
 const task=(body:object,cookie=h.ownerCookie)=>send('/finance/analyzer-task',body,cookie);
 const count=async(id:string)=>(await h.pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,id])).rows[0].n;
 const noCost=async()=>(await h.pg.owner.query('SELECT (SELECT count(*)::int FROM commerce.analyzer_request)+(SELECT count(*)::int FROM commerce.ai_cost_reservation)+(SELECT count(*)::int FROM commerce.analyzer_usage) n')).rows[0].n;
 let stop=await start();
 try{
  assert.equal(await noCost(),0);
  const epoch=await send('/finance/epoch',null);assert.equal(epoch.status,200);const generation=epoch.value.generation;
  const ctx=await send('/finance/analyzer-context',{generation});assert.equal(ctx.status,200);const globalRevision=ctx.value.revision;
  const fresh=async(text:string)=>{
   const chatId=randomUUID(),c=await send('/finance/analyzer-chat',{id:chatId,create:true});assert.equal(c.status,200);
   return {id:randomUUID(),text,chatId,chatEpoch:c.value.chatEpoch,generation,globalRevision};
  };
  const full='Рассчитай необходимый взнос: цель накопления: 120000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых';
  const ask=await fresh(full),pending=await task(ask);
  assert.equal(pending.status,200);assert.equal(pending.value.answer.notice.code,'ANALYZER_SAVINGS_HORIZON_REQUIRED');
  assert.equal(pending.value.result.planDigest,null);
  const first={...ask,id:randomUUID(),text:'Срок накопления 12 месяцев'},ready=await task(first);
  assert.equal(ready.status,200);assert.equal(ready.value.answer.calculation.input.months,12);
  assert.equal(ready.value.answer.calculation.rows.at(-1).amountMinor,'1000000');
  const corrected={...first,id:randomUUID(),text:'Исправь срок накопления на 8 месяцев'};
  const wrong={...corrected,id:randomUUID(),text:'Исправь срок накопления на 8 рублей'};
  assert.equal((await task(wrong)).status,409);assert.equal(await count(wrong.id),0);
  assert.equal((await task(corrected,h.foreignCookie)).status,403);
  const newResult=await task(corrected);assert.equal(newResult.status,200,JSON.stringify(newResult.value));
  assert.equal(newResult.value.result.status,'ok');assert.equal(newResult.value.result.understandingCalls,0);
  const displayed=newResult.value.answer;assert.equal(displayed.calculation.kind,'savings_goal');
  assert.deepEqual(displayed.calculation.input,{...ready.value.answer.calculation.input,months:8});
  assert.deepEqual(displayed.calculation.rows.at(-1),{month:8,amountMinor:'1500000',closingMinor:'12000000'});
  const stored=(await h.pg.owner.query('SELECT m.answer,r.receipt FROM finance.analyzer_message m JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(m.user_id,m.id) WHERE m.user_id=$1 AND m.id=$2',[user,corrected.id])).rows[0];
  assert.equal(stored.answer.calculation,undefined);assert.deepEqual(stored.receipt.calls,[]);
  assert.equal(stored.receipt.result.savingsTargetEdit.descriptor.parent.head,first.id);
  // A directly and fully specified target can be revised as well. Unlike /2 it has only one source to reopen.
  const direct=await fresh(full+'; срок накопления: 10 месяцев'),initial=await task(direct);
  assert.equal(initial.status,200);assert.equal(initial.value.answer.calculation.input.months,10);
  const directEdit={...direct,id:randomUUID(),text:'Теперь горизонт накопления: двадцать месяцев'},twenty=await task(directEdit);
  assert.equal(twenty.status,200,JSON.stringify(twenty.value));assert.equal(twenty.value.answer.calculation.input.months,20);
  assert.equal(twenty.value.answer.calculation.rows.at(-1).amountMinor,'600000');
  await stop();stop=await start(await h.openProvider());
  const cold=await task(corrected);assert.equal(cold.status,200);assert.equal(cold.value.result.replayed,true);assert.deepEqual(cold.value.answer,displayed);
  const state=await send('/finance/analyzer-state',{chatId:ask.chatId,search:''});
  assert.equal(state.status,200);const chat=state.value.chats.find((c:{id:string})=>c.id===ask.chatId);
  const shown=chat.messages.find((m:{id:string})=>m.id===corrected.id);
  assert.equal(shown.recognitionDisplay.kind,'current_verified');assert.deepEqual(shown.answer,displayed);
  assert.equal((await h.pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,ask.id])).rowCount,1);
  const lost=await task(corrected);assert.equal(lost.status,409);assert.equal(lost.value.answer,undefined);
  assert.equal((await task(directEdit)).status,200,'unrelated direct origin survives');assert.equal(await noCost(),0);
 }finally{await stop();}
});
