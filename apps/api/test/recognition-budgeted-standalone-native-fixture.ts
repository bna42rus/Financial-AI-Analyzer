/** Purely test-only HTTP adapter, on the same standalone Fastify instance as
 * the scoped route. Bootstrapping stock BetterAuth is separate. This adapter
 * invokes the exact exported native engine; it never alters stock routes. */
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {PoolClient} from 'pg';
import {current,makeAuth} from '../src/auth.ts';
import {envelope} from '../src/crypto.ts';
import {executeRecognitionHttpRequest,isUnifiedRecognitionLedgerComparisonRuntime} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {syntheticSharedBudgetTestProviderScope} from '../src/analyzer-assistant-provider.ts';
import {HttpError,type Config} from '../src/types.ts';
import type {D58Request} from './recognition-budgeted-unified-compound-observer.ts';

export const budgetedNativeDiagnosticPath='/__test/cashneuro/budgeted-native';
export function installBudgetedNativeDiagnostic(app:FastifyInstance,config:Config,runtime:RecognitionHttpTestRuntime,scope:Readonly<{
 ownerId:string;sessionId:string;requests:readonly D58Request[];
}>){
 const p=config.assistantProvider??assert.fail('native disposable provider not configured');
 const {pool,wrappingKey,origin}=config,{ownerId,sessionId}=scope;
 assert.equal(config.profile,'finance');assert.equal(config.environment,'test');
 assert.equal(new URL(origin).hostname,'127.0.0.1');
 assert.equal(syntheticSharedBudgetTestProviderScope(p)?.ownerId,ownerId);
 assert.ok(isUnifiedRecognitionLedgerComparisonRuntime(runtime));
 const pins=scope.requests.map(r=>Object.freeze({...r})),seal=envelope(wrappingKey);
 const authenticate=async(connection:PoolClient,request:FastifyRequest)=>{
  const session=await current(makeAuth(config,connection,seal),request);
  if(!session?.user.emailVerified||session.user.id!==ownerId||session.session.id!==sessionId||
     !config.analyzerNextEmails?.includes(session.user.email)||!p.allowed(session.user.email))
   throw new HttpError(401,'AUTH_REQUIRED');
 };
 app.post(budgetedNativeDiagnosticPath,{bodyLimit:8192},async(request,reply)=>{
  const socket=request.raw.socket;
  reply.header('cache-control','no-store');
  if(request.raw.url!==budgetedNativeDiagnosticPath||socket.localAddress!=='127.0.0.1'||socket.remoteAddress!=='127.0.0.1'||
   !socket.localPort||request.headers.host!=='127.0.0.1:'+socket.localPort||request.headers.origin!==origin||
   request.headers['content-type']?.split(';',1)[0]!=='application/json')return reply.code(404).send({code:'NOT_FOUND'});
  const pin=pins.find(r=>isDeepStrictEqual(r,request.body));
  if(!pin)return reply.code(404).send({code:'NOT_FOUND'});
  const auth=withNextPublicationSession(db=>authenticate(db,request),ownerId,sessionId);
  let db:PoolClient|undefined;
  try{
   db=await pool.connect();await auth(db);db.release();db=undefined;
   return reply.send(await executeRecognitionHttpRequest(pool,ownerId,pin,p,wrappingKey,auth,runtime));
  }catch(error){
   if(error instanceof HttpError)return reply.code(error.status).send({code:error.code});
   return reply.code(409).send({code:'NATIVE_DIAGNOSTIC_UNAVAILABLE'});
  }finally{db?.release();}
 });
}
