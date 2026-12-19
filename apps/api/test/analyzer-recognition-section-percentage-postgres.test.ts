import { strict as assert } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { createTestAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { createRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import type { RecognitionHttpStageObservation } from '../src/analyzer-recognition-engine.ts';
import { hashPassword, token } from '../src/crypto.ts';
import { financeView, prepareFinance } from '../src/finance.ts';
import { createServer } from '../src/server.ts';
import { postgresFixture } from './postgres.ts';
import { beginLocalRecognitionHttpObservation } from './recognition-independent-http-evidence.ts';

// Loopback-only disposable PG18, test actor and an instrumented local route.
// A calculator-only compound request needs no statement or transaction fixture.
test('HTTP executes exactly one indexed current-turn amount edge, refuses other sections, and does not inherit it on follow-up',async()=>{
 const pg=await postgresFixture(),actor='section-proof',email=actor+'@example.test',password='Section receipt synthetic password 91!';
 const origin='https://app.example.test', stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 let server:Awaited<ReturnType<typeof createServer>>|undefined,calls=0;
 try{
  const {owner}=pg;
  await owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic section user',$2,true,now(),now())",[actor,email]);
  await owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[actor]);
  await owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[actor+'-account',actor,await hashPassword(password)]);
  await owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":1000}')`,[actor]);
  await owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',1000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[actor]);
  const db=await pg.finance.connect();let generation:string;
  try{
   await db.query('BEGIN');await prepareFinance(db,actor);generation=(await financeView(db,actor)).generation;
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  const provider=createTestAssistantProvider(pg.finance,async()=>{calls++;throw Error('forbidden provider');},
   {projectId:'test/section-reference',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'});
  server=await createServer({profile:'finance',pool:pg.finance,baseURL:'https://api.example.test',origin,authSecret:token(),wrappingKey:randomBytes(32),
   environment:'test',assistantProvider:provider,analyzerNextEmails:[email]},createRecognitionHttpTestRuntime(undefined,undefined,rows=>{
    if(rows.length)stages.set(rows[0]!.requestId,rows);
   }));
  let cookie='';
  const call=(url:string,payload:Record<string,unknown>)=>server!.fastify.inject({method:'POST',url,remoteAddress:'192.0.2.121',payload,
   headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})}});
  const login=await call('/auth/sign-in/email',{email,password});assert.equal(login.statusCode,200,login.body);
  cookie=login.cookies.map(c=>c.name+'='+c.value).join('; ');
  const profile=await call('/finance/assistant-profile',{timezone:'Europe/Moscow'});assert.equal(profile.statusCode,200,profile.body);
  const open=async()=>{const r=await call('/finance/analyzer-chat',{id:randomUUID(),create:true});assert.equal(r.statusCode,200,r.body);
   return {chatId:r.json().id as string,chatEpoch:r.json().chatEpoch as string,generation,globalRevision:0};};
  const source='Рассчитай вклад: сумма вклада: 10000 рублей; ставка вклада: 12 процентов годовых; срок вклада: 12 месяцев; капитализация: без капитализации';
  const suffix='Процент от суммы: сумма из раздела 1 (начисленные проценты), процент 2,5%';
  const initial={...await open(),id:randomUUID(),text:source+'. '+suffix};
  const observe=await beginLocalRecognitionHttpObservation(owner,actor,initial);
  const first=await call('/finance/analyzer-task',initial);assert.equal(first.statusCode,200,first.body);
  const reply=first.json();assert.equal(reply.result.status,'ok');assert.equal(reply.result.understandingCalls,0);
  assert.equal(reply.answer.report.sections.length,2);
  assert.equal(reply.answer.report.sections[1].calculation.input.baseRubles,'1200');
  assert.equal(reply.answer.report.sections[1].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'3000');
  const actual=await observe(first,stages.get(initial.id));assert.equal(actual.financialAfterHash,actual.financialBeforeHash);
  assert.deepEqual(actual.evidence.execution?.metrics,{invocations:2,materializations:1});
  assert.deepEqual(actual.evidence.semantic?.semantic.tasks[1]?.parameters,{'scenario.base':{ref:'t1',output:'deposit.interest'},'scenario.percent':'2.5'});
  assert.equal(actual.evidence.plan?.bindings.length,1);assert.equal(actual.evidence.stageJournal.localRouteTrace?.dispatches,0);
  const replay=await call('/finance/analyzer-task',initial);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
  for(const [text,chat] of [[suffix,initial], [source+'; '+suffix.replace('раздела 1','раздела 2'),await open()],
   [source+'; '+suffix.replace('начисленные проценты','общая сумма выплат'),await open()]] as const){
   const r=await call('/finance/analyzer-task',{...chat,id:randomUUID(),text});assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().result.planDigest,null,text);assert.equal(r.json().result.understandingCalls,0);
  }
  assert.equal(calls,0);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[actor])).rows[0].n,0);
 }finally{await server?.close();await pg.close();}
});
