import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {protectedCategoryComparisonVersion,protectedLedgerViewPlaceholder} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {recognitionProtectedCategoryComparisonView} from '../src/analyzer-recognition-read-contract.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,editFinance,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const question='Сопоставь расходы по категориям за март 2024 года относительно периода с 2024-01-01 по 2024-01-31.';
const fallback='Сравни расходы по категориям за январь 2024 года и за март 2024 года.';
const chat='/finance/analyzer-chat',task='/finance/analyzer-task',state='/finance/analyzer-state';
const janWindow={from:'2024-01-01',through:'2024-01-31'},marWindow={from:'2024-03-01',through:'2024-03-31'};
const providerPolicy={projectId:'test/d53-category-commit-fence',projectPeriodStart:'2020-01-01T00:00:00Z',
 projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'};

test('signed two-window expense comparison refuses a source revoked between native staging and C10',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),apps=new Set<Awaited<ReturnType<typeof createServer>>>();
 t.after(async()=>{try{await Promise.all([...apps].map(x=>x.close()));}finally{await pg.close();}});
 const owner='synthetic-category-comparison-'+randomUUID(),email=owner+'@example.test',password=token()+'!Aa';
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic category comparison',$2,true,now(),now())",[owner,email]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[owner+'-auth',owner,await hashPassword(password)]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[owner]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[owner]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[owner]);
 const within=<T>(fn:Parameters<typeof withinSyntheticCreditActor<T>>[2])=>withinSyntheticCreditActor(pg,owner,fn);
 let forbidden=0,hooks=0,withdraw=false;
 const provider=()=>createTestAssistantProvider(pg.finance,async()=>{forbidden++;throw Error('OUTBOUND_FORBIDDEN');},providerPolicy,[email]);
 const warm=provider(),calendar=syntheticRecognitionCalendar(warm);
 const data=await within(async db=>{
  await prepareFinance(db,owner);await financeProfile(db,owner,{timezone:'Europe/Moscow',followsDevice:false});
  const epoch=importEpoch(await financeView(db,owner));
  for(const name of ['Учебный счёт','Пустой учебный счёт'])
   await acceptAccount(db,owner,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:name});
  const jan=await seedSyntheticMetricStatementMonth(db,owner,calendar,'01','all',[
   {amountMinor:'-60000',kind:'purchase',role:'expense',merchantText:'Один учебный продавец'},
   {amountMinor:'10000',kind:'refund',role:'expense',merchantText:'Учебный возврат'},
   {amountMinor:'-60000',kind:'purchase',role:'expense',merchantText:'Другой учебный продавец'}]);
  const mar=await seedSyntheticMetricStatementMonth(db,owner,calendar,'03','all',[
   {amountMinor:'-80000',kind:'purchase',role:'expense',merchantText:'Другой учебный продавец'},
   {amountMinor:'-20000',kind:'purchase',role:'expense',merchantText:'Один учебный продавец'}]);
  const may=await seedSyntheticMetricStatementMonth(db,owner,calendar,'05','one',[
   {amountMinor:'-6700',kind:'purchase',role:'expense',merchantText:'Неполный учебный месяц'}]);
  const categories=['Общая категория','Только январь','Только март'].map(name=>({id:randomUUID(),name}));
  for(const {id,name} of categories)await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[owner,id,name]);
  for(const [id,index] of [...jan.transactionIds.map((id,i)=>[id,i<2?0:1] as const),...mar.transactionIds.map((id,i)=>[id,i===0?0:2] as const)]){
   const w=await financeView(db,owner);
   await editFinance(db,owner,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
    intent:{kind:'operation',id,patch:{categoryId:categories[index]!.id,subcategoryId:null}}});
  }
  return {jan,mar,may,categories,generation:(await financeView(db,owner)).generation};
 });
 const origin='https://app.example.test',key=randomBytes(32);
 const config={profile:'finance' as const,pool:pg.finance,origin,baseURL:origin,authSecret:token(),wrappingKey:key,
  environment:'test' as const,analyzerNextEmails:[email]};
 const start=async(p:ReturnType<typeof provider>,mode:'comparison'|'old'|'normal')=>{
  const before=async()=>{if(withdraw){withdraw=false;hooks++;calendar.forget(data.mar.emptyFile);}};
  const runtime=mode==='comparison'?createRecognitionHttpTestRuntime(undefined,before,undefined,{writeCategoryComparisonView:true}):
   mode==='old'?createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeProtectedLedgerViews:true}):undefined;
  const server=await createServer({...config,assistantProvider:p},runtime);apps.add(server);
  return {server,address:await server.fastify.listen({host:'127.0.0.1',port:0})};
 };
 let app=await start(warm,'comparison'),cookie='';
 const post=async(path:string,body:unknown,target=app.address)=>{
  const raw=await fetch(target+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  return {status:raw.status,value:await raw.json(),cookies:raw.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};
 };
 const login=await post('/auth/sign-in/email',{email,password});
 assert.equal(login.status,200);cookie=login.cookies;assert.ok(cookie);
 const protectedBefore=await syntheticCreditProtectedState(pg,'browser-neutral-context');
 const fresh=async(text=fallback)=>{
  const created=await post(chat,{id:randomUUID(),create:true});assert.equal(created.status,200);
  return {id:randomUUID(),chatId:created.value.id as string,chatEpoch:created.value.chatEpoch as string,generation:data.generation,globalRevision:0,text};
 };
 type Request=Awaited<ReturnType<typeof fresh>>;
 const row=async(r:Request)=>(await pg.owner.query(`SELECT t.expected,t.state,ar.receipt,t.reply,m.answer,ac.conversation,
  (SELECT count(*)::int FROM finance.analyzer_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS txs,
  (SELECT count(*)::int FROM finance.analyzer_statement_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS files,
  EXISTS(SELECT 1 FROM commerce.analyzer_request p WHERE p.user_id=$1 AND p.request_id=$2) AS attempts,
  EXISTS(SELECT 1 FROM commerce.ai_cost_reservation c WHERE c.user_id=$1 AND c.request_id=$2) AS costs,
  EXISTS(SELECT 1 FROM commerce.analyzer_usage u WHERE u.user_id=$1 AND u.request_id=$2) AS billed
  FROM finance.analyzer_task_request t JOIN finance.assistant_run ar ON (ar.user_id,ar.request_id)=(t.user_id,t.id)
   LEFT JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
   LEFT JOIN finance.assistant_conversation ac ON (t.user_id,t.chat_id)=(ac.user_id,ac.chat_id)
  WHERE t.user_id=$1 AND t.id=$2`,[owner,r.id])).rows[0];

 const normal=await fresh(),committed=await post(task,normal);assert.equal(committed.status,200,JSON.stringify(committed.value));
 const report=committed.value.answer.text;assert.match(report,/Итого: 1[\s\u00a0]100,00 ₽ → 1[\s\u00a0]000,00 ₽; изменение −100,00 ₽; −9,09 %/u);
 assert.match(report,/Общая категория: 500,00 ₽ → 800,00 ₽; изменение \+300,00 ₽; \+60,00 %/u);
 assert.match(report,/Только март: 0,00 ₽ → 200,00 ₽; изменение \+200,00 ₽; процент не определён/u);
 assert.equal(committed.value.result.planDigest,null);assert.equal(committed.value.result.understandingCalls,0);
 const stored=await row(normal);assert.ok(stored);assert.equal(stored.state,'completed');
 assert.equal(stored.expected.protectedLedgerView,recognitionProtectedCategoryComparisonView);
 assert.equal(stored.answer.text,protectedLedgerViewPlaceholder);assert.equal(stored.reply.answer.text,protectedLedgerViewPlaceholder);
 assert.equal(stored.txs,5);assert.equal(stored.files,4);assert.deepEqual([stored.attempts,stored.costs,stored.billed],[false,false,false]);
 const signed=stored.receipt.result.staged.outcomes[0].output;
 assert.equal(signed.version,protectedCategoryComparisonVersion);assert.equal(signed.parent,null);
 assert.match(signed.categoryComparison.planDigest,/^[a-f0-9]{64}$/u);
 assert.deepEqual(signed.categoryComparison.roots.map((root:{window:unknown})=>root.window),[janWindow,marWindow]);
 assert.notEqual(signed.categoryComparison.roots[0].manifestDigest,signed.categoryComparison.roots[1].manifestDigest);
 for(const id of data.categories.map(c=>c.id))assert.ok(!JSON.stringify(committed.value).includes(id));

 const partial=await fresh(fallback.replace('март','май')),partialReply=await post(task,partial);
 assert.equal(partialReply.status,409);assert.equal(partialReply.value.answer,undefined);assert.equal(await row(partial),undefined);
 const removed=await fresh(question);withdraw=true;
 const revoked=await post(task,removed);
 assert.equal(hooks,1,'real protected coordinator reached the exact stage before the C10 fence');
 assert.equal(revoked.status,409,JSON.stringify(revoked.value));assert.equal(revoked.value.answer,undefined);
 const held=await row(removed);
 assert.ok(held);assert.equal(held.state,'pending');assert.equal(held.answer,null);assert.equal(held.reply,null);assert.equal(held.conversation,null);
 assert.equal(held.receipt.result,undefined);assert.deepEqual([held.attempts,held.costs,held.billed],[false,false,false]);

 assert.equal((await post(task,normal)).status,409,'withdrawn March invalidates the signed whole comparison');
 await within(db=>calendar.record(db,owner,data.generation,data.mar.seeds));
 await app.server.close();apps.delete(app.server);
 const cold=provider();app=await start(cold,'comparison');
 const replay=await post(task,normal);
 assert.equal(replay.status,200,JSON.stringify(replay.value));assert.equal(replay.value.result.replayed,true);assert.equal(replay.value.answer.text,report);
 assert.deepEqual(await row(normal),stored,'bounded cold rederivation causes no answer or accounting write');
 for(const mode of ['old','normal'] as const){
  const closed=await start(cold,mode);
  const sameId=await post(task,normal,closed.address);assert.notEqual(sameId.status,200);
  const transcript=await post(state,{chatId:normal.chatId},closed.address);assert.equal(transcript.status,200);
  assert.doesNotMatch(JSON.stringify(transcript.value),/Чистые расходы по категориям по двум сверенным периодам|−9,09 %/u);
 }
 assert.equal(forbidden,0);assert.equal(await syntheticCreditProtectedState(pg,'browser-neutral-context'),protectedBefore);
 console.log('CATEGORY_PERIOD_COMPARISON_TWO_NATIVE_PINS; MIDFLIGHT_SECOND_CERTIFICATE_REVOKED_C10_REFUSED; CURRENT_COLD_REDERIVED');
});
