import {Client,type Pool,type PoolClient} from 'pg';
import {isDeepStrictEqual as same} from 'node:util';
import {baseMonthlyCost,CostError,tokenCost,tokenPrice,type DispatchBound} from '../../../packages/analyzer/src/cost.ts';
import {isAssistantProvider,syntheticSharedBudgetTestProviderScope,type AssistantProvider} from './analyzer-assistant-provider.ts';
import {costPolicy,reserveCost,type CostIdentity,type CostPolicy} from './analyzer-cost.ts';

export const syntheticSharedMonthlyAiCostVersion='cashneuro-real-shared-monthly-ai-cost-test/1';
export type SyntheticSharedMonthlyCostGrant=Readonly<{version:typeof syntheticSharedMonthlyAiCostVersion}>;
type Scope=Readonly<{provider:AssistantProvider;pool:Pool;ownerId:string;database:string;port:number;policy:CostPolicy;lane:'assistant'|'classification'}>;
const grants=new WeakMap<SyntheticSharedMonthlyCostGrant,Scope>();
const ownerPattern=/^synthetic-scoped-concept-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const projectPattern=/^test\/scoped-concept\/shared-ai-budget\/[a-z0-9-]{1,32}(?:\/[a-z0-9-]{1,16})?$/u;
const databasePattern=/^finance_security_test_[0-9a-f]{16}$/u;
const testPrefix='test/scoped-concept/shared-ai-budget/';
const protectedOwners=new Set<string>();
const maxProtectedTestOwners=64;
const namespaceKey=(database:string,port:number,ownerId:string)=>JSON.stringify([database,port,ownerId]);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const steps=['gate','plan','assistant_0','assistant_1','assistant_2','classification'] as const;
const scopeDenied=()=>new CostError('SYNTHETIC_SHARED_COST_SCOPE_DENIED');
const reconcile=()=>new CostError('AI_COST_RECONCILIATION_REQUIRED');
const exhausted=()=>new CostError('AI_USER_COST_EXHAUSTED');
const monthChanged=()=>new CostError('SYNTHETIC_SHARED_COST_MONTH_CHANGED');

const connection=(pool:Pool)=>(pool as Pool&{options?:{host?:string;port?:number;database?:string;connectionString?:unknown;stream?:unknown;Client?:unknown}}).options;
/** Guarded fixtures cannot silently run one side via the ordinary reserve,
 * even using a different genuine synthetic provider/pool in same DB. The
 * named test project also fails closed without registration. Older scoped
 * diagnostic actors in unrelated test DB/project are not opted in. */
export function requiresSyntheticSharedMonthlyCost(provider:AssistantProvider,ownerId:string){
 if(!isAssistantProvider(provider)||provider.environment!=='test')return false;
 const cfg=connection(provider.pool);
 return provider.policy.projectId.startsWith(testPrefix)||!!cfg?.database&&typeof cfg.port==='number'&&
  protectedOwners.has(namespaceKey(cfg.database,cfg.port,ownerId));
}

/** Genuine isolated provider only; not a provider factory, policy, account
 * grant, custom price, alternate database connector or cost-counter knob. */
export function createSyntheticSharedMonthlyCostGrant(provider:AssistantProvider,ownerId:string):SyntheticSharedMonthlyCostGrant|null{
 if(!isAssistantProvider(provider)||provider.environment!=='test'||!ownerPattern.test(ownerId)||!projectPattern.test(provider.policy.projectId))return null;
 const pool=provider.pool,cfg=connection(pool),brand=syntheticSharedBudgetTestProviderScope(provider);
 if(!brand||brand.ownerId!==ownerId||brand.pool!==pool||brand.database!==cfg?.database)return null;
 if(cfg?.host!=='127.0.0.1'||typeof cfg.port!=='number'||!Number.isInteger(cfg.port)||cfg.port<1024||cfg.port>65535||
    typeof cfg.database!=='string'||!databasePattern.test(cfg.database)||cfg.connectionString!==undefined||cfg.stream!==undefined||cfg.Client!==undefined)return null;
 const key=namespaceKey(cfg.database,cfg.port,ownerId);
 if(!protectedOwners.has(key)&&protectedOwners.size>=maxProtectedTestOwners)return null;
 const policy=costPolicy(provider.policy);
 protectedOwners.add(key);
 const grant=Object.freeze({version:syntheticSharedMonthlyAiCostVersion} as const);
 grants.set(grant,Object.freeze({provider,pool,ownerId,database:cfg.database,port:cfg.port,lane:brand.lane,policy:structuredClone(policy)}));
 return grant;
}

