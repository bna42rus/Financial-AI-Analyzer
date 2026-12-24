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

test('signed annual savings-rate confirmation supports typed tool transitions and timeframe corrections without carrying an unrelated rate',{timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart}=await fixture(t,39760);
 const original='Ежемесячный взнос на цель: цель 120000 рублей; начальная сумма 24000 рублей; ставка 12%; срок 12 месяцев';
 const histories=[];
 for(const c of ['term','deposit','horizon'] as const){
  const p=await fresh(original),gap=await task(p);assert.equal(gap.status,200,JSON.stringify(gap.value));assert.equal(gap.value.answer.notice.code,'ANALYZER_SAVINGS_RATE_PERIOD_REQUIRED');
  const confirmed={...p,id:randomUUID(),text:'Ставка накоплений: 12% годовых'},full=await task(confirmed);assert.equal(full.status,200,JSON.stringify(full.value));assert.equal(full.value.answer.calculation.input.annualRatePercent,'12');
  const prefix='Для той же цели рассчитай ',deposit='вклад: используй её начальный капитал и срок; ставка вклада 6% годовых; без капитализации; без пополнений';
  for(const s of [prefix+deposit.replace('ставка вклада 6% годовых; ',''),prefix+deposit.replace('6% годовых','6% в месяц'),prefix+'срок накопления: ежемесячный взнос 16000 рублей в год']){
   const wrong={...p,id:randomUUID(),text:s};assert.equal((await task(wrong)).status,409,s);assert.equal(await count(wrong.id),0);
  }
  const text=c==='term'?prefix+'срок накопления: ежемесячный взнос 16000 рублей в месяц':c==='deposit'?prefix+deposit:'Исправь срок накопления на 8 месяцев';
  const cmd={...p,id:randomUUID(),text};assert.equal((await task(cmd,h.foreignCookie)).status,403);
  const done=await task(cmd);assert.equal(done.status,200,JSON.stringify(done.value));assert.equal(done.value.result.status,'ok');assert.equal(done.value.result.understandingCalls,0);
  const calc=done.value.answer.calculation;assert.equal(calc.kind,c==='term'?'goal_term':c==='deposit'?'deposit':'savings_goal');
  assert.equal(calc.input.annualRatePercent,c==='deposit'?'6':'12');
  if(c==='term'){assert.equal(calc.rows.length,6);assert.deepEqual(calc.rows.at(-1),{month:6,amountMinor:'1600000',closingMinor:'12390872'});}
  if(c==='deposit'){assert.equal(calc.endingMinor,'2544000');assert.equal(calc.interestMinor,'144000');assert.equal(calc.input.targetRubles,undefined);}
  if(c==='horizon'){assert.equal(calc.input.months,8);assert.ok(BigInt(calc.rows.at(-1).closingMinor)>=12000000n);}
  const row=(await h.pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,cmd.id])).rows[0];assert.deepEqual(row.receipt.calls,[]);assert.equal(row.receipt.result.savingsTargetEdit.descriptor.parent.head,confirmed.id);
  histories.push({p,cmd,answer:done.value.answer});
 }
 await restart();for(const {p,cmd,answer} of histories){const replay=await task(cmd);assert.equal(replay.status,200,JSON.stringify(replay.value));assert.equal(replay.value.result.replayed,true);assert.deepEqual(replay.value.answer,answer);
  const state=await send('/finance/analyzer-state',{chatId:p.chatId,search:''});assert.equal(state.status,200);assert.equal(state.value.chats.find((row:{id:string})=>row.id===p.chatId).messages.find((m:{id:string})=>m.id===cmd.id).recognitionDisplay.kind,'current_verified');}
 assert.equal((await h.pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,histories[0]!.p.id])).rowCount,1);
 assert.equal((await task(histories[0]!.cmd)).status,409);assert.equal((await task(histories[1]!.cmd)).status,200);assert.equal(await noCost(),0);
});

