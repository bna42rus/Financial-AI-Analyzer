import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {after,before,test} from 'node:test';
import type {PoolClient} from 'pg';
import {rubAmount,tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {costPolicy,reserveCost,settleCost,type CostIdentity,type CostPolicy} from '../src/analyzer-cost.ts';
import {confirmNativeSharedMonthlyReservation,nativeSharedMonthlyAiCostVersion,nativeSharedMonthlyAvailable,nativeSharedMonthlySnapshot} from '../src/analyzer-native-shared-monthly-cost.ts';
import {assertUserDispatchCapacity,settleAssistantCall} from '../src/assistant-db-accounting.ts';
import {postgresFixture} from './postgres.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>;
const model='synthetic-shared-native-policy-1';
const price={currency:'RUB',version:'synthetic-native-policy-1',inputRubPerMillion:'1000',outputRubPerMillion:'0.001'} as const;
const actor=(label:string)=>'native-shared-cost-'+label;
const start='2026-01-01T00:00:00Z',end='2099-01-01T00:00:00Z';
function call(userId:string,label:string,step:'assistant_0'|'classification',inputTokens:number,outputTokens=0,optedIn=true){
 const policy:CostPolicy={projectId:'test/native-policy/'+label,projectPeriodStart:start,projectPeriodEnd:end,projectLimitRub:'1000',price:{...price},
  ...(optedIn?{sharedCustomerMonthlyCost:nativeSharedMonthlyAiCostVersion}:{})};
 const identity:CostIdentity={userId,requestId:randomUUID(),step,anchorAt:start,periodStart:start};
 return {policy,identity,bound:{inputTokens,outputTokens,modelVersion:model}};
}
const used=(a:ReturnType<typeof call>)=>({...a.bound});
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
 const db=await pg.finance.connect();try{await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[owner]);const out=await fn(db);await db.query('COMMIT');return out;}
 catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
