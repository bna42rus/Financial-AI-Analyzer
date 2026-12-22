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

const port=39768,task='/finance/analyzer-task',state='/finance/analyzer-state';
test('stock signed standalone operation list: genuine local archive, exact rows, cold/revoke, no mutation or model',
 {timeout:140_000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget',false,true),{generation,config}=h;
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
  async function ask(b:Turn,kind:'ok',replay=false){
   const r=await post(task,b,self);assert.equal(r.status,200,JSON.stringify(r.v));const z=r.v.result;
   assert.equal(r.v.id,b.id);assert.equal(z.status,kind,`${b.text}: ${JSON.stringify(r.v)}`);assert.equal(z.replayed,replay);assert.equal(z.understandingCalls,0);
   assert.equal(r.v.answer.mode,'deterministic');assert.match(z.planDigest,/^[a-f0-9]{64}$/u);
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

  const jan=await fresh('Покажи список расходных операций за январь 2024 года');
  const before=await h.pg.owner.query('SELECT count(*)::int AS count FROM finance.transaction');
  const answer=await ask(jan,'ok'),d=answer.operationList;
  assert.equal(d.metric,'expenses');assert.equal(d.from,'2024-01-01');assert.equal(d.through,'2024-01-31');
  assert.equal(d.rows.length,50);
  // Compute oracle directly from operator inputs rather than from C09, its rendered answer or dependency table.
  const brute=h.records.filter(r=>r.month==='01').flatMap(r=>r.seed.rows.map(x=>({day:x.operationDate.date,contributionMinor:String(-BigInt(x.amountMinor))})))
   .sort((a,b)=>a.day<b.day?1:a.day>b.day?-1:Number(BigInt(a.contributionMinor)-BigInt(b.contributionMinor)));
  assert.deepEqual(d.rows,brute);
  assert.ok(d.rows.every((v:object)=>Object.keys(v).sort().join(',')==='contributionMinor,day'));
  const r=await row(jan),ids=h.records.filter(x=>x.month==='01').flatMap(x=>x.txs).sort();
  const staged=r.receipt.result.staged,f=staged.execution.outputs[0].outputs[0].fact;
  assert.equal(f.provenance.locator,'ledger.operation_contributions/1');assert.equal(f.provenance.populationDigest,recognitionDigest(ids));
  assert.equal(r.expected.applicationOperationList,'cashneuro-application-operation-list/1');
  for(const id of ids)assert.ok(!JSON.stringify(answer).includes(id));
  assert.deepEqual(r.receipt.calls,[]);await live(jan,answer);assert.deepEqual(await ask(jan,'ok',true),answer);
  const scope={ownerId:h.owner.id,chatId:jan.chatId,chatEpoch:jan.chatEpoch,generation};
  const getPin=async()=>(await h.pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[h.owner.id,jan.chatId])).rows[0].conversation;
  const pin=await getPin();
  async function readIds(p=pin,realSession=true){
   const {rt,archive}=readerContext,reader=recognitionPublicationReader(scope,config.wrappingKey,archive,undefined,undefined,true,
    false,false,undefined,undefined,false,recognitionDeterministicRequestBinding(rt));
   const session=(await h.pg.owner.query('SELECT id FROM identity.auth_session WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1',[h.owner.id])).rows[0].id;
   const access=(db:import('pg').PoolClient)=>requireDeterministicRecognitionAccess(db,rt,config.pool,h.owner.id);
   return withinSyntheticCreditActor(h.pg,h.owner.id,db=>reader.readApplicationOperationSelection(db,p,realSession?
    withNextPublicationSession(access,h.owner.id,session):access));
  }
  assert.deepEqual(await readIds(),ids);assert.equal(await readIds({...pin,head:randomUUID()}),null);
  assert.equal(await readIds(pin,false),null);
  // The actual stock deterministic application saves only an inert proposal child.
  const proposal=next(jan,'Задай комментарий «Семейный план» и название магазина «Новый магазин» для всех операций из последнего списка.');
  const savedActions=await h.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[h.owner.id]);
  const shown=await ask(proposal,'ok');
  assert.match(shown.text,/Черновик для операций из последнего списка: 50/);assert.match(shown.text,/Ничего не изменено/);
  assert.ok(!Object.hasOwn(shown,'proposal')&&!Object.hasOwn(shown,'actionId'));
  const child=await row(proposal);assert.deepEqual(child.transactions,r.transactions);assert.deepEqual(child.files,r.files);
  assert.ok(!JSON.stringify(child.answer).includes('Семейный план'));assert.equal(child.receipt.result.proposalPreview.populationDigest,recognitionDigest(ids));
  for(const id of ids)assert.ok(!JSON.stringify(shown).includes(id));
  await live(proposal,shown);assert.deepEqual(await getPin(),pin);
  const otherState=await post(state,{chatId:jan.chatId,search:''},other);assert.ok([403,404].includes(otherState.status));
  const unknown=await fresh('Покажи список расходных операций за январь 2024 года только по транспорту');
  const denied=await post(task,unknown,self);assert.equal(denied.status,409);assert.ok(!JSON.stringify(denied.v).includes('contributionMinor'));
  const march=await fresh('Список расходных операций за март 2024 года');
  const overflow=await post(task,march,self);assert.equal(overflow.status,200,JSON.stringify(overflow.v));
  assert.equal(overflow.v.answer.mode,'unavailable');assert.equal(overflow.v.result.understandingCalls,0);
  assert.ok(!Object.hasOwn(overflow.v.answer,'operationList'));assert.ok(!JSON.stringify(overflow.v.answer).includes('contributionMinor'));
  const income=await fresh('Выведи список операций по доходам за март 2024 года'),zero=await ask(income,'ok');
  assert.equal(zero.operationList.metric,'income');assert.deepEqual(zero.operationList.rows,[]);
  await stop();stop=await launch();await live(jan,answer);assert.deepEqual(await readIds(),ids);
  assert.deepEqual(await ask(jan,'ok',true),answer);
  assert.deepEqual(await ask(proposal,'ok',true),shown);await live(proposal,shown);
  assert.deepEqual((await h.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[h.owner.id])).rows,savedActions.rows);
  await h.withdraw(1,'01');await withheld(jan);await withheld(proposal);
  const revokedPreview=await post(task,proposal,self);assert.equal(revokedPreview.status,409);
  await live(income,zero);
  const replay=await post(task,jan,self);assert.ok([404,409].includes(replay.status));assert.ok(!JSON.stringify(replay.v).includes('contributionMinor'));
  // An unavailable or retired receipt cannot yield rows from a cached C10 or a former live session.
  let after;try{after=await readIds();}catch(e){if((e as {status?:number}).status!==409)throw e;after=null;}assert.equal(after,null);
  const n=await h.pg.owner.query(`SELECT (SELECT count(*)::int FROM commerce.analyzer_request) AS calls,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation) AS holds,(SELECT count(*)::int FROM commerce.analyzer_usage) AS units,
   (SELECT count(*)::int FROM finance.transaction) AS rows`);
  assert.deepEqual(n.rows[0],{calls:0,holds:0,units:0,rows:before.rows[0].count});
  console.log('STOCK_OPERATION_LIST_EXACT_SELECTION_REPLAY_REVOCATION_NO_EFFECT');
 }finally{await stop();}
});
