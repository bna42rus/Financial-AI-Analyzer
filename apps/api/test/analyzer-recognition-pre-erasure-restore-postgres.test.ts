/** Independent opt-in private-socket proof for a synthetic pre-erasure
 * PostgreSQL 18 archive. The restored application remains offline. Do not
 * share a database, credentials, or environment with any other restore. */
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
import { recognitionContract } from '../src/analyzer-recognition-dispatch.ts';
import { createRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import type { RecognitionCertificate } from '../src/analyzer-recognition-dispatch.ts';
import { seedAnalyzerStandardLedger } from '../src/analyzer-standard-ledger.ts';
import { completionEndpoints } from '../src/benchmark-transport.ts';
import { hashPassword, token } from '../src/crypto.ts';
import { prepareFinance } from '../src/finance.ts';
import { createServer } from '../src/server.ts';
import { postgresFixture } from './postgres.ts';
import { applySyntheticPreArchiveErasure,assertSyntheticPreArchiveClosed,assertSyntheticRestoredErasureWriterACL,
 readSyntheticRestoredEdges,signSyntheticErasureWindow } from './recognition-pre-archive-erasure-fixture.ts';
import type { SyntheticErasureMark } from './recognition-pre-archive-erasure-fixture.ts';

const enabled=process.env.CASHNEURO_PRE_ERASURE_RESTORE_TEST;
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
const total='Доходы за октябрь 2026 года';
const metered='Какая сумма доходов за октябрь 2026 года; подача ответа: «читаю на бегу»';
const origin='https://app.example.test';
const policy={projectId:'test/recognition-pre-erasure-cli-restore',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'};
type Body={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
function runtime(provider:ReturnType<typeof createTestAssistantProvider>,onSend:()=>Promise<void>){
 const certificate:RecognitionCertificate={contract:recognitionContract,primaryProfileId:'synthetic-restore',revision:'fixed-synthetic-restore',
  provider:'cloud',endpoint:completionEndpoints.cloud,model:provider.model.bound.modelVersion,counterId:'restore-exact-synthetic',
  templateHash:'restore-template-synthetic',deploymentScope:'test',pathMaxRequestBytes:262144,maxRequestBytes:262144,
  contextLimit:32768,outputLimit:1800,p95Ms:200,timeoutMs:5000,features:[],price:provider.policy.price};
 return createRecognitionHttpTestRuntime({
  certificate,async countTokens(_body,wireDigest,active){
   return {wireDigest,model:active.model,counterId:active.counterId,templateHash:active.templateHash,inputBound:3000,method:'exact'};
  },async complete(body){
   const transport=JSON.parse(body), request=JSON.parse(transport.messages[1].content);
   assert.equal(request.original,metered);await onSend();
   const task={action:'compute',subject:'report',operation:'sum',parameters:{'analysis.metric':'income'},
    conditions:{rows:{field:'period',op:'eq',value:{start:'2026-10-01',end:'2026-11-01'}}},
    presentation:{format:'text',detail:'short'}};
   return Response.json({model:certificate.model,choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify({tasks:[task]})}}],
    usage:{prompt_tokens:1200,completion_tokens:40,total_tokens:1240}});
  },
 });
}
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

