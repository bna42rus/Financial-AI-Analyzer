/** Isolated stock TCP/SQL sessions: no fixture request IDs or custom entry points. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test,type TestContext} from 'node:test';
import {createServer} from '../src/server.ts';
import {isOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';

async function fixture(t:TestContext,port:number){
 const h=await setupExactUnifiedArchiveTwoMonthFixture(t,port),user=h.enrollment.scope.ownerId;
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
 t.after(async()=>{await stop();});
 const restart=async()=>{await stop();stop=await start(await h.openProvider());};
 assert.equal(await noCost(),0);
  const epoch=await send('/finance/epoch',null);assert.equal(epoch.status,200);const generation=epoch.value.generation;
  const ctx=await send('/finance/analyzer-context',{generation});assert.equal(ctx.status,200);const globalRevision=ctx.value.revision;
  const fresh=async(text:string)=>{
   const chatId=randomUUID(),c=await send('/finance/analyzer-chat',{id:chatId,create:true});assert.equal(c.status,200);
   return {id:randomUUID(),text,chatId,chatEpoch:c.value.chatEpoch,generation,globalRevision};
  };
 return {h,user,send,task,count,noCost,fresh,restart};
}

test('ordinary goal horizon correction reopens both signed C06 origins, recalculates and refuses withdrawn input', {timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart}=await fixture(t,39761);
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
  await restart();
  const cold=await task(corrected);assert.equal(cold.status,200);assert.equal(cold.value.result.replayed,true);assert.deepEqual(cold.value.answer,displayed);
  const state=await send('/finance/analyzer-state',{chatId:ask.chatId,search:''});
  assert.equal(state.status,200);const chat=state.value.chats.find((c:{id:string})=>c.id===ask.chatId);
  const shown=chat.messages.find((m:{id:string})=>m.id===corrected.id);
  assert.equal(shown.recognitionDisplay.kind,'current_verified');assert.deepEqual(shown.answer,displayed);
  assert.equal((await h.pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,ask.id])).rowCount,1);
  const lost=await task(corrected);assert.equal(lost.status,409);assert.equal(lost.value.answer,undefined);
  assert.equal((await task(directEdit)).status,200,'unrelated direct origin survives');assert.equal(await noCost(),0);
});

test('ordinary goal-to-term and goal-to-deposit transitions require explicitly compatible signed inputs', {timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart}=await fixture(t,39762);
 const full='Рассчитай необходимый взнос: цель накопления: 120000 рублей; начальный капитал: 24000 рублей; ставка накоплений: 0% годовых; срок накопления: 12 месяцев';
 const prefix='Для той же цели рассчитай ';
 const term='срок накопления: ежемесячный взнос 16000 рублей в месяц';
 const dep='вклад: используй её начальный капитал и срок; ставка вклада 12% годовых; без капитализации; без пополнений';
 const mk=async()=>{
  const base=await fresh(full),r=await task(base);assert.equal(r.status,200,JSON.stringify(r.value));
  assert.equal(r.value.answer.calculation.input.kind,'savings_goal');
  assert.equal(r.value.answer.calculation.rows.at(-1).amountMinor,'800000');return base;
 };
 const first=await mk(),second=await mk();
 const next=(b:typeof first,cmd:string)=>({...b,id:randomUUID(),text:prefix+cmd});
 const denied=next(first,term.replace('рублей в месяц','рублей в год'));
 assert.equal((await task(denied)).status,409);assert.equal(await count(denied.id),0);
 const a=next(first,term),b=next(second,dep);
 assert.equal((await task(b,h.foreignCookie)).status,403);
 const t1=await task(a);assert.equal(t1.status,200,JSON.stringify(t1.value));assert.equal(t1.value.result.understandingCalls,0);
 const c1=t1.value.answer.calculation;assert.equal(c1.kind,'goal_term');
 assert.equal(c1.rows.length,6);assert.deepEqual(c1.rows.at(-1),{month:6,amountMinor:'1600000',closingMinor:'12000000'});
 const t2=await task(b);assert.equal(t2.status,200,JSON.stringify(t2.value));assert.equal(t2.value.result.understandingCalls,0);
 const c2=t2.value.answer.calculation;assert.equal(c2.kind,'deposit');assert.equal(c2.contributedMinor,'2400000');
 assert.equal(c2.interestMinor,'288000');assert.equal(c2.endingMinor,'2688000');
 assert.equal(c2.input.targetRubles,undefined);assert.equal(c2.input.monthlyAdditionRubles,undefined);
 await restart();
 for(const [cmd,answer] of [[a,t1.value.answer],[b,t2.value.answer]] as const){
  const rep=await task(cmd);assert.equal(rep.status,200);assert.equal(rep.value.result.replayed,true);assert.deepEqual(rep.value.answer,answer);
  const state=await send('/finance/analyzer-state',{chatId:cmd.chatId,search:''});
  const found=state.value.chats.find((c:{id:string})=>c.id===cmd.chatId).messages.find((m:{id:string})=>m.id===cmd.id);
  assert.equal(found.recognitionDisplay.kind,'current_verified');assert.deepEqual(found.answer,answer);
  const message=(await h.pg.owner.query('SELECT answer FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[user,cmd.id])).rows[0];
  assert.equal(message.answer.calculation,undefined);
 }
 assert.equal((await h.pg.owner.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[user,first.id])).rowCount,1);
 assert.equal((await task(a)).status,409);assert.equal((await task(b)).status,200);assert.equal(await noCost(),0);
});

test('ordinary target budget obtains a signed net-income confirmation without treating salary as disposable cash', {timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart}=await fixture(t,39763);
 const {goalNetIncomeConfirmationOpen}=await import('../src/analyzer-recognition-goal-income-time.ts');
 const dbClock=(await h.pg.owner.query("SELECT clock_timestamp()-interval '16 minutes' AS old, clock_timestamp()-interval '14 minutes' AS latest,clock_timestamp()+interval '1 minute' AS future")).rows[0];
 for(const [stamp,allowed] of [[dbClock.old,false],[dbClock.latest,true],[dbClock.future,false]] as const){
  assert.equal(await goalNetIncomeConfirmationOpen(h.pg.owner,stamp.toISOString()),allowed);
 }
 const full='Рассчитай дефицит взноса на цель: цель накопления: 120000 рублей; имеющиеся накопления: 0 рублей; ставка накоплений: 0% годовых; срок накопления: 12 месяцев; месячный доход: 100000 рублей в месяц; ежемесячные расходы: 70000 рублей в месяц; прочие обязательства в месяц отдельно от этих расходов: 5000 рублей в месяц';
 const a=await fresh(full),pending=await task(a);assert.equal(pending.status,200,JSON.stringify(pending.value));
 assert.equal(pending.value.answer.notice?.code,'ANALYZER_GOAL_NET_INCOME_REQUIRED',JSON.stringify(pending.value));
 assert.equal(pending.value.result.planDigest,null);assert.equal(pending.value.answer.calculation,undefined);
 const rec=(await h.pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE (user_id,request_id)=($1,$2)',[user,a.id])).rows[0].receipt;
 const gap=rec.result.staged.outcomes[0].pendingClarification;assert.equal(gap.unknown.basis,'unspecified');assert.equal(gap.unknown.minor,'10000000');
 assert.equal(gap.draft.parameters['budget.monthlyIncome'],undefined);assert.deepEqual(rec.calls,[]);
 const answer=(text:string)=>({...a,id:randomUUID(),text});
 for(const txt of ['Да','Доход до вычета налогов: 100000 рублей в месяц','Доход на руки: 90000 рублей в месяц','Доход на руки: 100000 рублей']){
  const wrong=answer(txt),denied=await task(wrong);
  assert.equal(denied.status,409,JSON.stringify(denied.value));assert.equal(await count(wrong.id),0);
 }
 const good=answer('Доход на руки: сто тысяч рублей в месяц');assert.equal((await task(good,h.foreignCookie)).status,403);
 await restart();
 const got=await task(good);assert.equal(got.status,200,JSON.stringify(got.value));assert.equal(got.value.result.understandingCalls,0);
 const calc=got.value.answer.calculation;assert.equal(calc.kind,'goal_budget_gap');assert.equal(calc.input.monthlyIncomeRubles,'100000');
 const metrics=Object.fromEntries(calc.metrics.map((x:{metricId:string;value:string})=>[x.metricId,x.value]));
 assert.equal(metrics.monthly_addition,'1000000');assert.equal(metrics.cashflow,'2500000');assert.equal(metrics.after_goal,'1500000');
 assert.equal(metrics.shortfall,'0');assert.equal(got.value.answer.proposal,undefined);
 await restart();const rep=await task(good);assert.equal(rep.status,200);assert.equal(rep.value.result.replayed,true);assert.deepEqual(rep.value.answer,got.value.answer);
 const state=await send('/finance/analyzer-state',{chatId:a.chatId,search:''});
 const m=state.value.chats.find((c:{id:string})=>c.id===a.chatId).messages.find((m:{id:string})=>m.id===good.id);assert.deepEqual(m.answer,got.value.answer);
 const head=async()=>(await h.pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE (user_id,chat_id)=($1,$2)',[user,a.chatId])).rows[0].conversation;
 const before=await head(),dup=answer(good.text),again=await task(dup),afterDuplicate=await head(),cost=await noCost(),storedRows=await count(dup.id);
 const observation={http:again.status,kind:again.value.answer?.calculation?.kind??null,mode:again.value.answer?.mode??null,status:again.value.result?.status??null,
   code:again.value.code??null,modelCalls:again.value.result?.understandingCalls??null,storedRows,headChanged:afterDuplicate.head!==before.head,costRows:cost};
 assert.equal(before.head,good.id);
 // A benign declined input need not have a particular HTTP status. It must
 // not perform a second budget, create a durable turn, spend or move the head.
 assert.ok(!observation.kind&&!storedRows&&!observation.headChanged&&cost===0,JSON.stringify(observation));
 assert.equal((await h.pg.owner.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[user,a.id])).rowCount,1);
 const withdrawn=await task(good);assert.equal(withdrawn.status,409,JSON.stringify(withdrawn.value));assert.equal(withdrawn.value.answer,undefined);
 const after=await send('/finance/analyzer-state',{chatId:a.chatId,search:''});
 if(after.status===200){
  const messages=after.value.chats.find((c:{id:string})=>c.id===a.chatId)?.messages??[];
  assert.ok(messages.every((entry:{id:string;answer?:{calculation?:unknown};recognitionDisplay?:{kind:string}})=>
   entry.id!==good.id||(!entry.answer?.calculation&&entry.recognitionDisplay?.kind!=='current_verified')));
 }else assert.equal(after.status,409);
 assert.equal(await noCost(),0);
});
