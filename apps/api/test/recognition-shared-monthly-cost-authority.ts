/** Disposable PostgreSQL rehearsal only. Never imported by the HTTP runtime
 * or paid workers. This can neither issue entitlement nor dispatch a call. */
import type {Pool,PoolClient} from 'pg';
import {baseMonthlyCost,remainingCost,tokenCost,tokenPrice} from '../../../packages/analyzer/src/cost.ts';
import type {DispatchBound,Usage} from '../../../packages/analyzer/src/cost.ts';
import {costPolicy,reserveCost,settleCost} from '../src/analyzer-cost.ts';
import type {CostIdentity,CostPolicy} from '../src/analyzer-cost.ts';
import {customerCostShadowMonthVersion,proveCustomerCostShadowMonth} from './recognition-customer-cost-shadow.ts';

const zone='Europe/Moscow';
const steps:readonly string[]=['gate','plan','assistant_0','assistant_1','assistant_2','classification'] as const;
const provider='synthetic-shared-ai-budget/1';
const invalid=()=>new Error('SYNTHETIC_SHARED_COST_RECONCILIATION_REQUIRED');
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
type Slot=Readonly<{requestId:string;step:CostIdentity['step']}>;
type Reserve=Slot&Readonly<{policy:CostPolicy;bound:DispatchBound;anchorAt:string;periodStart:string;fingerprint:string}>;
type Outcome=Readonly<{kind:'reported';usage:Usage}|{kind:'unknown'}|{kind:'proved_not_sent'}>;
type Bucket={charged:bigint;reserved:bigint;unknown:bigint;released:number};
type CostRow={
 step:CostIdentity['step'];state:string;price:unknown;reserved_atoms:string;settled_atoms:string|null;
 quoted_input_tokens:number;quoted_output_tokens:number;quoted_model_version:string;reported_input_tokens:number|null;
 reported_output_tokens:number|null;reported_model_version:string|null;request_state:string;request_usage:string;
 request_input:number|null;request_output:number|null;request_model:string|null;dispatched_ok:boolean;
};
const canonical=(slot:Slot)=>uuid.test(slot.requestId)&&steps.includes(slot.step);
const cap=baseMonthlyCost;
const cost=(n:unknown)=>{
 if(typeof n!=='string'||!/^(?:0|[1-9][0-9]{0,29})$/u.test(n))throw invalid();
 return BigInt(n);
};
const noUsage=(r:CostRow)=>r.reported_input_tokens===null&&r.reported_output_tokens===null&&r.reported_model_version===null
 &&r.request_input===null&&r.request_output===null&&r.request_model===null;

async function currentMonth(db:PoolClient){
 const r=(await db.query<{month:string;start:string;end:string}>(`
  WITH civil AS (SELECT date_trunc('month',clock_timestamp() AT TIME ZONE $1) AS start_at)
  SELECT to_char(start_at,'YYYY-MM') AS month,
   to_char((start_at AT TIME ZONE $1) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS".000Z"') AS start,
   to_char(((start_at+interval '1 month') AT TIME ZONE $1) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS".000Z"') AS end
  FROM civil`,[zone])).rows[0];
 const proof=r&&proveCustomerCostShadowMonth({version:customerCostShadowMonthVersion,month:r.month,timezone:zone,startInclusive:r.start,endExclusive:r.end});
 if(!proof)throw Error('SYNTHETIC_SHARED_COST_MONTH_UNVERIFIED');
 return proof.window;
}

/** One row per immutable cost slot, not the already-aggregated project/user
 * counters nor customer allowance units. Every amount is repriced using its
 * persisted RUB tariff. A different/unknown actual model is not silently
 * charged in this projection using an assumed tariff or exchange rate. */