test('private-socket pre-erasure PostgreSQL 18 restore applies only authenticated synthetic chat lifetime marks',{
 skip:enabled===undefined,timeout:240_000,
},async t=>{
 assert.equal(enabled,'1','explicit pre-erasure restore opt-in required');
 assert.ok(serverBin&&clientBin,'supply both explicit PostgreSQL 18 binary directories');
 const [serverDir,clientDir,lib]=await Promise.all([trustedDirectory(serverBin),trustedDirectory(clientBin),
  libraryBin?trustedDirectory(libraryBin):undefined]);
 const dir=await mkdtemp(join(tmpdir(),'cn-recognition-pre-erasure-'));
 const cliScope:CliScope={work:dir,...(lib?{lib}:{}),stops:new Set()},versions:string[]=[];
 let fixture:Awaited<ReturnType<typeof postgresFixture>>|undefined,oldAdmin:Pool|undefined;
 let sourceHttp:Awaited<ReturnType<typeof createServer>>|undefined;
 const password='Synthetic-restore-'+randomBytes(18).toString('hex'), key=randomBytes(32), secret=token();
 const app=async(pool:Pool,wrappingKey:Buffer,onSend:()=>Promise<void>,principal=owner)=>{
  const provider=createTestAssistantProvider(pool,transportDenied,policy,[owner+'@example.test',foreign+'@example.test']);
  return createServer({profile:'finance',pool,baseURL:'https://api.example.test',origin,authSecret:secret,wrappingKey,environment:'test',
   assistantProvider:provider,analyzerNextEmails:[principal+'@example.test']},runtime(provider,onSend));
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
  let sends=0;
  sourceHttp=await app(fixture.finance,key,async()=>{sends++;});
  const cookie=await signIn(sourceHttp,owner,password);
  const ask=await make(sourceHttp,cookie,generation,question), sourceAsk=await route(sourceHttp,cookie,ask);
  assert.equal(sourceAsk.statusCode,200);assert.equal(sourceAsk.json().answer.notice?.code,'ANALYZER_DEPOSIT_RATE_REQUIRED');
  // One of the deleted lifetimes incurred synthetic usage; it must not be
  // refunded or counted a second time by deleting its restored receipt.
  const gone=await make(sourceHttp,cookie,generation,metered);
  const meteredReply=await route(sourceHttp,cookie,gone);
  assert.equal(meteredReply.statusCode,200);assert.equal(meteredReply.json().answer.mode,'ai');
  assert.equal(meteredReply.json().result.understandingCalls,1);assert.equal(sends,1);
  const alsoGone=await make(sourceHttp,cookie,generation,total);
  assert.equal((await route(sourceHttp,cookie,alsoGone)).statusCode,200);
  const originalBilling=await billing(fixture.owner);
  assert.deepEqual({...originalBilling,atoms:BigInt(originalBilling.atoms)>0n},{uses:1,reservations:1,settled:1,atoms:true});
  const foreignFixture=await app(fixture.finance,key,transportDenied,foreign);
  let foreignHead:Body;
  try{
   const another=await signIn(foreignFixture,foreign,password);
   foreignHead=await make(foreignFixture,another,foreignGeneration,question);
   assert.equal((await route(foreignFixture,another,foreignHead)).statusCode,200);
  }finally{await foreignFixture.close();}
  const candidates=[gone,alsoGone] as const;
  const edgeSnapshot=(admin:Pool)=>Promise.all(candidates.map(b=>readSyntheticRestoredEdges(admin,owner,b.id)));
  const beforeEdges=await edgeSnapshot(fixture.owner);
  const witnessedEdges=(key:keyof (typeof beforeEdges)[number])=>beforeEdges.reduce((count,row)=>count+row[key].length,0);
  assert.ok(witnessedEdges('transactions')>0,'synthetic transaction lineage must be present before the archive');
  const assertRestoredEdges=async(admin:Pool)=>{
   assert.ok(isDeepStrictEqual(await edgeSnapshot(admin),beforeEdges),'restored dependent rows must match the captured synthetic edges');
  };
  const assertClearedEdges=async(admin:Pool)=>{
   assert.ok((await edgeSnapshot(admin)).every(r=>!r.transactions.length&&!r.statements.length&&!r.cache.length),
    'synthetic dependency and cache rows must be absent after committed erasure');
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
  const window={archiveSha256:beforeSha,beforeAt,throughAt:await clock(fixture.owner),offset:40,through:42};
  const journal={...window,version:'synthetic-recognition-erasure/1' as const,marks};
  const fixtureJournalKey=randomBytes(32),signed=signSyntheticErasureWindow(journal,fixtureJournalKey);
  await sourceHttp.close();sourceHttp=undefined;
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
  for(const b of candidates)await present(oldAdmin,owner,b);
  await assertRestoredEdges(oldAdmin);
  const [first,second]=marks;
  assert.ok(first&&second);
  const apply=(payload:unknown,key=fixtureJournalKey,archiveHash=recheckedArchive)=>applySyntheticPreArchiveErasure(oldAdmin!,payload,window,archiveHash,key);
  const rejected=/SYNTHETIC_RESTORE_ERASURE_JOURNAL_INVALID/u;
  const overbroad={...second,text:'forbidden field'};
  for(const [proof,verifyKey,archiveHash] of [
   [undefined,fixtureJournalKey,recheckedArchive],
   [signed,randomBytes(32),recheckedArchive],
   [signed,fixtureJournalKey,'f'.repeat(64)],
   [signSyntheticErasureWindow({...journal,through:41,marks:[first]},fixtureJournalKey),fixtureJournalKey,recheckedArchive],
   [signSyntheticErasureWindow({...journal,marks:[second,first]},fixtureJournalKey),fixtureJournalKey,recheckedArchive],
   [signSyntheticErasureWindow({...journal,marks:[first,overbroad]},fixtureJournalKey),fixtureJournalKey,recheckedArchive],
  ] as const)await assert.rejects(apply(proof,verifyKey,archiveHash),rejected);
  // First erase would succeed, but second scope mismatch must roll back both.
  const wrong=signSyntheticErasureWindow({...journal,marks:[first,{...second,chatEpoch:randomUUID()}]},fixtureJournalKey);
  await assert.rejects(apply(wrong),/SYNTHETIC_RESTORE_ERASURE_SCOPE_CHANGED/u);
  for(const b of candidates)await present(oldAdmin,owner,b);
  await assertRestoredEdges(oldAdmin);
  await denyRuntime();
  assert.deepEqual(await apply(signed),{applied:2,runtime:'closed'});
  for(const b of candidates)await deleted(oldAdmin,b);
  await assertClearedEdges(oldAdmin);
  await assert.rejects(apply(signed),/SYNTHETIC_RESTORE_ERASURE_SCOPE_CHANGED/u);
  await present(oldAdmin,owner,ask);
  await present(oldAdmin,foreign,foreignHead);
  assert.deepEqual(await billing(oldAdmin),originalBilling);
  await denyRuntime(); // This does not authorize application boot or replay.
  await assertSyntheticRestoredErasureWriterACL(oldAdmin);
  await oldAdmin.end();oldAdmin=undefined;await old.stop();
  const edgeCoverage=(kind:keyof (typeof beforeEdges)[number])=>witnessedEdges(kind)||'NOT_COVERED';
  t.diagnostic('PRE_ERASURE_SYNTHETIC_CHAT_LIFETIMES_APPLIED_RUNTIME_CLOSED; REAL_JOURNAL_RETENTION_ACCESS_ACCOUNTING_NOT_ATTESTED; PG_VERSIONS='+versions.join('/')+
   '; RESTORED_ERASURE_WRITER_ACL_VERIFIED; PREEXISTING_EDGE_COUNTS=transactions:'+edgeCoverage('transactions')+
   ',statements:'+edgeCoverage('statements')+',cache:'+edgeCoverage('cache'));

 }finally{
  await Promise.allSettled([sourceHttp?.close(),fixture?.close(),oldAdmin?.end()]);
  const stopped=await Promise.allSettled([...cliScope.stops].map(stop=>stop()));
  assert.ok(stopped.every(result=>result.status==='fulfilled'),'SYNTHETIC_POSTGRES_CLUSTERS_MUST_STOP');
  await rm(dir,{recursive:true,force:true});
 }
});
