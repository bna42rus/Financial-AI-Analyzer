import type {Pool,PoolClient} from 'pg';
import {hasCustomerAnalyzerEntitlement} from './analyzer-access.ts';
import {isRecognitionLocalDatabase,matchesRecognitionLocalPool,recognitionLocalConnectionSql} from './analyzer-recognition-local-policy.ts';
import {HttpError} from './types.ts';

/** Explicit application-composition authority. Nothing in env, an HTTP
 * request, a pending journal, or a customer plan can issue this handle. */
export const deterministicRecognitionVersion='cashneuro-recognition-deterministic/1';
export type RecognitionDeterministicRuntime=Readonly<{pool:Pool;version:typeof deterministicRecognitionVersion;database:string}>;
const active=new WeakSet<RecognitionDeterministicRuntime>();
export function isRecognitionDeterministicRuntime(value:unknown,pool:Pool):value is RecognitionDeterministicRuntime{
 return !!value&&typeof value==='object'&&active.has(value as RecognitionDeterministicRuntime)&&
  (value as RecognitionDeterministicRuntime).pool===pool;
}

/** Never mint provider credentials. The normal server boot independently
 * checks application object ownership; this capability checks it as well
 * because the same executor is reusable by another authorized entry point. */
export async function issueRecognitionDeterministicRuntime(pool:Pool,expectedDatabase?:string):Promise<RecognitionDeterministicRuntime>{
 if(!matchesRecognitionLocalPool(pool,expectedDatabase))throw new TypeError('ANALYZER_DETERMINISTIC_DATABASE_DENIED');
 const result=await pool.query<{valid:boolean;local:boolean;database:string}>(`SELECT current_database() AS database,
   ${recognitionLocalConnectionSql} AS local, r.rolname='finance_api' AND r.rolname=session_user
  AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT EXISTS (
   SELECT 1 FROM pg_namespace n LEFT JOIN pg_class c ON c.relnamespace=n.oid
   WHERE n.nspname IN ('identity','control','access','commerce','finance','protected_keys')
     AND (n.nspowner=r.oid OR c.relowner=r.oid)
  ) AS valid FROM pg_roles r WHERE r.rolname=current_user`);
 const row=result.rows[0];
 if(row?.valid!==true)throw new TypeError('ANALYZER_DETERMINISTIC_ROLE_DENIED');
 if(row.local!==true||!isRecognitionLocalDatabase(row.database)||expectedDatabase!==undefined&&row.database!==expectedDatabase)
  throw new TypeError('ANALYZER_DETERMINISTIC_DATABASE_DENIED');
 const runtime=Object.freeze({pool,version:deterministicRecognitionVersion,database:row.database});
 active.add(runtime);return runtime;
}
export function retireRecognitionDeterministicRuntime(runtime:RecognitionDeterministicRuntime):void{
 active.delete(runtime);
}

/** Server-owned authorizer is the existing signed-session check, not a
 * submitted owner ID. A real entitlement is verified independently of it
 * and of the in-process hold on the exact pool. Call under the store fence. */
export async function requireDeterministicRecognitionAccess(db:PoolClient,runtime:RecognitionDeterministicRuntime,pool:Pool,
 userId:string):Promise<void>{
 if(!isRecognitionDeterministicRuntime(runtime,pool))throw new HttpError(503,'AI_UNAVAILABLE');
 if(!await hasCustomerAnalyzerEntitlement(db,userId,runtime.database))throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
 if(!isRecognitionDeterministicRuntime(runtime,pool))throw new HttpError(503,'AI_UNAVAILABLE');
}
export const deterministicRecognitionBinding=Object.freeze({deterministicRecognition:deterministicRecognitionVersion});
