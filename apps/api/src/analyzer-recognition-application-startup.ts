import {closeSync} from 'node:fs';
import {denied,fields,readProfile,parseSourceJson,readDescriptor,type Approval} from './analyzer-recognition-source-credentials.ts';
import {isRecognitionLocalDatabase,assertRecognitionLocalComposition,matchesRecognitionLocalPool} from './analyzer-recognition-local-policy.ts';
import {createServer} from './server.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {isDistinctOperatorStatementRegistry,maxOperatorStatementSources,openOperatorStatementArchive,openOperatorStatementArchiveRegistry,retireOperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import type {Config} from './types.ts';
export const applicationSourceManifestVersion='cashneuro-application-statement-source/1';
export const applicationSourceRegistryManifestVersion='cashneuro-application-statement-source/2';
type Manifest=Readonly<{database:string;profile:Approval}>|Readonly<{database:string;profiles:readonly Approval[]}>;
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
 try{
  const manifest=readApplicationSourceManifest(parseSourceJson(text));
  if('profile'in manifest&&Buffer.byteLength(text)>4096)return denied();
  return manifest;
 }catch{return denied();}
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
