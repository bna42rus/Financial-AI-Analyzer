import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createServer} from '../src/server.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {recognitionRelationProposalPreview,recognitionPreviewStep} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';

test('ordinary relation read to inert proposal: unlinked refund pair and bank-backed transfer selection',{timeout:140000},async t=>{
 const port=39766,h=await setupAppComparisonBooks(t,port,'semantic_budget',false,false,false,true),{pg,config,generation,owner,other}=h,task='/finance/analyzer-task',state='/finance/analyzer-state',ownerId=owner.id;
 async function launch(){
  const rt=await issueRecognitionApplicationRuntime(config,h.open());
  try{const server=await createServer(config,undefined,rt);try{await server.fastify.listen({host:'127.0.0.1',port});}catch(e){await server.close();throw e;}
   return async()=>{try{await server.close();}finally{retireRecognitionDeterministicRuntime(rt);}};
  }catch(e){retireRecognitionDeterministicRuntime(rt);throw e;}
 }
 async function post(url:string,body:object,cookie=''){const r=await fetch(config.baseURL+url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(14000),
  headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
  return {status:r.status,v:await r.json(),cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};}
 async function snap(){const rows=[];for(const table of ['account','category','counterparty','rule','transaction','budget','action','link','component','source_observation','observation_counterparty','counterparty_alias'])
  rows.push((await pg.owner.query('SELECT to_jsonb(x) AS row FROM finance.'+table+' x WHERE user_id=$1 ORDER BY to_jsonb(x)::text',[ownerId])).rows);
  return rows;}
 let stop=await launch();
 try{
  async function login(p:typeof owner){const r=await post('/auth/sign-in/email',{email:p.email,password:p.password});assert.equal(r.status,200);assert.ok(r.cookie);return r.cookie;}
  const self=await login(owner),foreign=await login(other),global=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},self);
  assert.equal(global.status,200);
  async function list(text:string){
   const chatId=randomUUID(),chat=await post('/finance/analyzer-chat',{id:chatId,create:true},self);
   assert.equal(chat.status,200);const turn=(text:string)=>({id:randomUUID(),chatId,chatEpoch:String(chat.v.chatEpoch),generation,globalRevision:global.v.revision,text});
   const parent=turn(text),r=await post(task,parent,self);assert.equal(r.status,200,JSON.stringify(r.v));assert.equal(r.v.result.understandingCalls,0);assert.equal(r.v.result.status,text.includes('возвратов')||text.includes('банковских переводов')?'planless':'ok');assert.equal(r.v.answer.mode,'deterministic');
   return {chatId,turn,parent,answer:r.v.answer};
  }
  const pair=await list('Покажи список покупок и возвратов за январь 2024 года'),transfer=await list('Покажи список банковских переводов за март 2024 года');
  const positivePair='Свяжи возврат с покупкой из последнего списка на полную сумму возврата',positiveTransfer='Зарегистрируй получателя «Новая карточка» для переводов из последнего списка и создай правило для будущих переводов';
  const storedPin=async(chatId:string)=>(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[ownerId,chatId])).rows[0].conversation;
  const snapshot=await snap(),receipts=[];
  for(const [fixture,text,needle,wrongKind,month] of [
   [pair,positivePair,'Связать возврат с покупкой',positiveTransfer,'01'],
   [transfer,positiveTransfer,'Новая карточка',positivePair,'03']
  ] as const){
   const wrong=await post(task,fixture.turn(wrongKind),self);assert.equal(wrong.status,409,JSON.stringify(wrong.v));
   const pin=await storedPin(fixture.chatId),b=fixture.turn(text),r=await post(task,b,self);assert.equal(r.status,200,text+': '+JSON.stringify(r.v));assert.equal(r.v.result.understandingCalls,0);assert.equal(r.v.result.status,'ok');assert.equal(r.v.answer.mode,'deterministic');assert.ok(r.v.answer.text.includes(needle),r.v.answer.text);
   assert.match(r.v.answer.text,/Ничего не изменено; этот черновик нельзя применить/);assert.ok(!Object.hasOwn(r.v.answer,'proposal')&&!Object.hasOwn(r.v.answer,'actionId'));assert.doesNotMatch(r.v.answer.text,/[0-9a-f]{8}-[0-9a-f]{4}-/iu);
   const child=(await pg.owner.query(`SELECT t.expected,t.reply,r.receipt,m.action_id,
     ARRAY(SELECT d.transaction_id::text FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS ops,
     ARRAY(SELECT d.file_id::text FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS files
    FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
    JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id) WHERE t.user_id=$1 AND t.id=$2`,[ownerId,b.id])).rows[0];
   assert.equal(child.expected.proposalPreview,recognitionRelationProposalPreview);assert.equal(child.receipt.result.proposalPreview.disposition,'not_applicable');assert.deepEqual(child.receipt.result.staged.outcomes,[{id:recognitionPreviewStep(recognitionRelationProposalPreview),status:'view_ready'}]);
   const selected=h.records.filter(x=>x.month===month&&x.index===0).flatMap(x=>x.txs).sort();assert.equal(selected.length,2);
   assert.equal(child.receipt.result.proposalPreview.populationDigest,recognitionDigest(selected));assert.ok(selected.every(id=>child.ops.includes(id)));
   const sealed=(await pg.owner.query(`SELECT ARRAY(SELECT d.transaction_id::text FROM finance.analyzer_dependency d WHERE d.user_id=$1 AND d.message_id=$2 ORDER BY 1) AS ops, ARRAY(SELECT d.file_id::text FROM finance.analyzer_statement_dependency d WHERE d.user_id=$1 AND d.message_id=$2 ORDER BY 1) AS files`,[ownerId,fixture.parent.id])).rows[0];
   assert.deepEqual(child.ops,sealed.ops);assert.deepEqual(child.files,sealed.files);assert.equal(child.files.length,3);assert.equal(child.action_id,null);assert.ok(!child.reply.answer.text.includes(needle));assert.deepEqual(await storedPin(fixture.chatId),pin);
   receipts.push({b,answer:r.v.answer,fixture});
  }
  const unrelated=await list('Покажи список расходных операций за январь 2024 года');
  assert.equal((await post(task,unrelated.turn(positivePair),self)).status,409);
  assert.equal((await post(task,pair.turn('Свяжи возврат с покупкой из последнего списка на сумму 150 ₽'),self)).status,409);
  const wrong=await post(state,{chatId:transfer.chatId,search:''},foreign);assert.ok([403,404].includes(wrong.status));
  assert.notEqual((await post(task,receipts[1]!.b,foreign)).status,200);
  await stop();stop=await launch();
  for(const {b,answer,fixture} of receipts){
   const r=await post(task,b,self);assert.equal(r.status,200,JSON.stringify(r.v));assert.equal(r.v.result.replayed,true);assert.deepEqual(r.v.answer,answer);
   const cold=await post(state,{chatId:fixture.chatId,search:''},self);assert.equal(cold.status,200);const newest=cold.v.chats.find((c:{id:string})=>c.id===fixture.chatId).messages.find((m:{id:string})=>m.id===b.id);assert.deepEqual(newest.answer,answer);
  }
  assert.deepEqual(await snap(),snapshot);
  await h.withdraw(1,'03');const withdrawn=await post(task,receipts[1]!.b,self);assert.equal(withdrawn.status,409);assert.ok(!JSON.stringify(withdrawn.v).includes(receipts[1]!.answer.text));
  for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.'+table)).rows[0].n,0);
 }finally{await stop();}
});
