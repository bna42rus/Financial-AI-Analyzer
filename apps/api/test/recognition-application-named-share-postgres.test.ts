import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {commitFinance,editFinance,financeView,previewFinance} from '../src/finance.ts';
import {withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {test} from 'node:test';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {inspectProtectedLedgerViewStage} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';

const port=39766,task='/finance/analyzer-task',state='/finance/analyzer-state';
const norm=(s:string)=>s.replace(/[\u00a0\u202f]/gu,' '),sort=(a:readonly string[])=>[...a].sort();
async function start(h:Awaited<ReturnType<typeof setupAppComparisonBooks>>){
 const {generation,config}=h;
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
  type Turn=Awaited<ReturnType<typeof fresh>>;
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
  return {post,fresh,ask,live,withheld,row,self,other,restart:async()=>{await stop();stop=await launch();},close:()=>stop()};
 }catch(e){await stop();throw e;}
}
test('ordinary operator: share uses the whole exact registered category partition, including proven absence and selective withdrawal',{timeout:140000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget');
 const {post,fresh,ask,live,withheld,row,self,other,restart,close}=await start(h);
 try{
  const q=(name:string)=>'Какой процент всех чистых расходов занимает категория «'+name+'» за январь 2024 года?';
  const b=await fresh(q('Транспорт')),a=await ask(b,'planless'),s=norm(a.text);
  const receipts=h.records.filter(r=>r.month==='01'),numerator=receipts.reduce((v,r)=>v-BigInt(r.seed.rows[0]!.amountMinor),0n);
  const denominator=receipts.flatMap(r=>r.seed.rows).reduce((v,r)=>v-BigInt(r.amountMinor),0n);
  assert.deepEqual([numerator,denominator],[13831n,41000n]);assert.match(s,/33,73%/u);assert.match(s,/138,31 ₽/u);assert.match(s,/410,00 ₽/u);
  const saved=await row(b),staged=saved.receipt.result.staged,rc=staged.outcomes[0].output;
  assert.equal(saved.expected.protectedLedgerView,'application_named_expense_category_share');assert.equal(rc.version,'cashneuro-recognition-protected-ledger-view/8');
  assert.deepEqual(saved.transactions,sort(receipts.flatMap(r=>r.txs)));assert.deepEqual(saved.files,sort(receipts.map(r=>r.seed.fileId)));
  assert.deepEqual(saved.receipt.calls,[]);assert.ok(!JSON.stringify(saved.answer).includes('33,73'));
  const downgrade=structuredClone(staged);downgrade.outcomes[0].output.version='cashneuro-recognition-protected-ledger-view/1';
  assert.equal(inspectProtectedLedgerViewStage(downgrade,rc.frame).status,'invalid');
  const absent=await h.pg.owner.query<{name:string}>(`SELECT name FROM finance.category WHERE user_id=$1 AND role='expense' AND parent_id IS NULL AND NOT hidden
   AND name NOT IN ('Транспорт','Еда вне дома') ORDER BY name LIMIT 1`,[h.owner.id]);
  assert.ok(absent.rows[0]);const bv=await fresh(q(absent.rows[0]!.name)),zero=await ask(bv,'planless');assert.match(norm(zero.text),/0,00%/u);
  const ambiguous=await post(task,await fresh(q('Транспорт').replace('категория ','')),self);assert.equal(ambiguous.status,409);
  assert.match(JSON.stringify(ambiguous.v),/ANALYZER_SHARE_NAME_ROLE_REQUIRED/);assert.doesNotMatch(JSON.stringify(ambiguous.v),/138,31|33,73/);
  const foreign=await post(state,{chatId:b.chatId,search:''},other);assert.ok([403,404].includes(foreign.status));
  await restart();await live(b,a);assert.deepEqual(await ask(b,'planless',true),a);
  await h.withdraw(2,'03');await live(b,a);await h.withdraw(2,'01');await withheld(b);await withheld(bv);
  const blocked=await post(task,b,self);assert.ok([404,409].includes(blocked.status));assert.doesNotMatch(JSON.stringify(blocked.v),/138,31|33,73/);
  const billing=await h.pg.owner.query('SELECT (SELECT count(*)::int FROM commerce.analyzer_request) calls,(SELECT count(*)::int FROM commerce.ai_cost_reservation) holds');
  assert.deepEqual(billing.rows,[{calls:0,holds:0}]);
 }finally{await close();}
});

