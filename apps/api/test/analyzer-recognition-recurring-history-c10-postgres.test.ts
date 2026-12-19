import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import type {PoolClient} from 'pg';
import {analyzerChat,analyzerState} from '../src/analyzer.ts';
import {analyzerAccess} from '../src/analyzer-access.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {prepareStandardAcceptance} from '../src/analyzer-acceptance-provision.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {prepareFinance} from '../src/finance.ts';
import {runNextRecognitionPublicationRequest,runNextRequest,runSyntheticRecurringHistoryPublication} from '../src/analyzer-next-store.ts';
import {recurringHistoryPlaceholder,recurringHistoryWithinReplayWindow,recurringHistoryRetentionMs} from '../src/analyzer-recognition-recurring-history-publication.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {HttpError} from '../src/types.ts';
import {withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {postgresFixture} from './postgres.ts';

test('recurring fixture read window expires, never treats clock reversal or invalid date as current',()=>{
 const at=1_000_000;
 assert.equal(recurringHistoryWithinReplayWindow(at,at),true);
 assert.equal(recurringHistoryWithinReplayWindow(at,at+1,1),true);
 assert.equal(recurringHistoryWithinReplayWindow(at,at+2,1),false);
 assert.equal(recurringHistoryWithinReplayWindow(at,at,recurringHistoryRetentionMs+1),false);
 assert.equal(recurringHistoryWithinReplayWindow(at,at+recurringHistoryRetentionMs),true);
 for(const t of [NaN,Infinity,at-1,at+recurringHistoryRetentionMs+1])assert.equal(recurringHistoryWithinReplayWindow(at,t),false);
});

test('direct-only synthetic recurring C10 publishes once, retains exact origins, denies stale receipt and cannot open a parent',{
 skip:!process.env.SECURITY_TEST_DATABASE_URL,
},async t=>{
 const pg=await postgresFixture();t.after(()=>pg.close());
 const owner='synthetic-recurrence-'+randomUUID(),foreign='synthetic-recurrence-'+randomUUID(),mail=(id:string)=>id+'@example.test';
 const key=randomBytes(32),archive='e5f68ef0ed1c51155596038478a75ebdefc388e131c2d54a121174f74caa964d';
 let providerCalls=0,unexpectedOrdinary=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw new Error('FORBIDDEN_PROVIDER_CALL');},
  {projectId:'test/direct-synthetic-history-c10',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'},
  [mail(owner),mail(foreign)]);
 const authorized=(id:string)=>async(db:PoolClient)=>{
  if(!await analyzerAccess(db,id,mail(id),provider))throw new HttpError(403,'FINANCE_ACCESS_REQUIRED');
 };
 const withOwner=async<T>(id:string,action:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();
  try{await db.query('BEGIN');await prepareFinance(db,id);const v=await action(db);await db.query('COMMIT');return v;}
  catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 };
 for(const id of [owner,foreign]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic recurring actor',$2,true,now(),now())",[id,mail(id)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"limit":1000,"source":"override"}')`,[id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',1000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
  await withOwner(id,db=>financeProfile(db,id,{timezone:'Europe/Moscow',followsDevice:false}));
 }
 await withOwner(owner,db=>prepareStandardAcceptance(db,owner,archive));
 // Upgrade just one known synthetic debit to a genuine imported row; the
 // matching empty file is outside the contribution set.
 const [batch,file,emptyFile,row]=Array.from({length:4},()=>randomUUID()) as [string,string,string,string];
 const tx=await pg.owner.connect();let observation:string,importedTransaction:string;
 try{
  await tx.query('BEGIN');
  const existing=(await tx.query<{id:string;transaction_id:string}>(
   "SELECT id,transaction_id FROM finance.source_observation WHERE user_id=$1 AND merchant_text='Магазин A' AND amount_minor='-240000'",[owner])).rows;
  assert.equal(existing.length,1);observation=existing[0]!.id;importedTransaction=existing[0]!.transaction_id;
  await tx.query(`INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status)
   SELECT user_id,$2,generation,key_version,$3,'{}','completed' FROM finance.workspace WHERE user_id=$1`,[owner,batch,'6'.repeat(64)]);
  for(const [index,id] of [file,emptyFile].entries())await tx.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked)
   VALUES($1,$2,$3,$4,'tbank',$5,1,false)`,[owner,id,batch,index+1,String(index+6).repeat(64)]);
  await tx.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
   VALUES($1,$2,$3,1,'imported','existing',$4,'bank_account',$5,'debit')`,[owner,row,file,observation,'6'.repeat(64)]);
  await tx.query('UPDATE finance.source_observation SET import_row_id=$3 WHERE user_id=$1 AND id=$2',[owner,observation,row]);
  await tx.query('COMMIT');
 }finally{tx.release();}
 const prompt='Покажи повторные платежи с 1 октября по 30 ноября 2026';
 const make=async(text=prompt)=>{
  const chatId=randomUUID();
  return withOwner(owner,async db=>{
   const chat=await analyzerChat(db,owner,{id:chatId,create:true});
   const workspace=await prepareFinance(db,owner);assert.ok('chatEpoch'in chat&&chat.chatEpoch);
   return {id:randomUUID(),chatId,chatEpoch:chat.chatEpoch!,generation:workspace.generation,globalRevision:0,text};
  });
 };
 const call=(b:Awaited<ReturnType<typeof make>>,fixture=b,caller=owner,before?:()=>Promise<void>,maxReplayAgeMs?:number,authorize=authorized(caller))=>
  runSyntheticRecurringHistoryPublication(pg.finance,caller,b,provider,key,authorize,{
   ownerId:owner,requestId:fixture.id,chatId:fixture.chatId,chatEpoch:fixture.chatEpoch,
   generation:fixture.generation,sourceDigest:recognitionDigest(fixture.text),
  },before,maxReplayAgeMs);
 const deny=(p:Promise<unknown>,code?:string)=>assert.rejects(p,(e:unknown)=>e instanceof HttpError&&
  (code===undefined?e.status===409:e.code===code));
 const exists=async(b:Awaited<ReturnType<typeof make>>)=>
  (await pg.owner.query(`SELECT EXISTS(SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2) AS request,
   EXISTS(SELECT 1 FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2) AS run,
   EXISTS(SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND id=$2) AS message`,[owner,b.id])).rows[0];
 const b=await make();
 await deny(call(b,b,foreign),'AI_REQUEST_CHANGED');
 await deny(call({...b,text:prompt+' Что дальше?'},b),'AI_REQUEST_CHANGED');
 await deny(call(b,b,owner,undefined,undefined,withNextPublicationSession(authorized(owner),owner,'synthetic-http-bound')),
  'AI_CHAT_PROTOCOL_CHANGED');
 assert.deepEqual(await exists(b),{request:false,run:false,message:false});
 const first=await call(b);
 assert.equal(first.result.status,'partial');assert.equal(first.result.understandingCalls,0);assert.equal(first.result.replayed,false);
 assert.match(first.answer.text,/Магазин A/u);assert.match(first.answer.text,/Полнота данных не подтверждена/u);
 assert.match(first.answer.text,/повтор не доказывает подписку, план, следующий платёж или экономию/u);
 assert.deepEqual(Object.keys(first.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
 for(const id of [batch,file,row,observation,importedTransaction])assert.equal(JSON.stringify(first).includes(id),false);
 const journal=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[owner,b.id])).rows[0].receipt;
 assert.deepEqual(journal.calls,[]);assert.ok(journal.conversation.publication.mac);
 assert.equal(journal.result.reply.answer.text,recurringHistoryPlaceholder);
 const e=journal.result.staged.execution;
 assert.equal(e.metrics.invocations,1);assert.equal(e.metrics.materializations,0);
 assert.equal(e.outputs[0].outputs[0].fact.referenceEligible,false);
 const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY id',[owner,b.id])).rows.map(x=>x.id);
 assert.equal(deps.length,e.outputs[0].outputs[0].fact.value.analysis.count);
 assert.ok(deps.includes(importedTransaction));
 assert.deepEqual((await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[owner,b.id])).rows,[{file_id:file}]);
 const ordinary=withOwner(owner,db=>analyzerState(db,owner,{chatId:b.chatId}));
 assert.equal((await ordinary).chats.find(c=>c.id===b.chatId)?.messages[0]?.answer.text,recurringHistoryPlaceholder);
 const replay=await call(b,b,owner,async()=>{throw Error('REPLAY_MUST_NOT_EXECUTE');});
 assert.deepEqual(replay.answer,first.answer);assert.deepEqual(replay.result,{...first.result,replayed:true});
 // The durable reply remains exact and signed, but replay cannot disclose
 // it after the actual terminal DB-clock window (shorten only for this check).
 await deny(call(b,b,owner,undefined,1),'AI_STATE_CHANGED');
 await deny(call(b,b,owner,undefined,recurringHistoryRetentionMs+1),'AI_CHAT_PROTOCOL_CHANGED');
 assert.deepEqual((await call(b)).answer,first.answer);
 const legacy=(body:typeof b)=>runNextRecognitionPublicationRequest(pg.finance,owner,body,provider,key,authorized(owner),{certificate:null,credentials:undefined},
  async()=>{unexpectedOrdinary++;throw Error('FORBIDDEN_FALLBACK');});
 await deny(legacy(b),'AI_CHAT_PROTOCOL_CHANGED');
 await deny(call({...b,id:randomUUID()})); // no active-parent reuse, even in this test lane.
 await deny(legacy({...b,id:randomUUID(),text:'А теперь за сентябрь?'}),'AI_CHAT_PROTOCOL_CHANGED');
 assert.equal(unexpectedOrdinary,0);

 // Incomplete window/intent is rejected before a durable claim.
 const invalid=await make('Покажи подписки и следующие платежи');
 await deny(call(invalid),'AI_STATE_CHANGED');
 assert.deepEqual(await exists(invalid),{request:false,run:false,message:false});
 // A changed origin is rejected before a durable claim even if the actor
 // and workspace revision did not move (privileged synthetic corruption).
 await pg.owner.query("UPDATE finance.source_observation SET operation_amount_minor=1,operation_currency='USD' WHERE user_id=$1 AND id=$2",[owner,observation]);
 await deny(call(b),'AI_STATE_CHANGED');
 const foreignUnit=await make();
 await deny(call(foreignUnit),'DEPENDENCY_UNAVAILABLE');
 assert.deepEqual(await exists(foreignUnit),{request:false,run:false,message:false});
 await pg.owner.query("UPDATE finance.source_observation SET operation_amount_minor=NULL,operation_currency=NULL WHERE user_id=$1 AND id=$2",[owner,observation]);
 // Metadata-only content change is below the DB erasure trigger. It
 // exercises the commit/replay origin comparison itself, not just chat loss.
 const raced=await make();
 await deny(call(raced,raced,owner,async()=>{
  await pg.owner.query('UPDATE finance.ingestion_file SET file_hmac=$3 WHERE user_id=$1 AND id=$2',[owner,file,'8'.repeat(64)]);
 }),'AI_STATE_CHANGED');
 assert.equal((await pg.owner.query('SELECT file_hmac FROM finance.ingestion_file WHERE user_id=$1 AND id=$2',[owner,file])).rows[0].file_hmac,'8'.repeat(64));
 const raceRows=await exists(raced);
 assert.equal(raceRows.message,false);
 const racedJournal=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[owner,raced.id])).rows[0]?.receipt;
 assert.equal(racedJournal?.result,undefined);assert.equal(racedJournal?.conversation,undefined);
 const currentPending=async()=>{
  const {rows}=await pg.owner.query('SELECT state,expected,execution_token,execution_until FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',
   [owner,raced.id]);
  assert.equal(rows.length,1);return rows[0];
 };
 const cleanPending=await currentPending();
 assert.equal(cleanPending.state,'pending');
 assert.equal(cleanPending.execution_token,null);assert.equal(cleanPending.execution_until,null);
 const nextBody={...raced,id:randomUUID()};
 await deny(legacy(raced),'AI_CHAT_PROTOCOL_CHANGED');
 await deny(legacy(nextBody),'AI_REQUEST_IN_PROGRESS');
 await deny(runNextRequest(pg.finance,owner,raced,provider,key,authorized(owner),async()=>{
  unexpectedOrdinary++;throw Error('FORBIDDEN_UNMARKED_FALLBACK');
 }),'AI_CHAT_PROTOCOL_CHANGED');
 assert.deepEqual(await currentPending(),cleanPending);
 const pendingShape=(await pg.owner.query(`SELECT request,input,anchor_at::text AS anchor,period_start::text AS period,created_at::text AS created
  FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2`,[owner,raced.id])).rows[0];
 const seedPending=async(expected:unknown)=>{
  // Legacy/unsupported persisted shapes are inserted only as synthetic test
  // fixtures. Never turn off the task immutability trigger to change a claim.
  const seeded=await pg.owner.connect();
  try{
   await seeded.query('BEGIN');
   await seeded.query('DELETE FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[owner,raced.id]);
   await seeded.query(`INSERT INTO finance.analyzer_task_request(user_id,id,chat_id,chat_epoch,generation,request,input,expected,anchor_at,period_start,created_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[owner,raced.id,raced.chatId,raced.chatEpoch,raced.generation,
    JSON.stringify(pendingShape.request),JSON.stringify(pendingShape.input),JSON.stringify(expected),pendingShape.anchor,pendingShape.period,pendingShape.created]);
   if(racedJournal)await seeded.query('INSERT INTO finance.assistant_run(user_id,request_id,workflow,receipt) VALUES($1,$2,$3,$4)',
    [owner,raced.id,pendingShape.request.version,JSON.stringify(racedJournal)]);
   await seeded.query('COMMIT');
  }catch(error){await seeded.query('ROLLBACK');throw error;}finally{seeded.release();}
 };
 for(const expected of [
  {...cleanPending.expected,recurringHistoryAdapter:null},
  {...cleanPending.expected,recurringHistoryAdapter:'unknown'},
  {...cleanPending.expected,sectionChainEdit:'cashneuro-recognition-section-chain-edit/1'},
  {...cleanPending.expected,depositEdit:'cashneuro-recognition-deposit-capitalization-edit/1'},
  {...cleanPending.expected,expenseCategoryAdapter:'cashneuro-recognition-expense-category-observation/1'},
  Object.fromEntries(Object.entries(cleanPending.expected).filter(([k])=>k!=='dataRevision')),
 ]){
  await seedPending(expected);
  const corrupt=await currentPending();
  await deny(legacy(raced),'AI_CHAT_PROTOCOL_CHANGED');
  await deny(legacy(nextBody),'AI_REQUEST_IN_PROGRESS');
  await deny(call(raced),'AI_CHAT_PROTOCOL_CHANGED');
  assert.deepEqual(await currentPending(),corrupt);
 }
 await seedPending(cleanPending.expected);
 await deny(call(raced),'AI_REQUEST_CANCELLED'); // Exact fixture only, no takeover.
 assert.equal((await currentPending()).state,'cancelled');
 assert.equal(unexpectedOrdinary,0);
 await deny(call(b),'AI_STATE_CHANGED');
 await pg.owner.query('UPDATE finance.ingestion_file SET file_hmac=$3 WHERE user_id=$1 AND id=$2',[owner,file,'6'.repeat(64)]);
 assert.deepEqual((await call(b)).answer,first.answer);
 await pg.owner.query('UPDATE finance.transaction SET revision=revision+1 WHERE user_id=$1 AND id=$2',[owner,importedTransaction]);
 await deny(call(b),'AI_STATE_CHANGED');
 await pg.owner.query('UPDATE finance.transaction SET revision=revision-1 WHERE user_id=$1 AND id=$2',[owner,importedTransaction]);
 const droppedHead=await pg.owner.query('DELETE FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2 RETURNING conversation',[owner,b.chatId]);
 await deny(call(b),'AI_STATE_CHANGED');
 await pg.owner.query('INSERT INTO finance.assistant_conversation(user_id,chat_id,chat_epoch,generation,conversation) VALUES($1,$2,$3,$4,$5)',
  [owner,b.chatId,b.chatEpoch,b.generation,JSON.stringify(droppedHead.rows[0].conversation)]);
 // The canonical message-delete trigger advances the real erasure
 // revision; the still-present signed result may not be reopened.
 const inert=randomUUID();
 await pg.owner.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) VALUES($1,$2,$3,'Synthetic audit row','{}','{}')",[owner,inert,b.chatId]);
 await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner,inert]);
 assert.equal((await pg.owner.query('SELECT erasure_revision::text AS v FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',[owner,b.chatId])).rows[0].v,'1');
 assert.equal((await exists(b)).message,true);
 await deny(call(b),'AI_STATE_CHANGED');
 // Only actual file lineage erases the view. A file without contributors
 // preserves the chat; blocking its actual source triggers canonical purge.
 for(const id of [emptyFile,file]){
  await pg.owner.query("UPDATE finance.ingestion_file SET blocked=true,error='LOCAL_READ_FAILED' WHERE user_id=$1 AND id=$2",[owner,id]);
  assert.equal((await exists(b)).message,id===emptyFile);
 }
 await deny(call(b),'AI_STATE_CHANGED');
 assert.deepEqual(await exists(b),{request:false,run:false,message:false});
 assert.equal(providerCalls,0);
 for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage']){
  assert.equal((await pg.owner.query('SELECT EXISTS(SELECT 1 FROM commerce.'+table+' WHERE user_id=$1) AS hit',[owner])).rows[0].hit,false);
 }
});
