import {fstatSync,readSync,closeSync} from 'node:fs';
import {isRecognitionLocalDatabase,assertRecognitionLocalComposition,matchesRecognitionLocalPool} from './analyzer-recognition-local-policy.ts';
import {createServer} from './server.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {isDistinctOperatorStatementRegistry,maxOperatorStatementSources,openOperatorStatementArchive,openOperatorStatementArchiveRegistry,retireOperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import type {Config} from './types.ts';
type Approval=Parameters<typeof openOperatorStatementArchive>[0];
const denied=():never=>{throw new Error('ANALYZER_APPLICATION_SOURCE_DENIED');};
const fields=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&
 Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
const profileFields=['profileId','verifierId','sourceBank','keyId','hash','authority','sourceZone','tzdb'] as const;
const label=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=81&&/^[a-z][a-z0-9_-]*$(?![\s\S])/u.test(s);
export const applicationSourceManifestVersion='cashneuro-application-statement-source/1';
export const applicationSourceRegistryManifestVersion='cashneuro-application-statement-source/2';
const maxManifestBytes=12*1024;
type Manifest=Readonly<{database:string;profile:Approval}>|Readonly<{database:string;profiles:readonly Approval[]}>;
function readProfile(value:unknown):Approval{
 if(!fields(value,profileFields))return denied();
 const {profileId,verifierId,sourceBank,keyId,hash,authority,sourceZone,tzdb}=value;
 if(!label(profileId)||!label(verifierId)||!label(sourceBank)||sourceBank==='other'||!label(keyId)||
  typeof hash!=='string'||hash.length!==64||!/^[a-f0-9]+$/u.test(hash)||
  authority!=='verified_bank_declaration'&&authority!=='trusted_declaration_reader'||
  typeof sourceZone!=='string'||!sourceZone||sourceZone.length>100||typeof tzdb!=='string'||
  !/^\d{4}[a-z]$(?![\s\S])/u.test(tzdb)||tzdb!==process.versions.tz)return denied();
 try{new Intl.DateTimeFormat('en',{timeZone:sourceZone});}catch{return denied();}
 return Object.freeze({profileId,verifierId,sourceBank,keyId,hash,authority,sourceZone,tzdb});
}
export function readApplicationSourceManifest(value:unknown):Manifest{
 if(fields(value,['version','database','profile'])&&value.version===applicationSourceManifestVersion&&isRecognitionLocalDatabase(value.database))
  return Object.freeze({database:value.database,profile:readProfile(value.profile)});
 if(!fields(value,['version','database','profiles'])||value.version!==applicationSourceRegistryManifestVersion||!isRecognitionLocalDatabase(value.database)||
  !Array.isArray(value.profiles)||Object.getPrototypeOf(value.profiles)!==Array.prototype||value.profiles.length<2||value.profiles.length>maxOperatorStatementSources||
  Reflect.ownKeys(value.profiles).length!==value.profiles.length+1)return denied();
 const ps:Approval[]=[];
 for(let i=0;i<value.profiles.length;i++){const slot=Object.getOwnPropertyDescriptor(value.profiles,String(i));if(!slot?.enumerable||!Object.hasOwn(slot,'value'))return denied();ps.push(readProfile(slot.value));}
 if(!isDistinctOperatorStatementRegistry(ps))return denied();
 return Object.freeze({database:value.database,profiles:Object.freeze(ps)});
}
/** All approved manifest strings are plain tokens, hashes or IANA names.
 * Re-encoding checks duplicate/escaped keys before accepting an operator
 * pin, while allowing indentation and any order of distinct object keys. */
export function parseApplicationSourceManifestText(text:string){
 if(typeof text!=='string'||Buffer.byteLength(text)>maxManifestBytes)return denied();
 try{
  const parsed:unknown=JSON.parse(text);
  if(text.replace(/[ \t\n\r]/gu,'')!==JSON.stringify(parsed))return denied();
  const manifest=readApplicationSourceManifest(parsed);
  if('profile'in manifest&&Buffer.byteLength(text)>4096)return denied();
  return manifest;
 }catch{return denied();}
}
/** No paths, env-provided secret, pipe, socket, symlink resolution or repeated
 * reads. Both inherited fds are consumed and closed before the HTTP listener
 * starts. Only a source profile, not a financial row or statement, is read. */
function readDescriptor(fd:number,secretLength?:number):Buffer{
 const secret=secretLength!==undefined;
 const before=fstatSync(fd,{bigint:true}),uid=process.geteuid?.();
 if(!before.isFile()||uid===undefined||before.uid!==0n&&before.uid!==BigInt(uid)||
  (before.mode&(secret?0o077n:0o022n))!==0n||before.size<1n||before.size>BigInt(secret?32*maxOperatorStatementSources:maxManifestBytes)||secret&&before.size!==BigInt(secretLength))return denied();
 const buf=Buffer.alloc(Number(before.size));let done=false;
 try{
  if(readSync(fd,buf,0,buf.length,0)!==buf.length)return denied();
  const after=fstatSync(fd,{bigint:true});
  if(before.dev!==after.dev||before.ino!==after.ino||before.mode!==after.mode||before.uid!==after.uid||
   before.size!==after.size||before.ctimeNs!==after.ctimeNs||before.mtimeNs!==after.mtimeNs)return denied();
  done=true;return buf;
 }finally{if(!done)buf.fill(0);}
}
function takeSource(config:Config){
 let data:Buffer|undefined,key:Buffer|undefined;
 try{
  if(config.environment!=='development')return denied();
  assertRecognitionLocalComposition(config);
  data=readDescriptor(3);
  const manifest=parseApplicationSourceManifestText(new TextDecoder('utf-8',{fatal:true}).decode(data));
  if(!matchesRecognitionLocalPool(config.pool,manifest.database))return denied();
  const ps='profile'in manifest?[manifest.profile]:manifest.profiles;
  key=readDescriptor(4,ps.length*32);
  const keys=key;
  const sources=ps.map((profile,i)=>{
   const material=keys.subarray(32*i,32*(i+1));
   if(material.every(b=>b===0)||material.equals(config.wrappingKey))return denied();
   return {profile,key:material};
  });
  return 'profile'in manifest?openOperatorStatementArchive(manifest.profile,sources[0]!.key):openOperatorStatementArchiveRegistry(sources);
 }catch{return denied();}
 finally{
  data?.fill(0);key?.fill(0);
  for(const fd of [3,4])try{closeSync(fd);}catch{/* missing/invalid descriptor: already denied */}
 }
}
/** The unmodified Finance application: normal BetterAuth, chat IDs, task and
 * state endpoints. No auxiliary HTTP server, bespoke UI or enrolled prose. */
export async function createRecognitionApplicationServer(config:Config){
 const snapshot=Object.freeze({...config}),archive=takeSource(snapshot);
 let runtime:Awaited<ReturnType<typeof issueRecognitionApplicationRuntime>>|undefined;
 const retire=()=>{if(runtime)retireRecognitionDeterministicRuntime(runtime);retireOperatorStatementArchive(archive);};
 try{
  runtime=await issueRecognitionApplicationRuntime(snapshot,archive);
  const server=await createServer(snapshot,undefined,runtime);
  return {...server,async close(){retire();await server.close();}};
 }catch(error){retire();throw error;}
}
