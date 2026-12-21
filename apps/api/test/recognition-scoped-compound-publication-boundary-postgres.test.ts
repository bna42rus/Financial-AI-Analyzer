import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages,type RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {recognitionContract,type RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {checkedAssistantReceipt} from '../src/assistant-journal.ts';
import {assistantWorkflowVersion} from '../src/assistant-workflow.ts';
import {completionEndpoints} from '../src/benchmark-transport.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {beginLocalRecognitionHttpObservation,beginSyntheticParserRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {seedSyntheticMetricStatementWindow} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {inspectExistingPrimaryNoReplyControl,inspectExistingSignedPrimaryControl} from './recognition-c10-joined-control.ts';

const task='/finance/analyzer-task',state='/finance/analyzer-state',chat='/finance/analyzer-chat';
const statement='Покажи сумму расходов за январь 2024 года';
const concept='Термин: аннуитетный платёж. О чём тут вообще речь?';
const accepted=JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:concept}}]});
const amount='164999';
const broadMixed=statement+'; отдельно: '+concept;
const originalFixture=new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-open-dialogues.json',import.meta.url);

const original=()=>{
 const bytes=readFileSync(originalFixture);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'fdb95a2c43b08959890c255963ff3488808189dc61b78d5644e311964eec0956');
 const f=parseAcceptanceFixture(bytes.toString('utf8')),scenario=f.scenarios.find(s=>s.id==='independent-expenses-and-concept');
 assert.ok(f.corpus==='public_dev'&&f.dataSet==='standard_ledger'&&scenario?.turns.length===1);
 return scenario.turns[0]!.text;
};

