import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {PoolClient} from 'pg';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import {CostError} from '../../../packages/analyzer/src/cost.ts';
import {current,makeAuth} from '../src/auth.ts';
import {envelope} from '../src/crypto.ts';
import {isUnifiedRecognitionLedgerComparisonRuntime} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {runSyntheticBudgetedScopedCompoundPublication} from '../src/analyzer-next-store.ts';
import {readSyntheticBudgetedScopedCompoundPublication} from '../src/analyzer-recognition-scoped-compound-cold-read.ts';
import {createRecognitionNativeScopedDurableGrant} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import {matchesSyntheticSharedMonthlyCostGrant} from '../src/analyzer-synthetic-shared-monthly-cost.ts';
import type {SyntheticSharedMonthlyCostGrant} from '../src/analyzer-synthetic-shared-monthly-cost.ts';
import type {AssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {HttpError,type Config} from '../src/types.ts';

export const budgetedScopedCompoundPath='/__test/cashneuro/budgeted-scoped-compound';
export type BudgetedScopedFixtureRequest=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type Request=BudgetedScopedFixtureRequest;
type Denial='AI_USER_COST_EXHAUSTED'|'AI_COST_RECONCILIATION_REQUIRED';
type Entry=Readonly<{request:Request;script:Readonly<{reply:string}|{deliveryUnknown:true}|{replayOnly:true}>;
 observeDispatch?:(count:number,publicWire:string)=>void|Promise<void>;observeDenial?:(code:Denial)=>void}>;
export type BudgetedScopedFixtureScope=Readonly<{ownerId:string;sessionId:string;provider:AssistantProvider;monthlyCost:SyntheticSharedMonthlyCostGrant;
 runtime:RecognitionHttpTestRuntime}>;
type Registration=Readonly<BudgetedScopedFixtureScope&{entries:readonly Entry[]}>;
const loopback='127.0.0.1';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const actor=/^synthetic-scoped-concept-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const deny=()=>new TypeError('ISOLATED_BUDGETED_SCOPED_FORBIDDEN');
const bodyKeys=['id','chatId','chatEpoch','generation','globalRevision','text'] as const;
export function exactBudgetedScopedFixtureRequest(x:unknown):x is Request{
 if(!x||typeof x!=='object'||Object.getPrototypeOf(x)!==Object.prototype||Reflect.ownKeys(x).length!==bodyKeys.length||
   !bodyKeys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d?.enumerable&&Object.hasOwn(d,'value');}))return false;
 const r=x as Request;
 return [r.id,r.chatId,r.chatEpoch,r.generation].every(v=>typeof v==='string'&&v.length===36&&uuid.test(v))&&
  Number.isSafeInteger(r.globalRevision)&&r.globalRevision>=0&&typeof r.text==='string'&&!!r.text.trim()&&Buffer.byteLength(r.text)<=4096;
}

/** Reused only by local disposable transports. This is not a request grant. */
export async function attestBudgetedScopedFixtureScope(app:FastifyInstance,config:Config,registration:BudgetedScopedFixtureScope){
 const {pool,wrappingKey,origin,baseURL,authSecret,environment,profile}=config,{ownerId,sessionId,provider,monthlyCost,runtime}=registration;
 const pg=(pool as typeof pool&{options?:{host?:string;database?:string;connectionString?:unknown;stream?:unknown;Client?:unknown}}).options;
 let front:URL;
 try{front=new URL(origin);}catch{throw deny();}
 if(!actor.test(ownerId)||!(/^[A-Za-z0-9_-]{1,128}$/u).test(sessionId)||profile!=='finance'||environment!=='test'||
   provider!==config.assistantProvider||!isUnifiedRecognitionLedgerComparisonRuntime(runtime)||
   !matchesSyntheticSharedMonthlyCostGrant(monthlyCost,provider,pool,ownerId)||!app||app.server.listening||
   origin!==baseURL||front.origin!==origin||front.protocol!=='http:'||front.hostname!==loopback||
   Number(front.port)<1024||Number(front.port)>65535||authSecret.length<32||!Buffer.isBuffer(wrappingKey)||wrappingKey.byteLength!==32||
   pg?.host!==loopback||typeof pg.database!=='string'||!/^finance_security_test_[0-9a-f]{16}$/u.test(pg.database)||
   pg.connectionString!==undefined||pg.stream!==undefined||pg.Client!==undefined)throw deny();
 const snapshot=Object.freeze({pool,wrappingKey:Buffer.from(wrappingKey),origin,baseURL,environment,profile,authSecret});
 const {rows:[db]}=await pool.query(`SELECT current_database() AS database,current_user AS role,session_user AS session_role,
  host(inet_server_addr()) AS server,host(inet_client_addr()) AS client,current_setting('listen_addresses') AS listen,
  current_setting('server_version_num') AS version,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`);
 if(db?.database!==pg.database||db.role!=='finance_api'||db.session_role!=='finance_api'||db.server!==loopback||
    db.client!==loopback||db.listen!==loopback||!/^18[0-9]{4}$/u.test(db.version)||db.rolsuper!==false||db.rolbypassrls!==false)throw deny();
 return snapshot;
}

