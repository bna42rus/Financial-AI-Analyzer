import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {test} from 'node:test';
import type {PoolClient} from 'pg';
import {hashPassword} from '../src/crypto.ts';
import {prepareFinance} from '../src/finance.ts';
import {seedAnalyzerCreditLedger} from '../src/analyzer-standard-ledger.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {issueRecognitionDeterministicRuntime,issueSyntheticRecognitionCandidateRuntime,recognitionSyntheticCandidateVersion,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {inspectSyntheticCandidateArtifact,readSyntheticCandidateSettings} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {inspectSyntheticCreditDataset,syntheticCreditDatasetId} from '../src/analyzer-recognition-synthetic-credit-dataset.ts';
import {postgresFixture} from './postgres.ts';

test('closed synthetic descriptor rejects expiry, staging-shaped options, user shapes and nonlocal database',()=>{
 const raw={version:recognitionSyntheticCandidateVersion,policy:'synthetic_empty_workspace_only',modelPolicy:'disabled',
  artifact:{revision:'c'.repeat(40),tree:'b'.repeat(40),sourceSha256:'a'.repeat(64)},database:{name:'finance_security_test_0123456789abcdef',port:56557},
  owner:{id:'synthetic-recognition-candidate-'+randomUUID(),generation:randomUUID(),dataRevision:'0',accessRevision:'0'},permitId:randomUUID(),validUntilMs:1000};
 const clean=readSyntheticCandidateSettings(raw,100);assert.deepEqual(clean,raw);assert.notEqual(clean,raw);
 assert.ok(Object.isFrozen(clean)&&Object.isFrozen(clean.owner));
 for(const value of [undefined,{...raw,approved:true},{...raw,environment:'staging'},{...raw,modelPolicy:'fake-provider'},
  {...raw,database:{...raw.database,port:5411}},{...raw,database:{...raw.database,name:'staging'}},
  {...raw,owner:{...raw.owner,id:'ordinary-user'}},{...raw,validUntilMs:100},
  {...raw,artifact:{...raw.artifact,sourceSha256:'wrong'}},Object.create(raw),Object.defineProperty({...raw},'owner',{get(){throw Error('must not run');}})])
   assert.throws(()=>readSyntheticCandidateSettings(value,100),/ANALYZER_SYNTHETIC_CANDIDATE_DENIED/u);
});

