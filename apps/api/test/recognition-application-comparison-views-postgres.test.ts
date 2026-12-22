import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {inspectProtectedLedgerViewStage} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';

const port=39769,task='/finance/analyzer-task',state='/finance/analyzer-state',month=(s:string)=>'Покажи расходы за '+s+' 2024 по категориям';
const hist='Сравни два последних месяца из нашего разговора. По каким категориям рост?';
const categories='Сравни расходы по категориям «Транспорт» и «Еда вне дома» за январь 2024';
const accounts='Сравни расходы по счетам «Учебный счёт архива» и «Карта для поездок» за январь 2024. Покажи разницу в рублях';
const norm=(s:string)=>s.replace(/[\u00a0\u202f]/gu,' '),sort=(a:readonly string[])=>[...a].sort();

for(const interval of [false,true])test(interval?'ordinary interval: separately certified accounts and categories, cold replay and withdrawal without extrapolation':
 'selected stock history: two signed grouped parents, two named categories or two named accounts; unrelated statements stay unrelated',
 {timeout:140_000},async t=>{
 const h=await setupAppComparisonBooks(t,port,interval?'interval_archive':'individual_archive'),{generation,config}=h;
 async function launch(){
  const rt=await issueRecognitionApplicationRuntime(config,h.open());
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
  if(interval){
   const date='с 1 января по 29 февраля 2024 года',two=await fresh(accounts.replace('за январь 2024',date)),cats=await fresh(categories.replace('за январь 2024',date));
   const a=await ask(two,'planless'),c=await ask(cats,'planless');assert.match(norm(a.text),/350,00 ₽/u);assert.match(norm(a.text),/32,00 ₽/u);
   assert.match(norm(a.text),/318,00 ₽/u);assert.match(norm(c.text),/138,31 ₽/u);assert.match(norm(c.text),/271,69 ₽/u);
   const one=await row(two),r=one.receipt.result.staged,rc=r.outcomes[0].output;
   assert.equal(rc.version,'cashneuro-recognition-protected-ledger-view/6');assert.deepEqual(rc.entityComparison.window,{from:'2024-01-01',through:'2024-02-29'});
   assert.equal(inspectProtectedLedgerViewStage(r,rc.frame).status,'protected_view');
   const wrong=structuredClone(r);wrong.outcomes[0].output.version='cashneuro-recognition-protected-ledger-view/5';
   assert.equal(inspectProtectedLedgerViewStage(wrong,rc.frame).status,'invalid','a legacy monthly receipt cannot attest this interval');
   const named=h.records.filter(x=>x.month==='01'&&x.index<2);assert.deepEqual(one.files,sort(named.map(x=>x.seed.fileId)));
   assert.deepEqual(one.transactions,sort(named.flatMap(x=>x.txs)));assert.deepEqual(one.receipt.calls,[]);
   const separate=await row(cats);assert.deepEqual(separate.files,sort(h.records.filter(x=>x.month==='01').map(x=>x.seed.fileId)));
   const foreign=await post(state,{chatId:two.chatId,search:''},other);assert.ok([403,404].includes(foreign.status));assert.doesNotMatch(JSON.stringify(foreign.v),/350,00|318,00/u);
   await stop();stop=await launch();await live(two,a);await live(cats,c);assert.deepEqual(await ask(two,'planless',true),a);
   const noApril=await fresh(accounts.replace('за январь 2024','с 1 января по 1 апреля 2024 года'));
   const uncovered=await post(task,noApril,self);
   assert.ok([200,409].includes(uncovered.status));assert.doesNotMatch(JSON.stringify(uncovered.v),/сверенным выпискам|350,00|318,00|₽/u,'a missing April certificate cannot produce an exact pair or a zero');
   await h.withdraw(2,'01');await withheld(cats);await live(two,a);
   await h.withdraw(0,'01');await withheld(two);const lost=await post(task,two,self);
   assert.ok([404,409].includes(lost.status));assert.doesNotMatch(JSON.stringify(lost.v),/350,00|318,00/u);
   const tally=await h.pg.owner.query(`SELECT (SELECT count(*)::int FROM commerce.analyzer_request) calls,
    (SELECT count(*)::int FROM commerce.ai_cost_reservation) holds,(SELECT count(*)::int FROM commerce.analyzer_usage) units,
    (SELECT count(*)::int FROM finance.transaction) rows,(SELECT count(*)::int FROM finance.ingestion_file) files`);
   assert.deepEqual(tally.rows[0],{calls:0,holds:0,units:0,rows:12,files:6});
   return;
  }
  const jan=await fresh(month('январь')),mar=next(jan,month('март')),growth=next(mar,hist);
  const j=await ask(jan,'ok'),m=await ask(mar,'ok');assert.equal(j.categoryGroups.totalMinor,'41000');assert.equal(m.categoryGroups.totalMinor,'49400');
  const growthAnswer=await ask(growth,'planless'),s=norm(growthAnswer.text);assert.match(s,/^Категории с ростом/u);
  assert.match(s,/Транспорт:.*\+204,26 ₽/u);assert.ok(!s.includes('Еда вне дома:'),'declining categories are not growth');
  const cat=await fresh(categories),catAnswer=await ask(cat,'planless'),c=norm(catAnswer.text);
  assert.match(c,/«Транспорт»: 138,31 ₽/u);assert.match(c,/«Еда вне дома»: 271,69 ₽/u);
  const card=await fresh(accounts),cardAnswer=await ask(card,'planless'),a=norm(cardAnswer.text);
  assert.match(a,/«Учебный счёт архива»: 350,00 ₽/u);assert.match(a,/«Карта для поездок»: 32,00 ₽/u);
  assert.match(a,/Разница между счетами: 318,00 ₽/u);assert.doesNotMatch(a,/Накопительный карман|410,00/u);
  const calendar=h.records.filter(r=>r.month==='01'),pair=calendar.filter(r=>r.index<2);
  for(const [b,answer,records,ver] of [[growth,growthAnswer,h.records,4],[cat,catAnswer,calendar,5],[card,cardAnswer,pair,5]] as const){
   await live(b,answer);const r=await row(b);assert.equal(r.expected.protectedComparisonProfile,'cashneuro-isolated-unified-ledger-comparison/1');
   assert.equal(r.receipt.result.staged.outcomes[0].output.version,'cashneuro-recognition-protected-ledger-view/'+ver);
   assert.deepEqual(r.receipt.calls,[]);assert.notEqual(r.answer.text,answer.text);assert.deepEqual(r.files,sort(records.map(s=>s.seed.fileId)));
   assert.deepEqual(r.transactions,sort(records.flatMap(s=>s.txs)));
  }
  await withheld(jan);await withheld(mar);
  const foreign=await post(state,{chatId:card.chatId,search:''},other);assert.ok([403,404].includes(foreign.status));assert.doesNotMatch(JSON.stringify(foreign.v),/350,00|318,00/u);
  await stop();stop=await launch();
  for(const [b,answer] of [[growth,growthAnswer],[cat,catAnswer],[card,cardAnswer]] as const){
   await live(b,answer);assert.deepEqual(await ask(b,'planless',true),answer);
  }
  await h.withdraw(2,'03');await withheld(growth);await live(cat,catAnswer);await live(card,cardAnswer);
  await h.withdraw(2,'01');await withheld(cat);await live(card,cardAnswer);assert.deepEqual(await ask(card,'planless',true),cardAnswer);
  await h.withdraw(0,'01');await withheld(card);
  const liveLoss=await post(task,card,self);assert.ok([404,409].includes(liveLoss.status));assert.doesNotMatch(JSON.stringify(liveLoss.v),/350,00|318,00/u);
  const n=await h.pg.owner.query(`SELECT (SELECT count(*)::int FROM commerce.analyzer_request) AS calls,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation) AS holds,(SELECT count(*)::int FROM commerce.analyzer_usage) AS units,
   (SELECT count(*)::int FROM finance.transaction) AS rows,(SELECT count(*)::int FROM finance.ingestion_file) AS files`);
  assert.deepEqual(n.rows[0],{calls:0,holds:0,units:0,rows:12,files:6});
  console.log('STOCK_SQL_4_5_HISTORY_CATEGORIES_OWNED_ACCOUNTS_COLD_AND_SELECTIVE_WITHDRAWAL');
 }finally{await stop();}
});
