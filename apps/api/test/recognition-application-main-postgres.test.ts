import assert from 'node:assert/strict';
import test from 'node:test';
import {spawn} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,open,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';
import {applicationSourceManifestVersion} from '../src/analyzer-recognition-application-startup.ts';
const port=39766,origin='http://127.0.0.1:'+port,host='127.0.0.1';
const flag='--recognition-application-source';

test('ordinary main without and with real operator fds; same owned API, archive calculation and fresh process replay', {timeout:140000},async t=>{
 const key=randomBytes(32),folder=await mkdtemp(join(tmpdir(),'cn-app-main-'));
 t.after(async()=>{key.fill(0);await rm(folder,{recursive:true,force:true});});
 const {config,pg,ownerCookie,oracle,revokeMarch}=await setupExactUnifiedArchiveTwoMonthFixture(t,port,{operatorVerificationKey:key});
 const opts=pg.finance.options;
 assert.equal(opts.host,host);assert.equal(opts.user,'finance_api');assert.equal(typeof opts.password,'string');
 const dsn=new URL('postgres://'+host);dsn.port=String(opts.port);dsn.username='finance_api';dsn.password=String(opts.password);dsn.pathname='/'+opts.database;
 const manifest={version:applicationSourceManifestVersion,database:opts.database,profile:{sourceBank:'tbank',profileId:'synthetic-http-archive',
  verifierId:'independent-http-example',keyId:'synthetic-http-receipt',hash:'8'.repeat(64),authority:'trusted_declaration_reader',sourceZone:'Europe/Moscow',tzdb:process.versions.tz}};
 const source=join(folder,'profile'),credential=join(folder,'verification-material');
 await writeFile(source,JSON.stringify(manifest),{mode:0o600});await writeFile(credential,key,{mode:0o600});
 const start=async(mode:'stock'|'enabled'|'invalid'|'bad-calendar'|'staging')=>{
  const fds=await Promise.all([open(source,'r'),open(credential,'r')]);
  const child=spawn(process.execPath,['--import','tsx','src/main.ts',...(mode==='stock'?[]:[flag])],{
   cwd:new URL('../',import.meta.url),
   env:{APP_ENV:mode==='staging'?'staging':'development',API_PROFILE:'finance',PORT:String(port),DATABASE_URL:dsn.toString(),
    API_BASE_URL:origin,WEB_ORIGIN:origin,AUTH_SECRET:config.authSecret,WRAPPING_KEY_BASE64:config.wrappingKey.toString('base64')},
   stdio:mode==='stock'?['ignore','ignore','pipe']:['ignore','ignore','pipe',fds[0]!.fd,mode==='invalid'?fds[0]!.fd:fds[1]!.fd]});
  const stopped=new Promise<number|null>((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
  let error='';child.stderr?.on('data',x=>{error=(error+String(x)).slice(-2048);});
  await Promise.all(fds.map(fd=>fd.close()));
  const stop=async()=>{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await Promise.race([stopped,delay(2500,undefined,{ref:false})]);}
   if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');}await stopped;};
  try{
   if(mode==='invalid'||mode==='bad-calendar'||mode==='staging'){
    const exited=await Promise.race([stopped,delay(25000,'timeout',{ref:false})]);
    assert.notEqual(exited,'timeout');assert.notEqual(exited,0);
    assert.match(error,mode==='staging'?/ANALYZER_APPLICATION_COMPOSITION_DENIED/:/ANALYZER_APPLICATION_SOURCE_DENIED/);
    return stop;
   }
   const deadline=performance.now()+25000;
   let lastHealthStatus:number|undefined;
   while(performance.now()<deadline){
    if(child.exitCode!==null)assert.fail('selected main exited: '+(error.includes('APPLICATION_')?'source/configuration denied':'runtime failure'));
    const res=await fetch(origin+'/health',{signal:AbortSignal.timeout(350)}).catch(()=>null);
    if(res?.ok)return stop;
    lastHealthStatus=res?.status??lastHealthStatus;
    await delay(110);
   }
   assert.fail('local stock main did not become ready ('+mode+', HTTP '+(lastHealthStatus??'unavailable')+')');
  }catch(e){await stop();throw e;}
 };
 const call=async(path:string,body:object|null)=>{
  const raw=await fetch(origin+path,{method:body===null?'GET':'POST',redirect:'error',headers:{origin,cookie:ownerCookie,...(body===null?{}:{'content-type':'application/json'})},
   ...(body===null?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(13000)});
  assert.equal(raw.headers.get('cache-control'),'no-store');return {status:raw.status,value:await raw.json()};
 };
 let stop:(()=>Promise<void>)|undefined;
 try{
  stop=await start('stock');const off=await call('/finance/analyzer-state',{search:''});assert.equal(off.status,200);
  assert.equal(off.value.taskProtocol,undefined);await stop();stop=undefined;
  stop=await start('staging');await stop();stop=undefined;
  stop=await start('invalid');await stop();stop=undefined;
  // Valid descriptors and isolated database, but a calendar that cannot prove
  // any statement window. Refuse before listening in both manifest versions.
  const otherKey=randomBytes(32);
  try{
   const bankB={...manifest.profile,sourceZone:'+03:00'},bankA={...manifest.profile,sourceBank:'sber',profileId:'independent-sber',keyId:'sber-material'};
   await writeFile(source,JSON.stringify({...manifest,profile:bankB}));
   stop=await start('bad-calendar');await stop();stop=undefined;
   await writeFile(source,JSON.stringify({version:'cashneuro-application-statement-source/2',database:opts.database,profiles:[bankA,bankB]}));
   await writeFile(credential,Buffer.concat([otherKey,key]));
   stop=await start('bad-calendar');await stop();stop=undefined;
  }finally{otherKey.fill(0);await writeFile(source,JSON.stringify(manifest));await writeFile(credential,key);}
  stop=await start('enabled');
  const opened=await call('/finance/analyzer-state',{search:''});assert.equal(opened.status,200);assert.equal(opened.value.taskProtocol,'analyzer-task-protocol/2');
  const e=await call('/finance/epoch',null);assert.equal(e.status,200);
  const g=await call('/finance/analyzer-context',{generation:e.value.generation});assert.equal(g.status,200);
  const fresh=async(text:string)=>{const chatId=randomUUID(),chat=await call('/finance/analyzer-chat',{create:true,id:chatId});assert.equal(chat.status,200);
   return {id:randomUUID(),chatId,chatEpoch:chat.value.chatEpoch,generation:e.value.generation,globalRevision:g.value.revision,text};};
  const calc=await fresh('Рассчитай 14,5% от 2310 рублей'),calcReply=await call('/finance/analyzer-task',calc);
  assert.equal(calcReply.status,200,JSON.stringify(calcReply.value));assert.equal(calcReply.value.result.status,'ok');assert.equal(calcReply.value.result.understandingCalls,0);
  assert.match(calcReply.value.answer.text,/334[,.]95\s*(?:₽|руб)/u);
  const plainPair=await fresh('Сравни расходы за январь 2024 года и март 2024 года');
  const ordinary=await call('/finance/analyzer-task',plainPair);assert.equal(ordinary.status,200,JSON.stringify(ordinary.value));
  assert.equal(ordinary.value.result.status,'ok');assert.equal(ordinary.value.result.understandingCalls,0);
  assert.match(ordinary.value.answer.text.replace(/\s/gu,' '),/Разница \(второй период минус первый\): 50,00 ₽/u);
  const pair=await fresh('Сравни расходы по категориям за январь 2024 года и за март 2024 года');
  const result=await call('/finance/analyzer-task',pair);assert.equal(result.status,200,JSON.stringify(result.value));
  assert.equal(result.value.result.understandingCalls,0);assert.match(result.value.answer.text.replace(/\s/gu,' '),/350,00 ₽ → 400,00 ₽/u);
  assert.equal(oracle.differenceMinor,'5000');await stop();stop=undefined;
  stop=await start('enabled');
  const replay=await call('/finance/analyzer-task',calc);assert.equal(replay.status,200,JSON.stringify(replay.value));
  assert.equal(replay.value.result.replayed,true);assert.deepEqual(replay.value.answer,calcReply.value.answer);
  const current=await call('/finance/analyzer-task',pair);assert.equal(current.status,200,JSON.stringify(current.value));
  assert.equal(current.value.result.replayed,true);assert.equal(current.value.answer.text,result.value.answer.text);
  await revokeMarch();const withheld=await call('/finance/analyzer-task',pair);assert.ok([404,409].includes(withheld.status));
  assert.doesNotMatch(JSON.stringify(withheld.value),/350,00|400,00|50,00/u);
  const effects=await pg.owner.query('SELECT (SELECT count(*) FROM commerce.analyzer_request)+(SELECT count(*) FROM commerce.ai_cost_reservation)+(SELECT count(*) FROM commerce.analyzer_usage) AS n');
  assert.equal(effects.rows[0].n,'0');
 }finally{await stop?.();}
});
