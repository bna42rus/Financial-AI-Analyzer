/** Shared authentic local comparison fixture. Importing it never starts a server or database. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import type {TestContext} from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import type {PoolClient} from 'pg';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,editFinance,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {seedSyntheticMetricStatementWindow} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const address='127.0.0.1';
export const origin='http://127.0.0.1:43096',task='/finance/analyzer-task',state='/finance/analyzer-state';
export const labels=['Общая категория','Только январь','Только март','Учебная ёлка','Учебная елка'] as const;
type Runtime=Parameters<typeof createServer>[1];
type DB=Awaited<ReturnType<typeof postgresFixture>>;
type Person=ReturnType<typeof actor>;
type Calendar=ReturnType<typeof syntheticRecognitionCalendar>;
export type ComparisonFixtureWindow=Readonly<{from:string;through:string;day:string}>;
export type Pin=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
export type Wire=Readonly<{status:number;value:unknown;cookie:string}>;
const actor=()=>{const id='d53-category-compare-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};};
const window=(ym:string,n:number)=>({from:ym+'-01',through:ym+'-'+n,day:ym+'-15'});
export const jan=window('2024-01',31),feb=window('2024-02',29),mar=window('2024-03',31),may=window('2024-05',31),june=window('2024-06',30),
 july=window('2024-07',31),oct=window('2026-10',31),nov=window('2026-11',30);
export const next=(b:Pin,text:string):Pin=>({...b,id:randomUUID(),text});
export const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
export const normalized=(text:string)=>text.replace(/[\u00a0\u202f]/gu,' ');

async function prepareActor(pg:DB,a:Person){
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic comparison',$2,true,now(),now())",[a.id,a.email]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-auth',a.id,await hashPassword(a.password)]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[a.id]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[a.id]);
 await withinSyntheticCreditActor(pg,a.id,async db=>{await prepareFinance(db,a.id);await financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false});});
}
async function emptyCertificates(db:PoolClient,owner:string,authority:Calendar,w:ComparisonFixtureWindow){
 const state=await financeView(db,owner),batch=randomUUID();
 await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')",[owner,batch,state.generation,randomUUID()]);
 const seeds:Parameters<Calendar['record']>[3][number][]=[];
 for(const [i,a] of state.accounts.entries()){
  const file=randomUUID();
  await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
   statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
   VALUES($1,$2,$3,$4,$5,$6,0,false,$7,$8,'operation',0,true,$9)`,[owner,file,batch,i+1,a.bankId,file.replace(/-/gu,'').repeat(2),w.from,w.through,a.id]);
  seeds.push({fileId:file,accountId:a.id,from:w.from,through:w.through,rows:[]});
 }
 assert.equal(seeds.length,2);
 await authority.record(db,owner,state.generation,seeds);
 return seeds.map(s=>s.fileId).sort();
}

export async function setupIsolatedComparisonHttp(t:TestContext){
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),owner=actor(),foreign=actor();
 const apps=new Set<Awaited<ReturnType<typeof createServer>>>();
 t.after(async()=>{try{await Promise.all([...apps].map(a=>a.close()));}finally{await pg.close();}});
 for(const a of [owner,foreign])await prepareActor(pg,a);
 let outbound=0;
 const provider=()=>createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},{
  projectId:'test/d53-immutable-category-comparison',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25',
 });
 const warm=provider(),calendar=syntheticRecognitionCalendar(warm);
 const config:Config={profile:'finance',pool:pg.finance,environment:'test',baseURL:origin,origin,authSecret:token(),wrappingKey:randomBytes(32),
  assistantProvider:warm};
 async function start(runtime:Runtime,p=warm,subject=owner,port=0){
  const app=await createServer({...config,assistantProvider:p,analyzerNextEmails:[subject.email]},runtime);apps.add(app);
  const target=await app.fastify.listen({host:address,port});
  assert.equal(new URL(target).hostname,address);
  return {target,post:(path:string,body:object,cookie='')=>post(target,path,body,cookie),
   close:async()=>{await app.close();apps.delete(app);}};
 }
 return {pg,owner,foreign,provider,warm,calendar,start,outbound:()=>outbound};
}
export async function setupCategoryComparisonHttp(t:TestContext){
 const live=await setupIsolatedComparisonHttp(t);
 const {pg,owner,calendar}=live;
 const snapshot=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  const epoch=importEpoch(await financeView(db,owner.id));
  for(const [i,bankId] of ['tbank','sber'].entries())await acceptAccount(db,owner.id,epoch,
   {id:randomUUID(),bankId,systemName:'Синтетический счёт '+i,type:'bank_account'});
  const ids:string[]=labels.map(()=>randomUUID());
  for(const [i,id] of ids.entries())await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[owner.id,id,labels[i]]);
  async function seed(w:ComparisonFixtureWindow,entries:readonly (readonly [string,number])[],cert:'all'|'one'='all'){
   const book=await seedSyntheticMetricStatementWindow(db,owner.id,calendar,w,cert,entries.map(([amountMinor])=>
    ({amountMinor,kind:BigInt(amountMinor)>0n?'refund':'purchase',role:'expense',merchantText:'Учебный продавец'})));
   for(const [i,id] of book.transactionIds.entries()){
    const current=await financeView(db,owner.id);
    await editFinance(db,owner.id,{actionId:randomUUID(),generation:current.generation,revision:current.revision,
     intent:{kind:'operation',id,patch:{categoryId:ids[entries[i]![1]]!,subcategoryId:null}}});
   }
   return book;
  }
  const base=await seed(jan,[['-60001',0],['10490',0],['-60601',1]]);
  const target=await seed(mar,[['-80003',0],['-20019',2]]);
  const zero=await emptyCertificates(db,owner.id,calendar,feb);
  const a=await seed(may,[['-7312',3]]);
  const b=await seed(june,[['-10323',4]]);
  const partial=await seed(july,[['-48201',0]],'one');
  const namedInArchive=(await financeView(db,owner.id)).categories.find(c=>c.name==='Еда вне дома'&&!c.parentId);
  assert.ok(namedInArchive,'frozen named-scope control must have a genuine owned category');
  const namedIndex=ids.length;ids.push(namedInArchive.id);
  const historicBase=await seed(oct,[['-33332',namedIndex],['-833',1]]);
  const historicTarget=await seed(nov,[['-51117',namedIndex],['-19783',2]]);
  const w=await financeView(db,owner.id);
  return {generation:w.generation,ids,base,target,zero,a,b,partial,historicBase,historicTarget};
 });
 return {...live,snapshot};
}
async function post(target:string,path:string,body:object,cookie=''):Promise<Wire>{
 const request=await fetch(target+path,{method:'POST',signal:AbortSignal.timeout(10_000),redirect:'error',
  headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 return {status:request.status,value:await request.json(),cookie:request.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')};
}
export type Server=Awaited<ReturnType<Awaited<ReturnType<typeof setupCategoryComparisonHttp>>['start']>>;
export async function signIn(s:Server,p:Person){
 const r=await s.post('/auth/sign-in/email',{email:p.email,password:p.password});
 assert.equal(r.status,200,JSON.stringify(r.value));assert.ok(r.cookie);return r.cookie;
}
export async function opening(s:Server,cookie:string,generation:string,text:string):Promise<Pin>{
 const chat=await s.post('/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);
 assert.equal(chat.status,200,JSON.stringify(chat.value));const row=obj(chat.value);
 assert.equal(typeof row.id,'string');assert.equal(typeof row.chatEpoch,'string');
 return {id:randomUUID(),chatId:row.id as string,chatEpoch:row.chatEpoch as string,generation,globalRevision:0,text};
}
