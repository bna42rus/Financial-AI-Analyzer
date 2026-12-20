import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import type { PoolClient, PoolConfig } from 'pg';
import { postgresFixture } from './postgres.ts';
import {customerCostShadowMonthVersion,inspectCustomerCostShadow} from './recognition-customer-cost-shadow.ts';
import { prepareFinance } from '../src/finance.ts';
import { analyzerQuota } from '../src/analyzer.ts';
import { createYandexTransport } from '../src/yandex-transport.ts';
import { createYandexAnalyzer } from '../src/yandex-runtime.ts';
import { assertCustomerAiBudget } from '../src/customer-ai-budget.ts';
import { settleCost } from '../src/analyzer-cost.ts';
import type { CostPolicy } from '../src/analyzer-cost.ts';
import { rubAmount, tokenCost } from '../../../packages/analyzer/src/cost.ts';

let pg: Awaited<ReturnType<typeof postgresFixture>>, metadata: Pool;
let behavior='normal',paidCalls=0,tokenizerCalls=0;
function deferred(){let resolve!:()=>void;const promise=new Promise<void>(r=>{resolve=r;});return {promise,resolve};}
let barrier: ReturnType<typeof deferred> | undefined;
const modelUri='gpt://b1g00000000000000000/yandexgpt-5.1';
const settings={realm:'staging/finance' as const,apiKey:'synthetic-api-key-for-tests-only',modelUri,allowedEmails:['first@example.test'],maxDailyCalls:30,maxTokens:512,timeoutMs:1000};
const policy: CostPolicy={projectId:'staging/finance/cost-tests',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1000',price:{version:'synthetic-yandex-800',currency:'RUB',inputRubPerMillion:'800',outputRubPerMillion:'800'}};
const transport=createYandexTransport(settings,(async url=>{
  if(String(url).endsWith('/tokenizeCompletion')){tokenizerCalls++;if(behavior==='tokenizer-fails')return new Response('{}',{status:500});return new Response(JSON.stringify({tokens:Array.from({length:20},(_,i)=>({id:String(i),text:'synthetic',special:false})),modelVersion:'synthetic-1'}));}
  paidCalls++;if(behavior==='timeout')throw new Error('synthetic-network-private-error');
  if(behavior==='block')await barrier!.promise;
  const input=behavior==='overshoot'?21:20;
  return new Response(JSON.stringify({result:{alternatives:[{status:behavior==='truncated'?'ALTERNATIVE_STATUS_TRUNCATED_FINAL':'ALTERNATIVE_STATUS_FINAL',message:{role:'assistant',text:behavior==='bad-json'?'synthetic-private-not-json':JSON.stringify({ok:true})}}],...(behavior==='missing-usage'?{}:{usage:{inputTextTokens:String(input),completionTokens:'10',totalTokens:String(input+10)}}),modelVersion:'synthetic-1'}}));
}) as typeof fetch);
before(async()=>{pg=await postgresFixture();const options=(pg.finance as Pool&{options:PoolConfig}).options;metadata=new Pool({...options,password:options.password,max:3});});
after(async()=>{barrier?.resolve();await metadata?.end();await pg?.close();});
async function within<T>(user:string,fn:(db:PoolClient)=>Promise<T>){const db=await metadata.connect();try{await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[user]);const result=await fn(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
beforeEach(async()=>{
  behavior='normal';paidCalls=0;tokenizerCalls=0;barrier=undefined;
  await pg.owner.query('TRUNCATE identity.auth_user,finance.workspace,commerce.access_cycle,commerce.ai_project_budget CASCADE');
  for(const user of ['first','second']){
    await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic user',$2,true,now(),now())",[user,user+'@example.test']);
    await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
    await within(user,db=>prepareFinance(db,user));
    await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10}')",[user]);
  // Monetary dispatch requires an actual active paid allowance window.
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[user]);
  }
});
async function request(user='first'){
  return within(user,async db=>{
    const chatId=randomUUID();await db.query('INSERT INTO finance.analyzer_chat(user_id,id) VALUES($1,$2)',[user,chatId]);
    const quota=await analyzerQuota(db,user),anchor=(await db.query('SELECT anchor_at::text AS anchor FROM commerce.access_cycle WHERE user_id=$1',[user])).rows[0].anchor;
    return {userId:user,chatId,requestId:randomUUID(),step:'gate' as const,binding:{test:'cost/1'},prompt:'Return synthetic JSON.',input:{question:'Синтетический финансовый вопрос'},schema:{type:'object'},anchorAt:anchor,periodStart:quota.periodStart!};
  });
}
const usage={inputTokens:20,outputTokens:10,modelVersion:'synthetic-1'};
async function waitForPaid(){for(let n=0;n<200;n++){if(paidCalls)return;await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('Paid dispatch did not reach the synthetic barrier');}
test('reservation checks the same available allowance once and scopes the planner setting to its transaction',async()=>{
 const db=await metadata.connect();
 try{
  const defaultJit=(await db.query('SHOW jit')).rows[0].jit;
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.user_id',$1,true)",['first']);
  await db.query('SET LOCAL jit = on');
  const legacy=(await db.query("SELECT *,commerce.finance_purchased_used() AS purchased_used FROM commerce.finance_customer_allowance()")).rows[0];
  const available=BigInt(legacy.base_remaining)+BigInt(legacy.purchased_remaining);
  await assertCustomerAiBudget(db,'first',available);
  assert.equal((await db.query('SHOW jit')).rows[0].jit,'off');
  await assert.rejects(assertCustomerAiBudget(db,'first',available+1n),/AI_USER_COST_EXHAUSTED/);
  await assert.rejects(assertCustomerAiBudget(db,'second',0n),/AI_BUDGET_PERIOD_REQUIRED/);
  await db.query('ROLLBACK');
  assert.equal((await db.query('SHOW jit')).rows[0].jit,defaultJit);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.ai_cost_reservation')).rows[0].n,'0');
 }finally{
  await db.query('ROLLBACK');
  db.release();
 }
});

test('durable user/project reservation settles exact actual cost; exact retry is free',async()=>{
  const service=createYandexAnalyzer(metadata,transport,policy),r=await request();
  await service.call(r,v=>v);assert.equal(paidCalls,1);assert.equal(tokenizerCalls,1);
  await service.call(r,v=>v);assert.equal(paidCalls,1);assert.equal(tokenizerCalls,1);
  const cost=(await pg.owner.query('SELECT * FROM commerce.ai_cost_reservation')).rows[0];
  assert.equal(cost.state,'settled');assert.equal(BigInt(cost.settled_atoms),tokenCost(policy.price,20,10));
  const balance=(await pg.owner.query('SELECT *,anchor_at::text AS precise_anchor FROM commerce.ai_user_budget')).rows[0];assert.equal(BigInt(balance.spent_atoms),rubAmount('0.024'));assert.equal(balance.reserved_atoms,'0');assert.equal(balance.precise_anchor,r.anchorAt);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.analyzer_usage')).rows[0].n,'0');
});
test('bad JSON/truncation costs are reported and settled without a customer charge or private cache',async()=>{
  const service=createYandexAnalyzer(metadata,transport,policy);
  for(const mode of ['bad-json','truncated']){behavior=mode;await assert.rejects(service.call(await request(),v=>v),/AI_RESPONSE_INVALID/);}
  const rows=(await pg.owner.query('SELECT input_tokens,output_tokens,usage_state FROM commerce.analyzer_request')).rows;
  assert.ok(rows.every(r=>r.input_tokens===20&&r.output_tokens===10&&r.usage_state==='reported'));
  assert.equal((await pg.owner.query('SELECT spent_atoms,reserved_atoms FROM commerce.ai_user_budget')).rows[0].spent_atoms,rubAmount('0.048').toString());
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.analyzer_provider_plan')).rows[0].n,'0');
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.analyzer_usage')).rows[0].n,'0');
});
test('missing usage and unknown delivery hold money; neither retries paid dispatch',async()=>{
  const service=createYandexAnalyzer(metadata,transport,policy);
  for(const mode of ['missing-usage','timeout']){behavior=mode;const r=await request();await assert.rejects(service.call(r,v=>v));await assert.rejects(service.call(r,v=>v));}
  assert.equal(paidCalls,2);const rows=(await pg.owner.query('SELECT input_tokens,output_tokens,usage_state FROM commerce.analyzer_request')).rows;
  assert.ok(rows.every(r=>r.input_tokens===null&&r.output_tokens===null&&r.usage_state==='unknown'));
  assert.ok((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation')).rows.every(r=>r.state==='unknown'));
  const balance=(await pg.owner.query('SELECT spent_atoms,reserved_atoms FROM commerce.ai_user_budget')).rows[0];assert.equal(balance.spent_atoms,'0');assert.equal(BigInt(balance.reserved_atoms),2n*tokenCost(policy.price,20,512));
});
test('tokenization failure dispatches nothing and has an explicit not_sent usage state',async()=>{
  behavior='tokenizer-fails';const service=createYandexAnalyzer(metadata,transport,policy);await assert.rejects(service.call(await request(),v=>v),/AI_TOKENIZATION_FAILED/);
  assert.equal(paidCalls,0);assert.equal((await pg.owner.query('SELECT usage_state FROM commerce.analyzer_request')).rows[0].usage_state,'not_sent');
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.ai_cost_reservation')).rows[0].n,'0');
});
test('last user budget is reserved atomically across concurrent requests without holding a connection over network wait',async()=>{
  behavior='block';barrier=deferred();const service=createYandexAnalyzer(metadata,transport,policy),a=await request(),b=await request();
  await pg.owner.query("UPDATE commerce.access_cycle SET indefinite=false,access_end=now()+interval '10 days' WHERE user_id='first'");
  const {rows}=await pg.owner.query("SELECT commerce.set_customer_allowance(user_id,clock_timestamp(),access_end,50) AS saved FROM commerce.access_cycle WHERE user_id='first'");
  assert.equal(rows[0].saved,true);
  const first=service.call(a,v=>v);
  try{await waitForPaid();await assert.rejects(service.call(b,v=>v),/AI_USER_COST_EXHAUSTED/);assert.equal(paidCalls,1);}
  finally{barrier.resolve();await first;}
  const balance=(await pg.owner.query('SELECT spent_atoms,reserved_atoms FROM commerce.ai_user_budget')).rows[0];assert.equal(balance.spent_atoms,rubAmount('0.024').toString());assert.equal(balance.reserved_atoms,'0');
  const {customerAiBudget}=await import('../src/customer-ai-budget.ts');
  await pg.owner.query("INSERT INTO commerce.ai_topup_order(user_id,id,units,price_minor,status,paid_at) VALUES('first',$1,1000,3900,'paid',now())",[randomUUID()]);
  await pg.owner.query("SELECT commerce.set_customer_allowance(user_id,clock_timestamp(),access_end,1) FROM commerce.access_cycle WHERE user_id='first'");
  const budget=await within('first',db=>customerAiBudget(db,'first'));
  assert.equal(budget.remaining,0);assert.equal(budget.extra,1000);

});
test('global project reserve prevents a second user overspending the same cap',async()=>{
  behavior='block';barrier=deferred();const service=createYandexAnalyzer(metadata,transport,{...policy,projectLimitRub:'0.5'}),a=await request(),b=await request('second');
  const first=service.call(a,v=>v);await waitForPaid();
  await assert.rejects(service.call(b,v=>v),/AI_PROJECT_COST_EXHAUSTED/);assert.equal(paidCalls,1);barrier.resolve();await first;
});
test('repeated settlement cannot double-charge or replace a receipt, and contract changes freeze new dispatch',async()=>{
  const service=createYandexAnalyzer(metadata,transport,policy),r=await request();await service.call(r,v=>v);
  await within('first',db=>settleCost(db,'first',r.requestId,r.step,usage));
  await assert.rejects(within('first',db=>settleCost(db,'first',r.requestId,r.step,{...usage,outputTokens:11})),/AI_RECEIPT_CHANGED/);
  assert.equal((await pg.owner.query('SELECT spent_atoms FROM commerce.ai_user_budget')).rows[0].spent_atoms,rubAmount('0.024').toString());
  behavior='overshoot';await assert.rejects(service.call(await request(),v=>v),/AI_PROVIDER_CONTRACT_CHANGED/);
  assert.equal((await pg.owner.query('SELECT blocked FROM commerce.ai_project_budget')).rows[0].blocked,true);
  const old=paidCalls;behavior='normal';await assert.rejects(service.call(await request(),v=>v),/AI_PROVIDER_CONTRACT_CHANGED/);assert.equal(paidCalls,old);
});
test('chat deletion clears private plans but keeps technical costs and immutable prices',async()=>{
  const service=createYandexAnalyzer(metadata,transport,policy),r=await request();await service.call(r,v=>v);
  await within('first',db=>db.query('DELETE FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',['first',r.chatId]));
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.analyzer_provider_plan')).rows[0].n,'0');
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.ai_cost_reservation')).rows[0].n,'1');
  await assert.rejects(within('first',db=>db.query("UPDATE commerce.ai_cost_reservation SET price='{}' WHERE user_id='first'")),/IMMUTABLE_COST_RECEIPT/);
  for(const pool of [pg.control,pg.mailFinance,pg.mailControl])await assert.rejects(pool.query('SELECT * FROM commerce.ai_cost_reservation'));
  assert.equal((await within('second',db=>db.query('SELECT * FROM commerce.ai_cost_reservation'))).rowCount,0);
});
test('legacy attempts cannot be silently omitted from a current cost period',async()=>{
  const r=await request();await pg.owner.query("INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,model) VALUES('first',$1,'gate',repeat('a',64),'failed',$2)",[randomUUID(),modelUri]);
  const service=createYandexAnalyzer(metadata,transport,policy);await assert.rejects(service.call(r,v=>v),/AI_COST_RECONCILIATION_REQUIRED/);assert.equal(paidCalls,0);
});
test('invalid parsed plans still settle cost while a failed cache transaction cannot duplicate payment',async()=>{
  const service=createYandexAnalyzer(metadata,transport,policy),r=await request();await assert.rejects(service.call(r,()=>{throw new Error('synthetic-invalid-plan');}),/AI_PLAN_INVALID/);
  const row=(await pg.owner.query('SELECT input_tokens,usage_state FROM commerce.analyzer_request')).rows[0];assert.equal(row.input_tokens,20);assert.equal(row.usage_state,'reported');
  await assert.rejects(service.call(r,v=>v));assert.equal(paidCalls,1);
});

test('metered ordinary project retains both user guards and immutable actual cost after crossing the old project reference',async()=>{
 const metered={...policy,projectLimitRub:'0.03',projectLimitEnforced:false as const};
 const service=createYandexAnalyzer(metadata,transport,metered);
 for(const user of ['first','second'])await service.call(await request(user),v=>v);
 assert.equal(paidCalls,2);
 const row=(await pg.owner.query('SELECT limit_atoms,spent_atoms,reserved_atoms FROM commerce.ai_project_budget')).rows[0];
 assert.equal(row.limit_atoms,'30000000');assert.equal(row.spent_atoms,'48000000');assert.equal(row.reserved_atoms,'0');
 assert.ok(BigInt(row.spent_atoms)>BigInt(row.limit_atoms));
 await pg.owner.query("UPDATE commerce.access_cycle SET indefinite=false,access_end=now()+interval '10 days' WHERE user_id='first'");
 await pg.owner.query("SELECT commerce.set_customer_allowance(user_id,clock_timestamp(),access_end,1) FROM commerce.access_cycle WHERE user_id='first'");
 await assert.rejects(service.call(await request(),v=>v),/AI_USER_COST_EXHAUSTED/);
 assert.equal(paidCalls,2);
});


const oldUtcCostMonth={version:customerCostShadowMonthVersion,month:'2020-02' as const,timezone:'UTC',
 startInclusive:'2020-02-01T00:00:00.000Z',endExclusive:'2020-03-01T00:00:00.000Z'};
async function readCostShadow(role:Pool,owner:string,expected=owner){
 const db=await role.connect();
 try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await db.query("SELECT set_config('app.user_id',$1,true)",[owner]);
  return await inspectCustomerCostShadow(db,expected,oldUtcCostMonth);
 }finally{await db.query('ROLLBACK');db.release();}
}

test('cost shadow uses exact half-open dispatch month and one state per owner/request/step, never totals across scopes',async()=>{
 const anchor='2020-01-01T00:00:00.000Z',project='test/cost-shadow-boundaries',shared=randomUUID();
 const start='2020-02-01T00:00:00.000000Z',end='2020-03-01T00:00:00.000000Z';
 await pg.owner.query('INSERT INTO commerce.ai_project_budget(project_id,period_start,period_end,limit_atoms) VALUES($1,$2,$3,1000000000000)',
  [project,anchor,'2021-01-01T00:00:00.000Z']);
 await pg.owner.query(`INSERT INTO commerce.ai_user_budget(user_id,anchor_at,period_start,limit_atoms)
  VALUES('first',$1,$1,100000000000),('second',$1,$1,100000000000)`,[anchor]);
 // Histories are test-owned synthetic immutable ledger records, not re-dated
 // live rows. All states have the same valid atom basis, no double accounting
 // from the five slots that deliberately reuse one request ID.
 const price={version:'synthetic-shadow',currency:'RUB',inputRubPerMillion:'1000',outputRubPerMillion:'1000'};
 async function provision(user:string,id:string,step:string,at:string,state:'settled'|'reserved'|'unknown'|'released',quote:number,actual?:number){
  const usage=state==='settled'?'reported':state==='released'?'not_sent':'unknown';
  const clientState=state==='settled'?'completed':state==='released'?'failed':state==='unknown'?'unknown':'sent';
  const model='synthetic-shadow',reported=actual===undefined?null:actual*1000;
  await pg.owner.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,model_version,
   input_tokens,output_tokens,usage_state,anchor_at,period_start,created_at,dispatched_at)
   VALUES($1,$2,$3,repeat('b',64),$4,'synthetic-shadow',$5,$6,$7,$8,$9,$10,$10,$11,$11)`,
   [user,id,step,clientState,model,reported===null?null:model,reported,reported===null?null:0,usage,anchor,at]);
  await pg.owner.query(`INSERT INTO commerce.ai_cost_reservation(user_id,request_id,step,project_id,project_period_start,anchor_at,period_start,
   price,quoted_input_tokens,quoted_output_tokens,quoted_model_version,reserved_atoms,settled_atoms,reported_input_tokens,reported_output_tokens,
   reported_model_version,state,created_at) VALUES($1,$2,$3,$4,$5,$5,$5,$6,$7,0,$8,$9,$10,$11,$12,$13,$14,$15)`,
   [user,id,step,project,anchor,JSON.stringify(price),quote*1000,model,String(rubAmount(String(quote))),
    actual!==undefined?String(rubAmount(String(actual))):state==='released'?'0':null,reported,reported===null?null:0,reported===null?null:model,state,at]);
 }
 // A reported provider overage is counted at actual cost, never clamped.
 await provision('first',shared,'gate',start,'settled',59,60);
 await provision('first',shared,'assistant_0','2020-02-29T23:59:59.999999Z','settled',40,40);
 await provision('first',shared,'classification',start,'settled',1,1);
 await provision('first',shared,'assistant_1',start,'reserved',3);
 await provision('first',randomUUID(),'classification',start,'unknown',5);
 await provision('first',shared,'assistant_2',start,'released',7);
 await provision('first',randomUUID(),'assistant_0','2020-01-31T23:59:59.999999Z','unknown',51);
 await provision('first',randomUUID(),'classification',end,'settled',300,300);
 await provision('second',shared,'gate',start,'settled',2,2);
 await pg.owner.query(`INSERT INTO commerce.ai_topup_order(user_id,id,units,price_minor,status,paid_at)
  VALUES('second',$1,200,3900,'paid',now())`,[randomUUID()]);
 const a=await readCostShadow(pg.finance,'first'),b=await readCostShadow(pg.finance,'second');
 assert.ok(a.status==='OBSERVED_LEDGER_NOT_POLICY'&&b.status==='OBSERVED_LEDGER_NOT_POLICY',JSON.stringify({a,b}));
 assert.equal(a.observation,'PAST_WINDOW');assert.equal(a.admission,'NOT_AUTHORITY');
 assert.deepEqual(a.combined,{chargedAtoms:'101000000000',reservedAtoms:'3000000000',unknownHeldAtoms:'5000000000',
  releasedAtoms:'0',occupiedAtoms:'109000000000',businessReferenceAtoms:'100000000000',aboveReferenceCharged:true,
  aboveReferenceIncludingHolds:true,hasUnresolvedHolds:true});
 assert.deepEqual(a.components.assistant,{settled:{rows:'2',atoms:'100000000000'},reserved:{rows:'1',atoms:'3000000000'},
  unknown:{rows:'0',atoms:'0'},released:{rows:'1',atoms:'0'}});
 assert.deepEqual(a.components.classification,{settled:{rows:'1',atoms:'1000000000'},reserved:{rows:'0',atoms:'0'},
  unknown:{rows:'1',atoms:'5000000000'},released:{rows:'0',atoms:'0'}});
 assert.equal(b.combined.occupiedAtoms,'2000000000');assert.equal(b.customerEntitlement.purchasedRemainingAtoms,'2000000000');
 assert.equal(a.customerEntitlement.scope,'CURRENT_ACCESS_WINDOW_NOT_SHADOW_MONTH');
 assert.ok(!JSON.stringify({a,b}).includes(shared)&&!JSON.stringify({a,b}).includes(project));
 assert.deepEqual(await readCostShadow(pg.finance,'second','first'),{version:a.version,admission:'NOT_AUTHORITY',status:'NOT_OBSERVED',reason:'READ_SCOPE_UNAVAILABLE'});
 assert.deepEqual(await readCostShadow(pg.control,'first'),await readCostShadow(pg.finance,'second','first'));
 assert.deepEqual(await within('first',db=>inspectCustomerCostShadow(db,'first',oldUtcCostMonth)),await readCostShadow(pg.finance,'second','first'));

 // An unmetered failed/not-sent row is harmless; a billable-looking missing
 // receipt cannot silently lower the combined estimate to its known subtotal.
 async function addHistoricalOrphan(state:string,usage:string){
  await pg.owner.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,usage_state,created_at)
   VALUES('first',$1,'gate',repeat('c',64),$2,'synthetic-shadow','shadow',$3,$4)`,[randomUUID(),state,usage,start]);
 }
 await addHistoricalOrphan('failed','not_sent');
 assert.deepEqual(await readCostShadow(pg.finance,'first'),a);
 await addHistoricalOrphan('failed','unknown');
 assert.deepEqual(await readCostShadow(pg.finance,'first'),{version:a.version,admission:'NOT_AUTHORITY',status:'NOT_OBSERVED',reason:'LEDGER_INCOMPLETE'});
 assert.deepEqual(await readCostShadow(pg.finance,'second'),b);
});
