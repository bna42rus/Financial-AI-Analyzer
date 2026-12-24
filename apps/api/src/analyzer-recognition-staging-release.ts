/** Release pre-admission only. No credentials, transport, startup authority,
 * database mutation or model permission is issued here. The future staged
 * C10 composition must consume this exact nominal pin and independently
 * verify current owner/session/SQL/sources before activating a route. */
import {stagedProfileSpecs} from './analyzer-recognition-staging-profile-policy.ts';
import {createHash,verify,type KeyObject} from 'node:crypto';
import {isIP} from 'node:net';
import {isDeepStrictEqual as same} from 'node:util';
import type {Pool,PoolClient} from 'pg';
import {recognitionContract,type RecognitionCertificate} from './analyzer-recognition-dispatch.ts';
import {completionEndpoints} from './benchmark-transport.ts';
import {recognitionDigest,recognitionWire,freezeRecognitionValue,type JsonObject} from './analyzer-recognition-wire.ts';
import {isAssistantProvider,stagingRecognitionProviderProfile,type AssistantProvider} from './analyzer-assistant-provider.ts';
import {costPolicy,type CostPolicy} from './analyzer-cost.ts';
import {nativeSharedMonthlyAiCostVersion} from './analyzer-native-shared-monthly-cost.ts';
import {isOperatorStatementArchiveReleaseCandidate,operatorStatementArchiveAllowsOwner,operatorStatementArchiveBinding,type OperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import {tokenPrice} from '../../../packages/analyzer/src/cost.ts';
const denied=():never=>{throw new TypeError('ANALYZER_RECOGNITION_RELEASE_DENIED');};
export const recognitionStagingReleaseVersion='cashneuro-recognition-staging-release/1' as const;
export const recognitionStagingReleaseFlag='--recognition-staging-release' as const;
export const recognitionReleaseActivationBlock='ANALYZER_RECOGNITION_STAGING_ACTIVATION_BLOCKED' as const;
// A new flag never falls through to the legacy analyzer. No file or provider
// initialization occurs before this deliberately closed activation gate.
export function denyRecognitionStagingActivation():never {throw new Error(recognitionReleaseActivationBlock);}
const sha=(v:unknown,n=64):v is string=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/u.test(v);
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/u.test(v);
const ownerId=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/u.test(v)&&!v.startsWith('synthetic-');
const email=(v:unknown):v is string=>typeof v==='string'&&v===v.toLowerCase()&&/^[^\s@]{1,100}@[^\s@]{1,150}\.[^\s@]{1,50}$/u.test(v);
const int=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
function fields(v:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!v||typeof v!=='object'||Object.getPrototypeOf(v)!==Object.prototype||Reflect.ownKeys(v).length!==keys.length)return denied();
 return Object.fromEntries(keys.map(k=>{const d=Object.getOwnPropertyDescriptor(v,k);if(!d?.enumerable||!Object.hasOwn(d,'value'))return denied();return [k,d.value];}));
}
const stamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString()===v;
const origin=(v:unknown):v is string=>{try{return typeof v==='string'&&new URL(v).origin===v&&new URL(v).protocol==='https:';}catch{return false;}};
export const releaseContractPins=Object.freeze({contract:recognitionContract,planHash:recognitionWire.planHash,bytePolicyHash:recognitionDigest(recognitionWire.bytePolicy)});
type Owner=Readonly<{id:string;email:string}>;
export type StagingRecognitionDatabaseIdentity=Readonly<{clusterSystemIdentifier:string;databaseOid:string;connectionPort:number;serverAddress:string;clientAddress:string;serverPort:number}>;
export type StagingRecognitionArtifact=Readonly<{revision:string;tree:string;sourceSha256:string}>;
type Counter=Readonly<{method:'certified_utf8_upper_local/1';maxTokensPerByte:number;fixedTokens:number;evidenceSha256:string}>;
type Permit=Readonly<{version:typeof recognitionStagingReleaseVersion;realm:'staging/finance';database:'finance_staging';apiOrigin:string;webOrigin:string;
 release:StagingRecognitionArtifact;databaseIdentity:StagingRecognitionDatabaseIdentity;providerBinding:string;modelMetadataSha256:string;archiveBinding:string;
 pins:typeof releaseContractPins;certificate:RecognitionCertificate;counter:Counter;cost:CostPolicy;
 owners:readonly Owner[];permitId:string;notBefore:string;expiresAt:string;modelPolicy:'one_certified_interpretation';sourcePolicy:'independent_signed_archive_only';
 ownerCostPolicy:typeof nativeSharedMonthlyAiCostVersion;fallback:'deny_unproved'}>;
