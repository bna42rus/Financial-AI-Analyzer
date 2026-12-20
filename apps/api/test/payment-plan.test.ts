import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import type {PaymentPlan,PaymentPlanEntry} from '../../../packages/analyzer/src/payment-plan.ts';
import {postgresFixture} from './postgres.ts';
import {syntheticOperations} from './operations-fixture.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import {hashPassword,token} from '../src/crypto.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>,server:Awaited<ReturnType<typeof createServer>>;
const origin='https://app.example.test',password='Synthetic payment plan password 123!',first='plan-first',second='plan-second';
let cookie1:string,cookie2:string;
async function seed(id:string){
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic user',$2,true,now(),now())",[id,id+'@example.test']);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[randomUUID(),id,await hashPassword(password)]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
 const login=await post('/auth/sign-in/email',{email:id+'@example.test',password},'');
 assert.equal(login.statusCode,200,login.body);
 return login.cookies.map(c=>c.name+'='+c.value).join('; ');
}
before(async()=>{
 pg=await postgresFixture({beforePaymentPlanMigration:true});
 server=await createServer({profile:'finance',pool:pg.finance,baseURL:'https://api.example.test',origin,authSecret:token(),wrappingKey:randomBytes(32),environment:'test'});
 cookie1=await seed(first);cookie2=await seed(second);
});
after(async()=>{await server?.close();await pg?.close();});

function post(url:string,payload:Record<string,unknown>,cookie=cookie1){
 return server.fastify.inject({method:'POST',url,payload,headers:{origin,cookie,'content-type':'application/json'}});
}
const read=(from:string,through:string,cookie=cookie1)=>post('/finance/payment-plan',{from,through},cookie);
const change=(payload:Record<string,unknown>,cookie=cookie1)=>post('/finance/payment-plan-change',payload,cookie);
async function plan(from:string,through:string,cookie=cookie1){
 const response=await read(from,through,cookie);assert.equal(response.statusCode,200,response.body);
 return response.json<PaymentPlan>();
}
async function ok(payload:Record<string,unknown>){
 const response=await change(payload);assert.equal(response.statusCode,200,response.body);
}
const item:PaymentPlanEntry={kind:'outflow',amountMinor:'125001',title:'Аренда',comment:'Синтетическая запись',date:'2024-01-31',repeat:'once',endDate:null};
const newYear=()=>new Date().getUTCFullYear()+2;

test('authenticated exact independent storage, isolation, migration and reset',async()=>{
 const year=newYear(),day=year+'-01-31';
 assert.equal((await read(day,day,'')).statusCode,401);
 const book=await post('/finance/obligations',{kind:'list'});
 assert.equal(book.statusCode,200,book.body);
 const {generation}=book.json();
 const legacy={label:'Старое обязательство',kind:'mandatory',certainty:'confirmed',amountRubles:'10',firstDate:day,repeat:'once'};
 const old=await post('/finance/obligations-change',{kind:'save',generation,id:randomUUID(),revision:null,enabled:true,entry:legacy});
 assert.equal(old.statusCode,200,old.body);
 const db=await pg.finance.connect();
 try{
  await db.query('BEGIN');await prepareFinance(db,first);
  const account=randomUUID();
  await acceptAccount(db,first,importEpoch(await financeView(db,first)),{id:account,bankId:'tbank',systemName:'Synthetic plan account',type:'bank_account'});
  const view=await financeView(db,first);
  await syntheticOperations(db,first,1,account,view.categories.find(c=>c.name==='Продукты'&&!c.parentId)!.id);
  await db.query('COMMIT');
 }finally{db.release();}
 await pg.owner.query('UPDATE finance.workspace SET bank_events_repaired=false WHERE user_id=$1',[first]);
 const unchanged=()=>pg.owner.query(`SELECT
  (SELECT jsonb_agg(to_jsonb(t)) FROM finance.transaction t WHERE user_id=$1) AS operations,
  (SELECT jsonb_agg(to_jsonb(t)) FROM finance.obligation t WHERE user_id=$1) AS obligations,
  (SELECT bank_events_repaired FROM finance.workspace WHERE user_id=$1) AS ledger_prepared,
  (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1) AS usage,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1) AS reservations`,[first]).then(result=>result.rows[0]);
 const snapshot=await unchanged();
 await pg.owner.query(await readFile(new URL('../../../packages/database/migrations/0075_payment_plan.sql',import.meta.url),'utf8'));
 assert.deepEqual(await unchanged(),snapshot);
 const {events,upcoming}=await plan(day,day);
 assert.deepEqual(events,[]);assert.deepEqual(upcoming,[]);
 const id=randomUUID(),income=randomUUID(), entry={...item,date:day,amountMinor:'9007199254740993'};
 const save={kind:'create',generation,id,entry};
 assert.equal((await change(save,'')).statusCode,401);
 await ok(save);await ok(save);
 await ok({...save,id:income,entry:{...item,date:day,kind:'inflow',title:'Зарплата'}});
 assert.equal((await change({...save,id:randomUUID(),entry:{...entry,amountMinor:'9223372036854775808'}})).statusCode,400);
 assert.equal((await change({...save,id:randomUUID(),entry:{...entry,amountMinor:'1\n'}})).statusCode,400);
 assert.equal((await change({...save,id:randomUUID(),entry:{...entry,amountMinor:'0'}})).statusCode,400);
 assert.equal((await change({...save,id:randomUUID(),entry:{...entry,date:year+'-02-30'}})).statusCode,400);
 const saved=await plan(day,day);
 assert.equal(saved.events.length,2);
 assert.equal(saved.events.find(event=>event.id===id)?.amountMinor,'9007199254740993');
 assert.deepEqual(saved.upcoming.map(event=>event.id).sort(),[id,income].sort());
 const other=await plan(day,day,cookie2);
 assert.deepEqual(other.events,[]);assert.deepEqual(other.upcoming,[]);
 const remove={kind:'delete',generation:other.generation,id,revision:'0',occurrenceDate:day,scope:'single'};
 assert.equal((await change(remove,cookie2)).statusCode,409);
 const foreign=await pg.finance.connect();
 try{
  await foreign.query('BEGIN');
  await foreign.query("SELECT set_config('app.user_id',$1,true)",[second]);
  assert.equal((await foreign.query('SELECT id FROM finance.payment_plan_series WHERE id=$1',[id])).rowCount,0);
  assert.equal((await foreign.query('DELETE FROM finance.payment_plan_series WHERE id=$1',[id])).rowCount,0);
  await foreign.query('ROLLBACK');
 }finally{foreign.release();}
 assert.deepEqual(await unchanged(),snapshot);
 const epoch=await server.fastify.inject({method:'GET',url:'/finance/epoch',headers:{origin,cookie:cookie1}});
 const actionId=randomUUID(),preview=await post('/finance/preview',{actionId,generation,revision:epoch.json().revision,
  intent:{kind:'reset_financial',keepCategories:true,keepRules:true,keepInterface:true}});
 assert.equal(preview.statusCode,200,preview.body);
 assert.equal(preview.json().impact.details.counts.paymentPlan,2);
 await ok({kind:'edit',generation,id,revision:'0',occurrenceDate:day,scope:'single',entry:{...entry,title:'Уточнение'}});
 const stale=await post('/finance/commit',{actionId,confirmReset:true});
 assert.equal(stale.statusCode,409,stale.body);
 const nextAction=randomUUID();
 const fresh=await post('/finance/preview',{actionId:nextAction,generation,revision:epoch.json().revision,
  intent:{kind:'reset_financial',keepCategories:true,keepRules:true,keepInterface:true}});
 assert.equal(fresh.statusCode,200,fresh.body);
 const reset=await post('/finance/commit',{actionId:nextAction,confirmReset:true});
 assert.equal(reset.statusCode,200,reset.body);
 assert.deepEqual((await plan(day,day)).events,[]);
});

