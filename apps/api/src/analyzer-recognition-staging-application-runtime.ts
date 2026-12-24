/** Separate stage-only model runtime authority. Not a local deterministic
 * runtime, not an operator calendar grant, not mounted by main/createServer.
 * Nothing in an HTTP body, env flag, test provider or public-shaped permit
 * can mint this handle. Live startup remains deliberately blocked. */
import {Client,Pool,type PoolClient} from 'pg';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {isKmsKey} from './kms.ts';
import {assistantRuntimeManifest} from './analyzer-assistant-manifest.ts';
import {hasCustomerAnalyzerEntitlement} from './analyzer-access.ts';
import {nextPublicationSessionGuard} from './analyzer-next-session-latch.ts';
import {type StagingRecognitionReleasePin,recognitionStagingReleasePinCurrent,readRecognitionStagingReleaseOwner,
 verifyRecognitionStagingDatabase,readStagingLedgerApproval,readStagingReceiptCompatibility,type StagingReceiptCompatibilityEvidence} from './analyzer-recognition-staging-release.ts';
import {type OperatorStatementArchive,operatorStatementArchiveBinding,isOperatorStatementArchiveReleaseCandidate} from './analyzer-statement-source-archive.ts';
import {type AssistantProvider} from './analyzer-assistant-provider.ts';
import {matchesStagingStatementSourceConfig} from './analyzer-recognition-staging-source-manifest.ts';
import type {Config} from './types.ts';
import {HttpError} from './types.ts';

export const recognitionStagingApplicationVersion='cashneuro-recognition-staging-application/1' as const;
export type RecognitionStagingApplicationRuntime=Readonly<{version:typeof recognitionStagingApplicationVersion;pool:Pool;database:'finance_staging';
 binding:Readonly<{recognitionStagingApplication:typeof recognitionStagingApplicationVersion;releaseBinding:string;archiveProfile:string;scope:'model_stated_only'}>}>;
type ReleaseOwner=NonNullable<ReturnType<typeof readRecognitionStagingReleaseOwner>>;
type Authorize=(db:PoolClient)=>Promise<void>;
type Owned=Readonly<{config:Readonly<Config>;pin:StagingRecognitionReleasePin;provider:AssistantProvider;archive:OperatorStatementArchive;
 ownerId:string;initial:ReleaseOwner;wrappingDigest:string;held:WeakMap<PoolClient,object>;stop:()=>void}>;
const active=new WeakMap<RecognitionStagingApplicationRuntime,Owned>(),pending=new WeakSet<Pool>(),poolRuntime=new WeakMap<Pool,RecognitionStagingApplicationRuntime>();
const usedPins=new WeakSet<StagingRecognitionReleasePin>();
const deny=()=>new TypeError('ANALYZER_STAGING_APPLICATION_RUNTIME_DENIED');
/** Do not accept fixture pool methods or a caller's database callback as
 * independent instance evidence. Genuine client membership plus SQL role,
 * cluster/database/transport and live actor proof are all necessary. */
