import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {editFinance,financeView} from '../src/finance.ts';
import {withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {test} from 'node:test';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {inspectProtectedLedgerViewStage} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';

const port=39768,task='/finance/analyzer-task',state='/finance/analyzer-state';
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
test('ordinary exact scoped list /2: whole membership, 50/51/0, category, bank, exact merchant, cold read, withdrawal, no proposal authority',{timeout:140000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget',false,true);
 // Same-prefix merchant must not pass the exact merchant predicate. This is
 // only a synthetic user classification change, not altered statement facts.
 const near=h.records.find(r=>r.month==='01'&&r.index===0)!.txs[0]!;
 await withinSyntheticCreditActor(h.pg,h.owner.id,async db=>{
  const current=await financeView(db,h.owner.id);
  await editFinance(db,h.owner.id,{actionId:randomUUID(),generation:current.generation,revision:current.revision,
   intent:{kind:'operation',id:near,patch:{merchant:'Учебный получатель рядом'}}});
 });
 const {post,fresh,ask,live,withheld,row,self,other,restart,close}=await start(h);
 try{
  const q=(scope:string,month='январь',metric='расходных')=>`Покажи список ${metric} операций по ${scope} за ${month} 2024 года`;
  const jan=h.records.filter(r=>r.month==='01'),expected=jan.flatMap(r=>r.seed.rows.map((v,i)=>({...v,id:r.txs[i]!}))),allIds=sort(expected.map(v=>v.id));
  const bank=await fresh(q('банку «Т-Банк»')),a=await ask(bank,'planless'),s=norm(a.text);assert.match(s,/Количество операций: 50/u);
  const lines=s.split('\n').filter(l=>/^2024-01-/u.test(l));assert.equal(lines.length,50);
  const amounts=expected.map(x=>({day:x.operationDate.date,n:-BigInt(x.amountMinor)})).sort((a,b)=>a.day<b.day?1:a.day>b.day?-1:Number(a.n-b.n));
  const display=(n:bigint)=>`${(n/100n).toLocaleString('ru-RU')},${String(n%100n).padStart(2,'0')} ₽`;
  assert.deepEqual(lines,amounts.map(v=>norm(`${v.day}: ${display(v.n)}`)));assert.match(s,new RegExp(norm(display(amounts.reduce((p,x)=>p+x.n,0n))).replace(/[.]/gu,'\\.')));
  const r=await row(bank),staged=r.receipt.result.staged,rc=staged.outcomes[0].output;
  assert.equal(rc.version,'cashneuro-recognition-protected-ledger-view/9');assert.equal(r.expected.protectedLedgerView,'application_scoped_operation_list');
  assert.deepEqual(r.transactions,allIds);assert.deepEqual(r.files,sort(jan.map(x=>x.seed.fileId)));assert.deepEqual(r.receipt.calls,[]);
  assert.ok(!JSON.stringify(r.answer).includes('2024-01-'));for(const id of allIds)assert.ok(!JSON.stringify(a).includes(id));
  const down=structuredClone(staged);down.outcomes[0].output.version='cashneuro-recognition-protected-ledger-view/1';assert.equal(inspectProtectedLedgerViewStage(down,rc.frame).status,'invalid');
  const cat=await fresh(q('категории «Транспорт»')),c=await ask(cat,'planless');
  const selected=jan.flatMap(t=>t.seed.rows.flatMap((v,i)=>i%2===0?[{...v,id:t.txs[i]!}]:[]));
  assert.match(norm(c.text),new RegExp(`Количество операций: ${selected.length}`));assert.deepEqual((await row(cat)).transactions,sort(selected.map(v=>v.id)));
  assert.match(norm(c.text),new RegExp(norm(display(selected.reduce((p,x)=>p-BigInt(x.amountMinor),0n))).replace(/[.]/gu,'\\.')));
  const merchant=await fresh(q('продавцу «Учебный получатель»')),m=await ask(merchant,'planless');assert.match(norm(m.text),/Количество операций: 49/u);assert.deepEqual((await row(merchant)).transactions,allIds.filter(id=>id!==near));
  const nearList=await fresh(q('продавцу «Учебный получатель рядом»')),single=await ask(nearList,'planless');assert.match(norm(single.text),/Количество операций: 1\./u);assert.deepEqual((await row(nearList)).transactions,[near]);
  const zero=await fresh(q('банку «Т-Банк»','март','доходных')),none=await ask(zero,'planless');assert.match(norm(none.text),/Количество операций: 0/u);assert.match(none.text,/таких операций нет/u);assert.deepEqual((await row(zero)).transactions,[]);
  // 51 is never truncated to 50. An undeclared second condition cannot widen the list.
  for(const text of [q('банку «Т-Банк»','март'),q('продавцу «Учебный получатель»','март'),q('категории «Транспорт»')+' кроме такси']){
   const reject=await post(task,await fresh(text),self);assert.equal(reject.status,409,JSON.stringify(reject.v));assert.doesNotMatch(JSON.stringify(reject.v),/Итого по сверенным выпискам|contributionMinor|2024-03-1\d:/u);
  }
  const foreign=await post(state,{chatId:bank.chatId,search:''},other);assert.ok([403,404].includes(foreign.status));
  const actions=await h.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[h.owner.id]);
  const mutation=await post(task,{...bank,id:randomUUID(),text:'Задай комментарий «Не изменять» для всех операций из последнего списка.'},self);
  assert.equal(mutation.status,409);assert.doesNotMatch(JSON.stringify(mutation.v),/Черновик для операций/u);assert.deepEqual((await h.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[h.owner.id])).rows,actions.rows);
  await restart();await live(bank,a);await live(cat,c);await live(merchant,m);await live(nearList,single);await live(zero,none);assert.deepEqual(await ask(bank,'planless',true),a);
  await h.withdraw(1,'01');await withheld(bank);await withheld(cat);await withheld(merchant);await withheld(nearList);await live(zero,none);
  const lost=await post(task,bank,self);assert.ok([404,409].includes(lost.status));assert.doesNotMatch(JSON.stringify(lost.v),/Количество операций: 50|2024-01-1\d:/u);
  const billing=await h.pg.owner.query('SELECT (SELECT count(*)::int FROM commerce.analyzer_request) calls,(SELECT count(*)::int FROM commerce.ai_cost_reservation) holds');
  assert.deepEqual(billing.rows,[{calls:0,holds:0}]);
 }finally{await close();}
});
