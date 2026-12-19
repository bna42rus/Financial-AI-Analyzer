import { strict as assert } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import test from 'node:test';
import { createTestAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { createRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import type { RecognitionHttpStageObservation } from '../src/analyzer-recognition-engine.ts';
import {boundAmountOutsideDomain} from '../src/analyzer-recognition-execute.ts';
import { hashPassword, token } from '../src/crypto.ts';
import { financeView, prepareFinance } from '../src/finance.ts';
import { createServer } from '../src/server.ts';
import { postgresFixture } from './postgres.ts';
import { beginLocalRecognitionHttpObservation } from './recognition-independent-http-evidence.ts';

// Loopback-only disposable PG18, test actor and an instrumented local route.
// A calculator-only compound request needs no statement or transaction fixture.
test('HTTP executes a frozen typed three-section opening through two verified monetary links; malformed and historical sources fail closed',async()=>{
 const pg=await postgresFixture(),actor='section-chain',email=actor+'@example.test',password='Section receipt synthetic password 91!';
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
  const file=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url));
  assert.equal(createHash('sha256').update(file).digest('hex'),'2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb');
  const scenario=parseAcceptanceFixture(file.toString()).scenarios.find(s=>s.id==='typed-dependent-graph')!;
  const text=scenario.turns[0]!.text, initial={...await open(),id:randomUUID(),text};
  const observe=await beginLocalRecognitionHttpObservation(owner,actor,initial);
  const first=await call('/finance/analyzer-task',initial);assert.equal(first.statusCode,200,first.body);
  const reply=first.json();assert.equal(reply.result.status,'ok',first.body);assert.equal(reply.result.understandingCalls,0);
  assert.equal(reply.answer.report.sections.length,3);assert.equal(reply.answer.proposal,undefined);
  assert.deepEqual(reply.answer.report.sections.map((s:{calculation:{kind:string}})=>s.calculation.kind),['deposit','savings_schedule','percentage']);
  assert.equal(reply.answer.report.sections[1].calculation.input.initialRubles,'100000');
  assert.equal(reply.answer.report.sections[2].calculation.input.baseRubles,'102000');
  assert.equal(reply.answer.report.sections[2].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'1020000');
  const actual=await observe(first,stages.get(initial.id));assert.equal(actual.financialAfterHash,actual.financialBeforeHash);
  assert.deepEqual(actual.evidence.execution?.metrics,{invocations:3,materializations:2});
  assert.deepEqual(actual.evidence.plan?.bindings.map(b=>[b.producer,b.output,b.consumer,b.path]),[
    ['t1','deposit.ending','t2',['inputs','savings.initialCapital']],['t2','savings_schedule.ending','t3',['inputs','scenario.base']]]);
  assert.equal(actual.evidence.stageJournal.localRouteTrace?.dispatches,0);
  const replay=await call('/finance/analyzer-task',initial);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
  for(const [request,chat] of [[text.replace('раздела 1','раздела 3'),await open()],
   [text.replace('(итог накоплений)','(итог вклада)'),await open()],
   [text.slice(text.indexOf('Процент от суммы')),initial]] as const){
   const r=await call('/finance/analyzer-task',{...chat,id:randomUUID(),text:request});assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().result.planDigest,null,request);assert.equal(r.json().result.understandingCalls,0);
  }
  // A correct amount that exceeds the next calculator's input cap doesn't
  // invalidate the valid producer or a sibling with a different source.
  const raw={...await open(),id:randomUUID(),text:text.replace('100000 рублей','10000000000000 рублей')};
  const guarded=await call('/finance/analyzer-task',raw);assert.equal(guarded.statusCode,409);
  assert.equal(guarded.json().code,'ANALYZER_SOURCE_TEXT_UNAVAILABLE','unbroken number still triggers the existing requisites guard');
  const limitInput={...raw,id:randomUUID(),
   text:text.replace('100000 рублей','10000 миллиардов рублей')+' Процент от суммы: сумма из раздела 1 (итог вклада), процент 2%.'};
  const observeLimit=await beginLocalRecognitionHttpObservation(owner,actor,limitInput);
  const limit=await call('/finance/analyzer-task',limitInput);assert.equal(limit.statusCode,200,limit.body);
  const independent=limit.json();assert.equal(independent.result.status,'partial',limit.body);
  assert.equal(independent.result.understandingCalls,0);assert.equal(independent.answer.proposal,undefined);
  assert.equal(independent.answer.report.sections.length,4);
  const [deposit,savings,percent,sibling]=independent.answer.report.sections;
  assert.equal(deposit.calculation.endingMinor,'1000000000000000');
  assert.equal(savings.calculation.metrics.find((m:{label:string})=>m.label==='Итог накоплений')?.value,'1000000000200000');
  assert.equal(percent.calculation,undefined);
  assert.match(percent.error.text,/превышает допустимый предел/u);
  assert.equal(sibling.calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'20000000000000');
  const actualLimit=await observeLimit(limit,stages.get(limitInput.id));
  assert.equal(actualLimit.financialAfterHash,actualLimit.financialBeforeHash);
  assert.deepEqual(actualLimit.evidence.execution?.metrics,{invocations:3,materializations:2});
  assert.deepEqual(actualLimit.evidence.execution?.nodeStates,[['t1','ok'],['t2','ok'],['t3',boundAmountOutsideDomain],['t4','ok']]);
  assert.equal(actualLimit.evidence.stageJournal.localRouteTrace?.dispatches,0);
  const boundary=await call('/finance/analyzer-task',{...await open(),id:randomUUID(),text:limitInput.text.replace('2000 рублей','0 рублей')});
  assert.equal(boundary.statusCode,200,boundary.body);
  const boundaryResult=boundary.json();assert.equal(boundaryResult.result.status,'ok');assert.equal(boundaryResult.result.understandingCalls,0);
  assert.equal(boundaryResult.answer.report.sections[2].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'100000000000000');
  assert.equal(calls,0);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[actor])).rows[0].n,0);
 }finally{await server?.close();await pg.close();}
});