test('one occurrence can move or disappear, a split retains history and calendar anchors',async()=>{
 const year=newYear(),jan=year+'-01-31',feb=year+'-02-'+(new Date(Date.UTC(year,2,0)).getUTCDate()),mar=year+'-03-31';
 const id=randomUUID(),newId=randomUUID(),{generation}=await plan(jan,jan);
 await ok({kind:'create',generation,id,entry:{...item,date:'2024-01-31',repeat:'monthly'}});
 const original=(await plan('2024-02-01','2024-03-01')).events;
 assert.deepEqual(original.map(event=>event.date),['2024-02-29']);
 assert.deepEqual((await plan(feb,mar)).events.map(event=>event.date),[feb,mar]);
 assert.equal((await change({kind:'delete',generation,id,revision:'0',occurrenceDate:'2024-02-29',scope:'following'})).statusCode,409);
 await ok({kind:'edit',generation,id,revision:'0',occurrenceDate:jan,scope:'single',entry:{...item,date:year+'-02-01',title:'Другая дата'}});
 assert.deepEqual((await plan(jan,jan)).events,[]);
 const moved=(await plan(year+'-02-01',feb)).events;
 assert.deepEqual(moved.map(event=>event.date),[year+'-02-01',feb]);assert.equal(moved[0]?.occurrenceDate,jan);
 await ok({kind:'delete',generation,id,revision:'1',occurrenceDate:jan,scope:'single'});
 assert.deepEqual((await plan(year+'-02-01',feb)).events.map(event=>event.date),[feb]);
 await ok({kind:'edit',generation,id,newId,revision:'2',occurrenceDate:feb,scope:'following',entry:{...item,date:feb,repeat:'monthly',amountMinor:'2500'}});
 assert.deepEqual((await plan(feb,mar)).events.map(event=>[event.id,event.date,event.amountMinor]),[[newId,feb,'2500'],[newId,mar,'2500']]);
 const apr=year+'-04-30';
 await ok({kind:'delete',generation,id:newId,revision:'0',occurrenceDate:apr,scope:'following'});
 assert.deepEqual((await plan(mar,apr)).events.map(event=>event.date),[mar]);
 assert.deepEqual((await plan('2024-02-01','2024-03-01')).events.map(({date,amountMinor})=>({date,amountMinor})),original.map(({date,amountMinor})=>({date,amountMinor})));
 assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.payment_plan_series WHERE user_id=$1',[first])).rows[0].n,2);
});
