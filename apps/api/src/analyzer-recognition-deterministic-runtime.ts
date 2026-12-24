import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {syntheticExactRefPurpose,syntheticExactRefDigest,pinnedExactRefDigest,syntheticConsumersPurpose,syntheticConsumersDigest,pinnedConsumersDigest} from './analyzer-recognition-exact-output-registry.ts';
import type {Pool,PoolClient} from 'pg';
import {isDeepStrictEqual as same} from 'node:util';
import type {Config} from './types.ts';
import type {SyntheticCandidateSettings} from './analyzer-recognition-synthetic-candidate-policy.ts';
import {hasCustomerAnalyzerEntitlement} from './analyzer-access.ts';
import type {OperatorStatementArchive} from './analyzer-statement-source-archive.ts';
type ArchiveModule=typeof import('./analyzer-statement-source-archive.ts');
import {assertRecognitionLocalComposition,isRecognitionLocalDatabase,matchesRecognitionLocalPool,recognitionLocalConnectionSql} from './analyzer-recognition-local-policy.ts';
import {HttpError} from './types.ts';

/** Explicit application-composition authority. Nothing in env, an HTTP
 * request, a pending journal, or a customer plan can issue this handle. */
export const deterministicRecognitionVersion='cashneuro-recognition-deterministic/1';
export const recognitionApplicationVersion='cashneuro-recognition-application/1' as const;
export const recognitionSyntheticCandidateVersion='cashneuro-recognition-synthetic-candidate/1' as const;
export type RecognitionDeterministicRuntime=Readonly<{pool:Pool;version:typeof deterministicRecognitionVersion|typeof recognitionSyntheticCandidateVersion|typeof recognitionApplicationVersion;database:string}>;
const active=new WeakSet<RecognitionDeterministicRuntime>();
// TEST issuance only: a permit is single-use in this process, even after
// its runtime is retired. The bounded set grants no durable Staging authority.
const usedSyntheticPermits=new Map<string,number>();
const syntheticCandidates=new WeakMap<RecognitionDeterministicRuntime,Readonly<{permit:SyntheticCandidateSettings;binding:RecognitionDeterministicBinding;verify:typeof import('./analyzer-recognition-synthetic-candidate-policy.ts').verifySyntheticCandidateOwner}>>();
export function isRecognitionDeterministicRuntime(value:unknown,pool:Pool):value is RecognitionDeterministicRuntime{
 return !!value&&typeof value==='object'&&active.has(value as RecognitionDeterministicRuntime)&&
  (value as RecognitionDeterministicRuntime).pool===pool;
}

/** Never mint provider credentials. The normal server boot independently
 * checks application object ownership; this capability checks it as well
 * because the same executor is reusable by another authorized entry point. */
export async function issueRecognitionDeterministicRuntime(pool:Pool,expectedDatabase?:string):Promise<RecognitionDeterministicRuntime>{
 const database=await verifyRecognitionDeterministicPool(pool,expectedDatabase);
 const runtime=Object.freeze({pool,version:deterministicRecognitionVersion,database});
 active.add(runtime);return runtime;
}

type ApplicationBinding=Readonly<{deterministicRecognition:typeof recognitionApplicationVersion;archiveProfile:string;syntheticExactRef?:string}>;
const applications=new WeakMap<RecognitionDeterministicRuntime,{archive:OperatorStatementArchive;binding:ApplicationBinding;live:ArchiveModule['isOperatorStatementArchive'];owner:ArchiveModule['operatorStatementArchiveAllowsOwner']}>();
const applicationBindings=new WeakMap<ApplicationBinding,RecognitionDeterministicRuntime>();
const archivePools=new WeakMap<OperatorStatementArchive,Pool>();
/** Explicit application composition. No HTTP, environment switch, provider,
 * in-memory calendar, seeded text or task ID can confer statement authority. */
