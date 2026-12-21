import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {protectedExpenseEntityComparisonVersion,protectedLedgerViewPlaceholder} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {recognitionProtectedExpenseEntityComparisonView} from '../src/analyzer-recognition-read-contract.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,commitFinance,editFinance,financeView,importEpoch,prepareFinance,previewFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const account='Сопоставь расходы по счетам «Первый расчётный» и «Резервный учебный» за январь 2024. Покажи разницу в рублях';
const category='Сравни расходы по категориям «Транспорт учебный» и «Еда учебная» за январь 2024';
const reverse='Сравни расходы по счетам «Резервный учебный» и «Первый расчётный» за январь 2024. Покажи разницу в рублях';
const chat='/finance/analyzer-chat',task='/finance/analyzer-task',state='/finance/analyzer-state';
const janWindow={from:'2024-01-01',through:'2024-01-31'};
const providerPolicy={projectId:'test/d55-entity-commit-fence',projectPeriodStart:'2020-01-01T00:00:00Z',
 projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'};

test('only two complete independent native roots publish signed same-month expense pair in local private mode',async t=>{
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
  const firstAccount=randomUUID(),reserveAccount=randomUUID();
  for(const [id,name] of [[firstAccount,'Первый расчётный'],[reserveAccount,'Резервный учебный']] as const)
   await acceptAccount(db,owner,epoch,{id,bankId:'tbank',type:'bank_account',systemName:name});
  const jan=await seedSyntheticMetricStatementMonth(db,owner,calendar,'01','all',[
   {amountMinor:'-60000',kind:'purchase',role:'expense',merchantText:'Один учебный продавец'},
   {amountMinor:'10000',kind:'refund',role:'expense',merchantText:'Учебный возврат'},
   {amountMinor:'-35000',kind:'purchase',role:'expense',merchantText:'Другой учебный продавец'}],firstAccount);
  const primary=jan.seeds.find(seed=>seed.accountId===firstAccount),reserve=jan.seeds.find(seed=>seed.accountId===reserveAccount);
  assert.ok(primary&&reserve);
  assert.deepEqual(primary.rows.map(row=>row&&typeof row==='object'&&'amountMinor' in row?row.amountMinor:undefined),
   ['-60000','10000','-35000']);
  assert.deepEqual(reserve.rows,[]);assert.equal(reserve.fileId,jan.emptyFile);
  const categories=['Транспорт учебный','Еда учебная'].map(name=>({id:randomUUID(),name}));
  for(const {id,name} of categories)await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[owner,id,name]);
  for(const id of jan.transactionIds.slice(0,2)){
   const w=await financeView(db,owner);
   await editFinance(db,owner,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
    intent:{kind:'operation',id,patch:{categoryId:categories[0]!.id,subcategoryId:null}}});
  }
  // The same physical purchase supplies two disjoint native expense
  // terminals. It is not discarded and neither whole purchase is counted twice.
  const w=await financeView(db,owner),actionId=randomUUID();
  await previewFinance(db,owner,{actionId,generation:w.generation,revision:w.revision,
   intent:{kind:'components',id:jan.transactionIds[2]!,parts:[
    {type:'other',role:'expense',amountMinor:'-10000',categoryId:categories[0]!.id},
    {type:'other',role:'expense',amountMinor:'-25000',categoryId:categories[1]!.id}]}});
  await commitFinance(db,owner,{actionId});
  return {jan,categories,generation:(await financeView(db,owner)).generation};
 });
 const origin='https://app.example.test',key=randomBytes(32);
 const config={profile:'finance' as const,pool:pg.finance,origin,baseURL:origin,authSecret:token(),wrappingKey:key,
  environment:'test' as const,analyzerNextEmails:[email]};
 const start=async(p:ReturnType<typeof provider>,mode:'comparison'|'old'|'normal')=>{
  const before=async()=>{if(withdraw){withdraw=false;hooks++;calendar.forget(data.jan.emptyFile);}};
  const runtime=mode==='comparison'?createRecognitionHttpTestRuntime(undefined,before,undefined,{writeExpenseEntityComparisonView:true}):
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
 const fresh=async(text=account)=>{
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


 const a=await fresh(),ar=await post(task,a);assert.equal(ar.status,200,JSON.stringify(ar.value));
 assert.match(ar.value.answer.text,/Первый расчётный»: 850,00 ₽\.\n«Резервный учебный»: 0,00 ₽\.\nРазница между счетами: 850,00 ₽/u);
 const b=await fresh(reverse),br=await post(task,b);assert.equal(br.status,200,JSON.stringify(br.value));
 assert.match(br.value.answer.text,/Резервный учебный»: 0,00 ₽\.\n«Первый расчётный»: 850,00 ₽\.\nРазница между счетами: 850,00 ₽/u);
 const c=await fresh(category),cr=await post(task,c);assert.equal(cr.status,200,JSON.stringify(cr.value));
 assert.match(cr.value.answer.text,/Транспорт учебный»: 600,00 ₽\.\n«Еда учебная»: 250,00 ₽/u);
 assert.doesNotMatch(cr.value.answer.text,/разница|изменение|%/iu);
 for(const [r,role] of [[a,'account'],[b,'account'],[c,'category']] as const){
  const stored=await row(r);assert.equal(stored.state,'completed');assert.equal(stored.expected.protectedLedgerView,recognitionProtectedExpenseEntityComparisonView);
  const marker=stored.receipt.result.staged.outcomes[0].output;
  assert.equal(marker.version,protectedExpenseEntityComparisonVersion);assert.equal(marker.parent,null);
  assert.equal(marker.entityComparison.role,role);assert.deepEqual(marker.entityComparison.window,janWindow);
  assert.equal(marker.entityComparison.roots.length,2);
  assert.notEqual(marker.entityComparison.roots[0].selectorDigest,marker.entityComparison.roots[1].selectorDigest);
  assert.equal(marker.entityComparison.roots[0].manifestDigest===marker.entityComparison.roots[1].manifestDigest,role==='category');
  assert.equal(stored.answer.text,protectedLedgerViewPlaceholder);assert.equal(stored.reply.answer.text,protectedLedgerViewPlaceholder);
  assert.equal(stored.reply.result.understandingCalls,0);assert.equal(stored.txs,3);assert.equal(stored.files,2);
  assert.deepEqual([stored.attempts,stored.costs,stored.billed],[false,false,false]);
 }
 const missing=await fresh(account.replace('2024','2025'));
 const unknown=await post(task,missing);assert.equal(unknown.status,409);assert.equal(unknown.value.answer,undefined);
 assert.equal(await row(missing),undefined);
 const notOwned=await fresh(account.replace('Резервный учебный','Неизвестный счёт'));
 assert.equal((await post(task,notOwned)).status,409);assert.equal(await row(notOwned),undefined);

 const stable=await row(a),race=await fresh(a.text);withdraw=true;
 const revoked=await post(task,race);
 assert.equal(hooks,1,'actual protected native stage was reached before the C10 fence');
 assert.equal(revoked.status,409,JSON.stringify(revoked.value));assert.equal(revoked.value.answer,undefined);
 const held=await row(race);
 assert.ok(held);assert.equal(held.state,'pending');assert.equal(held.answer,null);assert.equal(held.reply,null);assert.equal(held.conversation,null);
 assert.equal(held.receipt.result,undefined);assert.deepEqual([held.attempts,held.costs,held.billed],[false,false,false]);
 assert.equal((await post(task,a)).status,409,'withdrawn empty account certificate now means unknown, not zero');
 assert.equal((await post(task,c)).status,409,'withdrawn account certificate makes category partition incomplete');
 assert.deepEqual(await row(a),stable,'refusal cannot rewrite signed publication');

 await within(db=>calendar.record(db,owner,data.generation,data.jan.seeds));
 await app.server.close();apps.delete(app.server);
 const cold=provider();app=await start(cold,'comparison');
 const replay=await post(task,a);
 assert.equal(replay.status,200,JSON.stringify(replay.value));
 assert.equal(replay.value.result.replayed,true);assert.equal(replay.value.answer.text,ar.value.answer.text);
 assert.deepEqual(await row(a),stable,'bounded cold rederivation causes no answer or accounting write');
 for(const mode of ['old','normal'] as const){
  const closed=await start(cold,mode);
  const sameId=await post(task,a,closed.address);assert.notEqual(sameId.status,200);
  const transcript=await post(state,{chatId:a.chatId},closed.address);assert.equal(transcript.status,200);
  assert.doesNotMatch(JSON.stringify(transcript.value),/Чистые расходы по двум|850,00 ₽/u);
 }
 assert.equal(forbidden,0);assert.equal(await syntheticCreditProtectedState(pg,'browser-neutral-context'),protectedBefore);
 console.log('EXPENSE_ENTITY_TWO_NATIVE_PINS; RUB_DIFF_ORDER_INDEPENDENT; CERTIFIED_EMPTY_NOT_UNKNOWN; C10_FENCE_AND_COLD_CURRENT');
});