test('inverse goal transition uses a newly declared input horizon, never the achieved duration or a different instrument rate',{timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart}=await fixture(t,39760);
 const originals=['Срок накопления: цель 120000 рублей; начальная сумма 24000 рублей; ставка 12% годовых; ежемесячное пополнение 16000 рублей',
  'Посчитай Срок накопления: цель 120000 рублей; начальная сумма 24000 рублей; ставка 12%; ежемесячное пополнение 16000 рублей'];
 const histories=[];
 for(const [i,text] of originals.entries()){
  const parent=await fresh(text);const opened=await task(parent);assert.equal(opened.status,200,JSON.stringify(opened.value));
  const source=i?{...parent,id:randomUUID(),text:'Ставка накоплений: 12% годовых'}:parent;
  const previous=i?await task(source):opened;assert.equal(previous.status,200,JSON.stringify(previous.value));assert.equal(previous.value.answer.calculation.kind,'goal_term');assert.equal(previous.value.answer.calculation.rows.length,6);
  const prefix='Для той же цели рассчитай ежемесячный взнос на цель: ';
  for(const s of [prefix+'используй тот же срок',prefix+'срок накопления 8 рублей',prefix+'срок накопления 8 месяцев; ставка накоплений 18% годовых',
   'Для той же цели рассчитай вклад: используй её начальный капитал и срок; ставка вклада 12% годовых; без капитализации; без пополнений']){
   const wrong={...parent,id:randomUUID(),text:s};assert.equal((await task(wrong)).status,409,s);assert.equal(await count(wrong.id),0);}
  const newTerm=i?9:8,cmd={...parent,id:randomUUID(),text:prefix+'срок накопления '+newTerm+' месяцев'};
  assert.equal((await task(cmd,h.foreignCookie)).status,403);
  const result=await task(cmd);assert.equal(result.status,200,JSON.stringify(result.value));assert.equal(result.value.result.status,'ok');const calc=result.value.answer.calculation;
  assert.deepEqual(calc.input,{kind:'savings_goal',targetRubles:'120000',initialRubles:'24000',annualRatePercent:'12',months:newTerm});assert.equal(calc.rows.length,newTerm);
  const {receipt}=(await h.pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,cmd.id])).rows[0];assert.deepEqual(receipt.calls,[]);assert.equal(receipt.result.savingsTargetEdit.descriptor.parent.head,source.id);assert.equal(receipt.result.savingsTargetEdit.descriptor.version,'cashneuro-recognition-goal-tool-switch/2');
  histories.push({parent,cmd,answer:result.value.answer});
 }
 await restart();for(const {parent,cmd,answer} of histories){const replay=await task(cmd);assert.equal(replay.status,200,JSON.stringify(replay.value));assert.equal(replay.value.result.replayed,true);assert.deepEqual(replay.value.answer,answer);
  const state=await send('/finance/analyzer-state',{chatId:parent.chatId,search:''});assert.equal(state.status,200);assert.equal(state.value.chats.find((row:{id:string})=>row.id===parent.chatId).messages.find((m:{id:string})=>m.id===cmd.id).recognitionDisplay.kind,'current_verified');}
 assert.equal((await h.pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,histories[1]!.parent.id])).rowCount,1);
 assert.equal((await task(histories[1]!.cmd)).status,409);assert.equal((await task(histories[0]!.cmd)).status,200);assert.equal(await noCost(),0);
});