const maxPermitBytes=16_384;
function parsePermit(value:unknown,now:number):Permit{
 const x=fields(value,['version','realm','database','apiOrigin','webOrigin','release','databaseIdentity','providerBinding','modelMetadataSha256','archiveBinding','pins','certificate','counter','cost','owners','permitId','notBefore','expiresAt','modelPolicy','sourcePolicy','ownerCostPolicy','fallback']);
 const release=fields(x.release,['revision','tree','sourceSha256']),db=fields(x.databaseIdentity,['clusterSystemIdentifier','databaseOid','connectionPort','serverAddress','clientAddress','serverPort']),counter=fields(x.counter,['method','maxTokensPerByte','fixedTokens','evidenceSha256']);
 const c=fields(x.certificate,['contract','primaryProfileId','revision','provider','endpoint','model','counterId','templateHash','deploymentScope','pathMaxRequestBytes','maxRequestBytes','contextLimit','outputLimit','p95Ms','timeoutMs','features','price']);
 const pins=fields(x.pins,['contract','planHash','bytePolicyHash']);
 if(x.version!==recognitionStagingReleaseVersion||x.realm!=='staging/finance'||x.database!=='finance_staging'||!origin(x.apiOrigin)||!origin(x.webOrigin)||
  !sha(release.revision,40)||!sha(release.tree,40)||!sha(release.sourceSha256)||typeof db.clusterSystemIdentifier!=='string'||!/^([1-9]\d{0,19})$/u.test(db.clusterSystemIdentifier)||BigInt(db.clusterSystemIdentifier)>18446744073709551615n||typeof db.databaseOid!=='string'||!/^([1-9]\d{0,9})$/u.test(db.databaseOid)||BigInt(db.databaseOid)>4294967295n||(!int(db.connectionPort,1,65535)||db.connectionPort===5412)||
  typeof db.serverAddress!=='string'||!isIP(db.serverAddress)||typeof db.clientAddress!=='string'||!isIP(db.clientAddress)||!int(db.serverPort,1,65535)||!sha(x.providerBinding)||!sha(x.modelMetadataSha256)||!sha(x.archiveBinding)||!same(pins,releaseContractPins)||
  x.modelPolicy!=='one_certified_interpretation'||x.sourcePolicy!=='independent_signed_archive_only'||x.ownerCostPolicy!==nativeSharedMonthlyAiCostVersion||x.fallback!=='deny_unproved'||
  !id(x.permitId)||!stamp(x.notBefore)||!stamp(x.expiresAt)||!Number.isFinite(now)||Date.parse(x.notBefore)>now||Date.parse(x.expiresAt)<=now||
  Date.parse(x.expiresAt)-Date.parse(x.notBefore)>86_400_000||counter.method!=='certified_utf8_upper_local/1'||!int(counter.maxTokensPerByte,1,8)||
  !int(counter.fixedTokens,0,8192)||!sha(counter.evidenceSha256)||!same(c.contract,recognitionContract)||c.provider!=='cloud'||c.endpoint!==completionEndpoints.cloud||
  c.deploymentScope!=='staging'||!id(c.primaryProfileId)||!id(c.revision)||!id(c.model)||!id(c.counterId)||!sha(c.templateHash)||
  !int(c.pathMaxRequestBytes,1,1_000_000_000)||c.maxRequestBytes!==Math.min(c.pathMaxRequestBytes,recognitionWire.bytePolicy.semanticMaxRequestBytes)||
  !int(c.contextLimit,1,1_000_000)||!int(c.outputLimit,1,c.contextLimit)||!int(c.timeoutMs,1,43_000)||!int(c.p95Ms,1,c.timeoutMs)||
  !(same(c.features,[])||same(c.features,['registry_compact'])))return denied();
 const cost=costPolicy(x.cost),price=tokenPrice(c.price);
 // No old acceptance override, synthetic budget or unlimited project. All
 // quotes need both independently configured provider and shared customer caps.
 if(!cost.projectId.startsWith('staging/')||cost.projectId.startsWith('staging/acceptance/')||cost.projectLimitEnforced!==undefined||
  cost.sharedCustomerMonthlyCost!==nativeSharedMonthlyAiCostVersion||!same(price,cost.price)||Date.parse(cost.projectPeriodStart)>now||Date.parse(cost.projectPeriodEnd)<Date.parse(x.expiresAt))return denied();
 if(!Array.isArray(x.owners)||!int(x.owners.length,1,5)||Reflect.ownKeys(x.owners).length!==x.owners.length+1)return denied();
 const owners:Owner[]=[];for(let i=0;i<x.owners.length;i++){
  const entry=Object.getOwnPropertyDescriptor(x.owners,String(i));if(!entry?.enumerable||!Object.hasOwn(entry,'value'))return denied();
  const o=fields(entry.value,['id','email']);if(!ownerId(o.id)||!email(o.email)||owners.some(z=>z.id===o.id||z.email===o.email)||i&&owners[i-1]!.id>=o.id)return denied();owners.push({id:o.id,email:o.email});
 }
 return freezeRecognitionValue({...x,pins:releaseContractPins,release,databaseIdentity:db,counter,certificate:{...c,price},cost,owners}) as unknown as Permit;
}
/** Signature over exact compact JSON. Operator trust key must be
 * provisioned independently (root-owned release key, never from permit or
 * header); JSON duplicate keys, alternate serialization and private key deny. */
