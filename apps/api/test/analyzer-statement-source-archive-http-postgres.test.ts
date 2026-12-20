import {strict as assert} from 'node:assert';
import {fork} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import type {RecognitionColdStartInput,RecognitionColdStartOutput} from './recognition-cold-start-worker.ts';
import {test} from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createServer as createListener} from 'node:http';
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

test('C10 joins adjacent and overlapping attestations per owned account, counts shared observation once and revokes only intersecting evidence',async t=>{
 const pg=await postgresFixture(),key=randomBytes(32);
 const user='synthetic-source-archive-'+randomBytes(8).toString('hex'),foreign='archive-topology-other',zone='Europe/Moscow';
 let providerCalls=0,app:Awaited<ReturnType<typeof createServer>>|undefined;
 const listener=createListener((req,res)=>{if(!app){res.statusCode=503;res.end();return;}app.fastify.routing(req,res);});
 listener.listen(0,'127.0.0.1');await once(listener,'listening');
 t.after(async()=>{try{await new Promise<void>((ok,bad)=>listener.close(e=>e?bad(e):ok()));await app?.close();}finally{await pg.close();}});
 const address=listener.address();assert.ok(address&&typeof address==='object'&&address.address==='127.0.0.1');
 const origin='http://127.0.0.1:'+address.port,password='Synthetic archive topology credential only 53!';
 const provider=createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw Error('NETWORK_MUST_NOT_RUN');},{
  projectId:'test/statement-source-archive-http',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'},
 [user+'@example.test',foreign+'@example.test']);
 const config:Config={profile:'finance',pool:pg.finance,baseURL:origin,origin,authSecret:token(),wrappingKey:randomBytes(32),
  environment:'test',assistantProvider:provider,analyzerNextEmails:[user+'@example.test']};
 app=await createServer(config,createRecognitionHttpTestRuntime());
 const {acceptAccount,acceptObservation,editFinance,importEpoch}=await import('../src/finance.ts');
 const {readExactRecognitionCalendarWindow}=await import('../src/analyzer-recognition-ledger-window.ts');
 const within=async<T>(owner:string,fn:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();
  try{await db.query('BEGIN');await db.query("SET LOCAL statement_timeout='5s'");await prepareFinance(db,owner);
   const v=await fn(db);await db.query('COMMIT');return v;
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 };
 const post=async(path:string,data:object,cookie='')=>{
  const r=await fetch(origin+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(data)});
  return {status:r.status,headers:r.headers,body:await r.text()};
 };
 async function seed(name:string){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic statement topology',$2,true,now(),now())",[name,name+'@example.test']);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[name]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",
   [name+'-account',name,await hashPassword(password)]);
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[name]);
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[name]);
  const generation=await within(name,async db=>{
   await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[name]);
   return (await financeView(db,name)).generation;
  });
  const signed=await post('/auth/sign-in/email',{email:name+'@example.test',password});assert.equal(signed.status,200,signed.body);
  return {cookie:signed.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),generation};
 }
 const {cookie,generation}=await seed(user),outsider=await seed(foreign);
 const [a,b]=[randomUUID(),randomUUID()] as const;
 const fixture=await within(user,async db=>{
  const initial=await financeView(db,user);
  for(const [id,title] of [[a,'Synthetic account A'],[b,'Synthetic account B']])
   await acceptAccount(db,user,importEpoch(initial),{id:id!,bankId:'tbank',type:'bank_account',systemName:title!});
  async function expense(accountId:string,day:string,amountMinor:string){
   const date={precision:'day' as const,date:day};
   const {transactionId}=await acceptObservation(db,user,importEpoch(initial),randomUUID(),null,{
    accountId,operationDate:date,postedDate:date,amountMinor,currency:'RUB',merchantText:'Synthetic overlap witness',
    description:'Only synthetic authored amounts',bankCategory:'Synthetic topology',bankRefHmac:null,
    versions:{parser:'synthetic-overlap',normalizer:'1',sanitizer:'1'},
   },'purchase');
   const state=await financeView(db,user);
   await editFinance(db,user,{actionId:randomUUID(),generation:state.generation,revision:state.revision,
    intent:{kind:'operation',id:transactionId,patch:{role:'expense',categoryId:null,subcategoryId:null}}});
   const observationId=(await db.query<{id:string}>('SELECT source_observation_id AS id FROM finance.transaction WHERE user_id=$1 AND id=$2',[user,transactionId])).rows[0]!.id;
   return {observationId,transactionId,amountMinor,operationDate:date,postedDate:date,accountId,currency:'RUB'};
  }
  const early=await expense(a,'2024-03-05','-10001'),late=await expense(a,'2024-03-20','-20000');
  const shared=await expense(b,'2024-03-16','-30002'),tail=await expense(b,'2024-03-25','-5003');
  const batch=randomUUID();
  await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')",
   [user,batch,generation,randomUUID()]);
  let position=0;
  async function file(accountId:string,from:string,through:string,opening:string,closing:string,debits:string,operations:readonly (typeof early)[]){
   const fileId=randomUUID();
   await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
    statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id,
    statement_totals_status,statement_opening_minor,statement_closing_minor,statement_credit_minor,statement_debit_minor)
    VALUES($1,$2,$3,$4,'tbank',$5,$6,false,$7,$8,'operation',$6,true,$9,'reconciled',$10,$11,0,$12)`,
    [user,fileId,batch,++position,fileId.replace(/-/gu,'').repeat(2),operations.length,from,through,operations.length?null:accountId,opening,closing,debits]);
   for(const [i,row] of operations.entries())await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
    VALUES($1,$2,$3,$4,'imported','existing',$5,'bank_account',repeat('d',64),'debit')`,[user,randomUUID(),fileId,i+1,row.observationId]);
   return {fileId,accountId,from,through,rows:operations.map(({operationDate,postedDate,currency,amountMinor},i)=>
    ({ordinal:i+1,accountId,operationDate,postedDate,currency,amountMinor}))};
  }
  return {early,late,shared,tail,
   aFirst:await file(a,'2024-03-01','2024-03-10','100000','89999','10001',[early]),
   aLast:await file(a,'2024-03-11','2024-03-31','89999','69999','20000',[late]),
   bFirst:await file(b,'2024-03-01','2024-03-18','200000','169998','30002',[shared]),
   bLast:await file(b,'2024-03-14','2024-03-31','200000','164995','35005',[shared,tail]),
   janA:await file(a,'2024-01-01','2024-01-31','100000','100000','0',[]),
   janB:await file(b,'2024-01-01','2024-01-31','200000','200000','0',[]),
  };
 });
 const {aFirst,aLast,bFirst,bLast,janA,janB}=fixture,seeds=[aFirst,aLast,bFirst,bLast,janA,janB];
 const pin={ownerId:user,generation,timezone:zone,asOf:'2025-01-01T00:00:00.000Z'};
 const snap=await within(user,db=>readRecognitionCalendarSnapshots(db,pin,seeds.map(x=>x.fileId)));
 const approval={sourceBank:'tbank',profileId:'synthetic-http-archive',verifierId:'independent-http-example',
  keyId:'synthetic-http-receipt',hash:'8'.repeat(64),authority:'trusted_declaration_reader' as const,sourceZone:zone,tzdb:process.versions.tz!};
 await recordIndependentSyntheticArchive(pg.owner,{owner:user,generation},seeds,snap,approval,key,'7'.repeat(64));
 assert.equal(recognitionCalendarTrust(provider),undefined,'independently authored isolated rows do not mount themselves');
 const authority=await attachSyntheticRecognitionOperatorArchive(provider,key,{ownerId:user,generation,files:seeds.map(({fileId,accountId})=>({fileId,accountId}))});
 t.after(()=>authority.retire());const trust=recognitionCalendarTrust(provider);
 const ask=async(text:string)=>{
  const created=await post('/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);assert.equal(created.status,200,created.body);
  const {id:chatId,chatEpoch}=JSON.parse(created.body);
  return {id:randomUUID(),chatId,chatEpoch,generation,globalRevision:0,text};
 };
 const run=(r:Awaited<ReturnType<typeof ask>>,session=cookie)=>post('/finance/analyzer-task',r,session);
 const stored=async(id:string)=>(await pg.owner.query(`SELECT receipt->'result'->'ledgerWindows' AS windows FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2`,[user,id])).rows[0]?.windows;
 const verifyReply=async(r:Awaited<ReturnType<typeof ask>>,status:string)=>{
  const res=await run(r);assert.equal(res.status,200,res.body);assert.match(res.headers.get('cache-control')??'',/\bno-store\b/u);
  const v=JSON.parse(res.body);assert.equal(v.result.status,status,res.body);assert.equal(v.result.understandingCalls,0);
  for(const privateId of [...seeds.flatMap(s=>[s.fileId,s.accountId]),fixture.shared.observationId,fixture.shared.transactionId])assert.ok(!res.body.includes(privateId));
  return v;
 };
 const current=async(r:Awaited<ReturnType<typeof ask>>)=>{
  const tr=await post('/finance/analyzer-state',{chatId:r.chatId},cookie);assert.equal(tr.status,200,tr.body);
  return JSON.parse(tr.body).chats.find((c:{id:string})=>c.id===r.chatId)?.messages.find((m:{id:string})=>m.id===r.id);
 };
 const dependencyIds=async(table:'analyzer_dependency'|'analyzer_statement_dependency',column:'transaction_id'|'file_id',id:string)=>
  (await pg.owner.query<{source:string}>(`SELECT ${column} AS source FROM finance.${table} WHERE user_id=$1 AND message_id=$2 ORDER BY source`,[user,id])).rows.map(d=>d.source);
 const full=await ask('Покажи сумму расходов за март 2024 года');
 const published=await verifyReply(full,'ok');assert.equal(published.answer.analysis.value,'65006');
 assert.deepEqual((await stored(full.id)).map((w:{from:string;through:string;fileIds:string[]})=>({from:w.from,through:w.through,fileIds:w.fileIds})),
  [{from:'2024-03-01',through:'2024-03-31',fileIds:[aFirst,bFirst,aLast,bLast].map(s=>s.fileId).sort()}]);
 assert.deepEqual(await dependencyIds('analyzer_statement_dependency','file_id',full.id),[aFirst,bFirst,aLast,bLast].map(s=>s.fileId).sort());
 assert.deepEqual(await dependencyIds('analyzer_dependency','transaction_id',full.id),[fixture.early,fixture.late,fixture.shared,fixture.tail].map(s=>s.transactionId).sort());
 assert.deepEqual((await current(full)).answer,published.answer);
 const replay=await verifyReply(full,'ok');assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,published.answer);
 const wrong=await run(full,outsider.cookie);assert.notEqual(wrong.status,200);assert.doesNotMatch(wrong.body,/650,06\s*₽/u);
 assert.equal(await within(foreign,db=>readExactRecognitionCalendarWindow(db,{...pin,ownerId:foreign,generation:outsider.generation},
  {from:'2024-03-01',through:'2024-03-31'},trust)),null);

 const early=await ask('Покажи сумму расходов с 1 по 2 марта 2024 года');
 const earlyAnswer=await verifyReply(early,'ok');assert.equal(earlyAnswer.answer.analysis.value,'0');
 assert.deepEqual((await stored(early.id))[0]?.fileIds,[aFirst.fileId,bFirst.fileId].sort());
 const independent=await ask('Покажи сумму расходов за январь 2024 года');
 const emptyAnswer=await verifyReply(independent,'ok');assert.equal(emptyAnswer.answer.analysis.value,'0');
 assert.deepEqual((await stored(independent.id))[0]?.fileIds,[janA.fileId,janB.fileId].sort());

 const withdrawn=await pg.owner.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[user,aLast.fileId]);
 assert.equal(withdrawn.rowCount,1);
 const stale=await run(full);assert.equal(stale.status,409,stale.body);assert.deepEqual(JSON.parse(stale.body),{code:'AI_STATE_CHANGED'});
 const former=await current(full);assert.equal(former.recognitionDisplay.kind,'historical_unavailable');assert.equal(former.answer.analysis,undefined);
 for(const [q,old] of [[early,earlyAnswer],[independent,emptyAnswer]] as const){
  const latest=await verifyReply(q,'ok');assert.equal(latest.result.replayed,true);assert.deepEqual(latest.answer,old.answer);
  assert.equal((await current(q)).recognitionDisplay.kind,'current_verified');
 }
 const observed=await verifyReply(await ask(full.text),'partial');assert.equal(observed.answer.analysis.value,'65006');
 assert.match(observed.answer.text,/не подтверждена/u);
 const uncovered=await verifyReply(await ask('Покажи сумму расходов с 12 по 13 марта 2024 года'),'unavailable');
 assert.equal(uncovered.answer.analysis,undefined);assert.doesNotMatch(uncovered.answer.text,/0,00\s*₽/u);
 const retained=(await pg.owner.query('SELECT count(*)::int AS n FROM finance.ingestion_file WHERE user_id=$1',[user])).rows[0].n;
 assert.equal(retained,seeds.length,'withdrawing proof is not deleting statements or activity');

 // Fresh selected bank scope cannot borrow another account's absent proof,
 // and the unproved account does not invalidate the requested closed subset.
 await within(user,async db=>{const w=await financeView(db,user);
  await acceptAccount(db,user,importEpoch(w),{id:randomUUID(),bankId:'sber',type:'bank_account',systemName:'Synthetic account without statements'});
 });
 const january={from:'2024-01-01',through:'2024-01-31'};
 const scopes=await within(user,async db=>({whole:await readExactRecognitionCalendarWindow(db,pin,january,trust),
  selected:await readExactRecognitionCalendarWindow(db,pin,{...january,bankId:'tbank'},trust)}));
 assert.equal(scopes.whole,null);assert.equal(scopes.selected?.assessment.knownAccounts,2);
 assert.deepEqual(scopes.selected?.manifest.fileIds,[janA.fileId,janB.fileId].sort());
 assert.equal((await pg.owner.query('SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1',[user])).rowCount,0);
 assert.equal(providerCalls,0);
});

