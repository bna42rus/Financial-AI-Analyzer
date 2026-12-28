/** Shared native Moscow-month occupancy validation. This is data/accounting only,
 * never a model grant. Both old test adapter and newly opted-in serving policy
 * consume the same native ledger and validate actual versus quoted RUB atoms. */
import type {PoolClient} from 'pg';
import {baseMonthlyCost,CostError,tokenCost,tokenPrice} from '../../../packages/analyzer/src/cost.ts';
import type {CostIdentity} from './analyzer-cost.ts';
export const nativeSharedMonthlyAiCostVersion='cashneuro-native-shared-monthly-ai-cost/1' as const;
const reconcile=()=>new CostError('AI_COST_RECONCILIATION_REQUIRED');
import {agentSlots} from '../../../packages/analyzer/src/agent/limits.ts';
const steps=[...agentSlots,'gate','plan','assistant_0','assistant_1','assistant_2','classification'] as const;
export type NativeSharedCostRow=Readonly<{
 step:CostIdentity['step'];state:string;price:unknown;reserved_atoms:string;settled_atoms:string|null;
 quoted_input_tokens:number;quoted_output_tokens:number;quoted_model_version:string;
 reported_input_tokens:number|null;reported_output_tokens:number|null;reported_model_version:string|null;
 request_state:string;request_usage:string;request_input:number|null;request_output:number|null;request_model:string|null;
 dispatched_ok:boolean;held_expired:boolean;
}>;
const atom=(x:unknown)=>{
 if(typeof x!=='string'||!/^(?:0|[1-9][0-9]{0,29})$/u.test(x))throw reconcile();
 return BigInt(x);
};
const noUsage=(r:NativeSharedCostRow)=>r.reported_input_tokens===null&&r.reported_output_tokens===null&&r.reported_model_version===null&&
 r.request_input===null&&r.request_output===null&&r.request_model===null;
/** Exact current native row or fail closed. Never accept a raw JS amount,
 * unknown currency, substituted usage, alternate model tariff or duplicate
 * invoice. An over-quote under the same known tariff remains fully charged. */
function currentNativeCost(r:NativeSharedCostRow){
 if(!steps.includes(r.step)||r.dispatched_ok!==true)throw reconcile();
 const price=tokenPrice(r.price),quoted=tokenCost(price,r.quoted_input_tokens,r.quoted_output_tokens);
 if(quoted===0n||quoted!==atom(r.reserved_atoms))throw reconcile();
 if(r.state==='settled'){
  if(!['received','completed','failed'].includes(r.request_state)||r.request_usage!=='reported'||!r.reported_model_version||
     r.reported_model_version!==r.quoted_model_version||r.reported_model_version!==r.request_model||
     r.reported_input_tokens===null||r.reported_output_tokens===null||r.reported_input_tokens!==r.request_input||r.reported_output_tokens!==r.request_output)
   throw reconcile();
  const actual=tokenCost(price,r.reported_input_tokens,r.reported_output_tokens);
  if(actual!==atom(r.settled_atoms))throw reconcile();
  return {atoms:actual,unknown:false};
 }
 if(r.state==='reserved'||r.state==='unknown'){
  if(r.request_usage!=='unknown'||r.settled_atoms!==null||!noUsage(r)||!['sent','unknown','failed'].includes(r.request_state))throw reconcile();
  return {atoms:quoted,unknown:r.state==='unknown'||r.held_expired!==false||r.request_state!=='sent'};
 }
 if(r.state!=='released'||r.request_state!=='failed'||r.request_usage!=='not_sent'||r.settled_atoms!=='0'||!noUsage(r))throw reconcile();
 return {atoms:0n,unknown:false};
}


