import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {runSyntheticScopedConceptDispatch,type ScopedRehearsalObserver} from '../src/analyzer-next-store.ts';
import {withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {createRecognitionNativeScopedDurableGrant,readRecognitionDurableScopedConcept,
 recheckRecognitionDurableScopedConcept,recognitionDurableScopedConceptVersion,readRecognitionNativeScopedDurableGrant,
 quoteRecognitionDurableScopedConcept,compareRecognitionDurableScopedSettlement,readRecognitionDurableScopedRows} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import {readRecognitionScopedPublicConceptOfflineReceipt} from '../src/analyzer-recognition-scoped-public-concept.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {financeView} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import {HttpError} from '../src/types.ts';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import {postgresFixture} from './postgres.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const question='Термин: аннуитетный платёж. О чём тут вообще речь?';
const original='Покажи сумму расходов за октябрь 2024 года; отдельно: '+question;
const task=(text:string)=>({action:'explain',subject:'financial_concept',parameters:{financial_question:text}});
const exact=JSON.stringify({tasks:[task(question)]});
const diagnostic=(code:string)=>(error:unknown)=>(error instanceof HttpError||error instanceof AssistantError)&&error.code===code;

test('native PostgreSQL scoped hold, settlement/restart and refusal share authenticated assistant_0 without a published result',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),apps:Awaited<ReturnType<typeof createServer>>[]=[];
 t.after(async()=>{try{for(const app of apps)await app.close();}finally{await pg.close();}});
 const owner='synthetic-scoped-concept-'+randomUUID(),email=owner+'@example.test',password=token()+'!Aa';
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic scoped concept',$2,true,now(),now())",[owner,email]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[owner]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[owner+'-auth',owner,await hashPassword(password)]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[owner]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[owner]);
 const generation=await withinSyntheticCreditActor(pg,owner,async db=>{
  await financeProfile(db,owner,{timezone:'Europe/Moscow',followsDevice:false});return (await financeView(db,owner)).generation;
 });
 let forbidden=0,sendCount=0,coldCount=0;
 const providerFor=()=>createTestAssistantProvider(pg.finance,async()=>{forbidden++;throw Error('OUTBOUND_FORBIDDEN');},
  {projectId:'test/scoped-concept/rehearsal',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'},[email]);
 const warm=providerFor(),origin='https://app.example.test',authSecret=token(),key=randomBytes(32);
 const create=async(provider:typeof warm)=>{
  const app=await createServer({profile:'finance',pool:pg.finance,origin,baseURL:origin,authSecret,wrappingKey:key,
   environment:'test',assistantProvider:provider,analyzerNextEmails:[email]},createRecognitionHttpTestRuntime());
  apps.push(app);return {app,address:await app.fastify.listen({host:'127.0.0.1',port:0})};
 };
 let server=await create(warm),cookie='';
 const post=async(path:string,body:unknown)=>{
  const response=await fetch(server.address+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  return {status:response.status,body:await response.json(),cookies:response.headers.getSetCookie()};
 };
 const signed=await post('/auth/sign-in/email',{email,password});
 assert.equal(signed.status,200);cookie=signed.cookies.map(s=>s.split(';')[0]).join('; ');assert.ok(cookie);
 const session=(await pg.owner.query('SELECT id FROM identity.auth_session WHERE user_id=$1',[owner])).rows[0].id as string;
 const authorize=withNextPublicationSession(async()=>{},owner,session);
 const open=async(text=original)=>{
  const c=await post('/finance/analyzer-chat',{id:randomUUID(),create:true});assert.equal(c.status,200);
  return {id:randomUUID(),chatId:c.body.id as string,chatEpoch:c.body.chatEpoch as string,generation,globalRevision:0,text};
 };
 type Request=Awaited<ReturnType<typeof open>>;
 type Script=Parameters<typeof createRecognitionNativeScopedDurableGrant>[4];
 const execute=async(body:Request,provider:typeof warm,script:Script,observe:ScopedRehearsalObserver,track:(x:number)=>void|Promise<void>=()=>{},auth=authorize)=>{
  const marker=createRecognitionNativeScopedDurableGrant(pg.finance,provider,owner,body.id,script,track);
  assert.ok(marker);return runSyntheticScopedConceptDispatch(pg.finance,owner,body,provider,key,auth,marker,observe);
 };
 const rows=async(body:Request)=>(await pg.owner.query(`SELECT t.state AS task_state,t.execution_token,t.reply,t.request,d.receipt,
  a.step,a.fingerprint,a.state AS commercial_state,a.usage_state,c.state AS cost_state,c.reserved_atoms::text,c.settled_atoms::text,
  (SELECT count(*)::int FROM finance.analyzer_message m WHERE m.user_id=t.user_id AND m.id=t.id) AS messages,
  (SELECT count(*)::int FROM commerce.analyzer_usage u WHERE u.user_id=t.user_id AND u.request_id=t.id) AS billed_units
  FROM finance.analyzer_task_request t JOIN finance.assistant_run d ON (d.user_id,d.request_id)=(t.user_id,t.id)
   JOIN commerce.analyzer_request a ON (a.user_id,a.request_id)=(t.user_id,t.id)
   JOIN commerce.ai_cost_reservation c ON (c.user_id,c.request_id,c.step)=(a.user_id,a.request_id,a.step)
   WHERE t.user_id=$1 AND t.id=$2`,[owner,body.id])).rows;
 let warmWitness:ReturnType<typeof readRecognitionDurableScopedConcept>|undefined;
 let coldWitness:ReturnType<typeof readRecognitionDurableScopedConcept>|undefined;
 const snapshots:Parameters<ScopedRehearsalObserver>[0][]=[];
 const observe=(cold=false):ScopedRehearsalObserver=>async input=>{
  snapshots.push(input);
  const proof=readRecognitionDurableScopedConcept(input.witness,input.grant,input.source,input.basis);
  assert.ok(proof);assert.equal(proof.scopedProof.kind,'test_only_interpretation');
  assert.equal(readRecognitionScopedPublicConceptOfflineReceipt(proof.scopedProof,input.grant,input.source,input.basis),null);
  assert.equal(await recheckRecognitionDurableScopedConcept(input.witness,input.grant,input.source,input.basis),true);
  assert.equal(readRecognitionDurableScopedConcept(structuredClone(input.witness),input.grant,input.source,input.basis),null);
  if(cold)coldWitness=proof;else warmWitness=proof;
 };
 const noObserve=async()=>{assert.fail('unproved or undelivered semantic cannot receive a witness');};
 const body=await open();
 // No native send, no fallback when an exact replay-only lookup has no slot.
 await assert.rejects(execute(body,warm,{replayOnly:true},noObserve),diagnostic('AI_REQUEST_CHANGED'));
 assert.deepEqual(await rows(body),[]);
 await execute(body,warm,{reply:exact},async input=>{
  await observe()(input);
  const observed=warmWitness!;assert.ok(observed);
  const expectedGrant=createRecognitionNativeScopedDurableGrant(pg.finance,warm,owner,body.id,{replayOnly:true})!;
  const native=readRecognitionNativeScopedDurableGrant(expectedGrant,pg.finance,warm,owner,body.id)!;
  await input.within(async db=>{
   const real=await readRecognitionDurableScopedRows(db,owner,body.id);
   const payload=(await db.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[owner,body.id])).rows[0].receipt;
   const prepare=async(certificate=native.certificate,basis=input.basis)=>quoteRecognitionDurableScopedConcept(input.grant,input.source,basis,
    observed.requestFingerprint,certificate,performance.now()+5000,async()=>true);
   const accepted=await prepare();assert.ok(accepted);
   assert.equal(compareRecognitionDurableScopedSettlement(accepted,input.source,input.basis,payload.calls,real[0]!)?.kind,'transport_settled');
   const wrongProfile=await prepare({...native.certificate,primaryProfileId:'different-rehearsal-profile'});assert.ok(wrongProfile);
   assert.equal(compareRecognitionDurableScopedSettlement(wrongProfile,input.source,input.basis,payload.calls,real[0]!),null);
   const wrongWire=await prepare({...native.certificate,model:native.certificate.model+'-other'});assert.ok(wrongWire);
   assert.equal(compareRecognitionDurableScopedSettlement(wrongWire,input.source,input.basis,payload.calls,real[0]!),null);
   assert.equal(compareRecognitionDurableScopedSettlement(accepted,input.source,input.basis,payload.calls,
    {...real[0]!,quoted_input_tokens:real[0]!.quoted_input_tokens+1}),null);
   assert.equal(await prepare(native.certificate,{...input.basis,globalSnapshotDigest:'e'.repeat(64)}),null);
  });
 },async()=>{
  sendCount++;
  const [hold]=await rows(body);assert.ok(hold);
  assert.deepEqual([hold.receipt.calls[0].state,hold.commercial_state,hold.usage_state,hold.cost_state,hold.settled_atoms],
   ['sent','sent','unknown','reserved',null]);
  assert.ok(BigInt(hold.reserved_atoms)>0n);
 });
 assert.equal(sendCount,1);assert.ok(warmWitness);
 const [settled]=await rows(body);assert.ok(settled);
 assert.equal(settled.request.recognition.scopedRehearsal,recognitionDurableScopedConceptVersion);
 assert.equal(settled.receipt.calls.length,1);assert.equal(settled.receipt.calls[0].state,'received');
 assert.equal(settled.receipt.calls[0].fingerprint,warmWitness!.callFingerprint);
 assert.notEqual(settled.fingerprint,settled.receipt.fingerprint);assert.equal(settled.receipt.fingerprint,warmWitness!.requestFingerprint);
 assert.deepEqual([settled.step,settled.commercial_state,settled.usage_state,settled.cost_state],['assistant_0','received','reported','settled']);
 assert.ok(BigInt(settled.reserved_atoms)>BigInt(settled.settled_atoms));assert.ok(BigInt(settled.settled_atoms)>0n);
 assert.deepEqual([settled.task_state,settled.execution_token,settled.reply,settled.messages,settled.billed_units],['pending',null,null,0,0]);
 assert.equal(readRecognitionDurableScopedConcept(snapshots[0]!.witness,snapshots[0]!.grant,snapshots[0]!.source,snapshots[0]!.basis),null);
 await assert.rejects(pg.owner.query("UPDATE commerce.analyzer_request SET fingerprint=$3 WHERE user_id=$1 AND request_id=$2 AND step='assistant_0'",
  [owner,body.id,'a'.repeat(64)]),/IMMUTABLE_REQUEST/u);
 await assert.rejects(pg.owner.query("UPDATE commerce.ai_cost_reservation SET quoted_input_tokens=quoted_input_tokens+1 WHERE user_id=$1 AND request_id=$2 AND step='assistant_0'",
  [owner,body.id]),/IMMUTABLE_COST_RECEIPT/u);

 const ordinary=await post('/finance/analyzer-task',body);
 assert.equal(ordinary.status,409,JSON.stringify(ordinary.body));
 assert.ok(['AI_REQUEST_CHANGED','AI_CHAT_PROTOCOL_CHANGED'].includes(ordinary.body.code));
 await assert.rejects(execute({...body,text:original.replace(question,'Термин: капитализация. О чём тут вообще речь?')},
  warm,{replayOnly:true},noObserve),diagnostic('AI_REQUEST_CHANGED'));
 assert.deepEqual(await rows(body),[settled]);
 await server.app.close();apps.shift();
 const cold=providerFor();server=await create(cold);
 await execute(body,cold,{replayOnly:true},observe(true),()=>{coldCount++;});
 assert.ok(coldWitness);assert.equal(coldCount,0);
 for(const key of ['bindingDigest','settlementDigest','quoteWireDigest','callFingerprint','requestFingerprint','acceptedSemanticDigest','scopeDigest'] as const)
  assert.equal(coldWitness![key],warmWitness![key],key);
 assert.deepEqual(await rows(body),[settled]);
 assert.notEqual(snapshots[0]!.witness,snapshots[1]!.witness);
 assert.notEqual(snapshots[0]!.source,snapshots[1]!.source);
 const unavailableSession=withNextPublicationSession(async()=>{},owner,randomUUID());
 await assert.rejects(execute(body,cold,{replayOnly:true},noObserve,()=>{coldCount++;},unavailableSession),diagnostic('AUTH_REQUIRED'));

 const invalid=await open();
 await assert.rejects(execute(invalid,cold,{reply:JSON.stringify({tasks:[task(question),task('Что такое инфляция?')]})},noObserve),
  diagnostic('ANALYZER_SCOPED_REHEARSAL_UNPROVED'));
 const [rejected]=await rows(invalid);assert.equal(rejected.cost_state,'settled');assert.equal(rejected.receipt.calls[0].state,'received');
 assert.deepEqual([rejected.reply,rejected.messages,rejected.billed_units],[null,0,0]);
 await assert.rejects(execute(invalid,cold,{replayOnly:true},noObserve,()=>{coldCount++;}),diagnostic('ANALYZER_SCOPED_REHEARSAL_UNPROVED'));
 assert.deepEqual(await rows(invalid),[rejected]);

 const unknown=await open();
 await assert.rejects(execute(unknown,cold,{deliveryUnknown:true},noObserve,()=>{sendCount++;}),diagnostic('ASSISTANT_DELIVERY_UNKNOWN'));
 const [held]=await rows(unknown);assert.deepEqual([held.step,held.receipt.calls[0].state,held.commercial_state,held.usage_state,held.cost_state,held.settled_atoms],
  ['assistant_0','unknown','unknown','unknown','unknown',null]);
 assert.ok(BigInt(held.reserved_atoms)>0n);assert.deepEqual([held.reply,held.messages,held.billed_units],[null,0,0]);
 for(const script of [{replayOnly:true},{reply:exact}] as const)
  await assert.rejects(execute(unknown,cold,script,noObserve,()=>{coldCount++;}),diagnostic('ASSISTANT_DELIVERY_UNKNOWN'));
 assert.deepEqual(await rows(unknown),[held]);
 assert.equal(sendCount,2);assert.equal(coldCount,0);assert.equal(forbidden,0);
});