async function tally(db:PoolClient,owner:string,month:Awaited<ReturnType<typeof currentMonth>>){
 const args=[owner,month.startInclusive,month.endExclusive];
 const {rows:[unproved]}=await db.query<{unsafe:boolean;old_hold:boolean}>(`
  SELECT EXISTS(SELECT 1 FROM commerce.analyzer_request r WHERE r.user_id=$1 AND
   ((coalesce(r.dispatched_at,r.created_at)>=$2::timestamptz AND coalesce(r.dispatched_at,r.created_at)<$3::timestamptz
     AND NOT (r.state='failed' AND r.usage_state='not_sent'))
    OR (coalesce(r.dispatched_at,r.created_at)<$2::timestamptz AND r.usage_state='unknown'))
   AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation c WHERE (c.user_id,c.request_id,c.step)=(r.user_id,r.request_id,r.step))) AS unsafe,
   EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND created_at<$2::timestamptz
    AND state IN ('unknown','reserved')) AS old_hold`,args);
 if(!unproved||unproved.unsafe)throw invalid();
 const {rows}=await db.query<CostRow>(`
  SELECT c.step,c.state,c.price,c.reserved_atoms::text,c.settled_atoms::text,
   c.quoted_input_tokens,c.quoted_output_tokens,c.quoted_model_version,c.reported_input_tokens,c.reported_output_tokens,c.reported_model_version,
   r.state AS request_state,r.usage_state AS request_usage,r.input_tokens AS request_input,r.output_tokens AS request_output,
   r.model_version AS request_model,
   (r.dispatched_at IS NOT NULL AND r.dispatched_at<$3::timestamptz AND r.dispatched_at>=c.created_at AND r.dispatched_at<=statement_timestamp()
    AND r.model=c.quoted_model_version) AS dispatched_ok
  FROM commerce.ai_cost_reservation c LEFT JOIN commerce.analyzer_request r USING(user_id,request_id,step)
  WHERE c.user_id=$1 AND c.created_at>=$2::timestamptz AND c.created_at<$3::timestamptz LIMIT 4001`,args);
 if(rows.length>4000)throw invalid();
 const zero=():Bucket=>({charged:0n,reserved:0n,unknown:0n,released:0});
 const lanes={assistant:zero(),classification:zero()};
 try {
  for(const r of rows){
   if(!steps.includes(r.step)||!r.dispatched_ok)throw invalid();
   const lane=r.step==='classification'?lanes.classification:lanes.assistant;
   const price=tokenPrice(r.price),quoted=tokenCost(price,r.quoted_input_tokens,r.quoted_output_tokens);
   if(quoted===0n||quoted!==cost(r.reserved_atoms))throw invalid();
   if(r.state==='settled'){
    if(r.request_usage!=='reported'||!r.reported_model_version||r.reported_model_version!==r.quoted_model_version||
     r.reported_model_version!==r.request_model||r.reported_input_tokens===null||r.reported_output_tokens===null||
     r.reported_input_tokens!==r.request_input||r.reported_output_tokens!==r.request_output)
     throw invalid();
    const actual=tokenCost(price,r.reported_input_tokens,r.reported_output_tokens);
    if(actual!==cost(r.settled_atoms))throw invalid();
    lane.charged+=actual;
   }else if(r.state==='unknown'||r.state==='reserved'){
    if(r.request_usage!=='unknown'||r.settled_atoms!==null||!noUsage(r))throw invalid();
    lane[r.state]+=quoted;
   }else if(r.state==='released'){
    if(r.request_state!=='failed'||r.request_usage!=='not_sent'||r.settled_atoms!=='0'||!noUsage(r))throw invalid();
    lane.released++;
   }else throw invalid();
  }
 }catch{throw invalid();}
 const charged=lanes.assistant.charged+lanes.classification.charged;
 const reserved=lanes.assistant.reserved+lanes.classification.reserved;
 const unknown=lanes.assistant.unknown+lanes.classification.unknown;
 return {lanes,charged,reserved,unknown,occupied:charged+reserved+unknown,
  remaining:remainingCost(cap,charged,reserved+unknown),priorUnresolved:unproved.old_hold};
}