test('ordinary multi-parameter GoalContext clarifies independent currency, spendable income and monthly budget before native execution',{timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart,interrupt}=await fixture(t,39768);
 const get=async(id:string)=>(await h.pg.owner.query('SELECT t.expected,t.state,t.reply,r.receipt FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id) WHERE t.user_id=$1 AND t.id=$2',[user,id])).rows[0];
 const pin=async(chatId:string)=>(await h.pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[user,chatId])).rows[0].conversation;
 const stories=[{opening:'Хочу накопить на обучение, цель 300000 рублей, зарплата 100к, на жизнь 70000 рублей, уже накоплено 30000 рублей',
  replies:['Доход на руки: 90000 рублей в месяц; расходы на жизнь в месяц: 70000 рублей'],available:'20000',months:14},
  {opening:'Хочу накопить 3500000 рублей, зарплата 200к до налогов, сколько откладывать?',
   replies:['На руки 174000 рублей в месяц','Накоплено 50000 рублей; на жизнь 74000 рублей в месяц'],available:'100000',months:35}];
 const receipts=[];
 for(const [i,s] of stories.entries()){
  const a=await fresh(s.opening),first=await task(a);assert.equal(first.status,200,JSON.stringify(first.value));assert.equal(first.value.answer.notice?.code,'ANALYZER_GOAL_MULTI_FIELDS_REQUIRED',JSON.stringify({reply:first.value,expected:(await get(a.id))?.expected}));assert.equal(first.value.result.planDigest,null);
  const opening=await get(a.id);assert.equal(opening.expected.goalAdviceVersion,'cashneuro-recognition-goal-multi-parameter-publication/1');assert.equal(opening.receipt.result.goalAdvice.draft.fields['budget.monthlyIncome'].currency,'unknown');assert.deepEqual(opening.receipt.calls,[]);
  let head=a.id;
  const bad={...a,id:randomUUID(),text:'Доход на руки 90000 рублей в год; на жизнь 12345 рублей в месяц'};
  assert.equal((await task(bad)).status,409);assert.equal(await count(bad.id),0);assert.equal((await pin(a.chatId)).head,head);
  for(const [j,text] of s.replies.entries()){
   const next={...a,id:randomUUID(),text};assert.equal((await task(next,h.foreignCookie)).status,403);
   if(i===1&&j===1){await interrupt(next.id,()=>task(next));assert.equal((await pin(a.chatId)).head,head);await restart();}
   const actual=await task(next);assert.equal(actual.status,200,JSON.stringify(actual.value));const receipt=await get(next.id);
   assert.equal(receipt.expected.checkpointHead,head);assert.match(receipt.expected.goalAdviceTargetDigest,/^[a-f0-9]{64}$/u);assert.equal((await pin(a.chatId)).head,next.id);assert.deepEqual(receipt.receipt.calls,[]);
   if(j===s.replies.length-1){
    const c=actual.value.answer.calculation;assert.equal(actual.value.result.status,'ok');assert.equal(actual.value.result.understandingCalls,0);assert.equal(c.kind,'goal_term');
    assert.equal(c.input.monthlyAdditionRubles,s.available);assert.equal(c.rows.length,s.months);assert.equal(c.input.annualRatePercent,'0');assert.match(actual.value.answer.text,/базовый сценарий без доходности/iu);
    receipts.push({opening:a,body:next,answer:actual.value.answer});
   }else{assert.equal(actual.value.answer.notice.code,'ANALYZER_GOAL_MULTI_FIELDS_REQUIRED');assert.equal(actual.value.result.planDigest,null);assert.equal(actual.value.answer.calculation,undefined);}
   head=next.id;
  }
 }
 await restart();for(const r of receipts){const replay=await task(r.body);assert.equal(replay.status,200,JSON.stringify(replay.value));assert.equal(replay.value.result.replayed,true);assert.deepEqual(replay.value.answer,r.answer);
  const state=await send('/finance/analyzer-state',{chatId:r.body.chatId,search:''});assert.equal(state.status,200);assert.equal(state.value.chats.find((row:{id:string})=>row.id===r.body.chatId).messages.find((m:{id:string})=>m.id===r.body.id).recognitionDisplay.kind,'current_verified');}
 // At least the oldest source must still be readable after the interrupted multi-turn publication.
 assert.equal((await h.pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,receipts[1]!.opening.id])).rowCount,1);
 assert.equal((await task(receipts[1]!.body)).status,409);assert.equal((await task(receipts[0]!.body)).status,200);assert.equal(await noCost(),0);
});

