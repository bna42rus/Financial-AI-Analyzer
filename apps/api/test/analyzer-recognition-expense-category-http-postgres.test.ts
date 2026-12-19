import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID} from 'node:crypto';
import test from 'node:test';
import Fastify from 'fastify';
import type {PoolClient} from 'pg';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {analyzerAccess} from '../src/analyzer-access.ts';
import {calculateAnalyzerQuery} from '../src/analyzer.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {current,makeAuth} from '../src/auth.ts';
import {envelope,hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,acceptObservation,editFinance,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile,financialTimezone} from '../src/finance-profile.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {expenseCategoryDisplayVersion,readRecognitionExpenseCategory} from '../src/analyzer-recognition-expense-category-read.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {createServer} from '../src/server.ts';
import {fields,HttpError} from '../src/types.ts';
import type {Config} from '../src/types.ts';
import {yandexCatalogWithNameEvidence} from '../src/yandex-runtime.ts';
import {postgresFixture} from './postgres.ts';

// This route lives only in this test's Fastify instance. Real login cookies,
// finance API role, owner/access fences, catalogue, statement rows and money
// executor; no C10 claim/publication or production feature is installed.
test('local HTTP diagnostic observes one authenticated expense-root predicate, without publishing an exact zero',async()=>{
 const pg=await postgresFixture(),probe=Fastify({bodyLimit:8192,logger:false});
 const a='synthetic-cat-'+randomUUID(),b='synthetic-cat-'+randomUUID();
 const email=(id:string)=>id+'@example.test',password='Synthetic expense category check 89!';
 const origin='https://app.example.test',host='https://api.example.test',key=randomBytes(32);
 const label='Ёлки и подарки',leafLabel='Ёлочные игрушки',other='Кинотеатр',empty='Домашняя библиотека';
 const cat=randomUUID(),leaf=randomUUID(),otherId=randomUUID(),emptyId=randomUUID(),foreignCategory=randomUUID(),account=randomUUID();
 const text='Сумма расходов за январь 2024 в категории «'+label+'»?';
 let main:Awaited<ReturnType<typeof createServer>>|undefined,providerCalls=0,observed:Awaited<ReturnType<typeof readRecognitionExpenseCategory>>|undefined;
 const provider=createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw new Error('FORBIDDEN_PROVIDER_CALL');},
  {projectId:'test/category-scope-local-http',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'},
  [email(a),email(b)]);
 const config:Config={profile:'finance',pool:pg.finance,baseURL:host,origin,authSecret:token(),wrappingKey:key,
  environment:'test',assistantProvider:provider,analyzerNextEmails:[email(a)]};
 const within=async<T>(id:string,action:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();
  try{await db.query('BEGIN');await prepareFinance(db,id);const v=await action(db);await db.query('COMMIT');return v;}
  catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
 };
 const budget=()=>recognitionWorkBudget(performance.now()+5000,()=>performance.now());
 try{
  for(const id of [a,b]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic category actor',$2,true,now(),now())",[id,email(id)]);
   await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
   await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"limit":1000,"source":"override"}')`,[id]);
   await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',1000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
   await within(id,db=>financeProfile(db,id,{timezone:'Europe/Moscow',followsDevice:false}));
  }
  const add=async(db:PoolClient,date:{precision:'day';date:string}|{precision:'instant';instant:string;sourceOffsetMinutes:number},
   amountMinor:string,categoryId:string,subcategoryId:string|null=null)=>{
   const before=await financeView(db,a);
   const {transactionId}=await acceptObservation(db,a,importEpoch(before),randomUUID(),null,
    {accountId:account,operationDate:date,postedDate:null,amountMinor,currency:'RUB',merchantText:'Синтетический продавец',
     description:'Приватный синтетический текст',bankCategory:'Учебные расходы',bankRefHmac:null,
     versions:{parser:'synthetic-expense-category-1',normalizer:'1',sanitizer:'1'}},'purchase');
   const once=await financeView(db,a);
   await editFinance(db,a,{actionId:randomUUID(),generation:once.generation,revision:once.revision,
    intent:{kind:'operation',id:transactionId,patch:{role:'expense',categoryId,subcategoryId}}});
   return transactionId;
  };
  const expected=await within(a,async db=>{
   const initial=await financeView(db,a);
   await acceptAccount(db,a,importEpoch(initial),{id:account,bankId:'tbank',type:'bank_account',systemName:'Синтетический счёт'});
   for(const [id,name,parent] of [[cat,label,null],[leaf,leafLabel,cat],[otherId,other,null],[emptyId,empty,null]] as const)
    await db.query("INSERT INTO finance.category(user_id,id,name,role,parent_id) VALUES($1,$2,$3,'expense',$4)",[a,id,name,parent]);
   const jan1=await add(db,{precision:'day',date:'2024-01-03'},'-12001',cat);
   const jan2=await add(db,{precision:'day',date:'2024-01-15'},'-399',cat,leaf);
   const out=await add(db,{precision:'day',date:'2024-02-01'},'-90399',cat);
   const otherRow=await add(db,{precision:'day',date:'2024-01-31'},'-55000',otherId);
   return {jan1,jan2,out,otherRow,workspace:await financeView(db,a)};
  });
  // The new scoped witness must neither reinterpret a period-only
  // selection as scoped nor enable the legacy observer for a category filter.
  await within(a,async db=>{
   const range={from:'2024-01-01',through:'2024-01-31'} as const;
   const opts={mode:'deterministic',periodFromQuestion:true,followUp:false,timezone:'Europe/Moscow'} as const;
   const query={name:'query_finances',grouping:'none',comparison:'none',metric:'expenses'} as const;
   let old=0,newScoped=0;
   const observe={observeMetricContributors:()=>{old++;},observeExpenseCategoryContributors:()=>{newScoped++;}};
   await calculateAnalyzerQuery(db,a,{...query,filter:range},new Date(),{...opts,...observe});
   assert.deepEqual([old,newScoped],[1,0]);
   await calculateAnalyzerQuery(db,a,{...query,filter:{...range,categoryIds:[cat,otherId]}},new Date(),{...opts,...observe});
   assert.deepEqual([old,newScoped],[1,0]);
   await calculateAnalyzerQuery(db,a,{...query,filter:{...range,categoryIds:[cat]}},new Date(),{...opts,...observe});
   assert.deepEqual([old,newScoped],[1,1]);
  });
  const foreign=await within(b,async db=>{
   await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,'Чужая закрытая категория','expense')",[b,foreignCategory]);
   return financeView(db,b);
  });
  main=await createServer(config,createRecognitionHttpTestRuntime());
  const login=async(id:string)=>{
   const r=await main!.fastify.inject({method:'POST',url:'/auth/sign-in/email',remoteAddress:'192.0.2.92',
    headers:{origin},payload:{email:email(id),password}});
   assert.equal(r.statusCode,200,r.body);return r.cookies.map(c=>c.name+'='+c.value).join('; ');
  };
  const cookie=await login(a),foreignCookie=await login(b),seal=envelope(key);
  probe.post('/local-test/expense-category',async(req,reply)=>{
   reply.header('cache-control','no-store');
   let source:RecognitionExtractionSource|undefined;
   const db=await pg.finance.connect();
   try{
    await db.query('BEGIN');
    if(req.headers.origin!==origin)throw new HttpError(403,'ORIGIN_REQUIRED');
    const session=await current(makeAuth(config,db,seal),req);
    if(!session?.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
    const body=fields(req,['text','generation','revision']);
    if(typeof body.text!=='string'||body.text.length===0||body.text.length>2000)throw new HttpError(400,'INVALID_REQUEST');
    const ownerId=session.user.id,text=body.text;
    const workspace=await prepareFinance(db,ownerId);
    if(!await analyzerAccess(db,ownerId,session.user.email,provider))throw new HttpError(403,'FINANCE_ACCESS_REQUIRED');
    if(body.generation!==workspace.generation||body.revision!==String(workspace.revision))throw new HttpError(409,'FINANCE_CHANGED');
    const timezone=await financialTimezone(db,ownerId);
    assert.ok(timezone);const now=new Date();profileCalendar(now,timezone);
    const access=(await db.query('SELECT epoch::text AS epoch FROM identity.security_state WHERE user_id=$1',[ownerId])).rows[0];
    const basis={ownerId,generation:workspace.generation,dataRevision:String(workspace.revision),accessRevision:access.epoch as string,
     asOf:now.toISOString(),timezone,globalRevision:0,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
    const b=budget();
    observed=await readRecognitionExpenseCategory({basis,within:action=>action(db),async readRecognitionExtraction(){
     const issued=issueRecognitionCatalogSource({requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},
      text,await yandexCatalogWithNameEvidence(db,ownerId),b);
     if(issued.status==='issued')source=issued.source;
     return issued;
    }},b);
    await db.query('COMMIT');
    return observed.status==='observed'?{status:observed.status,display:observed.display}:observed;
   }catch(error){await db.query('ROLLBACK');
    if(error instanceof HttpError)return reply.code(error.status).send({code:error.code});
    throw error;
   }finally{if(source)retireRecognitionExtractionSource(source);db.release();}
  });
  const send=(question:string,session=cookie,ws:{generation:string;revision:string}=expected.workspace,extra={})=>probe.inject({
   method:'POST',url:'/local-test/expense-category',headers:{origin,cookie:session},
   payload:{text:question,generation:ws.generation,revision:ws.revision,...extra},
  });
  assert.equal((await send(text,'')).statusCode,401);
  assert.equal((await send(text,foreignCookie)).statusCode,409,'same cookie cannot borrow another account generation');
  const unrelated=await send(text,foreignCookie,foreign);
  assert.equal(unrelated.statusCode,200,unrelated.body);
  assert.deepEqual(unrelated.json(),{status:'unavailable',reason:'source_unproved'});
  const own=await send(text);assert.equal(own.statusCode,200,own.body);assert.equal(own.headers['cache-control'],'no-store');
  assert.deepEqual(own.json(),{status:'observed',display:{version:expenseCategoryDisplayVersion,quality:'observed',
   label,from:'2024-01-01',through:'2024-01-31',count:2,unit:'RUB',totalMinor:'12400'}});
  const proof=observed as Awaited<ReturnType<typeof readRecognitionExpenseCategory>>|undefined;
  assert.ok(proof?.status==='observed');
  assert.deepEqual([...proof.contributors].sort(),[expected.jan1,expected.jan2].sort());
  assert.deepEqual(proof.dependencies,[expected.jan1,expected.jan2].sort());
  for(const privateField of [cat,leaf,account,expected.jan1,expected.jan2,'Синтетический продавец','Приватный синтетический текст'])
   assert.equal(own.body.includes(privateField),false);
  assert.equal((await send(text,cookie,expected.workspace,{categoryId:cat})).statusCode,400);
  const knownEmpty=await send(text.replace(label,empty));assert.equal(knownEmpty.statusCode,200,knownEmpty.body);
  assert.deepEqual(knownEmpty.json(),{status:'unavailable',reason:'amount_unverified'});
  for(const wrong of [
   text.replace(label,cat),text.replace(label,leafLabel),text.replace(label,'Чужая закрытая категория'),
   text.replace('в категории','по категории'),text+' И включи категорию «Кинотеатр».',
   text.replace('январь 2024','февраль 2080'),text.replace('январь 2024','31 февраля 2024'),
  ]){
   const r=await send(wrong);
   assert.equal(r.statusCode,200,r.body);assert.deepEqual(r.json(),{status:'unavailable',reason:'source_unproved'},wrong);
  }
  // Existing C10 cannot accidentally activate the new adapter.
  const real=await main.fastify.inject({method:'POST',url:'/local-test/expense-category',headers:{origin,cookie},
   payload:{text,generation:expected.workspace.generation,revision:expected.workspace.revision}});
  assert.equal(real.statusCode,404);
  const revised=await within(a,async db=>{
   await add(db,{precision:'instant',instant:'2024-01-31T22:00:00.000Z',sourceOffsetMinutes:0},'-12500',cat);
   return financeView(db,a);
  });
  assert.equal((await send(text)).statusCode,409);
  const calendar=await send(text,cookie,revised);
  assert.equal(calendar.statusCode,200,calendar.body);
  assert.deepEqual(calendar.json(),{status:'unavailable',reason:'calendar_unverified'});
  assert.equal(providerCalls,0);
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.assistant_run WHERE user_id IN ($1,$2)',[a,b])).rows[0].n,0);
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id IN ($1,$2)',[a,b])).rows[0].n,0);
 }finally{await Promise.all([probe.close(),main?.close()]);await pg.close();}
});
