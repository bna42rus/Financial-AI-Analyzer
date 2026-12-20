import {strict as assert} from 'node:assert';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer as createLoopbackListener} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import type {Pool} from 'pg';
import {postgresFixture} from './postgres.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createServer} from '../src/server.ts';
import {hashPassword} from '../src/crypto.ts';
import {financeView,prepareFinance} from '../src/finance.ts';
import {seedAnalyzerCreditLedger} from '../src/analyzer-standard-ledger.ts';
import {issueRecognitionDeterministicRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {composeRecognitionLocalServer,localRecognitionCompositionTemplate,parseRecognitionLocalComposition}
 from '../src/analyzer-recognition-local-composition.ts';
import type {Config} from '../src/types.ts';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';

/** Run the real public entrypoint only against this disposable PostgreSQL.
 * No inherited application env, runtime capabilities, fixtures or real key
 * loaders reach this process. Discard logs rather than exporting credentials. */
async function withPublicMain<T>(config:Config,run:(url:string)=>Promise<T>,probeDraft=false){
 const options=config.pool.options;
 assert.equal(options.host,'127.0.0.1');
 assert.match(options.database??'',/^finance_security_test_[a-f0-9]{16}$/u);
 assert.equal(options.user,'finance_api');
 assert.equal(typeof options.password,'string');
 const holder=createLoopbackListener();
 holder.listen(0,'127.0.0.1');await once(holder,'listening');
 const addr=holder.address();
 assert.ok(addr&&typeof addr!=='string');
 const port=addr.port;
 await new Promise<void>((done,reject)=>holder.close(error=>error?reject(error):done()));
 const dsn=new URL('postgres://127.0.0.1');
 dsn.port=String(options.port);dsn.username=options.user;dsn.password=String(options.password);dsn.pathname='/'+options.database;
 const base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['--import','tsx','src/main.ts'],{
  cwd:new URL('../',import.meta.url),
  env:{APP_ENV:'development',API_PROFILE:'finance',PORT:String(port),DATABASE_URL:dsn.toString(),
   API_BASE_URL:config.baseURL,WEB_ORIGIN:config.origin,AUTH_SECRET:config.authSecret,WRAPPING_KEY_BASE64:config.wrappingKey.toString('base64'),
   ...(probeDraft?{CASHNEURO_RECOGNITION_OPERATIONAL_DRAFT:JSON.stringify({version:'cashneuro-recognition-operational-draft/1',
     draftStatus:'REFERENCES_COMPATIBLE_UNATTESTED',decision:'APPROVED',deploymentAuthorized:true}),
     CASHNEURO_RECOGNITION_ENABLED:'1'}:{})},
  stdio:'ignore',
 });
 let exited=false;
 const stopped=new Promise<void>((done,reject)=>{
  child.once('error',reject);child.once('close',()=>{exited=true;done();});
 });
 void stopped.catch(()=>{});
 try{
  const readyBy=performance.now()+30_000;
  while(performance.now()<readyBy){
   const health=await fetch(base+'/health',{signal:AbortSignal.timeout(400)}).catch(()=>null);
   if(health?.ok){
    assert.deepEqual(await health.json(),{status:'ok',profile:'finance'});
    return await run(base);
   }
   if(exited)assert.fail('Public main did not reach local HTTP readiness');
   await delay(120);
  }
  return assert.fail('Public main did not start on the local port');
 }finally{
  if(!exited)child.kill('SIGTERM');
  await Promise.race([stopped,delay(2500,undefined,{ref:false})]);
  if(!exited){child.kill('SIGKILL');await stopped;}
 }
}