// Negative runtime baseline plus genuine, separate positive controls. No
// combined capability is attached: this test must not be used as evidence
// that the scoped composition itself has been published or can be replayed.
test('C10 scoped composition remains closed while separately signed ledger and concept controls survive cold HTTP restart',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),actors=['owner','foreign'].map(label=>{
  const id='d46-scoped-boundary-'+label+'-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};
 });
 let app:Awaited<ReturnType<typeof createServer>>|undefined,outside:typeof app;
 t.after(async()=>{try{await Promise.all([app?.close(),outside?.close()]);}finally{await pg.close();}});
 for(const a of actors){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic compound boundary',$2,true,now(),now())",[a.id,a.email]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-auth',a.id,await hashPassword(a.password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[a.id]);
  await withinSyntheticCreditActor(pg,a.id,db=>financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false}));
 }
 const owner=actors[0]!,foreign=actors[1]!;
 let outbound=0,modelCalls=0,counts=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},
  {projectId:'test/d46-scoped-publication',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
 const calendar=syntheticRecognitionCalendar(provider);
 const seeded=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  for(const systemName of ['Synthetic covered account','Synthetic covered empty account']){
   const w=await financeView(db,owner.id);
   await acceptAccount(db,owner.id,importEpoch(w),{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName});
  }
  const seed=await seedSyntheticMetricStatementWindow(db,owner.id,calendar,{from:'2024-01-01',through:'2024-01-31',day:'2024-01-15'},'all',[
   {amountMinor:'-120000',kind:'purchase',role:'expense',merchantText:'Synthetic Seller A'},
   {amountMinor:'-44999',kind:'purchase',role:'expense',merchantText:'Synthetic Seller B'},
  ]);
  return {...seed,generation:(await financeView(db,owner.id)).generation};
 });
 assert.equal(seeded.files.length,2);
 const certificate:RecognitionCertificate={contract:recognitionContract,primaryProfileId:'d46-synthetic-boundary',revision:'fixed-test-only',
  provider:'cloud',endpoint:completionEndpoints.cloud,model:provider.model.bound.modelVersion,counterId:'d46-exact',templateHash:'d46-synthetic-template',
  deploymentScope:'test',pathMaxRequestBytes:262144,maxRequestBytes:262144,contextLimit:32768,outputLimit:1800,p95Ms:200,timeoutMs:5000,features:[],price:provider.policy.price};
 const origin='https://app.example.test', stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 type Request=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
 let observing:{r:Request;uncertain:boolean}|undefined,holds=0;
 const seenWires=new Map<string,string>();
 const observedInput=(r:Request,wireDigest=seenWires.get(r.id)??'')=>({
  scope:{ownerId:owner.id,chatId:r.chatId,chatEpoch:r.chatEpoch,generation:r.generation},id:r.id,
  sourceDigest:recognitionDigest(r.text),wireDigest,certificate,projectId:provider.policy.projectId,semanticDigest:recognitionDigest(accepted),
 });
 const config={profile:'finance' as const,pool:pg.finance,origin,baseURL:origin,authSecret:token(),wrappingKey:randomBytes(32),
  environment:'test' as const,assistantProvider:provider,analyzerNextEmails:[owner.email]};
 const open=()=>createServer(config,createRecognitionHttpTestRuntime({certificate,
  async countTokens(body,wireDigest,active){
   counts++;assert.doesNotMatch(body,/120000|44999|164999|Synthetic Seller|ownerId|chatId|basisDigest|Покажи сумму расходов/u);
   assert.ok(observing);assert.equal(seenWires.has(observing.r.id),false);
   assert.equal(createHash('sha256').update(body).digest('hex'),wireDigest);
   seenWires.set(observing.r.id,wireDigest);
   return {wireDigest,model:active.model,counterId:active.counterId,templateHash:active.templateHash,inputBound:3000,method:'exact'};
  },
  async complete(body){
   modelCalls++;const wire=JSON.parse(body),sent=JSON.parse(wire.messages[1].content);
   assert.equal(wire.messages.length,2);assert.equal(wire.n,1);
   assert.deepEqual(Object.keys(sent).sort(),['context','original','registry']);
   assert.deepEqual(Object.keys(sent.registry.signatures),['family:explanation']);
   assert.equal(sent.original,concept);
   assert.equal(sent.context.length,1);assert.equal(sent.context[0].kind,'public_glossary_term');
   assert.doesNotMatch(body,/120000|44999|164999|Synthetic Seller|ownerId|chatId|basisDigest|Покажи сумму расходов/u);
   const chosen=observing;assert.ok(chosen);
   const x=observedInput(chosen.r);
   assert.equal(createHash('sha256').update(body).digest('hex'),x.wireDigest);
   const hold=await withinSyntheticCreditActor(pg,owner.id,db=>inspectExistingPrimaryNoReplyControl(db,x));
   assert.equal(hold?.state,'sent');assert.equal(hold.slot,'assistant_0');
   assert.equal(hold.dispatches,1);assert.equal(hold.reservations,1);holds++;
   if(chosen.uncertain)throw new Error('test loss of delivery after actual durable admission');
   return Response.json({model:certificate.model,choices:[{finish_reason:'stop',message:{role:'assistant',
    content:accepted}}],
    usage:{prompt_tokens:1200,completion_tokens:40,total_tokens:1240}});
  },
 },undefined,s=>{if(s[0])stages.set(s[0].requestId,s);}));
 const start=async()=>{app=await open();return app.fastify.listen({host:'127.0.0.1',port:0});};
 let url=await start();
 outside=await createServer({...config,analyzerNextEmails:[foreign.email]},createRecognitionHttpTestRuntime());
 const outsideUrl=await outside.fastify.listen({host:'127.0.0.1',port:0});
 const post=async(path:string,body:unknown,cookie='',target=url)=>{
  const res=await fetch(target+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const payload=await res.json();return {statusCode:res.status,json:()=>payload,cookies:res.headers.getSetCookie(),cache:res.headers.get('cache-control')??''};
 };
 const login=async(a:typeof owner,target?:string)=>{
  const r=await post('/auth/sign-in/email',{email:a.email,password:a.password},'',target);assert.equal(r.statusCode,200);
  const c=r.cookies.map(s=>s.split(';')[0]).join('; ');assert.ok(c);return c;
 };
 const cookie=await login(owner),foreignCookie=await login(foreign,outsideUrl);
 const session=async(id:string)=>{
  const rows=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[id])).rows;
  assert.equal(rows.length,1);return rows[0]!.id;
 };
 const ownerSession=await session(owner.id),foreignSession=await session(foreign.id);
 const request=async(text:string)=>{
  const r=await post(chat,{id:randomUUID(),create:true},cookie);assert.equal(r.statusCode,200);const c=r.json();
  return {id:randomUUID(),chatId:c.id as string,chatEpoch:c.chatEpoch as string,generation:seeded.generation,globalRevision:0,text};
 };
 const send=(r:Awaited<ReturnType<typeof request>>,session=cookie,target?:string)=>post(task,r,session,target);
 const first=async(text:string,lane:'local'|'synthetic_parser')=>{
  const r=await request(text);
  const inspect=(lane==='local'?beginLocalRecognitionHttpObservation:beginSyntheticParserRecognitionHttpObservation);
  const after=await inspect(pg.owner,owner.id,r);
  if(lane==='synthetic_parser')observing={r,uncertain:false};
  const response=await send(r);observing=undefined;
  assert.equal(response.statusCode,200,JSON.stringify(response.json()));assert.match(response.cache,/\bno-store\b/u);
  const trace=stages.get(r.id);if(trace)assert.ok(isDeliveredRecognitionHttpStages(trace));
  // The generic counterfactual parser observer does not classify the
  // separately proved glossary stages. Correlate that real bundle below.
  const evidence=await after(response,lane==='local'?trace:undefined);
  if(lane==='synthetic_parser'){
   assert.ok(trace&&isDeliveredRecognitionHttpStages(trace));
   assert.deepEqual(trace.map(s=>s.stage),['verified_model_glossary','compiled_plan','coordinator_trace']);
   assert.ok(trace.every(s=>s.requestId===r.id&&s.sourceDigest===evidence.evidence.stageJournal.publication.sourceDigest&&
    s.basisDigest===evidence.evidence.stageJournal.publication.basisDigest));
  }
  assert.equal(evidence.financialBeforeHash,evidence.financialAfterHash);
  return {r,body:response.json() as NextRecognitionPublicationReply,journal:evidence.evidence.stageJournal};
 };
 const transcript=async(r:Awaited<ReturnType<typeof request>>,session=cookie,target?:string)=>{
  const response=await post(state,{chatId:r.chatId},session,target);
  if(response.statusCode!==200)return {status:response.statusCode};
  const item=response.json().chats.find((c:{id:string})=>c.id===r.chatId)?.messages.find((m:{id:string})=>m.id===r.id);
  return {status:200,answer:item?.answer as NextRecognitionPublicationReply['answer']|undefined,visibility:item?.recognitionDisplay?.kind};
 };
 for(const form of [broadMixed,original()]){
  const held=await first(form,'local');
  assert.equal(held.body.result.planDigest,null);assert.equal(held.body.result.understandingCalls,0);
  assert.equal(held.body.answer.mode,'unavailable');assert.equal(held.body.answer.report,undefined);
  assert.equal(held.body.answer.analysis,undefined);
  assert.equal(held.journal.observedCallReceipts,0);assert.equal(held.journal.observedReservations,0);
 }
 assert.equal(modelCalls,0);assert.equal(counts,0);
 const native=await first(statement,'local');
 assert.equal(native.body.result.status,'ok');assert.equal((native.body.answer.analysis as {value?:string}|undefined)?.value,amount);
 assert.equal(native.body.result.understandingCalls,0);
 assert.equal(native.journal.observedCallReceipts,0);assert.equal(native.journal.observedReservations,0);
 const gloss=await first(concept,'synthetic_parser');
 assert.equal(gloss.body.result.status,'ok');assert.equal(gloss.body.result.understandingCalls,1);
 assert.equal(gloss.body.answer.mode,'ai');assert.equal(gloss.body.answer.report,undefined);
 assert.match(gloss.body.answer.text,/^Понял это как вопрос о значении термина\. Аннуитетный/u);
 assert.equal(gloss.journal.observedCallReceipts,1);assert.equal(gloss.journal.observedReservations,1);
 assert.equal(modelCalls,1);assert.equal(counts,1);
 const receiptRows=await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[owner.id,gloss.r.id]);
 assert.equal(receiptRows.rowCount,1);
 const raw=receiptRows.rows[0]!.receipt;
 const savedRun=checkedAssistantReceipt({version:assistantWorkflowVersion,receipt:raw},String(raw.fingerprint));
 assert.equal(savedRun.route,undefined);assert.equal(savedRun.calls.length,1);
 assert.equal(savedRun.calls[0]?.phase,'understand');assert.equal(savedRun.calls[0]?.state,'received');
 assert.ok(!JSON.stringify(raw).includes(amount));
 const volume=async()=>Number((await pg.owner.query('SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[owner.id])).rows[0]!.n);
 assert.equal(await volume(),1);
 const inspectGloss=async(x=observedInput(gloss.r),sid=ownerSession)=>
  withinSyntheticCreditActor(pg,owner.id,db=>inspectExistingSignedPrimaryControl(db,x,config.wrappingKey,sid,provider));
 const observed=await inspectGloss();
 assert.ok(observed&&observed.scope==='standalone_whole_source_control_only');
 assert.equal(observed.scopedCompoundAdmissible,false);
 assert.equal(observed.basisDigest,gloss.journal.publication.basisDigest);
 assert.equal(observed.planDigest,gloss.body.result.planDigest);
 const lost=await request(concept);observing={r:lost,uncertain:true};
 const initialUnknown=await send(lost);observing=undefined;
 assert.equal(initialUnknown.statusCode,409,JSON.stringify(initialUnknown.json()));
 assert.equal(initialUnknown.json().code,'ASSISTANT_DELIVERY_UNKNOWN');assert.equal(initialUnknown.json().answer,undefined);
 const unknown=()=>withinSyntheticCreditActor(pg,owner.id,db=>inspectExistingPrimaryNoReplyControl(db,observedInput(lost)));
 const lostReceipt=await unknown();
 assert.equal(lostReceipt?.state,'unknown');assert.notEqual(lostReceipt.requestFingerprint,observed.requestFingerprint);
 assert.equal(await volume(),2);assert.equal(holds,2);
 // Fresh Fastify/runtime, same authentic credential and key, not client cache.
 await app!.close();app=undefined;stages.clear();url=await start();
 for(const x of [native,gloss]){
  const replay=await send(x.r);assert.equal(replay.statusCode,200,JSON.stringify(replay.json()));
  assert.equal(replay.json().result.replayed,true);assert.equal(replay.json().result.understandingCalls,0);
  assert.deepEqual(replay.json().answer,x.body.answer);
  assert.deepEqual((await transcript(x.r)).answer,x.body.answer);
  assert.notEqual((await send(x.r,foreignCookie,outsideUrl)).statusCode,200);
  assert.equal((await transcript(x.r,foreignCookie,outsideUrl)).answer,undefined);
 }
 assert.deepEqual(await inspectGloss(),observed,'cold joined read spans exact signed result, existing slot, cost and customer unit');
 assert.equal(await inspectGloss(observedInput(gloss.r,'0'.repeat(64))),null,'quote mismatch cannot be replay evidence');
 assert.equal(await inspectGloss({...observedInput(gloss.r),semanticDigest:'0'.repeat(64)}),null);
 assert.equal(await inspectGloss({...observedInput(gloss.r),scope:{...observedInput(gloss.r).scope,chatEpoch:randomUUID()}}),null);
 await assert.rejects(inspectGloss(undefined,foreignSession),{status:401,code:'AUTH_REQUIRED'});
 const unknownReplay=await send(lost);
 assert.equal(unknownReplay.statusCode,409);assert.equal(unknownReplay.json().code,'ASSISTANT_DELIVERY_UNKNOWN');
 assert.equal(unknownReplay.json().answer,undefined);assert.equal((await transcript(lost)).answer,undefined);
 assert.deepEqual(await unknown(),lostReceipt);assert.equal(await inspectGloss(observedInput(lost)),null);
 calendar.forget(seeded.files[0]!);
 const revoked=await send(native.r);assert.equal(revoked.statusCode,409);
 assert.equal(revoked.json().answer,undefined);
 const hidden=await transcript(native.r);assert.equal(hidden.answer?.analysis,undefined);
 assert.doesNotMatch(JSON.stringify(hidden),new RegExp(amount,'u'));
 assert.deepEqual((await transcript(gloss.r)).answer,gloss.body.answer);
 assert.equal(stages.size,0,'cold replay does not execute or dispatch');
 assert.equal(await volume(),2);
 assert.equal(modelCalls,2);assert.equal(counts,2);assert.equal(holds,2);assert.equal(outbound,0);
 console.log('DURABLE_STANDALONE_HOLD_AND_JOINED_COLD_REPLAY_ONLY; UNKNOWN_HOLD_NOT_SETTLED_OR_RETRIED; NO_SCOPED_WITNESS');
 console.log('SCOPED_C10_UNMOUNTED; NATIVE_AND_SYNTHETIC_GLOSSARY_CURRENT_REPLAY_VERIFIED; FOREIGN_AND_REVOKED_NATIVE_DENIED');
});
