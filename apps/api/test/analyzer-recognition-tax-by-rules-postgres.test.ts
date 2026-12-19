import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID} from 'node:crypto';
import test from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView,prepareFinance} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';

// This is an empty authorized synthetic workspace and a local-only provider
// stub. No applicable law, fee, real taxpayer/status or factual dataset.
test('HTTP executes hypothetical tax bands with authenticated input, rounds per user choice, and refuses omitted or legal-rule inputs',async()=>{
 const pg=await postgresFixture(),actor='tax-by-rules-http',email=actor+'@example.test',password='Tax bands synthetic password 215!';
 const origin='https://app.example.test',stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 let server:Awaited<ReturnType<typeof createServer>>|undefined,calls=0;
 try{
  const {owner}=pg;
  await owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic user',$2,true,now(),now())",[actor,email]);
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
   {projectId:'test/hypothetical-tax-rules',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'});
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
  const open=async(text:string)=>{const r=await call('/finance/analyzer-chat',{id:randomUUID(),create:true});assert.equal(r.statusCode,200,r.body);
   return {id:randomUUID(),chatId:r.json().id as string,chatEpoch:r.json().chatEpoch as string,generation,globalRevision:0,text};};
  const text='Налог по заданным правилам: доход 1000 рублей, необлагаемая сумма 100 рублей, ступени до 500 рублей 10% / остальное 20%, округление до копеек.';
  const positives=[
   [text,'13000','kopeck'],
   [text.replace('доход 1000 рублей','доход до вычета 1000 рублей'),'13000','kopeck'],
   [text.replace('остальное 20%','сверх последнего порога 20%'),'13000','kopeck'],
   ['Рассчитай налог по заданным ставкам: шкала налога: остаток базы — 10%; округление до рубля; доход до вычета 105,05 ₽; налоговое освобождение 0 ₽',
    '1100','ruble'],
  ] as const;
  let previous:Awaited<ReturnType<typeof open>>|undefined;
  for(const [text,expected,rounding] of positives){
   const b=await open(text);previous=b;
   const observe=await beginLocalRecognitionHttpObservation(owner,actor,b);
   const response=await call('/finance/analyzer-task',b);assert.equal(response.statusCode,200,response.body);
   const {result,answer}=response.json();
   assert.equal(result.status,'ok');assert.equal(result.understandingCalls,0);assert.equal(answer.mode,'deterministic');
   assert.equal(answer.calculation.kind,'tax_by_rules');assert.equal(answer.calculation.input.rounding,rounding);
   assert.equal(answer.calculation.metrics.find((m:{metricId?:string})=>m.metricId==='tax')?.value,expected);
   assert.match(answer.text,/Применимость.*не подтверждается/u);
   for(const field of ['proposal','widget','report','result'])assert.equal(answer[field],undefined);
   const actual=await observe(response,stages.get(b.id));
   assert.equal(actual.financialAfterHash,actual.financialBeforeHash);
   assert.equal(actual.evidence.stageJournal.localRouteTrace?.dispatches,0);
   assert.deepEqual(actual.evidence.execution?.metrics,{invocations:1,materializations:0});
   assert.deepEqual(actual.evidence.plan?.plan.outputs,[{ref:'calculator',output:'result.display'}]);
   assert.deepEqual(actual.evidence.plan?.bindings,[]);
   const replay=await call('/finance/analyzer-task',b);assert.equal(replay.statusCode,200,replay.body);
   assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,answer);
  }
  for(const [question,chat] of [[text.replace(' / остальное 20%',''),null],
   [text.replace('до 500 рублей 10% / остальное 20%','сверх последнего порога 20%'),null],
   [text.replace(', округление до копеек',''),null],
   [text.replace('доход 1000 рублей','налогооблагаемый доход 1000 рублей'),null],
   [text.replace('доход 1000 рублей','доход для налога 1000 рублей'),null],
   [text.replace('доход 1000 рублей','налоговая база 1000 рублей'),null],
   ['Посчитай НДФЛ за 2025 по действующему закону.',null],
   ['Теперь округли до копеек.',previous]] as const){
   const b=chat?{...chat,id:randomUUID(),text:question}:await open(question);
   const response=await call('/finance/analyzer-task',b);assert.equal(response.statusCode,200,response.body);
   assert.equal(response.json().result.planDigest,null,question);
   assert.equal(response.json().answer.calculation,undefined);
   assert.equal(response.json().result.understandingCalls,0);
  }
  assert.equal(calls,0);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[actor])).rows[0].n,0);
 }finally{await server?.close();await pg.close();}
});