const actualPool=(p:Pool)=>p instanceof Pool&&p.constructor===Pool&&p.connect===Pool.prototype.connect&&p.query===Pool.prototype.query;
function actualClient(c:PoolClient):boolean{const raw:unknown=c;return raw instanceof Client&&Object.getPrototypeOf(raw)===Client.prototype&&raw.query===Client.prototype.query;}
const manifestPins=(o:ReleaseOwner)=>({sourceSha256:o.artifact.sourceSha256,archiveBinding:o.archiveBinding,apiOrigin:o.apiOrigin,webOrigin:o.webOrigin,connectionPort:o.databaseIdentity.connectionPort});
function configMatches(config:Readonly<Config>,provider:AssistantProvider,release:ReleaseOwner){
 return actualPool(config.pool)&&matchesStagingStatementSourceConfig(config,manifestPins(release))&&
  isKmsKey(config.kmsKey,'staging/finance',config.wrappingKey)&&config.assistantProvider===provider&&
  config.taskProvider===undefined&&config.yandexAnalyzer===undefined&&config.analyzerAdapter===undefined&&config.analyzerNextAll!==true;
}
const wrappingDigest=(config:Readonly<Config>)=>createHash('sha256').update(config.wrappingKey).digest('hex');
function current(s:Owned){
 const r=readRecognitionStagingReleaseOwner(s.pin,s.config.pool,s.provider,s.ownerId);
 return r&&r.email===s.initial.email&&r.binding===s.initial.binding&&same(r.databaseIdentity,s.initial.databaseIdentity)&&
  same(r.artifact,s.initial.artifact)&&r.apiOrigin===s.initial.apiOrigin&&r.webOrigin===s.initial.webOrigin&&r.archiveBinding===s.initial.archiveBinding&&
  recognitionStagingReleasePinCurrent(s.pin,s.config.pool,s.provider,s.archive)&&isOperatorStatementArchiveReleaseCandidate(s.archive)&&
  operatorStatementArchiveBinding(s.archive)===r.archiveBinding&&configMatches(s.config,s.provider,r)&&wrappingDigest(s.config)===s.wrappingDigest?r:null;
}
async function currentOwner(db:PoolClient,ownerId:string,email:string){
 // The caller must be in the actual RLS owner transaction. Use exact
 // identity/email from the signed cohort, not a supplied email or entitlement
 // bypass. Real entitlement also checks current active account security.
 const row=await db.query(`SELECT 1 FROM identity.auth_user u WHERE u.id=$1 AND u.email=$2 AND u.email_verified
  AND u.id=current_setting('app.user_id',true) AND current_setting('transaction_isolation')='read committed'`,[ownerId,email]);
 return row.rowCount===1&&await hasCustomerAnalyzerEntitlement(db,ownerId);
}
/** An explicitly pre-provisioned signed stage permit, actual artifact and
 * KMS material, genuine staged SQL connection, actual eligible owner. The
 * independently issued permit already binds the exact provider+archive and
 * cluster identity. No `finance_security_test_*`, direct fake client, mock
 * KMS, wildcard or staging flag can obtain this runtime. No server mount. */
export async function issueRecognitionStagingApplicationRuntime(config:Config,pin:StagingRecognitionReleasePin,
 provider:AssistantProvider,archive:OperatorStatementArchive,ownerId:string):Promise<RecognitionStagingApplicationRuntime>{
 const snapshot=Object.freeze({...config,...(config.analyzerNextEmails?{analyzerNextEmails:Object.freeze([...config.analyzerNextEmails])}:{})}),pool=snapshot.pool,initial=readRecognitionStagingReleaseOwner(pin,pool,provider,ownerId);
 if(!initial||!configMatches(snapshot,provider,initial)||!recognitionStagingReleasePinCurrent(pin,pool,provider,archive)||
  !isOperatorStatementArchiveReleaseCandidate(archive)||operatorStatementArchiveBinding(archive)!==initial.archiveBinding||
  usedPins.has(pin)||pending.has(pool)||poolRuntime.has(pool))throw deny();
 pending.add(pool);
 const held=new WeakMap<PoolClient,object>();
 // Only clients checked out from this exact instrumented Pool are eligible.
 // Release/connection removal immediately retires that connection's grant.
 const acquired=(db:PoolClient)=>{if(actualClient(db))held.set(db,{});},released=(_err:Error,db:PoolClient)=>held.delete(db),removed=(db:PoolClient)=>held.delete(db);
 const stop=()=>{pool.removeListener('acquire',acquired);pool.removeListener('release',released);pool.removeListener('remove',removed);};
 pool.on('acquire',acquired);pool.on('release',released);pool.on('remove',removed);
 const state:Owned=Object.freeze({config:snapshot,pin,provider,archive,ownerId,initial,wrappingDigest:wrappingDigest(snapshot),held,stop});
 let db:PoolClient|undefined,destroy=false,transaction=false,success=false;
 try{
  if((await assistantRuntimeManifest()).sourceSha256!==initial.artifact.sourceSha256||!current(state))throw deny();
  db=await pool.connect();
  if(!held.has(db)||!actualClient(db)||!current(state))throw deny();
  await db.query('BEGIN READ ONLY');transaction=true;
  if(!await verifyRecognitionStagingDatabase(db,initial.databaseIdentity))throw deny();
  await db.query("SELECT set_config('app.user_id',$1,true),set_config('statement_timeout','8s',true)",[ownerId]);
  if(!await verifyRecognitionStagingDatabase(db,initial.databaseIdentity,ownerId)||!await currentOwner(db,ownerId,initial.email)||!current(state))throw deny();
  await db.query('COMMIT');transaction=false;
  if((await assistantRuntimeManifest()).sourceSha256!==initial.artifact.sourceSha256||!current(state)||usedPins.has(pin)||poolRuntime.has(pool))throw deny();
  const runtime:RecognitionStagingApplicationRuntime=Object.freeze({version:recognitionStagingApplicationVersion,pool,database:'finance_staging',
   binding:Object.freeze({recognitionStagingApplication:recognitionStagingApplicationVersion,releaseBinding:initial.binding,archiveProfile:initial.archiveBinding,scope:'model_stated_only'})});
  active.set(runtime,state);poolRuntime.set(pool,runtime);usedPins.add(pin);success=true;return runtime;
 }catch{
  if(transaction&&db)try{await db.query('ROLLBACK');}catch{destroy=true;}
  throw deny();
 }finally{if(db)db.release(destroy);pending.delete(pool);if(!success)stop();}
}
function owned(runtime:unknown,pool:Pool){
 if(!runtime||typeof runtime!=='object')return null;
 const r=runtime as RecognitionStagingApplicationRuntime,s=active.get(r);
 return s&&r.pool===pool&&poolRuntime.get(pool)===r&&s.config.pool===pool&&current(s)?s:null;
}
export function isRecognitionStagingApplicationRuntime(runtime:unknown,pool:Pool):runtime is RecognitionStagingApplicationRuntime{return !!owned(runtime,pool);}
/** The future stock server adapter must bind the same complete configuration;
 * a nominal runtime on the same pool is not permission to change secrets,
 * provider, origins, flags, payment/KMS or any optional service. */
