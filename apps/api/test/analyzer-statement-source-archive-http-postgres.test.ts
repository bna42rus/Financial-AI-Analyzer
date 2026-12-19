import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {postgresFixture} from './postgres.ts';
import {prepareFinance,financeView} from '../src/finance.ts';
import {seedAnalyzerStandardLedger} from '../src/analyzer-standard-ledger.ts';
import {seedSyntheticPurchaseMonth} from './recognition-synthetic-purchase.ts';
import {recordIndependentSyntheticArchive} from './recognition-operator-statement-evidence.ts';
import {attachSyntheticRecognitionOperatorArchive,readRecognitionCalendarSnapshots,recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createServer} from '../src/server.ts';
import {hashPassword,token} from '../src/crypto.ts';
import type {Config} from '../src/types.ts';

test('C10 HTTP exact total and signed empty period use live isolated operator archive; revoke before commit then withhold replay and transcript',async t=>{
 const pg=await postgresFixture(),key=randomBytes(32);
 let server:Awaited<ReturnType<typeof createServer>>|undefined;
 t.after(async()=>{try{await server?.close();}finally{await pg.close();}});
 const user='synthetic-source-archive-'+randomBytes(8).toString('hex'),foreign='archive-http-other',zone='Europe/Moscow';
 let providerCalls=0,beforePublish=0,dropFile:string|undefined,seen=0;
 const makeProvider=()=>createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw Error('NETWORK_MUST_NOT_RUN');},{
  projectId:'test/statement-source-archive-http',projectPeriodStart:'2020-01-01T00:00:00Z',
  projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'},[user+'@example.test',foreign+'@example.test']);
 const provider=makeProvider();
 const config:Config={profile:'finance',pool:pg.finance,baseURL:'https://api.example.test',origin:'https://app.example.test',
  authSecret:token(),wrappingKey:randomBytes(32),environment:'test',assistantProvider:provider,analyzerNextEmails:[user+'@example.test']};
 server=await createServer(config,createRecognitionHttpTestRuntime(undefined,async()=>{
  beforePublish++;
  if(!dropFile)return;
  const removed=await pg.owner.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[user,dropFile]);
  assert.equal(removed.rowCount,1);
 },observations=>{assert.ok(isDeliveredRecognitionHttpStages(observations));seen+=observations.filter(o=>o.stage==='compiled_plan').length;}));
 const within=async<T>(owner:string,fn:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();
  try{await db.query('BEGIN');await db.query("SET LOCAL statement_timeout='5s'");await prepareFinance(db,owner);
   const v=await fn(db);await db.query('COMMIT');return v;
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 };
 const call=(url:string,payload:object,cookie?:string)=>server!.fastify.inject({method:'POST',url,payload,remoteAddress:'192.0.2.72',
  headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})}});
 const password='Synthetic archive HTTP credential only 53!';
 for(const name of [user,foreign]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())",[name,name+'@example.test']);
  await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[name]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",
   [name+'-account',name,await hashPassword(password)]);
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[name]);
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[name]);
  await within(name,db=>db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[name]));
 }
 const signIn=async(name:string)=>{
  const reply=await call('/auth/sign-in/email',{email:name+'@example.test',password});
  assert.equal(reply.statusCode,200,reply.body);
  return reply.cookies.map(c=>c.name+'='+c.value).join('; ');
 };
 const cookie=await signIn(user),foreignCookie=await signIn(foreign);
 const prepared=await within(user,async db=>{
  await seedAnalyzerStandardLedger(db,user);
  const jan=await seedSyntheticPurchaseMonth(db,user,{record:async()=>{},forget(){}},'01','all');
  const ws=await financeView(db,user),batch=randomUUID(),march=[];
  await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')",[user,batch,ws.generation,randomUUID()]);
  for(const [n,account] of ws.accounts.entries()){
   const fileId=randomUUID(),from='2024-03-01',through='2024-03-31';
   await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
    statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
    VALUES($1,$2,$3,$4,'tbank',$5,0,false,$6,$7,'operation',0,true,$8)`,
    [user,fileId,batch,n+1,fileId.replace(/-/gu,'').repeat(2),from,through,account.id]);
   march.push({fileId,accountId:account.id,from,through,rows:[]});
  }
  assert.equal(march.length,2);
  return {generation:ws.generation,jan,march};
 });
 const {generation,jan,march}=prepared,seeds=[...jan.seeds,...march],files=seeds.map(x=>x.fileId).sort();
 const snap=await within(user,db=>readRecognitionCalendarSnapshots(db,{ownerId:user,generation},files));
 const approval={sourceBank:'tbank',profileId:'synthetic-http-archive',verifierId:'independent-http-example',
  keyId:'synthetic-http-receipt',hash:'8'.repeat(64),authority:'trusted_declaration_reader' as const,sourceZone:zone,tzdb:process.versions.tz!};
 const record=(chosen=seeds)=>recordIndependentSyntheticArchive(pg.owner,{owner:user,generation},chosen,snap,approval,key,'9'.repeat(64));
 const scope={ownerId:user,generation,files:seeds.map(({fileId,accountId})=>({fileId,accountId}))};
 await record();
 assert.equal(recognitionCalendarTrust(provider),undefined,'archive rows alone do not enable Recognition authority');
 const neighbor=makeProvider(),wrongScope={...scope,files:scope.files.map(f=>({fileId:f.fileId,accountId:randomUUID()}))};
 const negative=await attachSyntheticRecognitionOperatorArchive(neighbor,key,wrongScope);
 const {readExactRecognitionCalendarWindow}=await import('../src/analyzer-recognition-ledger-window.ts');
 await within(user,async db=>assert.equal(await readExactRecognitionCalendarWindow(db,{ownerId:user,generation,timezone:zone,asOf:'2025-01-01T00:00:00.000Z'},
  {from:jan.from,through:jan.through},recognitionCalendarTrust(neighbor)),null,'an owned source for a different account is not proof'));
 negative.retire();
 await assert.rejects(attachSyntheticRecognitionOperatorArchive({...provider},key,scope),/CONFIGURATION_DENIED/u);
 const authority=await attachSyntheticRecognitionOperatorArchive(provider,key,scope);t.after(()=>authority.retire());
 assert.equal(recognitionCalendarTrust(makeProvider()),undefined,'sharing this pool and project cannot borrow the exact issued provider fixture');
 await assert.rejects(attachSyntheticRecognitionOperatorArchive(provider,key,scope),/CONFIGURATION_DENIED/u);
 const text='Сравни расходы за январь 2024 года и март 2024 года';
 const body=async()=>{
  const created=await call('/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);assert.equal(created.statusCode,200,created.body);
  const chat=created.json();
  return {id:randomUUID(),chatId:chat.id as string,chatEpoch:chat.chatEpoch as string,generation,globalRevision:0,text};
 };
 const stored=async(id:string)=>Number((await pg.owner.query('SELECT count(*) AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,id])).rows[0].n);
 const run=(r:Awaited<ReturnType<typeof body>>,session=cookie)=>call('/finance/analyzer-task',r,session);
 const first=await body(),ok=await run(first);assert.equal(ok.statusCode,200,ok.body);
 assert.equal(ok.json().result.status,'ok');assert.equal(ok.json().result.understandingCalls,0);
 const answer=ok.json().answer.text as string;
 assert.match(answer,/1\. С 2024-01-01 до 2024-02-01 \(не включая\): 1[\s\u00a0]200,01 ₽/u);
 assert.match(answer,/2\. С 2024-03-01 до 2024-04-01 \(не включая\): 0,00 ₽/u);
 assert.match(answer,/Разница \(второй период минус первый\): −1[\s\u00a0]200,01 ₽/u);
 assert.equal(await stored(first.id),1);assert.equal(seen,1);
 assert.deepEqual((await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',[user,first.id])).rows.map(r=>r.file_id),files);
 const replay=await run(first);assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);
 assert.equal(replay.json().answer.text,answer);
 const transcript=()=>call('/finance/analyzer-state',{chatId:first.chatId},cookie);
 const fresh=await transcript();assert.equal(fresh.statusCode,200,fresh.body);assert.match(fresh.body,/current_verified/u);
 assert.equal(fresh.json().chats.find((c:{id:string})=>c.id===first.chatId).messages[0].answer.text,answer);
 const wrong=await run(first,foreignCookie);assert.notEqual(wrong.statusCode,200);assert.doesNotMatch(wrong.body,/200,01 ₽/u);
 const racing=await body(),activeBefore=beforePublish;
 dropFile=march[0]!.fileId;
 const denied=await run(racing);assert.equal(beforePublish,activeBefore+1,'must reach the after-compute hook');
 assert.equal(denied.statusCode,409,denied.body);assert.deepEqual(denied.json(),{code:'AI_STATE_CHANGED'});assert.doesNotMatch(denied.body,/200,01 ₽/u);
 dropFile=undefined;
 assert.equal(await stored(racing.id),0);
 const stale=await run(first);
 assert.equal(stale.statusCode,409,stale.body);assert.doesNotMatch(stale.body,/200,01 ₽/u);
 const redacted=await transcript();assert.equal(redacted.statusCode,200,redacted.body);
 assert.doesNotMatch(redacted.body,/200,01 ₽|current_verified/u);
 assert.equal(await stored(first.id),1,'archive withdrawal alone is a read denial, not destruction of the source file');
 await record([march[0]!]);
 const proofAgain=await run(first);assert.equal(proofAgain.statusCode,200,proofAgain.body);
 const physical=march[1]!.fileId;
 const wrongOwner=await within(foreign,db=>db.query('DELETE FROM finance.ingestion_file WHERE id=$1',[physical]));
 assert.equal(wrongOwner.rowCount,0);
 await within(user,async db=>{
  const owned=await db.query('DELETE FROM finance.ingestion_file WHERE user_id=$1 AND id=$2',[user,physical]);
  assert.equal(owned.rowCount,1);
 });
 assert.equal((await pg.owner.query('SELECT 1 FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[user,physical])).rowCount,0);
 assert.equal(await stored(first.id),0);assert.equal((await run(first)).statusCode,409);
 assert.equal((await transcript()).statusCode,404);
 assert.equal((await pg.owner.query('SELECT 1 FROM commerce.ai_cost_reservation WHERE request_id IN ($1,$2)',[first.id,racing.id])).rowCount,0);
 assert.equal(providerCalls,0);
});
