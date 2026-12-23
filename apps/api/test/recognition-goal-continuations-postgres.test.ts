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
 const interrupt=async(id:string,run:()=>Promise<{status:number}>)=>{
  assert.match(id,/^[a-f0-9-]{36}$/u);
  await h.pg.owner.query(`CREATE FUNCTION finance.stop_net_income_test() RETURNS trigger LANGUAGE plpgsql
   AS $$ BEGIN RAISE EXCEPTION 'synthetic publication interrupted'; END; $$;
   CREATE TRIGGER stop_net_income_test BEFORE INSERT ON finance.analyzer_message FOR EACH ROW
   WHEN (NEW.id='${id}'::uuid) EXECUTE FUNCTION finance.stop_net_income_test()`);
  try{const r=await run();assert.ok([409,500].includes(r.status));}
  finally{await h.pg.owner.query('DROP TRIGGER stop_net_income_test ON finance.analyzer_message;DROP FUNCTION finance.stop_net_income_test()');}
  const row=(await h.pg.owner.query('SELECT state,execution_token,reply FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,id])).rows[0];
  assert.deepEqual(row,{state:'pending',execution_token:null,reply:null});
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
 return {h,user,send,task,count,noCost,fresh,restart,interrupt};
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

const goalBudgetQuestion='Рассчитай дефицит взноса на цель: цель накопления: 120000 рублей; имеющиеся накопления: 0 рублей; ставка накоплений: 0% годовых; срок накопления: 12 месяцев; месячный доход: 100000 рублей в месяц; ежемесячные расходы: 70000 рублей в месяц; прочие обязательства в месяц отдельно от этих расходов: 5000 рублей в месяц';

test('explicit independent calculator topics advance strict and nested pending C06 without adopting old quantities or replaying the old target', {timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart,interrupt}=await fixture(t,39760);
 const scenarios=[
  {text:'Рассчитай необходимый взнос: цель накопления: 120000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых',code:'ANALYZER_SAVINGS_HORIZON_REQUIRED',newText:'Новая задача: Вклад 10000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией.',kind:'deposit',oldReply:'Срок накопления: 12 месяцев',check:(a:any)=>assert.equal(a.calculation.endingMinor,'1020100')},
  {text:goalBudgetQuestion,code:'ANALYZER_GOAL_NET_INCOME_REQUIRED',newText:'Теперь новый вопрос: 10% от 9876 ₽.',kind:'percentage',oldReply:'Доход на руки: 100000 рублей в месяц',check:(a:any)=>assert.equal(a.calculation.metrics.find((m:any)=>m.metricId==='share').value,'98760')},
  {text:'Рассчитай заём на 120000 под 20 процентов на 12 месяцев',code:'ANALYZER_LOAN_CURRENCY_AND_RATE_CADENCE_REQUIRED',newText:'Другая тема: Вычисли 20% от 1200 рублей.',kind:'percentage',oldReply:'Сумма кредита: 120000 ₽; ставка кредита: 20% годовых',check:(a:any)=>assert.equal(a.calculation.metrics.find((m:any)=>m.metricId==='share').value,'24000')},
 ];
 for(const c of scenarios){
  const p=await fresh(c.text),opening=await task(p);assert.equal(opening.status,200,JSON.stringify(opening.value));assert.equal(opening.value.answer.notice?.code,c.code,JSON.stringify(opening.value));
  const head=async()=>(await h.pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[user,p.chatId])).rows[0].conversation;
  const parent=await head();assert.equal(parent.head,p.id);
  for(const text of ['Новая задача: 10% от той же суммы','Новый вопрос: 9000 ₽','Новая задача: 10% от 9000 ₽; перечисли деньги']){
   const wrong={...p,id:randomUUID(),text};assert.equal((await task(wrong)).status,409,text);assert.equal(await count(wrong.id),0);assert.deepEqual(await head(),parent);
  }
  const next={...p,id:randomUUID(),text:c.newText};assert.equal((await task(next,h.foreignCookie)).status,403);
  if(c.kind==='deposit'){await interrupt(next.id,()=>task(next));assert.deepEqual(await head(),parent);await restart();}
  const done=await task(next);assert.equal(done.status,200,JSON.stringify(done.value));assert.equal(done.value.result.status,'ok');assert.equal(done.value.answer.calculation.kind,c.kind);c.check(done.value.answer);
  const claim=(await h.pg.owner.query('SELECT expected FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,next.id])).rows[0].expected;
  assert.equal(claim.clarificationFreshCalculator,'cashneuro-recognition-clarification-fresh-calculator/1');assert.equal(claim.clarificationTargetDigest,undefined);assert.equal(claim.loanTermsVersion,undefined);assert.equal((await head()).head,next.id);
  await restart();const stable=await task(next);assert.equal(stable.status,200,JSON.stringify(stable.value));assert.equal(stable.value.result.replayed,true);assert.deepEqual(stable.value.answer,done.value.answer);
  const state=await send('/finance/analyzer-state',{chatId:p.chatId,search:''});assert.equal(state.status,200,JSON.stringify(state.value));const current=state.value.chats.find((row:{id:string})=>row.id===p.chatId).messages.find((m:{id:string})=>m.id===next.id);assert.equal(current.recognitionDisplay.kind,'current_verified');
  const old=await task({...p,id:randomUUID(),text:c.oldReply});assert.equal(old.value.answer?.calculation,undefined,'old unfinished target may not authorize a new value');
 }
 assert.equal(await noCost(),0);
});

test('ordinary target budget obtains a signed net-income confirmation without treating salary as disposable cash', {timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart,interrupt}=await fixture(t,39763);
 const {goalNetIncomeConfirmationOpen}=await import('../src/analyzer-recognition-goal-income-time.ts');
 const dbClock=(await h.pg.owner.query("SELECT clock_timestamp()-interval '16 minutes' AS old, clock_timestamp()-interval '14 minutes' AS latest,clock_timestamp()+interval '1 minute' AS future")).rows[0];
 for(const [stamp,allowed] of [[dbClock.old,false],[dbClock.latest,true],[dbClock.future,false]] as const){
  assert.equal(await goalNetIncomeConfirmationOpen(h.pg.owner,stamp.toISOString()),allowed);
 }
 const full=goalBudgetQuestion;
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
 await interrupt(good.id,()=>task(good));
 // Exercise the real CAS SQL under the ordinary role and guards. A genuine
 // but still fresh, unpaid interrupted claim cannot be retired even when every
 // non-time prerequisite matches.
 const claim=(await h.pg.owner.query(`SELECT t.expected,t.request,t.input,a.conversation,r.receipt FROM finance.analyzer_task_request t
  JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id)=(t.user_id,t.chat_id)
  LEFT JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(t.user_id,t.id)
  WHERE (t.user_id,t.id)=($1,$2)`,[user,good.id])).rows[0];
 const clock=(await h.pg.owner.query("SELECT input->>'now' AS stamp FROM finance.analyzer_task_request WHERE (user_id,id)=($1,$2)",[user,a.id])).rows[0];
 const {createHash}=await import('node:crypto'),{stableJSON}=await import('../src/finance-history.ts');
 const fp=createHash('sha256').update(claim.request.version+'\0'+stableJSON(claim.request)).digest('hex');
 const {retireExpiredNetClaimLocked}=await import('../src/analyzer-recognition-goal-income-retirement.ts');
 const client=await h.pg.finance.connect();
 try{
  await client.query('BEGIN');await client.query("SELECT set_config('app.user_id',$1,true)",[user]);
  for(const key of ['access-cycle:'+user,'finance-workspace:'+user,'analyzer-chat:'+user+':'+good.chatId])
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);
  await client.query('SELECT id FROM finance.analyzer_task_request WHERE (user_id,id)=($1,$2) FOR UPDATE',[user,good.id]);
  assert.equal(await retireExpiredNetClaimLocked(client,{ownerId:user,chatId:good.chatId,chatEpoch:good.chatEpoch,generation:good.generation},{
   id:good.id,request:claim.request,expected:claim.expected,storedInput:claim.input,source:claim.conversation,sourceBasis:{asOf:clock.stamp},
   digest:claim.expected.clarificationTargetDigest,fingerprint:fp}),false);
 }finally{await client.query('ROLLBACK');client.release();}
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

// Opt-in only: exercise a real elapsed 15-minute TTL across stock HTTP and
// PostgreSQL. No trusted source timestamp, helper, clock or claim is replaced.
// Resource owner must allocate the cluster for the entire elapsed interval.
test('elapsed N28 interrupted claim retires only on the exact authenticated retry after true DB-clock expiry', {
 skip:process.env.CASHNEURO_TEST_ELAPSED_N28!=='1',timeout:21*60*1000,
},async t=>{
 const {h,user,task,fresh,restart,interrupt,noCost}=await fixture(t,39764);
 const replyText='Доход на руки: 100000 рублей в месяц';
 // An already completed answer must still replay after expiry. Two
 // deliberately isolated journal sentinels must not be retired, even though
 // this no-provider fixture performs no real dispatch or paid request.
 const settled=await fresh(goalBudgetQuestion);assert.equal((await task(settled)).status,200);
 const done={...settled,id:randomUUID(),text:replyText},doneAnswer=await task(done);assert.equal(doneAnswer.status,200);
 const uncertain=[];
 for(const state of ['received','unknown'] as const){
  const init=await fresh(goalBudgetQuestion);assert.equal((await task(init)).status,200);
  const x={...init,id:randomUUID(),text:replyText};await interrupt(x.id,()=>task(x));
  const result=(await h.pg.owner.query('SELECT request FROM finance.analyzer_task_request WHERE (user_id,id)=($1,$2)',[user,x.id])).rows[0];
  const {createHash}=await import('node:crypto'),{stableJSON}=await import('../src/finance-history.ts');
  const fingerprint=createHash('sha256').update(result.request.version+'\0'+stableJSON(result.request)).digest('hex');
  const receipt={fingerprint,calls:[{phase:'understand',state,fingerprint:'0'.repeat(64)}]};
  await h.pg.owner.query(`INSERT INTO finance.assistant_run(user_id,request_id,workflow,receipt) VALUES($1,$2,$3,$4)
   ON CONFLICT(user_id,request_id) DO UPDATE SET receipt=excluded.receipt
   WHERE finance.assistant_run.receipt=jsonb_build_object('fingerprint',$5::text,'calls','[]'::jsonb)`,
   [user,x.id,result.request.version,JSON.stringify(receipt),fingerprint]);
  uncertain.push({x,receipt});
 }
 const first=await fresh(goalBudgetQuestion),q=await task(first);
 assert.equal(q.status,200);assert.equal(q.value.answer.notice.code,'ANALYZER_GOAL_NET_INCOME_REQUIRED');
 const req={...first,id:randomUUID(),text:'Доход на руки: 100000 рублей в месяц'};
 await interrupt(req.id,()=>task(req));
 const base=(await h.pg.owner.query("SELECT input->>'now' AS stamp FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2",[user,first.id])).rows[0].stamp;
 const pause=Number((await h.pg.owner.query("SELECT ceil(extract(epoch from ($1::timestamptz+interval '15 minutes'-clock_timestamp()))*1000)::integer ms",[base])).rows[0].ms);
 assert.ok(pause>0&&pause<=900000);await new Promise(r=>setTimeout(r,pause+100));
 await restart();
 assert.equal((await task(req,h.foreignCookie)).status,403);
 assert.equal((await task({...req,text:'Доход на руки: 80000 рублей в месяц'})).status,409);
 const still=async()=>(await h.pg.owner.query('SELECT state FROM finance.analyzer_task_request WHERE (user_id,id)=($1,$2)',[user,req.id])).rows[0].state;
 assert.equal(await still(),'pending');const cancelled=await task(req);
 assert.equal(cancelled.status,409,JSON.stringify(cancelled.value));assert.equal(cancelled.value.code,'AI_REQUEST_CANCELLED');assert.equal(await still(),'cancelled');
 const validHistorical=await task(done);assert.equal(validHistorical.status,200);
 assert.equal(validHistorical.value.result.replayed,true);assert.deepEqual(validHistorical.value.answer,doneAnswer.value.answer);
 for(const {x,receipt} of uncertain){
  const held=await task(x);assert.equal(held.status,409);
  const kept=(await h.pg.owner.query(`SELECT t.state,r.receipt FROM finance.analyzer_task_request t JOIN finance.assistant_run r
   ON (r.user_id,r.request_id)=(t.user_id,t.id) WHERE (t.user_id,t.id)=($1,$2)`,[user,x.id])).rows[0];
  assert.deepEqual(kept,{state:'pending',receipt});assert.equal((await h.pg.owner.query('SELECT 1 FROM finance.analyzer_task_cancel WHERE (user_id,request_id)=($1,$2)',[user,x.id])).rowCount,0);
 }
 const facts=(await h.pg.owner.query('SELECT (SELECT count(*)::int FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)) answers,(SELECT count(*)::int FROM finance.analyzer_task_cancel WHERE (user_id,request_id)=($1,$2)) tombstones',[user,req.id])).rows[0];
 assert.deepEqual(facts,{answers:0,tombstones:1});assert.equal(await noCost(),0);
});
