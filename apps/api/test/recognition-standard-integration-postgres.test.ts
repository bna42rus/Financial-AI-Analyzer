/** Independent stock task/state contract. Only fixture DATA crosses the boundary:
 * no pre-enrolled request IDs, texts/modes, fixture listener or detached state API. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {createServer} from '../src/server.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {recognitionSavingsAdditionsEditVersion,recognitionSavingsTargetEditVersion} from '../src/analyzer-recognition-read-contract.ts';
import {isOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const mac=/^[a-f0-9]{64}$/u;
const host='127.0.0.1';
const paths={epoch:'/finance/epoch',context:'/finance/analyzer-context',chat:'/finance/analyzer-chat',
 task:'/finance/analyzer-task',state:'/finance/analyzer-state'} as const;
const asRecord=(v:unknown):Record<string,unknown>=>{
 assert.ok(v&&typeof v==='object'&&!Array.isArray(v),'expected a JSON object');return v as Record<string,unknown>;
};
const asArray=(v:unknown):unknown[]=>{assert.ok(Array.isArray(v),'expected a JSON array');return v;};
const asString=(v:unknown):string=>{assert.equal(typeof v,'string');return String(v);};
const canon=(v:string)=>v.replace(/\s+/gu,' ').trim();
const pair='Сравни расходы по категориям за январь 2024 года и за март 2024 года';
const protectedAmounts=/\b(?:350,00|400,00|50,00|110,01|310,05|239,99|89,95)\s*₽/u;
const answer=(r:{status:number;value:Record<string,unknown>},id:string,status:'ok'|'planless',replayed=false)=>{
 assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.id,id);
 const a=asRecord(r.value.answer),z=asRecord(r.value.result);
 assert.equal(z.status,status);assert.equal(z.replayed,replayed);assert.equal(z.understandingCalls,0);assert.equal(a.mode,'deterministic');
 if(status==='ok')assert.match(asString(z.planDigest),mac);else assert.equal(z.planDigest,null);
 return a;
};

// Graph edits and savings edits are unrelated conversations. A fixture per family
// preserves real loopback rate limits without turning a revoked-parent check into an HTTP 429.
for(const editKind of ['graph-edits','registered-enum','goal-rate','formula-vars','price-change','skipped-payments'] as const){
test(editKind==='formula-vars'?'stock API: typed edits to local formula variables preserve linked operands through cold read and restore':editKind==='goal-rate'?'stock API: both savings families require a signed same-rate annual declaration and preserve numerical oracles on the completed turn':editKind==='registered-enum'?'stock API: an explicitly named payment scheme can be edited with another section and cold-read without losing ownership':
 editKind==='graph-edits'?'stock browser contracts: graph edits, restore and partial roots preserve the signed scope':
 `stock browser contracts: owned SQL window and savings ${editKind} survive a cold read without a model`,
 {timeout:140_000},async t=>{
 const port=editKind==='formula-vars'?39761:editKind==='registered-enum'?39769:39768;
 const h=await setupExactUnifiedArchiveTwoMonthFixture(t,port);
 const {pg,config,oracle,ownerCookie,foreignCookie}=h;
 assert.equal(config.baseURL,`http://${host}:${port}`);assert.equal(config.baseURL,config.origin);
 assert.equal(config.assistantProvider,undefined);assert.equal(config.taskProvider,undefined);assert.equal(config.yandexAnalyzer,undefined);
 const start=async(archiveSource= h.provider)=>{
  const archive=recognitionCalendarTrust(archiveSource);assert.ok(isOperatorStatementArchive(archive));
  const runtime=await issueRecognitionApplicationRuntime(config,archive);
  try{
   const stock=await createServer(config,undefined,runtime);
   try{assert.equal(await stock.fastify.listen({host,port}),config.baseURL);}
   catch(error){await stock.close();throw error;}
   return async()=>{try{await stock.close();}finally{retireRecognitionDeterministicRuntime(runtime);}};
  }catch(error){retireRecognitionDeterministicRuntime(runtime);throw error;}
 };
 // A hard local destination, a fixed list of stock paths, no redirects and a bounded response.
 const send=async(path:typeof paths[keyof typeof paths],body:object|null,cookie=ownerCookie)=>{
  const raw=await fetch(config.baseURL+path,{method:body===null?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(12_000),
   headers:{origin:config.origin,...(cookie?{cookie}:{}),...(body===null?{}:{'content-type':'application/json'})},
   ...(body===null?{}:{body:JSON.stringify(body)})});
  assert.equal(raw.headers.get('cache-control'),'no-store');const reader=raw.body?.getReader();assert.ok(reader);
  const data:Uint8Array[]=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;
   if(n>1_048_576){await reader.cancel();assert.fail('stock response too large');}data.push(value);}}
  finally{reader.releaseLock();}
  return {status:raw.status,value:asRecord(JSON.parse(Buffer.concat(data).toString('utf8')))};
 };
 let stop:Awaited<ReturnType<typeof start>>|undefined;
 try{
  stop=await start();
  const epoch=await send(paths.epoch,null);assert.equal(epoch.status,200);const generation=asString(epoch.value.generation);assert.match(generation,uuid);
  const global=await send(paths.context,{generation});assert.equal(global.status,200);const globalRevision=global.value.revision;assert.ok(Number.isSafeInteger(globalRevision));
  const fresh=async(text:string)=>{
   const chatId=randomUUID();const r=await send(paths.chat,{id:chatId,create:true});assert.equal(r.status,200);assert.equal(r.value.id,chatId);
   const chatEpoch=asString(r.value.chatEpoch);assert.match(chatEpoch,uuid);
   return {id:randomUUID(),chatId,chatEpoch,generation,globalRevision,text};
  };
  const normFiles=(a:readonly string[])=>[...a].sort();
  const record=async(id:string)=>(await pg.owner.query(`SELECT q.state,q.request,q.expected,r.receipt,m.answer,c.conversation,
   ARRAY(SELECT d.file_id::text FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(q.user_id,q.id) ORDER BY 1) AS files,
   ARRAY(SELECT d.transaction_id::text FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(q.user_id,q.id) ORDER BY 1) AS operations
   FROM finance.analyzer_task_request q JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(q.user_id,q.id)
    JOIN finance.analyzer_message m ON (m.user_id,m.id)=(q.user_id,q.id)
    JOIN finance.assistant_conversation c ON (c.user_id,c.chat_id,c.chat_epoch,c.generation)=(q.user_id,q.chat_id,q.chat_epoch,q.generation)
   WHERE q.user_id=$1 AND q.id=$2`,[h.enrollment.scope.ownerId,id])).rows[0];
  const finance=async()=>(await pg.owner.query(`SELECT
   (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM finance.transaction t) AS operations,
   (SELECT jsonb_agg(to_jsonb(f) ORDER BY f.id) FROM finance.ingestion_file f) AS files,
   (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM finance.account a) AS accounts,
   (SELECT count(*)::int FROM commerce.analyzer_request) AS attempts,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation) AS holds,
   (SELECT count(*)::int FROM commerce.analyzer_usage) AS units`)).rows[0];
  const before=await finance();assert.deepEqual([before.attempts,before.holds,before.units],[0,0,0]);
  if(editKind==='formula-vars'){
   const opening=await fresh('Рассчитай формулу «Начало»: a*2; где a (сумма, рубли)=100. '+
    'Рассчитай формулу «Запас»: b+c+d; где b (капитал, рубли)=из раздела 1 (результат формулы) | c (поправка, рубли)=5 | d (компенсация, рубли)=2. '+
    'Процент от суммы: сумма из раздела 2 (результат формулы), процент 10%.');
   const check=(a:Record<string,unknown>,n:string)=>{const cs=asArray(asRecord(a.report).sections).map(s=>asRecord(asRecord(s).calculation));
    assert.deepEqual(cs.map(c=>c.kind),['financial_expression','financial_expression','percentage']);
    assert.equal(asArray(cs[2]!.metrics).map(asRecord).find(m=>m.metricId==='share')!.value,n);};
   check(answer(await send(paths.task,opening),opening.id,'ok'),'2070');
   const blocked={...opening,id:randomUUID(),text:'В разделе 2: b=12 рублей'};assert.equal((await send(paths.task,blocked)).status,409);assert.equal(await record(blocked.id),undefined);
   const change={...opening,id:randomUUID(),text:'В разделе 1: a=125 рублей; в разделе 2: c=−3,50 ₽; D = 7 рублей; в разделе 3: процент 20%'};
   const changed=answer(await send(paths.task,change),change.id,'ok');check(changed,'5070');
   const r=await record(change.id);assert.deepEqual([r.files,r.operations,r.receipt.calls],[[],[],[]]);assert.deepEqual(r.receipt.result.staged.execution.metrics,{invocations:3,materializations:2});
   await stop();stop=await start();assert.deepEqual(answer(await send(paths.task,change),change.id,'ok',true),changed);
   const restored={...opening,id:randomUUID(),text:'Вернись к отчёту t1'};check(answer(await send(paths.task,restored),restored.id,'ok'),'2070');
   const next={...opening,id:randomUUID(),text:'В разделе 2: c=3 рубля'};check(answer(await send(paths.task,next),next.id,'ok'),'2050');
   assert.ok([403,404].includes((await send(paths.state,{chatId:opening.chatId,search:''},foreignCookie)).status));assert.deepEqual(await finance(),before);return;
  }
  if(editKind==='goal-rate'){
   const f=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-planning-deep-variants.json',import.meta.url),'utf8'));
   const histories=[];
   for(const [id,rate,kind] of [['minimum-saving-contribution-conversational','7,5','savings_goal'],['minimum-goal-term-structural','12','goal_term']] as const){
    const turn=f.scenarios.find(s=>s.id===id)!.turns[0]!,opening=await fresh(turn.text),pending=await send(paths.task,opening);
    assert.equal(pending.status,200,JSON.stringify(pending.value));assert.deepEqual([asRecord(pending.value.result).status,asRecord(pending.value.result).planDigest,asRecord(asRecord(pending.value.answer).notice).code],['planless',null,'ANALYZER_SAVINGS_RATE_PERIOD_REQUIRED']);
    const initial=await record(opening.id);assert.deepEqual([initial.receipt.calls,initial.files,initial.operations],[[],[],[]]);
    const bad={...opening,id:randomUUID(),text:'Ставка накоплений: '+rate+'% в месяц'};assert.equal((await send(paths.task,bad)).status,409);assert.equal(await record(bad.id),undefined);
    const reply={...opening,id:randomUUID(),text:'Ставка накоплений: '+rate+'% годовых'};
    await stop();stop=await start();const completed=await send(paths.task,reply),actual=answer(completed,reply.id,'ok');
    assert.equal(asRecord(actual.calculation).kind,kind);assert.deepEqual(evaluateChecks(completed.value,turn.checks),[],id+' after independent clarification, not the original one-turn verdict');
    const signed=await record(reply.id);assert.deepEqual([signed.expected.checkpointHead,signed.expected.clarificationProtocol,signed.receipt.calls,signed.files,signed.operations],[opening.id,'cashneuro-recognition-savings-rate-period/1',[],[],[]]);
    const duplicate={...reply,id:randomUUID()};assert.equal((await send(paths.task,duplicate)).status,409);assert.equal(await record(duplicate.id),undefined);
    histories.push({opening,reply,actual});
   }
   await stop();stop=await start();
   for(const {opening,reply,actual} of histories){assert.deepEqual(answer(await send(paths.task,reply),reply.id,'ok',true),actual);
    const state=await send(paths.state,{chatId:opening.chatId,search:''}),chat=asArray(state.value.chats).map(asRecord).find(c=>c.id===opening.chatId)!;
    const msg=asArray(chat.messages).map(asRecord).find(m=>m.id===reply.id)!;assert.equal(asRecord(msg.recognitionDisplay).kind,'current_verified');assert.deepEqual(msg.answer,actual);
    assert.ok([403,404].includes((await send(paths.state,{chatId:opening.chatId,search:''},foreignCookie)).status));
   }
   assert.deepEqual(await finance(),before);return;
  }
  if(editKind==='registered-enum'){
   const origin=await fresh('Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 12% годовых; срок кредита: 2 месяца; тип платежей: дифференцированные. '+
    'График накоплений: начальная сумма из раздела 1 (проценты по кредиту), ставка 0%, срок 12 месяцев, пополнения в конце месяца 1: 2000 рублей. '+
    'Процент от суммы: сумма из раздела 2 (итог накоплений), процент 10%. Процент от суммы: сумма из раздела 1 (тело кредита), процент 2%.');
   const open=answer(await send(paths.task,origin),origin.id,'ok');
   const check=(r:Record<string,unknown>,scheme:string,interest:string,share:string)=>{
    const [main,,child,sibling]=asArray(asRecord(r.report).sections).map(s=>asRecord(asRecord(s).calculation));
    assert.equal(asRecord(main!.input).payment,scheme);assert.equal(main!.interestMinor,interest);
    for(const [section,value] of [[child!,share],[sibling!,'24000']] as const)
     assert.equal(asArray(section.metrics).map(asRecord).find(m=>m.metricId==='share')!.value,value);
   };
   check(open,'differentiated','18000','21800');
   const denied={...origin,id:randomUUID(),text:'В разделе 1: тип платежей равные регулярные платежи; в разделе 3: процент 25%'};
   assert.equal((await send(paths.task,denied)).status,409);assert.equal(await record(denied.id),undefined);
   const edit={...origin,id:randomUUID(),text:'В разделе 1: тип платежей: аннуитет; в разделе 3: процент 25%'};
   const changed=answer(await send(paths.task,edit),edit.id,'ok');check(changed,'annuity','18030','54508');
   const saved=await record(edit.id);assert.deepEqual([saved.receipt.calls,saved.operations,saved.files],[[],[],[]]);
   assert.deepEqual(saved.receipt.result.staged.execution.metrics,{invocations:4,materializations:3});
   assert.equal(saved.expected.checkpointHead,origin.id);
   await stop();stop=await start();
   assert.deepEqual(answer(await send(paths.task,edit),edit.id,'ok',true),changed);
   const state=await send(paths.state,{chatId:origin.chatId,search:''});
   const chat=asArray(state.value.chats).map(asRecord).find(c=>c.id===origin.chatId)!;
   const msg=asArray(chat.messages).map(asRecord).find(m=>m.id===edit.id)!;
   assert.equal(asRecord(msg.recognitionDisplay).kind,'current_verified');assert.deepEqual(msg.answer,changed);
   assert.ok([403,404].includes((await send(paths.state,{chatId:origin.chatId,search:''},foreignCookie)).status));
   const back={...origin,id:randomUUID(),text:'Вернись к отчёту t1'};
   check(answer(await send(paths.task,back),back.id,'ok'),'differentiated','18000','21800');
   const again={...origin,id:randomUUID(),text:'В разделе 1: способ погашения аннуитетные'};
   check(answer(await send(paths.task,again),again.id,'ok'),'annuity','18030','21803');
   assert.deepEqual(await finance(),before);return;
  }
  if(editKind==='graph-edits'){
   const f=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8'));
   const graph=f.scenarios.find(s=>s.id==='typed-dependent-graph')!.turns[0]!.text,origin=await fresh(graph);
   const stock=async(b:typeof origin,given='ok',replay=false)=>{
    const r=await send(paths.task,b);assert.equal(r.status,200,JSON.stringify(r.value));
    const result=asRecord(r.value.result),msg=asRecord(r.value.answer);
    assert.deepEqual([result.status,result.understandingCalls,result.replayed,msg.mode],[given,0,replay,'deterministic']);
    return asArray(asRecord(msg.report).sections).map(asRecord);
   };
   const value=(sections:Record<string,unknown>[])=>{
    const c=asRecord(sections[2]!.calculation);
    return asArray(c.metrics).map(asRecord).find(m=>m.metricId==='share')!.value;
   };
   assert.equal(value(await stock(origin)),'1020000');
   const batch={...origin,id:randomUUID(),text:'В разделе 1: сумма вклада 4321 рубль; в разделе 2: срок накопления 3 месяца; пополнения в конце месяца: 2: 555 рублей / 3: 70 рублей; в разделе 3: процент 25%'};
   const invalid={...origin,id:randomUUID(),text:batch.text+'; срок кредита 2 месяца'};
   assert.equal((await send(paths.task,invalid)).status,409);assert.equal(await record(invalid.id),undefined);
   const changed=await stock(batch);assert.equal(value(changed),'123650');
   assert.deepEqual(await stock(batch,'ok',true),changed);
   const back={...origin,id:randomUUID(),text:'Вернись к отчёту t1'};
   assert.equal(value(await stock(back)),'1020000');
   const following={...origin,id:randomUUID(),text:'В разделе 3: процент 15%'};
   const updated=await stock(following);assert.equal(value(updated),'1530000');
   await stop();stop=await start();
   assert.deepEqual(await stock(following,'ok',true),updated);
   const shown=await send(paths.state,{chatId:origin.chatId,search:''});
   const chat=asArray(shown.value.chats).map(asRecord).find(c=>c.id===origin.chatId)!;
   const displayed=asArray(chat.messages).map(asRecord).find(m=>m.id===following.id)!;
   assert.equal(asRecord(displayed.recognitionDisplay).kind,'current_verified');
   assert.deepEqual(asRecord(asRecord(displayed.answer).report).sections,updated);
   assert.ok([403,404].includes((await send(paths.state,{chatId:origin.chatId,search:''},foreignCookie)).status));
   await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[h.enrollment.scope.ownerId,batch.id]);
   const revoked=await send(paths.task,following);assert.equal(revoked.status,409);assert.equal(revoked.value.answer,undefined);
   const guarded=await fresh(graph.replace('100000 рублей','10000000000000 рублей'));
   assert.equal((await send(paths.task,guarded)).status,409);assert.equal(await record(guarded.id),undefined);
   const partial=await fresh(graph.replace('100000 рублей','10000 миллиардов рублей'));
   const unavailable=await stock(partial,'partial');assert.equal(asRecord(unavailable[2]!.error).code,'UNAVAILABLE');
   const repair={...partial,id:randomUUID(),text:'В разделе 1: сумма вклада 24321 рубль; в разделе 3: процент 25%'};
   const repaired=await stock(repair);assert.equal(value(repaired),'658025');
   assert.deepEqual(await stock(repair,'ok',true),repaired);
   assert.deepEqual(await finance(),before,'graph edits leave source data and commercial accounting unchanged');
   return;
  }
  const one=await fresh('Покажи сумму расходов за январь 2024 года'),two=await fresh(pair);
  const state=(b:typeof one,cookie=ownerCookie)=>send(paths.state,{chatId:b.chatId,search:''},cookie);
  async function shown(b:typeof one,text:string){
   const s=await state(b);assert.equal(s.status,200);assert.ok(s.value.quota&&typeof s.value.registryVersion==='string');
   assert.equal(s.value.taskProtocol,'analyzer-task-protocol/2');
   const chats=asArray(s.value.chats).map(asRecord),c=chats.find(c=>c.id===b.chatId);assert.ok(c);assert.equal(c.chatEpoch,b.chatEpoch);
   const messages=asArray(c.messages).map(asRecord);assert.equal(messages.length,1);const m=messages[0]!;
   assert.equal(m.id,b.id);assert.equal(m.question,b.text);assert.equal(asRecord(m.recognitionDisplay).kind,'current_verified');
   assert.equal(asRecord(m.answer).text,text);
  }
  const j=answer(await send(paths.task,one),one.id,'ok');
  assert.equal(asRecord(j.analysis).value,'35000');assert.deepEqual(asRecord(j.query).filter,{from:'2024-01-01',through:'2024-01-31'});
  await shown(one,asString(j.text));
  const first=await record(one.id);assert.equal(first.state,'completed');assert.deepEqual(first.files,[oracle.januaryFileId]);
  assert.deepEqual(first.operations,normFiles(oracle.januaryTransactionIds));assert.deepEqual(first.receipt.calls,[]);
  assert.equal(first.conversation.head,one.id);assert.match(first.conversation.mac,mac);
  const anonymous=await send(paths.task,two,'');assert.equal(anonymous.status,401);assert.equal(await record(two.id),undefined);
  const c=answer(await send(paths.task,two),two.id,'planless'),display=asString(c.text);
  assert.match(canon(display),/Итого: 350,00 ₽ → 400,00 ₽; изменение \+50,00 ₽; \+14,28 %/u);
  assert.match(canon(display),/Транспорт: 110,01 ₽ → 310,05 ₽/u);assert.match(canon(display),/Еда вне дома: 239,99 ₽ → 89,95 ₽/u);
  const comparison=await record(two.id);assert.equal(comparison.state,'completed');assert.equal(comparison.conversation.head,two.id);
  assert.match(comparison.conversation.mac,mac);assert.equal(comparison.receipt.conversation.publication.mac,comparison.conversation.mac);
  assert.deepEqual(comparison.files,normFiles([oracle.januaryFileId,oracle.marchFileId]));
  assert.deepEqual(comparison.operations,normFiles([...oracle.januaryTransactionIds,...oracle.marchTransactionIds]));
  assert.deepEqual(comparison.receipt.calls,[]);assert.doesNotMatch(comparison.answer.text,protectedAmounts);
  await shown(two,display);const outsider=await state(two,foreignCookie);
  assert.ok([403,404].includes(outsider.status));assert.doesNotMatch(JSON.stringify(outsider.value),protectedAmounts);
  const literal=await fresh('14,5% от 2 310 рублей. Что это даст в рублях?');
  const literalAnswer=answer(await send(paths.task,literal),literal.id,'ok');
  const calc=asRecord(literalAnswer.calculation);assert.equal(calc.kind,'percentage');
  assert.deepEqual(calc.input,{kind:'percentage',baseRubles:'2310',percent:'14.5'});
  const share=asArray(calc.metrics).map(asRecord).find(m=>m.metricId==='share');assert.ok(share);assert.equal(share.value,'33495');
  await shown(literal,asString(literalAnswer.text));const literalRow=await record(literal.id);
  assert.deepEqual(literalRow.receipt.calls,[]);assert.deepEqual(literalRow.files,[]);assert.deepEqual(literalRow.operations,[]);
  // Ordinary application route, fresh opaque ids only. No private writer,
  // request registration or computational oracle from the calculator.
  const monthly=editKind==='price-change',typed=await fresh(monthly?
   'Рассчитай формулу «Месячный расход»: a/2; где a (поток, рублей в месяц)=-401,10. '+
    'Рассчитай формулу «За квартал»: p*t; где p (поток, рублей в месяц)=из раздела 1 (результат формулы) | t (срок, месяцев)=3.':
   'Рассчитай формулу «Доля»: a/b; где a (часть, число)=3 | b (целое, число)=8; результат в процентах. '+
    'Рассчитай формулу «От суммы»: p*c; где p (доля, %)=из раздела 1 (результат формулы) | c (капитал, рубли)=20.');
  const typedAnswer=answer(await send(paths.task,typed),typed.id,'ok');
  const sections=asArray(asRecord(typedAnswer.report).sections),second=asRecord(asRecord(sections[1]).calculation);
  const vars=asArray(asRecord(second.input).formulaVariables);
  assert.deepEqual(vars[0],monthly?{key:'p',label:'поток',unit:'monthly_money',value:'-200.55'}:{key:'p',label:'доля',unit:'percent',value:'37.5'});
  assert.equal(asRecord(asArray(second.metrics)[0]).value,monthly?'-60165':'750');
  const typedRow=await record(typed.id);
  assert.deepEqual([typedRow.receipt.calls,typedRow.files,typedRow.operations],[[],[],[]]);
  assert.deepEqual(typedRow.receipt.result.staged.execution.metrics,{invocations:2,materializations:1});
  await shown(typed,asString(typedAnswer.text));
  const subcent=await fresh('Рассчитай формулу «Деление»: -a/3; где a (сумма, рубли)=0,01. '+
   'Процент от суммы: сумма из раздела 1 (результат формулы), процент 100%.');
  const lack=await send(paths.task,subcent);assert.equal(lack.status,200,JSON.stringify(lack.value));
  assert.equal(asRecord(lack.value.result).status,'partial');assert.equal(asRecord(lack.value.result).understandingCalls,0);
  const withheld=asRecord(asArray(asRecord(asRecord(lack.value.answer).report).sections)[1]);
  assert.equal(withheld.calculation,undefined);assert.equal(asRecord(withheld.error).code,'UNAVAILABLE');
  const inverse=await fresh(monthly?
   'Рассчитай кредит под заданный платеж: ставка кредита: 0% годовых; ежемесячный платеж: 999,75 рублей в месяц; срок кредита: 12 месяцев; тип платежей: аннуитет':
   'Посчитай срок погашения кредита: аннуитет; тело кредита: 11997 рублей; размер платежа: 999,75 рублей в месяц; годовая ставка: 0% годовых');
  const inverseReply=answer(await send(paths.task,inverse),inverse.id,'ok');
  const inverseCalc=asRecord(inverseReply.calculation),inverseMetric=Object.fromEntries(asArray(inverseCalc.metrics).map(m=>{
   const r=asRecord(m);return [r.metricId,r.value];}));
  assert.equal(inverseCalc.kind,monthly?'loan_capacity':'loan_term');
  assert.equal(monthly?inverseMetric.principal:inverseMetric.months,monthly?'1199700':'12');assert.equal(inverseMetric.interest,'0');
  await shown(inverse,asString(inverseReply.text));
  const scenarios=monthly?[[
   'Рассчитай размер подушки: траты в месяц: 1250,50 рублей в месяц; месяцев резерва: 3 месяца; свободные средства: 1000 рублей',
   'reserve','shortfall','275150'],[
   'Посчитай на сколько хватит денег: без доходов; уже накоплено: 2501 рубль; расходы на жизнь: 1000 рублей в месяц',
   'cash_runway','months','2'],[
   'Расчет комиссии: на одну операцию по заданному тарифу без минимума и максимума; исходная сумма: 999,99 рублей; процент: 2%; фиксированная комиссия: 10 рублей; фактическая комиссия: 28 рублей','fee_tariff','difference','-200']]:[[
   'Вычисли рефинансирование: оба кредита аннуитетные; остаток долга: 12000 рублей; текущая ставка: 0% годовых; текущий срок: 12 месяцев; новая ставка: 0% годовых; новый срок: 24 месяца; разовые расходы: 200 рублей',
   'refinance','net_result','-20000'],[
   'Ограниченная комиссия: для одной операции по указанному тарифу; исходная сумма: 999,99 рублей; процент: 2%; постоянная часть комиссии: 10 рублей; минимальная комиссия: 2 рубля; потолок комиссии: 25 рублей; списанная комиссия: 28 рублей','fee_tariff_bounded','difference','300']];
  const typedScenarios=[];
  for(const [text,kind,metric,value] of scenarios){
   const b=await fresh(text!),a=answer(await send(paths.task,b),b.id,'ok'),c=asRecord(a.calculation);
   assert.equal(c.kind,kind);assert.equal(asArray(c.metrics).map(asRecord).find(m=>m.metricId===metric)?.value,value);
   const record0=await record(b.id);assert.deepEqual([record0.receipt.calls,record0.files,record0.operations],[[],[],[]]);
   await shown(b,asString(a.text));typedScenarios.push({b,a});
  }
  const savingsFixture=parseAcceptanceFixture(readFileSync(new URL(
   '../../../docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json',import.meta.url),'utf8'));
  assert.equal(savingsFixture.sha256,'c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1');
  const schedules=savingsFixture.scenarios.filter(s=>s.id.startsWith('goal-projected-gap-'));
  assert.equal(schedules.length,4);
  const savedSchedules=[];
  for(const scenario of schedules){
   const original=scenario.turns[0]!,body=await fresh(original.text),reply=await send(paths.task,body);
   const shownSchedule=answer(reply,body.id,'ok');
   assert.deepEqual(evaluateChecks(reply.value,original.checks),[],scenario.id);
   await shown(body,asString(shownSchedule.text));
   const signed=await record(body.id);
   assert.deepEqual([signed.files,signed.operations,signed.receipt.calls],[[],[],[]]);
   assert.deepEqual(signed.receipt.result.staged.execution.metrics,{invocations:1,materializations:0});
   savedSchedules.push({body,answer:shownSchedule});
  }
  const changes=savingsFixture.scenarios.filter(s=>s.id.startsWith(`goal-${editKind}-`));
  assert.equal(changes.length,4);
  const additions=editKind==='skipped-payments';
  const interruptEdit=async(child:typeof one)=>{
   assert.match(child.id,uuid);
   await pg.owner.query(`CREATE FUNCTION finance.fail_test_goal_edit() RETURNS trigger LANGUAGE plpgsql
     AS $$ BEGIN RAISE EXCEPTION 'synthetic write interrupted'; END; $$;
     CREATE TRIGGER fail_test_goal_edit BEFORE INSERT ON finance.analyzer_message
     FOR EACH ROW WHEN (NEW.id='${child.id}'::uuid) EXECUTE FUNCTION finance.fail_test_goal_edit()`);
   try{
    const interrupted=await send(paths.task,child);
    assert.ok([409,500].includes(interrupted.status));
    const claim=(await pg.owner.query('SELECT state,execution_token FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',
     [h.enrollment.scope.ownerId,child.id])).rows[0];
    assert.deepEqual(claim,{state:'pending',execution_token:null});
    assert.equal(await record(child.id),undefined);
   }finally{
    await pg.owner.query('DROP TRIGGER fail_test_goal_edit ON finance.analyzer_message; DROP FUNCTION finance.fail_test_goal_edit()');
   }
  };
  const savedChanges=[];
  for(const scenario of changes){
   const [original,edit]=scenario.turns;
   assert.ok(original&&edit&&scenario.turns.length===2);
   const parent=await fresh(original.text),opening=await send(paths.task,parent);
   answer(opening,parent.id,'ok');
   assert.deepEqual(evaluateChecks(opening.value,original.checks),[],scenario.id);
   const child={...parent,id:randomUUID(),text:edit.text};
   const outsider=await send(paths.task,child,foreignCookie);
   assert.equal(outsider.status,403);
   if(scenario.variant==='baseline'){
    if(additions){
     for(const invalid of ['1:10000 рублей / 1:0 рублей','5:0 рублей','1:0 долларов','1:0 рублей; теперь цель 60000 рублей',
       'сохрани прошлые пополнения','1:-100 рублей','1:0 рублей /']){
      const bad={...child,id:randomUUID(),text:'Замени список пополнений в конце месяца: '+invalid};
      assert.equal((await send(paths.task,bad)).status,409,invalid);
      assert.equal(await record(bad.id),undefined);
     }
    }
    await interruptEdit(child);
    const other={...child,id:randomUUID(),text:'Рассчитай 12% от 100 рублей'};
    const competing=await send(paths.task,other);
    assert.equal(competing.status,409);
    assert.equal(competing.value.code,'AI_REQUEST_IN_PROGRESS');
   }
   const result=await send(paths.task,child),displayed=answer(result,child.id,'ok');
   assert.deepEqual(evaluateChecks(result.value,edit.checks),[],scenario.id);
   const signed=await record(child.id);
   assert.deepEqual([signed.files,signed.operations,signed.receipt.calls],[[],[],[]]);
   assert.equal(signed.receipt.result.savingsTargetEdit.descriptor.parent.head,parent.id);
   assert.equal(signed.receipt.result.savingsTargetEdit.descriptor.version,additions?
    recognitionSavingsAdditionsEditVersion:recognitionSavingsTargetEditVersion);
   assert.equal(signed.answer.calculation,undefined);
   savedChanges.push({body:child,answer:displayed});
  }
  const missingHorizon='Рассчитай необходимый взнос: цель накопления: 120000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых';
  const goal=await fresh(missingHorizon);
  const pending=await send(paths.task,goal);
  assert.equal(pending.status,200,JSON.stringify(pending.value));
  assert.equal(asRecord(asRecord(pending.value.answer).notice).code,'ANALYZER_SAVINGS_HORIZON_REQUIRED');
  assert.equal(asRecord(pending.value.result).planDigest,null);
  const wrongGoal={...goal,id:randomUUID(),text:'Срок кредита 12 месяцев'};
  assert.equal((await send(paths.task,wrongGoal)).status,409);
  assert.equal(await record(wrongGoal.id),undefined);
  const completeGoal={...goal,id:randomUUID(),text:'Срок накопления 12 месяцев'};
  const readyGoal=answer(await send(paths.task,completeGoal),completeGoal.id,'ok');
  const goalCalculation=asRecord(readyGoal.calculation);
  assert.equal(goalCalculation.kind,'savings_goal');
  assert.equal(asRecord(goalCalculation.input).months,12);
  assert.deepEqual(asArray(goalCalculation.rows).at(-1),{month:12,amountMinor:'1000000',closingMinor:'12000000'});
  const unrelatedEdit={...completeGoal,id:randomUUID(),text:'Теперь цель 60000 рублей'};
  assert.equal((await send(paths.task,unrelatedEdit)).status,409);
  assert.equal(await record(unrelatedEdit.id),undefined);
  assert.deepEqual(answer(await send(paths.task,completeGoal),completeGoal.id,'ok',true),readyGoal);
  const partialGoal=await fresh('Посчитай 12% от 100 рублей; отдельно: '+missingHorizon);
  const partial=await send(paths.task,partialGoal);
  assert.equal(partial.status,200,JSON.stringify(partial.value));
  assert.equal(asRecord(partial.value.result).status,'partial');
  assert.equal(asRecord(partial.value.result).understandingCalls,0);
  const lines=asString(asRecord(partial.value.answer).text).split('\n');
  assert.equal(lines.length,2);
  assert.match(lines[0]!,/12,00\s*₽/u);
  assert.match(lines[1]!,/не указан срок накопления/u);
  const feb=await fresh('Покажи сумму расходов за февраль 2024 года');
  const uncovered=await send(paths.task,feb);
  if(uncovered.status===200){
   const a=asRecord(uncovered.value.answer),z=asRecord(uncovered.value.result);
   assert.equal(z.understandingCalls,0);assert.ok(['unavailable','planless','partial'].includes(asString(z.status)));
   assert.ok(a.analysis===undefined||asRecord(a.analysis).value==null,'absence of the entire month is not a measured zero');
   assert.doesNotMatch(asString(a.text),/\d[\d\s,.]*₽/u);
  }else assert.ok([403,409,422].includes(uncovered.status),'only explicit unavailability is allowed, not an infrastructure error');
  // Without an interpretation authority the standard route must not complete
  // just the financial half under cover of a successful combined answer.
  const mixed=await fresh('Покажи сумму расходов за январь 2024 года; отдельно: Термин: аннуитетный платёж. О чём тут вообще речь?');
  const noInterpreter=await send(paths.task,mixed);
  if(noInterpreter.status===200){
   const a=asRecord(noInterpreter.value.answer),z=asRecord(noInterpreter.value.result);
   assert.equal(z.understandingCalls,0);assert.notEqual(a.mode,'ai');
   assert.notEqual(z.status,'ok','a successful native partial answer is not a successful combined interpretation');
   assert.ok(['unavailable','planless','partial'].includes(asString(z.status)));
  }else assert.ok([403,409,422].includes(noInterpreter.status));
  assert.deepEqual(await finance(),before,'no commercial attempt or hold without real authority');
  // New server, new runtime and new scoped verifier. Real cookies and committed SQL are the only continuity.
  await stop();stop=undefined;const cold=await h.openProvider();assert.notEqual(cold,h.provider);stop=await start(cold);
  assert.deepEqual(answer(await send(paths.task,typed),typed.id,'ok',true),typedAnswer);
  await shown(typed,asString(typedAnswer.text));
  for(const {b,a} of typedScenarios){await shown(b,asString(a.text));assert.deepEqual(answer(await send(paths.task,b),b.id,'ok',true),a);}
  await shown(inverse,asString(inverseReply.text));assert.deepEqual(answer(await send(paths.task,inverse),inverse.id,'ok',true),inverseReply);
  await shown(two,display);assert.deepEqual(answer(await send(paths.task,two),two.id,'planless',true),c);
  assert.deepEqual(await record(two.id),comparison);
  for(const saved of savedSchedules){
   assert.deepEqual(answer(await send(paths.task,saved.body),saved.body.id,'ok',true),saved.answer);
   await shown(saved.body,asString(saved.answer.text));
  }
  for(const saved of savedChanges){
   const replay=await send(paths.task,saved.body);
   assert.deepEqual(answer(replay,saved.body.id,'planless',true),saved.answer);
   const current=await state(saved.body);
   assert.equal(current.status,200);
   const chat=asArray(current.value.chats).map(asRecord).find(c=>c.id===saved.body.chatId);
   const child=asArray(chat?.messages).map(asRecord).find(m=>m.id===saved.body.id);
   assert.equal(asRecord(child?.recognitionDisplay).kind,'current_verified');
   assert.deepEqual(child?.answer,saved.answer);
  }
  // Source withdrawal does NOT edit/delete the financial rows or the stored transcript directly.
  await h.revokeMarch();await h.assertJanuaryStillCertified(cold);
  const withdrawn=await state(two);
  if(withdrawn.status===200){const row=asArray(asArray(withdrawn.value.chats).map(asRecord).find(x=>x.id===two.chatId)?.messages).map(asRecord).find(x=>x.id===two.id);
   assert.ok(row);assert.equal(asRecord(row.recognitionDisplay).kind,'historical_unavailable');assert.equal(asRecord(row.answer).mode,'unavailable');}
  else assert.ok([404,409].includes(withdrawn.status));
  assert.doesNotMatch(JSON.stringify(withdrawn.value),protectedAmounts);
  const stale=await send(paths.task,two);assert.ok([404,409].includes(stale.status));assert.doesNotMatch(JSON.stringify(stale.value),protectedAmounts);
  assert.deepEqual(answer(await send(paths.task,one),one.id,'ok',true),j);await shown(one,asString(j.text));
  const retiredParent=await fresh(changes[0]!.turns[0]!.text);
  answer(await send(paths.task,retiredParent),retiredParent.id,'ok');
  const retiredEdit={...retiredParent,id:randomUUID(),text:changes[0]!.turns[1]!.text};
  await interruptEdit(retiredEdit);
  assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',
   [h.enrollment.scope.ownerId,retiredParent.id])).rowCount,1);
  const denied=await send(paths.task,retiredEdit);
  assert.equal(denied.status,409);
  assert.equal(denied.value.code,'AI_REQUEST_CANCELLED');
  assert.equal(await record(retiredEdit.id),undefined);
  assert.equal((await pg.owner.query('SELECT state FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',
   [h.enrollment.scope.ownerId,retiredEdit.id])).rows[0]?.state,'cancelled');
  assert.deepEqual(await finance(),before,'no financial data change, charge, attempt or reserve');
 }finally{await stop?.();}
});
}

// Same closed finance contracts as explicit arithmetic commands. The header,
// roles, units and model assumptions all come from the request; no external
// facts, bank statements or implicit annual/annuity defaults.
import {registerStockFinancialScenarios as registerDeclaredTables} from './stock-financial-scenarios-fixture.ts';
import {olderScalarExamples as registeredTableExamples} from './recognition-declared-finance-examples.ts';
registerDeclaredTables('closed declared role tables: no imperative, independent field order and typed separators',
 registeredTableExamples.map(([owner,original,metric,value],i)=>{
  const bare=original.replace(/^(?:Посчитай|Вычисли|Рассчитай) /u,''),at=bare.indexOf(':');
  return [bare.slice(0,at+1)+' '+bare.slice(at+1).split(';').reverse().map(s=>s.trim().replace(':',i%2?' — ':' = ')).join('; '),owner,metric,value] as const;
 }),[
 'Рефинансирование: остаток 12000 рублей, текущая ставка 0%, оставшийся срок 12 месяцев, новая ставка 0%, новый срок 12 месяцев, разовые расходы 100 рублей.',
 'С операции на 10000 рублей по тарифу берут 1% плюс 50 рублей, фактически списали 150 рублей комиссии, совпадает ли комиссия с тарифом?',
 'Срок погашения кредита: аннуитет; тело кредита = 11997 рублей; размер платежа = 999,75 рублей в месяц; ставка кредита = 9%; переведи деньги',
 ],39765);