export function syntheticSharedMonthlyAuthority(pool:Pool,owner:string){
 if(!/^shared-cost-[a-z0-9-]{1,60}$/u.test(owner))throw Error('SYNTHETIC_SHARED_COST_SCOPE_DENIED');
 const within=async<T>(run:(db:PoolClient)=>Promise<T>)=>{
  const db=await pool.connect();
  try{
   await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
   const {rows:[row]}=await db.query<{ok:boolean}>(`SELECT current_user='finance_api' AND session_user='finance_api'
    AND current_database() ~ '^finance_security_test_[0-9a-f]{16}$'
    AND host(inet_server_addr())='127.0.0.1' AND host(inet_client_addr())='127.0.0.1' AS ok`);
   if(row?.ok!==true)throw Error('SYNTHETIC_SHARED_COST_SCOPE_DENIED');
   // Synthetic fixture owns these named actors only. The runtime has no
   // caller-facing function that sets this scope or uses this lock.
   await db.query("SELECT set_config('app.user_id',$1,true)",[owner]);
   if((await db.query('SELECT 1 FROM identity.auth_user WHERE id=$1 AND email=$2',[owner,owner+'@example.test'])).rowCount!==1)
    throw Error('SYNTHETIC_SHARED_COST_SCOPE_DENIED');
   await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['synthetic-shared-ai-monthly-budget:'+owner]);
   const result=await run(db);await db.query('COMMIT');return result;
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
 };
 return Object.freeze({
  observe:()=>within(async db=>{const month=await currentMonth(db);return {month,...await tally(db,owner,month)};}),
  reserve:(input:Reserve)=>within(async db=>{
   const {requestId,step,anchorAt,periodStart,fingerprint,bound}=input,p=costPolicy(input.policy);
   if(!canonical(input)||!/^test\/shared-cost-[a-z0-9-]{1,60}$/u.test(p.projectId)||!/^synthetic-[\w.-]+$/u.test(p.price.version)||
    !/^synthetic-[\w.-]+$/u.test(bound.modelVersion)||!(/^[0-9a-f]{64}$/u).test(fingerprint))throw Error('SYNTHETIC_SHARED_COST_SCOPE_DENIED');
   const month=await currentMonth(db),spent=await tally(db,owner,month),quote=tokenCost(p.price,bound.inputTokens,bound.outputTokens);
   if(quote<=0n||spent.priorUnresolved||spent.unknown!==0n)throw invalid();
   if(quote>spent.remaining)throw Error('SYNTHETIC_SHARED_COST_EXHAUSTED');
   if((await db.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,period_start,anchor_at,usage_state)
    VALUES($1,$2,$3,$4,'sent',$5,$6,$7,$8,'not_sent') ON CONFLICT DO NOTHING`,
    [owner,requestId,step,fingerprint,provider,bound.modelVersion,periodStart,anchorAt])).rowCount!==1)
    throw Error('SYNTHETIC_SHARED_COST_SLOT_USED');
   await reserveCost(db,{userId:owner,requestId,step,anchorAt,periodStart},p,bound);
   const wrote=(await db.query<{ok:boolean}>(`SELECT c.created_at >= $4::timestamptz AND c.created_at < $5::timestamptz
    AND r.dispatched_at >= c.created_at AND r.dispatched_at < $5::timestamptz AS ok FROM commerce.ai_cost_reservation c
    JOIN commerce.analyzer_request r USING(user_id,request_id,step) WHERE (c.user_id,c.request_id,c.step)=($1,$2,$3)`,
    [owner,requestId,step,month.startInclusive,month.endExclusive])).rows[0];
   // A month boundary crossed during reserve rolls back the native
   // request, reserve and projection together; no old-month admission leaks.
   if(wrote?.ok!==true)throw Error('SYNTHETIC_SHARED_COST_MONTH_CHANGED');
   return {requestId,step,quote,month};
  }),
  settle:(slot:Slot,outcome:Outcome)=>within(async db=>{
   if(!canonical(slot)||!['reported','unknown','proved_not_sent'].includes(outcome.kind))throw invalid();
   const {requestId,step}=slot,keys=[owner,requestId,step];
   const latest=async()=>{
    const r=(await db.query<{state:string;provider:string}>(`SELECT c.state,r.provider FROM commerce.ai_cost_reservation c
     JOIN commerce.analyzer_request r USING(user_id,request_id,step) WHERE (c.user_id,c.request_id,c.step)=($1,$2,$3)`,keys)).rows[0];
    if(!r||r.provider!==provider)throw invalid();
    return r.state;
   };
   const before=await latest();
   const usage=outcome.kind==='reported'?outcome.usage:undefined;
   if(outcome.kind==='reported'&&!usage)throw invalid();
   const violation=await settleCost(db,owner,requestId,step,usage,outcome.kind==='proved_not_sent');
   const state=await latest();
   if(before!==state){
    if(state==='released')await db.query(`UPDATE commerce.analyzer_request SET state='failed',usage_state='not_sent'
     WHERE (user_id,request_id,step)=($1,$2,$3)`,keys);
    if(state==='settled'||state==='unknown')await db.query(`UPDATE commerce.analyzer_request SET state=$4
     WHERE (user_id,request_id,step)=($1,$2,$3)`,[...keys,state==='settled'?'completed':'unknown']);
   }
   return {state,changed:before!==state,providerContractViolation:violation};
  }),
 });
}
