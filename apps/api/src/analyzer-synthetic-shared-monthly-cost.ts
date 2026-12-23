import {Client,type Pool,type PoolClient} from 'pg';
import {isDeepStrictEqual as same} from 'node:util';
import {baseMonthlyCost,CostError,tokenCost,type DispatchBound} from '../../../packages/analyzer/src/cost.ts';
import {isAssistantProvider,syntheticSharedBudgetTestProviderScope,type AssistantProvider} from './analyzer-assistant-provider.ts';
import {costPolicy,reserveCost,type CostIdentity,type CostPolicy} from './analyzer-cost.ts';
import {nativeSharedMonthlySnapshot,type NativeCostMonth} from './analyzer-native-shared-monthly-cost.ts';
export {inspectNativeSharedMonthlyOccupancy as inspectSyntheticSharedMonthlyOccupancy} from './analyzer-native-shared-monthly-cost.ts';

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
const scopeDenied=()=>new CostError('SYNTHETIC_SHARED_COST_SCOPE_DENIED');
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

type Month=NativeCostMonth;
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
 const {month,occupied}=await nativeSharedMonthlySnapshot(db,userId,requestId,step);
 if(occupied+quoted>baseMonthlyCost)throw exhausted();
 await reserveCost(db,identity,p,bound,parallel);
 // Native timestamps use clock_timestamp(). Roll back the intent and reserve
 // together if that write crossed the approved calendar boundary.
 const witness=Object.freeze({scope:s,txid:intent.txid,identity:Object.freeze({...identity}),month,quoted,parallel});
 if(!await currentNativeReservation(db,witness))throw monthChanged();
 authorizedReserves.set(db,witness);
}