export function readSignedRecognitionStagingPermit(payload:string,signature:string,operatorPublicKey:KeyObject,now=Date.now()):Permit{
 try{
  if(typeof payload!=='string'||Buffer.byteLength(payload)>maxPermitBytes||typeof signature!=='string'||!/^[a-f0-9]{128}$/u.test(signature)||
   operatorPublicKey.type!=='public'||operatorPublicKey.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(payload,'utf8'),operatorPublicKey,Buffer.from(signature,'hex')))return denied();
  const raw:unknown=JSON.parse(payload);if(JSON.stringify(raw)!==payload)return denied();
  return parsePermit(raw,now);
 }catch{return denied();}
}
export type StagingRecognitionReleasePin=Readonly<{version:typeof recognitionStagingReleaseVersion;binding:string}>;
const releaseBinding=(p:Permit,payload:string)=>recognitionDigest({version:p.version,permitDigest:createHash('sha256').update(payload).digest('hex'),provider:p.providerBinding,archive:p.archiveBinding});
const currentPins=new WeakMap<StagingRecognitionReleasePin,Readonly<{permit:Permit;pool:Pool;provider:AssistantProvider;archive:OperatorStatementArchive;now:()=>number;current:()=>boolean;operatorKey:KeyObject}>>();
/** Bind only the original live-shaped provider (not test or accepted override),
 * approved statement registry and current release identity. The runtime hash
 * MUST come from assistantRuntimeManifest at a trusted composition root, not
 * the permit. No runtime-authorizing constructor is implemented here. */
