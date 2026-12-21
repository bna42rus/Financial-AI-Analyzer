import {strict as assert} from 'node:assert';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages,type RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {seedSyntheticMetricStatementWindow} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';

test('unchanged merchant dialogue chooses the full certified seller partition without first choosing a total, then reads exact contributors',
 {skip:!process.env.SECURITY_TEST_DATABASE_URL},async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture();t.after(()=>pg.close());
 const owner='synthetic-d44-merchant-owner-'+randomUUID(),other='synthetic-d44-merchant-outsider-'+randomUUID(),password=token()+'!Aa';
 const within=<T>(fn:Parameters<typeof withinSyntheticCreditActor<T>>[2])=>withinSyntheticCreditActor(pg,owner,fn);
 for(const user of [owner,other]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic actor',$2,true,now(),now())",[user,user+'@example.test']);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[user+'-login',user,await hashPassword(password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[user]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[user]);
  await withinSyntheticCreditActor(pg,user,async db=>{await prepareFinance(db,user);await financeProfile(db,user,{timezone:'Europe/Moscow',followsDevice:false});});
 }
 let outbound=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('MODEL_OUTBOUND_FORBIDDEN');},
  {projectId:'test/d44-merchant-choice',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
 const authority=syntheticRecognitionCalendar(provider),stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 const setup=await within(async db=>{
  for(const name of ['Учебный счёт','Учебный пустой счёт']){
   const w=await financeView(db,owner);await acceptAccount(db,owner,importEpoch(w),{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:name});
  }
  const oct=await seedSyntheticMetricStatementWindow(db,owner,authority,{from:'2026-10-01',through:'2026-10-31',day:'2026-10-13'},'all',[
   {kind:'purchase',role:'expense',amountMinor:'-120000',merchantText:'Учебный продавец А'},
   {kind:'refund',role:'expense',amountMinor:'15000',merchantText:'Учебный продавец А'},
   {kind:'purchase',role:'expense',amountMinor:'-90000',merchantText:'Учебный продавец Б'}]);
  const sep=await seedSyntheticMetricStatementWindow(db,owner,authority,{from:'2026-09-01',through:'2026-09-30',day:'2026-09-15'},'one',[
   {kind:'purchase',role:'expense',amountMinor:'-50000',merchantText:'Учебный магазин'}]);
  return {oct,sep,generation:(await financeView(db,owner)).generation};
 });
 const origin='https://app.example.test',key=randomBytes(32);
 const config={profile:'finance' as const,pool:pg.finance,origin,baseURL:origin,authSecret:token(),wrappingKey:key,
  environment:'test' as const,assistantProvider:provider};
 const runtime=()=>createRecognitionHttpTestRuntime(undefined,undefined,rows=>{
  const id=rows[0]?.requestId;if(id)stages.set(id,rows);
 },{writeOwnedChoiceClarification:true,writeProtectedLedgerViews:true});
 const bind=async(id:string)=>{
  const app=await createServer({...config,analyzerNextEmails:[id+'@example.test']},runtime());t.after(()=>app.close());
  return app.fastify.listen({host:'127.0.0.1',port:0});
 };
 const addr=await bind(owner),foreignAddr=await bind(other);
 async function post(path:string,body:unknown,cookie='',target=addr){return fetch(target+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});}
 async function auth(id:string,target=addr){const r=await post('/auth/sign-in/email',{email:id+'@example.test',password},'',target);
  assert.equal(r.status,200);return r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');}
 const cookie=await auth(owner),foreign=await auth(other,foreignAddr);
 const snapshot=await syntheticCreditProtectedState(pg,'browser-neutral-context');
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-deep-analytics.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'4c1b2687eabaf024d022f52d704d2d3547c2764df9d54d0301cc2b2f906cdfdb');
 const example=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string}[]}[]).find(x=>x.id==='merchant-and-drilldown-baseline')!;
 const input=example.turns.map(x=>x.text);assert.equal(input.length,3);
 const fresh=async(text:string)=>{
  const response=await post('/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);assert.equal(response.status,200);
  const c=await response.json();return {id:randomUUID(),chatId:c.id as string,chatEpoch:c.chatEpoch as string,generation:setup.generation,globalRevision:0,text};
 };
 type Body=Awaited<ReturnType<typeof fresh>>;
 const turn=(parent:Body,text:string)=>({...parent,id:randomUUID(),text});
 const send=async(body:Body,withCookie=cookie)=>post('/finance/analyzer-task',body,withCookie,withCookie===foreign?foreignAddr:addr);
 const ok=async(body:Body)=>{const response=await send(body),reply=await response.json();assert.equal(response.status,200,JSON.stringify(reply));return reply as NextRecognitionPublicationReply;};
 const head=async(body:Body)=>(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[owner,body.chatId])).rows[0]?.conversation;
 const opening=await fresh(input[0]!);
 assert.equal((await ok(opening)).answer.notice?.code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');
 const first=await head(opening);assert.equal(first.head,opening.id);
 for(const bad of ['А теперь по магазину?','А теперь по магазинам за сентябрь?','Эту сумму по магазинам','А теперь по магазинам? И измени расход']){
  assert.equal((await send(turn(opening,bad))).status,409,bad);assert.deepEqual(await head(opening),first);
 }
 const grouping=turn(opening,input[1]!);
 assert.equal((await send({...grouping,id:randomUUID(),globalRevision:1})).status,409);
 assert.notEqual((await send(grouping,foreign)).status,200);
 const observe=await beginLocalRecognitionHttpObservation(pg.owner,owner,grouping);
 const grouped=await ok(grouping);assert.equal(grouped.result.status,'ok');assert.equal(grouped.answer.analysis?.sum,'195000');
 assert.deepEqual(grouped.answer.query?.filter,{from:'2026-10-01',through:'2026-10-31'});
 assert.deepEqual(grouped.answer.merchantGroups?.groups,[{label:'Учебный продавец А',amountMinor:'105000'},{label:'Учебный продавец Б',amountMinor:'90000'}]);
 const full=stages.get(grouping.id);assert.ok(full&&isDeliveredRecognitionHttpStages(full));
 const fact=await observe({statusCode:200,json:()=>grouped},full);
 assert.ok(fact.evidence.stageJournal.localRouteTrace);assert.deepEqual(fact.evidence.execution?.metrics,{invocations:1,materializations:0});
 assert.equal(fact.financialBeforeHash,fact.financialAfterHash);
 const groupingRow=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[owner,grouping.id])).rows[0];
 assert.equal(groupingRow.receipt.result.ownedChoice.version,'cashneuro-recognition-owned-choice-merchant-resolution/1');
 assert.equal(groupingRow.receipt.result.ownedChoice.selection,'merchant_groups');
 assert.equal(groupingRow.receipt.result.ownedChoice.parent.head,opening.id);
 assert.equal(await head(grouping).then(h=>h.head),grouping.id);assert.deepEqual((await ok(grouping)).answer,grouped.answer);
 assert.equal((await send(turn(opening,'Общую сумму'))).status,409);
 const details=turn(grouping,input[2]!);const shown=await ok(details);
 assert.equal(shown.result.planDigest,null);assert.match(shown.answer.text,/Итого: 1[\u00a0\u202f ]950,00 ₽/u);
 assert.equal(shown.answer.text.split('\n').length,5);
 assert.equal(stages.has(details.id),false);
 const state=async(body:Body)=>{
  const r=await post('/finance/analyzer-state',{chatId:body.chatId},cookie);assert.equal(r.status,200);
  return (await r.json()).chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
 };
 assert.deepEqual((await state(details))?.answer,shown.answer);assert.deepEqual((await ok(details)).answer,shown.answer);
 for(const text of ['Покажи расходы за сентябрь 2026','Покажи доходы за октябрь 2026']){
  const unsafe=await fresh(text);assert.equal((await ok(unsafe)).answer.notice?.code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');
  const pin=await head(unsafe);assert.equal((await send(turn(unsafe,input[1]!))).status,409);assert.deepEqual(await head(unsafe),pin);
 }
 const revoke=await fresh(input[0]!);await ok(revoke);
 const rg=turn(revoke,input[1]!);await ok(rg);const rd=turn(rg,input[2]!);await ok(rd);
 authority.forget(setup.oct.emptyFile);
 assert.equal((await send(rd)).status,409);assert.equal((await state(rd))?.recognitionDisplay.kind,'historical_unavailable');
 await within(db=>authority.record(db,owner,setup.generation,setup.oct.seeds));
 assert.deepEqual((await state(details))?.answer,shown.answer);
 await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner,opening.id]);
 assert.equal((await send(details)).status,409);assert.equal((await state(details))?.recognitionDisplay.kind,'historical_unavailable');
 assert.equal(outbound,0);assert.equal(await syntheticCreditProtectedState(pg,'browser-neutral-context'),snapshot);
});
