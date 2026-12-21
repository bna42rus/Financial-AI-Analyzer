import assert from 'node:assert/strict';
import {isDeepStrictEqual as same} from 'node:util';
import {randomUUID} from 'node:crypto';
import {request} from 'node:http';
import {test} from 'node:test';
import {createServer} from '../src/server.ts';
import {recognitionProtectedCategoryComparisonView,recognitionUnifiedProtectedComparisonProfile} from '../src/analyzer-recognition-read-contract.ts';
import {protectedLedgerViewPlaceholder} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {readExactRecognitionCalendarWindow,recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {operationsDataset} from '../src/operations.ts';
import {calculateAnalyzerQuery} from '../src/analyzer.ts';
import {withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {launchExactUnifiedArchiveDiagnostic} from './recognition-exact-unified-archive-listener.ts';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';

const localhost='127.0.0.1';
const task='/finance/analyzer-task',state='/finance/analyzer-state';
const safeReply=Object.freeze({code:'EXACT_UNIFIED_ARCHIVE_UNAVAILABLE'});
const safeState=Object.freeze({status:'unavailable',text:'Сохранённый расчёт недоступен.'});
const pinnedHash=/^[a-f0-9]{64}$/u;
const dates=[{from:'2024-01-01',through:'2024-01-31'},{from:'2024-03-01',through:'2024-03-31'}];
const norm=(s:string)=>s.replace(/\s+/gu,' ').trim();
const noMoney=/[0-9]\s*₽|Чистые расходы по категориям по двум сверенным периодам|current_verified/u;

// Genuine localhost network I/O; no Fastify inject, no HTTP mocks, no
// direct request of the issuer, no forwarding or alternate endpoint.
function tcpCall(baseURL:string,origin:string,path:string,body:object,cookie?:string){
 const dest=new URL(baseURL),port=Number(dest.port),payload=JSON.stringify(body);
 assert.equal(dest.origin,baseURL);assert.equal(dest.hostname,localhost);assert.equal(dest.protocol,'http:');
 assert.ok(port>1023&&port<65536);
 return new Promise<{status:number;value:any;cache:string|undefined}>((ok,bad)=>{
  const req=request({host:localhost,port,path,method:'POST',agent:false,timeout:14000,headers:{origin,'content-type':'application/json',
   'content-length':Buffer.byteLength(payload),...(cookie?{cookie}:{})}},reply=>{
   if(reply.socket.remoteAddress!==localhost||reply.socket.remotePort!==port)return req.destroy(Error('WRONG_SYNTHETIC_LISTENER_PEER'));
   const chunks:Buffer[]=[];let n=0;
   reply.on('data',(b:Buffer)=>{n+=b.length;if(n>1_048_576)req.destroy(Error('ARCHIVE_LOCAL_RESPONSE_LIMIT'));else chunks.push(b);});
   reply.once('error',bad);reply.once('end',()=>{try{ok({status:reply.statusCode??0,value:JSON.parse(Buffer.concat(chunks).toString('utf8')),cache:reply.headers['cache-control']});}
    catch{bad(Error('ARCHIVE_LOCAL_RESPONSE_INVALID'));}});
  });
  req.once('error',bad);req.once('timeout',()=>req.destroy(Error('ARCHIVE_LOCAL_TCP_TIMEOUT')));req.end(payload);
 });
}
const refuse=(r:Awaited<ReturnType<typeof tcpCall>>,status:number,body:object)=>{
 assert.equal(r.status,status);assert.equal(r.cache,'no-store');assert.deepEqual(r.value,body);assert.doesNotMatch(JSON.stringify(r.value),noMoney);
};

/** Deliberately independent of the renderer's calculation/formatter. Values
 * are the integer sums and differences of four authored synthetic lines.
 * The existing shared percentage contract truncates at two decimals; it
 * does not round to nearest or invent a percentage when the base is absent. */
function independentDisplay(text:string,labels:Readonly<{transport:string;food:string}>){
 const lines=text.split('\n').map(norm);
 const perCategory=[
  labels.transport+': 110,01 ₽ → 310,05 ₽; изменение +200,04 ₽; +181,83 %.',
  labels.food+': 239,99 ₽ → 89,95 ₽; изменение −150,04 ₽; −62,51 %.',
 ];
 assert.equal(lines.length,5);
 assert.equal(lines[0],'Чистые расходы по категориям по двум сверенным периодам.');
 assert.equal(lines[1],'Базовый период: 2024-01-01 – 2024-01-31. Сравниваемый период: 2024-03-01 – 2024-03-31.');
 assert.equal(lines[2],'Итого: 350,00 ₽ → 400,00 ₽; изменение +50,00 ₽; +14,28 %.');
 assert.deepEqual(lines.slice(3).sort(),perCategory.sort());
}

test('exact archive-only TCP launcher serves current signed /3, then cold source loss and stock refuse without a model',async t=>{
 const fixture=await setupExactUnifiedArchiveTwoMonthFixture(t),{pg,config,enrollment,anchorFiles,expectedEntrySha256,ownerCookie,foreignCookie,oracle}=fixture;
 const {ownerId,sessionId,chatId,requestId,generation}=enrollment.scope;
 const opening=fixture.tasks.find(x=>x.body.id===requestId);assert.ok(opening);assert.equal(fixture.tasks.length,1);
 assert.equal(opening.mode,recognitionProtectedCategoryComparisonView);
 const body=opening.body;assert.equal(body.chatId,chatId);assert.equal(body.text,enrollment.scope.checkedOriginal);
 assert.notEqual(ownerCookie,foreignCookie);assert.equal(pg.finance,config.pool);
 const names={transport:'Транспорт',food:'Еда вне дома'};
 assert.deepEqual(oracle.rows.map(x=>x.name),[names.transport,names.food]);
 const allFiles=[oracle.januaryFileId,oracle.marchFileId].sort();
 const allTx=[...oracle.januaryTransactionIds,...oracle.marchTransactionIds].sort();
 assert.equal(new Set(allTx).size,4);assert.deepEqual([...anchorFiles].sort(),allFiles);
 assert.equal(enrollment.scope.statementDependencyDigest,recognitionDigest(allFiles));
 const call=(path:string,data:object,cookie=ownerCookie,origin=config.origin)=>tcpCall(config.baseURL,origin,path,data,cookie);
 const selected={chatId};
 const outside={...body,id:randomUUID(),text:'Сравни расходы по счетам «Учебный основной» и «Учебный резерв» за январь 2024 года. Покажи разницу в рублях.'};
 const unsupported={...body,id:randomUUID(),text:'Сравни расходы по категориям за январь и за март.'};
 const modelOnly={...body,id:randomUUID(),text:'Термин: аннуитетный платёж. О чём тут вообще речь?'};
 // Trusted local registration explicitly tries a native mark; C04 still
 // decides. The client cannot provide this mark or choose another route.
 const tasks=[opening,...[outside,unsupported,modelOnly].map(body=>({body,mode:'native' as const}))];
 const arbitrary={...body,id:randomUUID()};
 const wrongEpoch={...body,chatEpoch:randomUUID()},wrongText={...body,text:body.text.replace('январь','апрель')};
 assert.notEqual(wrongText.text,body.text);
 const row=async()=>((await pg.owner.query(`SELECT q.state,q.expected,q.request,q.reply,a.receipt,m.answer,c.conversation,
   (SELECT array_agg(d.transaction_id::text ORDER BY d.transaction_id) FROM finance.analyzer_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS operations,
   (SELECT array_agg(d.file_id::text ORDER BY d.file_id) FROM finance.analyzer_statement_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS files
   FROM finance.analyzer_task_request q JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(q.user_id,q.id)
   JOIN finance.analyzer_message m ON (m.user_id,m.id)=(q.user_id,q.id)
   JOIN finance.assistant_conversation c ON (c.user_id,c.chat_id,c.chat_epoch,c.generation)=(q.user_id,q.chat_id,q.chat_epoch,q.generation)
   WHERE q.user_id=$1 AND q.id=$2`,[ownerId,requestId])).rows[0]);
 const finance=async()=>((await pg.owner.query(`SELECT (SELECT array_agg(to_jsonb(t) ORDER BY t.id) FROM finance.transaction t WHERE t.user_id=$1) AS operations,
   (SELECT array_agg(to_jsonb(f) ORDER BY f.id) FROM finance.ingestion_file f WHERE f.user_id=$1) AS files,
   (SELECT array_agg(to_jsonb(k) ORDER BY k.id) FROM finance.account k WHERE k.user_id=$1) AS accounts,
   (SELECT generation::text||':'||revision::text FROM finance.workspace w WHERE w.user_id=$1) AS workspace`,[ownerId])).rows[0]);
 const noExtras=async()=>{
  for(const name of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
   assert.equal((await pg.owner.query('SELECT 1 FROM '+name+' LIMIT 1')).rowCount,0,'native phases did not open commerce');
  const blocked=[outside.id,unsupported.id,modelOnly.id,arbitrary.id];
  for(const [name,column] of [['finance.analyzer_task_request','id'],['finance.analyzer_message','id'],['finance.assistant_run','request_id']])
   assert.equal((await pg.owner.query(`SELECT 1 FROM ${name} WHERE user_id=$1 AND ${column}=ANY($2::uuid[])`,[ownerId,blocked])).rowCount,0,'rejected control never claimed or committed');
 };
 const journalScope=async()=>((await pg.owner.query('SELECT file_id FROM finance.statement_source_attestation WHERE user_id=$1 ORDER BY file_id',[ownerId])).rows.map(r=>r.file_id));
 const start=(provider=fixture.provider,e=enrollment,list:unknown=tasks,expectedHash=expectedEntrySha256)=>launchExactUnifiedArchiveDiagnostic(config,provider,e,list,anchorFiles,expectedHash);
 const originalFinance=await finance();
 const operandTxs=[oracle.januaryTransactionIds,oracle.marchTransactionIds] as const;
 // Observe native chronological dependency ordering independently, then
 // require the durable roots to bind the same complete canonical ID sets.
 const dateOrderMatchesCanonical=await withinSyntheticCreditActor(pg,ownerId,async db=>{
  const data=await operationsDataset(db,ownerId),flags:boolean[]=[];
  const now=(await db.query('SELECT clock_timestamp() AS n')).rows[0].n as Date;
  for(const [index,range] of dates.entries()){
   const exact=await readExactRecognitionCalendarWindow(db,{ownerId,generation,timezone:'Europe/Moscow',asOf:now.toISOString()},range,recognitionCalendarTrust(fixture.provider));
   assert.deepEqual(exact?.manifest.fileIds,[index===0?oracle.januaryFileId:oracle.marchFileId]);
   const native=await calculateAnalyzerQuery(db,ownerId,{name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter:range},
    now,{mode:'deterministic',periodFromQuestion:true,followUp:false,timezone:'Europe/Moscow'},data);
   const sorted=[...operandTxs[index]!].sort();assert.deepEqual([...native.dependencyIds].sort(),sorted);
   flags.push(same(native.dependencyIds,sorted));
  }
  return flags;
 });
 assert.deepEqual(await journalScope(),allFiles);
 let listener:Awaited<ReturnType<typeof start>>|undefined,stock:Awaited<ReturnType<typeof createServer>>|undefined;
 try{
  await assert.rejects(start(fixture.provider,fixture.newEnrollment(),[opening,{body:outside,mode:'expense_entity_period_comparison'}]),/EXACT_UNIFIED_ARCHIVE_LISTENER_DENIED/u);
  await assert.rejects(start(fixture.provider,fixture.newEnrollment(),tasks,'0'.repeat(64)),/EXACT_UNIFIED_ARCHIVE_LISTENER_DENIED/u);
  listener=await start();assert.equal(listener.address,config.baseURL);
  refuse(await call(state,selected),409,safeState); // Enrolled but not yet signed/active.
  refuse(await call(task,body,foreignCookie),401,safeReply);
  refuse(await call(task,body,''),401,safeReply);
  refuse(await call(task,{...body,mode:'native'}),404,safeReply);
  refuse(await call(task,wrongEpoch),404,safeReply);
  refuse(await call(task,wrongText),404,safeReply);
  refuse(await call(task,arbitrary),404,safeReply);
  for(const rejected of [outside,unsupported,modelOnly])refuse(await call(task,rejected),409,safeReply);
  assert.equal(await row(),undefined);
  const result=await call(task,body);assert.equal(result.status,200);assert.equal(result.cache,'no-store');
  const answer=result.value.answer;assert.equal(result.value.id,requestId);
  assert.equal(result.value.result.status,'planless');assert.equal(result.value.result.planDigest,null);
  assert.equal(result.value.result.replayed,false);assert.equal(result.value.result.understandingCalls,0);
  assert.equal(answer.mode,'deterministic');assert.equal(typeof answer.text,'string');
  for(const k of ['analysis','categoryGroups','categoryComparison','query','report','tool','proposal','widget'])assert.equal(answer[k],undefined);
  independentDisplay(answer.text,names);
  const stored=await row();assert.ok(stored);assert.equal(stored.state,'completed');
  assert.equal(stored.expected.protectedLedgerView,recognitionProtectedCategoryComparisonView);
  assert.equal(stored.expected.protectedComparisonProfile,recognitionUnifiedProtectedComparisonProfile);
  assert.equal(stored.conversation.head,requestId);assert.match(stored.conversation.mac,pinnedHash);
  assert.equal(stored.receipt.conversation.publication.mac,stored.conversation.mac);
  assert.deepEqual(stored.receipt.calls,[]);assert.equal(stored.reply.answer.text,protectedLedgerViewPlaceholder);assert.equal(stored.answer.text,protectedLedgerViewPlaceholder);
  assert.deepEqual(stored.operations,allTx);assert.deepEqual(stored.files,allFiles);
  assert.equal(stored.receipt.result.staged.execution,null);
  const out=stored.receipt.result.staged.outcomes;assert.equal(out.length,1);
  const marker=out[0].output;assert.equal(marker.version,'cashneuro-recognition-protected-ledger-view/3');assert.equal(marker.parent,null);
  assert.equal(marker.view,recognitionProtectedCategoryComparisonView);assert.equal(marker.frame.requestId,requestId);
  const roots=marker.categoryComparison.roots;
  assert.deepEqual(roots.map((x:{window:unknown})=>x.window),dates);
  assert.deepEqual(roots.map((x:{statementFilesDigest:string})=>x.statementFilesDigest),[oracle.januaryFileId,oracle.marchFileId].map(id=>recognitionDigest([id])));
  assert.deepEqual(roots.map((x:{transactionsDigest:string})=>x.transactionsDigest),operandTxs.map(ids=>recognitionDigest([...ids].sort())));
  assert.notEqual(roots[0].manifestDigest,roots[1].manifestDigest);
  for(const id of [ownerId,sessionId,chatId,requestId,generation,...allFiles,...allTx,stored.conversation.mac])assert.ok(!answer.text.includes(id));
  const visible={status:'current_verified',text:answer.text};
  const proveVisible=async()=>{const r=await call(state,selected);assert.equal(r.status,200);assert.equal(r.cache,'no-store');assert.deepEqual(r.value,visible);};
  await proveVisible();
  refuse(await call(state,selected,foreignCookie),409,safeState);
  refuse(await call(state,{chatId:randomUUID()}),409,safeState);
  refuse(await call(state,{...selected,requestId}),409,safeState);
  refuse(await call(state,selected,ownerCookie,'http://127.0.0.1:39111'),404,safeReply);
  // New Fastify listener, new identity-issued provider and SQL verifier, new
  // state enrollment. Same actual authenticated cookie and unchanged DB.
  await listener.close();listener=undefined;
  await assert.rejects(call(state,selected),/ECONNREFUSED/u);
  const cold=await fixture.openProvider();assert.notEqual(cold,fixture.provider);
  await assert.rejects(start(cold,enrollment),/EXACT_UNIFIED_ARCHIVE_LISTENER_DENIED/u);
  listener=await start(cold,fixture.newEnrollment());assert.equal(listener.address,config.baseURL);
  await proveVisible();
  const reread=await call(task,body);assert.equal(reread.status,200);
  assert.equal(reread.value.result.replayed,true);assert.equal(reread.value.result.understandingCalls,0);
  assert.deepEqual(reread.value.answer,answer);assert.deepEqual(await row(),stored);
  // Delete only the real March source attestation. Do not edit or recreate
  // data/receipt/state, and do not replace the missing period with a zero.
  await fixture.revokeMarch();
  assert.deepEqual(await journalScope(),[oracle.januaryFileId]);
  await fixture.assertJanuaryStillCertified(cold);
  refuse(await call(task,body),409,safeReply);
  refuse(await call(state,selected),409,safeState);
  assert.deepEqual(await row(),stored);
  await listener.close();listener=undefined;
  await assert.rejects(call(state,selected),/ECONNREFUSED/u);
  await assert.rejects(start(await fixture.openProvider(),fixture.newEnrollment()),/EXACT_UNIFIED_ARCHIVE_LISTENER_DENIED/u);
  // Ordinary startup is separate and default-off. Even with the same valid
  // cookie, it cannot reopen the isolated signed text/amount.
  stock=await createServer(config);const address=await stock.fastify.listen({host:localhost,port:Number(new URL(config.baseURL).port)});
  assert.equal(address,config.baseURL);
  const darkTask=await call(task,body);assert.equal(darkTask.status,503);assert.doesNotMatch(JSON.stringify(darkTask.value),noMoney);
  const darkState=await call(state,selected);assert.equal(darkState.status,200);assert.doesNotMatch(JSON.stringify(darkState.value),noMoney);
  assert.deepEqual(await row(),stored);assert.deepEqual(await finance(),originalFinance);
  await noExtras();
  console.log('D62_PROTECTED_CATEGORY_PERIOD_350_TO_400_PLUS_50; COLD_SELECTED_TEXT_AND_SAME_ID; MARCH_ATTESTATION_ONLY_REVOKED; STOCK_DARK; NO_MODEL_OR_FINANCE_WRITES; NATIVE_DATE_ORDER_ALREADY_CANONICAL='+JSON.stringify(dateOrderMatchesCanonical));
 }finally{try{await listener?.close();}finally{await stock?.close();}}
});