/** Cheap brand/owned scope gate for both caller entry points. The actual
 * database principal and already native intent are checked again below. */
export function matchesSyntheticSharedMonthlyCostGrant(grant:SyntheticSharedMonthlyCostGrant,provider:AssistantProvider,pool:Pool,ownerId:string){
 const s=grants.get(grant);
 return !!s&&s.provider===provider&&s.pool===pool&&s.ownerId===ownerId&&provider.pool===pool&&
  isAssistantProvider(provider)&&provider.environment==='test'&&syntheticSharedBudgetTestProviderScope(provider)?.ownerId===ownerId&&
  same(costPolicy(provider.policy),s.policy);
}
export function isSyntheticSharedMonthlyCostGrant(grant:SyntheticSharedMonthlyCostGrant,provider:AssistantProvider,ownerId:string){
 return matchesSyntheticSharedMonthlyCostGrant(grant,provider,provider.pool,ownerId);
}

/** Additional scope for the separately versioned protected compound writer
 * and its replay-only reader; general monthly/classifier grants do not fit. */
export function isSyntheticBudgetedScopedCompoundCostGrant(grant:SyntheticSharedMonthlyCostGrant,provider:AssistantProvider,pool:Pool,ownerId:string){
 const current=grants.get(grant),fixture=syntheticSharedBudgetTestProviderScope(provider);
 return current?.lane==='assistant'&&fixture?.profile==='scoped_36'&&
  matchesSyntheticSharedMonthlyCostGrant(grant,provider,pool,ownerId);
}

