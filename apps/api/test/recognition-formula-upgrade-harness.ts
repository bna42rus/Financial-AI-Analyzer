/** Explicit cross-revision compatibility test. Run with a separate pristine
 * checkout of the exact published old revision, a clean current checkout and
 * the ordinary disposable PostgreSQL guard. No alternate result writer, no
 * constructed receipt or signature, no changes to historical rows. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {realpathSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';
import * as currentServer from '../src/server.ts';
import * as currentRuntime from '../src/analyzer-recognition-deterministic-runtime.ts';
import * as currentArchive from '../src/analyzer-statement-source-archive.ts';

test('unmodified 8fd51936 writer -> current stock API: deny rounded dependent graphs, preserve independent and exact history',async t=>{
 const old=realpathSync(process.env.CASHNEURO_8FD51936_CHECKOUT??'');
 const git=(...args:string[])=>execFileSync('git',['--no-optional-locks','-C',old,...args],{encoding:'utf8'}).trim();
 assert.equal(git('rev-parse','HEAD'),'8fd519361770fb7eeafdcb8a27ab0e86aa3c847b');
 assert.equal(git('status','--porcelain','--untracked-files=normal'),'');
 const prior=(name:string)=>import(pathToFileURL(join(old,'apps/api/src',name+'.ts')).href);
 const initial={server:(await prior('server')) as typeof currentServer,
  runtime:(await prior('analyzer-recognition-deterministic-runtime')) as typeof currentRuntime,
  archive:(await prior('analyzer-statement-source-archive')) as typeof currentArchive};
 const now={server:currentServer,runtime:currentRuntime,archive:currentArchive};
 const key=randomBytes(32),port=39766,fixture=await setupExactUnifiedArchiveTwoMonthFixture(t,port,{operatorVerificationKey:key});
 const {config,ownerCookie,pg,oracle,enrollment}=fixture,{ownerId,generation}=enrollment.scope;
 const scope={ownerId,generation,files:[{fileId:oracle.januaryFileId,accountId:oracle.accountId},{fileId:oracle.marchFileId,accountId:oracle.accountId}]};
 const start=async(version:typeof now)=>{
  const archive=version.archive.openSyntheticStatementArchiveForHttp(key,scope);
  const runtime=await version.runtime.issueRecognitionApplicationRuntime(config,archive);
  const stock=await version.server.createServer(config,undefined,runtime);
  try{assert.equal(await stock.fastify.listen({host:'127.0.0.1',port}),config.origin);}
  catch(e){await stock.close();throw e;}
  return async()=>{try{await stock.close();}finally{version.runtime.retireRecognitionDeterministicRuntime(runtime);version.archive.retireOperatorStatementArchive(archive);}};
 };
 const call=async(path:string,payload:object)=>{
  assert.equal(config.origin,'http://127.0.0.1:'+port);
  const res=await fetch(config.origin+path,{method:'POST',headers:{origin:config.origin,cookie:ownerCookie,'content-type':'application/json'},
   body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(20_000)});
  assert.equal(res.headers.get('cache-control'),'no-store');const value=await res.json();return {status:res.status,value};
 };
 const sample=async()=>pg.owner.query(`SELECT t.id,t.state,t.reply,m.answer,r.receipt FROM finance.analyzer_task_request t JOIN finance.analyzer_message m
 ON (m.user_id,m.id)=(t.user_id,t.id) JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(t.user_id,t.id)
 WHERE t.user_id=$1 ORDER BY t.id`,[ownerId]).then(r=>r.rows);
 const budget=async()=>(await pg.owner.query(`SELECT
  (SELECT count(*)::int FROM commerce.analyzer_request) AS attempts,(SELECT count(*)::int FROM commerce.ai_cost_reservation) AS holds,
  (SELECT count(*)::int FROM commerce.analyzer_usage) AS units`)).rows[0];
 const suffix=' Процент от суммы: сумма из раздела 1 (результат формулы), процент 100%.';
 const cases=[
  {expr:'a/3',amount:'0,01',share:'0',allow:false},{expr:'-a/3',amount:'0,01',share:'0',allow:false},
  {expr:'a/2',amount:'0,01',share:'1',allow:false},{expr:'a/3',amount:'0,03',share:'1',allow:true},
  {expr:'a/3',amount:'0,00',share:'0',allow:true},
  {expr:null,amount:'',share:'',allow:true},
 ] as const;
 let stop:ReturnType<typeof start> extends Promise<infer R>?R:never;
 stop=await start(initial);
 try{
  const actor=await call('/finance/analyzer-context',{generation});assert.equal(actor.status,200);
  const originals=[];
  for(const item of cases){
   const chatId=randomUUID(),chat=await call('/finance/analyzer-chat',{id:chatId,create:true});assert.equal(chat.status,200);
   const body={id:randomUUID(),generation,chatId,chatEpoch:chat.value.chatEpoch,globalRevision:actor.value.revision,
    text:item.expr?'Рассчитай формулу «Деление»: '+item.expr+'; где a (сумма, рубли)='+item.amount+'.'+suffix:'14,5% от 2 310 рублей. Что это даст в рублях?'};
   const r=await call('/finance/analyzer-task',body);assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.result.status,'ok',JSON.stringify(r.value));
   assert.equal(r.value.result.replayed,false);assert.equal(r.value.result.understandingCalls,0);
   if(item.expr)assert.equal(r.value.answer.report.sections[1].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,item.share);
   const oldReplay=await call('/finance/analyzer-task',body);assert.equal(oldReplay.status,200);assert.equal(oldReplay.value.result.replayed,true);
   const oldState=await call('/finance/analyzer-state',{chatId,search:''});
   assert.equal(oldState.status,200);assert.equal(oldState.value.chats.find((c:{id:string})=>c.id===chatId)?.messages[0].recognitionDisplay.kind,'current_verified');
   originals.push({allow:item.allow,body,original:r.value.answer});
  }
  const oldRows=await sample();assert.equal(oldRows.length,cases.length);
  assert.deepEqual(await budget(),{attempts:0,holds:0,units:0});
  await stop();stop=await start(now);
  for(const {allow,body,original} of originals){
   const replay=await call('/finance/analyzer-task',body),opened=await call('/finance/analyzer-state',{chatId:body.chatId,search:''});
   assert.equal(opened.status,200);const message=opened.value.chats.find((c:{id:string})=>c.id===body.chatId)?.messages[0];assert.equal(message.id,body.id);
   if(allow){assert.equal(replay.status,200,JSON.stringify(replay.value));assert.equal(replay.value.result.replayed,true);
    assert.deepEqual(replay.value.answer,original);assert.equal(message.recognitionDisplay.kind,'current_verified');assert.deepEqual(message.answer,original);}
   else{assert.equal(replay.status,409,JSON.stringify(replay.value));assert.equal(replay.value.answer,undefined);
    assert.equal(message.recognitionDisplay.kind,'historical_unavailable');assert.equal(message.answer.mode,'unavailable');
    assert.equal(message.answer.report,undefined);
    const change=await call('/finance/analyzer-task',{...body,id:randomUUID(),text:'В разделе 2: процент 50%.'});
    assert.equal(change.status,409,JSON.stringify(change.value));assert.equal(change.value.answer,undefined);}
  }
  assert.deepEqual(await sample(),oldRows,'immutable old financial replies and receipts must remain untouched');
  assert.deepEqual(await budget(),{attempts:0,holds:0,units:0});
 }finally{await stop();key.fill(0);}
});