export function pinRecognitionStagingRelease(input:Readonly<{payload:string;signature:string;operatorPublicKey:KeyObject;artifact:StagingRecognitionArtifact;
 database:string;apiOrigin:string;webOrigin:string;pool:Pool;provider:AssistantProvider;archive:OperatorStatementArchive}>,now=Date.now):StagingRecognitionReleasePin{
 const p=readSignedRecognitionStagingPermit(input.payload,input.signature,input.operatorPublicKey,now());
 const {pool,provider,archive}=input,profile=stagingRecognitionProviderProfile(provider),c=p.certificate;
 const live=()=>{
  try{const t=now(),policy=costPolicy(provider.policy);return t>=Date.parse(p.notBefore)&&t<Date.parse(p.expiresAt)&&
   same(input.artifact,p.release)&&input.database===p.database&&input.apiOrigin===p.apiOrigin&&input.webOrigin===p.webOrigin&&
   isAssistantProvider(provider)&&provider.environment==='staging'&&provider.pool===pool&&provider.readiness?.weak==='ready'&&provider.readiness.strong==='disabled'&&
   !!profile&&profile===stagingRecognitionProviderProfile(provider)&&profile.sourceSha256===p.release.sourceSha256&&profile.modelMetadataSha256===p.modelMetadataSha256&&
   profile.model===c.model&&c.contextLimit<=profile.maxContextTokens&&c.outputLimit<=profile.maxOutputTokens&&
   Date.parse(profile.tariffCheckedAt)<=t&&t-Date.parse(profile.tariffCheckedAt)<86_400_000&&same(policy,p.cost)&&
   recognitionDigest(provider.binding as any)===p.providerBinding&&same([...profile.allowedEmails].sort(),p.owners.map(o=>o.email).sort())&&
   isOperatorStatementArchiveReleaseCandidate(archive)&&operatorStatementArchiveBinding(archive)===p.archiveBinding&&
   p.owners.every(o=>provider.allowed(o.email)&&operatorStatementArchiveAllowsOwner(archive,o.id));}catch{return false;}
 };
 if(!live())return denied();
 const binding=releaseBinding(p,input.payload);
 const pin=Object.freeze({version:p.version,binding});currentPins.set(pin,Object.freeze({permit:p,pool,provider,archive,now,current:live,operatorKey:input.operatorPublicKey}));return pin;
}
export function recognitionStagingReleasePinCurrent(pin:StagingRecognitionReleasePin,pool:Pool,provider:AssistantProvider,archive:OperatorStatementArchive){
 const r=currentPins.get(pin);return !!r&&r.pool===pool&&r.provider===provider&&r.archive===archive&&r.current();
}
export function readRecognitionStagingReleaseOwner(pin:StagingRecognitionReleasePin,pool:Pool,provider:AssistantProvider,owner:string){
 const r=currentPins.get(pin),o=r?.permit.owners.find(x=>x.id===owner);
 if(!o)return null;const p=readRecognitionStagingReleasePin(pin,pool,provider,o.id,o.email);return p?Object.freeze({...p,email:o.email}):null;
}
export const stagingLedgerApprovalVersion='cashneuro-recognition-staging-ledger-approval/1' as const;
/** Separate explicit release authorization for verified owned ledger totals.
 * The original model-only permit cannot itself activate this scope. The signer
 * is the original independently provisioned operator, not a key in a DTO. */
function verifiedSupplement(pin:StagingRecognitionReleasePin,payload:string,signature:string,owner:string,limit:number){
 const r=currentPins.get(pin);if(!r||!r.current()||!r.permit.owners.some(o=>o.id===owner)||
  typeof payload!=='string'||Buffer.byteLength(payload)>limit||!sha(signature,128)||
  !verify(null,Buffer.from(payload,'utf8'),r.operatorKey,Buffer.from(signature,'hex')))return null;
 const raw:unknown=JSON.parse(payload);if(JSON.stringify(raw)!==payload)return null;return {r,raw};
}
export function readStagingLedgerApproval(pin:StagingRecognitionReleasePin,payload:string,signature:string,owner:string){
 try{
  const verified=verifiedSupplement(pin,payload,signature,owner,2048);if(!verified)return null;
  const {r,raw}=verified;
  const x=fields(raw,['version','releaseBinding','archiveBinding','ownerId','scope','notBefore','expiresAt']);
  if(x.version!==stagingLedgerApprovalVersion||x.releaseBinding!==pin.binding||x.archiveBinding!==r.permit.archiveBinding||x.ownerId!==owner||
   x.scope!=='exact_closed_ledger_total'||!stamp(x.notBefore)||!stamp(x.expiresAt)||Date.parse(x.notBefore)<Date.parse(r.permit.notBefore)||
   Date.parse(x.expiresAt)>Date.parse(r.permit.expiresAt)||Date.parse(x.notBefore)>r.now()||Date.parse(x.expiresAt)<=r.now())return null;
  return createHash('sha256').update(payload).digest('hex');
 }catch{return null;}
}
/** Operator pre-admission only. The caller must pass the locally compiled
 * profile name; only the locally compiled specification is authoritative.
 * This yields no provider, release pin, C09 fact or C10 publication identity. */
