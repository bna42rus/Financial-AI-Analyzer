import {strict as assert} from 'node:assert';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';

// Uses the existing real Recognition HTTP route and disposable PostgreSQL.
// No model fallback or new runtime configuration is needed.
test('authorized insurance semantics publish the explicit RUB hypothetical calculation and withhold the original unitless one',async()=>{
 const pg=await postgresFixture(),actor='insurance-scenario-'+randomUUID(),email=actor+'@example.test';
 const password='Synthetic insurance scenario 7 Aa!',origin='https://app.example.test';
 let app:Awaited<ReturnType<typeof createServer>>|undefined,calls=0;
 try{
  const owner=pg.owner;
  await owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic insurance user',$2,true,now(),now())",[actor,email]);
  await owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[actor+'-login',actor,await hashPassword(password)]);
  await owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[actor]);
  await owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"limit":1000,"source":"override"}')`,[actor]);
  await owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',1000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[actor]);
  const db=await pg.finance.connect();let workspace:Awaited<ReturnType<typeof financeView>>;
  try{
   await db.query('BEGIN');await prepareFinance(db,actor);await financeProfile(db,actor,{timezone:'Europe/Moscow',followsDevice:false});
   workspace=await financeView(db,actor);await db.query('COMMIT');
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
  const config={profile:'finance' as const,pool:pg.finance,baseURL:'https://api.example.test',origin,authSecret:token(),wrappingKey:randomBytes(32),
   environment:'test' as const,analyzerNextEmails:[email],assistantProvider:createTestAssistantProvider(pg.finance,async()=>{
    calls++;throw Error('FORBIDDEN_TEST_PROVIDER_CALL');
   },{projectId:'test/insurance-scenario-http',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'},[email])};
  app=await createServer(config,createRecognitionHttpTestRuntime());
  let cookie='';
  const call=(url:string,payload:Record<string,unknown>,using=cookie)=>app!.fastify.inject({method:'POST',url,remoteAddress:'192.0.2.151',
   headers:{origin,'content-type':'application/json',...(using?{cookie:using}:{})},payload});
  const auth=await call('/auth/sign-in/email',{email,password});
  assert.equal(auth.statusCode,200);cookie=auth.cookies.map(c=>c.name+'='+c.value).join('; ');
  const open=async(text:string)=>{
   const chat=await call('/finance/analyzer-chat',{id:randomUUID(),create:true});
   assert.equal(chat.statusCode,200,chat.body);
   return {id:randomUUID(),chatId:chat.json().id,chatEpoch:chat.json().chatEpoch,generation:workspace.generation,globalRevision:0,text};
  };
  const path='/finance/analyzer-task',fixture=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url));
  assert.equal(createHash('sha256').update(fixture).digest('hex'),'2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb');
  const frozen=parseAcceptanceFixture(fixture.toString('utf8')).scenarios.find(s=>s.id==='insurance-explicit-franchise')?.turns[0];
  assert.ok(frozen);
  const old=await call(path,await open(frozen.text));
  assert.equal(old.statusCode,200,old.body);
  assert.equal(old.json().answer.mode,'unavailable');
  assert.equal(Object.hasOwn(old.json().answer,'calculation'),false);
  assert.deepEqual([old.json().result.planDigest,old.json().result.understandingCalls],[null,0]);
  const text='Страховой сценарий: премия 100 рублей, лимит 1000 рублей, франшиза 100 рублей, вид франшизы безусловная, убыток 500 рублей, событие признано страховым, других исключений нет.';
  const proof=await open(text);
  assert.equal((await call(path,proof,'')).statusCode,401);
  const ready=await call(path,proof);assert.equal(ready.statusCode,200,ready.body);
  const v=ready.json();assert.equal(v.result.status,'ok');assert.equal(v.result.understandingCalls,0);
  assert.match(v.result.planDigest,/^[a-f0-9]{64}$/u);
  assert.match(v.answer.text,/не обещание выплаты страховщиком/u);
  assert.deepEqual(evaluateChecks(v,frozen.checks),[]);
  assert.equal(v.answer.query,undefined);assert.equal(v.answer.proposal,undefined);
  const saved=(await owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[actor,proof.id])).rows[0].receipt;
  assert.deepEqual(saved.calls,[]);assert.deepEqual(saved.result.staged.execution.metrics,{invocations:1,materializations:0});
  assert.equal(saved.result.staged.execution.outputs[0].outputs[0].fact.referenceEligible,false);
  const replay=await call(path,proof);
  assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,v.answer);
  const state=await call('/finance/analyzer-state',{chatId:proof.chatId});
  assert.equal(state.statusCode,200,state.body);
  const m=state.json().chats.find((c:{id:string})=>c.id===proof.chatId)?.messages.find((m:{id:string})=>m.id===proof.id);
  assert.equal(m?.recognitionDisplay.kind,'current_verified');assert.deepEqual(m.answer,v.answer);
  const real=await call(path,await open(text.replace('событие признано страховым','событие не признано страховым')));
  assert.equal(real.statusCode,200,real.body);assert.equal(real.json().answer.mode,'unavailable');
  assert.equal(Object.hasOwn(real.json().answer,'calculation'),false);
  assert.equal(calls,0);
  const n=await owner.query(`SELECT
    (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1) AS usage,
    (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1) AS reservations,
    (SELECT count(*)::int FROM finance.action WHERE user_id=$1) AS actions,
    (SELECT count(*)::int FROM finance.analyzer_dependency WHERE user_id=$1) AS dependencies`,[actor]);
  assert.deepEqual(n.rows[0],{usage:0,reservations:0,actions:0,dependencies:0});
 }finally{await app?.close();await pg.close();}
});
