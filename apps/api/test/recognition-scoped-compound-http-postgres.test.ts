import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {recognitionScopedCompoundPublicationPlaceholder} from '../src/analyzer-recognition-scoped-compound-publication-record.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {registerScopedCompoundHttpFixture,scopedCompoundReadPath,scopedCompoundWritePath,startScopedCompoundHttpFixture}
 from './recognition-scoped-compound-http-fixture.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';

const question='Термин: аннуитетный платёж. О чём тут вообще речь?';
const mixed='Покажи сумму расходов за январь 2024 года; отдельно: '+question;
const semantics=JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:question}}]});
const task='/finance/analyzer-task',state='/finance/analyzer-state',chat='/finance/analyzer-chat';
const providerPolicy={projectId:'test/scoped-concept/d49-http',projectPeriodStart:'2020-01-01T00:00:00Z',
 projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'};
const actor=()=>{
 const id='synthetic-scoped-concept-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};
};

test('isolated scoped compound HTTP: authenticated sole write, genuine restart and replay, closed public and other scopes',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),owner=actor(),foreign=actor();
 let base:Awaited<ReturnType<typeof createServer>>|undefined;
 let fixture:Awaited<ReturnType<typeof startScopedCompoundHttpFixture>>|undefined;
 t.after(async()=>{try{await Promise.all([fixture?.close(),base?.close()]);}finally{await pg.close();}});
 for(const a of [owner,foreign]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic compound transport',$2,true,now(),now())",[a.id,a.email]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-auth',a.id,await hashPassword(a.password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[a.id]);
  await withinSyntheticCreditActor(pg,a.id,async db=>{await prepareFinance(db,a.id);await financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false});});
 }
 let outbound=0,dispatches=0,replayDispatch=0;
 const provider=()=>createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},providerPolicy);
 const warm=provider(),calendar=syntheticRecognitionCalendar(warm);
 const seed=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  const epoch=importEpoch(await financeView(db,owner.id));
  await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:'Синтетический счёт A'});
  await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'sber',type:'bank_account',systemName:'Синтетический счёт B'});
  const data=await seedSyntheticMetricStatementMonth(db,owner.id,calendar,'01','all',[
   {amountMinor:'-120001',kind:'purchase',role:'expense'},{amountMinor:'-7999',kind:'purchase',role:'expense'}]);
  return {...data,generation:(await financeView(db,owner.id)).generation};
 });
 const origin='http://127.0.0.1:43079',key=randomBytes(32);
 const config={profile:'finance' as const,pool:pg.finance,origin,baseURL:origin,authSecret:token(),wrappingKey:key,
  environment:'test' as const,analyzerNextEmails:[owner.email]};
 const start=async(p:ReturnType<typeof provider>)=>{
  base=await createServer({...config,assistantProvider:p});
  return base.fastify.listen({host:'127.0.0.1',port:0});
 };
 let ordinary=await start(warm);
 const post=async(host:string,path:string,body:unknown,cookie='',referer=origin)=>{
  const raw=await fetch(host+path,{method:'POST',headers:{origin:referer,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  return {status:raw.status,value:await raw.json(),cookies:raw.headers.getSetCookie(),cache:raw.headers.get('cache-control')??'',
   cors:raw.headers.get('access-control-allow-origin')??''};
 };
 const login=async(a:typeof owner)=>{
  const response=await post(ordinary,'/auth/sign-in/email',{email:a.email,password:a.password});
  assert.equal(response.status,200);const cookie=response.cookies.map(x=>x.split(';')[0]).join('; ');assert.ok(cookie);
  return cookie;
 };
 const local=await login(owner);
 const rows=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[owner.id])).rows;
 assert.equal(rows.length,1);const sessionId=rows[0]!.id;
 const ordinaryAlternate=await login(owner),outside=await login(foreign);
 const created=await post(ordinary,chat,{id:randomUUID(),create:true},local);
 assert.equal(created.status,200);
 const pin={id:randomUUID(),chatId:created.value.id as string,chatEpoch:created.value.chatEpoch as string,generation:seed.generation};
 const request={...pin,globalRevision:0,text:mixed};
 const registration=registerScopedCompoundHttpFixture({config,scope:{ownerId:owner.id,sessionId,request}});
 await assert.rejects(startScopedCompoundHttpFixture({...registration},{provider:warm,mode:'write',script:{reply:semantics}}),
  {message:'ISOLATED_SCOPED_COMPOUND_START_DENIED'});
 assert.throws(()=>registerScopedCompoundHttpFixture({config:{...config,origin:'https://example.test'},
  scope:{ownerId:owner.id,sessionId,request}}),{message:'ISOLATED_SCOPED_COMPOUND_REGISTRATION_DENIED'});
 fixture=await startScopedCompoundHttpFixture(registration,{provider:warm,mode:'write',script:{reply:semantics},observeDispatch:n=>{dispatches+=n;}});
 const warmOrigin=fixture.origin;
 const allowed=await fetch(warmOrigin+scopedCompoundWritePath,{method:'OPTIONS',headers:{origin,'access-control-request-method':'POST',
  'access-control-request-headers':'content-type'}});
 assert.equal(allowed.status,204);assert.equal(allowed.headers.get('access-control-allow-origin'),origin);
 assert.equal(allowed.headers.get('access-control-allow-credentials'),'true');
 const before=await Promise.all([
  post(warmOrigin,scopedCompoundWritePath,request),
  post(warmOrigin,scopedCompoundWritePath,request,outside),
  post(warmOrigin,scopedCompoundWritePath,request,ordinaryAlternate),
  post(warmOrigin,scopedCompoundWritePath,request,local,'http://127.0.0.1:43080'),
  post(warmOrigin,scopedCompoundWritePath,{...request,ownerId:owner.id},local),
  post(warmOrigin,scopedCompoundWritePath,{...request,text:request.text+'!'},local),
  post(warmOrigin,scopedCompoundReadPath,pin,local),
  post(ordinary,scopedCompoundWritePath,request,local),
 ]);
 assert.deepEqual(before.map(x=>x.status),[401,401,401,403,404,404,404,404]);
 assert.equal(dispatches,0);
 const written=await post(warmOrigin,scopedCompoundWritePath,request,local);
 assert.equal(written.status,200,JSON.stringify(written.value));assert.equal(written.cache,'no-store');assert.equal(written.cors,origin);
 assert.equal(written.value.result.status,'ok');assert.equal(written.value.result.understandingCalls,1);assert.equal(written.value.result.replayed,false);
 assert.equal(written.value.answer.mode,'ai');assert.match(written.value.answer.text,/1[\s\u00a0\u202f]280,00/u);
 assert.match(written.value.answer.text,/Аннуитетный/iu);
 assert.equal((await post(warmOrigin,scopedCompoundWritePath,request,local)).status,409);
 const stored=async()=>(await pg.owner.query(`SELECT t.reply,m.answer,ar.receipt,NOT EXISTS(
   SELECT 1 FROM finance.assistant_conversation a WHERE a.user_id=t.user_id AND a.chat_id=t.chat_id) AS no_ordinary_context,
  (SELECT count(*)::int FROM commerce.analyzer_request r WHERE r.user_id=t.user_id AND r.request_id=t.id) AS attempts,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation r WHERE r.user_id=t.user_id AND r.request_id=t.id AND r.state='settled') AS settlements,
  (SELECT sum(u.units)::int FROM commerce.analyzer_usage u WHERE u.user_id=t.user_id AND u.request_id=t.id) AS units
  FROM finance.analyzer_task_request t JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
  JOIN finance.assistant_run ar ON (t.user_id,t.id)=(ar.user_id,ar.request_id)
  WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[owner.id,request.id])).rows;
 const observed=await stored();assert.equal(observed.length,1);const saved=observed[0]!;
 assert.equal(saved.reply.answer.text,recognitionScopedCompoundPublicationPlaceholder);
 assert.equal(saved.answer.text,recognitionScopedCompoundPublicationPlaceholder);
 assert.equal(saved.no_ordinary_context,true);
 assert.equal(saved.attempts,1);assert.equal(saved.settlements,1);assert.equal(saved.units,1);
 assert.equal(saved.receipt.calls.length,1);assert.ok(saved.receipt.conversation.publication.mac);
 const digest=recognitionDigest(observed);

 await fixture.close();fixture=undefined;await base!.close();base=undefined;
 await assert.rejects(fetch(warmOrigin+scopedCompoundWritePath,{method:'OPTIONS',signal:AbortSignal.timeout(1500)}));
 await assert.rejects(startScopedCompoundHttpFixture(registration,{provider:warm,mode:'write',script:{reply:semantics}}),
  {message:'ISOLATED_SCOPED_COMPOUND_START_DENIED'});
 const cold=provider();ordinary=await start(cold);
 fixture=await startScopedCompoundHttpFixture(registration,{provider:cold,mode:'replay',observeDispatch:n=>{replayDispatch+=n;}});
 assert.equal(fixture.origin,warmOrigin,'the new listener rebinds the exact browser TCP origin');
 const reopened=await post(fixture.origin,scopedCompoundReadPath,pin,local);
 assert.equal(reopened.status,200,JSON.stringify(reopened.value));assert.equal(reopened.cache,'no-store');
 assert.deepEqual(reopened.value.reply.answer,written.value.answer);
 assert.deepEqual(reopened.value.reply.result,{...written.value.result,replayed:true,understandingCalls:0});
 const term=findFinancialGlossaryTerm('аннуитетный платёж');assert.ok(term);
 assert.deepEqual(reopened.value.presentation.answer.sections,[
  {kind:'certified_ledger_total',metric:'expenses',period:{start:'2024-01-01',end:'2024-02-01'},totalMinor:'128000',count:2},
  {kind:'public_catalog_definition',concept:term.term,definition:term.definition},
 ]);
 const denied=await Promise.all([
  post(fixture.origin,scopedCompoundReadPath,pin),
  post(fixture.origin,scopedCompoundReadPath,pin,outside),
  post(fixture.origin,scopedCompoundReadPath,pin,ordinaryAlternate),
  post(fixture.origin,scopedCompoundReadPath,{...pin,id:randomUUID()},local),
  post(fixture.origin,scopedCompoundReadPath,{...pin,chatId:randomUUID()},local),
  post(fixture.origin,scopedCompoundReadPath,{...pin,chatEpoch:randomUUID()},local),
  post(fixture.origin,scopedCompoundReadPath,{...pin,generation:randomUUID()},local),
  post(fixture.origin,scopedCompoundReadPath+'?purpose=other',pin,local),
  post(fixture.origin,scopedCompoundWritePath,request,local),
  post(ordinary,scopedCompoundReadPath,pin,local),
 ]);
 assert.deepEqual(denied.map(x=>x.status),[401,401,401,404,404,404,404,404,404,404]);
 const normalTask=await post(ordinary,task,request,local);assert.notEqual(normalTask.status,200);
 const allState=await post(ordinary,state,{chatId:request.chatId},local);assert.equal(allState.status,200);
 assert.doesNotMatch(JSON.stringify([normalTask.value,allState.value]),/128000|1[\s\u00a0\u202f]280,00|Аннуитетный платёж:/iu);
 assert.equal(recognitionDigest(await stored()),digest);

 calendar.forget(seed.emptyFile);
 assert.equal((await post(fixture.origin,scopedCompoundReadPath,pin,local)).status,404);
 await withinSyntheticCreditActor(pg,owner.id,db=>calendar.record(db,owner.id,seed.generation,seed.seeds));
 assert.equal((await post(fixture.origin,scopedCompoundReadPath,pin,local)).status,200);
 await pg.owner.query("UPDATE identity.auth_session SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=$1 AND id=$2",[owner.id,sessionId]);
 assert.equal((await post(fixture.origin,scopedCompoundReadPath,pin,local)).status,401);
 assert.equal(recognitionDigest(await stored()),digest);
 assert.equal(dispatches,1);assert.equal(replayDispatch,0);assert.equal(outbound,0);
 console.log('SCOPED_COMPOUND_TCP_HTTP_READ_AFTER_RESTART; PUBLIC_AND_ALTERNATE_SESSIONS_CLOSED; ONE_NATIVE_SCRIPT_ONE_SETTLEMENT_ONE_UNIT');
});