export function verifyStagingPreparationEnvelope(pin:StagingRecognitionReleasePin,payload:string,signature:string,owner:string,
 feature:keyof typeof stagedProfileSpecs){
 try{
  if(!Object.hasOwn(stagedProfileSpecs,feature))return null;const policy=stagedProfileSpecs[feature];
  const verified=verifiedSupplement(pin,payload,signature,owner,4096);if(!verified)return null;
  const {r,raw}=verified,x=fields(raw,['version','phase','realm','releaseBinding','artifact','archiveBinding','basePins','ownerId','profile','profilePolicy','notBefore','expiresAt']);
  if(x.version!=='cashneuro-staging-profile-preparation/1'||x.phase!=='preparation_only_no_activation'||x.realm!==r.permit.realm||
   x.releaseBinding!==pin.binding||!same(x.artifact,r.permit.release)||x.archiveBinding!==r.permit.archiveBinding||!same(x.basePins,r.permit.pins)||
   x.ownerId!==owner||x.profile!==policy.profile||!same(x.profilePolicy,policy)||
   !stamp(x.notBefore)||!stamp(x.expiresAt)||Date.parse(x.notBefore)<Date.parse(r.permit.notBefore)||Date.parse(x.expiresAt)>Date.parse(r.permit.expiresAt)||
   Date.parse(x.notBefore)>r.now()||Date.parse(x.expiresAt)<=r.now()||Date.parse(x.expiresAt)<=Date.parse(x.notBefore))return null;
  return createHash('sha256').update(payload).digest('hex');
 }catch{return null;}
}
/** Separate, explicit operator authority. A preparation signature, an old
 * ledger grant, and a provider/model permit cannot authorize this writer. */
export const stagingExactServingApprovalVersion='cashneuro-staging-exact-serving-approval/1' as const;
export function readStagingExactServingApproval(pin:StagingRecognitionReleasePin,payload:string,signature:string,owner:string,preparedNamespace:string){
 try{
  const verified=verifiedSupplement(pin,payload,signature,owner,4096);if(!verified||!sha(preparedNamespace))return null;
  const {r,raw}=verified,x=fields(raw,['version','phase','realm','releaseBinding','artifact','archiveBinding','basePins','ownerId','preparedNamespace','profilePolicy','notBefore','expiresAt']);
  if(x.version!==stagingExactServingApprovalVersion||x.phase!=='execute_and_reopen_current_terminal_ref_v2'||x.realm!==r.permit.realm||
   x.releaseBinding!==pin.binding||!same(x.artifact,r.permit.release)||x.archiveBinding!==r.permit.archiveBinding||!same(x.basePins,r.permit.pins)||
   x.ownerId!==owner||x.preparedNamespace!==preparedNamespace||!same(x.profilePolicy,stagedProfileSpecs.reference)||
   !stamp(x.notBefore)||!stamp(x.expiresAt)||Date.parse(x.notBefore)<Date.parse(r.permit.notBefore)||Date.parse(x.expiresAt)>Date.parse(r.permit.expiresAt)||
   Date.parse(x.notBefore)>r.now()||Date.parse(x.expiresAt)<=r.now()||Date.parse(x.expiresAt)<=Date.parse(x.notBefore))return null;
  return createHash('sha256').update(payload).digest('hex');
 }catch{return null;}
}
export const stagingReceiptCompatibilityVersion='cashneuro-recognition-staging-receipt-compatibility/1' as const;
export type StagingReceiptCompatibilityEvidence=Readonly<{payload:string;signature:string;previousPermit:string;previousSignature:string}>;
/** Explicit signed compatibility is read-only and binds both complete release
 * artifacts via exact signed permit digests. Expired prior permits are
 * verified historically, never activated. Same DB instance/owner/archive and
 * contract pins are mandatory; current independently authorized release lives. */
