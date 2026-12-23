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

test('unmodified 65254c32 writer -> current ordinary API: only unjustified material deposit cadence is retired',async t=>{
 const old=realpathSync(process.env.CASHNEURO_65254C32_CHECKOUT??'');
 const git=(...args:string[])=>execFileSync('git',['--no-optional-locks','-C',old,...args],{encoding:'utf8'}).trim();
 assert.equal(git('rev-parse','HEAD'),'65254c320f3771bf61cc1226c72113aad0fa0765');
 assert.equal(git('status','--porcelain','--untracked-files=normal'),'');
 const prior=(name:string)=>import(pathToFileURL(join(old,'apps/api/src',name+'.ts')).href);
 const initial={server:(await prior('server')) as typeof currentServer,
  runtime:(await prior('analyzer-recognition-deterministic-runtime')) as typeof currentRuntime,
  archive:(await prior('analyzer-statement-source-archive')) as typeof currentArchive};
 const now={server:currentServer,runtime:currentRuntime,archive:currentArchive};
 const key=randomBytes(32),port=39769,fixture=await setupExactUnifiedArchiveTwoMonthFixture(t,port,{operatorVerificationKey:key});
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
 const noCadence='с капитализацией',monthly='с ежемесячной капитализацией',none='без капитализации';
 const bodyText=(rate:string,mode:string)=>'Вклад 100000 рублей под '+rate+' на 12 месяцев '+mode+
  '. График накоплений: начальная сумма из раздела 1 (итог вклада), ставка 0%, срок 12 месяцев, пополнения в конце месяца 1: 2000 рублей.'+
  ' Процент от суммы: сумма из раздела 2 (итог накоплений), процент 10%.';
 const rateEdit='В разделе 1: ставка вклада 12% годовых',amountEdit='В разделе 1: сумма вклада 200000 рублей';
 const cases=[
  {text:bodyText('12% годовых',noCadence),allowed:false},
  {text:bodyText('0%',noCadence),allowed:true},
  {text:bodyText('0%',noCadence),edit:rateEdit,allowed:false},
  {text:bodyText('0%',noCadence),edit:amountEdit,allowed:true},
  {text:bodyText('12% годовых',monthly),allowed:true},
  {text:bodyText('12% годовых',none),allowed:true},
  {text:bodyText('0%',monthly),edit:rateEdit,allowed:true},
  {text:'14,5% от 2 310 рублей. Что это даст в рублях?',allowed:true},
 ];
 let stop=await start(initial);
 try{
  const actor=await call('/finance/analyzer-context',{generation});assert.equal(actor.status,200);
  const newBody=async(text:string)=>{
   const chatId=randomUUID(),chat=await call('/finance/analyzer-chat',{id:chatId,create:true});assert.equal(chat.status,200);
   return {id:randomUUID(),generation,chatId,chatEpoch:chat.value.chatEpoch,globalRevision:actor.value.revision,text};
  };
  const observations=[];
  for(const item of cases){
   let body=await newBody(item.text),r=await call('/finance/analyzer-task',body);
   assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.result.status,'ok',JSON.stringify(r.value));
   if(item.edit){body={...body,id:randomUUID(),text:item.edit};r=await call('/finance/analyzer-task',body);
    assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.result.status,'ok',JSON.stringify(r.value));}
   assert.equal(r.value.result.understandingCalls,0);assert.equal(r.value.result.replayed,false);
   const repeat=await call('/finance/analyzer-task',body);assert.equal(repeat.status,200);assert.equal(repeat.value.result.replayed,true);
   const state=await call('/finance/analyzer-state',{chatId:body.chatId,search:''});
   const message=state.value.chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
   assert.equal(message?.recognitionDisplay.kind,'current_verified');
   observations.push({allowed:item.allowed,body,answer:r.value.answer});
  }
  const old=await sample();assert.deepEqual(await budget(),{attempts:0,holds:0,units:0});
  await stop();stop=await start(now);
  for(const {body,allowed,answer} of observations){
   const replay=await call('/finance/analyzer-task',body),state=await call('/finance/analyzer-state',{chatId:body.chatId,search:''});
   assert.equal(state.status,200);const message=state.value.chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
   assert.equal(message.id,body.id);
   if(allowed){assert.equal(replay.status,200,JSON.stringify(replay.value));assert.equal(replay.value.result.replayed,true);
    assert.deepEqual(replay.value.answer,answer);assert.equal(message.recognitionDisplay.kind,'current_verified');assert.deepEqual(message.answer,answer);}
   else{assert.equal(replay.status,409,JSON.stringify(replay.value));assert.equal(replay.value.answer,undefined);
    assert.equal(message.recognitionDisplay.kind,'historical_unavailable');assert.equal(message.answer.mode,'unavailable');
    const changed=await call('/finance/analyzer-task',{...body,id:randomUUID(),text:amountEdit});
    assert.equal(changed.status,409,JSON.stringify(changed.value));assert.equal(changed.value.answer,undefined);}
  }
  assert.deepEqual(await sample(),old);
  const fresh=await call('/finance/analyzer-task',await newBody(bodyText('12% годовых',noCadence)));
  assert.equal(fresh.value.answer?.report,undefined);assert.notEqual(fresh.value.result?.status,'ok');
  for(const mode of [monthly,noCadence]){
   const body=await newBody(bodyText('0%',mode)),first=await call('/finance/analyzer-task',body);
   assert.equal(first.status,200);assert.equal(first.value.result.status,'ok');
   const edited=await call('/finance/analyzer-task',{...body,id:randomUUID(),text:rateEdit});
   if(mode===monthly){assert.equal(edited.status,200);assert.equal(edited.value.result.status,'ok');assert.equal(edited.value.result.understandingCalls,0);}
   else{assert.equal(edited.status,409,JSON.stringify(edited.value));assert.equal(edited.value.answer,undefined);}
  }
  assert.deepEqual(await budget(),{attempts:0,holds:0,units:0});
 }finally{await stop();key.fill(0);}
});