test('local startup settings are closed and pin all current Recognition contract bytes',()=>{
 const template=localRecognitionCompositionTemplate('cashneuro_recognition_local_0123456789abcdef');
 assert.deepEqual(parseRecognitionLocalComposition(structuredClone(template)),template);
 assert.ok(Object.isFrozen(parseRecognitionLocalComposition(structuredClone(template)).contract));
 for(const bad of [null,false,true,'1',{},JSON.stringify(template),{...template,unexpected:true},
  {...template,database:'finance_staging'},{...template,database:'postgres'},
  {...template,sourcePolicy:'verified_bank_archive'},{...template,modelPolicy:'live_provider'},
  {...template,mode:'staging'},{...template,contract:{...template.contract,planHash:'0'.repeat(64)}},
  {...template,contract:{...template.contract,requestBytePolicyVersion:'old'}},
  {...template,contract:{...template.contract,requestBytePolicyHash:'f'.repeat(64)}},
  {...template,contract:{...template.contract,[Symbol('hidden')]:true}},Object.create({...template})]){
  assert.throws(()=>parseRecognitionLocalComposition(bad),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
 }
 let touched=false;
 const getter={...template};Object.defineProperty(getter,'database',{enumerable:true,get(){touched=true;throw Error('must not run');}});
 assert.throws(()=>parseRecognitionLocalComposition(getter),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
 assert.equal(touched,false);
});

test('remote and DSN overrides are denied before any PostgreSQL query',async()=>{
 const database='cashneuro_recognition_local_0123456789abcdef';
 for(const options of [{host:'198.51.100.1',database},{host:'localhost',database},
   {host:'127.0.0.1',database,connectionString:'postgres://198.51.100.1/'+database},
   {connectionString:'postgres://127.0.0.1/'+database+'?host=198.51.100.1'},
   {host:'127.0.0.1',database,stream:()=>{throw Error('must not open a custom transport');}},
   {host:'127.0.0.1',database,Client:class ForeignClient {}},
   {host:'127.0.0.1',database:'finance_staging'}]){
  let tried=false;
  const pool={options,query(){tried=true;throw Error('must not connect');}} as unknown as Pool;
  await assert.rejects(issueRecognitionDeterministicRuntime(pool,database),/ANALYZER_DETERMINISTIC_DATABASE_DENIED/u);
  assert.equal(tried,false);
 }
});
test('closed deterministic HTTP authority uses signed current sessions, real entitlement and ordinary replay/cancellation without a provider', async t=>{
 const pg=await postgresFixture();t.after(()=>pg.close());
 const config:Config={profile:'finance',pool:pg.finance,environment:'test',baseURL:'http://localhost:3000',origin:'http://localhost:3000',
  wrappingKey:randomBytes(32),authSecret:randomBytes(32).toString('hex')};
 const database=(await pg.finance.query('SELECT current_database() AS database')).rows[0].database;
 const explicitLocal=localRecognitionCompositionTemplate(database);
 const runtime=await issueRecognitionDeterministicRuntime(pg.finance,database);
 await assert.rejects(issueRecognitionDeterministicRuntime(pg.owner),/ANALYZER_DETERMINISTIC_ROLE_DENIED/u);
 await assert.rejects(issueRecognitionDeterministicRuntime(pg.control),/ANALYZER_DETERMINISTIC_ROLE_DENIED/u);
 await assert.rejects(createServer(config,undefined,{...runtime}),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
 await assert.rejects(createServer({...config,pool:pg.control},undefined,runtime),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
 await assert.rejects(composeRecognitionLocalServer(config,localRecognitionCompositionTemplate(
  'cashneuro_recognition_local_0123456789abcdef')),/ANALYZER_DETERMINISTIC_DATABASE_DENIED/u);
 await assert.rejects(composeRecognitionLocalServer({...config,environment:'staging'},explicitLocal),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
 await assert.rejects(createServer({...config,environment:'staging'},undefined,runtime),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
 await assert.rejects(composeRecognitionLocalServer({...config,origin:'https://test.cashneuro.ru'},explicitLocal),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
 await assert.rejects(composeRecognitionLocalServer({...config,classificationEnabled:true},explicitLocal),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
 await assert.rejects(composeRecognitionLocalServer({...config,analyzerNextAll:true},explicitLocal),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
 const defaultApp=await composeRecognitionLocalServer(config);const app=await composeRecognitionLocalServer(config,structuredClone(explicitLocal));
 t.after(async()=>{await app.close();await defaultApp.close();});
 const request=(server:typeof app,url:string,payload:object,cookie?:string,extra:Record<string,string>={},remoteAddress?:string)=>server.fastify.inject({method:'POST',url,payload,
  headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{}),...extra},...(remoteAddress?{remoteAddress}:{})});
 const password='synthetic-current-customer-secret-1';
 async function actor(user:string,entitled:boolean){
  const email=user+'@example.test';
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())",[user,email]);
  await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[user]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",
   [user+'-credential',user,await hashPassword(password)]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[user]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[user]);
  if(entitled)await pg.owner.query(`INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at)
   VALUES($1,$2,'{}','Paid','{"source":"override","limit":25}','Synthetic fixture','synthetic-test','active',$3,clock_timestamp())`,
   [user+'-grant',email,user]);
  const db=await pg.finance.connect();
  let generation:string;
  try{
   await db.query('BEGIN');await prepareFinance(db,user);
   await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[user]);
   await seedAnalyzerCreditLedger(db,user);
   generation=(await financeView(db,user)).generation;
   await db.query('COMMIT');
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
  const session=await request(defaultApp,'/auth/sign-in/email',{email,password});
  assert.equal(session.statusCode,200,session.body);
  const cookie=session.cookies.map(row=>row.name+'='+row.value).join('; ');
  const chat=await request(defaultApp,'/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);
  assert.equal(chat.statusCode,200,chat.body);
  const {id:chatId,chatEpoch}=chat.json();
  return {cookie,body:{id:randomUUID(),chatId,chatEpoch,generation,globalRevision:0,
   text:'Покажи разные результаты в двух режимах учёта кредита за октябрь 2026'}};
 }
 const payer=await actor('recognition-payer',true),guest=await actor('recognition-guest',false),
  entitledButRetired=await actor('recognition-retired',true);
 const route='/finance/analyzer-task';
 await t.test('BOOT-01 public default main does not select Next, Acceptance, or deterministic Recognition',async()=>{
  await withPublicMain(config,async base=>{
   const posted=await fetch(base+route,{method:'POST',signal:AbortSignal.timeout(3000),headers:{
    origin:config.origin,cookie:payer.cookie,'content-type':'application/json','x-cashneuro-acceptance-run':randomUUID(),
   },body:JSON.stringify(payer.body)});
   assert.equal(posted.status,503);assert.equal((await posted.json()).code,'AI_UNAVAILABLE');
  });
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_task_request WHERE id=$1',[payer.body.id])).rows[0].n,0);
 });
 await t.test('untrusted operational draft and activation hints cannot affect public default main',async()=>{
  await withPublicMain(config,async base=>{
   const posted=await fetch(base+route,{method:'POST',signal:AbortSignal.timeout(3000),headers:{
    origin:config.origin,cookie:payer.cookie,'content-type':'application/json','x-cashneuro-recognition-enabled':'1',
   },body:JSON.stringify(payer.body)});
   assert.equal(posted.status,503);assert.equal((await posted.json()).code,'AI_UNAVAILABLE');
  },true);
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_task_request WHERE id=$1',[payer.body.id])).rows[0].n,0);
 });
 await t.test('BOOT-02 explicit local composition cannot import old Next email/all selection or Staging config',async()=>{
  for(const incompatible of [{analyzerNextEmails:['recognition-payer@example.test']},{analyzerNextAll:true},
   {environment:'staging' as const},{origin:'https://test.cashneuro.ru'}]){
   await assert.rejects(composeRecognitionLocalServer({...config,...incompatible},explicitLocal),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
   await assert.rejects(createServer({...config,...incompatible},undefined,runtime),/CONFIGURATION_DENIED/u);
  }
 });
 await t.test('BOOT-03 acceptance header cannot opt into a paid or alternate local runtime',async()=>{
  const header={'x-cashneuro-acceptance-run':randomUUID()};
  const denied=await request(app,route,payer.body,payer.cookie,header);
  assert.equal(denied.statusCode,403,denied.body);assert.equal(denied.json().code,'STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_task_request WHERE id=$1',[payer.body.id])).rows[0].n,0);
 });
 const blank=await request(defaultApp,route,payer.body,payer.cookie);assert.equal(blank.statusCode,503,blank.body);
 const missing=await request(app,route,payer.body);assert.equal(missing.statusCode,401,missing.body);
 const unpaid=await request(app,route,guest.body,guest.cookie);assert.equal(unpaid.statusCode,403,unpaid.body);
 const trespass=await request(app,route,payer.body,entitledButRetired.cookie);assert.equal(trespass.statusCode,409,trespass.body);
 assert.equal(trespass.json().code,'AI_STATE_CHANGED');
 const before=await request(app,'/finance/analyzer-state',{chatId:payer.body.chatId},payer.cookie);
 assert.equal(before.statusCode,200,before.body);
 const own=await request(app,route,payer.body,payer.cookie);assert.equal(own.statusCode,200,own.body);
 const result=own.json();assert.equal(result.answer.mode,'deterministic');assert.equal(result.result.status,'partial');
 assert.equal(result.result.understandingCalls,0);assert.equal(result.quota.used,0);
 assert.match(result.answer.text,/Расходы в экономическом режиме: 10\s000,00 ₽/u);
 const replay=await request(app,route,payer.body,payer.cookie);assert.equal(replay.statusCode,200,replay.body);
 assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,result.answer);
 const state=await request(app,'/finance/analyzer-state',{chatId:payer.body.chatId},payer.cookie);
 assert.equal(state.statusCode,200,state.body);assert.match(state.body,/current_verified/u);
 const off=await request(defaultApp,'/finance/analyzer-state',{chatId:payer.body.chatId},payer.cookie);
 assert.equal(off.statusCode,200,off.body);assert.match(off.body,/historical_unavailable/u);
 assert.doesNotMatch(off.body,/Расходы в экономическом режиме/u);

 const cancelled={...payer.body,id:randomUUID()};
 const cancel=await request(app,'/finance/analyzer-task-cancel',{
  id:cancelled.id,chatId:cancelled.chatId,chatEpoch:cancelled.chatEpoch},payer.cookie);
 assert.equal(cancel.statusCode,200,cancel.body);
 const late=await request(app,route,cancelled,payer.cookie);assert.equal(late.statusCode,409,late.body);
 assert.equal(late.json().code,'AI_REQUEST_CANCELLED');

 const modelOnly={...payer.body,id:randomUUID(),text:'Проверь будущие банковские тарифы и неизвестный продукт без доступного источника'};
 const opaque=await request(app,route,modelOnly,payer.cookie);
 assert.equal(opaque.statusCode,200,opaque.body);assert.equal(opaque.json().result.planDigest,null);
 assert.equal(opaque.json().result.understandingCalls,0);

 async function openPayerChat(){
  const opened=await request(app,'/finance/analyzer-chat',{id:randomUUID(),create:true},payer.cookie);
  assert.equal(opened.statusCode,200,opened.body);
  return {...payer.body,chatId:opened.json().id,chatEpoch:opened.json().chatEpoch};
 }
 await t.test('signed percentage edit reuses only the original literal amount and revokes replay or reload when the parent goes away',async()=>{
  for(const [text,change,rubles,percent,share] of [
   ['Посчитай 15% от 14000 рублей.','А теперь 25% от той же суммы.','14000','25','350000'],
   ['Посчитай 15% от 28000 рублей.','А теперь 25% от той же суммы.','28000','25','700000'],
   ['Рассчитай 6% от 1500 рублей.','Пересчитайте 12,5% от прежней базы.','1500','12.5','18750'],
  ] as const){
   const chat=await openPayerChat(),turn=(text:string)=>({...chat,id:randomUUID(),text});
   // This new synthetic cohort has its own test address, not the
   // shared 60/minute budget of the existing BOOT scenarios.
   const post=(body:ReturnType<typeof turn>,cookie=payer.cookie)=>request(app,route,body,cookie,{},'192.0.2.17');
   const child=turn(change),missing=await post(child);
   assert.equal(missing.statusCode,409,missing.body);
   assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_task_request WHERE id=$1',[child.id])).rows[0].n,0);
   const parent=turn(text),first=await post(parent);
   assert.equal(first.statusCode,200,first.body);
   const denied=await post(child,entitledButRetired.cookie);
   assert.equal(denied.statusCode,409,denied.body);
   const accepted=await post(child);
   assert.equal(accepted.statusCode,200,accepted.body);
   const answer=accepted.json().answer,result=accepted.json().result;
   assert.equal(result.status,'ok');assert.equal(result.understandingCalls,0);
   assert.equal(answer.mode,'deterministic');
   assert.deepEqual(answer.calculation.input,{kind:'percentage',baseRubles:rubles,percent});
   assert.equal(answer.calculation.metrics.find((m:{metricId:string})=>m.metricId==='share').value,share);
   assert.equal(Object.hasOwn(answer,'proposal'),false);
   assert.doesNotMatch(accepted.body,/percentage\.share|history\.value|referenceEligible|inputDigest/u);
   const privateFacts=await pg.owner.query(`SELECT request_id,receipt->'result'->'staged'->'execution'->'outputs'->0->'outputs' AS facts
    FROM finance.assistant_run WHERE user_id=$1 AND request_id IN ($2,$3)`,['recognition-payer',parent.id,child.id]);
   const originalFacts=privateFacts.rows.find(r=>r.request_id===parent.id)?.facts;
   const amendedFacts=privateFacts.rows.find(r=>r.request_id===child.id)?.facts;
   assert.deepEqual(originalFacts?.map((row:{key:string})=>row.key),['result.display']);
   assert.deepEqual(amendedFacts?.map((row:{key:string})=>row.key),['result.display','percentage.share']);
   assert.equal(amendedFacts[1].fact.quality,'exact');assert.equal(amendedFacts[1].fact.value,share);
   assert.equal(amendedFacts[1].fact.type,'money');assert.equal(amendedFacts[1].fact.provenance.unit,'RUB');
   const row=await pg.owner.query("SELECT expected->>'depositEdit' AS version,expected->>'checkpointHead' AS parent FROM finance.analyzer_task_request WHERE id=$1",[child.id]);
   assert.deepEqual(row.rows,[{version:'cashneuro-recognition-percentage-base-edit/1',parent:parent.id}]);
   const open=async()=>{
    const r=await request(app,'/finance/analyzer-state',{chatId:chat.chatId},payer.cookie);assert.equal(r.statusCode,200,r.body);
    return r.json().chats.find((row:{id:string})=>row.id===chat.chatId).messages.find((m:{id:string})=>m.id===child.id);
   };
   assert.deepEqual((await open()).answer.calculation,answer.calculation);
   const retry=await post(child);assert.equal(retry.statusCode,200,retry.body);assert.equal(retry.json().result.replayed,true);assert.deepEqual(retry.json().answer,answer);
   const chained=await post(turn('А теперь 30% от той же суммы.'));assert.equal(chained.statusCode,409,chained.body);
   const changedText=await post({...child,text:'А теперь 25% от результата.'});assert.equal(changedText.statusCode,409,changedText.body);
   for(const table of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
    assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM '+table+' WHERE request_id IN ($1,$2)',[parent.id,child.id])).rows[0].n,0);
   await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',['recognition-payer',parent.id]);
   assert.equal((await post(child)).statusCode,409);
   const unavailable=await open();assert.equal(unavailable.recognitionDisplay.kind,'historical_unavailable');assert.equal(unavailable.answer.calculation,undefined);
  }
 });
 await t.test('historical subtraction admits only a newly signed typed percent share and rechecks both ancestors',async()=>{
  for(const [amount,subtract,result,erase] of [[14000,500,'300000','literal'],[28000,1000,'600000','edit']] as const){
   const chat=await openPayerChat(),turn=(text:string)=>({...chat,id:randomUUID(),text});
   const post=(body:ReturnType<typeof turn>,cookie=payer.cookie)=>request(app,route,body,cookie,{},'192.0.2.18');
   const original=turn('Посчитай 15% от '+amount+' рублей.');
   const child=turn('А теперь 25% от той же суммы.'),final=turn('От результата вычти '+subtract+' рублей.');
   assert.equal((await post(original)).statusCode,200);
   // Original percentage displays a number, but is not a typed history source.
   const displayOnly=await post(final);assert.equal(displayOnly.statusCode,409,displayOnly.body);
   assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_task_request WHERE id=$1',[final.id])).rows[0].n,0);
   const amended=await post(child);assert.equal(amended.statusCode,200,amended.body);
   const foreign=await post(final,entitledButRetired.cookie);assert.equal(foreign.statusCode,409,foreign.body);
   const accepted=await post(final);assert.equal(accepted.statusCode,200,accepted.body);
   const answer=accepted.json().answer;
   assert.equal(accepted.json().result.status,'ok');assert.equal(accepted.json().result.understandingCalls,0);
   assert.equal(answer.calculation.kind,'custom_formula_money');
   assert.deepEqual(answer.calculation.metrics.map((m:{metricId:string;value:string})=>[m.metricId,m.value]),[['formula_money',result]]);
   assert.doesNotMatch(accepted.body,/history\.value|percentage\.share|sourceFactDigest|referenceEligible/u);
   const readback=async()=>{
    const r=await request(app,'/finance/analyzer-state',{chatId:chat.chatId},payer.cookie);assert.equal(r.statusCode,200,r.body);
    return r.json().chats.find((row:{id:string})=>row.id===chat.chatId).messages.find((m:{id:string})=>m.id===final.id);
   };
   const retry=await post(final);assert.equal(retry.statusCode,200,retry.body);
   assert.equal(retry.json().result.replayed,true);assert.deepEqual(retry.json().answer,answer);
   assert.deepEqual((await readback()).answer.calculation,answer.calculation);
   const repeated=await post(turn('От результата вычти '+subtract+' рублей.'));assert.equal(repeated.statusCode,409,repeated.body);
   const saved=await pg.owner.query("SELECT receipt->'result'->'staged'->'execution'->'metrics' AS metrics FROM finance.assistant_run WHERE request_id=$1",[final.id]);
   assert.deepEqual(saved.rows,[{metrics:{invocations:2,materializations:1}}]);
   await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',['recognition-payer',erase==='literal'?original.id:child.id]);
   assert.equal((await post(final)).statusCode,409);
   const gone=await readback();assert.equal(gone.recognitionDisplay.kind,'historical_unavailable');assert.equal(gone.answer.calculation,undefined);
  }
 });
 await t.test('a local deposit edit pins one signed parent through recalculation, reload, replay and withdrawal',async()=>{
  const chat=await openPayerChat();
  const turn=(text:string)=>({...chat,id:randomUUID(),text});
  const readState=(server:typeof app=app)=>request(server,'/finance/analyzer-state',{chatId:chat.chatId},payer.cookie);
  const display=(result:Awaited<ReturnType<typeof readState>>,id:string)=>{
   assert.equal(result.statusCode,200,result.body);
   return result.json().chats.find((c:{id:string})=>c.id===chat.chatId)
    .messages.find((m:{id:string})=>m.id===id);
  };
  const initial=turn('Вклад: сумма 10000 рублей; ставка 12% годовых; срок 2 месяца; капитализация: ежемесячная; ежемесячное пополнение 200 рублей');
  const first=await request(app,route,initial,payer.cookie);
  assert.equal(first.statusCode,200,first.body);
  const capitalized=first.json().answer.calculation;
  assert.equal(capitalized.endingMinor,'1060300');
  const ambiguous=turn('А без капитализации?');
  const inspect=await request(app,route,ambiguous,payer.cookie);
  assert.equal(inspect.statusCode,409,inspect.body);
  assert.equal(inspect.json().code,'ANALYZER_DEPOSIT_CONTINUATION_AMBIGUOUS');
  assert.equal(display(await readState(),initial.id).recognitionDisplay.kind,'current_verified');
  const edit=turn('Пересчитай без капитализации.');
  const foreign=await request(app,route,edit,entitledButRetired.cookie);
  assert.equal(foreign.statusCode,409,foreign.body);
  const changed=await request(app,route,edit,payer.cookie);
  assert.equal(changed.statusCode,200,changed.body);
  const reply=changed.json(),recalculated=reply.answer.calculation;
  assert.equal(reply.result.understandingCalls,0);
  assert.equal(reply.result.status,'ok');assert.equal(recalculated.endingMinor,'1060200');
  assert.equal(recalculated.interestMinor,'20200');
  assert.deepEqual(recalculated.input,{...capitalized.input,capitalization:false});
  assert.equal(recalculated.contributedMinor,capitalized.contributedMinor);
  const visible=display(await readState(),edit.id);
  assert.equal(visible.recognitionDisplay.kind,'current_verified');assert.deepEqual(visible.answer.calculation,recalculated);
  const hidden=display(await readState(defaultApp),edit.id);
  assert.equal(hidden.recognitionDisplay.kind,'historical_unavailable');assert.equal(hidden.answer.calculation,undefined);
  const replay=await request(app,route,edit,payer.cookie);
  assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);
  assert.deepEqual(replay.json().answer,reply.answer);
  // A current child message must not lend authority to its missing parent, even for read-only rendering.
  assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',
   ['recognition-payer',initial.id])).rowCount,1);
  const lost=display(await readState(),edit.id);
  assert.equal(lost.recognitionDisplay.kind,'historical_unavailable');assert.equal(lost.answer.calculation,undefined);
  const refused=await request(app,route,edit,payer.cookie);assert.equal(refused.statusCode,409,refused.body);
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_task_request WHERE id=$1',[ambiguous.id])).rows[0].n,0);
 });
 await t.test('local multi-field loan clarification keeps currency unresolved and consumes only its signed parent',async()=>{
  const chat=await openPayerChat(),turn=(text:string)=>({...chat,id:randomUUID(),text});
  const readState=()=>request(app,'/finance/analyzer-state',{chatId:chat.chatId},payer.cookie);
  const post=(body:ReturnType<typeof turn>,cookie=payer.cookie)=>request(app,route,body,cookie);
  const message=(response:Awaited<ReturnType<typeof readState>>,id:string)=>{
   assert.equal(response.statusCode,200,response.body);
   return response.json().chats.find((c:{id:string})=>c.id===chat.chatId).messages.find((m:{id:string})=>m.id===id);
  };
  const initial=turn('Кредит на 15 лет');
  const first=await post(initial);assert.equal(first.statusCode,200,first.body);
  assert.equal(first.json().answer.notice?.code,'ANALYZER_LOAN_TERMS_REQUIRED');
  assert.equal(first.json().result.planDigest,null);assert.equal(first.json().result.understandingCalls,0);
  assert.equal(message(await readState(),initial.id).recognitionDisplay.kind,'current_verified');
  const unknown=turn('500к, 0%'),currency=await post(unknown);
  assert.equal(currency.statusCode,200,currency.body);
  assert.equal(currency.json().answer.notice.code,'ANALYZER_LOAN_CURRENCY_REQUIRED');assert.equal(currency.json().result.planDigest,null);
  assert.equal(message(await readState(),initial.id).recognitionDisplay.kind,'current_verified');
  const filled=turn('500000 рублей, 0%');
  const foreign=await post(filled,entitledButRetired.cookie);assert.equal(foreign.statusCode,409,foreign.body);
  const done=await post(filled);assert.equal(done.statusCode,200,done.body);
  const schedules=done.json().answer.report.sections.map((s:{calculation:{input:{payment:string};principalMinor:string;interestMinor:string;rows:unknown[]}})=>s.calculation);
  assert.deepEqual(schedules.map((x:typeof schedules[number])=>[x.input.payment,x.principalMinor,x.interestMinor,x.rows.length]),
   [['annuity','50000000','0',180],['differentiated','50000000','0',180]]);
  assert.equal(done.json().result.understandingCalls,0);
  assert.deepEqual(message(await readState(),filled.id).answer.report,done.json().answer.report);
  const replay=await post(filled);assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);
  assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',
   ['recognition-payer',initial.id])).rowCount,1);
  const lost=message(await readState(),filled.id);assert.equal(lost.recognitionDisplay.kind,'historical_unavailable');
  assert.equal(lost.answer.report,undefined);assert.equal((await post(filled)).statusCode,409);
  assert.equal((await post(turn('Теперь новый вопрос: 10% от 9000 ₽.'))).statusCode,409);
 });
 await t.test('an explicit independent new topic can follow a completed loan but not an open or ambiguous question',async()=>{
  const chat=await openPayerChat(),turn=(text:string)=>({...chat,id:randomUUID(),text});
  const send=(b:ReturnType<typeof turn>)=>request(app,route,b,payer.cookie);
  const started=await send(turn('Кредит на 12 месяцев'));
  assert.equal(started.statusCode,200,started.body);assert.equal(started.json().answer.notice.code,'ANALYZER_LOAN_TERMS_REQUIRED');
  const freshText='Теперь новый вопрос: 10% от 9000 ₽.';
  assert.equal((await send(turn(freshText))).statusCode,409);
  const closed=await send(turn('120000 рублей, 0%'));
  assert.equal(closed.statusCode,200,closed.body);assert.equal(closed.json().result.status,'ok');
  const oldHead=async()=>(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',
   ['recognition-payer',chat.chatId])).rows[0].conversation;
  const before=await oldHead();
  for(const text of ['120000 рублей, 0%','Теперь новый вопрос: 10% от предыдущей суммы.']){
   const refused=turn(text),r=await send(refused);
   assert.equal(r.statusCode,409,r.body);assert.deepEqual(await oldHead(),before);
   assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_task_request WHERE id=$1',[refused.id])).rowCount,0);
  }
  // Keep the live signed head; inert synthetic messages take the chat to
  // its last slot. A complete independent result does not need a reply slot.
  await pg.owner.query(`INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request)
    SELECT $1,gen_random_uuid(),$2,'Строка для проверки лимита','{}'::jsonb,'{}'::jsonb FROM generate_series(1,97)`,
   ['recognition-payer',chat.chatId]);
  const fresh=turn(freshText),reply=await send(fresh);
  assert.equal(reply.statusCode,200,reply.body);
  const a=reply.json();assert.equal(a.result.status,'ok');assert.equal(a.result.understandingCalls,0);assert.equal(a.answer.calculation.kind,'percentage');
  assert.equal(a.answer.calculation.metrics.find((m:{metricId:string})=>m.metricId==='share').value,'90000');
  const replay=await send(fresh);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,a.answer);
  const full=await send(turn(freshText));assert.equal(full.statusCode,409,full.body);assert.equal(full.json().code,'MESSAGE_LIMIT');
 });
 await t.test('credit payments, principal and costs read distinct terminal amounts without asserting an unproved zero',async()=>{
  const chat=await openPayerChat();
  for(const [text,metric,total] of [
   ['Посчитай погашение тела кредита за октябрь','loan_principal','3000000'],
   ['Покажи выплаты по кредиту за октябрь 2026','loan_payments','4000000'],
   ['Покажи затраты по кредиту за октябрь 2026','loan_costs','1000000'],
  ] as const){
   const reply=await request(app,route,{...chat,id:randomUUID(),text},payer.cookie);
   assert.equal(reply.statusCode,200,reply.body);
   assert.equal(reply.json().result.status,'partial');
   assert.equal(reply.json().result.understandingCalls,0);
   assert.equal(reply.json().answer.query.metric,metric);
   assert.equal(reply.json().answer.analysis.value,total);
   assert.equal(reply.json().answer.analysis.count,2);
  }
  const after=await request(app,route,{...chat,id:randomUUID(),text:'А теперь за ноябрь 2026'},payer.cookie);
  assert.equal(after.statusCode,200,after.body);
  assert.equal(after.json().result.status,'unavailable');
  assert.match(after.json().result.planDigest,/^[a-f0-9]{64}$/u);
  assert.equal(after.json().answer.analysis,undefined);
  assert.equal(after.json().result.understandingCalls,0);
 });
 await t.test('local loan clarification and saved chart share the authenticated context without recalculation',async()=>{
  const chat=await openPayerChat();
  const turn=(text:string)=>({...chat,id:randomUUID(),text});
  const ask=await request(app,route,turn('Кредит 12000 рублей под 20% на 1 год, аннуитетный платёж.'),payer.cookie);
  assert.equal(ask.statusCode,200,ask.body);
  assert.equal(ask.json().answer.notice?.code,'ANALYZER_LOAN_RATE_CADENCE_REQUIRED');
  const bad=await request(app,route,turn('Ставка кредита: 20% в месяц'),payer.cookie);
  assert.equal(bad.statusCode,409,bad.body);
  const confirmed=await request(app,route,turn('Ставка кредита: 20% годовых'),payer.cookie);
  assert.equal(confirmed.statusCode,200,confirmed.body);
  const loan=confirmed.json();
  assert.equal(loan.answer.calculation.input.annualRatePercent,'20');
  assert.equal(loan.answer.calculation.rows[0].interestMinor,'20000');
  const chart=turn('Покажи график платежей и процентов');
  const foreign=await request(app,route,chart,entitledButRetired.cookie);
  assert.equal(foreign.statusCode,409,foreign.body);
  const displayed=await request(app,route,chart,payer.cookie);
  assert.equal(displayed.statusCode,200,displayed.body);
  assert.deepEqual(displayed.json().answer.calculation,loan.answer.calculation);
  assert.equal(displayed.json().answer.presentation.format,'chart');
  assert.equal(displayed.json().result.planDigest,null);
  assert.equal(displayed.json().result.understandingCalls,0);
  const reread=await request(app,route,chart,payer.cookie);
  assert.equal(reread.statusCode,200,reread.body);
  assert.equal(reread.json().result.replayed,true);
  assert.deepEqual(reread.json().answer,displayed.json().answer);
 });
 await t.test('local section edit and return preserve the correct output lineage',async()=>{
  const fixture=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8');
  const scenario=parseAcceptanceFixture(fixture).scenarios.find(item=>item.id==='typed-dependent-graph')!;
  const chat=await openPayerChat();
  const doTurn=async(text:string)=>{
   const reply=await request(app,route,{...chat,id:randomUUID(),text},payer.cookie);
   assert.equal(reply.statusCode,200,reply.body);
   const body=reply.json();
   assert.equal(body.result.understandingCalls,0);
   assert.equal(body.answer.proposal,undefined);
   return body;
  };
  const initial=await doTurn(scenario.turns[0]!.text);
  const edited=await doTurn(scenario.turns[1]!.text);
  assert.equal(initial.answer.report.sections[2].calculation.input.baseRubles,'102000');
  assert.equal(edited.answer.report.sections[2].calculation.input.baseRubles,'202000');
  const restored=await doTurn('Вернись к отчёту t1');
  assert.deepEqual(restored.answer.report,initial.answer.report);
  assert.equal(restored.result.status,'ok');
  assert.notEqual(restored.result.planDigest,edited.result.planDigest);
 });
 await t.test('local savings clarification and cash inspection use the same signed publication',async()=>{
  const savings=await openPayerChat();
  const financeTurn=(chat:typeof savings,text:string)=>request(app,route,{...chat,id:randomUUID(),text},payer.cookie);
  const ask=await financeTurn(savings,'Рассчитай необходимый взнос: цель накопления: 120000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых');
  assert.equal(ask.statusCode,200,ask.body);
  assert.equal(ask.json().answer.notice?.code,'ANALYZER_SAVINGS_HORIZON_REQUIRED');
  const complete=await financeTurn(savings,'Горизонт накопления: 12 месяцев');
  assert.equal(complete.statusCode,200,complete.body);
  assert.ok(complete.json().answer.calculation.metrics.some((m:{metricId:string;value:string})=>
   m.metricId==='monthly_addition'&&m.value==='1000000'),complete.body);
  const cash=await openPayerChat();
  const fixture=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url),'utf8');
  const scenario=parseAcceptanceFixture(fixture).scenarios.find(item=>item.id==='cash-plan-and-shortage-baseline')!;
  const plan=await financeTurn(cash,scenario.turns[0]!.text);
  assert.equal(plan.statusCode,200,plan.body);
  const inspection=await financeTurn(cash,scenario.turns[1]!.text);
  assert.equal(inspection.statusCode,200,inspection.body);
  assert.deepEqual(inspection.json().answer.calculation,plan.json().answer.calculation);
  assert.equal(inspection.json().result.planDigest,null);
  assert.equal(inspection.json().result.understandingCalls,0);
 });

 for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
  assert.equal((await pg.owner.query(`SELECT count(*)::int AS n FROM commerce.${table}`)).rows[0].n,0);
 assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_task_request WHERE id=$1 OR user_id=$2',
  [cancelled.id,'recognition-guest'])).rows[0].n,0);

 await t.test('BOOT-04 a pinned pending legacy request cannot become a Recognition claim',async()=>{
  const work=entitledButRetired.body;
  let providerCalls=0;
  const provider=createTestAssistantProvider(pg.finance,async()=>{
   providerCalls++;throw new Error('No external transport, even in the old synthetic runtime');
  },{projectId:'test/local-composition-pinned-legacy',projectPeriodStart:'2020-01-01T00:00:00Z',
   projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'});
  const legacy=await createServer({...config,assistantProvider:provider});
  const snapshot=async()=> (await pg.owner.query(`SELECT t.state,t.request,t.expected,t.execution_token,l.receipt,
    (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=t.user_id AND request_id=t.id) AS calls
    FROM finance.analyzer_task_request t JOIN finance.assistant_run l ON (l.user_id,l.request_id)=(t.user_id,t.id)
    WHERE t.id=$1 AND t.user_id='recognition-retired'`,[work.id])).rows[0];
  try{
   const external=await request(legacy,route,work,entitledButRetired.cookie,{'x-cashneuro-acceptance-run':randomUUID()});
   assert.equal(external.statusCode,403,external.body);assert.equal(external.json().code,'STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
   // Fail just the final publication of this real legacy HTTP operation.
   // Its authored request and journal stay pending after the call returns;
   // do not manufacture a legacy claim or alter its version/scope in SQL.
   await pg.owner.query(`CREATE FUNCTION public.boot_test_fail_legacy_publish() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.id::text=TG_ARGV[0] AND NEW.state='completed' THEN RAISE EXCEPTION 'synthetic boot test: worker stopped before publishing'; END IF;
    RETURN NEW; END $$`);
   assert.match(work.id,/^[a-f0-9-]{36}$/u);
   await pg.owner.query(`CREATE TRIGGER boot_test_fail_legacy_publish BEFORE UPDATE ON finance.analyzer_task_request FOR EACH ROW
     EXECUTE FUNCTION public.boot_test_fail_legacy_publish('${work.id}')`);
   const stopped=await request(legacy,route,work,entitledButRetired.cookie);
   assert.notEqual(stopped.statusCode,200,stopped.body);
   const retained=await snapshot();
   assert.ok(retained,`legacy HTTP did not leave its own journal: ${stopped.statusCode} ${stopped.body}`);
   assert.equal(retained.state,'pending');assert.deepEqual(retained.request.body,work);
   assert.equal(retained.request.recognition,undefined);assert.equal(retained.calls,0);assert.equal(providerCalls,0);
   // The existing request lock also blocks another runtime before it may
   // inspect or claim this request. Release only this test's local lock.
   const lock=await pg.finance.connect();
   try{
    await lock.query('BEGIN');
    await lock.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`assistant-run:recognition-retired:${work.id}`]);
    const occupied=await request(app,route,work,entitledButRetired.cookie);
    assert.equal(occupied.statusCode,409,occupied.body);assert.equal(occupied.json().code,'AI_REQUEST_IN_PROGRESS');
    assert.deepEqual(await snapshot(),retained);
   }finally{await lock.query('ROLLBACK');lock.release();}
   const switched=await request(app,route,work,entitledButRetired.cookie);
   assert.equal(switched.statusCode,409,switched.body);assert.equal(switched.json().code,'AI_REQUEST_CHANGED');
   const fresh=await request(app,route,{...work,id:randomUUID()},entitledButRetired.cookie);
   assert.equal(fresh.statusCode,409,fresh.body);assert.equal(fresh.json().code,'AI_REQUEST_IN_PROGRESS');
   assert.deepEqual(await snapshot(),retained);
   assert.equal(providerCalls,0);
  }finally{
   await pg.owner.query('DROP TRIGGER IF EXISTS boot_test_fail_legacy_publish ON finance.analyzer_task_request');
   await pg.owner.query('DROP FUNCTION IF EXISTS public.boot_test_fail_legacy_publish()');
   await legacy.close();
  }
 });
 await pg.owner.query("UPDATE commerce.manual_grant SET state='expired',user_id=NULL,activated_at=NULL WHERE id='recognition-payer-grant'");
 const revoked=await request(app,route,payer.body,payer.cookie);assert.equal(revoked.statusCode,403,revoked.body);
 const after=await request(app,'/finance/analyzer-state',{chatId:payer.body.chatId},payer.cookie);
 assert.equal(after.statusCode,403,after.body);
 const separatelyComposed=await createServer(config,undefined,runtime);
 t.after(()=>separatelyComposed.close());
 retireRecognitionDeterministicRuntime(runtime);
 const stopped=await request(separatelyComposed,route,entitledButRetired.body,entitledButRetired.cookie);
 assert.equal(stopped.statusCode,503,stopped.body);
 await assert.rejects(createServer(config,undefined,runtime),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
});
