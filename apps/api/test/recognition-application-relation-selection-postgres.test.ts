import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';

import {withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {recognitionDeterministicRequestBinding,requireDeterministicRecognitionAccess} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const port=39760,task='/finance/analyzer-task',state='/finance/analyzer-state';
test('nominal relation /10: genuine physical pair and bank identity, current selected IDs, foreign and kind fences, cold revoke',
 {timeout:140_000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget',false,false,false,true),{generation,config}=h;
 // Unlike the individual test archive, this opens a real operator profile, not owner/file/request IDs in a test permit.
 let readerContext:{rt:Awaited<ReturnType<typeof issueRecognitionApplicationRuntime>>;archive:ReturnType<typeof h.open>};
 async function launch(){
  const archive=h.open(),rt=await issueRecognitionApplicationRuntime(config,archive);
  readerContext={rt,archive};
  try{const s=await createServer(config,undefined,rt);
   try{assert.equal(await s.fastify.listen({host:'127.0.0.1',port}),config.baseURL);}
   catch(e){await s.close();throw e;}
   return async()=>{try{await s.close();}finally{retireRecognitionDeterministicRuntime(rt);}};
  }catch(e){retireRecognitionDeterministicRuntime(rt);throw e;}
 }
 let stop=await launch();
 try{
  async function post(url:string,body:object,cookie=''){
   const r=await fetch(config.baseURL+url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12_000),
    headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
   return {status:r.status,v:await r.json(),cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};
  }
  async function login(person:typeof h.owner){const r=await post('/auth/sign-in/email',{email:person.email,password:person.password});assert.equal(r.status,200);assert.ok(r.cookie);return r.cookie;}
  const self=await login(h.owner),other=await login(h.other);
  const g=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},self);
  assert.equal(g.status,200,JSON.stringify(g.v));const globalRevision=g.v.revision;assert.ok(Number.isSafeInteger(globalRevision));
  async function fresh(text:string){
   const chatId=randomUUID(),r=await post('/finance/analyzer-chat',{id:chatId,create:true},self);
   assert.equal(r.status,200);assert.equal(r.v.id,chatId);assert.ok(r.v.chatEpoch);
   return {id:randomUUID(),chatId,chatEpoch:String(r.v.chatEpoch),generation,globalRevision,text};
  }
  const next=(b:Awaited<ReturnType<typeof fresh>>,text:string)=>({...b,id:randomUUID(),text});type Turn=ReturnType<typeof next>;
  async function ask(b:Turn,kind:'ok'|'planless',replay=false){
   const r=await post(task,b,self);assert.equal(r.status,200,JSON.stringify(r.v));const z=r.v.result;
   assert.equal(r.v.id,b.id);assert.equal(z.status,kind,`${b.text}: ${JSON.stringify(r.v)}`);assert.equal(z.replayed,replay);assert.equal(z.understandingCalls,0);
   assert.equal(r.v.answer.mode,'deterministic');if(kind==='planless')assert.equal(z.planDigest,null);else assert.match(z.planDigest,/^[a-f0-9]{64}$/u);
   return r.v.answer;
  }
  async function selected(b:Turn){
   const r=await post(state,{chatId:b.chatId,search:''},self);assert.equal(r.status,200,JSON.stringify(r.v));assert.ok(r.v.quota);
   const chat=r.v.chats.find((c:{id:string})=>c.id===b.chatId);assert.equal(chat.chatEpoch,b.chatEpoch);
   const m=chat.messages.find((x:{id:string})=>x.id===b.id);assert.ok(m);return m;
  }
  async function live(b:Turn,a:unknown){const m=await selected(b);assert.equal(m.recognitionDisplay.kind,'current_verified',b.text+': '+JSON.stringify(m));assert.deepEqual(m.answer,a);}
  async function withheld(b:Turn){const m=await selected(b);assert.equal(m.recognitionDisplay.kind,'historical_unavailable');assert.equal(m.answer.mode,'unavailable');assert.doesNotMatch(m.answer.text,/\d\s*₽/u);}
  const row=async(b:Turn)=>(await h.pg.owner.query(`SELECT t.expected,m.answer,r.receipt,
   ARRAY(SELECT d.file_id::text FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS files,
   ARRAY(SELECT d.transaction_id::text FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS transactions
   FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
   JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id) WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[h.owner.id,b.id])).rows[0];

  const actions=await h.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[h.owner.id]);
  const purchase=await fresh('Покажи список покупок и возвратов за январь 2024 года'),a=await ask(purchase,'planless');
  assert.match(a.text,/Покупка и возврат/u);assert.match(a.text,/Количество операций: 2\./u);assert.match(a.text,/−110,01 ₽/u);assert.match(a.text,/20,00 ₽/u);
  const r=await row(purchase),expected=h.records.find(x=>x.month==='01'&&x.index===0)!.txs.sort();
  assert.equal(r.expected.protectedLedgerView,'application_relation_selection');assert.equal(r.receipt.result.staged.outcomes[0].output.version,'cashneuro-recognition-protected-ledger-view/10');
  assert.deepEqual(r.transactions,expected);assert.deepEqual(r.receipt.calls,[]);for(const id of expected)assert.ok(!JSON.stringify(a).includes(id));
  const bank=await fresh('Покажи список банковских переводов за март 2024 года'),m=await ask(bank,'planless'),b=await row(bank),transfer=h.records.find(x=>x.month==='03'&&x.index===0)!.txs.sort();
  assert.match(m.text,/Количество операций: 2\./u);assert.match(m.text,/Единое банковское соответствие подтверждено/u);assert.deepEqual(b.transactions,transfer);
  const pin=async(t:Turn)=>(await h.pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[h.owner.id,t.chatId])).rows[0].conversation;
  const get=async(t:Turn,kind:'purchase_refund'|'bank_transfer',current:unknown,realSession=true)=>{
   const {rt,archive}=readerContext,reader=recognitionPublicationReader({ownerId:h.owner.id,chatId:t.chatId,chatEpoch:t.chatEpoch,generation},config.wrappingKey,archive,
    undefined,undefined,true,false,false,undefined,undefined,false,recognitionDeterministicRequestBinding(rt),false,false,false,true,false,false,false,false,true);
   const session=(await h.pg.owner.query('SELECT id FROM identity.auth_session WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1',[h.owner.id])).rows[0].id;
   const access=(db:import('pg').PoolClient)=>requireDeterministicRecognitionAccess(db,rt,config.pool,h.owner.id);
   return withinSyntheticCreditActor(h.pg,h.owner.id,db=>reader.readApplicationRelationSelection(db,current as import('../src/analyzer-recognition-read-contract.ts').RecognitionCheckpoint,
    realSession?withNextPublicationSession(access,h.owner.id,session):access,kind));
  };
  const ap=await pin(purchase),bp=await pin(bank);
  assert.deepEqual((await get(purchase,'purchase_refund',ap))?.selected,expected);assert.deepEqual((await get(bank,'bank_transfer',bp))?.selected,transfer);
  assert.equal(await get(bank,'purchase_refund',bp),null);assert.equal(await get(bank,'bank_transfer',bp,false),null);assert.equal(await get(bank,'bank_transfer',{...bp,head:randomUUID()}),null);
  const foreign=await post(state,{chatId:bank.chatId,search:''},other);assert.ok([403,404].includes(foreign.status));
  for(const text of ['Покажи список банковских переводов за январь 2024 года','Покажи список покупок и возвратов за март 2024 года',
   'Покажи список покупок и возвратов за январь 2024 года и переводы']){const denied=await post(task,await fresh(text),self);assert.equal(denied.status,409,JSON.stringify(denied.v));}
  await stop();stop=await launch();await live(purchase,a);await live(bank,m);assert.deepEqual(await ask(purchase,'planless',true),a);assert.deepEqual((await get(bank,'bank_transfer',bp))?.selected,transfer);
  await h.withdraw(1,'01');await withheld(purchase);await live(bank,m);let result;try{result=await get(purchase,'purchase_refund',ap);}catch(e){if((e as {status?:number}).status!==409)throw e;result=null;}assert.equal(result,null);
  await h.withdraw(0,'03');await withheld(bank);try{result=await get(bank,'bank_transfer',bp);}catch(e){if((e as {status?:number}).status!==409)throw e;result=null;}assert.equal(result,null);
  assert.deepEqual((await h.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[h.owner.id])).rows,actions.rows);
  const n=await h.pg.owner.query(`SELECT (SELECT count(*)::int FROM commerce.analyzer_request) calls,(SELECT count(*)::int FROM commerce.ai_cost_reservation) holds`);assert.deepEqual(n.rows,[{calls:0,holds:0}]);
 }finally{await stop();}
});