/** Each call starts a new Node runtime, module cache, connection pool and Fastify server.
 * Do not pass an inherited config, in-memory checkpoint, or operator credentials. */
async function startColdRecognition(input:RecognitionColdStartInput){
 const path=fileURLToPath(new URL('./recognition-cold-start-worker.ts',import.meta.url));
 const child=fork(path,[],{cwd:new URL('../',import.meta.url),execArgv:['--import','tsx'],
  env:{NODE_OPTIONS:'--max-old-space-size=700'},stdio:['ignore','ignore','ignore','ipc']});
 let closed=false;
 const exit=new Promise<number|null>((resolve,reject)=>{
  child.once('error',reject);child.once('close',code=>{closed=true;resolve(code);});
 });
 void exit.catch(()=>{});
 const next=()=>new Promise<RecognitionColdStartOutput>((resolve,reject)=>{
  child.once('message',resolve);void exit.then(()=>reject(Error('Recognition recovery worker stopped before answering')),reject);
 });
 async function wait<T>(value:Promise<T>){
  const abort=new AbortController();
  try{return await Promise.race([value,delay(30_000,undefined,{ref:false,signal:abort.signal})
   .then(()=>{throw Error('Recognition recovery worker timed out');})]);}finally{abort.abort();}
 }
 async function cleanup(){
  if(!closed)child.kill('SIGTERM');
  await Promise.race([exit,delay(2500,undefined,{ref:false})]);
  if(!closed){child.kill('SIGKILL');await exit;}
 }
 try{
  const started=next();child.send(input);const ready=await wait(started);
  assert.ok(ready.kind==='ready',ready.kind==='setup_failed'?'Recognition recovery setup failed at '+ready.phase:'Unexpected recovery startup response');
  assert.equal(ready.pid,child.pid);assert.notEqual(ready.pid,process.pid);
  const url='http://127.0.0.1:'+ready.port;
  return {pid:ready.pid,headerOrigin:'http://127.0.0.1',url,cleanup,async finish(){
   try{
    const stopped=next();child.send('stop');const counts=await wait(stopped);
    assert.ok(counts.kind==='done',counts.kind==='setup_failed'?'Recognition recovery stopped at '+counts.phase:'Unexpected recovery shutdown response');
    assert.equal(await wait(exit),0);
    return [counts.providerCalls,counts.compiledPlans,counts.publications];
   }finally{if(!closed)await cleanup();}
  }};
 }catch(error){await cleanup();throw error;}
}