async function reserve(a:ReturnType<typeof call>){const {policy,identity:i,bound}=a;return within(i.userId,async db=>{
 // Stock stores already acquire this lock before project admission. Both
 // physically use the exact same native policy gate in reserveCost below.
 await assertUserDispatchCapacity(db,i.userId,true);
 await db.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,usage_state,anchor_at,period_start)
  VALUES($1,$2,$3,$4,'sent',$5,$6,'not_sent',$7,$7)`,[i.userId,i.requestId,i.step,'a'.repeat(64),i.step==='classification'?'cashneuro-categories/1':'cashneuro-analyzer-next/1',bound.modelVersion,start]);
 await reserveCost(db,i,policy,bound,true);
 if(policy.sharedCustomerMonthlyCost)await confirmNativeSharedMonthlyReservation(db,i,true);
});}
async function settle(a:ReturnType<typeof call>,usage:ReturnType<typeof used>|undefined=used(a)){
 const i=a.identity;
 return within(i.userId,async db=>{
  if(i.step==='assistant_0')return settleAssistantCall(db,i.userId,i.requestId,0,usage);
  const violation=await settleCost(db,i.userId,i.requestId,'classification',usage);
  await db.query("UPDATE commerce.analyzer_request SET state=$3,usage_state=$4 WHERE user_id=$1 AND request_id=$2 AND step='classification'",[i.userId,i.requestId,usage?'received':'unknown',usage?'reported':'unknown']);
  return violation;
 });
}
async function rows(owner:string){return (await pg.owner.query(`SELECT r.step,r.state,r.usage_state,c.state AS cs,c.reserved_atoms::text AS held,c.settled_atoms::text AS actual
 FROM commerce.analyzer_request r LEFT JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step) WHERE r.user_id=$1 ORDER BY r.request_id`,[owner])).rows;}
async function occupied(owner:string){return within(owner,async db=>(await nativeSharedMonthlySnapshot(db,owner,null,null)).occupied);}

test('native default unchanged; opted-in assistant and classifier race under the same owner dispatch lock across projects',async()=>{
 const old=actor('legacy'),owner=actor('race'),other=actor('other');for(const u of [old,owner,other])await seed(u);
 const a=call(old,'legacy-assistant','assistant_0',60_000,0,false),b=call(old,'legacy-classifier','classification',60_000,0,false);
 await reserve(a);await reserve(b);assert.equal(await occupied(old),rubAmount('120'));
 const x=call(owner,'race-assistant','assistant_0',60_000),y=call(owner,'race-classifier','classification',60_000);
 const lock=await pg.finance.connect();let result:Promise<PromiseSettledResult<void>[]>|undefined;
 try{await lock.query('BEGIN');await lock.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cloud-task-dispatch:'+owner]);
  result=Promise.allSettled([reserve(x),reserve(y)]);let waiting=0;
  for(let j=0;j<100&&waiting<2;j++){
   waiting=(await pg.owner.query<{n:number}>(`SELECT count(DISTINCT pid)::int AS n FROM pg_stat_activity WHERE datname=current_database()
    AND usename='finance_api' AND wait_event_type='Lock' AND wait_event='advisory' AND query LIKE 'SELECT pg_advisory_xact_lock(hashtextextended%'`)).rows[0]!.n;
   if(waiting<2)await new Promise(r=>setTimeout(r,10));
  }assert.equal(waiting,2);
 }finally{await lock.query('ROLLBACK');lock.release();}
 const ended=await result!;assert.equal(ended.filter(v=>v.status==='fulfilled').length,1);assert.ok(ended.some(v=>v.status==='rejected'&&v.reason?.code==='AI_USER_COST_EXHAUSTED'));
 const winner=ended[0]!.status==='fulfilled'?x:y;assert.equal((await rows(owner)).length,1);assert.equal(await occupied(owner),rubAmount('60'));
 await settle(winner);const missing=winner===x?'classification':'assistant_0';
 const last=call(owner,'exact-cap',missing,40_000);await reserve(last);await settle(last);assert.equal(await occupied(owner),rubAmount('100'));
 assert.equal(await within(owner,db=>nativeSharedMonthlyAvailable(db,owner,1n)),false);
 const excess=call(owner,'atom-over','classification',0,1);assert.equal(tokenCost(excess.policy.price,0,1),1n);
 await assert.rejects(reserve(excess),{code:'AI_USER_COST_EXHAUSTED'});assert.equal((await rows(owner)).length,2);
 const outsider=call(other,'other-full','classification',100_000);await reserve(outsider);assert.equal(await occupied(other),rubAmount('100'));assert.equal(await occupied(owner),rubAmount('100'));
});

test('native gate counts previous projects, actual settlement, unknown holds and exact current month; admits a new month only after reconciliation',async()=>{
 const owner=actor('month');await seed(owner);
 const previous=call(owner,'prior-legacy','classification',64_000,0,false);await reserve(previous);await settle(previous);
 const next=call(owner,'new-shared','assistant_0',36_000);await reserve(next);
 assert.equal(await occupied(owner),rubAmount('100'));
 // Provider actual below quote reduces occupied amount; no extra reservation.
 await settle(next,{...used(next),inputTokens:35_000});assert.equal(await occupied(owner),rubAmount('99'));
 const tiny=call(owner,'one-ruble','classification',1000);await reserve(tiny);await settle(tiny);assert.equal(await occupied(owner),rubAmount('100'));
 const monthOwner=actor('old-hold');await seed(monthOwner);
 const hist=call(monthOwner,'old-unknown','classification',10_000);
 const i=hist.identity;
 // A real native-shaped, immutable prior-month receipt seeded as historical
 // operator fixture, not a caller-supplied clock. Receipt price and total are
 // consistent, and native settlement (not a fake deletion) resolves it.
 await pg.owner.query(`INSERT INTO commerce.ai_project_budget(project_id,period_start,period_end,limit_atoms,reserved_atoms) VALUES($1,$2,$3,$4,$5)`,[hist.policy.projectId,start,end,rubAmount('1000').toString(),rubAmount('10').toString()]);
 await pg.owner.query(`INSERT INTO commerce.ai_user_budget(user_id,anchor_at,period_start,limit_atoms) VALUES($1,$2,$2,$3)`,[monthOwner,start,rubAmount('100').toString()]);
 const oldTime="(date_trunc('month',clock_timestamp() AT TIME ZONE 'Europe/Moscow') AT TIME ZONE 'Europe/Moscow')-interval '2 days'";
 await pg.owner.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,usage_state,anchor_at,period_start,created_at,dispatched_at)
 VALUES($1,$2,'classification',$3,'unknown','cashneuro-categories/1',$4,'unknown',$5,$5,${oldTime},${oldTime})`,[monthOwner,i.requestId,'a'.repeat(64),model,start]);
 await pg.owner.query(`INSERT INTO commerce.ai_cost_reservation(user_id,request_id,step,project_id,project_period_start,anchor_at,period_start,price,quoted_input_tokens,quoted_output_tokens,quoted_model_version,reserved_atoms,state,created_at)
 VALUES($1,$2,'classification',$3,$4,$4,$4,$5,10000,0,$6,$7,'unknown',${oldTime})`,[monthOwner,i.requestId,hist.policy.projectId,start,JSON.stringify(price),model,rubAmount('10').toString()]);
 await assert.rejects(reserve(call(monthOwner,'new-month-denied','assistant_0',1)),{code:'AI_COST_RECONCILIATION_REQUIRED'});assert.equal((await rows(monthOwner)).length,1);
 await settle(hist);assert.equal(await occupied(monthOwner),0n);
 await reserve(call(monthOwner,'new-month-exact','classification',100_000));assert.equal(await occupied(monthOwner),rubAmount('100'));
 const clock=await within(monthOwner,async db=>(await nativeSharedMonthlySnapshot(db,monthOwner,null,null)).month);
 assert.ok(Date.parse(clock.start)<=Date.parse(clock.observed)&&Date.parse(clock.observed)<Date.parse(clock.end));
 await assert.rejects(within(actor('other'),db=>nativeSharedMonthlySnapshot(db,monthOwner,null,null)),{code:'AI_COST_RECONCILIATION_REQUIRED'});
});

test('shared cap flag is closed/versioned; precommitted or foreign intent cannot mint a native witness',async()=>{
 const owner=actor('witness');await seed(owner);const a=call(owner,'witness','classification',10_000);
 assert.throws(()=>costPolicy({...a.policy,sharedCustomerMonthlyCost:'anything'}),{code:'AI_BUDGET_CONFIGURATION_DENIED'});
 const {identity:i,bound}=a;
 await within(owner,db=>db.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,usage_state)
  VALUES($1,$2,$3,$4,'sent','cashneuro-categories/1',$5,'not_sent')`,[owner,i.requestId,i.step,'a'.repeat(64),model]));
 await assert.rejects(within(owner,db=>reserveCost(db,i,a.policy,bound,true)),{code:'AI_COST_RECONCILIATION_REQUIRED'});
 await assert.rejects(within(owner,db=>confirmNativeSharedMonthlyReservation(db,i,true)),{code:'AI_COST_RECONCILIATION_REQUIRED'});
 assert.equal((await rows(owner))[0]!.cs,null);
});
