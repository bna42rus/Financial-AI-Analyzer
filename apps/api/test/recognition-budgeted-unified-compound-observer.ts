/** Independent disposable inputs and physical accounting observer for D58.
 * No request, cost, or signed finance row is manufactured by this helper. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import type {TestContext} from 'node:test';
import {cloudOssModel} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import {tokenPrice,tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {initialSemantics} from '../../../packages/finance-core/src/model.ts';
import {createSyntheticSharedBudgetTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createSyntheticSharedMonthlyCostGrant} from '../src/analyzer-synthetic-shared-monthly-cost.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {runClassificationStage} from '../src/classification-store.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,editFinance,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {syntheticOperations} from './operations-fixture.ts';
import {postgresFixture} from './postgres.ts';
import {public10aReadEffectsPolicy} from './recognition-public-10a-effects.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const local='127.0.0.1',baseOrigin='http://127.0.0.1:43079',prefix='test/scoped-concept/shared-ai-budget/';
type DB=Awaited<ReturnType<typeof postgresFixture>>;
export type D58Request=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
export type D58Response=Readonly<{status:number;value:Record<string,unknown>;cookie:string}>;
type CostRow=Readonly<{step:string;request_id:string;state:string;request_state:string;request_usage:string;
 reserved_atoms:string;settled_atoms:string|null;price:unknown;quoted_input_tokens:number;quoted_output_tokens:number;
 reported_input_tokens:number|null;reported_output_tokens:number|null;project_id:string}>;
const data=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const syntheticActor=()=>{const id='synthetic-scoped-concept-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};};

export const wireData=data;
export const publicQuestion='Термин: аннуитетный платёж. О чём тут вообще речь?';
export const nativeQuestion='Покажи сумму расходов за январь 2024 года';
export const scopedQuestion=nativeQuestion+'; отдельно: '+publicQuestion;
export const semanticReply=JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:publicQuestion}}]});
export const sensitiveSentinels=['УЧЕБНЫЙ СЧЁТ СЕВЕР Д58','УЧЕБНЫЙ СЧЁТ ЮГ Д58','НЕПУБЛИЧНАЯ ВЫПИСКА Д58'] as const;
const classificationTariff={exact:'classifier_64',over:'classifier_64_plus_atom'} as const;

export async function setupBudgetedUnifiedObserved(t:TestContext,lane:keyof typeof classificationTariff,
 book:'legacy_pair'|'one_bank_statements'='legacy_pair'){
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),scope=randomUUID().slice(0,8),owner=syntheticActor(),other=syntheticActor();
 const apps=new Set<{close():Promise<void>}>();
 t.after(async()=>{try{await Promise.all([...apps].map(a=>a.close()));}finally{await pg.close();}});
 function trackFixture(close:()=>Promise<void>){
  const tracked={close};apps.add(tracked);return async()=>{await close();apps.delete(tracked);};
 }
 for(const a of [owner,other]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic D58',$2,true,now(),now())",[a.id,a.email]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-auth',a.id,await hashPassword(a.password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":10000}')`,[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[a.id]);
  await withinSyntheticCreditActor(pg,a.id,async db=>{await prepareFinance(db,a.id);await financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false});});
 }
 let classifierCalls=0,outbound=0;
 const classify=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,classificationTariff[lane],prefix+scope+'/classify',async body=>{
  classifierCalls++;
  const wire=JSON.parse(body) as {messages:{content:string}[];max_completion_tokens:number;model:string};
  assert.equal(wire.model,cloudOssModel);assert.equal(wire.max_completion_tokens,4096);
  const input=JSON.parse(wire.messages[1]!.content) as {catalog:{ref:string;name:string;parent:string|null}[];operations:{ref:string}[]};
  const category=input.catalog.find(c=>c.name==='Продукты'&&c.parent===null);
  assert.ok(category);assert.equal(input.operations.length,1);
  return Response.json({model:cloudOssModel,usage:{prompt_tokens:131072,completion_tokens:4096,total_tokens:135168},
   choices:[{finish_reason:'stop',message:{role:'assistant',tool_calls:[],content:JSON.stringify({
    decisions:input.operations.map(op=>({ref:op.ref,category:category.ref,subcategory:null,confidence:96})),
   })}}]});
 });
 const makeAssistant=()=>createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36',prefix+scope+'/assistant',
  async()=>{outbound++;throw Error('ACTUAL_OUTBOUND_TRANSPORT_FORBIDDEN');});
 const assistant=makeAssistant(),calendar=syntheticRecognitionCalendar(assistant);
 const classifyGrant=createSyntheticSharedMonthlyCostGrant(classify,owner.id)??assert.fail('native classification test grant not issued');
 const seed=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  const w=await financeView(db,owner.id),epoch=importEpoch(w),ids=[randomUUID(),randomUUID()];
  // The legacy D58 setup does not consult the SQL archive. A new
  // one-bank test must actually create both accounts at that bank before
  // the statement files exist; never rewrite or relabel a received file.
  const sourceBanks=book==='one_bank_statements'?['tbank','tbank']:['tbank','sber'];
  for(const [i,bankId] of sourceBanks.entries())await acceptAccount(db,owner.id,epoch,
   {id:ids[i]!,bankId,type:'bank_account',systemName:sensitiveSentinels[i]!});
  const category=w.categories.find(c=>c.name==='Продукты'&&!c.parentId);assert.ok(category);
  const exact=await seedSyntheticMetricStatementMonth(db,owner.id,calendar,'01','all',[
   {amountMinor:'-120001',kind:'purchase',role:'expense',merchantText:sensitiveSentinels[2]},
   {amountMinor:'-7999',kind:'purchase',role:'expense',merchantText:sensitiveSentinels[2]},
  ],ids[0]!);
  // Pin independently declared identities, not the UUID-sorted account
  // presentation order: СЕВЕР owns both entries, ЮГ has certified zero.
  const north=exact.seeds.find(seed=>seed.accountId===ids[0]),south=exact.seeds.find(seed=>seed.accountId===ids[1]);
  assert.ok(north&&south);
  assert.deepEqual(north.rows.map(row=>wireData(row).amountMinor),['-120001','-7999']);
  assert.deepEqual(south.rows,[]);assert.equal(south.fileId,exact.emptyFile);
  for(const id of exact.transactionIds){
   const f=await financeView(db,owner.id);
   await editFinance(db,owner.id,{actionId:randomUUID(),generation:f.generation,revision:f.revision,
    intent:{kind:'operation',id,patch:{categoryId:category.id,subcategoryId:null}}});
  }
  // Authentic isolated classifier setup outside the certified January dates.
  // Its bucket is populated only by the actual worker and provider callback.
  const dirty=await syntheticOperations(db,owner.id,1,ids[0]!,category.id,'Пятёрочка');
  assert.equal(dirty.length,1);
  await db.query('UPDATE finance.transaction SET semantics=$3 WHERE user_id=$1 AND id=$2',
   [owner.id,dirty[0],JSON.stringify(initialSemantics('purchase','Пятёрочка'))]);
  return {...exact,accounts:ids,category:category.id,generation:w.generation};
 });
 const key=randomBytes(32),config:Config={profile:'finance',pool:pg.finance,origin:baseOrigin,baseURL:baseOrigin,
  authSecret:token(),wrappingKey:key,environment:'test',assistantProvider:assistant,classificationEnabled:true,
  analyzerNextEmails:[owner.email]};
 const handle=createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeUnifiedLedgerComparisonViews:true});
 // The setup listener is solely a real authentication/registration fixture;
 // subsequent native + protected requests use one later candidate listener.
 const bootstrap=await createServer({...config,assistantProvider:classify});
 apps.add(bootstrap);
 const setupAddress=await bootstrap.fastify.listen({host:local,port:0});
 async function login(person:typeof owner){
  const value=await post(setupAddress,'/auth/sign-in/email',{email:person.email,password:person.password});
  assert.equal(value.status,200,JSON.stringify(value.value));assert.ok(value.cookie);
  const rows=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[person.id])).rows;
  assert.equal(rows.length,1);
  return {cookie:value.cookie,sessionId:rows[0]!.id};
 }
 const auth=await login(owner),foreign=await login(other);
 async function opening(text= scopedQuestion):Promise<D58Request>{
  const chat=await post(setupAddress,'/finance/analyzer-chat',{id:randomUUID(),create:true},auth.cookie);
  assert.equal(chat.status,200,JSON.stringify(chat.value));
  assert.equal(typeof chat.value.id,'string');assert.equal(typeof chat.value.chatEpoch,'string');
  return Object.freeze({id:randomUUID(),chatId:chat.value.id as string,chatEpoch:chat.value.chatEpoch as string,generation:seed.generation,globalRevision:0,text});
 }
 async function initializeNativeContext(id:string){
  const r=await post(setupAddress,'/finance/analyzer-context',{generation:seed.generation,change:{id,revision:0,filter:{},touched:[]}},auth.cookie);
  assert.equal(r.status,200,JSON.stringify(r.value));
 }
 async function stageClassifier(){
  const q=await post(setupAddress,'/finance/classification',{start:true},auth.cookie);
  assert.equal(q.status,200,JSON.stringify(q.value));assert.equal(q.value.state,'queued');
  assert.equal(await runClassificationStage(pg.finance,classify,classifyGrant),true);
  assert.equal(classifierCalls,1);
 }
 async function queueCompetingClassifier(){
  // Complete the original native pass before adding another candidate; a
  // still-queued old pass retains its original fixed population.
  if(await classifierState()==='queued')assert.equal(await runClassificationStage(pg.finance,classify,classifyGrant),true);
  assert.equal(await classifierState(),'completed');assert.equal(classifierCalls,1);
  // Seed the independent genuine queued operation before either in-flight
  // request, so the compound's signed finance revisions don't get altered.
  await withinSyntheticCreditActor(pg,owner.id,async db=>{
   const name='Магнит'; // distinct registered legacy merchant, not a cached first group
   const [id]=await syntheticOperations(db,owner.id,1,seed.accounts[0]!,seed.category,name,{date:'2026-09-10'});
   assert.ok(id);
   await db.query('UPDATE finance.transaction SET semantics=$3 WHERE user_id=$1 AND id=$2',
    [owner.id,id,JSON.stringify(initialSemantics('purchase',name))]);
  });
  const ready=await post(setupAddress,'/finance/classification',{},auth.cookie);
  assert.equal(ready.status,200,JSON.stringify(ready.value));assert.equal(ready.value.canStart,true,JSON.stringify(ready.value));
  const queued=await post(setupAddress,'/finance/classification',{start:true},auth.cookie);
  assert.equal(queued.status,200,JSON.stringify(queued.value));assert.equal(queued.value.state,'queued');
 }
 const attemptCompetingClassifier=()=>runClassificationStage(pg.finance,classify,classifyGrant);
 const classifierState=async()=>(await pg.owner.query('SELECT state FROM finance.classification_dispatch WHERE user_id=$1',[owner.id])).rows[0]?.state;
 async function server(p=assistant,ordinary=false){
  const app=await createServer({...config,assistantProvider:p},ordinary?undefined:handle);
  apps.add(app);return app;
 }
 async function close(app:Awaited<ReturnType<typeof createServer>>){await app.close();apps.delete(app);}
 return {pg,owner,other,config,runtime:handle,assistant,makeAssistant,calendar,seed,auth,foreign,opening,initializeNativeContext,stageClassifier,server,close,trackFixture,closeBootstrap:()=>close(bootstrap),
  cost:()=>physicalCostRows(pg,owner.id),protectedFinance:()=>protectedFinance(pg),queueCompetingClassifier,attemptCompetingClassifier,classifierState,
  counters:()=>({classifier:classifierCalls,outbound})};
}
export async function post(url:string,path:string,body:object,cookie=''):Promise<D58Response>{
 assert.equal(new URL(url).hostname,local);
 const raw=await fetch(url+path,{method:'POST',signal:AbortSignal.timeout(12_000),redirect:'error',
  headers:{origin:baseOrigin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 return {status:raw.status,value:data(await raw.json()),cookie:raw.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};
}
async function physicalCostRows(pg:DB,owner:string){
 return (await pg.owner.query<CostRow>(`SELECT c.step,c.request_id,c.state,r.state AS request_state,r.usage_state AS request_usage,c.reserved_atoms::text,
  c.settled_atoms::text,c.price,c.quoted_input_tokens,c.quoted_output_tokens,c.reported_input_tokens,c.reported_output_tokens,c.project_id
  FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step)
  WHERE c.user_id=$1 ORDER BY c.step,c.request_id`,[owner])).rows;
}
export function exactAtoms(rows:readonly CostRow[]){
 return rows.reduce((sum,r)=>{
  const price=tokenPrice(r.price),bound=tokenCost(price,r.quoted_input_tokens,r.quoted_output_tokens);
  assert.equal(r.reserved_atoms,bound.toString());
  if(r.state==='settled'){
   assert.equal(r.request_usage,'reported');assert.ok(r.reported_input_tokens!==null&&r.reported_output_tokens!==null);
   const actual=tokenCost(price,r.reported_input_tokens,r.reported_output_tokens);assert.equal(r.settled_atoms,actual.toString());
   return sum+actual;
  }
  assert.ok(['reserved','unknown'].includes(r.state));assert.equal(r.settled_atoms,null);return sum+bound;
 },0n);
}
async function protectedFinance(pg:DB){
 const tables=public10aReadEffectsPolicy.alwaysProtect
  .filter(name=>name.startsWith('finance.')&&
   !['finance.analyzer_globals','finance.analyzer_global_change','finance.classification_dispatch'].includes(name));
 return JSON.stringify((await pg.owner.query(tables.map(name=>{
  assert.match(name,/^finance\.[a-z][a-z0-9_]*$/u);
  return `SELECT '${name}' AS relation,coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text COLLATE "C"),'[]')::text AS data FROM ${name} t`;
 }).join(' UNION ALL ')+' ORDER BY relation')).rows);
}
