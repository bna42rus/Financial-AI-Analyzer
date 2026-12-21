import Fastify from 'fastify';
import type {FastifyRequest} from 'fastify';
import type {Pool,PoolClient} from 'pg';
import type {AssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {current,makeAuth} from '../src/auth.ts';
import {envelope} from '../src/crypto.ts';
import {withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {readSyntheticScopedCompoundPublication} from '../src/analyzer-recognition-scoped-compound-cold-read.ts';
import {createRecognitionNativeScopedDurableGrant} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import {runSyntheticScopedCompoundPublication} from '../src/analyzer-next-store.ts';
import {HttpError} from '../src/types.ts';
import type {Config} from '../src/types.ts';

export const scopedCompoundWritePath='/__test/cashneuro/scoped-compound/write';
export const scopedCompoundReadPath='/__test/cashneuro/scoped-compound/read';
const purpose='cashneuro-scoped-compound-http-fixture/1' as const;
const loopback='127.0.0.1';
const actorPrefix='synthetic-scoped-concept-';
const dbName=/^finance_security_test_[0-9a-f]{16}$/u;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
type RequestScope=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string}>;
type WriteRequest=Readonly<RequestScope&{globalRevision:number;text:string}>;
type Scope=Readonly<{ownerId:string;sessionId:string;request:WriteRequest}>;
type FixtureConfig=Readonly<Pick<Config,'profile'|'pool'|'origin'|'baseURL'|'authSecret'|'wrappingKey'|'environment'>>;
type Lifecycle={active:boolean;writeStarted:boolean;port?:number};
type Mode=Readonly<{provider:AssistantProvider;mode:'write';script:Readonly<{reply:string}>;observeDispatch?:(n:number)=>void|Promise<void>}|
 {provider:AssistantProvider;mode:'replay';observeDispatch?:(n:number)=>void|Promise<void>}>;
export type ScopedCompoundHttpFixtureRegistration=Readonly<{purpose:typeof purpose}>;
type Registration={config:FixtureConfig;scope:Scope;read:RequestScope;database:string;life:Lifecycle};
const registrations=new WeakMap<ScopedCompoundHttpFixtureRegistration,Registration>();

function localOrigin(value:string){
 try{
  const url=new URL(value);
  return url.protocol==='http:'&&url.hostname===loopback&&url.origin===value&&Number(url.port)>=1024&&Number(url.port)<=65535;
 }catch{return false;}
}
function plainEqual(candidate:unknown,expected:Readonly<Record<string,unknown>>){
 if(!candidate||typeof candidate!=='object'||Object.getPrototypeOf(candidate)!==Object.prototype||
    Reflect.ownKeys(candidate).length!==Reflect.ownKeys(expected).length)return false;
 return Object.entries(expected).every(([key,value])=>{
  const d=Object.getOwnPropertyDescriptor(candidate,key);
  return d?.enumerable===true&&Object.hasOwn(d,'value')&&d.value===value;
 });
}
function localPoolDatabase(pool:Pool){
 const options=(pool as Pool&{options?:{host?:string;database?:string;connectionString?:unknown;stream?:unknown;Client?:unknown}}).options;
 return options?.host===loopback&&typeof options.database==='string'&&dbName.test(options.database)&&
  options.connectionString===undefined&&options.stream===undefined&&options.Client===undefined ? options.database : null;
}

/** Test-only in-process capability registration. Never import from src or
 * derive enrollment/identity/script from HTTP. No production config forwarding. */
export function registerScopedCompoundHttpFixture(input:Readonly<{config:FixtureConfig;scope:Scope}>):ScopedCompoundHttpFixtureRegistration{
 const {config,scope}=input,{ownerId,sessionId,request}=scope;
 const {id,chatId,chatEpoch,generation,globalRevision,text}=request;
 const database=localPoolDatabase(config.pool);
 if(config.profile!=='finance'||config.environment!=='test'||!database||!localOrigin(config.origin)||config.origin!==config.baseURL||
   !Buffer.isBuffer(config.wrappingKey)||config.wrappingKey.byteLength!==32||config.authSecret.length<32||
   typeof ownerId!=='string'||ownerId.length!==actorPrefix.length+36||!ownerId.startsWith(actorPrefix)||!uuid.test(ownerId.slice(actorPrefix.length))||
   typeof sessionId!=='string'||sessionId.trim()!==sessionId||!(/^[A-Za-z0-9_-]{1,128}$/u).test(sessionId)||
   ![id,chatId,chatEpoch,generation].every(x=>typeof x==='string'&&x.length===36&&uuid.test(x))||
   !Number.isSafeInteger(globalRevision)||globalRevision<0||typeof text!=='string'||!text.trim()||Buffer.byteLength(text)>4096)
  throw new Error('ISOLATED_SCOPED_COMPOUND_REGISTRATION_DENIED');
 const authConfig=Object.freeze({profile:config.profile,environment:config.environment,pool:config.pool,origin:config.origin,
  baseURL:config.baseURL,authSecret:config.authSecret,wrappingKey:Buffer.from(config.wrappingKey)});
 const read=Object.freeze({id,chatId,chatEpoch,generation});
 const handle=Object.freeze({purpose});
 registrations.set(handle,{config:authConfig,scope:Object.freeze({ownerId,sessionId,request:Object.freeze({...read,globalRevision,text})}),
  read,database,life:{active:false,writeStarted:false}});
 return handle;
}

/** Standalone listening socket used only by tests. Auth is the stock BetterAuth
 * session, with the original application's secret + finance DB. This fixture
 * never installs a route on createServer or offers forwarding/rebinding. */
export async function startScopedCompoundHttpFixture(registration:ScopedCompoundHttpFixtureRegistration,options:Mode){
 const registered=registrations.get(registration);
 if(!registered||registered.life.active||(options.mode!=='write'&&options.mode!=='replay')||
    (options.mode==='write'&&registered.life.writeStarted))throw new Error('ISOLATED_SCOPED_COMPOUND_START_DENIED');
 const {config,scope,read,database,life}=registered,{pool,wrappingKey}=config,{ownerId,sessionId}=scope;
 if(localPoolDatabase(pool)!==database)throw new Error('ISOLATED_SCOPED_COMPOUND_DATABASE_DENIED');
 const {provider,mode}=options;
 const grant=createRecognitionNativeScopedDurableGrant(pool,provider,ownerId,read.id,
  mode==='write'?options.script:{replayOnly:true},options.observeDispatch);
 if(!grant)throw new Error('ISOLATED_SCOPED_COMPOUND_START_DENIED');
 life.active=true;
 let app:ReturnType<typeof Fastify>|undefined;
 try{
  const {rows:[db]}=await pool.query(`SELECT current_database() AS database,current_user AS role,
   host(inet_server_addr()) AS server,host(inet_client_addr()) AS client,current_setting('listen_addresses') AS listen,
   current_setting('server_version_num') AS version,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`);
  if(db?.database!==database||db.role!=='finance_api'||db.server!==loopback||db.client!==loopback||db.listen!==loopback||
     !/^18[0-9]{4}$/u.test(db.version)||db.rolsuper!==false||db.rolbypassrls!==false)
   throw new Error('ISOLATED_SCOPED_COMPOUND_DATABASE_DENIED');
  const seal=envelope(wrappingKey),path=mode==='write'?scopedCompoundWritePath:scopedCompoundReadPath;
  const server=app=Fastify({logger:false,trustProxy:false,bodyLimit:8192});
  let host='',attempted=false;
  server.addHook('onRequest',async (request,reply)=>{
   reply.header('cache-control','no-store').header('referrer-policy','no-referrer').header('x-content-type-options','nosniff');
   const socket=request.raw.socket;
   if(!host||request.headers.host!==host||socket.localAddress!==loopback||socket.remoteAddress!==loopback)
    return reply.code(404).send({code:'NOT_FOUND'});
   if(request.raw.url!==path)return reply.code(404).send({code:'NOT_FOUND'});
   if(request.headers.origin!==config.origin)return reply.code(403).send({code:'ORIGIN_DENIED'});
   reply.header('access-control-allow-origin',config.origin).header('access-control-allow-credentials','true').header('vary','Origin');
  });
  server.options(path,async(request,reply)=>{
   if(request.headers['access-control-request-method']!=='POST'||
      request.headers['access-control-request-headers']?.toLowerCase().trim()!=='content-type')
    return reply.code(403).send({code:'ORIGIN_DENIED'});
   return reply.header('access-control-allow-methods','POST').header('access-control-allow-headers','Content-Type').code(204).send();
  });
  async function checkSession(db:PoolClient,request:FastifyRequest){
   const session=await current(makeAuth(config,db,seal),request);
   if(!session?.user.emailVerified||session.user.id!==ownerId||session.session.id!==sessionId)
    throw new HttpError(401,'AUTH_REQUIRED');
  }
  server.post(path,async(request,reply)=>{
   if(request.headers['content-type']?.split(';')[0]!=='application/json')
    return reply.code(415).send({code:'INVALID_REQUEST'});
   const authorize=withNextPublicationSession(db=>checkSession(db,request),ownerId,sessionId);
   let connection:PoolClient|undefined;
   try{connection=await pool.connect();await checkSession(connection,request);}
   catch(error){return reply.code(error instanceof HttpError?401:503).send({code:error instanceof HttpError?'AUTH_REQUIRED':'FIXTURE_UNAVAILABLE'});}
   finally{connection?.release();}
   if(!plainEqual(request.body,mode==='write'?scope.request:read))
    return reply.code(404).send({code:'NOT_FOUND'});
   try{
    if(mode==='replay'){
     const observed=await readSyntheticScopedCompoundPublication({pool,provider,key:wrappingKey,grant,ownerId,request:read,authorize});
     return observed?reply.send(observed):reply.code(404).send({code:'NOT_FOUND'});
    }
    // A disconnected or failed write cannot rearm a scripted delivery. Replay
    // uses another mode with a fresh replay-only grant and no dispatch path.
    if(attempted)return reply.code(409).send({code:'FIXTURE_WRITE_ALREADY_ATTEMPTED'});
    attempted=true;
    const result=await runSyntheticScopedCompoundPublication(pool,ownerId,scope.request,provider,wrappingKey,authorize,grant);
    return reply.send(result);
   }catch(error){
    if(error instanceof HttpError&&error.code==='AUTH_REQUIRED')return reply.code(401).send({code:'AUTH_REQUIRED'});
    return reply.code(409).send({code:'FIXTURE_WRITE_UNAVAILABLE'});
   }
  });
  server.setErrorHandler((error,_request,reply)=>{
   const oversized=error&&typeof error==='object'&&'statusCode' in error&&error.statusCode===413;
   return reply.code(oversized?413:400).send({code:'INVALID_REQUEST'});
  });
  // A test restart may bind the same endpoint for an unchanged browser URL,
  // but no earlier response, session object, listener or provider is retained.
  const origin=await server.listen({host:loopback,port:life.port??0});
  const address=new URL(origin);host=address.host;life.port=Number(address.port);
  if(mode==='write')life.writeStarted=true;
  let closed=false;
  return Object.freeze({origin,close:async()=>{
   if(closed)return;closed=true;try{await server.close();}finally{life.active=false;}
  }});
 }catch(error){
  try{await app?.close();}finally{life.active=false;}
  throw error;
 }
}
