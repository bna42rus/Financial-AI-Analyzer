import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {previewFinance,commitFinance,financeView} from '../src/finance.ts';
import {withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {createServer} from '../src/server.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {recognitionCatalogueDraftOutput,recognitionTermsDraftOutput,recognitionBudgetDecisionPreview,recognitionManagementPreview,recognitionPreviewStep} from '../src/analyzer-recognition-read-contract.ts';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';

test('ordinary catalogue children bind explicit roles on the current signed parent, never financial actions or operation selections',{timeout:140000},async t=>{
 const port=39766,h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,generation,owner,other}=h,task='/finance/analyzer-task',state='/finance/analyzer-state';
 const ruleId=randomUUID(),partyId=randomUUID(),ownerId=owner.id;
 await pg.owner.query("INSERT INTO finance.counterparty(user_id,id,name,state) VALUES($1,$2,'Транспорт','registered')",[ownerId,partyId]);
 await pg.owner.query("INSERT INTO finance.rule(user_id,id,name,enabled,priority,conditions,assignments) VALUES($1,$2,'Учебный магазин',true,1,$3,$4)",[ownerId,ruleId,{merchantEquals:'Рынок'},{merchant:'Магазин'}]);
 await pg.owner.query("INSERT INTO finance.budget(user_id,id,name,definition,limits) VALUES($1,$2,'Текущий бюджет',$3,$4)",[ownerId,randomUUID(),
  {filter:{},basis:'net',period:{kind:'month'},timezone:'Europe/Moscow'},JSON.stringify([{from:'2020-01-01',limitMinor:'12550'}])]);
 await pg.owner.query("INSERT INTO finance.budget(user_id,id,name,definition,limits) VALUES($1,$2,'Другой бюджет',$3,$4)",[ownerId,randomUUID(),
  {filter:{},basis:'net',period:{kind:'month'},timezone:'Europe/Moscow'},JSON.stringify([{from:'2020-01-01',limitMinor:'12500'}])]);
 await pg.owner.query("INSERT INTO finance.budget(user_id,id,name,definition,limits) VALUES($1,$2,'Годовой бюджет',$3,$4)",[ownerId,randomUUID(),
  {filter:{},basis:'net',period:{kind:'year'},timezone:'Europe/Moscow'},JSON.stringify([{from:'2020-01-01',limitMinor:'12500'}])]);
 // The undo positive fixture is a real historical native merge on private
 // synthetic data, prepared BEFORE any analyzer activity. The analyzer never
 // commits the proposed undo. Attach its historical chat link after the
 // fresh signed list has been established; no forged C10 receipt.
 const mergeId=randomUUID(),donor=randomUUID(),target=randomUUID();
 await pg.owner.query("INSERT INTO finance.counterparty(user_id,id,name,state) VALUES($1,$2,'Исторический получатель','registered'),($1,$3,'Объединённая карточка','registered')",[ownerId,donor,target]);
 await withinSyntheticCreditActor(pg,ownerId,async db=>{
  const w=await financeView(db,ownerId);
  await previewFinance(db,ownerId,{actionId:mergeId,generation:w.generation,revision:w.revision,intent:{kind:'merge_counterparties',id:target,sourceIds:[donor]}});
  await commitFinance(db,ownerId,{actionId:mergeId});
 });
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
  assert.equal(global.status,200);const chatId=randomUUID(),chat=await post('/finance/analyzer-chat',{id:chatId,create:true},self);
  assert.equal(chat.status,200);const turn=(text:string)=>({id:randomUUID(),chatId,chatEpoch:String(chat.v.chatEpoch),generation,globalRevision:global.v.revision,text});
  const noParent=await post(task,turn('Отмени последнее подтверждённое изменение в этом чате'),self);assert.equal(noParent.status,409);
  const parent=turn('Покажи список расходных операций за январь 2024 года'),p=await post(task,parent,self);assert.equal(p.status,200,JSON.stringify(p.v));assert.ok(p.v.answer.operationList.rows.length>0);
  const noHistory=await post(task,turn('Отмени последнее объединение контрагентов в этом чате'),self);assert.equal(noHistory.status,409);
  const old=(await pg.owner.query("SELECT committed_at,committed_revision::text AS revision FROM finance.action WHERE user_id=$1 AND id=$2 AND status='committed' AND undo_patch IS NOT NULL",[ownerId,mergeId])).rows[0];assert.ok(old);
  await pg.owner.query(`INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request,action_id,created_at)
   VALUES($1,$2,$3,'Историческое синтетическое объединение',$4,$5,$6,$7)`,
   [ownerId,randomUUID(),chatId,{registryVersion,mode:'deterministic',text:'Синтетическое предыдущее решение',generation,revision:old.revision,computedAt:old.committed_at.toISOString()},
    {chatId,text:'Синтетическое предыдущее решение',filter:{},contextId:null},mergeId,old.committed_at]);
  const storedPin=async()=>(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[ownerId,chatId])).rows[0].conversation;
  const pin=await storedPin(),snapshot=await snap(),receipts=[];
  for(const [text,needle] of [
   ['Переименуй счёт «Карта для поездок» в «Плановый счёт»','Плановый счёт'],
   ['Переименуй категорию «Транспорт» в «Будущая категория»','Будущая категория'],
   ['Переименуй контрагента «Транспорт» в «Будущий получатель»','Будущий получатель'],
   ['Добавь категорию расходов «Будущие поездки» в категории «Транспорт»','Будущие поездки'],
   ['Создай контрагента «Будущая фирма»','Будущая фирма'],
   ['Отключи правило «Учебный магазин»','Выключить'],
   ['Установи общую модель учёта кредитов: «экономический смысл»','Экономический смысл'],
   ['Добавь правило «Доставка»: если магазин равен «Тестовый магазин», то назначь категорию «Транспорт»','Категория'],
   ['Создай бюджет «Будущие поездки» с лимитом 1 234,05 ₽ на квартал, за вычетом возвратов, с текущего периода','1 234,05 ₽'],
   ['Установи лимит бюджета «Текущий бюджет»: 0,01 RUB с текущего периода','0,01 ₽'],
   ['Уменьши лимит бюджета «Текущий бюджет» до 100 RUB с текущего периода','По сохранённому плану'],
   ['Перенеси 25,50 RUB из бюджета «Текущий бюджет» в бюджет «Другой бюджет» с текущего периода','Сумма лимитов сохраняется'],
   ['Объедини контрагента «Транспорт» с контрагентом «Объединённая карточка»','Транспорт'],
   ['Измени условие магазина в правиле «Учебный магазин» на «Местная лавка»','Местная лавка'],
   ['Добавь категории из справочника: «Стоматология»','Стоматология'],
   ['Привяжи распознаваемую категорию «Такси» к категории «Транспорт»','Такси'],
   ['Отмени последнее подтверждённое изменение в этом чате','обратимая запись'],
   ['Отмени последнее объединение контрагентов в этом чате','обратимая запись'],
  ] as const){
   const b=turn(text),r=await post(task,b,self);assert.equal(r.status,200,text+': '+JSON.stringify(r.v));assert.equal(r.v.result.understandingCalls,0);assert.equal(r.v.result.status,'ok');assert.equal(r.v.answer.mode,'deterministic');assert.ok(r.v.answer.text.includes(needle));assert.match(r.v.answer.text,/Ничего не изменено/);
   assert.ok(!Object.hasOwn(r.v.answer,'proposal')&&!Object.hasOwn(r.v.answer,'actionId'));assert.doesNotMatch(r.v.answer.text,/[0-9a-f]{8}-[0-9a-f]{4}-/iu);
   const child=(await pg.owner.query(`SELECT t.expected,t.reply,r.receipt,m.action_id,
     (SELECT count(*)::int FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id)) AS ops,
     (SELECT count(*)::int FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id)) AS files
    FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
    JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id) WHERE t.user_id=$1 AND t.id=$2`,[ownerId,b.id])).rows[0];
   const version:typeof recognitionCatalogueDraftOutput|typeof recognitionTermsDraftOutput|typeof recognitionBudgetDecisionPreview|typeof recognitionManagementPreview=receipts.length<7?recognitionCatalogueDraftOutput:receipts.length<10?recognitionTermsDraftOutput:receipts.length<12?recognitionBudgetDecisionPreview:recognitionManagementPreview;
   if(version===recognitionBudgetDecisionPreview){assert.match(r.v.answer.text,/По сохранённому плану/);assert.doesNotMatch(r.v.answer.text,/Сохранённый факт:/);}
   assert.equal(child.expected.proposalPreview,version);assert.equal(child.receipt.result.proposalPreview.disposition,'not_applicable');assert.deepEqual(child.receipt.result.staged.outcomes,[{id:recognitionPreviewStep(version),status:'view_ready'}]);
   assert.equal(child.ops+child.files,0);assert.equal(child.action_id,null);assert.ok(!child.reply.answer.text.includes(needle));assert.deepEqual(await storedPin(),pin);
   receipts.push({b,answer:r.v.answer});
  }
  for(const bad of ['Переименуй контрагента «Не мой получатель» в «Второе имя»','Создай контрагента «Транспорт»','Переименуй счёт «Карта для поездок» в «Накопительный карман»','Создай категорию доходов «Поступления» в категории «Транспорт»',
   'Установи лимит бюджета «Чужой бюджет»: 100 RUB с текущего периода','Создай бюджет «Текущий бюджет»: 15 ₽ на год, без вычета возвратов, с текущего периода',
   'Добавь правило «Учебный магазин»: если описание содержит «доставка», то назначь категорию «Транспорт»',
   'Добавь правило «Еда»: если магазин содержит «магазин», то назначь категорию «Нет такой категории»',
   'Перенеси 25,50 RUB из бюджета «Текущий бюджет» в бюджет «Годовой бюджет» с текущего периода',
   'Перенеси 200 RUB из бюджета «Текущий бюджет» в бюджет «Другой бюджет» с текущего периода',
   'Уменьши лимит бюджета «Текущий бюджет» до 999 RUB с текущего периода',
   'Объедини контрагента «Транспорт» с контрагентом «Транспорт»','Измени условие магазина в правиле «Учебный магазин» на «Рынок»',
   'Привяжи распознаваемую категорию «Такси» к категории «Не существующая категория»']){
   const r=await post(task,turn(bad),self);assert.equal(r.status,409,bad+': '+JSON.stringify(r.v));}
  const last=receipts[receipts.length-1]!,wrong=await post(state,{chatId,search:''},foreign);assert.ok([403,404].includes(wrong.status));
  const otherTurn=await post(task,last.b,foreign);assert.notEqual(otherTurn.status,200);assert.ok(!JSON.stringify(otherTurn.v).includes(last.answer.text));
  await stop();stop=await launch();
  for(const {b,answer} of receipts){const r=await post(task,b,self);assert.equal(r.status,200,JSON.stringify(r.v));assert.equal(r.v.result.replayed,true);assert.deepEqual(r.v.answer,answer);}
  const cold=await post(state,{chatId,search:''},self);assert.equal(cold.status,200);const newest=cold.v.chats.find((c:{id:string})=>c.id===chatId).messages.find((m:{id:string})=>m.id===last.b.id);
  assert.deepEqual(newest.answer,last.answer);assert.deepEqual(await snap(),snapshot);
  await h.withdraw(1,'01');const withdrawn=await post(task,last.b,self);assert.equal(withdrawn.status,409);assert.ok(!JSON.stringify(withdrawn.v).includes(last.answer.text));
  for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.'+table)).rows[0].n,0);
 }finally{await stop();}
});
