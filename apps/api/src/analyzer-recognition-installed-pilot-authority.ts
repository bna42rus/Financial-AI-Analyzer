import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {isDeepStrictEqual as same} from 'node:util';
import {Client,Pool} from 'pg';
import {hasCustomerAnalyzerEntitlement} from './analyzer-access.ts';
import {isSyntheticRecognitionCandidateRuntime,recognitionDeterministicRequestBinding,retireRecognitionDeterministicRuntime,
 type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {matchesRecognitionLocalPool} from './analyzer-recognition-local-policy.ts';
import {inspectSyntheticCandidateArtifact,readSyntheticCandidateSettings,syntheticCandidateNamespace,verifySyntheticCandidateOwner,
 type SyntheticCandidateSettings} from './analyzer-recognition-synthetic-candidate-policy.ts';
import type {Config} from './types.ts';

export const installedSyntheticRecognitionPilotPermitVersion='cashneuro-installed-synthetic-recognition-pilot-permit/1';
export type InstalledSyntheticRecognitionPilotPermit=Readonly<{version:typeof installedSyntheticRecognitionPilotPermitVersion}>;
const entry=new URL('./analyzer-recognition-installed-pilot.ts',import.meta.url);
const local='127.0.0.1';
const maxPermitMs=60*60*1000;
const configKeys=['profile','pool','baseURL','origin','authSecret','wrappingKey','environment'] as const;
const hex64=(x:unknown):x is string=>typeof x==='string'&&x.length===64&&/^[a-f0-9]+$/u.test(x);
type Approved=Extract<SyntheticCandidateSettings,{policy:'synthetic_approved_s_c_credit_only'}>;
type Registration={initial:Config;snapshot:Config;candidate:Approved;entrySha256:string;used:boolean;opened:boolean;runtime?:RecognitionDeterministicRuntime};
const issued=new WeakMap<InstalledSyntheticRecognitionPilotPermit,Registration>();
const spent=new Map<string,number>();

function localOrigin(value:unknown){
 if(typeof value!=='string')return false;
 try{
  const url=new URL(value);
  return url.protocol==='http:'&&url.hostname===local&&url.origin===value&&Number(url.port)>=1024&&Number(url.port)<=65535;
 }catch{return false;}
}
function closedConfig(value:unknown):value is Config{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==configKeys.length||
   !configKeys.every(k=>{const d=Object.getOwnPropertyDescriptor(value,k);return !!d?.enumerable&&Object.hasOwn(d,'value');}))return false;
 const c=value as Config;
 return c.profile==='finance'&&c.environment==='test'&&localOrigin(c.baseURL)&&localOrigin(c.origin)&&
  typeof c.authSecret==='string'&&c.authSecret.length>=32&&c.authSecret.length<=256&&Buffer.isBuffer(c.wrappingKey)&&c.wrappingKey.byteLength===32&&
  c.pool instanceof Pool;
}
function closedPool(pool:Pool,db:Approved['database']){
 const options=(pool as Pool&{options?:{host?:string;port?:number;database?:string;user?:string;connectionString?:unknown;stream?:unknown;Client?:unknown}}).options;
 return !!options&&options.host===local&&options.port===db.port&&options.database===db.name&&options.user==='finance_api'&&
  options.connectionString===undefined&&options.stream===undefined&&options.Client===undefined&&
  /^finance_security_test_[0-9a-f]{16}$/u.test(db.name)&&matchesRecognitionLocalPool(pool,db.name);
}

/** Pure preflight only. No pool/socket, artifact, option provided by a client,
 * or wrapper receipt can turn these accepted values into a permit. The older
 * S-C scenario is the only supported source; do not renew/expand it here. */