test('ordinary operator: parent expense breakdown conserves exact signed operations, isolates children and withdraws with its source',{timeout:140000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget');
 const receipts=h.records.filter(r=>r.month==='01');
 await withinSyntheticCreditActor(h.pg,h.owner.id,async db=>{
  const catalog=await financeView(db,h.owner.id),root=catalog.categories.find(c=>c.name==='Транспорт'&&!c.parentId)!;
  for(const [i,name] of ['Учебный автобус','Учебная парковка'].entries()){
   const id=randomUUID(),actionId=randomUUID(),current=await financeView(db,h.owner.id);
   await previewFinance(db,h.owner.id,{actionId,generation:current.generation,revision:current.revision,
    intent:{kind:'category',id,create:true,patch:{name,role:'expense',parentId:root.id}}});
   await commitFinance(db,h.owner.id,{actionId});
   const next=await financeView(db,h.owner.id);
   await editFinance(db,h.owner.id,{actionId:randomUUID(),generation:next.generation,revision:next.revision,
    intent:{kind:'operation',id:receipts[i]!.txs[0]!,patch:{role:'expense',categoryId:root.id,subcategoryId:id}}});
  }
 });
 const {post,fresh,ask,live,withheld,row,self,other,restart,close}=await start(h);
 try{
  const q='Покажи расходы по подкатегориям категории «Транспорт» за январь 2024 года',b=await fresh(q),a=await ask(b,'planless'),s=norm(a.text);
  assert.match(s,/Учебный автобус: 110,01 ₽/u);assert.match(s,/Учебная парковка: 21,23 ₽/u);assert.match(s,/Без подкатегории: 7,07 ₽/u);
  const own=receipts.map(r=>-BigInt(r.seed.rows[0]!.amountMinor));
  assert.deepEqual(own,[11001n,2123n,707n]);assert.equal(own.reduce((a,b)=>a+b),13831n);
  assert.match(s,/Итого по сверенным выпискам: 138,31 ₽/u);assert.doesNotMatch(s,/271,69|410,00|Еда вне дома/u);
  const r=await row(b),staged=r.receipt.result.staged,rc=staged.outcomes[0].output;
  assert.equal(rc.version,'cashneuro-recognition-protected-ledger-view/7');assert.equal(r.expected.protectedLedgerView,'application_expense_subcategory_breakdown');
  assert.deepEqual(r.transactions,sort(receipts.map(r=>r.txs[0]!)));assert.deepEqual(r.files,sort(receipts.map(r=>r.seed.fileId)));
  assert.deepEqual(r.receipt.calls,[]);const downgraded=structuredClone(staged);
  downgraded.outcomes[0].output.version='cashneuro-recognition-protected-ledger-view/2';assert.equal(inspectProtectedLedgerViewStage(downgraded,rc.frame).status,'invalid');
  const denied=await post(task,await fresh(q+' за исключением расходов по выходным'),self);
  assert.ok([200,409].includes(denied.status));assert.doesNotMatch(JSON.stringify(denied.v),/138,31|110,01|Итого по сверенным выпискам/u);
  const foreign=await post(state,{chatId:b.chatId,search:''},other);assert.ok([403,404].includes(foreign.status));
  await restart();await live(b,a);assert.deepEqual(await ask(b,'planless',true),a);
  await h.withdraw(1,'03');await live(b,a);await h.withdraw(1,'01');await withheld(b);
  const lost=await post(task,b,self);assert.ok([404,409].includes(lost.status));assert.doesNotMatch(JSON.stringify(lost.v),/138,31|110,01/);
 }finally{await close();}
});
