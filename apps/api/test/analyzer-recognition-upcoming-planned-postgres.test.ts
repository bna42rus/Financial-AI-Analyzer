import { strict as assert } from 'node:assert';
import { randomBytes,randomUUID } from 'node:crypto';
import { test } from 'node:test';
import Fastify from 'fastify';
import type { PoolClient } from 'pg';
import { calendarDay } from '../../../packages/finance-core/src/budgets.ts';
import { initialSemantics,uuid } from '../../../packages/finance-core/src/model.ts';
import type { BankDate } from '../../../packages/finance-core/src/model.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { analyzerAccess } from '../src/analyzer-access.ts';
import { createTestAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { analyzerTaskContext } from '../src/analyzer-task-store.ts';
import { current,makeAuth } from '../src/auth.ts';
import { envelope,hashPassword,token } from '../src/crypto.ts';
import { acceptAccount,acceptObservation,financeView,importEpoch,prepareFinance } from '../src/finance.ts';
import { createRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import { issueRecognitionCatalogSource } from '../src/analyzer-recognition-entity-source.ts';
import { retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { snapshotProof } from '../src/analyzer-recognition-publication-reader.ts';
import { bindRecognitionUpcomingPlannedSource,readRecognitionUpcomingLinkedPaymentsLocked,readRecognitionUpcomingPlannedLocked } from '../src/analyzer-recognition-upcoming-planned.ts';
import { recognitionDigest,recognitionWire } from '../src/analyzer-recognition-wire.ts';
import { obligationChange,obligationRead } from '../src/obligations.ts';
import { createServer } from '../src/server.ts';
import { fields,HttpError } from '../src/types.ts';
import type { Config } from '../src/types.ts';
import { yandexCatalogWithNameEvidence } from '../src/yandex-runtime.ts';
import { postgresFixture } from './postgres.ts';

// Test-only Fastify route. The product server never installs it. Real
// auth cookie, scoped finance role, lock checks, schedules and mutations.
test('N39 isolated authenticated reads separate saved terms from scoped verified links without mounting either in ordinary runtime',async()=>{
 const pg=await postgresFixture(),probe=Fastify({logger:false,bodyLimit:8192});
 const own='n39-fixture-owner',foreign='n39-fixture-foreign',email=(id:string)=>id+'@example.test';
 const origin='https://app.example.test',host='https://api.example.test',timezone='Europe/Moscow',password='Synthetic N39 verification only 81!';
 let ordinary:Awaited<ReturnType<typeof createServer>>|undefined,off:Awaited<ReturnType<typeof createServer>>|undefined,calls=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{calls++;throw Error('UNEXPECTED_PROVIDER');},
  {projectId:'test/n39-read-only-local',projectPeriodStart:'2020-01-01T00:00:00.000Z',projectPeriodEnd:'2100-01-01T00:00:00.000Z',projectLimitRub:'1'},
  [email(own),email(foreign)]);
 const config:Config={profile:'finance',pool:pg.finance,baseURL:host,origin,authSecret:token(),wrappingKey:randomBytes(32),
  environment:'test',assistantProvider:provider,analyzerNextEmails:[email(own)]};
 const seal=envelope(config.wrappingKey),h=()=>recognitionWorkBudget(performance.now()+5000,()=>performance.now(),65536);
 const within=async<T>(user:string,action:(db:PoolClient,w:Awaited<ReturnType<typeof prepareFinance>>)=>Promise<T>)=>{
  const db=await pg.finance.connect();
  try{await db.query('BEGIN');const w=await prepareFinance(db,user);const v=await action(db,w);await db.query('COMMIT');return v;}
  catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
 };
 const serverCall=(server:Awaited<ReturnType<typeof createServer>>,url:string,payload:object,cookie?:string,ip='192.0.2.89')=>
  server.fastify.inject({method:'POST',url,remoteAddress:ip,headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},payload});
 const endpoint='/local-test/upcoming-planned',linkedEndpoint='/local-test/upcoming-linked',text='Какие выплаты предстоят через две недели?';
 const shift=(d:string,n:number)=>new Date(Date.parse(d+'T00:00:00.000Z')+n*86_400_000).toISOString().slice(0,10);
 const rentId=randomUUID(),weeklyId=randomUUID(),conditionalId=randomUUID(),accountId=randomUUID();
 const queries:string[]=[],targetedReads:string[][]=[];
 const stats=async()=> (await pg.owner.query(`SELECT revision::text,
   (SELECT count(*) FROM finance.analyzer_message m WHERE m.user_id=w.user_id) AS messages,
   (SELECT count(*) FROM finance.assistant_run r WHERE r.user_id=w.user_id) AS runs,
   (SELECT count(*) FROM finance.analyzer_task_request t WHERE t.user_id=w.user_id) AS tasks,
   (SELECT count(*) FROM finance.obligation_settlement s WHERE s.user_id=w.user_id) AS settlements,
   (SELECT count(*) FROM commerce.analyzer_request r WHERE r.user_id=w.user_id) AS model,
   (SELECT count(*) FROM commerce.ai_cost_reservation r WHERE r.user_id=w.user_id) AS cost
   FROM finance.workspace w WHERE w.user_id=$1`,[own])).rows[0];
 try{
  for(const user of [own,foreign]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic N39',$2,true,now(),now())",[user,email(user)]);
   await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[user+'-login',user,await hashPassword(password)]);
   await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[user]);
   await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day',$2,0,0,true,'{"limit":1000,"source":"override"}')`,[user,timezone]);
   await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',1000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[user]);
   await within(user,db=>db.query('INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,$2)',[user,timezone]));
  }
  const before=Date.now(),today=calendarDay(new Date(before),timezone);
  const once=(label:string,kind:string,certainty:string,amountRubles:string,firstDate:string)=>({label,kind,certainty,amountRubles,firstDate,repeat:'once'});
  const ownState=await within(own,async(db,w)=>{
   const save=(id:string,entry:object,enabled=true)=>obligationChange(db,own,{kind:'save',generation:w.generation,id,revision:null,enabled,entry});
   await save(rentId,once('Учебная аренда','mandatory','confirmed','1000.01',today));
   await save(weeklyId,{...once('Учебный еженедельный','mandatory','confirmed','200',shift(today,1)),repeat:'days',interval:7,endDate:shift(today,13)});
   await save(conditionalId,once('Учебный условный','mandatory','conditional','300',shift(today,2)));
   await save(randomUUID(),once('Учебный необязательный','discretionary','confirmed','150',shift(today,3)));
   await save(randomUUID(),once('Пропустить вне горизонта','mandatory','confirmed','900',shift(today,14)));
   await save(randomUUID(),once('Пропустить на паузе','mandatory','confirmed','700',today),false);
   await save(randomUUID(),once('Пропустить доход','income','confirmed','5000',today));
   await save(randomUUID(),once('Пропустить накопление','savings','confirmed','100',today));
   const v=await financeView(db,own);
   await acceptAccount(db,own,importEpoch(v),{id:accountId,bankId:'tbank',type:'bank_account',systemName:'Учебный счёт'});
   const create=async(amountMinor:string,merchantText:string,day:BankDate)=>{
    const state=await financeView(db,own);
    return acceptObservation(db,own,importEpoch(state),randomUUID(),null,
     {accountId,operationDate:day,postedDate:null,amountMinor,currency:'RUB',merchantText,description:'Учебная история',bankCategory:'Учебные расходы',bankRefHmac:null,
      versions:{parser:'synthetic-n39',normalizer:'1',sanitizer:'1'}},'purchase');
   };
   const stale=await create('-90000','Устаревшая учебная связь',{precision:'day',date:today});
   // Deliberately stale saved fixture metadata. The new read must not inspect
   // it or turn its absence of verified progress into an outstanding amount.
   await db.query(`INSERT INTO finance.obligation_settlement(user_id,id,obligation_id,due_date,actual_date,amount_minor,entry_hash,operation_hash)
     VALUES($1,$2,$3,$4,$4,90000,repeat('a',64),repeat('b',64))`,[own,stale.transactionId,rentId,today]);
   const good=await create('-40000','Связанный учебный платёж',{precision:'instant',instant:new Date(before-1_000).toISOString(),sourceOffsetMinutes:180});
   const options=await obligationRead(db,own,{kind:'reconcile',generation:w.generation,selection:[{id:rentId,revision:'0'}],asOf:today,through:today,dueDate:today});
   assert.ok('candidates' in options);
   const actual=options.candidates.find(c=>c.id===good.transactionId);assert.ok(actual);
   await obligationChange(db,own,{kind:'match',generation:w.generation,id:rentId,revision:'0',dueDate:today,operationId:actual.id,fingerprint:actual.fingerprint});
   return {finance:await financeView(db,own),staleId:stale.transactionId,linkedId:good.transactionId};
  });
  const foreignState=await within(foreign,async(db,w)=>{
   await obligationChange(db,foreign,{kind:'save',generation:w.generation,id:rentId,revision:null,enabled:true,
    entry:once('Чужая закрытая сумма','mandatory','confirmed','99999.91',shift(today,3))});
   return financeView(db,foreign);
  });
  ordinary=await createServer(config); off=await createServer(config,createRecognitionHttpTestRuntime());
  const login=async(user:string)=>{
   const r=await serverCall(ordinary!,'/auth/sign-in/email',{email:email(user),password});
   assert.equal(r.statusCode,200,r.body);return r.cookies.map(c=>c.name+'='+c.value).join('; ');
  };
  const cookie=await login(own),otherCookie=await login(foreign);
  const chat=async(session:string)=>{
   const r=await serverCall(ordinary!,'/finance/analyzer-chat',{id:randomUUID(),create:true},session);
   assert.equal(r.statusCode,200,r.body);const v=r.json();return {chatId:v.id as string,chatEpoch:v.chatEpoch as string};
  };
  const ownChat=await chat(cookie),otherChat=await chat(otherCookie);
  for(const [path,linked] of [[endpoint,false],[linkedEndpoint,true]] as const)probe.post(path,async(req,reply)=>{
   reply.header('cache-control','no-store');
   let source:RecognitionExtractionSource|undefined;
   const db=await pg.finance.connect();
   try{
    await db.query(linked?'BEGIN ISOLATION LEVEL REPEATABLE READ':'BEGIN');
    if(req.headers.origin!==origin)throw new HttpError(403,'ORIGIN_REQUIRED');
    const session=await current(makeAuth(config,db,seal),req);
    if(!session?.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
    const body=fields(req,['text','chatId','chatEpoch','generation','dataRevision']);
    if(typeof body.text!=='string')throw new HttpError(400,'INVALID_INPUT');
    const ownerId=session.user.id,chatId=uuid(body.chatId),chatEpoch=uuid(body.chatEpoch),generation=uuid(body.generation);
    const w=await prepareFinance(db,ownerId);
    if(!await analyzerAccess(db,ownerId,session.user.email,provider)||w.generation!==generation)throw new HttpError(409,'FINANCE_CHANGED');
    const row=(await db.query(`SELECT c.erasure_revision::text AS "erasureRevision",s.epoch::text AS "accessRevision",p.timezone,clock_timestamp() AS "now"
      FROM finance.analyzer_chat c JOIN identity.security_state s ON s.user_id=c.user_id
      JOIN finance.assistant_profile p ON p.user_id=c.user_id WHERE c.user_id=$1 AND c.id=$2 AND c.epoch=$3 FOR SHARE OF c`,
     [ownerId,chatId,chatEpoch])).rows[0];
    if(!row)throw new HttpError(409,'FINANCE_CHANGED');
    const global=await analyzerTaskContext(db,ownerId,{generation}),scope={ownerId,chatId,chatEpoch,generation};
    const basis={...scope,...snapshotProof(global,global.revision),globalRevision:global.revision,registryVersion:recognitionWire.registry.version!,
     registryHash:recognitionWire.registryHash,dataRevision:String(body.dataRevision),accessRevision:String(row.accessRevision),
     erasureRevision:String(row.erasureRevision),timezone:String(row.timezone),asOf:(row.now as Date).toISOString(),checkpointHead:null,checkpointMac:null};
    const work=h();
    const s=issueRecognitionCatalogSource({requestId:randomUUID(),sourceDigest:recognitionDigest(body.text),basisDigest:recognitionDigest(basis)},
     body.text,await yandexCatalogWithNameEvidence(db,ownerId),work);
    if(s.status!=='issued')throw new HttpError(409,'SOURCE_UNAVAILABLE');
    source=s.source;
    const grant=bindRecognitionUpcomingPlannedSource(source,basis,work);
    if(grant.status!=='proved')throw new HttpError(409,grant.reason);
    const guarded=new Proxy(db,{get(target,key,receiver){
     if(key!=='query')return Reflect.get(target,key,receiver);
     return (q:string,...args:unknown[])=>{
      if(!linked)queries.push(q);
      else if(q.includes('AS "selectedObservation"')&&q.includes(' AS assignment')){
       const parameters=args[0];
       if(Array.isArray(parameters)&&Array.isArray(parameters[1]))targetedReads.push(parameters[1]);
      }
      return Reflect.apply(target.query,target,[q,...args]);
     };
    }});
    const observed=await (linked?readRecognitionUpcomingLinkedPaymentsLocked:readRecognitionUpcomingPlannedLocked)(guarded,scope,grant.proof,source,basis,work);
    if(observed.status==='unavailable')throw new HttpError(409,observed.reason);
    await db.query('COMMIT');
    return observed.display;
   }catch(error){await db.query('ROLLBACK');if(error instanceof HttpError)return reply.code(error.status).send({code:error.code});throw error;}
   finally{if(source)retireRecognitionExtractionSource(source);db.release();}
  });
  const request={...ownChat,text,generation:ownState.finance.generation,dataRevision:ownState.finance.revision};
  const go=(payload:object,session?:string,linked=false)=>probe.inject({method:'POST',url:linked?linkedEndpoint:endpoint,headers:{origin,...(session?{cookie:session}:{})},payload});
  assert.equal((await serverCall(ordinary,endpoint,request,cookie)).statusCode,404);
  assert.equal((await serverCall(off,endpoint,request,cookie)).statusCode,404);
  assert.equal((await serverCall(ordinary,linkedEndpoint,request,cookie)).statusCode,404);
  assert.equal((await serverCall(off,linkedEndpoint,request,cookie)).statusCode,404);
  const unchanged=await stats();
  assert.equal(unchanged.settlements,'2');
  const read=await go(request,cookie);assert.equal(read.statusCode,200,read.body);const display=read.json();
  assert.deepEqual(display.window,{from:today,through:shift(today,13)});
  assert.deepEqual(display.confirmed.map((r:{label:string;plannedMinor:string})=>[r.label,r.plannedMinor]),[
   ['Учебная аренда','100001'],['Учебный еженедельный','20000'],['Учебный необязательный','15000'],['Учебный еженедельный','20000']]);
  assert.deepEqual(display.conditional,[{label:'Учебный условный',kind:'mandatory',date:shift(today,2),plannedMinor:'30000'}]);
  assert.equal(display.quality,'partial');assert.equal(display.paymentProgress,'not_evaluated');assert.equal(display.historicalForecast,'not_evaluated');
  assert.match(display.notice,/не остаток к оплате/u);
  for(const forbidden of [rentId,weeklyId,conditionalId,'actualMinor','remainingMinor','totalMinor','40000','90000','Чужая','Пропустить'])
   assert.equal(read.body.includes(forbidden),false);
  assert.equal(queries.length,2);
  assert.ok(queries.every(q=>/^\s*SELECT\b/iu.test(q)&&!/finance\.(?:transaction|operation|account|obligation_settlement|ingestion_file)|\b(?:INSERT|UPDATE|DELETE)\b/iu.test(q)));
  const mandatory=await go({...request,text:'Покажи ближайшие обязательные платежи'},cookie);
  assert.equal(mandatory.statusCode,200,mandatory.body);assert.equal(mandatory.json().confirmed.length,3);
  assert.deepEqual(await stats(),unchanged);
  const other=await go({...otherChat,text,generation:foreignState.generation,dataRevision:foreignState.revision},otherCookie);
  assert.equal(other.statusCode,200,other.body);assert.equal(other.json().confirmed[0].label,'Чужая закрытая сумма');
  const empty=await go({...otherChat,text:'Покажи предстоящие платежи на ближайшие 1 день',generation:foreignState.generation,dataRevision:foreignState.revision},otherCookie);
  assert.equal(empty.statusCode,200,empty.body);
  assert.deepEqual(empty.json().confirmed,[]);assert.deepEqual(empty.json().conditional,[]);
  assert.equal(empty.json().coverage,'saved_terms_only');assert.match(empty.json().notice,/не доказывает отсутствие будущих платежей/u);
  assert.ok(!empty.body.includes('totalMinor')&&!empty.body.includes('9999991'));
  for(const [payload,session,status] of [
   [request,undefined,401],[request,otherCookie,409],[{...request,chatEpoch:randomUUID()},cookie,409],
   [{...request,dataRevision:'0'},cookie,409],[{...request,text:'Покажи предстоящие платежи на ближайшие 91 день'},cookie,409],
   [{...request,text:'Покажи предстоящие платежи на ближайшие 0 дней'},cookie,409],
  ] as const){
   const rejected=await go(payload,session);assert.equal(rejected.statusCode,status,rejected.body);assert.ok(!rejected.body.includes('100001'));
  }
  const regular=await serverCall(ordinary,'/finance/analyzer-task',{...ownChat,id:randomUUID(),text,generation:ownState.finance.generation,globalRevision:0},cookie,'192.0.2.90');
  assert.equal(regular.statusCode,200,regular.body);
  assert.equal(regular.json().result.understandingCalls,0);
  assert.match(regular.json().answer.text,/Подтверждённые пользователем плановые события: 4/u);
  assert.match(regular.json().answer.text,/Остаток по подтверждённым связям оплаты/u);
  assert.match(regular.json().answer.text,/возможные повторения по истории/u);
  const separate=await chat(cookie);
  const untouched=await serverCall(off,'/finance/analyzer-task',{...separate,id:randomUUID(),text,generation:ownState.finance.generation,globalRevision:0},cookie,'192.0.2.91');
  assert.equal(untouched.statusCode,200,untouched.body);
  assert.equal(untouched.json().answer.mode,'unavailable');
  assert.doesNotMatch(untouched.body,/Учебная аренда|100001/u);

  const rentPayment=(r:{rows:{label:string;payment:unknown}[]})=>r.rows.find(x=>x.label==='Учебная аренда')?.payment;
  const beforeLinked=await stats(),mixed=await go(request,cookie,true);
  assert.equal(mixed.statusCode,200,mixed.body);
  assert.deepEqual(rentPayment(mixed.json()),{kind:'some_verified_links',observedMinor:'40000'});
  assert.deepEqual(await stats(),beforeLinked);
  // One owner has more unrelated physical rows than the old whole-graph
  // cap. The exact linked payment still has the original independently
  // obtained fingerprint from the unmodified ordinary matching flow.
  const broadRevision=await within(own,async(db,w)=>{
   await obligationChange(db,own,{kind:'unlink',generation:w.generation,id:rentId,revision:'0',dueDate:today,operationId:ownState.staleId});
   await db.query(`WITH wanted AS MATERIALIZED(
    SELECT gen_random_uuid() AS transaction_id,gen_random_uuid() AS observation_id FROM generate_series(1,600)
   ), operations AS (
    INSERT INTO finance.transaction(user_id,id,source_observation_id,semantics)
    SELECT $1,w.transaction_id,w.observation_id,$4::jsonb FROM wanted w RETURNING id,source_observation_id
   ), observations AS (
    INSERT INTO finance.source_observation(user_id,id,transaction_id,account_id,operation_date,amount_minor,currency,
     source_kind,merchant_text,description,bank_category,versions)
    SELECT $1,source_observation_id,id,$2,$3::jsonb,-900000,'RUB','purchase','Unrelated fixture','Private outside scope','', $5::jsonb
    FROM operations RETURNING id
   )
   INSERT INTO finance.observation_account(user_id,observation_id,account_id) SELECT $1,id,$2 FROM observations`,
   [own,accountId,{precision:'day',date:shift(today,-60)},initialSemantics('purchase','Private outside scope','-900000'),
    {parser:'synthetic-n39',normalizer:'1',sanitizer:'1'}]);
   return (await db.query('UPDATE finance.workspace SET revision=revision+1 WHERE user_id=$1 RETURNING revision::text',[own])).rows[0].revision as string;
  });
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.transaction WHERE user_id=$1',[own])).rows[0].n,602);
  const beforeFresh=await stats();
  assert.equal((await go(request,cookie,true)).statusCode,409);
  const freshRequest={...request,dataRevision:broadRevision},fresh=await go(freshRequest,cookie,true);
  assert.equal(fresh.statusCode,200,fresh.body);
  assert.equal(fresh.headers['cache-control'],'no-store');
  assert.deepEqual(rentPayment(fresh.json()),{kind:'verified_links_only',observedMinor:'40000',uncoveredByVerifiedPaymentsMinor:'60001'});
  assert.equal(fresh.json().historicalForecast,'not_evaluated');assert.equal(fresh.json().referenceEligible,false);
  assert.match(fresh.json().notice,/не означает долг/u);
  for(const withheld of [ownState.linkedId,ownState.staleId,accountId,'totalMinor','Private outside scope','900000','Чужая'])
   assert.equal(fresh.body.includes(withheld),false);
  assert.deepEqual(targetedReads.at(-1),[ownState.linkedId]);
  for(const session of [undefined,otherCookie]){
   const denied=await go(freshRequest,session,true);
   assert.equal(denied.statusCode,session?409:401);assert.equal(denied.body.includes('60001'),false);
  }
  assert.deepEqual(await stats(),beforeFresh);

  // The documented projection cap produces no prefix, total, or implicit zero.
  const large=await within(own,async(db,w)=>{
   for(let i=0;i<3;i++)await obligationChange(db,own,{kind:'save',generation:w.generation,id:randomUUID(),revision:null,enabled:true,
    entry:{...once('Проверка лимита '+i,'mandatory','confirmed','1',today),repeat:'days',interval:1,endDate:shift(today,89)}});
   return financeView(db,own);
  });
  assert.equal((await go(request,cookie)).statusCode,409,'old data revision before verified read');
  const capped=await go({...request,...await chat(cookie),dataRevision:large.revision,text:'Покажи предстоящие платежи на ближайшие 90 дней'},cookie);
  assert.equal(capped.statusCode,409,capped.body);assert.equal(capped.json().code,'projection_unavailable');
  assert.equal(calls,0);
 }finally{await probe.close();await off?.close();await ordinary?.close();await pg.close();}
});