test('ordinary finalized GoalContext edits typed current budget, horizon and rate through independent signed /2 transitions',{timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart,interrupt}=await fixture(t,39768);
 const get=async(id:string)=>(await h.pg.owner.query('SELECT t.expected,t.state,t.input,r.receipt FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id) WHERE t.user_id=$1 AND t.id=$2',[user,id])).rows[0];
 const pin=async(chatId:string)=>(await h.pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[user,chatId])).rows[0].conversation;
 const a=await fresh('Хочу накопить на обучение, цель 300000 рублей, зарплата 100к, на жизнь 70000 рублей, уже накоплено 30000 рублей');
 assert.equal((await task(a)).status,200);const original={...a,id:randomUUID(),text:'Доход на руки: 90000 рублей в месяц; расходы на жизнь в месяц: 70000 рублей'};
 const settled=await task(original);assert.equal(settled.status,200);assert.equal(settled.value.answer.calculation.rows.length,14);
 const oldReceipt=await get(original.id),before=oldReceipt.receipt.result.goalAdvice.draft;assert.equal(oldReceipt.expected.goalAdviceVersion,'cashneuro-recognition-goal-multi-parameter-publication/1');
 assert.equal(oldReceipt.expected.goalAdviceTransition,undefined);
 const originalReplay=await task(original);assert.equal(originalReplay.status,200);assert.equal(originalReplay.value.result.replayed,true);assert.deepEqual(originalReplay.value.answer,settled.value.answer);
 let head=original.id;
 const wrong=['На жизнь 80000 рублей','Теперь зарплата 100000 рублей в месяц','Теперь на жизнь 80000 рублей или 2000 рублей','Теперь на жизнь 80000 рублей; переведи деньги'];
 for(const text of wrong){const bad={...a,id:randomUUID(),text};assert.equal((await task(bad)).status,409,text);assert.equal(await count(bad.id),0);assert.equal((await pin(a.chatId)).head,head);}
 const steps=[
  {text:'Теперь на жизнь 80000 рублей',transition:'edit',kind:'goal_term'},
  {text:'Срок накопления 12 месяцев',transition:'edit',kind:'savings_goal'},
  {text:'Исправь срок накопления на 36 месяцев; цель 360000 рублей; доход на руки: 100000 рублей в месяц',transition:'edit',kind:'savings_goal'},
  {text:'Ставка накоплений: 12%',transition:'edit',kind:undefined},
  {text:'Ставка накоплений: 12% годовых',transition:'clarify',kind:'savings_goal'},
  {text:'Теперь цель 400000 рублей',transition:'edit',kind:'savings_goal'},
 ] as const;
 let last:{body:typeof a;answer:unknown}|undefined,overlap:{body:typeof a;answer:unknown}|undefined;
 for(const [i,s] of steps.entries()){
  const body={...a,id:randomUUID(),text:s.text};assert.equal((await task(body,h.foreignCookie)).status,403);
  if(i===3){await interrupt(body.id,()=>task(body));assert.equal((await pin(a.chatId)).head,head);
   // Exact /2 newly opened question may not be cancelled while its own
   // clock is fresh, even though its completed predecessor had no question.
   const claim=(await h.pg.owner.query('SELECT t.expected,t.request,t.input,a.conversation FROM finance.analyzer_task_request t JOIN finance.assistant_conversation a ON (t.user_id,t.chat_id)=(a.user_id,a.chat_id) WHERE t.user_id=$1 AND t.id=$2',[user,body.id])).rows[0];
   const {createHash}=await import('node:crypto'),{stableJSON}=await import('../src/finance-history.ts'),{retireExpiredGoalAdviceClaimLocked}=await import('../src/analyzer-recognition-goal-income-retirement.ts');
   const client=await h.pg.finance.connect();
   try{
    await client.query('BEGIN');await client.query("SELECT set_config('app.user_id',$1,true)",[user]);
    for(const key of ['access-cycle:'+user,'finance-workspace:'+user,'analyzer-chat:'+user+':'+body.chatId])await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);
    await client.query('SELECT id FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 FOR UPDATE',[user,body.id]);
    assert.equal(await retireExpiredGoalAdviceClaimLocked(client,{ownerId:user,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation},
     {id:body.id,request:claim.request,expected:claim.expected,storedInput:claim.input,source:claim.conversation,sourceBasis:{asOf:claim.input.now},digest:claim.expected.goalAdviceTargetDigest,
      fingerprint:createHash('sha256').update(claim.request.version+'\0'+stableJSON(claim.request)).digest('hex')}),false);
   }finally{await client.query('ROLLBACK');client.release();}
   await restart();
  }
  if(i===4){const bad={...a,id:randomUUID(),text:'Ставка накоплений: 13% годовых'};assert.equal((await task(bad)).status,409);assert.equal(await count(bad.id),0);assert.equal((await pin(a.chatId)).head,head);}
  const actual=await task(body);assert.equal(actual.status,200,JSON.stringify({turn:i,text:body.text,reply:actual.value,head:await pin(a.chatId),claim:(await h.pg.owner.query('SELECT state,expected FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,body.id])).rows[0]??null}));const row=await get(body.id);
  assert.equal(row.expected.goalAdviceVersion,'cashneuro-recognition-goal-multi-parameter-publication/2');assert.equal(row.expected.goalAdviceTransition,s.transition);
  assert.equal(row.expected.checkpointHead,head);assert.equal((await pin(a.chatId)).head,body.id);assert.deepEqual(row.receipt.calls,[]);
  assert.equal(actual.value.result.understandingCalls,0);assert.equal(actual.value.answer.calculation?.kind,s.kind);
  const c=actual.value.answer.calculation,draft=row.receipt.result.goalAdvice.draft;
  if(i===0){assert.equal(c.input.monthlyAdditionRubles,'10000');assert.equal(c.rows.length,27);assert.deepEqual(draft.fields['budget.monthlyIncomeNet'],before.fields['budget.monthlyIncomeNet']);assert.deepEqual(draft.fields['budget.monthlyExpenses'].cadenceInheritedFrom,before.fields['budget.monthlyExpenses'].stamp);}
  if(i===1){assert.equal(c.rows.length,12);assert.match(actual.value.answer.text,/не хватает/iu);}
  if(i===2){assert.equal(c.rows.length,36);assert.equal(c.input.targetRubles,'360000');assert.match(actual.value.answer.text,/укладывается/iu);overlap={body,answer:actual.value.answer};
   const exactReplay=await task(body);assert.equal(exactReplay.status,200,JSON.stringify(exactReplay.value));assert.equal(exactReplay.value.result.replayed,true);assert.deepEqual(exactReplay.value.answer,actual.value.answer);}
  if(i===3){assert.equal(actual.value.answer.notice.code,'ANALYZER_GOAL_MULTI_FIELDS_REQUIRED');assert.equal(actual.value.result.planDigest,null);assert.deepEqual(draft.missing,['savings.annualRate:period']);}
  if(i===4){assert.equal(c.input.annualRatePercent,'12');assert.equal(c.rows.length,36);}
  if(i===5){assert.equal(c.input.annualRatePercent,'12');assert.equal(c.input.targetRubles,'400000');assert.equal(c.rows.length,36);last={body,answer:actual.value.answer};}
  head=body.id;
 }
 assert.ok(last&&overlap);const tooLong={...a,id:randomUUID(),text:'Теперь цель 450000 рублей'};assert.equal((await task(tooLong)).status,409);assert.equal(await count(tooLong.id),0);assert.equal((await pin(a.chatId)).head,head);
 // The ordinary application replay fence is strictly the active head.
 // Historical signed inputs remain available only to the bounded lineage
 // verifier; a direct historical-ID retry may not disclose or refocus them.
 await restart();const mid=await task(overlap.body);assert.equal(mid.status,409,JSON.stringify(mid.value));assert.equal(mid.value.answer,undefined);assert.equal((await pin(a.chatId)).head,head);
 const rep=await task(last.body);assert.equal(rep.status,200,JSON.stringify(rep.value));assert.equal(rep.value.result.replayed,true);assert.deepEqual(rep.value.answer,last.answer);
 const old=await task(original);assert.equal(old.status,409,JSON.stringify(old.value));assert.equal(old.value.answer,undefined);assert.deepEqual(await get(original.id),oldReceipt);assert.equal((await pin(a.chatId)).head,head);
 const state=await send('/finance/analyzer-state',{chatId:a.chatId,search:''});assert.equal(state.status,200);assert.equal(state.value.chats.find((row:{id:string})=>row.id===a.chatId).messages.find((m:{id:string})=>m.id===last!.body.id).recognitionDisplay.kind,'current_verified');
 assert.equal((await h.pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,a.id])).rowCount,1);
 assert.equal((await task(last.body)).status,409);assert.equal(await noCost(),0);
});

