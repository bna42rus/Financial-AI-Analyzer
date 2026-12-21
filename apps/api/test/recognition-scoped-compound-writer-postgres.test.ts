import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {withNextPublicationSession,requireCurrentOwnedPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {runSyntheticScopedCompoundPublication,runSyntheticScopedConceptDispatch} from '../src/analyzer-next-store.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {createRecognitionNativeScopedDurableGrant} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import {matchesRecognitionPublication} from '../src/analyzer-recognition-publication.ts';
import {recognitionScopedCompoundPublicationPlaceholder,recognitionScopedCompoundPublicationVersion,
 recognitionScopedCompoundWriterTestVersion} from '../src/analyzer-recognition-scoped-compound-publication-record.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {HttpError} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const question='Термин: аннуитетный платёж. О чём тут вообще речь?';
const original='Покажи сумму расходов за январь 2024 года; отдельно: '+question;
const task=(text:string)=>({action:'explain',subject:'financial_concept',parameters:{financial_question:text}});
const exact=JSON.stringify({tasks:[task(question)]});
const diagnostic=(code:string)=>(error:unknown)=>(error instanceof HttpError||error instanceof AssistantError)&&error.code===code;

test('private C10 signs real nested C09 once, persists no ordinary display and atomically rolls back an interrupted success',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),apps:Awaited<ReturnType<typeof createServer>>[]=[];
 t.after(async()=>{try{for(const app of apps)await app.close();}finally{await pg.close();}});
 const owner='synthetic-scoped-concept-'+randomUUID(),email=owner+'@example.test',password=token()+'!Aa';
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic compound C10',$2,true,now(),now())",[owner,email]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[owner]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[owner+'-auth',owner,await hashPassword(password)]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[owner]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[owner]);
 let outbound=0,dispatches=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_FORBIDDEN');},
  {projectId:'test/scoped-concept/d48-c10-writer',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'},[email]);
 const calendar=syntheticRecognitionCalendar(provider);
 const seeded=await withinSyntheticCreditActor(pg,owner,async db=>{
  await financeProfile(db,owner,{timezone:'Europe/Moscow',followsDevice:false});
  const epoch=importEpoch(await financeView(db,owner));
  await acceptAccount(db,owner,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:'Синтетический счёт A'});
  await acceptAccount(db,owner,epoch,{id:randomUUID(),bankId:'sber',type:'bank_account',systemName:'Синтетический счёт B'});
  const data=await seedSyntheticMetricStatementMonth(db,owner,calendar,'01','all',[
   {amountMinor:'-120001',kind:'purchase',role:'expense'},{amountMinor:'-7999',kind:'purchase',role:'expense'}]);
  return {data,generation:(await financeView(db,owner)).generation};
 });
 const origin='https://app.example.test',authSecret=token(),key=randomBytes(32);
 const app=await createServer({profile:'finance',pool:pg.finance,origin,baseURL:origin,authSecret,wrappingKey:key,
  environment:'test',assistantProvider:provider,analyzerNextEmails:[email]},createRecognitionHttpTestRuntime());
 apps.push(app);
 const address=await app.fastify.listen({host:'127.0.0.1',port:0});let cookie='';
 const post=async(path:string,body:unknown)=>{
  const response=await fetch(address+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  return {status:response.status,body:await response.json(),cookies:response.headers.getSetCookie()};
 };
 const signed=await post('/auth/sign-in/email',{email,password});
 assert.equal(signed.status,200);cookie=signed.cookies.map(s=>s.split(';')[0]).join('; ');assert.ok(cookie);
 const session=(await pg.owner.query('SELECT id FROM identity.auth_session WHERE user_id=$1',[owner])).rows[0].id as string;
 const authorize=withNextPublicationSession(db=>requireCurrentOwnedPublicationSession(db,{ownerId:owner,sessionId:session}),owner,session);
 const open=async(text=original)=>{
  const c=await post('/finance/analyzer-chat',{id:randomUUID(),create:true});assert.equal(c.status,200);
  return {id:randomUUID(),chatId:c.body.id as string,chatEpoch:c.body.chatEpoch as string,generation:seeded.generation,globalRevision:0,text};
 };
 type Request=Awaited<ReturnType<typeof open>>;
 type Script=Parameters<typeof createRecognitionNativeScopedDurableGrant>[4];
 const ticket=(body:Request,script:Script={reply:exact})=>{
  const grant=createRecognitionNativeScopedDurableGrant(pg.finance,provider,owner,body.id,script,()=>{dispatches++;});
  assert.ok(grant);return grant;
 };
 const execute=(body:Request,script?:Script)=>runSyntheticScopedCompoundPublication(pg.finance,owner,body,provider,key,authorize,ticket(body,script));
 const persisted=async(body:Request)=>(await pg.owner.query(`SELECT t.state AS task_state,t.execution_token,t.reply,t.request,d.receipt,
  a.step,a.state AS commercial_state,a.usage_state,c.state AS cost_state,m.answer AS message_answer,
  (SELECT count(*)::int FROM finance.assistant_conversation n WHERE (n.user_id,n.chat_id)=(t.user_id,t.chat_id)) AS active_heads,
  (SELECT coalesce(sum(u.units),0)::int FROM commerce.analyzer_usage u WHERE u.user_id=t.user_id AND u.request_id=t.id) AS billed_units,
  (SELECT ARRAY(SELECT s.transaction_id FROM finance.analyzer_dependency s WHERE (s.user_id,s.message_id)=(t.user_id,t.id) ORDER BY s.transaction_id)) AS transactions,
  (SELECT ARRAY(SELECT f.file_id FROM finance.analyzer_statement_dependency f WHERE (f.user_id,f.message_id)=(t.user_id,t.id) ORDER BY f.file_id)) AS files
  FROM finance.analyzer_task_request t JOIN finance.assistant_run d ON (d.user_id,d.request_id)=(t.user_id,t.id)
   JOIN commerce.analyzer_request a ON (a.user_id,a.request_id)=(t.user_id,t.id)
   JOIN commerce.ai_cost_reservation c ON (c.user_id,c.request_id,c.step)=(a.user_id,a.request_id,a.step)
   LEFT JOIN finance.analyzer_message m ON (m.user_id,m.id)=(t.user_id,t.id)
   WHERE t.user_id=$1 AND t.id=$2`,[owner,body.id])).rows[0];
 const noPublication=(row:Awaited<ReturnType<typeof persisted>>)=>{
  assert.deepEqual([row.task_state,row.execution_token,row.reply,row.message_answer,row.active_heads,row.billed_units,
   row.receipt.result,row.transactions,row.files],['pending',null,null,null,0,0,undefined,[],[]]);
 };

 const success=await open(),answer=await execute(success);
 const definition=findFinancialGlossaryTerm('аннуитетный платеж')!;
 assert.match(answer.answer.text,/Расходы за 01\.01\.2024–31\.01\.2024: 1[\u00a0\u202f ]280,00[\u00a0\u202f ]₽/u);
 assert.ok(answer.answer.text.includes(definition.definition));
 assert.equal(answer.answer.mode,'ai');assert.equal(answer.result.status,'ok');assert.equal(answer.result.understandingCalls,1);
 const committed=await persisted(success),stored=committed.receipt.result;
 assert.equal(committed.request.recognition.scopedCompoundWriter,recognitionScopedCompoundWriterTestVersion);
 assert.equal(stored.version,recognitionScopedCompoundPublicationVersion);
 assert.equal(stored.presentation.text,answer.answer.text);assert.equal(stored.presentation.answer.sections[0].totalMinor,'128000');
 assert.notEqual(stored.marker.manifest.native.planDigest,stored.marker.manifest.glossary.planDigest);
 assert.equal(answer.result.planDigest,stored.marker.manifest.outerPlanDigest);
 assert.equal(stored.marker.manifest.settlement.callFingerprint,committed.receipt.calls[0].fingerprint);
 assert.deepEqual(committed.transactions,[...seeded.data.transactionIds].sort());
 assert.deepEqual(committed.files,[...seeded.data.seeds.map(f=>f.fileId)].sort());
 assert.deepEqual([committed.task_state,committed.execution_token,committed.step,committed.commercial_state,committed.usage_state,
  committed.cost_state,committed.billed_units,committed.active_heads],['completed',null,'assistant_0','completed','reported','settled',1,0]);
 assert.deepEqual(committed.message_answer,committed.reply.answer);assert.deepEqual(committed.reply,stored.reply);
 assert.equal(stored.reply.answer.text,recognitionScopedCompoundPublicationPlaceholder);
 assert.equal(stored.reply.answer.mode,'unavailable');
 assert.ok(matchesRecognitionPublication(committed.receipt.conversation.publication,{requestId:success.id,
  requestFingerprint:committed.receipt.fingerprint,sourceDigest:recognitionDigest(original),
  scope:{ownerId:owner,chatId:success.chatId,chatEpoch:success.chatEpoch,generation:seeded.generation},
  basisDigest:stored.marker.manifest.frame.basisDigest,planDigest:stored.marker.manifest.outerPlanDigest,
  resultDigest:recognitionDigest(stored),dependencyDigest:recognitionDigest({transactions:committed.transactions,statementFiles:committed.files}),
 },key));
 await assert.rejects(execute(success,{replayOnly:true}),diagnostic('ANALYZER_SCOPED_PRIVATE_READ_REQUIRED'));
 assert.equal(dispatches,1);
 const ordinary=await post('/finance/analyzer-task',success);assert.equal(ordinary.status,409);
 const state=await post('/finance/analyzer-state',{chatId:success.chatId});assert.equal(state.status,200);
 for(const view of [ordinary.body,state.body]){
  const json=JSON.stringify(view);assert.ok(!json.includes(definition.definition));assert.ok(!json.includes('"totalMinor"'));
  assert.doesNotMatch(json,/1[\u00a0\u202f ]280,00/u);
 }

 const older=await open();
 await runSyntheticScopedConceptDispatch(pg.finance,owner,older,provider,key,authorize,ticket(older),async()=>{});
 const old=await persisted(older);noPublication(old);
 await assert.rejects(execute(older),diagnostic('AI_REQUEST_CHANGED'));
 assert.deepEqual(await persisted(older),old,'a charged D47 diagnostic request never upgrades to D48');

 const invalid=await open();
 await assert.rejects(execute(invalid,{reply:JSON.stringify({tasks:[task(question),task('Что такое инфляция?')]})}),diagnostic('ANALYZER_SCOPED_REHEARSAL_UNPROVED'));
 const invalidRows=await persisted(invalid);noPublication(invalidRows);assert.equal(invalidRows.cost_state,'settled');

 const interrupted=await open();
 // Inject a worker error after the actual last scoped task UPDATE, but
 // before COMMIT. No schema or record is altered to manufacture evidence.
 const patched=new Map<import('pg').PoolClient,import('pg').PoolClient['query']>();
 let faults=0;
 const inject=(db:import('pg').PoolClient)=>{
  if(patched.has(db))return;
  const query=db.query;patched.set(db,query);
  db.query=((text:unknown,...rest:unknown[])=>{
   const returned=Reflect.apply(query,db,[text,...rest]);
   return typeof text==='string'&&text.includes("SET state='completed',reply=$3,execution_token=NULL,execution_until=NULL")&&
    Array.isArray(rest[0])&&rest[0][1]===interrupted.id?Promise.resolve(returned).then(r=>{
     assert.equal(r.rowCount,1);faults++;throw new Error('D48_TEST_ABORT_C10');
    }):returned;
  }) as typeof query;
 };
 pg.finance.on('acquire',inject);
 try{await assert.rejects(execute(interrupted),/D48_TEST_ABORT_C10/u);}
 finally{pg.finance.removeListener('acquire',inject);for(const [db,query] of patched)db.query=query;}
 assert.equal(faults,1);
 const rolled=await persisted(interrupted);noPublication(rolled);assert.equal(rolled.cost_state,'settled');assert.equal(rolled.commercial_state,'received');

 const unknown=await open();
 await assert.rejects(execute(unknown,{deliveryUnknown:true}),diagnostic('ASSISTANT_DELIVERY_UNKNOWN'));
 const held=await persisted(unknown);noPublication(held);assert.equal(held.cost_state,'unknown');assert.equal(held.receipt.calls[0].state,'unknown');
 await assert.rejects(execute(unknown,{replayOnly:true}),diagnostic('ASSISTANT_DELIVERY_UNKNOWN'));
 await assert.rejects(execute(unknown),diagnostic('ASSISTANT_DELIVERY_UNKNOWN'));
 assert.deepEqual(await persisted(unknown),held);
 assert.equal(dispatches,5);assert.equal(outbound,0);
});
