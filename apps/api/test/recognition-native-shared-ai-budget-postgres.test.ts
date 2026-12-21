/** D51 disposable loopback posture. Both lanes own their real request,
 * reservation and settlement. The test only supplies bona fide synthetic
 * identity/data, sealed prices and in-process model replies, never cost rows. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {test,type TestContext} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import Fastify from 'fastify';
import type {FastifyRequest} from 'fastify';
import type {PoolClient} from 'pg';
import {cloudOssModel} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import {tokenCost,tokenPrice} from '../../../packages/analyzer/src/cost.ts';
import {initialSemantics} from '../../../packages/finance-core/src/model.ts';
import {current,makeAuth} from '../src/auth.ts';
import {createSyntheticSharedBudgetTestAssistantProvider,createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {runSyntheticScopedConceptDispatch} from '../src/analyzer-next-store.ts';
import {withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {createRecognitionNativeScopedDurableGrant,readRecognitionDurableScopedConcept} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import {createSyntheticSharedMonthlyCostGrant} from '../src/analyzer-synthetic-shared-monthly-cost.ts';
import {runClassificationStage} from '../src/classification-store.ts';
import {envelope,hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {HttpError,type Config} from '../src/types.ts';
import {syntheticOperations} from './operations-fixture.ts';
import {postgresFixture} from './postgres.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const origin='http://127.0.0.1:43095',local='127.0.0.1',root='/__test/cashneuro/shared-ai-budget/scoped-concept';
const glossary='Термин: аннуитетный платёж. О чём тут вообще речь?';
const mixed='Покажи сумму расходов за октябрь 2024 года; отдельно: '+glossary;
const exact=JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:glossary}}]});
const prefix='test/scoped-concept/shared-ai-budget/';
type DB=Awaited<ReturnType<typeof postgresFixture>>;
type ClassifierTariff='classifier_65'|'classifier_64'|'classifier_64_plus_atom';
type Lane='assistant'|'classification';
type Hook=(lane:Lane)=>Promise<void>;
type Body=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type Wire=Readonly<{status:number;value:Record<string,unknown>;cookie:string}>;
type CostRow=Readonly<{step:string;request_id:string;state:string;request_state:string;request_usage:string;
 reserved_atoms:string;settled_atoms:string|null;price:unknown;quoted_input_tokens:number;quoted_output_tokens:number;
 reported_input_tokens:number|null;reported_output_tokens:number|null;project_id:string}>;
const obj=(x:unknown)=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
const code=(x:unknown)=>x&&typeof x==='object'&&'code' in x&&typeof x.code==='string'?x.code:null;
const asyncFailure=async()=>{throw Error('UNSCOPED_PROVIDER_MUST_NOT_BE_CALLED');};

async function post(originWithPort:string,path:string,body:object,cookie=''):Promise<Wire>{
 const raw=await fetch(originWithPort+path,{method:'POST',signal:AbortSignal.timeout(20_000),redirect:'error',
  headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 return {status:raw.status,value:obj(await raw.json()),cookie:raw.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};
}

async function setup(t:TestContext,lane:ClassifierTariff,hook:Hook=async()=>{},deliveryUnknown=false){
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),scope=randomUUID().slice(0,8);
 const owner='synthetic-scoped-concept-'+randomUUID(),email=owner+'@example.test',password=token()+'!Aa';
 let stock:Awaited<ReturnType<typeof createServer>>|undefined;
 let http:ReturnType<typeof Fastify>|undefined;
 t.after(async()=>{try{await Promise.all([stock?.close(),http?.close()]);}finally{await pg.close();}});
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic budget',$2,true,now(),now())",[owner,email]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[owner]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[owner+'-auth',owner,await hashPassword(password)]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":10000}')`,[owner]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[owner]);
 const generation=await withinSyntheticCreditActor(pg,owner,async db=>{
  await financeProfile(db,owner,{timezone:'Europe/Moscow',followsDevice:false});
  const w=await financeView(db,owner),account=randomUUID(),merchant='Пятёрочка';
  await acceptAccount(db,owner,importEpoch(w),{id:account,bankId:'tbank',systemName:'Синтетический счёт',type:'bank_account'});
  const category=w.categories.find(c=>c.name==='Продукты'&&!c.parentId);assert.ok(category);
  const operationIds=await syntheticOperations(db,owner,1,account,category.id,merchant);
  assert.equal(operationIds.length,1);
  // Same unclassified finance fixture as the existing classifier integration;
  // no attempts, receipts, budgets, or dispatch counters are inserted here.
  await db.query('UPDATE finance.transaction SET semantics=$2 WHERE user_id=$1',[owner,JSON.stringify(initialSemantics('purchase',merchant))]);
  return (await financeView(db,owner)).generation;
 });
 const dispatched:Record<Lane,number>={assistant:0,classification:0};
 let witnessed=0;
 const classify=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner,lane,prefix+scope+'/classify',async body=>{
  dispatched.classification++;
  const wire=JSON.parse(body) as {messages:{content:string}[];max_completion_tokens:number;model:string};
  assert.equal(wire.model,cloudOssModel);assert.equal(wire.max_completion_tokens,4096);
  const input=JSON.parse(wire.messages[1]!.content) as {catalog:{ref:string;name:string;parent:string|null}[];operations:{ref:string}[]};
  const category=input.catalog.find(c=>c.name==='Продукты'&&c.parent===null);
  assert.ok(category);assert.equal(input.operations.length,1);
  await hook('classification');
  if(deliveryUnknown)throw Error('SYNTHETIC_CLASSIFIER_DELIVERY_UNKNOWN');
  return Response.json({model:cloudOssModel,usage:{prompt_tokens:131072,completion_tokens:4096,total_tokens:135168},
   choices:[{finish_reason:'stop',message:{role:'assistant',tool_calls:[],content:JSON.stringify({
    decisions:input.operations.map(op=>({ref:op.ref,category:category.ref,subcategory:null,confidence:96})),
   })}}]});
 });
 const assist=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner,'scoped_36',prefix+scope+'/assistant',asyncFailure);
 const classifierGrant=createSyntheticSharedMonthlyCostGrant(classify,owner),assistantGrant=createSyntheticSharedMonthlyCostGrant(assist,owner);
 assert.ok(classifierGrant&&assistantGrant);
 const key=randomBytes(32),config:Config={profile:'finance',pool:pg.finance,origin,baseURL:origin,authSecret:token(),wrappingKey:key,
  environment:'test',assistantProvider:classify,classificationEnabled:true};
 stock=await createServer(config);const address=await stock.fastify.listen({host:local,port:0});
 const login=await post(address,'/auth/sign-in/email',{email,password});
 assert.equal(login.status,200,JSON.stringify(login.value));assert.ok(login.cookie);
 const cookie=login.cookie;
 const chat=await post(address,'/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);assert.equal(chat.status,200);
 const pin:Body=Object.freeze({id:randomUUID(),chatId:String(chat.value.id),chatEpoch:String(chat.value.chatEpoch),generation,globalRevision:0,text:mixed});
 const sealed=envelope(key);
 const app=http=Fastify({logger:false,trustProxy:false,bodyLimit:8192});
 let privateHost='';
 const pinnedAuth=async(db:PoolClient,request:FastifyRequest,id?:string)=>{
  const session=await current(makeAuth(config,db,sealed),request);
  if(!session?.user.emailVerified||session.user.id!==owner||id!==undefined&&session.session.id!==id)
   throw new HttpError(401,'AUTH_REQUIRED');
  return session.session.id;
 };
 app.post(root,async(request,reply)=>{
  const socket=request.raw.socket;
  reply.header('cache-control','no-store');
  if(!privateHost||request.headers.host!==privateHost||request.headers.origin!==origin||
     socket.localAddress!==local||socket.remoteAddress!==local||request.headers['content-type']!=='application/json')
   return reply.code(404).send({code:'NOT_FOUND'});
  try{
   const db=await pg.finance.connect();let sessionId:string;
   try{sessionId=await pinnedAuth(db,request);}finally{db.release();}
   if(!isDeepStrictEqual(request.body,pin))return reply.code(404).send({code:'NOT_FOUND'});
   const authorize=withNextPublicationSession(async db=>{await pinnedAuth(db,request,sessionId);},owner,sessionId);
   const grant=createRecognitionNativeScopedDurableGrant(pg.finance,assist,owner,pin.id,{reply:exact},async()=>{
    dispatched.assistant++;await hook('assistant');
   });
   assert.ok(grant);
   await runSyntheticScopedConceptDispatch(pg.finance,owner,pin,assist,key,authorize,grant,async x=>{
    assert.ok(readRecognitionDurableScopedConcept(x.witness,x.grant,x.source,x.basis));witnessed++;
   },assistantGrant);
   return reply.send({status:'rehearsed'});
  }catch(error){
   if(error instanceof HttpError&&error.code==='AUTH_REQUIRED')return reply.code(401).send({code:error.code});
   const why=code(error);if(why==='AI_USER_COST_EXHAUSTED'||why==='AI_COST_RECONCILIATION_REQUIRED')return reply.code(409).send({code:why});
   return reply.code(409).send({code:why??'SYNTHETIC_TEST_UNAVAILABLE'});
  }
 });
 const privateOrigin=await app.listen({host:local,port:0});privateHost=new URL(privateOrigin).host;
 const classifyPost=()=>post(address,'/finance/classification',{start:true},cookie);
 const queue=async()=>{const r=await classifyPost();assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.state,'queued');};
 const state=()=>post(address,'/finance/classification',{},cookie);
 return {pg,owner,pin,dispatched,observe:()=>witnessed,queue,state,classify,assist,classifierGrant,assistantGrant,
  worker:()=>runClassificationStage(pg.finance,classify,classifierGrant),
  analyzer:(cookieInput=cookie)=>post(privateOrigin,root,pin,cookieInput),
  ordinary:()=>post(address,root,pin,cookie),
  rows:()=>costRows(pg,owner),
  counts:async()=>(await pg.owner.query(`SELECT
   (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=$1) AS commercial,
   (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1) AS units,
   (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1) AS messages,
   (SELECT count(*)::int FROM finance.classification_run WHERE user_id=$1 AND engine LIKE 'cashneuro-category-classification/%') AS classifier_runs
  `,[owner])).rows[0],
 };
}
async function costRows(pg:DB,owner:string){
 return (await pg.owner.query<CostRow>(`SELECT c.step,c.request_id,c.state,r.state AS request_state,r.usage_state AS request_usage,c.reserved_atoms::text,
  c.settled_atoms::text,c.price,c.quoted_input_tokens,c.quoted_output_tokens,c.reported_input_tokens,c.reported_output_tokens,c.project_id
  FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step)
  WHERE c.user_id=$1 ORDER BY c.step`,[owner])).rows;
}
function exactAtoms(rows:readonly CostRow[]){
 return rows.reduce((sum,r)=>{
  const tariff=tokenPrice(r.price),held=tokenCost(tariff,r.quoted_input_tokens,r.quoted_output_tokens);
  assert.equal(r.reserved_atoms,held.toString());
  if(r.state==='settled'){
   assert.equal(r.request_usage,'reported');assert.ok(r.reported_input_tokens!==null&&r.reported_output_tokens!==null);
   const actual=tokenCost(tariff,r.reported_input_tokens,r.reported_output_tokens);
   assert.equal(r.settled_atoms,actual.toString());return sum+actual;
  }
  assert.ok(['reserved','unknown'].includes(r.state));assert.equal(r.request_usage,'unknown');assert.equal(r.settled_atoms,null);
  return sum+held;
 },0n);
}
async function waitBoth(pg:DB){
 for(let i=0;i<80;i++){
  const result=await pg.owner.query<{n:number}>(`SELECT count(DISTINCT pid)::int AS n FROM pg_locks WHERE locktype='advisory'
   AND NOT granted AND database=(SELECT oid FROM pg_database WHERE datname=current_database())`);
  if((result.rows[0]?.n??0)>=2)return;
  await delay(20);
 }
 assert.fail('both independent native entrants did not overlap at the actual database lock boundary');
}

test('real same-owner classifier vs scoped analyzer under live overlapping SQL locks admits exactly one 65+36 contender',{timeout:48_000},async t=>{
 let sent!: (lane:Lane)=>void,releaseSend!:()=>void;
 const first=new Promise<Lane>(r=>{sent=r;}),hold=new Promise<void>(r=>{releaseSend=r;});
 const s=await setup(t,'classifier_65',async lane=>{sent(lane);await hold;});
 assert.equal((await s.analyzer('')).status,401);
 const outside=await s.ordinary();assert.equal(outside.status,404);
 await s.queue();
 await assert.rejects(runClassificationStage(s.pg.finance,s.classify),{message:'SYNTHETIC_SHARED_COST_SCOPE_DENIED'});
 await assert.rejects(runClassificationStage(s.pg.finance,s.classify,{...s.classifierGrant}),{message:'SYNTHETIC_SHARED_COST_SCOPE_DENIED'});
 await assert.rejects(runClassificationStage(s.pg.finance,s.classify,s.assistantGrant),{message:'SYNTHETIC_SHARED_COST_SCOPE_DENIED'});
 const raw=createTestAssistantProvider(s.pg.finance,asyncFailure,{projectId:'test/unscoped',projectPeriodStart:'2020-01-01T00:00:00Z',
  projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'250'});
 await assert.rejects(runClassificationStage(s.pg.finance,raw),{message:'SYNTHETIC_SHARED_COST_SCOPE_DENIED'});
 assert.equal((await s.state()).value.state,'queued');assert.deepEqual(await s.rows(),[]);
 const db=await s.pg.owner.connect();let locked=false;
 let request:Promise<Wire>|undefined,classifier:Promise<boolean>|undefined;
 try{
  await db.query('BEGIN');locked=true;
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cloud-task-dispatch:'+s.owner]);
  request=s.analyzer();classifier=s.worker();void request.catch(()=>{});void classifier.catch(()=>{});
  await waitBoth(s.pg);
  await db.query('COMMIT');locked=false;
  const winner=await Promise.race([first,delay(8000,'timeout' as const)]);assert.notEqual(winner,'timeout');
  if(winner==='classification'){
   const lost=await request;assert.equal(lost.status,409,JSON.stringify(lost.value));assert.equal(lost.value.code,'AI_USER_COST_EXHAUSTED');
  }else{
   assert.equal(await classifier,true);assert.equal((await s.state()).value.state,'blocked');
  }
  const held=await s.rows();assert.equal(held.length,1);assert.equal(held[0]!.state,'reserved');
  assert.equal(held[0]!.step,winner==='assistant'?'assistant_0':'classification');
  assert.equal(exactAtoms(held),winner==='assistant'?36_000_000_000n:65_000_000_000n);
  assert.equal(s.dispatched.assistant+s.dispatched.classification,1);
  releaseSend();
  if(winner==='assistant')assert.equal((await request).status,200);else assert.equal(await classifier,true);
  assert.equal(s.observe(),winner==='assistant'?1:0);
  assert.equal(exactAtoms(await s.rows()),winner==='assistant'?11_840_000_000n:65_000_000_000n);
  assert.deepEqual(await s.counts(),{commercial:1,units:0,messages:0,classifier_runs:winner==='assistant'?0:1});
  console.log('NATIVE_SHARED_AI_BUDGET_OVERLAP',winner,'ONE_HELD_ONE_SETTLED_COMPETITOR_DID_NOT_DISPATCH');
 }finally{
  if(locked)await db.query('ROLLBACK');db.release();releaseSend();
  await Promise.allSettled([request,classifier]);
 }
});

for(const lane of ['classifier_64','classifier_64_plus_atom'] as const){
 const plus=lane.endsWith('atom');
 test(plus?'one atom above the exact shared boundary is denied before any analyzer send':
  'settled classifier 64 plus actual scoped 36 quote hits the exact 100 RUB boundary',{timeout:35_000},async t=>{
  let observedExact=0;
  const s=await setup(t,lane,async who=>{
   if(who==='assistant'){assert.equal(exactAtoms(await s.rows()),100_000_000_000n);observedExact++;}
  });
  await s.queue();assert.equal(await s.worker(),true);
  const charged=await s.rows();assert.equal(charged.length,1);
  assert.equal(exactAtoms(charged),plus?64_000_000_001n:64_000_000_000n);
  assert.deepEqual(s.dispatched,{assistant:0,classification:1});
  const answer=await s.analyzer();
  if(plus){
   assert.equal(answer.status,409,JSON.stringify(answer.value));assert.equal(answer.value.code,'AI_USER_COST_EXHAUSTED');
   assert.equal(observedExact,0);assert.equal(s.observe(),0);
   assert.deepEqual(await s.rows(),charged,'denial preserves the actual settled classifier payment with no fake new row');
   assert.deepEqual(await s.counts(),{commercial:1,units:0,messages:0,classifier_runs:1});
   console.log('NATIVE_SHARED_AI_BUDGET_PLUS_ONE_ATOM_EXCLUDED_WITH_PRIOR_CHARGE_INTACT');
  }else{
   assert.equal(answer.status,200,JSON.stringify(answer.value));assert.equal(observedExact,1);assert.equal(s.observe(),1);
   const all=await s.rows();assert.equal(all.length,2);assert.equal(new Set(all.map(r=>r.project_id)).size,2);
   assert.equal(exactAtoms(all),75_840_000_000n);assert.deepEqual(await s.counts(),{commercial:2,units:0,messages:0,classifier_runs:1});
   console.log('NATIVE_SHARED_AI_BUDGET_EXACT_100_INCLUDED');
  }
 });
}

test('native classifier lost-delivery keeps the owned hold and blocks the other lane before its transport',{timeout:40_000},async t=>{
 const s=await setup(t,'classifier_64',async()=>{},true);
 await s.queue();assert.equal(await s.worker(),true);
 const held=await s.rows();assert.equal(held.length,1);assert.equal(held[0]!.state,'unknown');assert.equal(held[0]!.request_state,'unknown');
 assert.equal(exactAtoms(held),64_000_000_000n);
 const closed=await s.analyzer();assert.equal(closed.status,409,JSON.stringify(closed.value));assert.equal(closed.value.code,'AI_COST_RECONCILIATION_REQUIRED');
 assert.deepEqual(s.dispatched,{assistant:0,classification:1});assert.equal(s.observe(),0);
 assert.deepEqual(await s.rows(),held);assert.deepEqual(await s.counts(),{commercial:1,units:0,messages:0,classifier_runs:1});
 console.log('NATIVE_SHARED_AI_BUDGET_CLASSIFIER_UNKNOWN_HOLD_PRESERVED; OTHER_LANE_CLOSED');
});