export function readInstalledSyntheticRecognitionPilotInputs(config:unknown,settings:unknown,expectedEntrySha256:unknown,nowMs=Date.now()){
 if(!closedConfig(config)||!hex64(expectedEntrySha256)||!Number.isSafeInteger(nowMs)||nowMs<0)return null;
 try{
  const candidate=readSyntheticCandidateSettings(settings,nowMs);
  if(candidate.policy!=='synthetic_approved_s_c_credit_only'||candidate.validUntilMs>nowMs+maxPermitMs||
    !closedPool(config.pool,candidate.database))return null;
  return {candidate,entrySha256:expectedEntrySha256};
 }catch{return null;}
}

/** Trusted startup work only, never HTTP. Active root SHA/tree includes the
 * separately pinned pilot source but not an ignored or altered file. The
 * incumbent assistant manifest does not authorize or replace the pilot entry. */
export async function inspectInstalledSyntheticRecognitionPilotArtifact(){
 const before=await inspectSyntheticCandidateArtifact(),bytes=await readFile(entry);
 if(bytes.byteLength===0||bytes.byteLength>131072)throw new TypeError('INSTALLED_SYNTHETIC_PILOT_ARTIFACT_DENIED');
 const entrySha256=createHash('sha256').update(bytes).digest('hex');
 if(!same(before,await inspectSyntheticCandidateArtifact()))throw new TypeError('INSTALLED_SYNTHETIC_PILOT_ARTIFACT_DENIED');
 return Object.freeze({artifact:before,entrySha256});
}
async function ownerOnDisposableTcp(pool:Pool,p:Approved){
 const db=await pool.connect();let destroy=false;
 try{
  if(!(db instanceof Client))return false;
  await db.query('BEGIN READ ONLY');
  await db.query("SELECT set_config('app.user_id',$1,true),set_config('statement_timeout','4s',true)",[p.owner.id]);
  const result=await db.query<{ok:boolean}>(`SELECT current_database()=$2 AND inet_server_port()=$3
   AND current_user='finance_api' AND session_user='finance_api' AND NOT r.rolsuper AND NOT r.rolbypassrls
   AND host(inet_server_addr())='127.0.0.1' AND host(inet_client_addr())='127.0.0.1'
   AND current_setting('listen_addresses')='127.0.0.1' AND current_setting('server_version_num') ~ '^18[0-9]{4}$'
   AND nullif(current_setting('app.user_id',true),'')=$1
   AND NOT EXISTS (SELECT 1 FROM pg_namespace n JOIN pg_class c ON c.relnamespace=n.oid
    WHERE n.nspname IN ('identity','control','access','commerce','finance','protected_keys') AND (n.nspowner=r.oid OR c.relowner=r.oid))
   AND (SELECT count(*)=5 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity)
    FROM pg_namespace n JOIN pg_class c ON c.relnamespace=n.oid
    WHERE n.nspname='finance' AND c.relname IN ('workspace','account','transaction','source_observation','analyzer_chat'))
   AND EXISTS(SELECT 1 FROM identity.auth_user u WHERE u.id=$1 AND u.email=$4 AND u.email_verified) AS ok
   FROM pg_roles r WHERE r.rolname=current_user`,[p.owner.id,p.database.name,p.database.port,p.owner.id+'@example.test']);
  const ok=result.rowCount===1&&result.rows[0]?.ok===true&&
   await verifySyntheticCandidateOwner(db,p,p.owner.id)&&await hasCustomerAnalyzerEntitlement(db,p.owner.id,p.database.name);
  await db.query('COMMIT');return ok;
 }catch(error){try{await db.query('ROLLBACK');}catch{destroy=true;}throw error;}
 finally{db.release(destroy);}
}
function sameRegisteredConfig(reg:Registration,c:unknown){
 const s=reg.snapshot;
 return c===reg.initial&&closedConfig(c)&&closedPool(c.pool,reg.candidate.database)&&
  c.pool===s.pool&&c.baseURL===s.baseURL&&c.origin===s.origin&&c.authSecret===s.authSecret&&c.wrappingKey.equals(s.wrappingKey);
}