export type NativeCostMonth=Readonly<{observed:string;start:string;end:string}>;
export async function nativeSharedMonthlySnapshot(db:PoolClient,ownerId:string,requestId:string|null,step:string|null){
 // RLS scope is mandatory; a changed role, caller-owned SQL session or
 // repeatable-read snapshot cannot prove current shared occupancy.
 const {rows:[scope]}=await db.query<{ok:boolean}>(`SELECT current_user='finance_api' AND session_user='finance_api'
  AND current_setting('app.user_id',true)=$1 AND current_setting('transaction_isolation')='read committed' AS ok`,[ownerId]);
 if(scope?.ok!==true)throw reconcile();
 // One DB instant, sampled only after the actual owner lock. Do not lose
 // timestamp microseconds by passing through a JavaScript Date.
 const {rows:[month]}=await db.query<NativeCostMonth>(`WITH clock AS MATERIALIZED(SELECT clock_timestamp() AS instant),
  boundary AS (SELECT instant,date_trunc('month',instant AT TIME ZONE 'Europe/Moscow') AS local_start FROM clock)
  SELECT instant::text AS observed,(local_start AT TIME ZONE 'Europe/Moscow')::text AS start,
   ((local_start+interval '1 month') AT TIME ZONE 'Europe/Moscow')::text AS "end" FROM boundary`);
 if(!month)throw reconcile();
 const args=[ownerId,month.start,month.end,month.observed];
 const {rows:[missing]}=await db.query<{unsafe:boolean;old_hold:boolean}>(`SELECT EXISTS(
  SELECT 1 FROM commerce.analyzer_request r WHERE r.user_id=$1
   AND NOT (r.request_id IS NOT DISTINCT FROM $3 AND r.step IS NOT DISTINCT FROM $4 AND r.usage_state='not_sent' AND r.dispatched_at IS NULL)
   AND ((coalesce(r.dispatched_at,r.created_at)>=$2::timestamptz AND NOT (r.state='failed' AND r.usage_state='not_sent'))
     OR (coalesce(r.dispatched_at,r.created_at)<$2::timestamptz AND (r.usage_state='unknown' OR r.state='sent')))
   AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation c WHERE (c.user_id,c.request_id,c.step)=(r.user_id,r.request_id,r.step))) AS unsafe,
  EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND created_at<$2::timestamptz
   AND state IN ('unknown','reserved')) AS old_hold`,[ownerId,month.start,requestId,step]);
 if(!missing||missing.unsafe||missing.old_hold)throw reconcile();
 const {rows}=await db.query<NativeSharedCostRow>(`SELECT c.step,c.state,c.price,c.reserved_atoms::text,c.settled_atoms::text,
  c.quoted_input_tokens,c.quoted_output_tokens,c.quoted_model_version,c.reported_input_tokens,c.reported_output_tokens,c.reported_model_version,
  r.state AS request_state,r.usage_state AS request_usage,r.input_tokens AS request_input,r.output_tokens AS request_output,
  r.model_version AS request_model,
  (r.dispatched_at IS NOT NULL AND r.dispatched_at<$3::timestamptz AND r.dispatched_at>=c.created_at AND r.dispatched_at<=$4::timestamptz
   AND r.model=c.quoted_model_version) AS dispatched_ok,
  (c.dispatch_until IS NULL OR c.dispatch_until<=$4::timestamptz) AS held_expired
 FROM commerce.ai_cost_reservation c LEFT JOIN commerce.analyzer_request r USING(user_id,request_id,step)
 WHERE c.user_id=$1 AND c.created_at>=$2::timestamptz LIMIT 4001`,args);
 return {month,occupied:inspectNativeSharedMonthlyOccupancy(rows)};
}

/** Pure verifier for already collected current-month native ledger rows. A
 * data-only projection is not a reservation, owner grant or SQL witness. */
export function inspectNativeSharedMonthlyOccupancy(rows:readonly NativeSharedCostRow[]){
 if(rows.length>4000)throw reconcile();
 let occupied=0n;
 try{
  for(const row of rows){const current=currentNativeCost(row);if(current.unknown)throw reconcile();occupied+=current.atoms;}
 }catch(error){if(error instanceof CostError||error instanceof TypeError)throw reconcile();throw error;}
 return occupied;
}

/** Read-only availability hint. Does not grant a slot; the actual native
 * reservation repeats this snapshot under its owner dispatch lock. */