test('ordinary multi-parameter goal claims cannot be retired before the exact database-clock expiry',{timeout:140_000},async t=>{
 const {h,user,task,fresh,restart,interrupt,noCost}=await fixture(t,39768);
 const root=await fresh('Хочу накопить 120000 рублей, зарплата 100000 рублей, накоплено 20000 рублей, на жизнь 50000 рублей');
 await interrupt(root.id,()=>task(root));
 const {retireExpiredGoalAdviceOpeningLocked,retireExpiredGoalAdviceClaimLocked}=await import('../src/analyzer-recognition-goal-income-retirement.ts');
 const {createHash}=await import('node:crypto'),{stableJSON}=await import('../src/finance-history.ts');
 const cannotRetire=async(body:typeof root,opening:boolean)=>{
  const row=(await h.pg.owner.query(`SELECT t.expected,t.request,t.input,a.conversation FROM finance.analyzer_task_request t
   LEFT JOIN finance.assistant_conversation a ON (t.user_id,t.chat_id)=(a.user_id,a.chat_id)
   WHERE t.user_id=$1 AND t.id=$2`,[user,body.id])).rows[0];
  const stamp=opening?row.input.now:(await h.pg.owner.query("SELECT input->>'now' AS stamp FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2",[user,root.id])).rows[0].stamp;
  const fingerprint=createHash('sha256').update(row.request.version+'\0'+stableJSON(row.request)).digest('hex');
  const scope={ownerId:user,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation},input={id:body.id,request:row.request,expected:row.expected,storedInput:row.input,sourceBasis:{asOf:stamp},fingerprint};
  const db=await h.pg.finance.connect();
  try{
   await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[user]);
   for(const key of ['access-cycle:'+user,'finance-workspace:'+user,'analyzer-chat:'+user+':'+body.chatId])await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);
   await db.query('SELECT id FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 FOR UPDATE',[user,body.id]);
   const removed=opening?await retireExpiredGoalAdviceOpeningLocked(db,scope,input):
    await retireExpiredGoalAdviceClaimLocked(db,scope,{...input,source:row.conversation,digest:row.expected.goalAdviceTargetDigest});
   assert.equal(removed,false);
  }finally{await db.query('ROLLBACK');db.release();}
  assert.deepEqual((await h.pg.owner.query('SELECT state,execution_token FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,body.id])).rows[0],{state:'pending',execution_token:null});
 };
 await cannotRetire(root,true);await restart();const question=await task(root);assert.equal(question.status,200,JSON.stringify(question.value));assert.equal(question.value.answer.notice.code,'ANALYZER_GOAL_MULTI_FIELDS_REQUIRED');
 const reply={...root,id:randomUUID(),text:'Доход на руки: 100000 рублей в месяц; расходы на жизнь в месяц: 50000 рублей'};
 await interrupt(reply.id,()=>task(reply));await cannotRetire(reply,false);await restart();const result=await task(reply);assert.equal(result.status,200,JSON.stringify(result.value));assert.equal(result.value.answer.calculation.kind,'goal_term');
 assert.equal(result.value.answer.calculation.rows.length,2);assert.equal(await noCost(),0);
});
test('elapsed multi-parameter questions retire only interrupted exact requests after true DB-clock expiry and never old completed results',{
 skip:process.env.CASHNEURO_TEST_ELAPSED_GOAL_ADVICE!=='1',timeout:21*60*1000,
},async t=>{
 const {h,user,task,fresh,restart,interrupt,noCost}=await fixture(t,39768);
 const opening='Хочу накопить 120000 рублей, зарплата 100000 рублей, накоплено 20000 рублей, на жизнь 50000 рублей';
 const replyText='Доход на руки: 100000 рублей в месяц; расходы на жизнь в месяц: 50000 рублей';
 const stuckRoot=await fresh(opening);await interrupt(stuckRoot.id,()=>task(stuckRoot));
 const a=await fresh(opening);assert.equal((await task(a)).status,200);const stuck={...a,id:randomUUID(),text:replyText};await interrupt(stuck.id,()=>task(stuck));
 const settled=await fresh(opening);assert.equal((await task(settled)).status,200);const done={...settled,id:randomUUID(),text:replyText},ready=await task(done);assert.equal(ready.status,200);
 const until=(await h.pg.owner.query("SELECT ceil(extract(epoch from (max((input->>'now')::timestamptz)+interval '15 minutes'-clock_timestamp()))*1000)::integer ms FROM finance.analyzer_task_request WHERE user_id=$1 AND id=ANY($2::uuid[])",[user,[stuckRoot.id,a.id,settled.id]])).rows[0].ms;
 assert.ok(until>0&&until<=900000);await new Promise(r=>setTimeout(r,until+100));await restart();
 for(const x of [stuckRoot,stuck]){assert.equal((await task(x,h.foreignCookie)).status,403);assert.equal((await task({...x,text:x.text+'?'})).status,409);
  const removed=await task(x);assert.equal(removed.status,409,JSON.stringify(removed.value));assert.equal(removed.value.answer,undefined);
  assert.equal((await h.pg.owner.query('SELECT state FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,x.id])).rows[0].state,'cancelled');
  assert.equal((await task(x)).value.code,'AI_REQUEST_CANCELLED');}
 const retained=await task(done);assert.equal(retained.status,200);assert.equal(retained.value.result.replayed,true);assert.deepEqual(retained.value.answer,ready.value.answer);assert.equal(await noCost(),0);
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

test('fully authored different-family C04 can replace C06 without a reset marker; same-family restatement still needs an explicit reset',{timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart}=await fixture(t,39760);
 const source='Рассчитай необходимый взнос: цель накопления: 660000 рублей; начальный капитал: 30000 рублей; ставка накоплений: 12% годовых';
 for(const c of [{old:source,newText:'Вклад 1200 рублей под 12% годовых на 1 месяц без капитализации.',kind:'deposit',oldOwner:'savings_goal',expected:'121200'},
  {old:'Кредит на 12 месяцев',newText:'Рассчитай 10% от 1450 ₽',kind:'percentage',oldOwner:'loan',expected:'14500'}]){
  const open=await fresh(c.old),gap=await task(open);assert.equal(gap.status,200,JSON.stringify(gap.value));assert.equal(gap.value.answer.mode,'clarification');
  const active=async()=>(await h.pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[user,open.chatId])).rows[0].conversation;
  const before=await active();
  const sameFamily=c.oldOwner==='loan'?'Рассчитай кредит: сумма кредита: 45000 рублей; ставка кредита: 1% годовых; срок кредита: 8 месяцев; тип платежей: аннуитет':source+'; срок накопления: 12 месяцев';
  for(const text of [sameFamily,'Вклад на 2 месяца под 10% годовых','10% от той же суммы']){
   const wrong={...open,id:randomUUID(),text};assert.equal((await task(wrong)).status,409,text);assert.equal(await count(wrong.id),0);assert.deepEqual(await active(),before);
  }
  const cmd={...open,id:randomUUID(),text:c.newText};const done=await task(cmd);assert.equal(done.status,200,JSON.stringify(done.value));assert.equal(done.value.result.status,'ok');const calc=done.value.answer.calculation;assert.equal(calc.kind,c.kind);
  assert.equal(calc.kind==='deposit'?calc.endingMinor:calc.metrics.find((m:{metricId:string})=>m.metricId==='share').value,c.expected);
  const row=(await h.pg.owner.query('SELECT expected FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,cmd.id])).rows[0];assert.equal(row.expected.clarificationFreshCalculator,'cashneuro-recognition-clarification-fresh-calculator/2');assert.equal(row.expected.clarificationFreshCalculatorFromOwner,c.oldOwner);assert.equal(row.expected.clarificationTargetDigest,undefined);
  await restart();const rep=await task(cmd);assert.equal(rep.status,200,JSON.stringify(rep.value));assert.equal(rep.value.result.replayed,true);assert.deepEqual(rep.value.answer,done.value.answer);
  // Even an independent successor is not exempt from the deliberately global per-chat erasure epoch.
  // The newly signed plan is independent of the old numeric fields, but its disclosure capability is not.
  const revision=async()=>String((await h.pg.owner.query('SELECT erasure_revision FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',[user,open.chatId])).rows[0].erasure_revision);
  const oldRevision=await revision();assert.equal((await h.pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,open.id])).rowCount,1);
  assert.equal(BigInt(await revision()),BigInt(oldRevision)+1n);
  const revoked=await task(cmd);assert.equal(revoked.status,409,JSON.stringify(revoked.value));assert.equal(revoked.value.answer,undefined);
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

test('dated net-income question reopens only the exact monthly hypothetical for a registered household scenario',{timeout:140_000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart}=await fixture(t,39768);
 const cases=[
  ['Сценарий снижения дохода: начальная сумма 1000 рублей; ежемесячные доходы 10000 рублей; ежемесячные расходы 8000 рублей; снижение дохода 20%; срок 3 месяцев.','income_stress','10000','100000'],
  ['Доступность покупки: цена покупки 50000 рублей; доступная сумма 10000 рублей; ежемесячный доход 25000 рублей; ежемесячные расходы 15000 рублей; резерв 5000 рублей; срок 4 месяца.','affordability','25000','0'],
 ] as const;
 const completed=[];
 for(const [text,kind,amount,ending] of cases){
  const first=await fresh(text),opened=await task(first);
  assert.equal(opened.status,200,JSON.stringify(opened.value));assert.equal(opened.value.answer.notice?.code,'ANALYZER_GOAL_NET_INCOME_REQUIRED',JSON.stringify(opened.value));
  assert.equal(opened.value.answer.calculation,undefined);assert.equal(opened.value.result.planDigest,null);
  const rec=(await h.pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE (user_id,request_id)=($1,$2)',[user,first.id])).rows[0].receipt;
  const gap=rec.result.staged.outcomes[0].pendingClarification;assert.equal(gap.version,'cashneuro-recognition-spendable-income-basis/2');assert.equal(gap.owner,kind);
  assert.equal(gap.unknown.minor,String(BigInt(amount)*100n));assert.equal(gap.draft.parameters['budget.monthlyIncome'],undefined);assert.deepEqual(rec.calls,[]);
  for(const text of ['Да','Доход на руки: 17 рублей в месяц','Доход до налогов: '+amount+' рублей в месяц','Доход на руки: '+amount+' рублей в год']){
   const bad={...first,text,id:randomUUID()};assert.equal((await task(bad)).status,409,text);assert.equal(await count(bad.id),0);}
  const second={...first,id:randomUUID(),text:'Доход на руки: '+amount+' рублей в месяц'};
  assert.equal((await task(second,h.foreignCookie)).status,403);const got=await task(second);
  assert.equal(got.status,200,JSON.stringify(got.value));assert.equal(got.value.answer.calculation?.kind,kind,JSON.stringify(got.value));
  assert.equal(got.value.result.understandingCalls,0);assert.equal(got.value.answer.calculation.input.monthlyIncomeRubles,amount);
  assert.equal(got.value.answer.calculation.metrics.find((m:{metricId:string})=>m.metricId==='ending')?.value,ending);
  completed.push({first,second,answer:got.value.answer});
 }
 await restart();
 for(const {first,second,answer} of completed){
  const cold=await task(second);assert.equal(cold.status,200,JSON.stringify(cold.value));assert.equal(cold.value.result.replayed,true);assert.deepEqual(cold.value.answer,answer);
  const state=await send('/finance/analyzer-state',{chatId:first.chatId,search:''});
  assert.equal(state.status,200);assert.deepEqual(state.value.chats.find((c:{id:string})=>c.id===first.chatId).messages.find((m:{id:string})=>m.id===second.id).answer,answer);
  assert.equal((await task({...second,id:randomUUID()})).status,409,'consumed confirmations do not start a second calculation');
 }
 assert.equal(await noCost(),0);
});
test('one missing contractual premise: a signed hypothetical answer, no numeric patch to the original, no cross-user or expired-capability inference',{timeout:140000},async t=>{
 const {h,user,send,task,count,noCost,fresh,restart}=await fixture(t,39768);
 const {readFileSync}=await import('node:fs');const crypto=await import('node:crypto');
 const fixtureBytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-budget-natural-scenarios.json',import.meta.url));
 assert.equal(crypto.createHash('sha256').update(fixtureBytes).digest('hex'),'91cf8bb021507d3e5e98d75904c7028a858982e3a21be87ed7cdffd2acfb9353');
 const rowSet=JSON.parse(fixtureBytes.toString('utf8')) as {scenarios:{id:string;turns:{text:string;checks:{id:string;path:string;op:string;value:unknown}[]}[]}[]};
 const initial=await h.pg.owner.query('SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id) AS ledger FROM finance.transaction x WHERE user_id=$1',[user]);
 const {olderScalarExamples}=await import('./recognition-declared-finance-examples.ts');
 const feeRows=rowSet.scenarios.filter(x=>x.id.startsWith('natural-fee-tariff-'));assert.equal(feeRows.length,4);
 const cases:Array<{text:string;kind:string;reply:string;metric?:string;value?:string;checks?:typeof feeRows[number]['turns'][number]['checks']}>=[
  ...feeRows.map(x=>({text:x.turns[0]!.text,kind:'fee_tariff',reply:'Для одной операции без минимума и максимума комиссии',checks:x.turns[0]!.checks})),
  ...olderScalarExamples.filter(x=>x[0]==='loan_term'||x[0]==='refinance').map(([kind,text,metric,value])=>({text:text.replace(/аннуитет; |; аннуитет$|оба кредита аннуитетные; /iu,''),kind,
    reply:kind==='loan_term'?'Аннуитетный график':'Оба кредита аннуитетные',metric,value})),
 ];
 let firstCase=true;
 for(const c of cases){
  const first=await fresh(c.text),opened=await task(first);
  assert.equal(opened.status,200,JSON.stringify(opened.value));assert.equal(opened.value.answer.notice?.code,'ANALYZER_CONTRACT_PREMISE_REQUIRED',JSON.stringify(opened.value));
  assert.equal(opened.value.answer.calculation,undefined);assert.equal(opened.value.result.planDigest,null);
  if(firstCase){await restart();for(const text of ['Да','Оба кредита аннуитетные',c.reply+'; используй сумму 600 рублей']){
   const bad={...first,id:randomUUID(),text};assert.equal((await task(bad)).status,409,text);assert.equal(await count(bad.id),0);}
  }
  const second={...first,id:randomUUID(),text:c.reply};assert.ok([403,404].includes((await task(second,h.foreignCookie)).status));
  const result=await task(second);assert.equal(result.status,200,JSON.stringify(result.value));assert.equal(result.value.answer.calculation?.kind,c.kind,JSON.stringify(result.value));assert.equal(result.value.result.understandingCalls,0);
  if(c.checks){
   const {evaluateChecks}=await import('../../../scripts/analyzer-acceptance-fixture.ts');
   const original=c.checks.filter(x=>x.path.startsWith('answer.calculation.'));assert.ok(original.length);
   assert.deepEqual(evaluateChecks(result.value,original as Parameters<typeof evaluateChecks>[1]),[]);
  }else assert.equal(result.value.answer.calculation.metrics.find((m:{metricId:string})=>m.metricId===c.metric)?.value,c.value);
  if(firstCase){
   await restart();const rep=await task(second);assert.equal(rep.status,200);assert.equal(rep.value.result.replayed,true);assert.deepEqual(rep.value.answer,result.value.answer);
   const displayed=await send('/finance/analyzer-state',{chatId:first.chatId,search:''});assert.equal(displayed.status,200);
   assert.deepEqual(displayed.value.chats.find((c:{id:string})=>c.id===first.chatId).messages.find((m:{id:string})=>m.id===second.id).answer,result.value.answer);
   assert.equal((await task({...second,id:randomUUID()})).status,409);firstCase=false;
  }
 }
 for(const text of ['Рефинансирование: остаток 12000 рублей, текущая ставка 0%, оставшийся срок 12 месяцев, новая ставка 0%, новый срок 12 месяцев, разовые расходы 100 рублей.',
  cases[0]!.text.replace('10000 рублей','10000 USD'),cases[0]!.text.replace('плюс 50 рублей','либо 50 рублей')]){
  const r=await task(await fresh(text));assert.notEqual(r.value.answer?.notice?.code,'ANALYZER_CONTRACT_PREMISE_REQUIRED');assert.equal(r.value.answer?.calculation,undefined);
 }
 assert.deepEqual((await h.pg.owner.query('SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id) AS ledger FROM finance.transaction x WHERE user_id=$1',[user])).rows,initial.rows);
 assert.equal(await noCost(),0);
});
