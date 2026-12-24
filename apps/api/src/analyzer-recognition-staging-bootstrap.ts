/** Explicit boot-only, independently provisioned trust and signed release
 * pre-admission. Default main still denies activation; these helpers neither
 * listen nor unlock credentials, read bank rows, or perform a provider call. */
import {createPublicKey,verify,type KeyObject} from 'node:crypto';
import {closeSync,constants,fstatSync,lstatSync,openSync,readSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';
import {assistantRuntimeManifest} from './analyzer-assistant-manifest.ts';
import {readSignedRecognitionStagingPermit,pinRecognitionStagingRelease,retireRecognitionStagingRelease,
 denyRecognitionStagingActivation,type StagingRecognitionReleasePin,type StagingRecognitionArtifact} from './analyzer-recognition-staging-release.ts';
import {prepareStagingRecognitionArchiveCandidate,matchesStagingStatementSourceConfig} from './analyzer-recognition-staging-source-manifest.ts';
import {retireOperatorStatementArchive,type OperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import {issueRecognitionStagingApplicationRuntime,retireRecognitionStagingApplicationRuntime,type RecognitionStagingApplicationRuntime} from './analyzer-recognition-staging-application-runtime.ts';
import {prepareStagingProfile} from './analyzer-recognition-staging-profile-preparation.ts';
import type {ReviewedCounterEvidence} from './analyzer-recognition-counter-evidence.ts';
import {installStagedMinimizedProposal,installStagingStatedCalculatorAuthorities} from './analyzer-recognition-stated-application.ts';
import {stagingRecognitionProviderProfile} from './analyzer-assistant-provider.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import type {Config} from './types.ts';
export const rootRecognitionTrustPath='/etc/cashneuro/recognition-stage/release-trust.json' as const;
export const stagingBootstrapVersion='cashneuro-recognition-staging-bootstrap/1' as const;
const trustVersion='cashneuro-recognition-staging-root-trust/1';
const envelopeVersion='cashneuro-recognition-staging-signed-envelope/1';
const artifactVersion='cashneuro-recognition-staging-artifact-attestation/1';
const refuse=():never=>{throw new TypeError('ANALYZER_RECOGNITION_BOOTSTRAP_DENIED');};
// Import through the disabled flag so the artifact hashes the launcher. No
// credential/descriptor is opened by main before complete release admission.
export function denyRecognitionStagingBootstrapActivation():never{return denyRecognitionStagingActivation();}
const hex=(s:unknown,n:number):s is string=>typeof s==='string'&&s.length===n&&/^[a-f0-9]+$/u.test(s)&&!/^[0]+$/u.test(s);
function parseExact(text:string,maxBytes:number){
 if(typeof text!=='string'||!text||Buffer.byteLength(text)>maxBytes)return refuse();
 try{const x:unknown=JSON.parse(text);if(JSON.stringify(x)!==text)return refuse();return x;}catch{return refuse();}
}
function fields(v:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!v||typeof v!=='object'||Object.getPrototypeOf(v)!==Object.prototype||Reflect.ownKeys(v).length!==keys.length)return refuse();
 return Object.fromEntries(keys.map(k=>{const d=Object.getOwnPropertyDescriptor(v,k);if(!d?.enumerable||!Object.hasOwn(d,'value'))return refuse();return [k,d.value];}));
}
function publicKey(s:unknown){
 if(!hex(s,88))return refuse();const bytes=Buffer.from(s,'hex');
 const key=createPublicKey({key:bytes,format:'der',type:'spki'});
 if(key.type!=='public'||key.asymmetricKeyType!=='ed25519'||!Buffer.from(key.export({format:'der',type:'spki'})).equals(bytes))return refuse();
 return key;
}
function rootTrust(text:string){
 const x=fields(parseExact(text,4096),['version','permitPublicKeySpki','artifactPublicKeySpki']);
 if(x.version!==trustVersion||x.permitPublicKeySpki===x.artifactPublicKeySpki)return refuse();
 return {permit:publicKey(x.permitPublicKeySpki),artifact:publicKey(x.artifactPublicKeySpki)};
}
function signedEnvelope(text:string,maxBytes:number,key:KeyObject,purpose:'permit'|'artifact'){
 const x=fields(parseExact(text,maxBytes),['version','purpose','payload','signature']);
 if(x.version!==envelopeVersion||x.purpose!==purpose||typeof x.payload!=='string'||!hex(x.signature,128)||
  !verify(null,Buffer.from(x.payload,'utf8'),key,Buffer.from(x.signature,'hex')))return refuse();
 return {payload:x.payload,signature:x.signature};
}
const stamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString()===v;
function artifactAttestation(payload:string,actual:Readonly<{sourceSha256:string;files:number;paidCalls:number}>,now:number){
 const p=fields(parseExact(payload,4096),['version','realm','artifact','runtimeManifestFiles','issuedAt','expiresAt']);
 const a=fields(p.artifact,['revision','tree','sourceSha256']);
 if(p.version!==artifactVersion||p.realm!=='staging/finance'||!hex(a.revision,40)||!hex(a.tree,40)||!hex(a.sourceSha256,64)||
  a.sourceSha256!==actual.sourceSha256||actual.paidCalls!==0||!Number.isSafeInteger(actual.files)||actual.files<1||actual.files>1000||p.runtimeManifestFiles!==actual.files||
  !stamp(p.issuedAt)||!stamp(p.expiresAt)||!Number.isFinite(now)||Date.parse(p.issuedAt)>now||Date.parse(p.expiresAt)<=now||Date.parse(p.expiresAt)-Date.parse(p.issuedAt)>86_400_000)return refuse();
 return {artifact:Object.freeze({revision:a.revision,tree:a.tree,sourceSha256:a.sourceSha256}),expiresAt:p.expiresAt};
}
/** Pure signed-document verification, no filesystem authority. Its result has
 * data only and cannot compose a runtime. Tests use disposable signer keys;
 * the actual nominal loader always obtains independently rooted trust below. */
export function inspectRecognitionStagingBootstrapDocuments(trustText:string,permitEnvelope:string,artifactEnvelope:string,
 actual:Readonly<{sourceSha256:string;files:number;paidCalls:number}>,now=Date.now()){
 try{
  const trust=rootTrust(trustText),p=signedEnvelope(permitEnvelope,48*1024,trust.permit,'permit'),a=signedEnvelope(artifactEnvelope,12*1024,trust.artifact,'artifact');
  const artifact=artifactAttestation(a.payload,actual,now),permit=readSignedRecognitionStagingPermit(p.payload,p.signature,trust.permit,now);
  // Existing serving slice is exact single-owner only. This is not a full
  // release/closed corpus/paid-trial approval, which remains a separate gate.
  if(!same(artifact.artifact,permit.release)||Date.parse(artifact.expiresAt)<Date.parse(permit.expiresAt)||permit.owners.length!==1)return refuse();
  return Object.freeze({artifact:artifact.artifact,permitId:permit.permitId,ownerId:permit.owners[0]!.id,expiresAt:permit.expiresAt,
   activation:'BLOCKED_FULL_RELEASE_ADMISSION_REQUIRED' as const});
 }catch{return refuse();}
}
/** Inherited signed envelope files must be ordinary stable files, not stdin,
 * arbitrary paths, links, socket/pipe or mutable shared config. Root trust uses
 * stricter root-owned checks and the protected fixed location exclusively. */
function stableRead(fd:number,maxBytes:number,rootOnly:boolean){
 const before=fstatSync(fd,{bigint:true}),uid=process.geteuid?.();
 if(uid===undefined||!before.isFile()||before.nlink!==1n||before.size<1n||before.size>BigInt(maxBytes)||
   (rootOnly?before.uid!==0n:before.uid!==0n&&before.uid!==BigInt(uid))||(before.mode&0o022n)!==0n)return refuse();
 const out=Buffer.alloc(Number(before.size));
 try{if(readSync(fd,out,0,out.length,0)!==out.length)return refuse();const after=fstatSync(fd,{bigint:true});
  if(['dev','ino','uid','gid','mode','nlink','size','mtimeNs','ctimeNs'].some(k=>before[k as keyof typeof before]!==after[k as keyof typeof after]))return refuse();
  return new TextDecoder('utf-8',{fatal:true}).decode(out);
 }finally{out.fill(0);}
}
function rootTrustFile(){
 for(const name of ['/etc','/etc/cashneuro','/etc/cashneuro/recognition-stage']){
  const d=lstatSync(name,{bigint:true});if(!d.isDirectory()||d.uid!==0n||(d.mode&0o022n)!==0n)return refuse();
 }
 const fd=openSync(rootRecognitionTrustPath,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{return stableRead(fd,4096,true);}finally{closeSync(fd);}
}
export type StagingRecognitionBootstrap=Readonly<{version:typeof stagingBootstrapVersion;activation:'BLOCKED_FULL_RELEASE_ADMISSION_REQUIRED'}>;
type BootRecord=Readonly<{trust:ReturnType<typeof rootTrust>;p:ReturnType<typeof signedEnvelope>;a:ReturnType<typeof signedEnvelope>;artifact:StagingRecognitionArtifact;ownerId:string;expiresAt:string}>;
const boots=new WeakMap<StagingRecognitionBootstrap,BootRecord>();let readOnce=false;
/** Future operator launch composition only, explicit call after the separate
 * full architectural/release/test authorization gate. FDs 5/6 correspond to
 * signed permit & artifact envelopes. FD3/4 source material is consumed only
 * later if these independently verified release pins match actual config. */
export async function readRecognitionStagingBootstrap():Promise<StagingRecognitionBootstrap>{
 if(readOnce)return refuse();readOnce=true;
 try{
  const trustText=rootTrustFile(),pText=stableRead(5,48*1024,false),aText=stableRead(6,12*1024,false),actual=await assistantRuntimeManifest(),now=Date.now();
  const inspected=inspectRecognitionStagingBootstrapDocuments(trustText,pText,aText,actual,now),trust=rootTrust(trustText);
  const p=signedEnvelope(pText,48*1024,trust.permit,'permit'),a=signedEnvelope(aText,12*1024,trust.artifact,'artifact');
  const boot=Object.freeze({version:stagingBootstrapVersion,activation:inspected.activation});
  boots.set(boot,Object.freeze({trust,p,a,artifact:inspected.artifact,ownerId:inspected.ownerId,expiresAt:inspected.expiresAt}));return boot;
 }catch{return refuse();}finally{for(const fd of [5,6])try{closeSync(fd);}catch{/* missing => denied */}}
}
export function retireRecognitionStagingBootstrap(boot:StagingRecognitionBootstrap){boots.delete(boot);}
/** Explicit complete configuration preparation, not a listening server and
 * not called from main while its full release gate is closed. Consumes the
 * boot handle exactly once. Existing provider/KMS config is independently
 * acquired by the trusted launcher only after signed pre-admission. */
export async function prepareRecognitionStagingBootstrapRuntime(boot:StagingRecognitionBootstrap,config:Config){return prepare(boot,config);}
type CurrentEnvelope=()=>Readonly<{payload:string;signature:string}>|null;
export type MinimizedBootstrapPublications=Readonly<{preparation:CurrentEnvelope;serving:CurrentEnvelope;counter:()=>ReviewedCounterEvidence|null}>;
/** Separate quarantined, operator-only composition. Never install legacy raw-text model grants even if any document is missing. */
export async function prepareRecognitionStagingMinimizedBootstrapRuntime(boot:StagingRecognitionBootstrap,config:Config,docs:MinimizedBootstrapPublications){
 if(!docs||typeof docs.preparation!=='function'||typeof docs.serving!=='function'||typeof docs.counter!=='function')return refuse();
 return prepare(boot,config,docs);
}
async function prepare(boot:StagingRecognitionBootstrap,config:Config,docs?:MinimizedBootstrapPublications){
 const entry=boots.get(boot);if(!entry)return refuse();boots.delete(boot);
 let archive:OperatorStatementArchive|undefined,pin:StagingRecognitionReleasePin|undefined,runtime:RecognitionStagingApplicationRuntime|undefined;
 const retire=()=>{if(runtime)retireRecognitionStagingApplicationRuntime(runtime);if(pin)retireRecognitionStagingRelease(pin);if(archive)retireOperatorStatementArchive(archive);};
 try{
  const actual=await assistantRuntimeManifest(),now=Date.now(),a=artifactAttestation(entry.a.payload,actual,now),p=readSignedRecognitionStagingPermit(entry.p.payload,entry.p.signature,entry.trust.permit,now);
  if(!same(a.artifact,entry.artifact)||!same(p.release,a.artifact)||Date.parse(p.expiresAt)>Date.parse(a.expiresAt)||!same(p.owners.map(o=>o.id),[entry.ownerId])||now>=Date.parse(entry.expiresAt))return refuse();
  const expected={sourceSha256:p.release.sourceSha256,archiveBinding:p.archiveBinding,apiOrigin:p.apiOrigin,webOrigin:p.webOrigin,connectionPort:p.databaseIdentity.connectionPort};
  const provider=config.assistantProvider,profile=provider&&stagingRecognitionProviderProfile(provider);
  if(!provider||!profile||!matchesStagingStatementSourceConfig(config,expected)||profile.sourceSha256!==p.release.sourceSha256||
    profile.modelMetadataSha256!==p.modelMetadataSha256||recognitionDigest(provider.binding as any)!==p.providerBinding||!same(provider.policy,p.cost))return refuse();
  archive=prepareStagingRecognitionArchiveCandidate(config,expected);
  pin=pinRecognitionStagingRelease({payload:entry.p.payload,signature:entry.p.signature,operatorPublicKey:entry.trust.permit,artifact:a.artifact,
   database:p.database,apiOrigin:config.baseURL,webOrigin:config.origin,pool:config.pool,provider,archive});
  runtime=await issueRecognitionStagingApplicationRuntime(config,pin,provider,archive,entry.ownerId);
  if(docs){
   const hp=prepareStagingProfile(runtime,config.pool,entry.ownerId,'proposal',docs.preparation);
   installStagedMinimizedProposal(runtime,config.pool,entry.ownerId,hp,docs.serving,docs.counter);
  }else installStagingStatedCalculatorAuthorities(runtime,config.pool,entry.ownerId);
  // Never mount HTTP or start classification/payout/model as a side effect.
  // createServer still requires the separate valid runtime/config exact match.
  return Object.freeze({runtime,retire,activation:'BLOCKED_FULL_RELEASE_ADMISSION_REQUIRED' as const});
 }catch{retire();return refuse();}
}
