/** Independent opt-in private-socket proof for actual statement/C10 and
 * parser-cache edges in a synthetic pre-erasure PostgreSQL 18 archive.
 * The established pre-erasure fixture is separate and unchanged. Never
 * share a database, credentials or runtime access with any other restore. */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { mkdir, mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import pg from 'pg';
import type { Pool, PoolClient } from 'pg';
import { createTestAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { createTestCloudIntentProvider } from '../src/analyzer-task-provider.ts';
import { recognitionCalendarTrust } from '../src/analyzer-recognition-ledger-window.ts';
import { isRecognitionCheckpoint } from '../src/analyzer-recognition-read-contract.ts';
import type { RecognitionCheckpoint } from '../src/analyzer-recognition-read-contract.ts';
import { recognitionPublicationReader } from '../src/analyzer-recognition-publication-reader.ts';
import { readOwnedLegacyAnalyzerMessage } from '../src/analyzer-message-protocol.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import { syntheticRecognitionCalendar } from './recognition-synthetic-window-evidence.ts';
import { seedSyntheticPurchaseMonth } from './recognition-synthetic-purchase.ts';
import { createRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import { seedAnalyzerStandardLedger } from '../src/analyzer-standard-ledger.ts';
import { hashPassword, token } from '../src/crypto.ts';
import { prepareFinance } from '../src/finance.ts';
import { createServer } from '../src/server.ts';
import { postgresFixture } from './postgres.ts';
import { applySyntheticPreArchiveErasure,assertSyntheticPreArchiveClosed,assertSyntheticRestoredErasureWriterACL,
 readSyntheticRestoredCacheDigests,readSyntheticRestoredEdges,signSyntheticErasureWindow } from './recognition-pre-archive-erasure-fixture.ts';
import type { SyntheticErasureMark } from './recognition-pre-archive-erasure-fixture.ts';

const enabled=process.env.CASHNEURO_PRE_ERASURE_STATEMENT_CACHE_TEST;
const serverBin=process.env.CASHNEURO_RESTORE_TEST_SERVER_BIN;
const clientBin=process.env.CASHNEURO_RESTORE_TEST_CLIENT_BIN;
const exec=promisify(execFile);
const libraryBin=process.env.CASHNEURO_RESTORE_TEST_LIB_DIR;
type CliScope=Readonly<{work:string;lib?:string;stops:Set<()=>Promise<void>>}>;
const owner=randomUUID(),foreign=randomUUID();
const runtimeRoles=['finance_api','control_api','mail_finance','mail_control'] as const;
const transportDenied=async()=>{throw new Error('UNEXPECTED_SYNTHETIC_TRANSPORT');};

function privateMode(info:{mode:number;uid:number}){
 return (info.mode&0o022)===0&&(info.uid===0||info.uid===process.getuid?.());
}
async function trustedDirectory(path:string){
 assert.ok(isAbsolute(path),'explicit trusted PostgreSQL tool directory required');
 const directory=await realpath(path),info=await stat(directory);
 assert.ok(info.isDirectory()&&privateMode(info),'untrusted PostgreSQL tool directory');
 return directory;
}
async function cli(scope:CliScope,binary:string,dir:string,args:string[]){
 const executable=await realpath(join(dir,binary)), info=await stat(executable);
 assert.ok(dirname(executable)===dir&&info.isFile()&&privateMode(info)&&(info.mode&0o111)!==0,'untrusted PostgreSQL executable');
 const env={PATH:'/usr/bin:/bin',LANG:'C.UTF-8',LC_ALL:'C.UTF-8',TZ:'UTC',HOME:scope.work,TMPDIR:scope.work,
  ...(scope.lib?{LD_LIBRARY_PATH:scope.lib}:{})};
 try{
  const result=await exec(executable,args,{cwd:scope.work,env,encoding:'utf8',timeout:60_000,maxBuffer:1024*1024});
  return result.stdout.trim();
 }catch(error){
  // Never emit argv, archive paths or raw dump/restore output.
  const {stderr,code}=error as {stderr?:string;code?:unknown};
  const missingWriter=/role "analyzer_erasure_writer" does not exist/u.test(stderr??'');
  throw Object.assign(new Error('SYNTHETIC_POSTGRES_CLI_FAILED:'+binary),{missingWriter,exitStatus:typeof code==='number'?code:null});
 }
}
const localPassword='synthetic-disposable-'+randomBytes(18).toString('hex');
type LocalEndpoint=Readonly<{socket:string;port:number}>;
const connection=(endpoint:LocalEndpoint,database='postgres',user='postgres')=>({host:endpoint.socket,port:endpoint.port,database,user,password:localPassword,max:4,ssl:false});
function switches(endpoint:LocalEndpoint,database:string){
 return ['--host='+endpoint.socket,'--port='+endpoint.port,'--username=postgres','--dbname='+database,'--no-password'];
}
async function boot(scope:CliScope,serverDir:string,name:string){
 const data=join(scope.work,name),socket=join(scope.work,name+'.socket'),port=55432;
 assert.match(socket,/^\/[a-zA-Z0-9._/-]+$/u);
 await mkdir(socket,{mode:0o700});
 await cli(scope,'initdb',serverDir,['-D',data,'-U','postgres','--auth=trust']);
 const running=async()=>{
  try{await cli(scope,'pg_ctl',serverDir,['-D',data,'status']);return true;}
  catch(error){if((error as {exitStatus?:number}).exitStatus===3)return false;throw error;}
 };
 const stop=async()=>{
  if(await running()){
   try{await cli(scope,'pg_ctl',serverDir,['-D',data,'-m','fast','-w','stop']);}catch{/* independently check the owned cluster */}
   if(await running())await cli(scope,'pg_ctl',serverDir,['-D',data,'-m','immediate','-w','stop']);
  }
  assert.equal(await running(),false,'owned disposable PostgreSQL cluster must stop');
  scope.stops.delete(stop);
 };
 // Track even a partially started cluster, before pg_ctl is invoked.
 scope.stops.add(stop);
 const log=join(scope.work,name+'.log');
 try{await cli(scope,'pg_ctl',serverDir,['-D',data,'-l',log,'-o',
  "-h '' -p "+port+' -k '+socket+' -c unix_socket_permissions=0700','-w','start']);}
 catch(error){
  // Classify only the fixture capability; never expose raw PostgreSQL logs.
  const reason=await readFile(log,'utf8').catch(()=>undefined);
  if(reason&&/could not create any Unix-domain sockets/u.test(reason))throw new Error('SYNTHETIC_RESTORE_PRIVATE_SOCKET_UNAVAILABLE');
  throw error;
 }
 const admin=new pg.Pool(connection({socket,port}));
 try{
  const row=(await admin.query("SELECT current_setting('data_directory') AS directory, current_setting('server_version_num') AS version, current_setting('listen_addresses') AS listen,current_setting('unix_socket_directories') AS sockets")).rows[0];
  assert.ok(row?.directory===data&&row.listen===''&&row.sockets===socket&&/^18[0-9]{4}$/u.test(row.version),'fresh disposable PostgreSQL 18 required');
 }finally{await admin.end();}
 return {socket,port,data,stop};
}
async function within<T>(pool:Pool,user:string,action:(db:PoolClient)=>Promise<T>){
 const db=await pool.connect();
 try{await db.query('BEGIN');await prepareFinance(db,user);const value=await action(db);await db.query('COMMIT');return value;}
 catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
async function seed(admin:Pool,finance:Pool,user:string,passwordHash:string){
 await admin.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic restore',$2,true,now(),now())",[user,user+'@example.test']);
 await admin.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[user+'-credential',user,passwordHash]);
 await admin.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
 await admin.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":10000}')`,[user]);
 await admin.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[user]);
 return within(finance,user,async db=>{
  await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[user]);
  if(user===owner)await seedAnalyzerStandardLedger(db,user);
  return (await db.query('SELECT generation FROM finance.workspace WHERE user_id=$1',[user])).rows[0].generation as string;
 });
}
const question='Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации';
const total='Расходы за январь 2024 года';
const legacyQuestion='Сумма расходов по операциям от 100 до 200 рублей включительно.';
const origin='https://app.example.test';
const policy={projectId:'test/recognition-pre-erasure-statement-cache',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'};
type Body={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
let clientIp=1;
function http(server:Awaited<ReturnType<typeof createServer>>,path:string,payload:object,cookie?:string){
 return server.fastify.inject({method:'POST',url:path,remoteAddress:'192.0.2.'+(clientIp++),payload,
  headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})}});
}
async function signIn(server:Awaited<ReturnType<typeof createServer>>,user:string,password:string){
 const reply=await http(server,'/auth/sign-in/email',{email:user+'@example.test',password});
 assert.equal(reply.statusCode,200);return reply.cookies.map(c=>c.name+'='+c.value).join('; ');
}
async function make(server:Awaited<ReturnType<typeof createServer>>,cookie:string,generation:string,text:string):Promise<Body>{
 const result=await http(server,'/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);
 assert.equal(result.statusCode,200);return {id:randomUUID(),chatId:result.json().id,chatEpoch:result.json().chatEpoch,generation,globalRevision:0,text};
}
const route=(s:Awaited<ReturnType<typeof createServer>>,cookie:string,b:Body)=>http(s,'/finance/analyzer-task',b,cookie);
async function billing(admin:Pool){
 return (await admin.query(`SELECT
  (SELECT count(*)::int FROM commerce.analyzer_usage) AS uses,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation) AS reservations,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE state='settled') AS settled,
  (SELECT coalesce(sum(settled_atoms),0)::text FROM commerce.ai_cost_reservation) AS atoms`)).rows[0];
}
async function erasure(admin:Pool,b:Body){
 return (await admin.query("SELECT erasure_revision::text AS revision FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2",[owner,b.chatId])).rows[0]?.revision;
}
async function deleted(admin:Pool,b:Body){
 const {rows:[r]}=await admin.query(`SELECT
  (SELECT count(*)::int FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2) AS chat,
  (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2) AS message,
  (SELECT count(*)::int FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2) AS context,
  (SELECT count(*)::int FROM finance.analyzer_task_request WHERE user_id=$1 AND chat_id=$2) AS request,
  (SELECT count(*)::int FROM finance.assistant_run WHERE user_id=$1 AND request_id=$3) AS receipt`,[owner,b.chatId,b.id]);
 assert.deepEqual(r,{chat:0,message:0,context:0,request:0,receipt:0});
}

async function legacyPresent(admin:Pool,user:string,b:Body){
 const {rows:[r]}=await admin.query(`SELECT
  (SELECT count(*)::int FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2) AS chat,
  (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND id=$3) AS message,
  (SELECT count(*)::int FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$3 AND state='completed') AS claim,
  (SELECT count(*)::int FROM finance.analyzer_task_book WHERE user_id=$1 AND chat_id=$2) AS book`,[user,b.chatId,b.id]);
 assert.deepEqual(r,{chat:1,message:1,claim:1,book:1});
}
async function activePin(admin:Pool,b:Body){
 const row=(await admin.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2 AND chat_epoch=$3',
  [owner,b.chatId,b.chatEpoch])).rows[0];
 const pin=row?.conversation;
 assert.ok(isRecognitionCheckpoint(pin));assert.equal(pin.head,b.id);
 return pin;
}
// Internal verification only in the quarantine administration session. No
// restored web app, finance runtime role, password, model or new claim. Lock
// the same rows the regular verifier reads, then always roll back.
async function scopedInspection<T>(admin:Pool,operation:(db:PoolClient)=>Promise<T>){
 const db=await admin.connect();
 try{await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[owner]);return await operation(db);}
 finally{try{await db.query('ROLLBACK');}finally{db.release();}}
}
async function signedRead(admin:Pool,b:Body,pin:RecognitionCheckpoint,key:Uint8Array,trust?:ReturnType<typeof recognitionCalendarTrust>){
 return scopedInspection(admin,async db=>{
  const verify=recognitionPublicationReader({ownerId:owner,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation},key,trust);
  const proof=await verify.readPublicationHead(db,pin);
  if(!proof||!proof.currentLedgerWindowPolicy)return null;
  await verify.guardGlobal(db,proof.expected,proof.inputGlobal);
  const scope=(await db.query(`SELECT w.generation::text,w.revision::text,c.erasure_revision::text,s.epoch::text AS access,a.conversation
   FROM finance.workspace w JOIN finance.analyzer_chat c ON c.user_id=w.user_id
   JOIN identity.security_state s ON s.user_id=w.user_id JOIN finance.assistant_conversation a
    ON (a.user_id,a.chat_id,a.chat_epoch)=(c.user_id,c.id,c.epoch)
   WHERE w.user_id=$1 AND c.id=$2 AND c.epoch=$3 FOR SHARE OF w,c,s,a`,[owner,b.chatId,b.chatEpoch])).rows[0];
  if(!scope||scope.generation!==b.generation||scope.revision!==proof.expected.dataRevision||
   scope.erasure_revision!==proof.expected.erasureRevision||scope.access!==proof.expected.accessRevision||
   !isDeepStrictEqual(scope.conversation,pin))return null;
  assert.equal(proof.stored.reply.result.status,'ok');assert.equal(proof.stored.reply.result.understandingCalls,0);
  // Only a digest of the already verified result leaves this transaction.
  return recognitionDigest(proof.stored.reply.answer);
 });
}
async function present(admin:Pool,user:string,b:Body){
 const {rows:[r]}=await admin.query(`SELECT
  (SELECT count(*)::int FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2) AS chat,
  (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND id=$3) AS message,
  (SELECT count(*)::int FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$3) AS claim,
  (SELECT count(*)::int FROM finance.assistant_run WHERE user_id=$1 AND request_id=$3) AS receipt`,[user,b.chatId,b.id]);
 assert.deepEqual(r,{chat:1,message:1,claim:1,receipt:1});
}
const clock=async(admin:Pool)=>((await admin.query('SELECT clock_timestamp() AS now')).rows[0].now as Date).toISOString();
async function archiveDigest(file:string){
 const info=await stat(file);
 assert.ok(info.size>0&&info.size<16*1024*1024,'bounded synthetic archive expected');
 return createHash('sha256').update(await readFile(file)).digest('hex');
}
async function provisionClosedRoles(admin:Pool){
 for(const role of runtimeRoles){
  await admin.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
 }
}
async function provisionErasureWriter(admin:Pool){
 await admin.query(`CREATE ROLE analyzer_erasure_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  COMMENT ON ROLE analyzer_erasure_writer IS 'CashNeuro: bounded analyzer-chat erasure trigger principal v1'`);
}