test('current signed C10 comparison reopens across cold API processes and keeps revoked evidence unavailable',async t=>{
 const pg=await postgresFixture(),key=randomBytes(32);
 const owner='synthetic-source-archive-'+randomBytes(8).toString('hex'),outsider='synthetic-cold-recognition-outsider-'+randomUUID();
 const password='Synthetic Recognition restart fixture only 53!';
 const processes:(Awaited<ReturnType<typeof startColdRecognition>>)[]=[];
 t.after(async()=>{try{for(const child of processes)await child.cleanup();}finally{await pg.close();}});
 const within=async<T>(actor:string,work:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();
  try{await db.query('BEGIN');await prepareFinance(db,actor);const out=await work(db);await db.query('COMMIT');return out;}
  catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
 };
 for(const actor of [owner,outsider]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic recovery actor',$2,true,now(),now())",
   [actor,actor+'@example.test']);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[actor]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",
   [actor+'-account',actor,await hashPassword(password)]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[actor]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[actor]);
  await within(actor,db=>db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[actor]));
 }
 const {generation,seeds,revoked}=await within(owner,async db=>{
  await seedAnalyzerStandardLedger(db,owner);
  const jan=await seedSyntheticPurchaseMonth(db,owner,{record:async()=>{},forget(){}},'01','all');
  const workspace=await financeView(db,owner),batch=randomUUID(),march=[];
  await db.query(`INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status)
   VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')`,[owner,batch,workspace.generation,randomUUID()]);
  for(const [i,account] of workspace.accounts.entries()){
   const fileId=randomUUID(),from='2024-03-01',through='2024-03-31';
   await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
    statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
    VALUES($1,$2,$3,$4,'tbank',$5,0,false,$6,$7,'operation',0,true,$8)`,
    [owner,fileId,batch,i+1,fileId.replace(/-/gu,'').repeat(2),from,through,account.id]);
   march.push({fileId,accountId:account.id,from,through,rows:[]});
  }
  assert.equal(march.length,2);
  return {generation:workspace.generation,seeds:[...jan.seeds,...march],revoked:march[0]!.fileId};
 });
 const files=seeds.map(s=>s.fileId).sort(),snap=await within(owner,db=>readRecognitionCalendarSnapshots(db,{ownerId:owner,generation},files));
 const approval={sourceBank:'tbank',profileId:'synthetic-http-archive',verifierId:'independent-http-example',
  keyId:'synthetic-http-receipt',hash:'8'.repeat(64),authority:'trusted_declaration_reader' as const,sourceZone:'Europe/Moscow',tzdb:process.versions.tz!};
 await recordIndependentSyntheticArchive(pg.owner,{owner,generation},seeds,snap,approval,key,'9'.repeat(64));
 const connection=pg.finance.options;
 assert.equal(connection.host,'127.0.0.1');assert.equal(connection.user,'finance_api');
 assert.ok(connection.port&&connection.database&&typeof connection.password==='string');
 const input:RecognitionColdStartInput={connection:{host:connection.host,user:connection.user,port:connection.port,database:connection.database,password:connection.password},
  scope:{ownerId:owner,generation,files:seeds.map(({fileId,accountId})=>({fileId,accountId}))},outsider,
  authSecret:token(),wrappingKey:randomBytes(32).toString('hex'),sourceKey:key.toString('hex')};
 const boot=async()=>{const child=await startColdRecognition(input);processes.push(child);return child;};
 type Child=Awaited<ReturnType<typeof boot>>;
 async function post(child:Child,path:string,data:object,cookie=''){
  const res=await fetch(child.url+path,{method:'POST',headers:{origin:child.headerOrigin,cookie,'content-type':'application/json'},
   body:JSON.stringify(data),signal:AbortSignal.timeout(10_000)});
  const body=await res.text();
  return {status:res.status,body,json:()=>JSON.parse(body),cache:res.headers.get('cache-control')??'',cookies:res.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')};
 }
 async function signIn(child:Child,who:string){
  const r=await post(child,'/auth/sign-in/email',{email:who+'@example.test',password});
  assert.equal(r.status,200,r.body);assert.ok(r.cookies.includes('pfa_finance.session_token='));return r.cookies;
 }
 const checkpointTables=['finance.analyzer_chat','finance.analyzer_message','finance.analyzer_dependency','finance.analyzer_statement_dependency',
  'finance.analyzer_task_request','finance.assistant_conversation','finance.analyzer_globals'] as const;
 const untouchedTables=['finance.workspace','finance.assistant_profile','finance.account','finance.transaction','finance.source_observation',
  'finance.ingestion_batch','finance.ingestion_file','finance.ingestion_row','finance.obligation','finance.payment_plan_series',
  'commerce.analyzer_request','commerce.analyzer_usage','commerce.ai_cost_reservation'] as const;
 const tables=[...checkpointTables,...untouchedTables];
 const durable=async()=>Object.fromEntries(await Promise.all(tables.map(async name=>[name,(await pg.owner.query(
  `SELECT count(*)::int AS n,md5(coalesce(string_agg(to_jsonb(r)::text,chr(10) ORDER BY to_jsonb(r)::text),'')) AS digest FROM ${name} AS r WHERE user_id IN ($1,$2)`,
  [owner,outsider])).rows[0]] as const)));
 const first=await boot(),cookie=await signIn(first,owner),foreign=await signIn(first,outsider);
 const chat=await post(first,'/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);assert.equal(chat.status,200,chat.body);
 const payload={id:randomUUID(),chatId:chat.json().id as string,chatEpoch:chat.json().chatEpoch as string,generation,globalRevision:0,
  text:'Сравни расходы за январь 2024 года и март 2024 года'};
 const replay=(child:Child,auth:string)=>post(child,'/finance/analyzer-task',payload,auth);
 const transcript=(child:Child,auth:string)=>post(child,'/finance/analyzer-state',{chatId:payload.chatId},auth);
 const beforePublication=await durable(),issued=await replay(first,cookie);assert.equal(issued.status,200,issued.body);
 assert.match(issued.cache,/\bno-store\b/u);
 for(const source of seeds)assert.ok(!issued.body.includes(source.fileId)&&!issued.body.includes(source.accountId));
 const original=issued.json();assert.equal(original.result.status,'ok');assert.equal(original.result.understandingCalls,0);
 assert.match(original.answer.text,/1\. С 2024-01-01 до 2024-02-01 \(не включая\): 1[\s\u00a0]200,01 ₽/u);
 assert.match(original.answer.text,/2\. С 2024-03-01 до 2024-04-01 \(не включая\): 0,00 ₽/u);
 assert.match(original.answer.text,/Разница \(второй период минус первый\): −1[\s\u00a0]200,01 ₽/u);
 assert.deepEqual((await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',
  [owner,payload.id])).rows.map(r=>r.file_id),files);
 assert.deepEqual(await first.finish(),[0,1,1]);
 const saved=await durable();
 for(const name of ['finance.analyzer_message','finance.analyzer_task_request','finance.assistant_conversation'])assert.equal(saved[name]?.n,1,name);
 for(const name of untouchedTables)assert.deepEqual(saved[name],beforePublication[name],name+' must not change on local publication');
 for(const name of ['commerce.analyzer_request','commerce.analyzer_usage','commerce.ai_cost_reservation'])assert.equal(saved[name]?.n,0,name);
 const second=await boot();assert.notEqual(first.pid,second.pid);
 // The first analyzer route in the new process is a read of signed history, not a recalculation or login refresh.
 const current=await transcript(second,cookie);assert.equal(current.status,200,current.body);assert.match(current.cache,/\bno-store\b/u);
 const currentMessage=current.json().chats.find((c:{id:string})=>c.id===payload.chatId).messages[0];
 assert.equal(currentMessage.recognitionDisplay.kind,'current_verified');assert.deepEqual(currentMessage.answer,original.answer);
 const reopened=await replay(second,cookie);assert.equal(reopened.status,200,reopened.body);assert.match(reopened.cache,/\bno-store\b/u);
 assert.equal(reopened.json().result.replayed,true);assert.equal(reopened.json().result.understandingCalls,0);
 assert.deepEqual(reopened.json().answer,original.answer);
 const notDisclosed=(r:{body:string})=>assert.doesNotMatch(r.body,/200,01 ₽|\bcurrent_verified\b|Разница \(второй период/u);
 const foreignTask=await replay(second,foreign),foreignHistory=await transcript(second,foreign);
 assert.equal(foreignTask.status,403,foreignTask.body);assert.deepEqual(foreignTask.json(),{code:'ASSISTANT_PILOT_ACCESS_DENIED'});notDisclosed(foreignTask);
 assert.equal(foreignHistory.status,404,foreignHistory.body);assert.deepEqual(foreignHistory.json(),{code:'NOT_FOUND'});notDisclosed(foreignHistory);
 for(const r of [await replay(second,''),await transcript(second,'')]){assert.equal(r.status,401,r.body);notDisclosed(r);}
 assert.equal((await post(second,'/auth/sign-out',{},cookie)).status,200);
 for(const r of [await replay(second,cookie),await transcript(second,cookie)]){assert.equal(r.status,401,r.body);notDisclosed(r);}
 const renewed=await signIn(second,owner);assert.notEqual(renewed,cookie);
 assert.deepEqual(await durable(),saved,'cold authorized and denied reads do not change durable data');
 const withdrawal=await pg.owner.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[owner,revoked]);
 assert.equal(withdrawal.rowCount,1);assert.deepEqual(await durable(),saved,'only source authority was withdrawn; answer and financial rows are unchanged');
 async function verifyWithdrawn(child:Child){
  const unavailable=await transcript(child,renewed);assert.equal(unavailable.status,200,unavailable.body);
  notDisclosed(unavailable);assert.match(unavailable.cache,/\bno-store\b/u);
  const former=unavailable.json().chats.find((c:{id:string})=>c.id===payload.chatId).messages[0];
  assert.equal(former.recognitionDisplay.kind,'historical_unavailable');
  assert.equal(former.answer.analysis,undefined);assert.notDeepEqual(former.answer,original.answer);
  const stale=await replay(child,renewed);assert.equal(stale.status,409,stale.body);
  assert.deepEqual(stale.json(),{code:'AI_STATE_CHANGED'});notDisclosed(stale);assert.match(stale.cache,/\bno-store\b/u);
 }
 await verifyWithdrawn(second);assert.deepEqual(await second.finish(),[0,0,0]);
 const third=await boot();assert.ok(third.pid!==first.pid&&third.pid!==second.pid);
 await verifyWithdrawn(third);assert.deepEqual(await third.finish(),[0,0,0]);assert.deepEqual(await durable(),saved,'revoked read neither resurrects nor replaces the saved answer');
});