type NativeRow=Readonly<{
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
const noUsage=(r:NativeRow)=>r.reported_input_tokens===null&&r.reported_output_tokens===null&&r.reported_model_version===null&&
 r.request_input===null&&r.request_output===null&&r.request_model===null;
/** Exact current native row or fail closed. Never accept a raw JS amount,
 * unknown currency, substituted usage, alternate model tariff or duplicate
 * invoice. An over-quote under the same known tariff remains fully charged. */
function currentNativeCost(r:NativeRow){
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

type Month=Readonly<{observed:string;start:string;end:string}>;
type AuthorizedReserve=Readonly<{scope:Scope;txid:string;identity:CostIdentity;month:Month;quoted:bigint;parallel:boolean}>;
const authorizedReserves=new WeakMap<PoolClient,AuthorizedReserve>();
async function currentNativeReservation(db:PoolClient,pin:AuthorizedReserve){
 const {identity:{userId,requestId,step},txid,month,quoted}=pin;
 const {rows:[current]}=await db.query<{ok:boolean}>(`SELECT c.created_at>=$4::timestamptz AND c.created_at<$5::timestamptz
  AND r.dispatched_at>=c.created_at AND r.dispatched_at<$5::timestamptz
  AND clock_timestamp()<$5::timestamptz AND c.state='reserved' AND c.reserved_atoms=$6::numeric
  AND pg_current_xact_id_if_assigned()::text=$7 AND r.state='sent' AND r.usage_state='unknown'
  AND nullif(current_setting('app.user_id',true),'')=$1 AS ok
  FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step)
  WHERE (c.user_id,c.request_id,c.step)=($1,$2,$3)`,[userId,requestId,step,month.start,month.end,quoted.toString(),txid]);
 return current?.ok===true;
}

/** The private tested provider cannot authorize its transport from an
 * ordinary/native reserve alone. Spend this process-local authorization
 * once, while the exact owned native transaction is still alive. */
export async function authorizeSyntheticSharedBudgetDispatch(db:PoolClient,provider:AssistantProvider,policy:CostPolicy,parallel:boolean){
 const pin=authorizedReserves.get(db);
 if(!pin||pin.scope.provider!==provider||pin.parallel!==parallel||!same(pin.scope.policy,costPolicy(policy))||
    syntheticSharedBudgetTestProviderScope(provider)?.ownerId!==pin.identity.userId)throw scopeDenied();
 authorizedReserves.delete(db);
 if(!await currentNativeReservation(db,pin))throw monthChanged();
}

async function monthlySnapshot(db:PoolClient,ownerId:string,requestId:string,step:string){
 // One DB instant, sampled only after the actual owner lock. Do not lose
 // timestamp microseconds by passing through a JavaScript Date.
 const {rows:[month]}=await db.query<Month>(`WITH clock AS MATERIALIZED(SELECT clock_timestamp() AS instant),
  boundary AS (SELECT instant,date_trunc('month',instant AT TIME ZONE 'Europe/Moscow') AS local_start FROM clock)
  SELECT instant::text AS observed,(local_start AT TIME ZONE 'Europe/Moscow')::text AS start,
   ((local_start+interval '1 month') AT TIME ZONE 'Europe/Moscow')::text AS "end" FROM boundary`);
 if(!month)throw reconcile();
 const args=[ownerId,month.start,month.end,month.observed];
 const {rows:[missing]}=await db.query<{unsafe:boolean;old_hold:boolean}>(`SELECT EXISTS(
  SELECT 1 FROM commerce.analyzer_request r WHERE r.user_id=$1
   AND NOT (r.request_id=$3 AND r.step=$4 AND r.usage_state='not_sent' AND r.dispatched_at IS NULL)
   AND ((coalesce(r.dispatched_at,r.created_at)>=$2::timestamptz AND NOT (r.state='failed' AND r.usage_state='not_sent'))
     OR (coalesce(r.dispatched_at,r.created_at)<$2::timestamptz AND (r.usage_state='unknown' OR r.state='sent')))
   AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation c WHERE (c.user_id,c.request_id,c.step)=(r.user_id,r.request_id,r.step))) AS unsafe,
  EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND created_at<$2::timestamptz
   AND state IN ('unknown','reserved')) AS old_hold`,[ownerId,month.start,requestId,step]);
 if(!missing||missing.unsafe||missing.old_hold)throw reconcile();
 const {rows}=await db.query<NativeRow>(`SELECT c.step,c.state,c.price,c.reserved_atoms::text,c.settled_atoms::text,
  c.quoted_input_tokens,c.quoted_output_tokens,c.quoted_model_version,c.reported_input_tokens,c.reported_output_tokens,c.reported_model_version,
  r.state AS request_state,r.usage_state AS request_usage,r.input_tokens AS request_input,r.output_tokens AS request_output,
  r.model_version AS request_model,
  (r.dispatched_at IS NOT NULL AND r.dispatched_at<$3::timestamptz AND r.dispatched_at>=c.created_at AND r.dispatched_at<=$4::timestamptz
   AND r.model=c.quoted_model_version) AS dispatched_ok,
  (c.dispatch_until IS NULL OR c.dispatch_until<=$4::timestamptz) AS held_expired
 FROM commerce.ai_cost_reservation c LEFT JOIN commerce.analyzer_request r USING(user_id,request_id,step)
 WHERE c.user_id=$1 AND c.created_at>=$2::timestamptz LIMIT 4001`,args);
 return {month,occupied:inspectSyntheticSharedMonthlyOccupancy(rows)};
}

/** Pure verifier for already collected current-month native ledger rows. A
 * data-only projection is not a reservation, owner grant or SQL witness. */
export function inspectSyntheticSharedMonthlyOccupancy(rows:readonly NativeRow[]){
 if(rows.length>4000)throw reconcile();
 let occupied=0n;
 try{
  for(const row of rows){const current=currentNativeCost(row);if(current.unknown)throw reconcile();occupied+=current.atoms;}
 }catch(error){if(error instanceof CostError||error instanceof TypeError)throw reconcile();throw error;}
 return occupied;
}

/** Real pre-dispatch test adapter. Both native callers hold this owner
 * advisory lock before project/cost locks; re-acquiring it is reentrant. No
 * independent owner lock order, fabricated journal row, or second reserve.
 * Native settlement is unchanged, and cannot be bypassed by this module. */
export async function reserveWithSyntheticSharedMonthlyCost(db:PoolClient,grant:SyntheticSharedMonthlyCostGrant,provider:AssistantProvider,
 identity:CostIdentity,policy:CostPolicy,bound:DispatchBound,parallel=false):Promise<void>{
 const s=grants.get(grant),p=costPolicy(policy),{userId,requestId,step}=identity;
 if(!s||!(db instanceof Client)||!matchesSyntheticSharedMonthlyCostGrant(grant,provider,provider.pool,userId)||!same(p,s.policy)||
    !uuid.test(requestId)||(step!=='classification'&&!/^assistant_[012]$/u.test(step))||
    s.lane!==(step==='classification'?'classification':'assistant'))throw scopeDenied();
 const max=step==='classification'?provider.forRequest('classification').bound:provider.forNextRequest().bound;
 if(bound.modelVersion!==max.modelVersion||bound.inputTokens>max.inputTokens||bound.outputTokens>max.outputTokens||
    step==='classification'&&!same(bound,max))throw scopeDenied();
 const quoted=tokenCost(s.policy.price,bound.inputTokens,bound.outputTokens);
 if(quoted<=0n)throw scopeDenied();
 const {rows:[scoped]}=await db.query<{ok:boolean}>(`SELECT current_user='finance_api' AND session_user='finance_api'
  AND current_database()=$2 AND inet_server_port()=$3
  AND host(inet_server_addr())='127.0.0.1' AND host(inet_client_addr())='127.0.0.1'
  AND nullif(current_setting('app.user_id',true),'')=$1
  AND EXISTS(SELECT 1 FROM identity.auth_user WHERE id=$1 AND email=$1||'@example.test' AND email_verified) AS ok`,[userId,s.database,s.port]);
 if(scoped?.ok!==true)throw scopeDenied();
 await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cloud-task-dispatch:'+userId]);
 // The native intent INSERT must be uncommitted in this exact transaction.
 // Autocommit or a row left by an earlier call is not a reservation grant.
 const {rows:[intent]}=await db.query<{ok:boolean;txid:string|null}>(`SELECT pg_current_xact_id_if_assigned()::text AS txid,r.state='sent' AND r.usage_state='not_sent' AND r.dispatched_at IS NULL
  AND r.model=$4 AND r.fingerprint ~ '^[0-9a-f]{64}$' AND
  (CASE WHEN r.step='classification' THEN r.provider='cashneuro-categories/1'
   ELSE r.provider IN ('cashneuro-analyzer-next/1','cashneuro-assistant/1') END) AND
  r.xmin::text::bigint=mod(pg_current_xact_id_if_assigned()::text::numeric,4294967296)::bigint AND NOT EXISTS(
   SELECT 1 FROM commerce.ai_cost_reservation c WHERE (c.user_id,c.request_id,c.step)=(r.user_id,r.request_id,r.step)) AS ok
  FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id,r.step)=($1,$2,$3)`,[userId,requestId,step,bound.modelVersion]);
 if(intent?.ok!==true||typeof intent.txid!=='string')throw scopeDenied();
 const {month,occupied}=await monthlySnapshot(db,userId,requestId,step);
 if(occupied+quoted>baseMonthlyCost)throw exhausted();
 await reserveCost(db,identity,p,bound,parallel);
 // Native timestamps use clock_timestamp(). Roll back the intent and reserve
 // together if that write crossed the approved calendar boundary.
 const witness=Object.freeze({scope:s,txid:intent.txid,identity:Object.freeze({...identity}),month,quoted,parallel});
 if(!await currentNativeReservation(db,witness))throw monthChanged();
 authorizedReserves.set(db,witness);
}