export async function issueRecognitionApplicationRuntime(config:Config,archive:OperatorStatementArchive,explicit?:Readonly<{purpose:typeof syntheticExactRefPurpose|typeof syntheticConsumersPurpose;ownerId:string;manifest:string}>):Promise<RecognitionDeterministicRuntime>{
 assertRecognitionLocalComposition(config);
 const {isOperatorStatementArchive,operatorStatementArchiveAllowsOwner,operatorStatementArchiveBinding}=await import('./analyzer-statement-source-archive.ts');
 if(!isOperatorStatementArchive(archive))throw new TypeError('ANALYZER_APPLICATION_ARCHIVE_DENIED');
 const pool=config.pool,database=await verifyRecognitionDeterministicPool(pool);
 const profile=operatorStatementArchiveBinding(archive);
 if(!profile||archivePools.has(archive)&&archivePools.get(archive)!==pool)throw new TypeError('ANALYZER_APPLICATION_ARCHIVE_DENIED');
 if(explicit&&(config.environment!=='test'||!(explicit.purpose===syntheticExactRefPurpose&&explicit.manifest===syntheticExactRefDigest&&syntheticExactRefDigest===pinnedExactRefDigest||
   explicit.purpose===syntheticConsumersPurpose&&explicit.manifest===syntheticConsumersDigest&&syntheticConsumersDigest===pinnedConsumersDigest)||
   !/^synthetic-source-archive-[a-f0-9]{16}$/u.test(explicit.ownerId)||!operatorStatementArchiveAllowsOwner(archive,explicit.ownerId)))throw new TypeError('ANALYZER_EXACT_REFERENCE_OPT_IN_DENIED');
 const artifact=explicit?await (await import('./analyzer-recognition-synthetic-candidate-policy.ts')).inspectSyntheticCandidateArtifact():undefined;
 const binding=Object.freeze({deterministicRecognition:recognitionApplicationVersion,archiveProfile:profile,...(explicit?{syntheticExactRef:recognitionDigest({owner:explicit.ownerId,purpose:explicit.purpose,manifest:explicit.manifest,artifact})}:{})});
 const runtime=Object.freeze({pool,database,version:recognitionApplicationVersion});
 archivePools.set(archive,pool);applications.set(runtime,{archive,binding,live:isOperatorStatementArchive,owner:operatorStatementArchiveAllowsOwner});applicationBindings.set(binding,runtime);active.add(runtime);
 if(explicit){const g=Object.freeze({ownerId:explicit.ownerId,scope:binding.syntheticExactRef!,purpose:explicit.purpose});exactReferenceGrants.set(runtime,g);grantRuntimes.set(g,runtime);}
 return runtime;
}
type ExactGrant=Readonly<{ownerId:string;scope:string;purpose:typeof syntheticExactRefPurpose|typeof syntheticConsumersPurpose}>;
const exactReferenceGrants=new WeakMap<RecognitionDeterministicRuntime,ExactGrant>(),grantRuntimes=new WeakMap<ExactGrant,RecognitionDeterministicRuntime>();
export function currentSyntheticExactGrant(g:ExactGrant|undefined,owner:unknown){
 const r=g&&grantRuntimes.get(g),a=r&&applications.get(r);return !!r&&!!a&&g!.ownerId===owner&&!!readRecognitionApplicationArchive(r,r.pool)&&a.owner(a.archive,g!.ownerId);
}
export function readSyntheticExactGrant(r:RecognitionDeterministicRuntime|undefined,owner:string){const g=r&&exactReferenceGrants.get(r);return currentSyntheticExactGrant(g,owner)?g:undefined;}
export type SyntheticExactRefGrant=ExactGrant;
export function readRecognitionApplicationArchive(runtime:unknown,pool:Pool):OperatorStatementArchive|undefined{
 if(!isRecognitionDeterministicRuntime(runtime,pool))return undefined;
 const a=applications.get(runtime);return a&&a.live(a.archive)&&archivePools.get(a.archive)===pool?a.archive:undefined;
}
export function isRecognitionApplicationRuntime(runtime:unknown,pool:Pool):boolean{return !!readRecognitionApplicationArchive(runtime,pool);}
export function recognitionApplicationArchiveDatabase(binding:unknown,archive:unknown):string|undefined{
 if(!binding||typeof binding!=='object'||!archive)return undefined;
 const runtime=applicationBindings.get(binding as ApplicationBinding);
 return runtime&&readRecognitionApplicationArchive(runtime,runtime.pool)===archive?runtime.database:undefined;
}
export function isRecognitionApplicationArchiveBinding(binding:unknown,archive:unknown):boolean{
 return recognitionApplicationArchiveDatabase(binding,archive)!==undefined;
}

async function verifyRecognitionDeterministicPool(pool:Pool,expectedDatabase?:string){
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
 return row.database;
}

/** Only an explicitly composed disposable TEST process can issue this. No
 * standard env, browser, release JSON or staging owner can obtain a handle. */