export function matchesRecognitionStagingApplicationMount(runtime:unknown,config:Config):boolean{
 const s=owned(runtime,config.pool);if(!s)return false;
 const keys=Reflect.ownKeys(s.config);
 return Reflect.ownKeys(config).length===keys.length&&keys.every(k=>{
  const a=Object.getOwnPropertyDescriptor(s.config,k),b=Object.getOwnPropertyDescriptor(config,k);
  return !!a?.enumerable&&!!b?.enumerable&&Object.hasOwn(a,'value')&&Object.hasOwn(b,'value')&&
   (k==='analyzerNextEmails'?same(a.value,b.value):a.value===b.value);
 });
}
/** Private model-only adapter accessor. No archive handle, account facts,
 * SQL callback or calendar/ledger authority returned. The recipient MUST
 * call requireRecognitionStagingApplicationAccess under its bound session
 * both before reserve/dispatch and again before publication/readback. */
export function readRecognitionStagingApplicationOwner(runtime:unknown,pool:Pool,ownerId:string){
 const s=owned(runtime,pool);return s&&s.ownerId===ownerId?Object.freeze({email:s.initial.email,pin:s.pin,provider:s.provider}):null;
}
export async function requireRecognitionStagingApplicationAccess(db:PoolClient,runtime:RecognitionStagingApplicationRuntime,pool:Pool,
 ownerId:string,authorize:Authorize){
 const s=owned(runtime,pool),checkout=s?.held.get(db);if(!s||s.ownerId!==ownerId||!actualClient(db)||!checkout)throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
 const guard=nextPublicationSessionGuard(authorize,ownerId);if(!guard)throw new HttpError(401,'AUTH_REQUIRED');
 if(!await verifyRecognitionStagingDatabase(db,s.initial.databaseIdentity,ownerId))throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
 // The final session check takes a transaction lock. Require one actual
 // transaction throughout this authorization (not an auto-committed query,
 // released/reacquired Client or owner/session switch on that Client).
 const tx=(await db.query<{tx:string}>(`SELECT pg_current_xact_id()::text AS tx`)).rows[0]?.tx;
 if(!tx||!await currentOwner(db,ownerId,s.initial.email))throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
 await guard(db);
 const fresh=(await db.query<{tx:string|null}>(`SELECT pg_current_xact_id_if_assigned()::text AS tx WHERE current_setting('app.user_id',true)=$1`,[ownerId])).rows[0]?.tx;
 if(fresh!==tx||owned(runtime,pool)!==s||s.held.get(db)!==checkout)throw new HttpError(503,'AI_UNAVAILABLE');
}
export const stagingLedgerRecognitionVersion='cashneuro-recognition-staging-attested-ledger/1' as const;
export type StagingLedgerRecognitionBinding=Readonly<{deterministicRecognition:typeof stagingLedgerRecognitionVersion;releaseBinding:string;archiveProfile:string;ownerId:string;approvalDigest:string}>;
const ledgerApprovals=new WeakMap<RecognitionStagingApplicationRuntime,Readonly<{payload:string;signature:string;binding:StagingLedgerRecognitionBinding}>>();
/** Trusted composition only. No configuration flag, request or DB row conveys
 * this separate policy. No runtime is mounted or activated by this function. */
