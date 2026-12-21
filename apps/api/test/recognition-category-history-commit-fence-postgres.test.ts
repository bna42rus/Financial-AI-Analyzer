import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {protectedCategoryHistoryVersion,protectedLedgerViewPlaceholder} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {recognitionProtectedCategoryHistoryView} from '../src/analyzer-recognition-read-contract.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,editFinance,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const question='Сопоставь последние 2 календарных месяца в этом чате: в каких категориях выросли расходы?';
const janText='Покажи расходы за январь 2024 по категориям',marText='Покажи расходы за март 2024 по категориям';
const mayText='Покажи расходы за май 2024 по категориям';
const chat='/finance/analyzer-chat',task='/finance/analyzer-task',state='/finance/analyzer-state';
const janWindow={from:'2024-01-01',through:'2024-01-31'},marWindow={from:'2024-03-01',through:'2024-03-31'};
const providerPolicy={projectId:'test/d54-category-history',projectPeriodStart:'2020-01-01T00:00:00Z',
 projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'};

test('only two adjacent current signed monthly category reports authorize history growth and bounded cold read',async t=>{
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
  const runtime=mode==='comparison'?createRecognitionHttpTestRuntime(undefined,before,undefined,{writeCategoryComparisonHistoryView:true}):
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
 const fresh=async(text=question)=>{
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


 const turn=(previous:Request,text:string)=>({...previous,id:randomUUID(),text});
 const native=async(r:Request,kind:'ok'|'partial'='ok')=>{
  const reply=await post(task,r);
  assert.equal(reply.status,200,JSON.stringify(reply.value));
  assert.equal(reply.value.result.status,kind,JSON.stringify(reply.value));
  assert.equal(reply.value.answer.categoryGroups.sourceCoverage,kind==='ok'?'reconciled':'unverified');
  assert.equal(reply.value.result.understandingCalls,0);
  assert.ok(reply.value.result.planDigest);
  return reply;
 };
 const missing=await fresh();
 assert.equal((await post(task,missing)).status,409);
 assert.equal(await row(missing),undefined);
 const only=await fresh(janText);await native(only);
 const single=turn(only,question);assert.equal((await post(task,single)).status,409);assert.equal(await row(single),undefined);

 // Ask in reverse chronological order. Signed chat recency selects the pair,
 // but the calendar fixes the direction; latest message is the January parent.
 const first=await fresh(marText),second=turn(first,janText);await native(first);await native(second);
 const compare=turn(second,question),committed=await post(task,compare);
 assert.equal(committed.status,200,JSON.stringify(committed.value));
 const report=committed.value.answer.text;
 assert.match(report,/^Категории с ростом чистых расходов по двум последним сверенным отчётам/u);
 assert.match(report,/Общая категория: 500,00 ₽ → 800,00 ₽; изменение \+300,00 ₽; \+60,00 %/u);
 assert.match(report,/Только март: 0,00 ₽ → 200,00 ₽; изменение \+200,00 ₽; процент не определён/u);
 assert.doesNotMatch(report,/Только январь|Итого|−100,00/u);
 assert.deepEqual([committed.value.result.status,committed.value.result.planDigest,committed.value.result.understandingCalls],['planless',null,0]);
 const stored=await row(compare);
 assert.equal(stored.state,'completed');assert.equal(stored.expected.protectedLedgerView,recognitionProtectedCategoryHistoryView);
 assert.equal(stored.answer.text,protectedLedgerViewPlaceholder);assert.equal(stored.reply.answer.text,protectedLedgerViewPlaceholder);
 assert.equal(stored.txs,5);assert.equal(stored.files,4);assert.deepEqual([stored.attempts,stored.costs,stored.billed],[false,false,false]);
 const signed=stored.receipt.result.staged.outcomes[0].output;
 assert.equal(signed.version,protectedCategoryHistoryVersion);assert.equal(signed.parent.head,second.id);
 assert.deepEqual(signed.categoryHistory.members.map((r:{checkpoint:{head:string}})=>r.checkpoint.head),[first.id,second.id]);
 assert.deepEqual(signed.categoryHistory.roots.map((root:{window:unknown})=>root.window),[janWindow,marWindow]);
 assert.match(signed.categoryHistory.accountsDigest,/^[a-f0-9]{64}$/u);
 for(const id of data.categories.map(c=>c.id))assert.ok(!JSON.stringify(committed.value).includes(id));

 const partial=await fresh(janText),incomplete=turn(partial,mayText);await native(partial);await native(incomplete,'partial');
 const refusePartial=turn(incomplete,question);
 assert.equal((await post(task,refusePartial)).status,409);assert.equal(await row(refusePartial),undefined);

 const intervened=await fresh(janText),prior=turn(intervened,marText),interloper=turn(prior,'Покажи сумму расходов за март 2024');
 await native(intervened);await native(prior);
 const total=await post(task,interloper);
 assert.equal(total.status,200,JSON.stringify(total.value));assert.equal(total.value.result.status,'ok');assert.equal(total.value.answer.categoryGroups,undefined);
 const cannotScan=turn(interloper,question);
 assert.equal((await post(task,cannotScan)).status,409);assert.equal(await row(cannotScan),undefined);

 const raceFirst=await fresh(janText),raceSecond=turn(raceFirst,marText);
 await native(raceFirst);await native(raceSecond);const race=turn(raceSecond,question);withdraw=true;
 const revoked=await post(task,race);
 assert.equal(hooks,1,'real protected coordinator reached the exact stage before the C10 fence');
 assert.equal(revoked.status,409,JSON.stringify(revoked.value));assert.equal(revoked.value.answer,undefined);
 const held=await row(race);
 assert.ok(held);assert.equal(held.state,'pending');assert.equal(held.answer,null);assert.equal(held.reply,null);
 assert.equal(held.conversation.head,raceSecond.id);assert.equal(held.receipt.result,undefined);
 assert.deepEqual([held.attempts,held.costs,held.billed],[false,false,false]);
 assert.equal((await post(task,compare)).status,409,'withdrawn March invalidates the signed whole comparison');
 assert.deepEqual(await row(compare),stored,'refusal cannot overwrite the previous signed publication');

 await within(db=>calendar.record(db,owner,data.generation,data.mar.seeds));
 await app.server.close();apps.delete(app.server);
 const cold=provider();app=await start(cold,'comparison');
 const replay=await post(task,compare);
 assert.equal(replay.status,200,JSON.stringify(replay.value));
 assert.equal(replay.value.result.replayed,true);assert.equal(replay.value.answer.text,report);
 assert.deepEqual(await row(compare),stored,'bounded cold rederivation causes no answer or accounting write');
 for(const mode of ['old','normal'] as const){
  const closed=await start(cold,mode);
  const sameId=await post(task,compare,closed.address);assert.notEqual(sameId.status,200);
  const transcript=await post(state,{chatId:compare.chatId},closed.address);assert.equal(transcript.status,200);
  assert.doesNotMatch(JSON.stringify(transcript.value),/Категории с ростом чистых расходов|\+60,00 %/u);
 }
 assert.equal(forbidden,0);assert.equal(await syntheticCreditProtectedState(pg,'browser-neutral-context'),protectedBefore);
 console.log('CATEGORY_MONTH_HISTORY_ADJACENT_SIGNED_PINS; REVERSED_CHAT_ORDER_CHRONOLOGICAL_MATH; SECOND_CERT_FENCE_REFUSED; COLD_PRIVATE_CURRENT_REREAD');
});