export function readStagingReceiptCompatibility(pin:StagingRecognitionReleasePin,e:StagingReceiptCompatibilityEvidence,owner:string,currentLedgerApproval?:string){
 try{
  const r=currentPins.get(pin),currentOwner=r?.permit.owners.find(o=>o.id===owner);
  if(!r||!currentOwner||!r.current()||typeof e.payload!=='string'||Buffer.byteLength(e.payload)>2048||
   !sha(e.signature,128)||!verify(null,Buffer.from(e.payload,'utf8'),r.operatorKey,Buffer.from(e.signature,'hex'))||
   typeof e.previousPermit!=='string'||Buffer.byteLength(e.previousPermit)>maxPermitBytes)return null;
  const oldRaw=JSON.parse(e.previousPermit);if(!stamp(oldRaw?.notBefore)||Date.parse(oldRaw.notBefore)>r.now())return null;
  const prior=readSignedRecognitionStagingPermit(e.previousPermit,e.previousSignature,r.operatorKey,Date.parse(oldRaw.notBefore));
  const oldBinding=releaseBinding(prior,e.previousPermit);
  if(oldBinding===pin.binding||!same(prior.pins,r.permit.pins)||!same(prior.databaseIdentity,r.permit.databaseIdentity)||
   prior.archiveBinding!==r.permit.archiveBinding||prior.apiOrigin!==r.permit.apiOrigin||prior.webOrigin!==r.permit.webOrigin||
   !prior.owners.some(o=>same(o,currentOwner)))return null;
  const raw:unknown=JSON.parse(e.payload);if(JSON.stringify(raw)!==e.payload)return null;
  const x=fields(raw,['version','oldReleaseBinding','newReleaseBinding','archiveBinding','ownerId','scope','oldApprovalDigest','newApprovalDigest','notBefore','expiresAt','policy']);
  if(x.version!==stagingReceiptCompatibilityVersion||x.oldReleaseBinding!==oldBinding||x.newReleaseBinding!==pin.binding||
   x.ownerId!==owner||x.archiveBinding!==r.permit.archiveBinding||x.policy!=='current_completed_exact_read_only'||
   !stamp(x.notBefore)||!stamp(x.expiresAt)||Date.parse(x.notBefore)<Date.parse(r.permit.notBefore)||Date.parse(x.expiresAt)>Date.parse(r.permit.expiresAt)||
   Date.parse(x.notBefore)>r.now()||Date.parse(x.expiresAt)<=r.now())return null;
  const common={releaseBinding:oldBinding,archiveProfile:prior.archiveBinding,ownerId:owner};
  if(x.scope==='cashneuro-recognition-staging-attested-ledger/1'){
   if(!sha(x.oldApprovalDigest)||!currentLedgerApproval||x.newApprovalDigest!==currentLedgerApproval)return null;
   return Object.freeze({...common,deterministicRecognition:x.scope,approvalDigest:x.oldApprovalDigest});
  }
  if((x.scope!=='cashneuro-recognition-staging-native-hypothesis/1'&&x.scope!=='cashneuro-recognition-staging-hypothesis-dialogue/1')||
   x.oldApprovalDigest!==null||x.newApprovalDigest!==null)return null;
  return Object.freeze({...common,deterministicRecognition:x.scope});
 }catch{return null;}
}
export function retireRecognitionStagingRelease(pin:StagingRecognitionReleasePin){currentPins.delete(pin);}
/** Returns only current signed policy and a local conservative bound counter,
 * never credentials/fetch, a store/owner grant, or an activation switch. */
export function readRecognitionStagingReleasePin(pin:StagingRecognitionReleasePin,pool:Pool,provider:AssistantProvider,owner:string,email:string){
 const r=currentPins.get(pin);if(!r||r.pool!==pool||r.provider!==provider||!r.current()||!r.permit.owners.some(o=>o.id===owner&&o.email===email))return null;
 const {certificate,counter}=r.permit;
 return Object.freeze({certificate,cost:r.permit.cost,binding:pin.binding,databaseIdentity:r.permit.databaseIdentity,apiOrigin:r.permit.apiOrigin,webOrigin:r.permit.webOrigin,artifact:r.permit.release,archiveBinding:r.permit.archiveBinding,
  async countTokens(body:string,wireDigest:string,active:RecognitionCertificate){
   // Operator independently certified this provider/template-specific bound;
   // no model/tokenizer call or synthetic 3500 constant. The exact wire hash
   // and active certificate must match. prepareRecognitionDispatch checks the
   // actual resulting bound, context and deadline again before reservation.
   if(currentPins.get(pin)!==r||!r.current()||!same(active,certificate)||typeof body!=='string'||Buffer.byteLength(body)>certificate.maxRequestBytes||
    createHash('sha256').update(body).digest('hex')!==wireDigest)return denied();
   const inputBound=Buffer.byteLength(body)*counter.maxTokensPerByte+counter.fixedTokens;
   if(!int(inputBound,1,certificate.contextLimit))return denied();
   return {wireDigest,counterId:certificate.counterId,templateHash:certificate.templateHash,model:certificate.model,method:'certified_upper' as const,inputBound};
  },activation:'BLOCKED_NO_LIVE_C10' as const});
}

/** Independently pinned SQL instance/principal proof on the same connection
 * as authorized work. The descriptor identifies real endpoints, not an
 * inferred localhost or a database-name-only match. Restore/cluster/profile
 * rotation requires a fresh operator release and source authority. */
