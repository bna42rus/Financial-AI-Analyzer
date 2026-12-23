import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createServer} from '../src/server.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {recognitionFixedProposalPreview} from '../src/analyzer-recognition-read-contract.ts';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';

test('ordinary signed fixed proposals preserve exact populations and never apply changes',{timeout:140000},async t=>{
 const port=39769,h=await setupAppComparisonBooks(t,port,'semantic_budget',false,false,true),{pg,config,generation,owner,other}=h,task='/finance/analyzer-task',state='/finance/analyzer-state';
 const ruleId=randomUUID(),ownerId=owner.id;
 await pg.owner.query("INSERT INTO finance.rule(user_id,id,name,enabled,priority,conditions,assignments) VALUES($1,$2,'Учебный магазин',true,1,$3,$4)",[ownerId,ruleId,{merchantEquals:'Учебный получатель'},{merchant:'Магазин'}]);
 async function launch(){
  const rt=await issueRecognitionApplicationRuntime(config,h.open());
  try{const server=await createServer(config,undefined,rt);try{await server.fastify.listen({host:'127.0.0.1',port});}catch(e){await server.close();throw e;}
   return async()=>{try{await server.close();}finally{retireRecognitionDeterministicRuntime(rt);}};
  }catch(e){retireRecognitionDeterministicRuntime(rt);throw e;}
 }
 async function post(url:string,body:object,cookie=''){const r=await fetch(config.baseURL+url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(14000),
  headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
  return {status:r.status,v:await r.json(),cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};}
 async function snap(){const rows=[];for(const table of ['account','category','counterparty','rule','transaction','budget','action'])
  rows.push((await pg.owner.query('SELECT to_jsonb(x) AS row FROM finance.'+table+' x WHERE user_id=$1 ORDER BY id',[ownerId])).rows);
  return rows;}
 let stop=await launch();
 try{
  async function login(p:typeof owner){const r=await post('/auth/sign-in/email',{email:p.email,password:p.password});assert.equal(r.status,200);assert.ok(r.cookie);return r.cookie;}
  const self=await login(owner),foreign=await login(other),global=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},self);
  assert.equal(global.status,200);
  async function list(month:string,expected:number){
   const chatId=randomUUID(),chat=await post('/finance/analyzer-chat',{id:chatId,create:true},self);
   assert.equal(chat.status,200);const turn=(text:string)=>({id:randomUUID(),chatId,chatEpoch:String(chat.v.chatEpoch),generation,globalRevision:global.v.revision,text});
   const parent=turn('Покажи список расходных операций за '+month+' 2024 года'),p=await post(task,parent,self);assert.equal(p.status,200,JSON.stringify(p.v));
   assert.equal(p.v.answer.operationList.rows.length,expected,JSON.stringify(p.v));return {chatId,turn,parent};
  }
  const jan=await list('январь',2),march=await list('март',1);
  const storedPin=async(chatId:string)=>(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[ownerId,chatId])).rows[0].conversation;
  const snapshot=await snap(),receipts=[];
  for(const [fixture,text,needle] of [
   [jan,'Проверь правило «Учебный магазин» для операций из последнего списка','2 операций'],
   [jan,'Назначь покупкам из последнего списка категорию «Еда вне дома»','2 операций'],
   [jan,'Будущие покупки в магазине из последнего списка относить к категории «Транспорт»','Учебный получатель'],
   [jan,'Создай будущее правило «Доставка» по операциям из последнего списка: назначь категорию «Транспорт»','Доставка'],
   [jan,'Назначь похожим покупкам из последнего списка категорию подтверждённого образца','Ручные назначения'],
   [march,'Раздели покупку из последнего списка: «Транспорт» — 100 ₽; «Еда вне дома» — 210,05 ₽','Разделить покупку'],
  ] as const){
   const pin=await storedPin(fixture.chatId),b=fixture.turn(text),r=await post(task,b,self);assert.equal(r.status,200,text+': '+JSON.stringify(r.v));assert.equal(r.v.result.understandingCalls,0);assert.equal(r.v.result.status,'ok');assert.equal(r.v.answer.mode,'deterministic');assert.ok(r.v.answer.text.includes(needle),r.v.answer.text);
   assert.match(r.v.answer.text,/Ничего не изменено; этот черновик нельзя применить/);assert.ok(!Object.hasOwn(r.v.answer,'proposal')&&!Object.hasOwn(r.v.answer,'actionId'));assert.doesNotMatch(r.v.answer.text,/[0-9a-f]{8}-[0-9a-f]{4}-/iu);
   const child=(await pg.owner.query(`SELECT t.expected,t.reply,r.receipt,m.action_id,
     ARRAY(SELECT d.transaction_id::text FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS ops,
     ARRAY(SELECT d.file_id::text FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS files
    FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
    JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id) WHERE t.user_id=$1 AND t.id=$2`,[ownerId,b.id])).rows[0];
   assert.equal(child.expected.proposalPreview,recognitionFixedProposalPreview);assert.equal(child.receipt.result.proposalPreview.disposition,'not_applicable');assert.deepEqual(child.receipt.result.staged.outcomes,[{id:'change-fixed-selection-preview',status:'view_ready'}]);
   assert.deepEqual(child.ops,h.records.filter(x=>x.month===(fixture===jan?'01':'03')&&x.index===0).flatMap(x=>x.txs).sort());
   assert.equal(child.files.length,3);assert.equal(child.action_id,null);assert.ok(!child.reply.answer.text.includes(needle));assert.deepEqual(await storedPin(fixture.chatId),pin);
   receipts.push({b,answer:r.v.answer});
  }
  for(const [fixture,bad] of [
   [jan,'Свяжи возврат с покупкой из последнего списка на полную сумму возврата'], // no refund
   [jan,'Зарегистрируй получателя «Мои» для переводов из последнего списка и создай правило для будущих переводов'], // not transfers
   [jan,'Раздели покупку из последнего списка: «Транспорт» — 100 ₽; «Еда вне дома» — 250 ₽'], // not one purchase
   [march,'Раздели покупку из последнего списка: «Транспорт» — 100 ₽; «Еда вне дома» — 200 ₽'], // wrong total
   [jan,'Проверь правило «Не существующее» для операций из последнего списка']
  ] as const){const r=await post(task,fixture.turn(bad),self);assert.equal(r.status,409,bad+': '+JSON.stringify(r.v));}
  const last=receipts[receipts.length-1]!,wrong=await post(state,{chatId:march.chatId,search:''},foreign);assert.ok([403,404].includes(wrong.status));
  assert.notEqual((await post(task,last.b,foreign)).status,200);
  await stop();stop=await launch();
  for(const {b,answer} of receipts){const r=await post(task,b,self);assert.equal(r.status,200,JSON.stringify(r.v));assert.equal(r.v.result.replayed,true);assert.deepEqual(r.v.answer,answer);}
  const cold=await post(state,{chatId:march.chatId,search:''},self);assert.equal(cold.status,200);const newest=cold.v.chats.find((c:{id:string})=>c.id===march.chatId).messages.find((m:{id:string})=>m.id===last.b.id);
  assert.deepEqual(newest.answer,last.answer);assert.deepEqual(await snap(),snapshot);
  await h.withdraw(1,'03');const withdrawn=await post(task,last.b,self);assert.equal(withdrawn.status,409);assert.ok(!JSON.stringify(withdrawn.v).includes(last.answer.text));
  for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.'+table)).rows[0].n,0);
 }finally{await stop();}
});
