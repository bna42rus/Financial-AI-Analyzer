import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {after,before,test} from 'node:test';
import type {PoolClient} from 'pg';
import {rubAmount,tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {reserveCost} from '../src/analyzer-cost.ts';
import type {CostIdentity,CostPolicy} from '../src/analyzer-cost.ts';
import {customerAiBudget} from '../src/customer-ai-budget.ts';
import {postgresFixture} from './postgres.ts';
import {syntheticSharedMonthlyAuthority} from './recognition-shared-monthly-cost-authority.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>;
const model='synthetic-d45-1';
const tariff={currency:'RUB',version:'synthetic-d45-price-1',inputRubPerMillion:'1000',outputRubPerMillion:'0.001'} as const;
function policy(tag:string):CostPolicy{
 return {projectId:'test/shared-cost-'+tag,projectPeriodStart:'2026-01-01T00:00:00Z',projectPeriodEnd:'2099-01-01T00:00:00Z',
  projectLimitRub:'1000',price:{...tariff}};
}
function call(tag:string,step:CostIdentity['step'],inputTokens:number,outputTokens=0,requestId=randomUUID()){
 const p=policy(tag);
 return {requestId,step,policy:p,bound:{inputTokens,outputTokens,modelVersion:model},fingerprint:'a'.repeat(64),
  anchorAt:p.projectPeriodStart,periodStart:p.projectPeriodStart};
}
const usage=(inputTokens:number,outputTokens=0)=>({kind:'reported' as const,usage:{inputTokens,outputTokens,modelVersion:model}});
const unknown={kind:'unknown' as const};
const notSent={kind:'proved_not_sent' as const};
const actor=(name:string)=>'shared-cost-'+name;
const authority=(name:string)=>syntheticSharedMonthlyAuthority(pg.finance,actor(name));

before(async()=>{pg=await postgresFixture();});
after(async()=>await pg?.close());
async function seed(owner:string){
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic budget actor',$2,true,now(),now())",[owner,owner+'@example.test']);
 await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[owner]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":10000}')`,[owner]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[owner]);
}
async function within<T>(owner:string,fn:(db:PoolClient)=>Promise<T>){
 const db=await pg.finance.connect();
 try{await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[owner]);const result=await fn(db);
  await db.query('COMMIT');return result;
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
async function addNative(owner:string,arg:ReturnType<typeof call>){
 return within(owner,async db=>{
  await db.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,usage_state)
   VALUES($1,$2,$3,$4,'sent','synthetic-test-native',$5,'not_sent')`,[owner,arg.requestId,arg.step,arg.fingerprint,arg.bound.modelVersion]);
  await reserveCost(db,{userId:owner,requestId:arg.requestId,step:arg.step,anchorAt:arg.anchorAt,periodStart:arg.periodStart},arg.policy,arg.bound);
 });
}
async function requestCount(owner:string){
 return (await pg.owner.query<{n:string}>('SELECT count(*)::text AS n FROM commerce.analyzer_request WHERE user_id=$1',[owner])).rows[0]!.n;
}

test('native split admits both 60 RUB holds; test-only joined authority admits one across two projects and isolates the other owner',async()=>{
 const split=actor('split'),joined=actor('joined'),external=actor('other');
 for(const owner of [split,joined,external])await seed(owner);
 const classification=call('split-class','classification',60_000),assistant=call('split-assistant','assistant_0',60_000);
 await addNative(split,assistant);await addNative(split,classification);
 const existing=await authority('split').observe();
 assert.equal(existing.lanes.assistant.reserved,rubAmount('60'));
 assert.equal(existing.lanes.classification.reserved,rubAmount('60'));
 assert.equal(existing.occupied,rubAmount('120'));
 assert.equal(existing.remaining,0n);
 assert.equal((await within(split,db=>customerAiBudget(db,split))).remaining,4000,'classification does not debit customer allowance');
 const main=authority('joined'),peer=authority('joined');
 // Both connections are actually queued on this actor's lock before
 // release. This proves contention, not just two promises scheduled in JS.
 const control=await pg.finance.connect();
 let results:Promise<PromiseSettledResult<Awaited<ReturnType<typeof main.reserve>>>[]>|undefined;
 try{
  await control.query('BEGIN');
  await control.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['synthetic-shared-ai-monthly-budget:'+joined]);
  results=Promise.allSettled([main.reserve(call('join-assistant','assistant_0',60_000)),peer.reserve(call('join-class','classification',60_000))]);
  let concurrent=0;
  for(let i=0;i<100&&concurrent<2;i++){
   concurrent=(await pg.owner.query<{n:number}>(`SELECT count(DISTINCT pid)::int AS n FROM pg_stat_activity
    WHERE datname=current_database() AND usename='finance_api' AND wait_event_type='Lock' AND wait_event='advisory'
    AND query LIKE 'SELECT pg_advisory_xact_lock(hashtextextended%'`)).rows[0]!.n;
   if(concurrent<2)await new Promise(r=>setTimeout(r,10));
  }
  assert.equal(concurrent,2);
 }finally{await control.query('ROLLBACK');control.release();}
 const settled=await results;
 assert.ok(settled);
 assert.equal(settled.filter(x=>x.status==='fulfilled').length,1);
 assert.ok(settled.some(x=>x.status==='rejected'&&/SYNTHETIC_SHARED_COST_EXHAUSTED/u.test(x.reason?.message)));
 assert.equal(await requestCount(joined),'1','the losing transaction creates no unmetered request');
 const one=await main.observe();
 assert.equal(one.reserved,rubAmount('60'));assert.equal(one.charged,0n);
 assert.equal(one.remaining,rubAmount('40'));
 assert.equal((await authority('other').observe()).occupied,0n);
 assert.equal((await authority('other').reserve(call('other','classification',100_000))).quote,rubAmount('100'));
 assert.equal((await main.observe()).occupied,rubAmount('60'));
 await assert.rejects(syntheticSharedMonthlyAuthority(pg.control,joined).observe(),/SCOPE_DENIED/);
 await assert.rejects(syntheticSharedMonthlyAuthority(pg.owner,joined).observe(),/SCOPE_DENIED/);
 await assert.rejects(syntheticSharedMonthlyAuthority(pg.finance,actor('not-registered')).observe(),/SCOPE_DENIED/);
});

test('same request across lanes counts exact slots once, preserves unknown money, reconciles actual and rejects currency/receipt changes',async()=>{
 const owner=actor('settle');await seed(owner);
 const a=authority('settle'),b=authority('settle'),requestId=randomUUID();
 const ask=call('settle-as','assistant_0',60_000,0,requestId);
 const classify=call('settle-cl','classification',40_000,0,requestId);
 const oneTooMany={...classify,bound:{...classify.bound,outputTokens:1}};
 await a.reserve(ask);
 await assert.rejects(b.reserve(oneTooMany),/EXHAUSTED/);
 assert.equal(await requestCount(owner),'1');
 const otherCurrency={...classify,policy:{...classify.policy,price:{...tariff,currency:'USD'} as unknown as CostPolicy['price']}};
 await assert.rejects(b.reserve(otherCurrency),/AI_PRICE_INVALID/);
 const missingCurrency={...classify,policy:{...classify.policy,price:{...tariff,currency:undefined} as unknown as CostPolicy['price']}};
 await assert.rejects(b.reserve(missingCurrency),/AI_PRICE_INVALID/);
 await b.reserve(classify);
 assert.equal((await a.observe()).occupied,rubAmount('100'));
 await assert.rejects(a.reserve(ask),/EXHAUSTED|SLOT_USED/);
 assert.equal(await requestCount(owner),'2');

 const actual=usage(55_555),simultaneous=await Promise.all([a.settle(ask,actual),b.settle(ask,actual)]);
 assert.deepEqual(simultaneous.map(x=>x.changed).sort(),[false,true]);
 assert.ok(simultaneous.every(x=>x.state==='settled'&&!x.providerContractViolation));
 const actualAtoms=tokenCost(tariff,55_555,0);
 assert.equal(actualAtoms,rubAmount('55.555'));
 assert.equal((await a.settle(ask,unknown)).state,'settled','delayed timeout cannot erase actual usage');
 await assert.rejects(b.settle(ask,usage(55_555,4)),/AI_RECEIPT_CHANGED/);
 await assert.rejects(a.settle(ask,notSent),/AI_RECEIPT_CHANGED/);
 const separated=await a.observe();
 assert.equal(separated.charged,actualAtoms);
 assert.equal(separated.lanes.classification.reserved,rubAmount('40'),'settling the assistant step cannot settle the other lane of the same request');

 assert.equal((await b.settle(classify,unknown)).state,'unknown');
 assert.equal((await a.settle(classify,unknown)).changed,false);
 const held=await b.observe();
 assert.equal(held.unknown,rubAmount('40'));assert.equal(held.reserved,0n);
 assert.equal(held.remaining,rubAmount('4.445'));
 await assert.rejects(a.reserve(call('unrelated','assistant_1',1)),/RECONCILIATION_REQUIRED/);
 assert.equal(await requestCount(owner),'2');
 assert.equal((await b.settle(classify,usage(30_000))).changed,true);
 assert.equal((await a.settle(classify,usage(30_000))).changed,false);
 const after=await a.observe();
 assert.equal(after.charged,rubAmount('85.555'));assert.equal(after.unknown,0n);
 const final=call('small','assistant_1',1,3);
 assert.equal((await b.reserve(final)).quote,1_000_003n);
 await assert.rejects(a.reserve(final),/SLOT_USED/);
 assert.equal((await a.observe()).reserved,1_000_003n,'same slot cannot reserve again even with remaining funds');
 assert.equal((await a.settle(final,notSent)).state,'released');
 assert.equal((await b.settle(final,notSent)).changed,false);
 await assert.rejects(a.settle(final,usage(1)),/AI_RECEIPT_CHANGED/);
 assert.equal((await b.observe()).charged,after.charged);
 assert.equal((await b.observe()).lanes.assistant.released,1);
 const req=(await pg.owner.query('SELECT step,settled_atoms FROM commerce.ai_cost_reservation WHERE user_id=$1 ORDER BY step',[owner])).rows;
 assert.deepEqual(req,[{step:'assistant_0',settled_atoms:String(actualAtoms)},{step:'assistant_1',settled_atoms:'0'},{step:'classification',settled_atoms:String(rubAmount('30'))}]);
});

test('actual overage is counted, never clamped; unknown actual tariff refuses a combined total even if the native project journals an amount',async()=>{
 const owner=actor('overage');await seed(owner);
 const a=authority('overage'),c=call('overage','classification',99_000);
 await a.reserve(c);
 const over=await a.settle(c,usage(101_000));
 assert.equal(over.providerContractViolation,true);assert.equal(over.changed,true);
 assert.equal((await a.settle(c,usage(101_000))).providerContractViolation,true);
 const counted=await a.observe();
 assert.equal(counted.charged,rubAmount('101'));assert.equal(counted.remaining,0n);
 await assert.rejects(a.reserve(call('overage-other','assistant_0',1)),/EXHAUSTED/);
 const different=actor('unpriced');await seed(different);
 const b=authority('unpriced'),unknownPrice=call('unpriced','classification',100);
 await b.reserve(unknownPrice);
 assert.equal((await b.settle(unknownPrice,{kind:'reported',usage:{...usage(80).usage,modelVersion:'synthetic-unregistered-model'}})).providerContractViolation,true);
 await assert.rejects(b.observe(),/RECONCILIATION_REQUIRED/);
 await assert.rejects(b.reserve(call('unpriced-other','assistant_0',1)),/RECONCILIATION_REQUIRED/);
});

test('Moscow month uses the database clock with microsecond half-open attribution; an unresolved prior month is not reusable money',async()=>{
 const owner=actor('calendar');await seed(owner);
 const a=authority('calendar'),current=(await a.observe()).month;
 const {rows:[dbMonth]}=await pg.owner.query(`SELECT ((now() AT TIME ZONE 'Europe/Moscow')::date)::text AS day,
  to_char($1::timestamptz AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD HH24:MI:SS') AS start_local,
  to_char($2::timestamptz AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD HH24:MI:SS') AS next_local`,[current.startInclusive,current.endExclusive]);
 assert.equal(current.timezone,'Europe/Moscow');
 assert.equal(current.month,dbMonth.day.slice(0,7));
 assert.equal(dbMonth.start_local,current.month+'-01 00:00:00');
 assert.ok(dbMonth.next_local.endsWith('-01 00:00:00')&&dbMonth.next_local>dbMonth.start_local);
 const capPolicy=policy('calendar-historical');
 await pg.owner.query(`INSERT INTO commerce.ai_project_budget(project_id,period_start,period_end,limit_atoms) VALUES($1,$2,$3,1000000000000)`,
 [capPolicy.projectId,capPolicy.projectPeriodStart,capPolicy.projectPeriodEnd]);
 await pg.owner.query(`INSERT INTO commerce.ai_user_budget(user_id,anchor_at,period_start,limit_atoms) VALUES($1,$2,$2,100000000000)`,[owner,capPolicy.projectPeriodStart]);
 // These are newly authored immutable historical test rows, not re-dating
 // live receipts or mocking the runtime clock. Store full SQL microseconds.
 const historical=async(boundary:string,delta:'0 microseconds'|'-1 microseconds',state:'settled'|'unknown',input:number)=>{
  const id=randomUUID(),quoted=tokenCost(tariff,input,0),reported=state==='settled';
  await pg.owner.query(`WITH t AS (SELECT $5::timestamptz+$6::interval AS at)
   INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,model_version,input_tokens,output_tokens,usage_state,created_at,dispatched_at)
   SELECT $1,$2,'classification',repeat('c',64),CASE WHEN $3 THEN 'completed' ELSE 'unknown' END,'synthetic-shared-ai-budget/1',$4,
    CASE WHEN $3 THEN $4 END,CASE WHEN $3 THEN $7::integer END,CASE WHEN $3 THEN 0 END,CASE WHEN $3 THEN 'reported' ELSE 'unknown' END,at,at FROM t`,
   [owner,id,reported,model,boundary,delta,input]);
  await pg.owner.query(`WITH t AS (SELECT $7::timestamptz+$8::interval AS at)
   INSERT INTO commerce.ai_cost_reservation(user_id,request_id,step,project_id,project_period_start,anchor_at,period_start,price,
    quoted_input_tokens,quoted_output_tokens,quoted_model_version,reserved_atoms,settled_atoms,reported_input_tokens,reported_output_tokens,
    reported_model_version,state,created_at)
   SELECT $1,$2,'classification',$3,$4,$4,$4,$5,$6::integer,0,$9,$10::numeric,
    CASE WHEN $11 THEN $10::numeric END,CASE WHEN $11 THEN $6::integer END,CASE WHEN $11 THEN 0 END,CASE WHEN $11 THEN $9 END,
    CASE WHEN $11 THEN 'settled' ELSE 'unknown' END,at FROM t`,
   [owner,id,capPolicy.projectId,capPolicy.projectPeriodStart,tariff,input,boundary,delta,model,quoted.toString(),reported]);
  if(!reported)await pg.owner.query('UPDATE commerce.ai_project_budget SET reserved_atoms=reserved_atoms+$2 WHERE project_id=$1',[capPolicy.projectId,quoted.toString()]);
  return {requestId:id,step:'classification' as const};
 };
 const old=await historical(current.startInclusive,'-1 microseconds','unknown',62_000);
 await historical(current.startInclusive,'-1 microseconds','settled',80_000);
 await historical(current.startInclusive,'0 microseconds','settled',25_000);
 await historical(current.endExclusive,'0 microseconds','settled',90_000);
 const now=await a.observe();
 assert.equal(now.charged,rubAmount('25'));assert.equal(now.unknown,0n);assert.equal(now.priorUnresolved,true);
 await assert.rejects(a.reserve(call('calendar-next','assistant_0',1)),/RECONCILIATION_REQUIRED/);
 assert.equal((await a.settle(old,usage(60_000))).changed,true);
 const reconciled=await a.observe();
 assert.equal(reconciled.charged,rubAmount('25'),'late settlement remains in original month');
 assert.equal(reconciled.priorUnresolved,false);
 assert.equal((await a.reserve(call('calendar-next','assistant_0',75_000))).quote,rubAmount('75'));
 assert.equal((await a.observe()).remaining,0n);
 await pg.owner.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,usage_state)
  VALUES($1,$2,'classification',repeat('c',64),'failed','synthetic-orphan',$3,'unknown')`,[owner,randomUUID(),model]);
 await assert.rejects(a.observe(),/RECONCILIATION_REQUIRED/);
});