test('synthetic candidate binds ordinary TCP/C10 to the pinned owner, artifact, exact database and live publication namespace',async t=>{
 const pg=await postgresFixture();t.after(()=>pg.close());
 const origin='http://127.0.0.1:3100',password='synthetic-rehearsal-customer-pass-1';
 const cfg:Config={profile:'finance',pool:pg.finance,environment:'test',baseURL:origin,origin,wrappingKey:randomBytes(32),authSecret:randomBytes(32).toString('hex')};
 function closable(app:Awaited<ReturnType<typeof createServer>>){t.after(()=>app.close());return app;}
 async function serve(app:Awaited<ReturnType<typeof createServer>>){
  await app.fastify.listen({host:'127.0.0.1',port:0});
  const addr=app.fastify.server.address();assert.ok(addr&&typeof addr==='object'&&addr.address==='127.0.0.1');
  return async (path:string,body:object,cookie?:string,headers:Record<string,string>={})=>{
   const response=await fetch('http://127.0.0.1:'+addr.port+path,{method:'POST',signal:AbortSignal.timeout(15000),redirect:'manual',
    headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{}),...headers},body:JSON.stringify(body)});
   return {status:response.status,body:await response.json(),cookies:response.headers.getSetCookie().map(s=>s.split(';',1)[0]).join('; ')};
  };
 }
 const normal=closable(await createServer(cfg)),direct=await serve(normal);
 const owner='synthetic-recognition-candidate-'+randomUUID(),outsider='synthetic-recognition-candidate-'+randomUUID();
 async function principal(id:string){
  const email=id+'@example.test';
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic candidate',$2,true,now(),now())",[id,email]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
  await pg.owner.query(`INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at)
    VALUES($1,$2,'{}','Paid','{"source":"override","limit":25}','Synthetic fixture','synthetic-test','active',$3,clock_timestamp())`,[id+'-grant',email,id]);
  const db=await pg.finance.connect();try{
   await db.query('BEGIN');await prepareFinance(db,id);
   await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[id]);
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  const signIn=await direct('/auth/sign-in/email',{email,password});assert.equal(signIn.status,200,JSON.stringify(signIn.body));assert.ok(signIn.cookies);
  return signIn.cookies;
 }
 const cookie=await principal(owner),other=await principal(outsider);
 const row=(await pg.owner.query(`SELECT w.generation,w.revision::text AS "dataRevision",s.epoch::text AS "accessRevision",
   current_database() AS database,inet_server_port() AS port FROM finance.workspace w JOIN identity.security_state s USING(user_id) WHERE w.user_id=$1`,[owner])).rows[0];
 const artifact=await inspectSyntheticCandidateArtifact(),settings={version:recognitionSyntheticCandidateVersion,policy:'synthetic_empty_workspace_only',modelPolicy:'disabled',
  artifact,database:{name:row.database,port:row.port},owner:{id:owner,generation:row.generation,dataRevision:row.dataRevision,accessRevision:row.accessRevision},
  permitId:randomUUID(),validUntilMs:Date.now()+120000};
 await assert.rejects(issueSyntheticRecognitionCandidateRuntime({...cfg,environment:'staging'},settings),/SYNTHETIC_CANDIDATE_DENIED/u);
 await assert.rejects(issueSyntheticRecognitionCandidateRuntime({...cfg,analyzerNextAll:true},settings),/DETERMINISTIC_CONFIGURATION_DENIED/u);
 await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,{...settings,artifact:{...artifact,sourceSha256:'0'.repeat(64)}}),/CANDIDATE_ARTIFACT_DENIED/u);
 const wrongPort=row.port===56557?56558:56557;
 await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,{...settings,database:{...settings.database,port:wrongPort}}),/CANDIDATE_OWNER_DENIED/u);
 await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,{...settings,database:{...settings.database,name:row.database.slice(0,-1)+(row.database.endsWith('a')?'b':'a')}}),/DETERMINISTIC_DATABASE_DENIED/u);
 const runtime=await issueSyntheticRecognitionCandidateRuntime(cfg,settings);t.after(()=>retireRecognitionDeterministicRuntime(runtime));
 await assert.rejects(createServer(cfg,undefined,{...runtime}),/DETERMINISTIC_CONFIGURATION_DENIED/u);
 await assert.rejects(createServer({...cfg,pool:pg.control},undefined,runtime),/DETERMINISTIC_CONFIGURATION_DENIED/u);
 await assert.rejects(createServer({...cfg,environment:'development'},undefined,runtime),/DETERMINISTIC_CONFIGURATION_DENIED/u);
 const current=await serve(closable(await createServer(cfg,undefined,runtime)));
 const makeChat=async(send=direct)=>{
  const r=await send('/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);assert.equal(r.status,200,JSON.stringify(r.body));
  return {id:randomUUID(),chatId:r.body.id,chatEpoch:r.body.chatEpoch,generation:row.generation,globalRevision:0,text:'Посчитай 25% от 10000 рублей.'};
 };
 const input=await makeChat(current),task='/finance/analyzer-task',state='/finance/analyzer-state',fake={'x-cashneuro-acceptance-run':randomUUID()};
 assert.equal((await direct(task,input,cookie,fake)).status,503);
 assert.equal((await current(task,input,other)).status,403);
 assert.equal((await current(state,{chatId:input.chatId},other)).status,403);
 assert.equal((await current(task,input,cookie,fake)).status,403);
 assert.equal((await current(task,{...input,synthetic:true},cookie)).status,400);
 assert.equal((await current('/finance/analyzer-query',{},cookie)).status,503);
 const first=await current(task,input,cookie);assert.equal(first.status,200,JSON.stringify(first.body));
 assert.equal(first.body.result.status,'ok');assert.equal(first.body.result.understandingCalls,0);
 assert.equal(first.body.answer.calculation.metrics[1].value,'250000');assert.doesNotMatch(JSON.stringify(first.body),/candidateNamespace/u);
 const proof=(await pg.owner.query(`SELECT q.request->'binding' AS binding,r.receipt FROM finance.analyzer_task_request q JOIN finance.assistant_run r
  ON (r.user_id,r.request_id)=(q.user_id,q.id) WHERE q.user_id=$1 AND q.id=$2`,[owner,input.id])).rows[0];
 assert.equal(proof.binding.deterministicRecognition,recognitionSyntheticCandidateVersion);assert.match(proof.binding.candidateNamespace,/^[a-f0-9]{64}$/u);
 assert.match(proof.receipt.conversation.publication.mac,/^[a-f0-9]{64}$/u);assert.deepEqual(proof.receipt.calls,[]);
 const read=async(send:typeof current,target=input)=>{
  const r=await send(state,{chatId:target.chatId},cookie);assert.equal(r.status,200,JSON.stringify(r.body));
  return r.body.chats.find((c:{id:string})=>c.id===target.chatId)?.messages.find((m:{id:string})=>m.id===target.id);
 };
 const replay=await current(task,input,cookie);assert.equal(replay.status,200,JSON.stringify(replay.body));assert.equal(replay.body.result.replayed,true);
 assert.deepEqual((await read(current))?.answer.calculation,first.body.answer.calculation);
 assert.equal((await read(direct))?.answer.calculation,undefined);
 // A separate real session gets the authorized projection while live;
 // normal sign-out of that session must disclose no stored financial reply.
 const another=await direct('/auth/sign-in/email',{email:owner+'@example.test',password});
 assert.equal(another.status,200,JSON.stringify(another.body));assert.ok(another.cookies);assert.notEqual(another.cookies,cookie);
 const live=await current(state,{chatId:input.chatId},another.cookies);
 assert.equal(live.status,200,JSON.stringify(live.body));
 assert.deepEqual(live.body.chats.find((c:{id:string})=>c.id===input.chatId)?.messages.find((m:{id:string})=>m.id===input.id)?.answer.calculation,first.body.answer.calculation);
 const ended=await direct('/auth/sign-out',{},another.cookies);assert.equal(ended.status,200,JSON.stringify(ended.body));
 const afterSignOut=await current(state,{chatId:input.chatId},another.cookies);
 assert.equal(afterSignOut.status,401,JSON.stringify(afterSignOut.body));assert.deepEqual(afterSignOut.body,{code:'AUTH_REQUIRED'});
 assert.deepEqual((await read(current))?.answer.calculation,first.body.answer.calculation);

 // No application test callback. Wait at a disposable PG insertion latch,
 // then revoke the in-process authority after staging has already entered C10.
 const late=await makeChat(current);const locker=await pg.owner.connect();let locked=false;
 const lock=async(db:PoolClient)=>{await db.query('SELECT pg_advisory_lock(75112947)');locked=true;};
 try{
  await lock(locker);
  await pg.owner.query(`CREATE FUNCTION finance.synthetic_candidate_publication_wait() RETURNS trigger LANGUAGE plpgsql
   AS $$ BEGIN IF NEW.id='${late.id}'::uuid THEN PERFORM pg_advisory_xact_lock(75112947); END IF; RETURN NEW; END $$;
   CREATE TRIGGER synthetic_candidate_publication_wait BEFORE INSERT ON finance.analyzer_message FOR EACH ROW
   EXECUTE FUNCTION finance.synthetic_candidate_publication_wait()`);
  const pending=current(task,late,cookie);
  let waiting=false;
  try{
   for(let i=0;i<100&&!waiting;i++){
    waiting=(await pg.owner.query("SELECT 1 FROM pg_locks WHERE locktype='advisory' AND classid=0 AND objid=75112947 AND NOT granted")).rowCount===1;
    if(!waiting)await delay(20);
   }
   assert.ok(waiting,'candidate reached the C10 message write');
   retireRecognitionDeterministicRuntime(runtime);
  }finally{await locker.query('SELECT pg_advisory_unlock(75112947)');locked=false;}
  const denied=await pending;assert.ok([409,503].includes(denied.status),JSON.stringify(denied.body));
 }finally{if(locked)await locker.query('SELECT pg_advisory_unlock(75112947)');locker.release();}
 assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner,late.id])).rowCount,0);
 assert.equal((await current(task,input,cookie)).status,503);assert.equal((await current(state,{chatId:input.chatId},cookie)).status,503);

 await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,settings),/CANDIDATE_PERMIT_USED/u);
 const replacement=await issueSyntheticRecognitionCandidateRuntime(cfg,{...settings,permitId:randomUUID()});t.after(()=>retireRecognitionDeterministicRuntime(replacement));
 const replaced=await serve(closable(await createServer(cfg,undefined,replacement)));
 assert.equal((await replaced(task,input,cookie)).status,409);
 assert.equal((await read(replaced))?.answer.calculation,undefined);
 const unscoped=await issueRecognitionDeterministicRuntime(pg.finance,row.database);t.after(()=>retireRecognitionDeterministicRuntime(unscoped));
 const local=await serve(closable(await createServer(cfg,undefined,unscoped)));
 assert.equal((await local(task,input,cookie)).status,409);
 assert.equal((await read(local))?.answer.calculation,undefined);
 const fresh=await makeChat(replaced);assert.equal((await replaced(task,fresh,cookie)).status,200);
 await pg.owner.query('UPDATE finance.workspace SET revision=revision+1 WHERE user_id=$1',[owner]);
 assert.equal((await replaced(task,fresh,cookie)).status,403);assert.equal((await replaced(state,{chatId:fresh.chatId},cookie)).status,403);
 for(const table of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
  assert.equal((await pg.owner.query('SELECT 1 FROM '+table+' WHERE user_id=$1',[owner])).rowCount,0);

 await t.test('approved S-C dataset uses only its two current source observations, never statement coverage',async()=>{
  const within=async<T>(run:(db:PoolClient)=>Promise<T>)=>{
   const db=await pg.finance.connect();try{
    await db.query('BEGIN');await prepareFinance(db,outsider);
    const result=await run(db);await db.query('COMMIT');return result;
   }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
  };
  const captured=await within(async db=>{
   const ids=await seedAnalyzerCreditLedger(db,outsider);
   const found=await db.query<{accountId:string;transactionId:string;observationId:string;components:{principal:string;interest:string;fee:string}}>(`SELECT a.id AS "accountId",t.id AS "transactionId",o.id AS "observationId",
    (SELECT jsonb_object_agg(c.type,c.id) FROM finance.component c WHERE c.user_id=t.user_id AND c.transaction_id=t.id) AS components
    FROM finance.transaction t JOIN finance.source_observation o ON (o.user_id,o.id)=(t.user_id,t.source_observation_id)
    JOIN finance.account a ON (a.user_id,a.id)=(o.user_id,o.account_id)
    WHERE t.user_id=$1 AND t.id IN ($2::uuid,$3::uuid) ORDER BY a.bank_id DESC`,
    [outsider,ids.get(1),ids.get(2)]);
   assert.equal(found.rowCount,2);
   const identities=found.rows,digest=await inspectSyntheticCreditDataset(db,outsider,identities);
   assert.match(digest??'',/^[a-f0-9]{64}$/u);
   return {id:syntheticCreditDatasetId,identities,snapshotSha256:digest};
  });
  const basis=(await pg.owner.query(`SELECT w.generation,w.revision::text AS "dataRevision",s.epoch::text AS "accessRevision"
    FROM finance.workspace w JOIN identity.security_state s USING(user_id) WHERE w.user_id=$1`,[outsider])).rows[0];
  const pinned={...settings,policy:'synthetic_approved_s_c_credit_only',permitId:randomUUID(),validUntilMs:Date.now()+120000,
   owner:{id:outsider,...basis},dataset:captured};
  const {dataset:_,...notPinned}=pinned;
  await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,notPinned),/SYNTHETIC_CANDIDATE_DENIED/u);
  await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,{...notPinned,policy:'synthetic_empty_workspace_only'}),/CANDIDATE_OWNER_DENIED/u);
  await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,{...pinned,dataset:{...captured,snapshotSha256:'0'.repeat(64)}}),/CANDIDATE_OWNER_DENIED/u);
  await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,{...pinned,owner:{...pinned.owner,dataRevision:'0'}}),/CANDIDATE_OWNER_DENIED/u);
  const [a,b]=captured.identities;assert.ok(a&&b);
  await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,{...pinned,dataset:{...captured,identities:[
   {...a,observationId:b.observationId},{...b,observationId:a.observationId}]}}),/CANDIDATE_OWNER_DENIED/u);
  await assert.rejects(issueSyntheticRecognitionCandidateRuntime(cfg,{...pinned,dataset:{...captured,identities:[a,a]}}),/CREDIT_DATASET_DENIED/u);
  const authority=await issueSyntheticRecognitionCandidateRuntime(cfg,pinned);t.after(()=>retireRecognitionDeterministicRuntime(authority));
  const run=await serve(closable(await createServer(cfg,undefined,authority)));
  const created=await run('/finance/analyzer-chat',{id:randomUUID(),create:true},other);assert.equal(created.status,200,JSON.stringify(created.body));
  const input={id:randomUUID(),chatId:created.body.id,chatEpoch:created.body.chatEpoch,generation:basis.generation,globalRevision:0,text:'Покажи выплаты по кредиту за октябрь 2026'};
  assert.equal((await run(task,input,cookie)).status,403);
  const result=await run(task,input,other);assert.equal(result.status,200,JSON.stringify(result.body));
  assert.equal(result.body.result.status,'partial');assert.equal(result.body.result.understandingCalls,0);
  assert.equal(result.body.answer.query.metric,'loan_payments');assert.equal(result.body.answer.analysis.value,'4000000');
  assert.equal(result.body.answer.analysis.count,2);assert.doesNotMatch(JSON.stringify(result.body),/snapshotSha256|candidateNamespace/u);
  const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[outsider,input.id])).rows.map(r=>r.id);
  assert.deepEqual(deps,[a.transactionId,b.transactionId].sort());
  assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[outsider,input.id])).rowCount,0);
  const replay=await run(task,input,other);assert.equal(replay.status,200,JSON.stringify(replay.body));assert.equal(replay.body.result.replayed,true);
  const load=await run(state,{chatId:input.chatId},other);assert.equal(load.status,200,JSON.stringify(load.body));
  assert.equal(load.body.chats.find((c:{id:string})=>c.id===input.chatId).messages.find((m:{id:string})=>m.id===input.id).answer.analysis.value,'4000000');
  const noRows=await run(task,{...input,id:randomUUID(),text:'Покажи выплаты по кредиту за ноябрь 2026'},other);
  assert.equal(noRows.status,200,JSON.stringify(noRows.body));assert.equal(noRows.body.result.status,'unavailable');
  assert.equal(noRows.body.answer.analysis,undefined);

  // Disposable operator fault: same rows/amounts/IDs and unchanged workspace
  // revision, but one different immutable source fact. Do not rely on counts.
  assert.equal((await pg.owner.query("UPDATE finance.source_observation SET observed_at=observed_at+interval '1 second' WHERE user_id=$1 AND id=$2",
    [outsider,a.observationId])).rowCount,1);
  assert.equal((await pg.owner.query('SELECT revision::text FROM finance.workspace WHERE user_id=$1',[outsider])).rows[0].revision,basis.dataRevision);
  const shifted=await within(db=>inspectSyntheticCreditDataset(db,outsider,captured.identities));
  assert.match(shifted??'',/^[a-f0-9]{64}$/u);assert.notEqual(shifted,captured.snapshotSha256);
  assert.equal((await run(task,input,other)).status,403);assert.equal((await run(state,{chatId:input.chatId},other)).status,403);
  const attempted={...input,id:randomUUID()};assert.equal((await run(task,attempted,other)).status,403);
  assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[outsider,attempted.id])).rowCount,0);
  for(const name of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
   assert.equal((await pg.owner.query('SELECT 1 FROM '+name+' WHERE user_id=$1',[outsider])).rowCount,0);
 });
});