export function installRecognitionStagingLedgerApproval(runtime:RecognitionStagingApplicationRuntime,pool:Pool,ownerId:string,payload:string,signature:string){
 const s=owned(runtime,pool),digest=s&&s.ownerId===ownerId&&readStagingLedgerApproval(s.pin,payload,signature,ownerId);
 if(!s||!digest||ledgerApprovals.has(runtime))throw deny();
 const binding=Object.freeze({deterministicRecognition:stagingLedgerRecognitionVersion,releaseBinding:runtime.binding.releaseBinding,
  archiveProfile:runtime.binding.archiveProfile,ownerId,approvalDigest:digest});
 ledgerApprovals.set(runtime,Object.freeze({payload,signature,binding}));
}
export function readRecognitionStagingLedger(runtime:RecognitionStagingApplicationRuntime,pool:Pool,ownerId:string){
 const s=owned(runtime,pool),grant=ledgerApprovals.get(runtime);
 if(!s||s.ownerId!==ownerId||!grant||readStagingLedgerApproval(s.pin,grant.payload,grant.signature,ownerId)!==grant.binding.approvalDigest)return null;
 return Object.freeze({archive:s.archive,binding:grant.binding});
}
type ReceiptCompatibility=NonNullable<ReturnType<typeof readStagingReceiptCompatibility>>;
const receiptCompatibility=new WeakMap<RecognitionStagingApplicationRuntime,Readonly<StagingReceiptCompatibilityEvidence>[]>();
export function installRecognitionStagingReceiptCompatibility(runtime:RecognitionStagingApplicationRuntime,pool:Pool,ownerId:string,evidence:StagingReceiptCompatibilityEvidence){
 const s=owned(runtime,pool),activeLedger=readRecognitionStagingLedger(runtime,pool,ownerId);
 const copy=Object.freeze({payload:evidence.payload,signature:evidence.signature,previousPermit:evidence.previousPermit,previousSignature:evidence.previousSignature});
 const prior=s&&s.ownerId===ownerId&&readStagingReceiptCompatibility(s.pin,copy,ownerId,activeLedger?.binding.approvalDigest);
 const installed=receiptCompatibility.get(runtime)??[];
 if(!prior||installed.length>=3||installed.some(e=>same(readStagingReceiptCompatibility(s!.pin,e,ownerId,activeLedger?.binding.approvalDigest),prior)))throw deny();
 receiptCompatibility.set(runtime,[...installed,copy]);
}
export function readRecognitionStagingCompatibleReceipt(runtime:RecognitionStagingApplicationRuntime,pool:Pool,ownerId:string,oldBinding:unknown){
 const s=owned(runtime,pool),ledger=readRecognitionStagingLedger(runtime,pool,ownerId);
 if(!s||s.ownerId!==ownerId)return null;
 for(const e of receiptCompatibility.get(runtime)??[]){
  const p=readStagingReceiptCompatibility(s.pin,e,ownerId,ledger?.binding.approvalDigest);
  if(p&&same(p,oldBinding))return Object.freeze({binding:p as ReceiptCompatibility,archive:p.deterministicRecognition===stagingLedgerRecognitionVersion?ledger?.archive:undefined});
 }
 return null;
}
export function retireRecognitionStagingApplicationRuntime(runtime:RecognitionStagingApplicationRuntime){
 const s=active.get(runtime);if(!s)return;ledgerApprovals.delete(runtime);receiptCompatibility.delete(runtime);active.delete(runtime);if(poolRuntime.get(runtime.pool)===runtime)poolRuntime.delete(runtime.pool);s.stop();
 // The composition root separately retires the shared release/archive and
 // destroys KMS credentials on shutdown; no reusing the same nominal pin.
}