test('private-socket pre-erasure PostgreSQL 18 restore preserves and then erases only targeted statement and cache edges',{
 skip:enabled===undefined,timeout:240_000,
},async t=>{
 assert.equal(enabled,'1','explicit pre-erasure statement/cache restore opt-in required');
 assert.ok(serverBin&&clientBin,'supply both explicit PostgreSQL 18 binary directories');
 const [serverDir,clientDir,lib]=await Promise.all([trustedDirectory(serverBin),trustedDirectory(clientBin),
  libraryBin?trustedDirectory(libraryBin):undefined]);
 const dir=await mkdtemp(join(tmpdir(),'cn-recognition-pre-erasure-'));
 const cliScope:CliScope={work:dir,...(lib?{lib}:{}),stops:new Set()},versions:string[]=[];
 let fixture:Awaited<ReturnType<typeof postgresFixture>>|undefined,oldAdmin:Pool|undefined;
 let sourceHttp:Awaited<ReturnType<typeof createServer>>|undefined;
 let legacyHttp:Awaited<ReturnType<typeof createServer>>|undefined;
 const password='Synthetic-restore-'+randomBytes(18).toString('hex'), key=randomBytes(32), secret=token();
 const makeProvider=(pool:Pool)=>createTestAssistantProvider(pool,transportDenied,policy,[owner+'@example.test',foreign+'@example.test']);
 const app=async(provider:ReturnType<typeof makeProvider>,principal=owner)=>{
  return createServer({profile:'finance',pool:provider.pool,baseURL:'https://api.example.test',origin,authSecret:secret,wrappingKey:key,environment:'test',
   assistantProvider:provider,analyzerNextEmails:[principal+'@example.test']},createRecognitionHttpTestRuntime());
 };
 try{
  for(const [name,binaries] of [['postgres',serverDir],['pg_dump',clientDir],['pg_restore',clientDir]] as const){
   const version=/\(PostgreSQL\) (18\.[0-9]+)/u.exec(await cli(cliScope,name,binaries,['--version']))?.[1];
   assert.ok(version);versions.push(version);
  }
  const source=await boot(cliScope,serverDir,'source');
  fixture=await postgresFixture({privateSocket:{directory:source.socket,dataDirectory:source.data,port:source.port}});
  const passwordHash=await hashPassword(password);
  const generation=await seed(fixture.owner,fixture.finance,owner,passwordHash);
  const foreignGeneration=await seed(fixture.owner,fixture.finance,foreign,passwordHash);
  const provider=makeProvider(fixture.finance),calendar=syntheticRecognitionCalendar(provider);
  const trust=recognitionCalendarTrust(provider);assert.ok(trust);
  const statement=await within(fixture.finance,owner,db=>seedSyntheticPurchaseMonth(db,owner,calendar,'01','all'));
  let legacySends=0;
  sourceHttp=await app(provider);
  const cookie=await signIn(sourceHttp,owner,password);
  const ask=await make(sourceHttp,cookie,generation,question), sourceAsk=await route(sourceHttp,cookie,ask);
  assert.equal(sourceAsk.statusCode,200);assert.equal(sourceAsk.json().answer.notice?.code,'ANALYZER_DEPOSIT_RATE_REQUIRED');
  // One additional plain signed chat makes a late third-mark mismatch
  // exercise rollback of both the statement and cache lifecycles.
  const gone=await make(sourceHttp,cookie,generation,question),goneReply=await route(sourceHttp,cookie,gone);
  assert.equal(goneReply.statusCode,200);assert.equal(goneReply.json().answer.notice?.code,'ANALYZER_DEPOSIT_RATE_REQUIRED');
  // Two independent signed C10 publications use the same genuine imported
  // synthetic files. Delete one chat; the other is a scope/isolation canary.
  const alsoGone=await make(sourceHttp,cookie,generation,total);
  const keepStatement=await make(sourceHttp,cookie,generation,total);
  const expectedSigned:string[]=[];
  for(const b of [alsoGone,keepStatement]){
   const reply=await route(sourceHttp,cookie,b);
   assert.equal(reply.statusCode,200);assert.equal(reply.json().result.status,'ok');
   assert.equal(reply.json().answer.analysis.value,'120001');assert.equal(reply.json().result.understandingCalls,0);
   expectedSigned.push(recognitionDigest(reply.json().answer));
  }
  const gonePin=await activePin(fixture.owner,alsoGone),keepPin=await activePin(fixture.owner,keepStatement);
  const beforeLegacyBilling=await billing(fixture.owner);
  assert.deepEqual(beforeLegacyBilling,{uses:0,reservations:0,settled:0,atoms:'0'});
  const assertSignedPresent=async(admin:Pool)=>{
   assert.equal(await signedRead(admin,alsoGone,gonePin,key,trust),expectedSigned[0]);
   assert.equal(await signedRead(admin,keepStatement,keepPin,key,trust),expectedSigned[1]);
  };
  await assertSignedPresent(fixture.owner);

  // The actual durable gate cache is part of the ordinary task prototype.
  // Its isolated test adapter uses an in-process Response, never the network.
  // NextReadCache is process memory and cannot occur in a PostgreSQL archive.
  const fakeLegacyFetch:typeof fetch=async(_url,options)=>{
   const call=JSON.parse(String(options?.body)),input=JSON.parse(call.messages[1].content);
   assert.equal(input.question,legacyQuestion);legacySends++;
   return Response.json({model:'openai/gpt-oss-120b',usage:{prompt_tokens:500,completion_tokens:50,total_tokens:550},
    choices:[{finish_reason:'stop',message:{role:'assistant',tool_calls:[],content:JSON.stringify({
     relevance:'financial',action:'read',metric:{value:'expenses',quote:'расходов'},edits:[{field:'amount',op:'set',
      value:{basis:'absolute_operation',expression:'от 100 до 200 рублей включительно'},quote:'от 100 до 200 рублей включительно'}],
    })}}]});
  };
  legacyHttp=await createServer({profile:'finance',pool:fixture.finance,baseURL:'https://api.example.test',origin,
   authSecret:secret,wrappingKey:key,environment:'test',
   taskProvider:createTestCloudIntentProvider(fixture.finance,fakeLegacyFetch,{...policy,projectId:'test/pre-erasure-parser-cache'})});
  const legacySession=await signIn(legacyHttp,owner,password);
  assert.equal((await http(legacyHttp,'/finance/analyzer-context',{generation},legacySession)).json().revision,0);
  const eraseLegacy=await make(legacyHttp,legacySession,generation,legacyQuestion),keepLegacy=await make(legacyHttp,legacySession,generation,legacyQuestion);
  for(const b of [eraseLegacy,keepLegacy]){
   const reply=await route(legacyHttp,legacySession,b);
   assert.equal(reply.statusCode,200);assert.equal(reply.json().answer.query.metric,'expenses');
   const replay=await route(legacyHttp,legacySession,b);
   assert.equal(replay.statusCode,200);assert.deepEqual(replay.json(),reply.json());
  }
  assert.equal(legacySends,2);
  const originalBilling=await billing(fixture.owner);
  assert.deepEqual({...originalBilling,atoms:BigInt(originalBilling.atoms)>BigInt(beforeLegacyBilling.atoms)},
   {uses:2,reservations:2,settled:2,atoms:true});
  const foreignFixture=await app(makeProvider(fixture.finance),foreign);
  let foreignHead:Body;
  try{
   const another=await signIn(foreignFixture,foreign,password);
   foreignHead=await make(foreignFixture,another,foreignGeneration,question);
   assert.equal((await route(foreignFixture,another,foreignHead)).statusCode,200);
  }finally{await foreignFixture.close();}
  const candidates=[alsoGone,eraseLegacy,gone] as const;
  const edgeSnapshot=(admin:Pool)=>Promise.all(candidates.map(b=>readSyntheticRestoredEdges(admin,owner,b.id)));
  const cacheSnapshot=(admin:Pool,b:Body)=>readSyntheticRestoredCacheDigests(admin,owner,b.id);
  const beforeEdges=await edgeSnapshot(fixture.owner),erasedCache=await cacheSnapshot(fixture.owner,eraseLegacy);
  const intactCache=await cacheSnapshot(fixture.owner,keepLegacy);
  const intactStatement=await readSyntheticRestoredEdges(fixture.owner,owner,keepStatement.id);
  const witnessedEdges=(key:keyof (typeof beforeEdges)[number])=>beforeEdges.reduce((count,row)=>count+row[key].length,0);
  assert.ok(witnessedEdges('transactions')>0,'synthetic transaction lineage must be present before the archive');
  assert.deepEqual(beforeEdges[0]?.statements,statement.files);assert.equal(witnessedEdges('statements'),2);
  assert.deepEqual(beforeEdges[0]?.transactions,[statement.transactionId]);
  assert.deepEqual(beforeEdges[1]?.cache,['gate']);assert.equal(witnessedEdges('cache'),1);
  assert.deepEqual(erasedCache.map(r=>r.step),['gate']);assert.deepEqual(intactCache.map(r=>r.step),['gate']);
  assert.deepEqual(intactStatement.statements,statement.files);
  const assertRetainedCanaries=async(admin:Pool)=>{
   await present(admin,owner,ask);await present(admin,foreign,foreignHead);
   await present(admin,owner,keepStatement);await legacyPresent(admin,owner,keepLegacy);
   assert.deepEqual(await readSyntheticRestoredEdges(admin,owner,keepStatement.id),intactStatement);
   assert.deepEqual(await cacheSnapshot(admin,keepLegacy),intactCache);
   assert.equal(await signedRead(admin,keepStatement,keepPin,key,trust),expectedSigned[1]);
  };
  const assertRestoredEdges=async(admin:Pool)=>{
   assert.ok(isDeepStrictEqual(await edgeSnapshot(admin),beforeEdges),'restored dependent rows must match the captured synthetic edges');
   await legacyPresent(admin,owner,eraseLegacy);
   assert.deepEqual(await cacheSnapshot(admin,eraseLegacy),erasedCache);
   await assertSignedPresent(admin);
   await assertRetainedCanaries(admin);
  };
  const assertClearedEdges=async(admin:Pool)=>{
   assert.ok((await edgeSnapshot(admin)).every(r=>!r.transactions.length&&!r.statements.length&&!r.cache.length),
    'synthetic dependency and cache rows must be absent after committed erasure');
   assert.deepEqual(await cacheSnapshot(admin,eraseLegacy),[]);
   assert.equal(await signedRead(admin,alsoGone,gonePin,key,trust),null);
   assert.equal(await scopedInspection(admin,db=>readOwnedLegacyAnalyzerMessage(db,owner,eraseLegacy.id,eraseLegacy.chatId)),null);
   await assertRetainedCanaries(admin);
  };
  const oldArchive=join(dir,'before-erasure.dump');
  const database=(await fixture.owner.query('SELECT current_database() AS name')).rows[0].name as string;
  assert.match(database,/^finance_security_test_[a-f0-9]{16}$/u);
  const beforeAt=await clock(fixture.owner);
  await cli(cliScope,'pg_dump',clientDir,[...switches(source,database),'--format=custom','--file='+oldArchive]);
  const beforeSha=await archiveDigest(oldArchive);
  // Source-side fixture ledger outside the archive. Marks are emitted only
  // after real committed, full lifetime deletes and cascade confirmation.
  const marks:SyntheticErasureMark[]=[];
  for(const candidate of candidates){
   const priorErasureRevision=await erasure(fixture.owner,candidate);
   assert.equal(typeof priorErasureRevision,'string');
   assert.equal((await http(sourceHttp,'/finance/analyzer-chat',{id:candidate.chatId,delete:true},cookie)).statusCode,200);
   await deleted(fixture.owner,candidate);
   marks.push({kind:'chat_lifetime_delete',sequence:41+marks.length,ownerId:owner,generation:candidate.generation,
    chatId:candidate.chatId,chatEpoch:candidate.chatEpoch,priorErasureRevision,erasedAt:await clock(fixture.owner)});
  }
  await assertClearedEdges(fixture.owner);
  const window={archiveSha256:beforeSha,beforeAt,throughAt:await clock(fixture.owner),offset:40,through:43};
  const journal={...window,version:'synthetic-recognition-erasure/1' as const,marks};
  const fixtureJournalKey=randomBytes(32),signed=signSyntheticErasureWindow(journal,fixtureJournalKey);
  await sourceHttp.close();sourceHttp=undefined;
  await legacyHttp.close();legacyHttp=undefined;
  assert.deepEqual(await billing(fixture.owner),originalBilling);
  await fixture.close();fixture=undefined;
  await source.stop();
  const old=await boot(cliScope,serverDir,'old-archive');
  oldAdmin=new pg.Pool(connection(old));
  const quarantine='synthetic_recognition_pre_erasure';
  await oldAdmin.query('CREATE DATABASE synthetic_recognition_pre_erasure');
  await provisionClosedRoles(oldAdmin);
  await provisionErasureWriter(oldAdmin);
  await oldAdmin.query('REVOKE CONNECT ON DATABASE synthetic_recognition_pre_erasure FROM PUBLIC,finance_api,control_api,mail_finance,mail_control');
  await oldAdmin.end();oldAdmin=new pg.Pool(connection(old,quarantine));
  const recheckedArchive=await archiveDigest(oldArchive);
  assert.equal(recheckedArchive,beforeSha);
  const denyRuntime=async()=>{
   await assertSyntheticPreArchiveClosed(oldAdmin!);
   for(const role of runtimeRoles){
    const reader=new pg.Pool(connection(old,quarantine,role));
    try{await assert.rejects(reader.query('SELECT 1'),e=>(e as {code?:string}).code==='28000');}
    finally{await reader.end();}
   }
  };
  await denyRuntime();
  await cli(cliScope,'pg_restore',clientDir,[...switches(old,quarantine),'--exit-on-error','--single-transaction',oldArchive]);
  await denyRuntime();
  await assertSyntheticRestoredErasureWriterACL(oldAdmin);
  for(const b of [gone,alsoGone])await present(oldAdmin,owner,b);
  await assertRestoredEdges(oldAdmin);
  assert.equal(await signedRead(oldAdmin,alsoGone,gonePin,key),null,'the recovered database cannot supply the live calendar issuer');
  const [first,second,third]=marks;
  assert.ok(first&&second&&third);
  const apply=(payload:unknown,key=fixtureJournalKey,archiveHash=recheckedArchive)=>applySyntheticPreArchiveErasure(oldAdmin!,payload,window,archiveHash,key);
  const rejected=/SYNTHETIC_RESTORE_ERASURE_JOURNAL_INVALID/u;
  const overbroad={...second,text:'forbidden field'};
  for(const [proof,verifyKey,archiveHash] of [
   [undefined,fixtureJournalKey,recheckedArchive],
   [signed,randomBytes(32),recheckedArchive],
   [signed,fixtureJournalKey,'f'.repeat(64)],
   [signSyntheticErasureWindow({...journal,through:41,marks:[first]},fixtureJournalKey),fixtureJournalKey,recheckedArchive],
   [signSyntheticErasureWindow({...journal,marks:[second,first,third]},fixtureJournalKey),fixtureJournalKey,recheckedArchive],
   [signSyntheticErasureWindow({...journal,marks:[first,overbroad,third]},fixtureJournalKey),fixtureJournalKey,recheckedArchive],
  ] as const)await assert.rejects(apply(proof,verifyKey,archiveHash),rejected);
  // A mismatch in the middle must roll back the statement-dependent
  // deletion. A late mismatch must roll back statement and cache together.
  for(const altered of [
   [first,{...second,chatEpoch:randomUUID()},third],
   [first,second,{...third,chatEpoch:randomUUID()}],
  ]){
   const wrong=signSyntheticErasureWindow({...journal,marks:altered},fixtureJournalKey);
   await assert.rejects(apply(wrong),/SYNTHETIC_RESTORE_ERASURE_SCOPE_CHANGED/u);
   for(const b of [gone,alsoGone])await present(oldAdmin,owner,b);
   await assertRestoredEdges(oldAdmin);
   await denyRuntime();
  }
  assert.deepEqual(await apply(signed),{applied:3,runtime:'closed'});
  for(const b of candidates)await deleted(oldAdmin,b);
  await assertClearedEdges(oldAdmin);
  await assert.rejects(apply(signed),/SYNTHETIC_RESTORE_ERASURE_SCOPE_CHANGED/u);
  await assertRetainedCanaries(oldAdmin);
  assert.deepEqual(await billing(oldAdmin),originalBilling);
  await denyRuntime(); // This does not authorize application boot or replay.
  await assertSyntheticRestoredErasureWriterACL(oldAdmin);
  await oldAdmin.end();oldAdmin=undefined;await old.stop();
  const edgeCoverage=(kind:keyof (typeof beforeEdges)[number])=>witnessedEdges(kind)||'NOT_COVERED';
  t.diagnostic('PRE_ERASURE_STATEMENT_CACHE_SYNTHETIC_APPLIED_RUNTIME_CLOSED; REAL_JOURNAL_RETENTION_ACCESS_ACCOUNTING_NOT_ATTESTED; PG_VERSIONS='+versions.join('/')+
   '; RESTORED_ERASURE_WRITER_ACL_VERIFIED; PREEXISTING_EDGE_COUNTS=transactions:'+edgeCoverage('transactions')+
   ',statements:'+edgeCoverage('statements')+',cache:'+edgeCoverage('cache')+
   '; QUARANTINED_SIGNED_READER_AND_CACHE_CANARIES_VERIFIED; PROCESS_LOCAL_RESULT_CACHE_NOT_COVERED');

 }finally{
  await Promise.allSettled([sourceHttp?.close(),legacyHttp?.close(),fixture?.close(),oldAdmin?.end()]);
  const stopped=await Promise.allSettled([...cliScope.stops].map(stop=>stop()));
  assert.ok(stopped.every(result=>result.status==='fulfilled'),'SYNTHETIC_POSTGRES_CLUSTERS_MUST_STOP');
  await rm(dir,{recursive:true,force:true});
 }
});
