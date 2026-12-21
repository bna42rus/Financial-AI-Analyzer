import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import {tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {createSyntheticSharedBudgetTestAssistantProvider,type AssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {requireCurrentOwnedPublicationSession,withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {runSyntheticScopedConceptDispatch,type ScopedRehearsalObserver} from '../src/analyzer-next-store.ts';
import {createRecognitionNativeScopedDurableGrant,readRecognitionDurableScopedConcept} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import {createSyntheticSharedMonthlyCostGrant,syntheticSharedMonthlyAiCostVersion} from '../src/analyzer-synthetic-shared-monthly-cost.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {HttpError} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {delayAcknowledgedScopedSend} from './recognition-native-monthly-deadline-fixture.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const question='Термин: аннуитетный платёж. О чём тут вообще речь?';
const original='Покажи сумму расходов за октябрь 2024 года; отдельно: '+question;
const reply=JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:question}}]});
const diagnostic=(code:string)=>(error:unknown)=>(error instanceof HttpError||error instanceof AssistantError)&&error.code===code;

test('shared monthly scoped assistant_0 holds once, settles actual cost, releases proved unsent only, and keeps unknown',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),apps=new Set<Awaited<ReturnType<typeof createServer>>>();
 t.after(async()=>{try{await Promise.all([...apps].map(x=>x.close()));}finally{await pg.close();}});
 const owner='synthetic-scoped-concept-'+randomUUID(),email=owner+'@example.test',password=token()+'!Aa';
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic monthly cap',$2,true,now(),now())",[owner,email]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[owner]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[owner+'-auth',owner,await hashPassword(password)]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":10000}')`,[owner]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[owner]);
 const generation=await withinSyntheticCreditActor(pg,owner,async db=>{
  await financeProfile(db,owner,{timezone:'Europe/Moscow',followsDevice:false});return (await financeView(db,owner)).generation;
 });
 let forbidden=0,sends=0,unsentFetch=0,coldFetch=0,unknownFetch=0;
 const providerFor=()=>createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner,'scoped_36',
  'test/scoped-concept/shared-ai-budget/native-lifecycle',async()=>{forbidden++;throw Error('OUTBOUND_FORBIDDEN');});
 const warm=providerFor(),origin='https://app.example.test',authSecret=token(),key=randomBytes(32);
 const start=async(provider:AssistantProvider)=>{
  const server=await createServer({profile:'finance',pool:pg.finance,origin,baseURL:origin,authSecret,wrappingKey:key,
   environment:'test',assistantProvider:provider,analyzerNextEmails:[email]});
  apps.add(server);return {server,address:await server.fastify.listen({host:'127.0.0.1',port:0})};
 };
 let app=await start(warm),cookie='';
 const post=async(path:string,body:unknown)=>{
  const response=await fetch(app.address+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  return {status:response.status,body:await response.json(),cookies:response.headers.getSetCookie()};
 };
 const signed=await post('/auth/sign-in/email',{email,password});
 assert.equal(signed.status,200);cookie=signed.cookies.map(s=>s.split(';')[0]).join('; ');assert.ok(cookie);
 const session=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[owner])).rows[0]!.id;
 const authorize=withNextPublicationSession(db=>requireCurrentOwnedPublicationSession(db,{ownerId:owner,sessionId:session}),owner,session);
 const open=async()=>{
  const c=await post('/finance/analyzer-chat',{id:randomUUID(),create:true});assert.equal(c.status,200);
  return {id:randomUUID(),chatId:c.body.id as string,chatEpoch:c.body.chatEpoch as string,generation,globalRevision:0,text:original};
 };
 type Request=Awaited<ReturnType<typeof open>>;
 type Script=Parameters<typeof createRecognitionNativeScopedDurableGrant>[4];
 const execute=async(body:Request,provider:AssistantProvider,script:Script,observe:ScopedRehearsalObserver,
  track:(n:number)=>void|Promise<void>=()=>{},cap=createSyntheticSharedMonthlyCostGrant(provider,owner))=>{
   const grant=createRecognitionNativeScopedDurableGrant(pg.finance,provider,owner,body.id,script,track);assert.ok(grant&&cap);
   return runSyntheticScopedConceptDispatch(pg.finance,owner,body,provider,key,authorize,grant,observe,cap);
 };
 const rows=async(body:Request)=>(await pg.owner.query(`SELECT t.state AS task_state,t.execution_token,t.reply,t.request,d.receipt,
  a.step,a.fingerprint,a.state AS commercial_state,a.usage_state,c.state AS cost_state,c.reserved_atoms::text,c.settled_atoms::text,
  c.price,c.quoted_input_tokens,c.quoted_output_tokens,c.reported_input_tokens,c.reported_output_tokens,
  to_char(c.created_at AT TIME ZONE 'Europe/Moscow','YYYY-MM') AS moscow_month,
  to_char(a.dispatched_at AT TIME ZONE 'Europe/Moscow','YYYY-MM') AS dispatch_month,
  (SELECT count(*)::int FROM finance.analyzer_message m WHERE m.user_id=t.user_id AND m.id=t.id) AS messages,
  (SELECT count(*)::int FROM commerce.analyzer_usage u WHERE u.user_id=t.user_id AND u.request_id=t.id) AS billed_units
  FROM finance.analyzer_task_request t JOIN finance.assistant_run d ON (d.user_id,d.request_id)=(t.user_id,t.id)
   JOIN commerce.analyzer_request a ON (a.user_id,a.request_id)=(t.user_id,t.id)
   JOIN commerce.ai_cost_reservation c ON (c.user_id,c.request_id,c.step)=(a.user_id,a.request_id,a.step)
   WHERE t.user_id=$1 AND t.id=$2`,[owner,body.id])).rows;
 const one=async(body:Request)=>{
  const result=await rows(body);assert.equal(result.length,1);const row=result[0]!;
  assert.equal(row.step,'assistant_0');assert.equal(row.request.recognition.scopedMonthlyCost,syntheticSharedMonthlyAiCostVersion);
  assert.equal(row.moscow_month,row.dispatch_month);assert.equal(row.messages,0);assert.equal(row.billed_units,0);assert.equal(row.reply,null);
  assert.equal(row.receipt.calls.length,1);assert.equal(row.receipt.result,undefined);
  assert.equal(row.reserved_atoms,tokenCost(row.price,row.quoted_input_tokens,row.quoted_output_tokens).toString());
  assert.equal(row.reserved_atoms,'36000000000');return row;
 };
 const noObserve=async()=>{assert.fail('an unproved/undelivered candidate has no semantic witness');};
 const first=await open();
 let boundScope:string|undefined;
 const observe=(cold=false):ScopedRehearsalObserver=>async input=>{
  const real=readRecognitionDurableScopedConcept(input.witness,input.grant,input.source,input.basis);
  assert.ok(real);
  if(cold)assert.equal(real.settlementDigest,boundScope);
  else boundScope=real.settlementDigest;
 };
 await execute(first,warm,{reply},observe(),async()=>{
  sends++;const held=await one(first);
  assert.deepEqual([held.commercial_state,held.usage_state,held.cost_state,held.receipt.calls[0].state],
   ['sent','unknown','reserved','sent']);
 });
 assert.equal(sends,1);assert.ok(boundScope);
 const settled=await one(first);
 assert.deepEqual([settled.commercial_state,settled.usage_state,settled.cost_state,settled.receipt.calls[0].state],
  ['received','reported','settled','received']);
 assert.equal(settled.settled_atoms,tokenCost(settled.price,settled.reported_input_tokens,settled.reported_output_tokens).toString());
 assert.equal(settled.settled_atoms,'11840000000');
 const uncapped=createRecognitionNativeScopedDurableGrant(pg.finance,warm,owner,first.id,{replayOnly:true});assert.ok(uncapped);
 await assert.rejects(runSyntheticScopedConceptDispatch(pg.finance,owner,first,warm,key,authorize,uncapped,noObserve),diagnostic('AI_CHAT_PROTOCOL_CHANGED'));
 assert.deepEqual(await one(first),settled);
 await app.server.close();apps.delete(app.server);
 const cold=providerFor();app=await start(cold);
 const warmCap=createSyntheticSharedMonthlyCostGrant(warm,owner);assert.ok(warmCap);
 await assert.rejects(execute(first,cold,{replayOnly:true},noObserve,()=>assert.fail('wrong cap'),warmCap),diagnostic('AI_CHAT_PROTOCOL_CHANGED'));
 await execute(first,cold,{replayOnly:true},observe(true),()=>{coldFetch++;});
 assert.deepEqual(await one(first),settled);

 const before=await open();
 await delayAcknowledgedScopedSend(pg.finance,before.id,async()=>{
  const held=await one(before);
  assert.deepEqual([held.commercial_state,held.cost_state,held.receipt.calls[0].state],['sent','reserved','sent']);
  assert.equal(unsentFetch,0);
 },()=>assert.rejects(execute(before,cold,{reply},noObserve,()=>{unsentFetch++;}),diagnostic('ASSISTANT_TURN_DEADLINE')));
 const released=await one(before);
 assert.deepEqual([released.commercial_state,released.usage_state,released.cost_state,released.settled_atoms,
  released.receipt.calls[0].state,released.receipt.calls[0].code],
  ['failed','not_sent','released','0','failed','ASSISTANT_TURN_DEADLINE']);
 await assert.rejects(execute(before,cold,{reply},noObserve,()=>{unsentFetch++;}),diagnostic('ASSISTANT_TURN_DEADLINE'));
 assert.deepEqual(await one(before),released);

 const after=await open();
 await assert.rejects(execute(after,cold,{deliveryUnknown:true},noObserve,async()=>{
  unknownFetch++;assert.equal((await one(after)).cost_state,'reserved');
 }),diagnostic('ASSISTANT_DELIVERY_UNKNOWN'));
 const uncertain=await one(after);
 assert.deepEqual([uncertain.commercial_state,uncertain.usage_state,uncertain.cost_state,uncertain.settled_atoms,uncertain.receipt.calls[0].state],
  ['unknown','unknown','unknown',null,'unknown']);
 for(const retry of [{deliveryUnknown:true},{replayOnly:true}] as const)
  await assert.rejects(execute(after,cold,retry,noObserve,()=>{unknownFetch++;}),diagnostic('ASSISTANT_DELIVERY_UNKNOWN'));
 assert.deepEqual(await one(after),uncertain);
 assert.deepEqual([sends,coldFetch,unsentFetch,unknownFetch,forbidden],[1,0,0,1,0]);
 console.log('SHARED_MONTHLY_NATIVE_ASSISTANT_0; ONE_HOLD; ACTUAL_SETTLEMENT; ACKNOWLEDGED_PRE_FETCH_RELEASE; UNKNOWN_HELD');
});
