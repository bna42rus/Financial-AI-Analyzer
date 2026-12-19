import {isDeepStrictEqual} from 'node:util';
import {recognitionContract} from './analyzer-recognition-dispatch.ts';
import {recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import {assertRecognitionLocalComposition,isRecognitionLocalDatabase} from './analyzer-recognition-local-policy.ts';
import {issueRecognitionDeterministicRuntime,retireRecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {createServer} from './server.ts';
import type {Config} from './types.ts';

const contract=Object.freeze({...recognitionContract,planHash:recognitionWire.planHash,
 requestBytePolicyHash:recognitionDigest(recognitionWire.bytePolicy)});
const version='cashneuro-recognition-local-composition/1';
const kind={version,mode:'local-deterministic',sourcePolicy:'owner-workspace-observed-only',modelPolicy:'disabled',contract} as const;
type LocalComposition=Readonly<typeof kind&{database:string}>;
const denied=():never=>{throw new TypeError('ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED');};

/** Deep-copy only the JSON own, enumerable data properties in a closed map.
 * A caller may use JSON.parse; no getters, prototypes, callbacks or symbols
 * are settings, and explicit unknown or partial configuration is denied. */
function fields(value:unknown,names:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==names.length)
  return denied();
 return Object.fromEntries(names.map(name=>{
  const d=Object.getOwnPropertyDescriptor(value,name);
  if(!d?.enumerable||!Object.hasOwn(d,'value'))return denied();
  return [name,d.value];
 }));
}
export function localRecognitionCompositionTemplate(database:string):LocalComposition{
 if(!isRecognitionLocalDatabase(database))return denied();
 return Object.freeze({...kind,database});
}
export function parseRecognitionLocalComposition(raw:unknown):LocalComposition{
 const r=fields(raw,[...Object.keys(kind),'database']);
 const pins=fields(r.contract,Object.keys(contract));
 if(!isRecognitionLocalDatabase(r.database)||!isDeepStrictEqual({...r,contract:pins},{...kind,database:r.database}))return denied();
 return Object.freeze({...kind,database:r.database});
}
/** An explicit, local verification composition; not imported by main.ts.
 * Undefined means ordinary startup exactly. Bad input never falls back to
 * a model, another database, a synthetic fixture, or implicit activation. */
export async function composeRecognitionLocalServer(config:Config,settings?:unknown){
 if(settings===undefined)return createServer(config);
 const admitted=parseRecognitionLocalComposition(settings), snapshot=Object.freeze({...config});
 assertRecognitionLocalComposition(snapshot);
 const runtime=await issueRecognitionDeterministicRuntime(snapshot.pool,admitted.database);
 try{
  const server=await createServer(snapshot,undefined,runtime);
  return {...server,async close(){
   retireRecognitionDeterministicRuntime(runtime);
   await server.close();
  }};
 }catch(error){retireRecognitionDeterministicRuntime(runtime);throw error;}
}
