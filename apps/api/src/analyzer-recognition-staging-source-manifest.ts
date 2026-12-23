/** NON-ACTIVATING staging verifier configuration. The descriptor and its
 * release pins are provisioned by the trusted composition root, never by HTTP
 * or env. This returns verification material, not proof of any statement,
 * deployment approval or a live Recognition authorization. */
import {closeSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {Pool} from 'pg';
import type {Config} from './types.ts';
import {fields,readProfile,parseSourceJson,readDescriptor,type Approval} from './analyzer-recognition-source-credentials.ts';
import {isDistinctOperatorStatementRegistry,maxOperatorStatementSources,openOperatorStatementArchive,
 openOperatorStatementArchiveRegistry,operatorStatementArchiveBinding,retireOperatorStatementArchive,type OperatorStatementArchive} from './analyzer-statement-source-archive.ts';

export const stagingStatementSourceManifestVersion='cashneuro-recognition-staging-statement-source/1' as const;
const target=Object.freeze({version:stagingStatementSourceManifestVersion,realm:'staging/finance',database:'finance_staging',
 databaseRole:'finance_api'} as const);
type ReleasePins=Readonly<{sourceSha256:string;archiveBinding:string;apiOrigin:string;webOrigin:string;connectionPort:number}>;
type Manifest=Readonly<typeof target & Omit<ReleasePins,'connectionPort'> & {databasePort:number;profiles:readonly Approval[]}>;
const fail=():never=>{throw new TypeError('ANALYZER_STAGING_SOURCE_CANDIDATE_DENIED');};
const hash=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(x)&&!/^[0]+$/u.test(x);
function stagingOrigin(s:unknown):s is string{
 if(typeof s!=='string')return false;
 try{const u=new URL(s);return u.origin===s&&u.protocol==='https:'&&u.port===''&&
  (u.hostname==='test.cashneuro.ru'||u.hostname.endsWith('.test.cashneuro.ru'));}catch{return false;}
}
function releasePins(raw:unknown):ReleasePins{
 if(!fields(raw,['sourceSha256','archiveBinding','apiOrigin','webOrigin','connectionPort'])||!hash(raw.sourceSha256)||!hash(raw.archiveBinding)||
    !stagingOrigin(raw.apiOrigin)||!stagingOrigin(raw.webOrigin)||typeof raw.connectionPort!=='number'||!Number.isSafeInteger(raw.connectionPort)||raw.connectionPort<1||raw.connectionPort>65535||raw.connectionPort===5412)return fail();
 return Object.freeze({sourceSha256:raw.sourceSha256,archiveBinding:raw.archiveBinding,apiOrigin:raw.apiOrigin,webOrigin:raw.webOrigin,connectionPort:raw.connectionPort});
}
/** All version/cohort/origin/DB pins are exact. A source manifest cannot
 * construct or broaden the separately signed release permit. Both expected
 * values are copied from the independently verified permit by its consumer. */
export function readStagingStatementSourceManifest(value:unknown,expected:unknown):Manifest{
 try{
  const pins=releasePins(expected);
  const {connectionPort,...release}=pins;
  if(!fields(value,[...Object.keys(target),...Object.keys(release),'databasePort','profiles'])||
   !Object.entries(target).every(([k,v])=>value[k]===v)||Object.keys(release).some(k=>value[k]!==release[k as keyof typeof release])||value.databasePort!==connectionPort||
   !Array.isArray(value.profiles)||Object.getPrototypeOf(value.profiles)!==Array.prototype||
   !value.profiles.length||value.profiles.length>maxOperatorStatementSources||Reflect.ownKeys(value.profiles).length!==value.profiles.length+1)return fail();
  const profiles:Approval[]=[];
  for(let i=0;i<value.profiles.length;i++){
   const slot=Object.getOwnPropertyDescriptor(value.profiles,String(i));if(!slot?.enumerable||!Object.hasOwn(slot,'value'))return fail();
   const profile=readProfile(slot.value);
   if(!hash(profile.hash)||!/^(?:UTC|[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)+)$(?![\s\S])/u.test(profile.sourceZone))return fail();
   profiles.push(profile);
  }
  if(profiles.length>1&&!isDistinctOperatorStatementRegistry(profiles))return fail();
  return Object.freeze({...target,...release,databasePort:connectionPort,profiles:Object.freeze(profiles)});
 }catch{return fail();}
}
export function parseStagingStatementSourceManifest(text:string,expected:unknown){
 try{return readStagingStatementSourceManifest(parseSourceJson(text),expected);}catch{return fail();}
}
/** This is only the static transport configuration. The actual SQL cluster
 * identity/role/connection/permissions and staging KMS key MUST be proved
 * at live runtime admission separately. Docker host port 5411 is NOT proof
 * that PostgreSQL reports loopback addresses in its own network namespace. */
export function matchesStagingStatementSourceConfig(config:Config,expected:unknown):boolean{
 let pins:ReleasePins;try{pins=releasePins(expected);}catch{return false;}
 if(config.environment!=='staging'||config.profile!=='finance'||config.baseURL!==pins.apiOrigin||config.origin!==pins.webOrigin||
    !(config.pool instanceof Pool)||config.pool.constructor!==Pool||!Buffer.isBuffer(config.wrappingKey)||config.wrappingKey.length!==32||
    typeof config.authSecret!=='string'||config.authSecret.length<32)return false;
 const o=config.pool.options;
 if(o.stream!==undefined||o.Client!==undefined||typeof o.connectionString!=='string')return false;
 try{
  const url=new URL(o.connectionString);
  if(!['postgres:','postgresql:'].includes(url.protocol)||!['127.0.0.1','localhost'].includes(url.hostname)||
     url.port!==String(pins.connectionPort)||url.pathname!=='/'+target.database||url.username!==target.databaseRole||!url.password||url.search||url.hash)return false;
  return (o.host===undefined||o.host===url.hostname)&&(o.port===undefined||o.port===pins.connectionPort)&&
   (o.database===undefined||o.database===target.database)&&(o.user===undefined||o.user===target.databaseRole);
 }catch{return false;}
}
let consumed=false;
/** Explicit boot-only candidate reader for the future staging composition.
 * Both designated inherited regular-file descriptors 3/4 are consumed and
 * closed on all paths; no paths or supplied signing methods, no client-
 * furnished keys and no default configuration. No process has connected
 * to SQL or the provider here. The caller must retire a successful candidate
 * if any subsequent independent admission check fails. */
export function prepareStagingRecognitionArchiveCandidate(config:Config,expected:unknown):OperatorStatementArchive{
 let manifestBytes:Buffer|undefined,keyBytes:Buffer|undefined,authBytes:Buffer|undefined,archive:OperatorStatementArchive|undefined,ok=false;
 // Never close unrelated reused fd numbers on an accidental second call.
 if(consumed)return fail();
 consumed=true;
 try{
  const pins=releasePins(expected);
  if(!matchesStagingStatementSourceConfig(config,pins))return fail();
  manifestBytes=readDescriptor(3);
  const manifest=parseStagingStatementSourceManifest(new TextDecoder('utf-8',{fatal:true}).decode(manifestBytes),pins);
  keyBytes=readDescriptor(4,manifest.profiles.length*32);
  const keys=keyBytes;
  authBytes=Buffer.from(config.authSecret,'utf8');const auth=authBytes;
  const sources=manifest.profiles.map((profile,i)=>{
   const key=keys.subarray(32*i,32*(i+1));
   if(key.every(b=>b===0)||timingSafeEqual(key,config.wrappingKey)||key.equals(auth))return fail();
   return {profile,key};
  });
  archive=sources.length===1?openOperatorStatementArchive(sources[0]!.profile,sources[0]!.key):openOperatorStatementArchiveRegistry(sources);
  if(operatorStatementArchiveBinding(archive)!==pins.archiveBinding)return fail();
  ok=true;return archive;
 }catch{return fail();}
 finally{
  if(!ok&&archive)retireOperatorStatementArchive(archive);
  manifestBytes?.fill(0);keyBytes?.fill(0);authBytes?.fill(0);
  for(const fd of [3,4])try{closeSync(fd);}catch{/* missing/invalid descriptor: already denied */}
 }
}
