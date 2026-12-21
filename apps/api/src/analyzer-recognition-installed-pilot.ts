import {bindInstalledSyntheticRecognitionPilotRuntime,consumeInstalledSyntheticRecognitionPilotPermit,
 retireInstalledSyntheticRecognitionPilotPermit,type InstalledSyntheticRecognitionPilotPermit} from './analyzer-recognition-installed-pilot-authority.ts';
import {isRecognitionDeterministicRuntime,issueSyntheticRecognitionCandidateRuntime,retireRecognitionDeterministicRuntime,
 type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {createServer} from './server.ts';
import type {Config} from './types.ts';

const loopback='127.0.0.1';
const denied=()=>new TypeError('ANALYZER_INSTALLED_SYNTHETIC_PILOT_DENIED');

/** Separate, explicit local startup; neither ordinary main nor server
 * imports it. No provider, legacy adapter, optional route, credentials
 * lookup, environment activation or public deployment. The existing
 * signed synthetic runtime is the sole authority on the ordinary UI paths. */
export async function launchInstalledSyntheticRecognitionPilot(config:Config,permit:InstalledSyntheticRecognitionPilotPermit):
 Promise<Readonly<{address:string;close:()=>Promise<void>}>>{
 const admitted=await consumeInstalledSyntheticRecognitionPilotPermit(permit,config);
 // A failed attempt to re-use a permit must not retire its first live
 // listener. Only a successfully consumed grant is ours to clean up.
 if(!admitted)throw denied();
 const snapshot=admitted.config,settings=admitted.settings;
 let runtime:RecognitionDeterministicRuntime|undefined, server:Awaited<ReturnType<typeof createServer>>|undefined;
 let expiry:ReturnType<typeof setTimeout>|undefined, closing:Promise<void>|undefined;
 const close=()=>{
  if(closing)return closing;
  if(expiry!==undefined)clearTimeout(expiry);
  retireInstalledSyntheticRecognitionPilotPermit(permit);
  if(runtime)retireRecognitionDeterministicRuntime(runtime);
  return closing=(async()=>{
   try{await server?.close();}
   finally{snapshot.wrappingKey.fill(0);}
  })();
 };
 const live=()=>!!runtime&&isRecognitionDeterministicRuntime(runtime,snapshot.pool)&&Date.now()<settings.validUntilMs;
 try{
  runtime=await issueSyntheticRecognitionCandidateRuntime(snapshot,settings);
  if(!bindInstalledSyntheticRecognitionPilotRuntime(permit,config,runtime)||!live())throw denied();
  server=await createServer(snapshot,undefined,runtime);
  const url=new URL(snapshot.baseURL),port=Number(url.port);
  if(!live()||url.hostname!==loopback||url.protocol!=='http:'||url.origin!==snapshot.baseURL||
     !Number.isInteger(port)||port<1024||port>65535)throw denied();
  const address=await server.fastify.listen({host:loopback,port});
  const actual=server.fastify.server.address();
  const remaining=settings.validUntilMs-Date.now();
  if(!live()||remaining<=0||address!==snapshot.baseURL||!actual||typeof actual==='string'||
     actual.address!==loopback||actual.family!=='IPv4'||actual.port!==port)throw denied();
  expiry=setTimeout(()=>{void close().catch(()=>{});},remaining);
  expiry.unref();
  return Object.freeze({address,close});
 }catch{
  await close().catch(()=>{});
  throw denied();
 }
}