export async function nativeSharedMonthlyAvailable(db:PoolClient,ownerId:string,amount:bigint){
 if(amount<0n)return false;
 try{return (await nativeSharedMonthlySnapshot(db,ownerId,null,null)).occupied+amount<=baseMonthlyCost;}
 catch(error){if(error instanceof CostError)return false;throw error;}
}

/** Reservation witness, tied to the live transaction, not a financial or model grant. */
export type NativeSharedCostWitness=Readonly<{identity:CostIdentity;month:NativeCostMonth;quoted:bigint;txid:string}>;
const witnesses=new WeakMap<PoolClient,NativeSharedCostWitness>();
export async function beginNativeSharedMonthlyReservation(db:PoolClient,identity:CostIdentity,quoted:bigint,model:string){
 // Both stock callers already hold this lock BEFORE project admission. This
 // also fences other opted-in native callers using a different project.
 if(quoted<=0n||!['assistant_0','classification',...agentSlots].includes(identity.step))throw reconcile();
 const {userId,requestId,step}=identity;
 await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cloud-task-dispatch:'+userId]);
 const {rows:[intent]}=await db.query<{ok:boolean;txid:string|null}>(`SELECT pg_current_xact_id_if_assigned()::text AS txid,
  current_setting('app.user_id',true)=$1 AND current_setting('transaction_isolation')='read committed'
  AND r.state='sent' AND r.usage_state='not_sent' AND r.dispatched_at IS NULL AND r.model=$4
  AND r.fingerprint ~ '^[0-9a-f]{64}$' AND
  (CASE WHEN r.step='classification' THEN r.provider='cashneuro-categories/1' WHEN r.step ~ '^agent_[0-7]$' THEN r.provider='cashneuro-agent/1' ELSE r.provider='cashneuro-analyzer-next/1' END) AND
  r.xmin::text::bigint=mod(pg_current_xact_id_if_assigned()::text::numeric,4294967296)::bigint AND NOT EXISTS(
   SELECT 1 FROM commerce.ai_cost_reservation c WHERE (c.user_id,c.request_id,c.step)=(r.user_id,r.request_id,r.step)) AS ok
  FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id,r.step)=($1,$2,$3)`,[userId,requestId,step,model]);
 if(intent?.ok!==true||typeof intent.txid!=='string')throw reconcile();
 const {month,occupied}=await nativeSharedMonthlySnapshot(db,userId,requestId,step);
 if(occupied+quoted>baseMonthlyCost)throw new CostError('AI_USER_COST_EXHAUSTED');
 const witness=Object.freeze({identity:Object.freeze({...identity}),month:Object.freeze(month),quoted,txid:intent.txid});
 witnesses.set(db,witness);return witness;
}
/** Check after the native reservation, and again after provider admission.
 * Charge by committed native dispatch instant; crossing the pinned Moscow
 * month during the write/admission rolls back intent and hold together. */
export async function confirmNativeSharedMonthlyReservation(db:PoolClient,identity:CostIdentity,terminal=false){
 const pin=witnesses.get(db);
 if(!pin||pin.identity.userId!==identity.userId||pin.identity.requestId!==identity.requestId||pin.identity.step!==identity.step)throw reconcile();
 if(terminal)witnesses.delete(db);
 const {month,quoted,txid}=pin;
 const {rows:[current]}=await db.query<{ok:boolean}>(`SELECT c.created_at>=$4::timestamptz AND c.created_at<$5::timestamptz
  AND r.dispatched_at>=c.created_at AND r.dispatched_at<$5::timestamptz AND clock_timestamp()<$5::timestamptz
  AND c.state='reserved' AND c.reserved_atoms=$6::numeric AND pg_current_xact_id_if_assigned()::text=$7
  AND r.state='sent' AND r.usage_state='unknown' AND current_setting('app.user_id',true)=$1 AS ok
  FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step)
  WHERE (c.user_id,c.request_id,c.step)=($1,$2,$3)`,[identity.userId,identity.requestId,identity.step,month.start,month.end,quoted.toString(),txid]);
 if(current?.ok!==true)throw new CostError('AI_COST_MONTH_CHANGED');
}