/** Mount on the canonical test listener before listen(), never from server.ts.
 * The ordinary native endpoint remains a separate installed authority on that
 * listener. No caller-supplied mode, token, header or text hint enrolls a slot. */
export async function installBudgetedScopedCompoundHttpFixture(app:FastifyInstance,config:Config,registration:Registration){
 const {ownerId,sessionId,provider,monthlyCost,entries}=registration;
 if(!Array.isArray(entries)||!entries.length||entries.length>16)throw deny();
 const snapshot=await attestBudgetedScopedFixtureScope(app,config,registration);
 const {pool,origin}=snapshot;
 const slots=new Map<string,{request:Request;grant:NonNullable<ReturnType<typeof createRecognitionNativeScopedDurableGrant>>;
  replay:boolean;attempted:boolean;observeDenial?:Entry['observeDenial']}>();
 for(const {request,script,observeDispatch,observeDenial} of entries){
  if(!exactBudgetedScopedFixtureRequest(request)||slots.has(request.id)||observeDispatch!==undefined&&typeof observeDispatch!=='function'||
    observeDenial!==undefined&&typeof observeDenial!=='function')throw deny();
  const grant=createRecognitionNativeScopedDurableGrant(pool,provider,ownerId,request.id,script,observeDispatch);
  if(!grant)throw deny();
  slots.set(request.id,{request:Object.freeze({...request}),grant,
   replay:Object.getOwnPropertyDescriptor(script,'replayOnly')?.value===true,attempted:false,observeDenial});
 }
 const seal=envelope(snapshot.wrappingKey);
 const checkSession=async(db:PoolClient,request:FastifyRequest)=>{
  const session=await current(makeAuth(snapshot,db,seal),request);
  if(!session?.user.emailVerified||session.user.id!==ownerId||session.session.id!==sessionId)throw new HttpError(401,'AUTH_REQUIRED');
 };
 app.post(budgetedScopedCompoundPath,{bodyLimit:8192},async(request,reply)=>{
  reply.header('cache-control','no-store').header('referrer-policy','no-referrer');
  const socket=request.raw.socket,port=socket.localPort,listener=app.server.address();
  if(request.raw.url!==budgetedScopedCompoundPath||socket.localAddress!==loopback||socket.remoteAddress!==loopback||
    !listener||typeof listener==='string'||listener.address!==loopback||listener.port!==port||
    !port||request.headers.host!==loopback+':'+port)return reply.code(404).send({code:'NOT_FOUND'});
  if(request.headers.origin!==origin)return reply.code(403).send({code:'ORIGIN_DENIED'});
  if(request.headers['content-type']?.split(';')[0]!=='application/json')return reply.code(415).send({code:'INVALID_REQUEST'});
  if(!exactBudgetedScopedFixtureRequest(request.body))return reply.code(404).send({code:'NOT_FOUND'});
  const body=request.body,slot=slots.get(body.id);
  if(!slot||!bodyKeys.every(k=>body[k]===slot.request[k]))return reply.code(404).send({code:'NOT_FOUND'});
  const authorize=withNextPublicationSession(connection=>checkSession(connection,request),ownerId,sessionId);
  const connection=await pool.connect();
  try{await authorize(connection);}
  catch(error){return reply.code(error instanceof HttpError?401:503).send({code:error instanceof HttpError?'AUTH_REQUIRED':'FIXTURE_UNAVAILABLE'});}
  finally{connection.release();}
  try{
   const {id,chatId,chatEpoch,generation}=slot.request;
   if(slot.replay){
    const saved=await readSyntheticBudgetedScopedCompoundPublication({pool,provider,key:snapshot.wrappingKey,
      grant:slot.grant,ownerId,request:{id,chatId,chatEpoch,generation},authorize,monthlyCost});
    return saved?reply.send(saved.reply):reply.code(404).send({code:'NOT_FOUND'});
   }
   if(slot.attempted)return reply.code(409).send({code:'FIXTURE_WRITE_ALREADY_ATTEMPTED'});
   slot.attempted=true; // unknown delivery never rearms on this listener
   return reply.send(await runSyntheticBudgetedScopedCompoundPublication(pool,ownerId,slot.request,provider,
    snapshot.wrappingKey,authorize,slot.grant,monthlyCost));
  }catch(error){
   if(error instanceof HttpError&&error.code==='AUTH_REQUIRED')return reply.code(401).send({code:'AUTH_REQUIRED'});
   if((error instanceof CostError||error instanceof AssistantError||error instanceof HttpError)&&
      (error.code==='AI_USER_COST_EXHAUSTED'||error.code==='AI_COST_RECONCILIATION_REQUIRED'))
    slot.observeDenial?.(error.code); // closed, process-local fixture telemetry only
   return reply.code(409).send({code:'FIXTURE_WRITE_UNAVAILABLE'});
  }
 });
}
