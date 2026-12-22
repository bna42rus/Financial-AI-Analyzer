import {fstatSync,readSync,closeSync} from 'node:fs';
import {isRecognitionLocalDatabase,assertRecognitionLocalComposition,matchesRecognitionLocalPool} from './analyzer-recognition-local-policy.ts';
import {createServer} from './server.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {openOperatorStatementArchive,retireOperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import type {Config} from './types.ts';
type Approval=Parameters<typeof openOperatorStatementArchive>[0];
const denied=():never=>{throw new Error('ANALYZER_APPLICATION_SOURCE_DENIED');};
const fields=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&
 Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
const profileFields=['profileId','verifierId','sourceBank','keyId','hash','authority','sourceZone','tzdb'] as const;
const label=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=81&&/^[a-z][a-z0-9_-]*$(?![\s\S])/u.test(s);
export const applicationSourceManifestVersion='cashneuro-application-statement-source/1';
export function readApplicationSourceManifest(value:unknown):Readonly<{database:string;profile:Approval}>{
 if(!fields(value,['version','database','profile'])||value.version!==applicationSourceManifestVersion||!isRecognitionLocalDatabase(value.database)||
  !fields(value.profile,profileFields))return denied();
 const {profileId,verifierId,sourceBank,keyId,hash,authority,sourceZone,tzdb}=value.profile;
 if(!label(profileId)||!label(verifierId)||!label(sourceBank)||sourceBank==='other'||!label(keyId)||
  typeof hash!=='string'||hash.length!==64||!/^[a-f0-9]+$/u.test(hash)||
  authority!=='verified_bank_declaration'&&authority!=='trusted_declaration_reader'||
  typeof sourceZone!=='string'||!sourceZone||sourceZone.length>100||typeof tzdb!=='string'||
  !/^\d{4}[a-z]$(?![\s\S])/u.test(tzdb)||tzdb!==process.versions.tz)return denied();
 try{new Intl.DateTimeFormat('en',{timeZone:sourceZone});}catch{return denied();}
 return Object.freeze({database:value.database,profile:Object.freeze({profileId,verifierId,sourceBank,keyId,hash,authority,sourceZone,tzdb})});
}
/** All approved manifest strings are plain tokens, hashes or IANA names.
 * Re-encoding checks duplicate/escaped keys before accepting an operator
 * pin, while allowing indentation and any order of distinct object keys. */
export function parseApplicationSourceManifestText(text:string){
 if(typeof text!=='string'||Buffer.byteLength(text)>4096)return denied();
 try{
  const parsed:unknown=JSON.parse(text);
  if(text.replace(/[ \t\n\r]/gu,'')!==JSON.stringify(parsed))return denied();
  return readApplicationSourceManifest(parsed);
 }catch{return denied();}
}
/** No paths, env-provided secret, pipe, socket, symlink resolution or repeated
 * reads. Both inherited fds are consumed and closed before the HTTP listener
 * starts. Only a source profile, not a financial row or statement, is read. */
function readDescriptor(fd:number,secret:boolean):Buffer{
 const before=fstatSync(fd,{bigint:true}),uid=process.geteuid?.();
 if(!before.isFile()||uid===undefined||before.uid!==0n&&before.uid!==BigInt(uid)||
  (before.mode&(secret?0o077n:0o022n))!==0n||before.size<1n||before.size>(secret?32n:4096n)||secret&&before.size!==32n)return denied();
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
  data=readDescriptor(3,false);
  const manifest=parseApplicationSourceManifestText(new TextDecoder('utf-8',{fatal:true}).decode(data));
  if(!matchesRecognitionLocalPool(config.pool,manifest.database))return denied();
  key=readDescriptor(4,true);
  if(key.every(b=>b===0)||key.equals(config.wrappingKey))return denied();
  return openOperatorStatementArchive(manifest.profile,key);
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
