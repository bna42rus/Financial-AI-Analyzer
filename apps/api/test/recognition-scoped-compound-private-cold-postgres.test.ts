import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {createRecognitionNativeScopedDurableGrant} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import {readSyntheticScopedCompoundPublication} from '../src/analyzer-recognition-scoped-compound-cold-read.ts';
import {recognitionScopedCompoundPublicationPlaceholder} from '../src/analyzer-recognition-scoped-compound-publication-record.ts';
import {requireCurrentOwnedPublicationSession,withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {runSyntheticScopedCompoundPublication} from '../src/analyzer-next-store.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';

const question='Термин: аннуитетный платёж. О чём тут вообще речь?';
const mixed='Покажи сумму расходов за январь 2024 года; отдельно: '+question;
const semantics=JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:question}}]});
const task='/finance/analyzer-task',state='/finance/analyzer-state',chat='/finance/analyzer-chat';
const providerPolicy={projectId:'test/scoped-concept/d48-cold-auth',projectPeriodStart:'2020-01-01T00:00:00Z',
 projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'};
const actor=()=>{
 const id='synthetic-scoped-concept-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};
};

test('private C10 cold read verifies real scoped commit while normal API, foreign scope, expired session and revoked sources stay closed',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),owner=actor(),foreign=actor();
 let app:Awaited<ReturnType<typeof createServer>>|undefined;
 t.after(async()=>{try{await app?.close();}finally{await pg.close();}});
 for(const a of [owner,foreign]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic cold publication',$2,true,now(),now())",[a.id,a.email]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-auth',a.id,await hashPassword(a.password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[a.id]);
  await withinSyntheticCreditActor(pg,a.id,async db=>{await prepareFinance(db,a.id);await financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false});});
 }
 let outbound=0,dispatches=0,coldDispatch=0;
 const provider=()=>createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},providerPolicy);
 const warm=provider(),calendar=syntheticRecognitionCalendar(warm);
 const seed=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  const epoch=importEpoch(await financeView(db,owner.id));
  await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:'Синтетический счёт A'});
  await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'sber',type:'bank_account',systemName:'Синтетический счёт B'});
  const data=await seedSyntheticMetricStatementMonth(db,owner.id,calendar,'01','all',[
   {amountMinor:'-120001',kind:'purchase',role:'expense'},{amountMinor:'-7999',kind:'purchase',role:'expense'}]);
  const w=await financeView(db,owner.id);
  return {...data,generation:w.generation,revision:w.revision};
 });
 const origin='https://app.example.test',key=randomBytes(32);
 const config={profile:'finance' as const,pool:pg.finance,origin,baseURL:origin,authSecret:token(),wrappingKey:key,
  environment:'test' as const,analyzerNextEmails:[owner.email]};
 const start=async(p:ReturnType<typeof provider>)=>{
  app=await createServer({...config,assistantProvider:p},createRecognitionHttpTestRuntime());
  return app.fastify.listen({host:'127.0.0.1',port:0});
 };
 let url=await start(warm);
 const post=async(path:string,body:unknown,cookie='')=>{
  const res=await fetch(url+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  return {status:res.status,value:await res.json(),cookies:res.headers.getSetCookie(),cache:res.headers.get('cache-control')??''};
 };
 const login=async(a:typeof owner)=>{
  const response=await post('/auth/sign-in/email',{email:a.email,password:a.password});
  assert.equal(response.status,200);const cookie=response.cookies.map(x=>x.split(';')[0]).join('; ');assert.ok(cookie);
  const rows=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[a.id])).rows;
  assert.equal(rows.length,1);const sessionId=rows[0]!.id;
  return {cookie,sessionId,authorize:withNextPublicationSession(db=>requireCurrentOwnedPublicationSession(db,{ownerId:a.id,sessionId}),a.id,sessionId)};
 };
 const local=await login(owner),outside=await login(foreign);
 const request=async()=>{
  const created=await post(chat,{id:randomUUID(),create:true},local.cookie);
  assert.equal(created.status,200);
  return {id:randomUUID(),chatId:created.value.id as string,chatEpoch:created.value.chatEpoch as string,generation:seed.generation,globalRevision:0,text:mixed};
 };
 const authored=await request();
 const grant=createRecognitionNativeScopedDurableGrant(pg.finance,warm,owner.id,authored.id,{reply:semantics},c=>{dispatches+=c;});
 assert.ok(grant);
 const written=await runSyntheticScopedCompoundPublication(pg.finance,owner.id,authored,warm,key,local.authorize,grant);
 assert.equal(written.result.status,'ok');assert.equal(written.result.replayed,false);assert.equal(written.result.understandingCalls,1);
 assert.equal(written.answer.mode,'ai');assert.equal(written.answer.generation,seed.generation);
 assert.match(written.answer.text,/1[\s\u00a0\u202f]280,00/u);
 assert.match(written.answer.text,/Аннуитетный/iu);
 assert.equal(dispatches,1);assert.equal(outbound,0);
 const stored=async()=>(await pg.owner.query(`SELECT t.reply,m.answer,ar.receipt,NOT EXISTS(
   SELECT 1 FROM finance.assistant_conversation a WHERE a.user_id=t.user_id AND a.chat_id=t.chat_id) AS no_ordinary_context,
  (SELECT count(*)::int FROM commerce.analyzer_request r WHERE r.user_id=t.user_id AND r.request_id=t.id) AS attempts,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation r WHERE r.user_id=t.user_id AND r.request_id=t.id AND r.state='settled') AS settlements,
  (SELECT sum(u.units)::int FROM commerce.analyzer_usage u WHERE u.user_id=t.user_id AND u.request_id=t.id) AS units
  FROM finance.analyzer_task_request t JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
  JOIN finance.assistant_run ar ON (t.user_id,t.id)=(ar.user_id,ar.request_id)
  WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[owner.id,authored.id])).rows;
 const observed=await stored();assert.equal(observed.length,1);
 const storage=observed[0]!;
 assert.equal(storage.answer.text,recognitionScopedCompoundPublicationPlaceholder);
 assert.equal(storage.reply.answer.text,recognitionScopedCompoundPublicationPlaceholder);
 assert.equal(storage.no_ordinary_context,true);
 assert.equal(storage.attempts,1);assert.equal(storage.settlements,1);assert.equal(storage.units,1);
 assert.equal(storage.receipt.calls.length,1);
 assert.equal(storage.receipt.result.presentation.text,written.answer.text);
 assert.notEqual(storage.receipt.conversation.publication.mac,undefined);
 const snapshot=recognitionDigest(observed);

 // Start another API listener and another provider, with the same account
 // credential and independent synthetic source trust via the existing pool.
 // No earlier publication witness, execution callback or result cache is supplied.
 await app!.close();app=undefined;
 const cold=provider();url=await start(cold);
 const replayGrant=createRecognitionNativeScopedDurableGrant(pg.finance,cold,owner.id,authored.id,{replayOnly:true},()=>{coldDispatch++;throw Error('COLD_DISPATCH_FORBIDDEN');});
 assert.ok(replayGrant);
 const args={pool:pg.finance,provider:cold,key,grant:replayGrant,ownerId:owner.id,request:authored,authorize:local.authorize};
 const opened=await readSyntheticScopedCompoundPublication(args);
 assert.ok(opened);
 assert.deepEqual(opened.reply.answer,written.answer);
 assert.deepEqual(opened.reply.result,{...written.result,replayed:true,understandingCalls:0});
 const registered=findFinancialGlossaryTerm('аннуитетный платёж');assert.ok(registered);
 assert.deepEqual(opened.presentation.answer.sections,[
  {kind:'certified_ledger_total',metric:'expenses',period:{start:'2024-01-01',end:'2024-02-01'},totalMinor:'128000',count:2},
  {kind:'public_catalog_definition',concept:registered.term,definition:registered.definition},
 ]);
 assert.equal(recognitionDigest(await stored()),snapshot,'cold load causes no journal, unit or task change');
 assert.equal(coldDispatch,0);assert.equal(dispatches,1);assert.equal(outbound,0);
 const normalTask=await post(task,authored,local.cookie);
 assert.notEqual(normalTask.status,200);assert.equal(normalTask.value.answer,undefined);
 const allState=await post(state,{chatId:authored.chatId},local.cookie);
 assert.equal(allState.status,200);
 assert.ok(!JSON.stringify(allState.value).includes(written.answer.text));
 assert.doesNotMatch(JSON.stringify(allState.value),/128000|1[\s\u00a0\u202f]280,00/u);
 const foreignState=await post(state,{chatId:authored.chatId},outside.cookie);
 assert.ok(!JSON.stringify(foreignState.value).includes(written.answer.text));
 const noForeign=await readSyntheticScopedCompoundPublication({...args,authorize:outside.authorize});
 assert.equal(noForeign,null);
 const foreignGrant=createRecognitionNativeScopedDurableGrant(pg.finance,cold,foreign.id,authored.id,{replayOnly:true});assert.ok(foreignGrant);
 assert.equal(await readSyntheticScopedCompoundPublication({...args,ownerId:foreign.id,grant:foreignGrant,authorize:outside.authorize}),null);
 assert.equal(await readSyntheticScopedCompoundPublication({...args,key:randomBytes(32)}),null);
 assert.equal(await readSyntheticScopedCompoundPublication({...args,grant:{...replayGrant}}),null);
 assert.equal(await readSyntheticScopedCompoundPublication({...args,request:{...authored,chatEpoch:randomUUID()}}),null);
 assert.equal(await readSyntheticScopedCompoundPublication({...args,request:{...authored,id:'invalid-id'}}),null);

 const lost=await request();
 let lostSends=0;
 const broken=createRecognitionNativeScopedDurableGrant(pg.finance,cold,owner.id,lost.id,{deliveryUnknown:true},c=>{lostSends+=c;});
 assert.ok(broken);
 await assert.rejects(runSyntheticScopedCompoundPublication(pg.finance,owner.id,lost,cold,key,local.authorize,broken),{code:'ASSISTANT_DELIVERY_UNKNOWN'});
 const lostRead=createRecognitionNativeScopedDurableGrant(pg.finance,cold,owner.id,lost.id,{replayOnly:true},()=>{coldDispatch++;});
 assert.ok(lostRead);
 assert.equal(await readSyntheticScopedCompoundPublication({...args,request:lost,grant:lostRead}),null);
 const unknown=(await pg.owner.query(`SELECT r.state,c.state AS cost_state,
  EXISTS(SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND id=$2) AS emitted,
  EXISTS(SELECT 1 FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2) AS billed
  FROM commerce.analyzer_request r JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step)
  WHERE r.user_id=$1 AND r.request_id=$2`,[owner.id,lost.id])).rows;
 assert.deepEqual(unknown,[{state:'unknown',cost_state:'unknown',emitted:false,billed:false}]);assert.equal(lostSends,1);

 calendar.forget(seed.emptyFile);
 assert.equal(await readSyntheticScopedCompoundPublication(args),null,'withdrawn empty account certificate is a hard denial');
 await withinSyntheticCreditActor(pg,owner.id,db=>calendar.record(db,owner.id,seed.generation,seed.seeds));
 assert.ok(await readSyntheticScopedCompoundPublication(args),'same independently prescribed synthetic certificate is still reproducible');
 await pg.owner.query("UPDATE identity.auth_session SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=$1 AND id=$2",[owner.id,local.sessionId]);
 assert.equal(await readSyntheticScopedCompoundPublication(args),null);
 assert.equal(recognitionDigest(await stored()),snapshot);
 assert.equal(coldDispatch,0);assert.equal(dispatches,1);assert.equal(outbound,0);
 console.log('PRIVATE_SCOPED_C10_SIGNED_COLD_READ; ORDINARY_API_PAYLOAD_HIDDEN; UNKNOWN_REVOKED_AND_EXPIRED_DENIED');
});