/** The local test/operator startup is the only caller. The permit is an
 * in-process identity and never serializes authorization. A bounded nonce
 * is spent before awaiting evidence; failures cannot re-arm this run. */
export async function issueInstalledSyntheticRecognitionPilotPermit(config:Config,settings:unknown,expectedEntrySha256:unknown):
 Promise<InstalledSyntheticRecognitionPilotPermit|null>{
 const inputs=readInstalledSyntheticRecognitionPilotInputs(config,settings,expectedEntrySha256);
 if(!inputs)return null;
 const {candidate,entrySha256}=inputs,now=Date.now();
 for(const [id,expiry] of spent)if(expiry<=now)spent.delete(id);
 if(spent.size>=64||spent.has(candidate.permitId))return null;
 spent.set(candidate.permitId,candidate.validUntilMs);
 const snapshot=Object.freeze({...config,wrappingKey:Buffer.from(config.wrappingKey)});
 const state:Registration={initial:config,snapshot,candidate,entrySha256,used:false,opened:false};
 const live=()=>sameRegisteredConfig(state,config)&&Date.now()<candidate.validUntilMs;
 const artifacts=async()=>same(await inspectInstalledSyntheticRecognitionPilotArtifact(),{artifact:candidate.artifact,entrySha256});
 try{
  if(!live()||!await artifacts()||!live()||!await ownerOnDisposableTcp(snapshot.pool,candidate)||!await artifacts()||!live())return null;
  const permit=Object.freeze({version:installedSyntheticRecognitionPilotPermitVersion} as const);
  issued.set(permit,state);
  return permit;
 }catch{return null;}
}

/** Return only the incumbent inputs for the existing runtime issuer to
 * independently verify. Consumption is atomic in process, including
 * failure; an issued local wrapper is not a native grant or checkpoint. */
export async function consumeInstalledSyntheticRecognitionPilotPermit(permit:InstalledSyntheticRecognitionPilotPermit,config:Config){
 const reg=issued.get(permit);
 if(!reg||reg.used)return null;
 reg.used=true;
 try{
  if(!sameRegisteredConfig(reg,config)||Date.now()>=reg.candidate.validUntilMs||
    !same(await inspectInstalledSyntheticRecognitionPilotArtifact(),{artifact:reg.candidate.artifact,entrySha256:reg.entrySha256})||
    issued.get(permit)!==reg||!sameRegisteredConfig(reg,config)||Date.now()>=reg.candidate.validUntilMs)return null;
  reg.opened=true;
  return Object.freeze({config:Object.freeze({...reg.snapshot,wrappingKey:Buffer.from(reg.snapshot.wrappingKey)}),settings:reg.candidate});
 }catch{return null;}
}
/** Tie synchronous revocation to the one real incumbent runtime, rather
 * than to closing a socket or relying on a cloned wrapper capability. This
 * must succeed before the isolated launcher calls listen(). */
export function bindInstalledSyntheticRecognitionPilotRuntime(permit:InstalledSyntheticRecognitionPilotPermit,config:Config,
 runtime:RecognitionDeterministicRuntime):boolean{
 const reg=issued.get(permit);
 if(!reg?.opened||reg.runtime||!sameRegisteredConfig(reg,config)||Date.now()>=reg.candidate.validUntilMs||
    runtime.pool!==reg.snapshot.pool||runtime.database!==reg.candidate.database.name||!isSyntheticRecognitionCandidateRuntime(runtime))return false;
 try{
  const binding=recognitionDeterministicRequestBinding(runtime);
  if(!('candidateNamespace' in binding)||binding.candidateNamespace!==syntheticCandidateNamespace(reg.candidate))return false;
  reg.runtime=runtime;return true;
 }catch{return false;}
}
export function retireInstalledSyntheticRecognitionPilotPermit(permit:InstalledSyntheticRecognitionPilotPermit):void{
 const reg=issued.get(permit);
 issued.delete(permit);
 if(reg?.runtime)retireRecognitionDeterministicRuntime(reg.runtime);
}
