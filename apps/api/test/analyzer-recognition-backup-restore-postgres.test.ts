/** Explicit local-only proof: PostgreSQL 18 logical backup and fresh-cluster
 * restore with synthetic keys/actors. Pre-archive deletion reconciliation,
 * KMS, backup storage and any production restore remain out of scope. */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm, stat } from 'node:fs/promises';
import { createServer as tcpServer } from 'node:net';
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
import { acceptObservation, editFinance, financeView, importEpoch, prepareFinance } from '../src/finance.ts';
import { seedSyntheticPurchaseMonth } from './recognition-synthetic-purchase.ts';
import { syntheticRecognitionCalendar } from './recognition-synthetic-window-evidence.ts';
import { createServer } from '../src/server.ts';
import { postgresFixture } from './postgres.ts';

const serverBin=process.env.CASHNEURO_RESTORE_TEST_SERVER_BIN;
const clientBin=process.env.CASHNEURO_RESTORE_TEST_CLIENT_BIN;
const exec=promisify(execFile);
const libraryBin=process.env.CASHNEURO_RESTORE_TEST_LIB_DIR;
type CliScope=Readonly<{work:string;lib?:string;stops:Set<()=>Promise<void>>}>;
const owner='synthetic-restore-owner', foreign='synthetic-restore-foreign';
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
const connection=(port:number,database='postgres',user='postgres')=>({host:'127.0.0.1',port,database,user,password:localPassword,max:4});
function switches(port:number,database:string){
 return ['--host=127.0.0.1','--port='+port,'--username=postgres','--dbname='+database,'--no-password'];
}
async function freePort(){
 const listener=tcpServer();
 const port=await new Promise<number>((resolve,reject)=>{
  listener.once('error',reject);listener.listen(0,'127.0.0.1',()=>{
   const address=listener.address();assert.ok(address&&typeof address!=='string');resolve(address.port);
  });
 });
 await new Promise<void>((resolve,reject)=>listener.close(error=>error?reject(error):resolve()));
 return port;
}
async function boot(scope:CliScope,serverDir:string,name:string){
 const data=join(scope.work,name), port=await freePort();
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
 await cli(scope,'pg_ctl',serverDir,['-D',data,'-l',join(scope.work,name+'.log'),'-o',
  '-h 127.0.0.1 -p '+port+" -k ''",'-w','start']);
 const admin=new pg.Pool(connection(port));
 try{
  const row=(await admin.query("SELECT current_setting('data_directory') AS directory, current_setting('server_version_num') AS version")).rows[0];
  assert.ok(row?.directory===data&&/^18[0-9]{4}$/u.test(row.version),'fresh disposable PostgreSQL 18 required');
 }finally{await admin.end();}
 return {port,stop};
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
const clarification='Ставка вклада: 12% годовых';
const origin='https://app.example.test';
const policy={projectId:'test/recognition-cli-restore',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'};
type Body={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
const next=(b:Body,text:string)=>({...b,id:randomUUID(),text});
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
async function addOwnedExpense(pool:Pool,day:string,minor:string){
 return within(pool,owner,async db=>{
  const workspace=await financeView(db,owner),date={precision:'day' as const,date:day};
  const {transactionId}=await acceptObservation(db,owner,importEpoch(workspace),randomUUID(),null,{
   accountId:workspace.accounts[0]!.id,operationDate:date,postedDate:date,amountMinor:minor,currency:'RUB',
   merchantText:'Synthetic restore purchase',description:'Synthetic accounting input',bankCategory:'Synthetic category',
   bankRefHmac:null,versions:{parser:'synthetic-restore-input',normalizer:'1',sanitizer:'1'},
  },'purchase');
  const current=await financeView(db,owner);
  await editFinance(db,owner,{actionId:randomUUID(),generation:current.generation,revision:current.revision,
   intent:{kind:'operation',id:transactionId,patch:{role:'expense',categoryId:null,subcategoryId:null}}});
  return transactionId;
 });
}
async function openedTranscript(s:Awaited<ReturnType<typeof createServer>>,cookie:string,b:Body,deniedMinor?:string){
 const r=await http(s,'/finance/analyzer-state',{chatId:b.chatId},cookie);
 if(deniedMinor!==undefined){
  assert.ok(!r.body.includes(deniedMinor));
  assert.doesNotMatch(r.body,/1\s?200,01 ₽|7\s?400,00 ₽/u);
  if(r.statusCode===404){assert.deepEqual(r.json(),{code:'NOT_FOUND'});return {shown:undefined,status:404};}
 }
 assert.equal(r.statusCode,200,r.body);
 const shown=r.json().chats.find((c:{id:string})=>c.id===b.chatId)?.messages.find((m:{id:string})=>m.id===b.id);
 return {shown,status:200};
}
async function storedLineage(admin:Pool,id:string){
 const {rows:[r]}=await admin.query(`SELECT t.expected->>'dataRevision' AS revision,
   (SELECT count(*)::int FROM finance.analyzer_message m WHERE (m.user_id,m.id)=(t.user_id,t.id)) AS message,
   (SELECT count(*)::int FROM finance.assistant_run a WHERE (a.user_id,a.request_id)=(t.user_id,t.id)) AS receipt,
   ARRAY(SELECT d.transaction_id FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS operations,
   ARRAY(SELECT d.file_id FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS statements
  FROM finance.analyzer_task_request t WHERE (t.user_id,t.id)=($1,$2)`,[owner,id]);
 return r as {revision?:string;message:number;receipt:number;operations:string[];statements:string[]}|undefined;
}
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

test('disposable PostgreSQL 18 CLI restore preserves C06, billing, signed refresh authority and post-erasure denial',{
 skip:!serverBin&&!clientBin,timeout:240_000,
},async t=>{
 assert.ok(serverBin&&clientBin,'supply both explicit PostgreSQL 18 binary directories');
 const [serverDir,clientDir,lib]=await Promise.all([trustedDirectory(serverBin),trustedDirectory(clientBin),
  libraryBin?trustedDirectory(libraryBin):undefined]);
 const dir=await mkdtemp(join(tmpdir(),'cn-recognition-cli-restore-'));
 const cliScope:CliScope={work:dir,...(lib?{lib}:{}),stops:new Set()},versions:string[]=[];
 const previousTestUrl=process.env.SECURITY_TEST_DATABASE_URL;
 let source:Awaited<ReturnType<typeof boot>>|undefined,target:Awaited<ReturnType<typeof boot>>|undefined;
 let fixture:Awaited<ReturnType<typeof postgresFixture>>|undefined,admin:Pool|undefined,finance:Pool|undefined;
 let sourceHttp:Awaited<ReturnType<typeof createServer>>|undefined,targetHttp:Awaited<ReturnType<typeof createServer>>|undefined;
 let sourceRefreshHttp:Awaited<ReturnType<typeof createServer>>|undefined,targetRefreshHttp:Awaited<ReturnType<typeof createServer>>|undefined;

 const password='Synthetic-restore-'+randomBytes(18).toString('hex'), key=randomBytes(32), secret=token();
 let sourceCalendar:ReturnType<typeof syntheticRecognitionCalendar>|undefined;
 const app=async(pool:Pool,wrappingKey:Buffer,onSend:()=>Promise<void>,principal=owner,refreshMode?:'source-calendar'|'current-only')=>{
  const provider=createTestAssistantProvider(pool,transportDenied,policy,[owner+'@example.test',foreign+'@example.test']);
  if(refreshMode==='source-calendar')sourceCalendar=syntheticRecognitionCalendar(provider);

  return createServer({profile:'finance',pool,baseURL:'https://api.example.test',origin,authSecret:secret,wrappingKey,environment:'test',
   assistantProvider:provider,analyzerNextEmails:[principal+'@example.test']},refreshMode?createRecognitionHttpTestRuntime():runtime(provider,onSend));
 };
 try{
  for(const [name,binaries] of [['postgres',serverDir],['pg_dump',clientDir],['pg_restore',clientDir]] as const){
   const version=/\(PostgreSQL\) (18\.[0-9]+)/u.exec(await cli(cliScope,name,binaries,['--version']))?.[1];
   assert.ok(version);versions.push(version);
  }
  source=await boot(cliScope,serverDir,'source');
  process.env.SECURITY_TEST_DATABASE_URL='postgresql://postgres:'+localPassword+'@127.0.0.1:'+source.port+'/postgres';
  fixture=await postgresFixture();
  const passwordHash=await hashPassword(password);
  const generation=await seed(fixture.owner,fixture.finance,owner,passwordHash);
  await seed(fixture.owner,fixture.finance,foreign,passwordHash);
  let sends=0;
  sourceHttp=await app(fixture.finance,key,async()=>{sends++;});
  const cookie=await signIn(sourceHttp,owner,password);
  sourceRefreshHttp=await app(fixture.finance,key,transportDenied,owner,'source-calendar');
  const sourceRefreshCookie=await signIn(sourceRefreshHttp,owner,password);
  // The source test issuer is deliberately not in the database archive and
  // is never attached to the restored runtime. Check both kinds of evidence.
  const sourceProof=sourceCalendar;assert.ok(sourceProof);
  const retainedCertificate=await within(fixture.finance,owner,db=>seedSyntheticPurchaseMonth(db,owner,sourceProof,'01','all'));
  const cancelledCertificate=await within(fixture.finance,owner,db=>seedSyntheticPurchaseMonth(db,owner,sourceProof,'03','all'));
  const read=async(s:Awaited<ReturnType<typeof createServer>>,session:string,request:Body)=>{
   const response=await route(s,session,request);assert.equal(response.statusCode,200,response.body);return response.json();
  };
  const initial=await make(sourceRefreshHttp,sourceRefreshCookie,generation,'Расходы за октябрь 2026'),initialAnswer=await read(sourceRefreshHttp,sourceRefreshCookie,initial);
  assert.equal(initialAnswer.result.status,'partial');assert.equal(initialAnswer.answer.analysis.value,'610000');
  const beforeDump=await addOwnedExpense(fixture.finance,'2026-10-30','-1234');
  const currentRefresh=next(initial,'Обнови этот расчёт'),refreshed=await read(sourceRefreshHttp,sourceRefreshCookie,currentRefresh);
  assert.equal(refreshed.result.status,'partial');assert.equal(refreshed.answer.analysis.value,'611234');
  assert.deepEqual(refreshed.answer.query,initialAnswer.answer.query);assert.equal(refreshed.result.understandingCalls,0);
  const lineageBefore=await storedLineage(fixture.owner,currentRefresh.id);
  assert.ok(lineageBefore?.operations.includes(beforeDump));assert.equal(lineageBefore?.receipt,1);
  const exactParent=await make(sourceRefreshHttp,sourceRefreshCookie,generation,'Расходы за январь 2024');
  assert.equal((await read(sourceRefreshHttp,sourceRefreshCookie,exactParent)).result.status,'ok');
  const exactRefresh=next(exactParent,'Пересчитай тот же отчёт');
  const exactAnswer=await read(sourceRefreshHttp,sourceRefreshCookie,exactRefresh);
  assert.equal(exactAnswer.result.status,'ok');assert.equal(exactAnswer.answer.analysis.value,'120001');
  const exactBefore=await storedLineage(fixture.owner,exactRefresh.id);
  assert.deepEqual(exactBefore?.statements,retainedCertificate.files);
  const revokedParent=await make(sourceRefreshHttp,sourceRefreshCookie,generation,'Расходы за март 2024');
  assert.equal((await read(sourceRefreshHttp,sourceRefreshCookie,revokedParent)).result.status,'ok');
  const revokedRefresh=next(revokedParent,'Обнови этот отчёт');
  assert.equal((await read(sourceRefreshHttp,sourceRefreshCookie,revokedRefresh)).result.status,'ok');
  await within(fixture.finance,owner,db=>db.query(
   'UPDATE finance.ingestion_file SET cancelled_at=clock_timestamp(),file_hmac=NULL,statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2',
   [owner,cancelledCertificate.emptyFile]));
  assert.equal((await route(sourceRefreshHttp,sourceRefreshCookie,revokedRefresh)).statusCode,409);
  const erasedParent=await make(sourceRefreshHttp,sourceRefreshCookie,generation,'Расходы за ноябрь 2026');
  assert.equal((await read(sourceRefreshHttp,sourceRefreshCookie,erasedParent)).answer.analysis.value,'740000');
  const erasedRefresh=next(erasedParent,'Обнови этот расчёт');
  assert.equal((await read(sourceRefreshHttp,sourceRefreshCookie,erasedRefresh)).answer.analysis.value,'740000');
  await within(fixture.finance,owner,async db=>{
   assert.equal((await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner,erasedParent.id])).rowCount,1);
  });
  assert.equal((await route(sourceRefreshHttp,sourceRefreshCookie,erasedRefresh)).statusCode,409);
  assert.deepEqual(await billing(fixture.owner),{uses:0,reservations:0,settled:0,atoms:'0'});
  const ask=await make(sourceHttp,cookie,generation,question), sourceAsk=await route(sourceHttp,cookie,ask);
  assert.equal(sourceAsk.statusCode,200);assert.equal(sourceAsk.json().answer.notice?.code,'ANALYZER_DEPOSIT_RATE_REQUIRED');
  const paid=await make(sourceHttp,cookie,generation,metered), sourcePaid=await route(sourceHttp,cookie,paid);
  assert.equal(sourcePaid.statusCode,200);assert.equal(sourcePaid.json().answer.mode,'ai');
  assert.equal(sourcePaid.json().result.understandingCalls,1);assert.equal(sends,1);
  const originalBilling=await billing(fixture.owner);
  assert.deepEqual({...originalBilling,atoms:BigInt(originalBilling.atoms)>0n},{uses:1,reservations:1,settled:1,atoms:true});
  const older=await make(sourceHttp,cookie,generation,total);
  assert.equal((await route(sourceHttp,cookie,older)).statusCode,200);
  const fenced=next(older,question), active=await route(sourceHttp,cookie,fenced);
  assert.equal(active.statusCode,200);assert.equal(active.json().answer.notice?.code,'ANALYZER_DEPOSIT_RATE_REQUIRED');
  assert.equal(await erasure(fixture.owner,fenced),'0');
  await within(fixture.finance,owner,async db=>{
   const erased=await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner,older.id]);
   assert.equal(erased.rowCount,1);
  });
  assert.equal(await erasure(fixture.owner,fenced),'1');
  assert.equal((await route(sourceHttp,cookie,fenced)).statusCode,409);
  const gone=await make(sourceHttp,cookie,generation,question);
  assert.equal((await route(sourceHttp,cookie,gone)).statusCode,200);
  assert.equal((await http(sourceHttp,'/finance/analyzer-chat',{id:gone.chatId,delete:true},cookie)).statusCode,200);
  await deleted(fixture.owner,gone);
  const archive=join(dir,'fixture.dump');
  const database=(await fixture.owner.query('SELECT current_database() AS name')).rows[0].name as string;
  assert.match(database,/^finance_security_test_[a-f0-9]{16}$/u);
  await sourceHttp.close();sourceHttp=undefined;
  await sourceRefreshHttp.close();sourceRefreshHttp=undefined;
  await cli(cliScope,'pg_dump',clientDir,[...switches(source.port,database),'--format=custom','--file='+archive]);
  assert.ok((await stat(archive)).size>0);
  await fixture.close();fixture=undefined;
  await source.stop();source=undefined;
  target=await boot(cliScope,serverDir,'target');
  admin=new pg.Pool(connection(target.port));
  await admin.query('CREATE DATABASE synthetic_recognition_restored');
  for(const role of ['finance_api','control_api','mail_finance','mail_control'] as const){
   await admin.query(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS`);
  }
  const databaseTarget='synthetic_recognition_restored';
  const restore=()=>cli(cliScope,'pg_restore',clientDir,[...switches(target!.port,databaseTarget),'--exit-on-error','--single-transaction',archive]);
  await assert.rejects(restore(),error=>(error as {missingWriter?:boolean}).missingWriter===true);
  await admin.query(`CREATE ROLE analyzer_erasure_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
   COMMENT ON ROLE analyzer_erasure_writer IS 'CashNeuro: bounded analyzer-chat erasure trigger principal v1'`);
  await restore();
  await admin.end();admin=new pg.Pool(connection(target.port,databaseTarget));
  finance=new pg.Pool(connection(target.port,databaseTarget,'finance_api'));
  const {rows:[acl]}=await admin.query(`SELECT r.rolcanlogin AS login,r.rolbypassrls AS bypass,r.rolsuper AS superuser,r.rolinherit AS inherit,
   p.prosecdef AS definer,p.proowner=r.oid AS owner,
   has_table_privilege(r.rolname,'finance.analyzer_message','SELECT') AS read_message,
   has_column_privilege('finance_api','finance.analyzer_chat','erasure_revision','UPDATE') AS update_counter,
   has_function_privilege('finance_api',p.oid,'EXECUTE') AS execute_trigger,
   pg_has_role('finance_api',r.oid,'MEMBER') AS member
   FROM pg_roles r CROSS JOIN pg_proc p WHERE rolname='analyzer_erasure_writer' AND p.oid='finance.advance_analyzer_chat_erasure_revision()'::regprocedure`);
  assert.deepEqual(acl,{login:false,bypass:false,superuser:false,inherit:false,definer:true,owner:true,
   read_message:false,update_counter:false,execute_trigger:false,member:false});
  assert.equal(await erasure(admin,fenced),'1');
  assert.equal((await admin.query('SELECT id FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner,older.id])).rowCount,0);
  await deleted(admin,gone);
  assert.deepEqual(await billing(admin),originalBilling);
  targetHttp=await app(finance,key,transportDenied);
  const restoredCookie=await signIn(targetHttp,owner,password);
  targetRefreshHttp=await app(finance,key,transportDenied,owner,'current-only');
  const restoredRefreshCookie=await signIn(targetRefreshHttp,owner,password);
  const restoredCurrent=await read(targetRefreshHttp,restoredRefreshCookie,currentRefresh);
  assert.equal(restoredCurrent.result.replayed,true);assert.equal(restoredCurrent.result.understandingCalls,0);
  assert.deepEqual(restoredCurrent.answer,refreshed.answer);
  assert.deepEqual(await storedLineage(admin,currentRefresh.id),lineageBefore,'restore must keep the original receipt and lineage');
  const {shown:currentShown}=await openedTranscript(targetRefreshHttp,restoredRefreshCookie,currentRefresh);
  assert.equal(currentShown?.recognitionDisplay.kind,'current_verified');assert.deepEqual(currentShown?.answer,refreshed.answer);
  assert.deepEqual(await storedLineage(admin,exactRefresh.id),exactBefore,'post-erasure restore preserves rows, not process-issued proof');
  const activeCertFiles=(await admin.query('SELECT count(*)::int AS n FROM finance.ingestion_file WHERE user_id=$1 AND id=ANY($2::uuid[]) AND NOT blocked AND cancelled_at IS NULL',
   [owner,retainedCertificate.files])).rows[0].n;
  assert.equal(activeCertFiles,retainedCertificate.files.length);
  assert.equal((await admin.query('SELECT id FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner,erasedParent.id])).rowCount,0);
  for(const [cause,request,deniedMinor,expectedStatus] of [['missing-calendar-issuer',exactRefresh,'120001',200],
   ['revoked-source',revokedRefresh,'120001',404],['erased-parent',erasedRefresh,'740000',200]] as const){
   const denied=await route(targetRefreshHttp,restoredRefreshCookie,request);assert.equal(denied.statusCode,409,denied.body);
   assert.ok(!denied.body.includes(deniedMinor));
   const {shown,status}=await openedTranscript(targetRefreshHttp,restoredRefreshCookie,request,deniedMinor);
   assert.equal(status,expectedStatus,cause);
   t.diagnostic('RESTORED_TRANSCRIPT_WITHOUT_AMOUNT '+cause+' HTTP '+status);
   if(status===200){
    assert.equal(shown?.recognitionDisplay.kind,'historical_unavailable');
    assert.equal(shown?.answer.mode,'unavailable');assert.equal(shown?.answer.analysis,undefined);
   }
  }
  assert.equal((await openedTranscript(targetRefreshHttp,restoredRefreshCookie,erasedParent,'740000')).shown,undefined);
  assert.deepEqual(await billing(admin),originalBilling);
  const restoreAsk=await route(targetHttp,restoredCookie,ask);
  assert.equal(restoreAsk.statusCode,200);assert.equal(restoreAsk.json().result.replayed,true);
  assert.equal(restoreAsk.json().result.understandingCalls,0);assert.deepEqual(restoreAsk.json().answer,sourceAsk.json().answer);
  const restorePaid=await route(targetHttp,restoredCookie,paid);
  assert.equal(restorePaid.statusCode,200);assert.equal(restorePaid.json().result.replayed,true);
  assert.equal(restorePaid.json().result.understandingCalls,0);assert.deepEqual(restorePaid.json().answer,sourcePaid.json().answer);
  const isolated=await app(finance,key,transportDenied,foreign);
  try{
   const foreignCookie=await signIn(isolated,foreign,password), denied=await route(isolated,foreignCookie,ask);
   assert.equal(denied.statusCode,409);assert.match(denied.body,/AI_STATE_CHANGED/u);
  }finally{await isolated.close();}
  const refreshForeign=await app(finance,key,transportDenied,foreign,'current-only');
  try{
   const external=await signIn(refreshForeign,foreign,password);
   assert.equal((await route(refreshForeign,external,currentRefresh)).statusCode,409);
   assert.equal((await http(refreshForeign,'/finance/analyzer-state',{chatId:currentRefresh.chatId},external)).statusCode,404);
  }finally{await refreshForeign.close();}
  const wrongKey=await app(finance,randomBytes(32),transportDenied);
  try{
   const denied=await route(wrongKey,restoredCookie,ask);
   assert.equal(denied.statusCode,409);assert.match(denied.body,/AI_(REQUEST|STATE)_CHANGED/u);
  }finally{await wrongKey.close();}
  for(const b of [older,fenced,gone]){
   const blocked=await route(targetHttp,restoredCookie,b);
   assert.equal(blocked.statusCode,409);assert.match(blocked.body,/AI_STATE_CHANGED/u);
  }
  const fencedContinuation=await route(targetHttp,restoredCookie,next(fenced,clarification));
  assert.equal(fencedContinuation.statusCode,200);assert.equal(fencedContinuation.json().result.planDigest,null);
  assert.equal(fencedContinuation.json().answer.calculation,undefined);
  assert.equal(fencedContinuation.json().result.understandingCalls,0);
  const fill=next(ask,clarification), completed=await route(targetHttp,restoredCookie,fill);
  assert.equal(completed.statusCode,200);assert.equal(completed.json().answer.calculation?.endingMinor,'1120000');
  assert.equal(completed.json().result.understandingCalls,0);
  const repeat=await route(targetHttp,restoredCookie,fill);
  assert.equal(repeat.statusCode,200);assert.equal(repeat.json().result.replayed,true);
  assert.deepEqual(repeat.json().answer,completed.json().answer);
  const again=await route(targetHttp,restoredCookie,next(fill,'Ставка вклада: 13% годовых'));
  assert.equal(again.statusCode,200);assert.equal(again.json().result.planDigest,null);
  assert.equal(again.json().answer.calculation,undefined);
  await within(finance,owner,async db=>{
   assert.equal((await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner,fenced.id])).rowCount,1);
  });
  assert.equal(await erasure(admin,fenced),'2');
  const afterRestore=await addOwnedExpense(finance,'2026-10-31','-2000');
  assert.equal((await route(targetRefreshHttp,restoredRefreshCookie,currentRefresh)).statusCode,409,'same old ID must not reissue on a different revision');
  const currentAgain=next(currentRefresh,'Обнови предыдущий отчёт по актуальным данным');
  const renewed=await read(targetRefreshHttp,restoredRefreshCookie,currentAgain);
  assert.equal(renewed.answer.analysis.value,'613234');assert.equal(renewed.result.replayed,false);
  assert.equal(renewed.result.status,'partial');assert.equal(renewed.result.understandingCalls,0);assert.deepEqual(renewed.answer.query,refreshed.answer.query);
  assert.deepEqual((await storedLineage(admin,currentAgain.id))?.operations,[...lineageBefore!.operations,afterRestore].sort());
  const repeatedRenewal=await read(targetRefreshHttp,restoredRefreshCookie,currentAgain);
  assert.equal(repeatedRenewal.result.replayed,true);assert.deepEqual(repeatedRenewal.answer,renewed.answer);
  assert.deepEqual(await storedLineage(admin,currentRefresh.id),lineageBefore);
  await admin.query("UPDATE identity.security_state SET status='suspended',epoch=epoch+1 WHERE user_id=$1",[owner]);
  assert.equal((await route(targetHttp,restoredCookie,paid)).statusCode,403);
  assert.deepEqual(await billing(admin),originalBilling);
  t.diagnostic('POST_ERASURE_SYNTHETIC_LOGICAL_RESTORE_PASS; SIGNED_LEDGER_REFRESH_CURRENT_REPLAY_VERIFIED; MISSING_CALENDAR_ISSUER_AND_REVOKED_SOURCE_DENIED; PRE_ERASURE_RECOVERY_JOURNAL_NOT_ATTESTED; PG_VERSIONS='+versions.join('/'));
 }finally{
  if(previousTestUrl===undefined)delete process.env.SECURITY_TEST_DATABASE_URL;
  else process.env.SECURITY_TEST_DATABASE_URL=previousTestUrl;
  await Promise.allSettled([sourceHttp?.close(),targetHttp?.close(),sourceRefreshHttp?.close(),targetRefreshHttp?.close(),fixture?.close(),finance?.end(),admin?.end()]);
  const stopped=await Promise.allSettled([...cliScope.stops].map(stop=>stop()));
  assert.ok(stopped.every(result=>result.status==='fulfilled'),'SYNTHETIC_POSTGRES_CLUSTERS_MUST_STOP');
  await rm(dir,{recursive:true,force:true});
 }
});