export async function issueSyntheticRecognitionCandidateRuntime(config:Config,settings:unknown):Promise<RecognitionDeterministicRuntime>{
 if(config.environment!=='test')throw new TypeError('ANALYZER_SYNTHETIC_CANDIDATE_DENIED');
 const {assertSyntheticCandidateComposition,inspectSyntheticCandidateArtifact,readSyntheticCandidateSettings,syntheticCandidateNamespace,verifySyntheticCandidateOwner}=
  await import('./analyzer-recognition-synthetic-candidate-policy.ts');
 assertSyntheticCandidateComposition(config);
 const permit=readSyntheticCandidateSettings(settings),pool=config.pool;
 if(usedSyntheticPermits.has(permit.permitId))throw new TypeError('ANALYZER_SYNTHETIC_CANDIDATE_PERMIT_USED');
 if(!same(await inspectSyntheticCandidateArtifact(),permit.artifact))throw new TypeError('ANALYZER_SYNTHETIC_CANDIDATE_ARTIFACT_DENIED');
 const database=await verifyRecognitionDeterministicPool(pool,permit.database.name);
 const db=await pool.connect();
 try{
  await db.query('BEGIN READ ONLY');
  await db.query("SELECT set_config('app.user_id',$1,true)",[permit.owner.id]);
  if(!await verifySyntheticCandidateOwner(db,permit,permit.owner.id)||!await hasCustomerAnalyzerEntitlement(db,permit.owner.id,database))
   throw new TypeError('ANALYZER_SYNTHETIC_CANDIDATE_OWNER_DENIED');
  await db.query('COMMIT');
 }catch(error){try{await db.query('ROLLBACK');}catch{db.release(true);throw error;}db.release();throw error;}
 db.release();
 if(!same(await inspectSyntheticCandidateArtifact(),permit.artifact)||Date.now()>=permit.validUntilMs)
  throw new TypeError('ANALYZER_SYNTHETIC_CANDIDATE_ARTIFACT_DENIED');
 const now=Date.now();
 for(const [id,expiry] of usedSyntheticPermits)if(expiry<=now)usedSyntheticPermits.delete(id);
 if(usedSyntheticPermits.size>=128||usedSyntheticPermits.has(permit.permitId)||now>=permit.validUntilMs)
  throw new TypeError('ANALYZER_SYNTHETIC_CANDIDATE_PERMIT_USED');
 usedSyntheticPermits.set(permit.permitId,permit.validUntilMs);
 const runtime=Object.freeze({pool,version:recognitionSyntheticCandidateVersion,database});
 const binding=Object.freeze({deterministicRecognition:recognitionSyntheticCandidateVersion,candidateNamespace:syntheticCandidateNamespace(permit)});
 syntheticCandidates.set(runtime,Object.freeze({permit,binding,verify:verifySyntheticCandidateOwner}));active.add(runtime);return runtime;
}
export function retireRecognitionDeterministicRuntime(runtime:RecognitionDeterministicRuntime):void{
 active.delete(runtime);syntheticCandidates.delete(runtime);applications.delete(runtime);
}

/** Server-owned authorizer is the existing signed-session check, not a
 * submitted owner ID. A real entitlement is verified independently of it
 * and of the in-process hold on the exact pool. Call under the store fence. */
export async function requireDeterministicRecognitionAccess(db:PoolClient,runtime:RecognitionDeterministicRuntime,pool:Pool,
 userId:string):Promise<void>{
 if(!isRecognitionDeterministicRuntime(runtime,pool))throw new HttpError(503,'AI_UNAVAILABLE');
 const application=readRecognitionApplicationArchive(runtime,pool);
 if(runtime.version===recognitionApplicationVersion&&(!application||!applications.get(runtime)?.owner(application,userId)))
  throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
 const candidate=syntheticCandidates.get(runtime);
 if(runtime.version===recognitionSyntheticCandidateVersion&&(!candidate||!await candidate.verify(db,candidate.permit,userId)))
  throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
 if(!await hasCustomerAnalyzerEntitlement(db,userId,runtime.database))throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
 if(!isRecognitionDeterministicRuntime(runtime,pool)||application&&readRecognitionApplicationArchive(runtime,pool)!==application||candidate&&Date.now()>=candidate.permit.validUntilMs)throw new HttpError(503,'AI_UNAVAILABLE');
}
export const deterministicRecognitionBinding=Object.freeze({deterministicRecognition:deterministicRecognitionVersion});

export type RecognitionDeterministicBinding=typeof deterministicRecognitionBinding|ApplicationBinding|Readonly<{
 deterministicRecognition:typeof recognitionSyntheticCandidateVersion;candidateNamespace:string;
}>;
export const isSyntheticRecognitionCandidateRuntime=(runtime:RecognitionDeterministicRuntime)=>runtime.version===recognitionSyntheticCandidateVersion;
export function recognitionDeterministicRequestBinding(runtime:RecognitionDeterministicRuntime):RecognitionDeterministicBinding{
 if(!isRecognitionDeterministicRuntime(runtime,runtime.pool))throw new HttpError(503,'AI_UNAVAILABLE');
 if(runtime.version===recognitionApplicationVersion){
  const a=applications.get(runtime);if(!a||!readRecognitionApplicationArchive(runtime,runtime.pool))throw new HttpError(503,'AI_UNAVAILABLE');
  return a.binding;
 }
 return syntheticCandidates.get(runtime)?.binding??deterministicRecognitionBinding;
}