export async function verifyRecognitionStagingDatabase(db:PoolClient,expected:StagingRecognitionDatabaseIdentity,owner?:string){
 try{const {rows:[row]}=await db.query<{ok:boolean}>(`SELECT current_database()='finance_staging' AND d.oid::text=$1
  AND host(inet_server_addr())=$2 AND host(inet_client_addr())=$3 AND inet_server_port()=$4
  AND r.rolname='finance_api' AND r.rolname=session_user AND NOT r.rolsuper AND NOT r.rolbypassrls
  AND NOT EXISTS(SELECT 1 FROM pg_roles x WHERE (x.rolsuper OR x.rolbypassrls) AND pg_has_role(r.oid,x.oid,'MEMBER'))
  AND NOT EXISTS(SELECT 1 FROM pg_namespace n LEFT JOIN pg_class c ON c.relnamespace=n.oid
    WHERE n.nspname IN ('identity','control','access','commerce','finance','protected_keys')
    AND (pg_has_role(r.oid,n.nspowner,'MEMBER') OR c.relowner IS NOT NULL AND pg_has_role(r.oid,c.relowner,'MEMBER')))
  AND ($5::text IS NULL OR current_setting('app.user_id',true)=$5)
  AND (SELECT system_identifier::text FROM pg_catalog.pg_control_system())=$6 AS ok
  FROM pg_database d,pg_roles r WHERE d.datname=current_database() AND r.rolname=current_user`,[expected.databaseOid,expected.serverAddress,expected.clientAddress,expected.serverPort,owner??null,expected.clusterSystemIdentifier]);
 return row?.ok===true;}catch{return false;}
}

/** Independently signed disclosure, protocol and tokenizer evidence. The base permit only limits provider/price/context. */
import {minimizedPolicy} from './analyzer-recognition-minimized-policy.ts';
export function readStagingMinimizedServing(pin:StagingRecognitionReleasePin,payload:string,signature:string,owner:string,namespace:string){
 try{
  const verified=verifiedSupplement(pin,payload,signature,owner,8192);if(!verified||!sha(namespace))return null;
  const {r,raw}=verified,p=r.permit,x=fields(raw,['version','phase','realm','releaseBinding','artifact','archiveBinding','basePins','ownerId','preparedNamespace','registry','policy','counter','notBefore','expiresAt']);
  const c=fields(x.counter,['version','model','evidenceSha256','maxTokensPerByte','fixedTokens']);
  if(x.version!=='cashneuro-staging-minimized-serving-approval/1'||x.phase!==minimizedPolicy.phase||x.realm!==p.realm||x.releaseBinding!==pin.binding||
    !same(x.artifact,p.release)||x.archiveBinding!==p.archiveBinding||!same(x.basePins,p.pins)||x.ownerId!==owner||x.preparedNamespace!==namespace||
    x.registry!==stagedProfileSpecs.proposal.registry||!same(x.policy,minimizedPolicy)||c.version!==minimizedPolicy.counter||c.model!==p.certificate.model||
    !sha(c.evidenceSha256)||!int(c.maxTokensPerByte,1,8)||!int(c.fixedTokens,0,8192)||!stamp(x.notBefore)||!stamp(x.expiresAt)||
    Date.parse(x.notBefore)<Date.parse(p.notBefore)||Date.parse(x.expiresAt)>Date.parse(p.expiresAt)||Date.parse(x.notBefore)>r.now()||Date.parse(x.expiresAt)<=r.now())return null;
  const digest=createHash('sha256').update(payload).digest('hex');
  const certificate=freezeRecognitionValue({...p.certificate,primaryProfileId:minimizedPolicy.profile,revision:minimizedPolicy.protocol,
    templateHash:minimizedPolicy.promptHash,counterId:recognitionDigest(c as JsonObject),features:[]});
  const mult=Number(c.maxTokensPerByte),fixed=Number(c.fixedTokens);
  return {digest,certificate,artifact:p.release,modelMetadataSha256:p.modelMetadataSha256,counter:{evidenceSha256:c.evidenceSha256,maxTokensPerByte:mult,fixedTokens:fixed},countTokens:async(body:string,wireDigest:string,active:RecognitionCertificate)=>{
   if(!r.current()||!same(active,certificate)||Buffer.byteLength(body)>certificate.maxRequestBytes||createHash('sha256').update(body).digest('hex')!==wireDigest)return denied();
   const inputBound=Buffer.byteLength(body)*mult+fixed;if(!int(inputBound,1,certificate.contextLimit))return denied();
   return {wireDigest,counterId:certificate.counterId,templateHash:certificate.templateHash,model:certificate.model,method:'certified_upper' as const,inputBound};
  }};
 }catch{return null;}
}
