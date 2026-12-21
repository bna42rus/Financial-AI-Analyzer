import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import type {RecognitionOperationListAnswer} from '../src/analyzer-recognition-ledger-operation-list.ts';
import {coordinatedLedgerChoiceQuestionNotice,coordinatedLedgerChoiceQuestionVersion,coordinatedLedgerChoiceResolutionVersion}
 from '../src/analyzer-recognition-coordinated-ledger-choice-record.ts';
import {recognitionCoordinatedLedgerChoice} from '../src/analyzer-recognition-read-contract.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {readFrozenB121ExpenseConcept} from './recognition-b121-original.ts';
import {seedSyntheticMetricStatementWindow} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const task='/finance/analyzer-task',state='/finance/analyzer-state',chat='/finance/analyzer-chat';
const providerPolicy={projectId:'test/d50-coordinated-ledger-choice',projectPeriodStart:'2020-01-01T00:00:00Z',
 projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'};
const from='2026-10-01',through='2026-10-31';
const actor=()=>{const id='coordinated-choice-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};};

test('coordinated original opening remains current after partial refusal and only one explicit owned selection can commit',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),owner=actor(),foreign=actor();
 const apps=new Set<Awaited<ReturnType<typeof createServer>>>();
 t.after(async()=>{try{await Promise.all([...apps].map(x=>x.close()));}finally{await pg.close();}});
 for(const a of [owner,foreign]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic coordinated choice',$2,true,now(),now())",[a.id,a.email]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-auth',a.id,await hashPassword(a.password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[a.id]);
  await withinSyntheticCreditActor(pg,a.id,async db=>{await prepareFinance(db,a.id);await financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false});});
 }
 let outbound=0;
 const provider=()=>createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},providerPolicy);
 const warm=provider(),calendar=syntheticRecognitionCalendar(warm);
 const within=<T>(fn:Parameters<typeof withinSyntheticCreditActor<T>>[2])=>withinSyntheticCreditActor(pg,owner.id,fn);
 const seed=await within(async db=>{
  const epoch=importEpoch(await financeView(db,owner.id));
  await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:'Учебный счёт'});
  await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'sber',type:'bank_account',systemName:'Пустой учебный счёт'});
  const data=await seedSyntheticMetricStatementWindow(db,owner.id,calendar,{from,through,day:'2026-10-12'},'all',[
   {amountMinor:'-120001',kind:'purchase',role:'expense',merchantText:'Учебный продавец А'},
   {amountMinor:'-7999',kind:'purchase',role:'expense',merchantText:'Учебный продавец Б'}]);
  return {...data,generation:(await financeView(db,owner.id)).generation};
 });
 const origin='https://app.example.test',key=randomBytes(32);
 const config={profile:'finance' as const,pool:pg.finance,origin,baseURL:origin,authSecret:token(),wrappingKey:key,environment:'test' as const};
 const start=async(p:ReturnType<typeof provider>,a:typeof owner,mode:'coordinated'|'legacy'|'off')=>{
  const runtime=mode==='coordinated'?createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeCoordinatedLedgerChoice:true}):
   mode==='legacy'?createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeOwnedChoiceClarification:true}):undefined;
  const server=await createServer({...config,assistantProvider:p,analyzerNextEmails:[a.email]},runtime);
  apps.add(server);
  const url=await server.fastify.listen({host:'127.0.0.1',port:0});return {url,server};
 };
 let app=await start(warm,owner,'coordinated');const outsider=await start(warm,foreign,'coordinated');
 const post=async(path:string,body:unknown,cookie='',target=app.url)=>{
  const raw=await fetch(target+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  return {status:raw.status,value:await raw.json(),cookies:raw.headers.getSetCookie()};
 };
 const login=async(a:typeof owner,target=app.url)=>{
  const res=await post('/auth/sign-in/email',{email:a.email,password:a.password},'',target);
  assert.equal(res.status,200);const cookie=res.cookies.map(x=>x.split(';')[0]).join('; ');assert.ok(cookie);return cookie;
 };
 const local=await login(owner),outside=await login(foreign,outsider.url);
 const frozen=readFrozenB121ExpenseConcept();
 assert.equal(frozen.text,'Покажи расходы за октябрь 2026 и расскажи, что такое инфляция');
 const initialState=await syntheticCreditProtectedState(pg,'browser-neutral-context');
 const fresh=async(text=frozen.text)=>{
  const created=await post(chat,{id:randomUUID(),create:true},local);assert.equal(created.status,200);
  return {id:randomUUID(),chatId:created.value.id as string,chatEpoch:created.value.chatEpoch as string,generation:seed.generation,globalRevision:0,text};
 };
 type Request=Awaited<ReturnType<typeof fresh>>;
 const turn=(parent:Request,text:string)=>({...parent,id:randomUUID(),text});
 const send=async(r:Request)=>post(task,r,local);
 const answer=async(r:Request)=>{
  const opened=await send(r);assert.equal(opened.status,200,JSON.stringify(opened.value));
  return opened.value as NextRecognitionPublicationReply&{answer:RecognitionOperationListAnswer};
 };
 const row=async(r:Request)=>(await pg.owner.query(`SELECT t.expected,t.state,ar.receipt,
 (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=t.user_id AND request_id=t.id) AS calls,
 (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=t.user_id AND request_id=t.id) AS usage,
 EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE m.user_id=t.user_id AND m.id=t.id) AS emitted
 FROM finance.analyzer_task_request t JOIN finance.assistant_run ar ON (ar.user_id,ar.request_id)=(t.user_id,t.id)
 WHERE t.user_id=$1 AND t.id=$2`,[owner.id,r.id])).rows[0];
 const head=async(r:Request)=>(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[owner.id,r.chatId])).rows[0]?.conversation;

 calendar.forget(seed.emptyFile);
 const opening=await fresh(),first=await answer(opening);
 const term=findFinancialGlossaryTerm('инфляция');assert.ok(term);
 assert.equal(first.answer.notice?.code,coordinatedLedgerChoiceQuestionNotice);
 assert.ok(first.answer.text.startsWith(term.definition+'\n\nНужна общая сумма или список операций?'));
 assert.equal(first.answer.mode,'clarification');assert.equal(first.answer.analysis,undefined);assert.equal(first.answer.operationList,undefined);
 assert.deepEqual(first.result,{version:'cashneuro-recognition-checkpoint/1',status:'planless',planDigest:null,replayed:false,
  understandingCalls:0,asOfRevision:first.answer.revision,historical:false});
 const open=await row(opening);assert.equal(open.expected.ownedChoiceVersion,recognitionCoordinatedLedgerChoice);
 const signed=open.receipt.result.ownedChoice;
 assert.equal(signed.version,coordinatedLedgerChoiceQuestionVersion);
 assert.equal(signed.draft.publicDefinition.concept,term.term);
 assert.equal(signed.draft.publicDefinition.definition,undefined);
 assert.deepEqual(signed.draft.selector,{metric:'expenses',period:{start:from,end:'2026-11-01'}});
 assert.equal(BigInt(signed.expiresAtUs)-BigInt(signed.issuedAtUs),900_000_000n);
 const {rows:[clock]}=await pg.owner.query('SELECT ((extract(epoch FROM clock_timestamp())*1000000)::bigint)::text AS us');
 assert.ok(BigInt(signed.issuedAtUs)<=BigInt(clock.us)&&BigInt(clock.us)<BigInt(signed.expiresAtUs));
 assert.equal(open.calls,0);assert.equal(open.usage,0);assert.equal(open.receipt.calls.length,0);
 const pinned=await head(opening);assert.equal(pinned.head,opening.id);
 assert.notEqual((await post(task,opening,outside,outsider.url)).status,200);
 const partial=turn(opening,'Общую сумму');
 assert.equal((await send(partial)).status,409);assert.deepEqual(await head(opening),pinned);
 const uncommitted=await row(partial);
 assert.equal(uncommitted?.state,'cancelled');assert.equal(uncommitted.emitted,false);
 assert.equal(uncommitted.calls,0);assert.equal(uncommitted.usage,0);assert.deepEqual(uncommitted.receipt.calls,[]);
 assert.equal(uncommitted.receipt.result,undefined);
 assert.equal((await send(turn(opening,'Сумму, но за сентябрь'))).status,409);
 assert.deepEqual(await head(opening),pinned);

 await within(db=>calendar.record(db,owner.id,seed.generation,seed.seeds));
 assert.equal((await send(partial)).status,409,'the retired ID cannot implicitly reopen');
 await app.server.close();apps.delete(app.server);
 const cold=provider();app=await start(cold,owner,'coordinated');
 const reloaded=await answer(opening);assert.deepEqual(reloaded.answer,first.answer);assert.equal(reloaded.result.replayed,true);
 const stock=await start(cold,owner,'off'),old=await start(cold,owner,'legacy');
 for(const alt of [stock,old]){
  assert.notEqual((await post(task,opening,local,alt.url)).status,200);
  const opaque=await post(state,{chatId:opening.chatId},local,alt.url);assert.equal(opaque.status,200);
  assert.ok(!JSON.stringify(opaque.value).includes(term.definition));
 }
 const total=turn(opening,'Сумму'),summed=await answer(total);
 assert.equal(summed.result.status,'ok');assert.equal(summed.result.understandingCalls,0);assert.ok(summed.result.planDigest);
 assert.equal(summed.answer.analysis?.sum,'128000');assert.deepEqual(summed.answer.query?.filter,{from,through});
 const resolved=await row(total);assert.equal(resolved.calls,0);assert.equal(resolved.usage,0);assert.equal(resolved.receipt.calls.length,0);
 assert.equal(resolved.receipt.result.ownedChoice.version,coordinatedLedgerChoiceResolutionVersion);
 assert.equal(resolved.receipt.result.ownedChoice.parent.head,opening.id);
 assert.equal(resolved.receipt.result.ownedChoice.selection,'total');
 assert.ok(BigInt(resolved.receipt.result.ownedChoice.resolvedAtUs)<BigInt(signed.expiresAtUs));
 assert.equal((await head(total)).head,total.id);
 assert.equal((await send(opening)).status,409);
 assert.equal((await send(turn(opening,'Список операций'))).status,409);
 assert.deepEqual((await answer(total)).answer,summed.answer);

 const next=await fresh();await answer(next);const list=turn(next,'Список операций'),listed=await answer(list);
 assert.equal(listed.result.status,'ok');assert.equal(listed.result.understandingCalls,0);
 assert.equal(listed.answer.operationList?.rows.length,2);
 assert.equal(listed.answer.operationList?.from,from);assert.equal(listed.answer.operationList?.through,through);
 assert.equal((await row(list)).receipt.result.ownedChoice.selection,'rows');
 assert.equal((await send({...list,generation:randomUUID()})).status,409);
 assert.equal((await send({...list,chatEpoch:randomUUID()})).status,409);
 const race=await fresh();await answer(race);
 const candidates=[turn(race,'Сумму'),turn(race,'Список операций')];
 const tries=await Promise.all(candidates.map(send));assert.deepEqual(tries.map(x=>x.status).sort(),[200,409]);
 assert.equal((await head(race)).head,candidates[tries.findIndex(x=>x.status===200)]?.id);
 calendar.forget(seed.emptyFile);
 assert.equal((await send(total)).status,409);assert.equal((await send(list)).status,409);
 await within(db=>calendar.record(db,owner.id,seed.generation,seed.seeds));
 await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner.id,opening.id]);
 assert.equal((await send(total)).status,409,'a missing signed parent cannot reopen its child');
 assert.equal(outbound,0);assert.equal(await syntheticCreditProtectedState(pg,'browser-neutral-context'),initialState);
 console.log('B121_UNCHANGED_OPENING_PLANLESS; PG_CLOCK_900_SECONDS; PARTIAL_DID_NOT_ADVANCE; TOTAL_AND_ROWS_EXACT; NO_COMMERCIAL_EFFECTS');
});
