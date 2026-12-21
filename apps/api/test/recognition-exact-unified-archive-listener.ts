/** Local test composition prospect, never imported from main/server. The
 * existing S-C pilot belongs to a different authority and cannot activate it. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {isDeepStrictEqual as same} from 'node:util';
import Fastify,{type FastifyReply,type FastifyRequest} from 'fastify';
import type {Pool,PoolClient} from 'pg';
import {globalSnapshot} from '../../../packages/analyzer/src/task-context.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {analyzerCycle} from '../src/analyzer.ts';
import {hasCustomerAnalyzerEntitlement} from '../src/analyzer-access.ts';
import {createTestAssistantProvider,type AssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {recognitionHasNoCommercialRows} from '../src/analyzer-recognition-commercial-guard.ts';
import {recognitionContract} from '../src/analyzer-recognition-dispatch.ts';
import {createRecognitionHttpTestRuntime,executeRecognitionHttpRequest} from '../src/analyzer-recognition-engine.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {issueExactUnifiedStatePermit,readExactUnifiedState,readExactUnifiedStateEnrollment,readExactUnifiedStateForEnrolledCase,retireExactUnifiedStatePermit}
 from '../src/analyzer-recognition-exact-unified-state.ts';
import {readRecognitionCalendarSnapshots,recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {matchesRecognitionLocalPool} from '../src/analyzer-recognition-local-policy.ts';
import {selectRecognitionPrivateComparisonRoute} from '../src/analyzer-recognition-private-comparison-route.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,nextStoreVersion,recognitionCheckpointVersion,recognitionProtectedCategoryComparisonView,
 recognitionProtectedCategoryHistoryView,recognitionUnifiedProtectedComparisonProfile,
 type Expected} from '../src/analyzer-recognition-read-contract.ts';
import {validUnifiedRecognitionOrdinaryExpected,validUnifiedRecognitionProtectedFreshTopicExpected}
 from '../src/analyzer-recognition-protected-ledger-view.ts';
import {preparePublishedRecognitionQuestion} from '../src/analyzer-recognition-source-admission.ts';
import {inspectSyntheticCandidateArtifact} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {isOperatorStatementArchive,readOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {requireCurrentOwnedPublicationSession,withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {current,makeAuth} from '../src/auth.ts';
import {envelope} from '../src/crypto.ts';
import {lockExistingFinanceWorkspace} from '../src/finance.ts';
import type {Config} from '../src/types.ts';
import {yandexCatalogWithNameEvidence} from '../src/yandex-runtime.ts';
import {exactBudgetedScopedFixtureRequest,type BudgetedScopedFixtureRequest} from './recognition-budgeted-scoped-compound-http-fixture.ts';

const local='127.0.0.1';
const taskPath='/finance/analyzer-task',statePath='/finance/analyzer-state';
export const exactUnifiedArchivePilotPath='/__test/cashneuro/exact-archive-pilot';
const pilotClient=exactUnifiedArchivePilotPath+'/client.js',pilotRun=exactUnifiedArchivePilotPath+'/run',pilotState=exactUnifiedArchivePilotPath+'/state';
const nil=recognitionDigest(null),projectId='test/statement-source-archive-http';
const actor=/^synthetic-source-archive-[a-f0-9]{16}$/u;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const sha=/^[a-f0-9]{64}$/u;
const deny=()=>new TypeError('EXACT_UNIFIED_ARCHIVE_LISTENER_DENIED');
const held=Object.freeze({code:'EXACT_UNIFIED_ARCHIVE_UNAVAILABLE'});
type Body=BudgetedScopedFixtureRequest;
type Mode='native'|typeof recognitionProtectedCategoryComparisonView|typeof recognitionProtectedCategoryHistoryView;
type Task=Readonly<{body:Body;mode:Mode}>;
type Scope=NonNullable<ReturnType<typeof readExactUnifiedStateEnrollment>>['scope'];
const inert=new WeakMap<AssistantProvider,string>(),active=new WeakSet<AssistantProvider>();
const closed=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&
 Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});

/** Not a source issuer. An independent synthetic archive owner must attach
 * an already authorized scoped SQL archive to this exact inert identity. */
export function createExactUnifiedArchiveInertProvider(pool:Pool,ownerId:string){
 if(typeof ownerId!=='string'||ownerId.length!==41||!actor.test(ownerId)||
    pool.options.host!==local||pool.options.connectionString!==undefined||pool.options.user!=='finance_api'||
    !matchesRecognitionLocalPool(pool)||!/^finance_security_test_[a-f0-9]{16}$/u.test(pool.options.database??''))throw deny();
 const provider=createTestAssistantProvider(pool,async()=>{throw deny();},{projectId,
  projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'},
  Object.freeze([ownerId+'@example.test']),undefined,'disabled');
 inert.set(provider,ownerId);
 return provider;
}

export function readExactUnifiedArchiveTasks(input:unknown,scope:Scope):readonly Task[]|null{
 if(!Array.isArray(input)||input.length<1||input.length>8)return null;
 const ids=new Set<string>(),tasks:Task[]=[];
 for(const x of input){
  if(!closed(x,['body','mode'])||!exactBudgetedScopedFixtureRequest(x.body)||
    (x.mode!=='native'&&x.mode!==recognitionProtectedCategoryComparisonView&&x.mode!==recognitionProtectedCategoryHistoryView))return null;
  const b=x.body;
  if(ids.has(b.id)||b.chatId!==scope.chatId||b.chatEpoch!==scope.chatEpoch||b.generation!==scope.generation||b.globalRevision!==scope.globalRevision)return null;
  ids.add(b.id);tasks.push(Object.freeze({body:Object.freeze({...b}),mode:x.mode}));
 }
 return tasks.some(t=>t.body.id===scope.requestId&&t.body.text===scope.checkedOriginal)?Object.freeze(tasks):null;
}

function priorMatches(row:any,t:Task){
 const route=row?.request?.recognition,expected=row?.expected;
 if(row?.state!=='completed'||row.request?.version!==nextStoreVersion||!same(row.request.body,t.body)||
    !closed(route,['protocol','submitted','publication','certificate'])||typeof route.submitted!=='string'||!sha.test(route.submitted)||
    route.protocol!==recognitionContract.transportVersion||route.publication!==recognitionCheckpointVersion||route.certificate!==nil||!expected)return false;
 return t.mode==='native'
  ?!Object.hasOwn(expected,'protectedLedgerView')&&!Object.hasOwn(expected,'protectedComparisonProfile')&&
    (validUnifiedRecognitionOrdinaryExpected(expected)||validUnifiedRecognitionProtectedFreshTopicExpected(expected))
  :expected.protectedLedgerView===t.mode&&expected.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile;
}

/** Only two physical local routes with neither a stock server nor model.
 * The detached state response is deliberately not a stock transcript. */
export function launchExactUnifiedArchiveDiagnostic(config:Config,provider:AssistantProvider,rawEnrollment:unknown,
 rawTasks:unknown,anchorFiles:readonly string[],expectedEntrySha256:string){
 return launchExactUnifiedArchiveListener(false,config,provider,rawEnrollment,rawTasks,anchorFiles,expectedEntrySha256);
}

/** Separate one-origin HTML rehearsal. Unlike the TCP diagnostic API, its
 * browser receives no request ID, question, scope, source or journal data. */
export function launchExactUnifiedArchivePilot(config:Config,provider:AssistantProvider,rawEnrollment:unknown,
 rawTasks:unknown,anchorFiles:readonly string[],expectedEntrySha256:string){
 return launchExactUnifiedArchiveListener(true,config,provider,rawEnrollment,rawTasks,anchorFiles,expectedEntrySha256);
}

async function launchExactUnifiedArchiveListener(pilot:boolean,config:Config,provider:AssistantProvider,rawEnrollment:unknown,
 rawTasks:unknown,anchorFiles:readonly string[],expectedEntrySha256:string){
 const e=readExactUnifiedStateEnrollment(config,rawEnrollment);
 if(!e||pilot&&config.baseURL!==config.origin||!sha.test(expectedEntrySha256)||inert.get(provider)!==e.scope.ownerId||provider.pool!==config.pool||active.has(provider)||
    !Array.isArray(anchorFiles)||!anchorFiles.length||anchorFiles.length>20||
    anchorFiles.some(id=>typeof id!=='string'||id.length!==36||!uuid.test(id))||new Set(anchorFiles).size!==anchorFiles.length)throw deny();
 const files=Object.freeze([...anchorFiles]),p=e.scope,tasks=readExactUnifiedArchiveTasks(rawTasks,p);
 const scope={ownerId:p.ownerId,chatId:p.chatId,chatEpoch:p.chatEpoch,generation:p.generation};
 const archive=recognitionCalendarTrust(provider);
 if(!tasks||!isOperatorStatementArchive(archive))throw deny();
 const key=Buffer.from(config.wrappingKey),snapshot=Object.freeze({...config,wrappingKey:key});
 const {pool,origin,baseURL}=snapshot,{name:database,port:databasePort}=e.database,seal=envelope(key),port=Number(new URL(baseURL).port);
 let ends=false;
 const live=()=>!ends&&Date.now()<e.validUntilMs&&isOperatorStatementArchive(archive)&&recognitionCalendarTrust(provider)===archive&&
  pool.options.host===local&&pool.options.port===databasePort&&pool.options.user==='finance_api'&&
  pool.options.connectionString===undefined&&matchesRecognitionLocalPool(pool,database);
 const verifyArtifact=async()=>live()&&same(await inspectSyntheticCandidateArtifact(),e.artifact)&&
  createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex')===expectedEntrySha256;
 async function within<T>(action:(db:PoolClient)=>Promise<T>){
  if(!live())throw deny();
  const db=await pool.connect();let destroy=false;
  try{
   await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
   await db.query("SELECT set_config('app.user_id',$1,true),set_config('lock_timeout','4s',true),set_config('statement_timeout','8s',true)",[p.ownerId]);
   const value=await action(db);await db.query('COMMIT');return value;
  }catch(error){try{await db.query('ROLLBACK');}catch{destroy=true;}throw error;}
  finally{db.release(destroy);}
 }
 const physical=async(db:PoolClient)=>((await db.query(`SELECT current_database()=$1 AND inet_server_port()=$2
  AND current_user='finance_api' AND session_user='finance_api' AND NOT r.rolsuper AND NOT r.rolbypassrls
  AND host(inet_server_addr())='127.0.0.1' AND host(inet_client_addr())='127.0.0.1'
  AND current_setting('listen_addresses')='127.0.0.1' AND current_setting('server_version_num') ~ '^18[0-9]{4}$'
  AND NOT EXISTS(SELECT 1 FROM pg_namespace n LEFT JOIN pg_class c ON c.relnamespace=n.oid
   WHERE n.nspname IN ('identity','control','access','commerce','finance','protected_keys') AND (n.nspowner=r.oid OR c.relowner=r.oid))
  AND (SELECT count(*)=5 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity)
   FROM pg_namespace n JOIN pg_class c ON c.relnamespace=n.oid WHERE n.nspname='finance'
    AND c.relname IN ('workspace','account','transaction','source_observation','analyzer_chat')) AS ok
  FROM pg_roles r WHERE r.rolname=current_user`,[database,databasePort])).rows[0]?.ok===true);
 const chatLock=(db:PoolClient)=>db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['analyzer-chat:'+p.ownerId+':'+p.chatId]);
 async function existing(db:PoolClient,id:string){
  return (await db.query('SELECT state,request,expected FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 FOR SHARE',[p.ownerId,id])).rows[0];
 }
 async function currentScope(db:PoolClient){
  if(!live()||!await physical(db))throw deny();
  const workspace=await lockExistingFinanceWorkspace(db,p.ownerId);
  if(workspace?.generation!==p.generation||workspace.revision!==p.dataRevision||
    !await hasCustomerAnalyzerEntitlement(db,p.ownerId,database))throw deny();
  const row=(await db.query(`SELECT c.erasure_revision::text AS erasure,s.epoch::text AS access,x.timezone,g.snapshot,g.invalidated,
    g.revision AS revision,a.conversation,clock_timestamp() AS "now"
    FROM finance.analyzer_chat c JOIN identity.security_state s USING(user_id)
    JOIN finance.assistant_profile x USING(user_id) JOIN finance.analyzer_globals g USING(user_id)
    LEFT JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(c.user_id,c.id,c.epoch,g.generation)
    JOIN finance.workspace w ON (w.user_id,w.generation)=(c.user_id,g.generation)
    WHERE c.user_id=$1 AND c.id=$2 AND c.epoch=$3 AND g.generation=$4 AND s.status='active'
     AND w.marketplace_catalog_initialized AND w.bank_events_repaired AND w.classifier_dictionary_initialized
     FOR SHARE OF c,s,x,g`,
   [p.ownerId,p.chatId,p.chatEpoch,p.generation])).rows[0];
  if(!row||row.erasure!==p.erasureRevision||row.access!==p.accessRevision||row.invalidated!==false||Number(row.revision)!==p.globalRevision||
     typeof row.timezone!=='string'||!row.timezone||!(row.now instanceof Date)||
     row.conversation!==null&&!isRecognitionCheckpoint(row.conversation))throw deny();
  return row;
 }
 async function authenticate(db:PoolClient,request:FastifyRequest){
  if(!live())throw deny();
  const s=await current(makeAuth(snapshot,db,seal),request);
  return !!s?.user.emailVerified&&s.user.id===p.ownerId&&s.user.email===p.ownerId+'@example.test'&&s.session.id===p.sessionId;
 }
 const runtime=createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeUnifiedLedgerComparisonViews:true});
 const app=Fastify({logger:false,trustProxy:false,bodyLimit:8192,...(pilot?{exposeHeadRoutes:false}:{})});
 let statePermit:Awaited<ReturnType<typeof issueExactUnifiedStatePermit>>=null;
 let expiry:ReturnType<typeof setTimeout>|undefined,closing:Promise<void>|undefined;
 function close(){
  if(closing)return closing;
  ends=true;if(expiry)clearTimeout(expiry);active.delete(provider);
  if(statePermit)retireExactUnifiedStatePermit(statePermit);
  return closing=(async()=>{try{await app.close();}finally{key.fill(0);}})();
 }
 function physicallyBound(request:FastifyRequest,path:string){
  const a=app.server.address(),s=request.raw.socket;
  return live()&&!!a&&typeof a!=='string'&&a.address===local&&a.port===port&&s.localAddress===local&&s.remoteAddress===local&&
   s.localPort===port&&request.raw.url===path&&request.headers.host===local+':'+port;
 }
 function incoming(request:FastifyRequest,path:string){
  return physicallyBound(request,path)&&request.headers.origin===origin&&request.headers['content-type']?.split(';')[0]==='application/json';
 }
 async function runPinnedTask(request:FastifyRequest,task:Task){
   const body=task.body;
   try{
    const phase=await within(async db=>{
     if(!await authenticate(db,request))return 'auth' as const;
     await chatLock(db);
     const row=await currentScope(db),old=await existing(db,body.id);
     if(!await recognitionHasNoCommercialRows(db,p.ownerId,body.id))throw deny();
     if(old){if(!priorMatches(old,task))throw deny();return 'replay' as const;}
     const cycle=await analyzerCycle(db,p.ownerId),global=globalSnapshot(row.snapshot);
     if(!cycle||global.revision!==p.globalRevision||!same(global,row.snapshot)||await preparePublishedRecognitionQuestion(body.text)!==body.text)
      throw deny();
     const expected:Expected={checkpointHead:row.conversation?.head??null,checkpointMac:row.conversation?.mac??null,recognitionScopeVersion:1,
      globalRevision:p.globalRevision,dataRevision:p.dataRevision,accessRevision:p.accessRevision,erasureRevision:p.erasureRevision,timezone:row.timezone};
     const reader=recognitionPublicationReader(scope,key),basis=reader.recognitionBasis({expected,request:{recognition:{certificate:nil}},
      input:{now:row.now.toISOString(),global},anchorExact:cycle.anchorExact,periodExact:cycle.startExact},true);
     const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
     const issued=issueRecognitionCatalogSource({requestId:body.id,sourceDigest:recognitionDigest(body.text),basisDigest:recognitionDigest(basis)},
      body.text,await yandexCatalogWithNameEvidence(db,p.ownerId),budget);
     if(issued.status!=='issued')throw deny();
     try{
      const selected=selectRecognitionPrivateComparisonRoute(issued.source,basis,budget);
      if(!(task.mode==='native'?selected.status==='ordinary':selected.status==='protected'&&selected.view===task.mode))throw deny();
      await requireCurrentOwnedPublicationSession(db,{ownerId:p.ownerId,sessionId:p.sessionId});
      return 'new' as const;
     }finally{retireRecognitionExtractionSource(issued.source);}
    });
    if(phase==='auth')return {status:401,body:held} as const;
    const authorize=withNextPublicationSession(async db=>{
     if(!await authenticate(db,request))throw deny();
     await currentScope(db);
     if(!await recognitionHasNoCommercialRows(db,p.ownerId,body.id)||
        phase==='replay'&&!priorMatches(await existing(db,body.id),task))throw deny();
    },p.ownerId,p.sessionId);
    const result=await executeRecognitionHttpRequest(pool,p.ownerId,task.body,provider,key,authorize,runtime);
    if(!live()||result.result.understandingCalls!==0||result.answer.mode!=='deterministic'||
       (task.mode==='native'?result.result.status!=='ok'||!result.result.planDigest:result.result.status!=='planless'||result.result.planDigest!==null))
     return {status:409,body:held} as const;
    return {status:200,body:result} as const;
   }catch{return {status:409,body:held} as const;}
 }
 function securedPilotReply(reply:FastifyReply){
  return reply.header('cache-control','no-store').header('referrer-policy','no-referrer')
   .header('x-content-type-options','nosniff').header('x-frame-options','DENY')
   .header('cross-origin-resource-policy','same-origin')
   .header('content-security-policy',"default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
 }
 async function pilotAssetRequest(request:FastifyRequest,path:string){
  const site=request.headers['sec-fetch-site'];
  return physicallyBound(request,path)&&(request.headers.origin===undefined||request.headers.origin===origin)&&
   (site==='none'||site==='same-origin'||site===undefined)&&await within(async db=>{
    if(!await authenticate(db,request))return false;
    await chatLock(db);await currentScope(db);
    await requireCurrentOwnedPublicationSession(db,{ownerId:p.ownerId,sessionId:p.sessionId});
    return live();
   }).catch(()=>false);
 }
 try{
  active.add(provider);
  if(!await verifyArtifact())throw deny();
  await within(async db=>{
   await chatLock(db);
   const row=await currentScope(db);
   await requireCurrentOwnedPublicationSession(db,{ownerId:p.ownerId,sessionId:p.sessionId});
   const known=await readRecognitionCalendarSnapshots(db,p,files),proven=await readOperatorStatementArchive(archive,db,p.ownerId,p.generation,files);
   if(files.some(id=>{
    const snapshot=known.get(id),cert=proven.get(id);
    return !snapshot||!cert?.verify({...snapshot,queryBasis:'operation',queryZone:row.timezone,queryAsOf:row.now.toISOString()});
   }))throw deny();
  });
  statePermit=await issueExactUnifiedStatePermit(snapshot,runtime,provider,e);
  if(!statePermit||!await verifyArtifact())throw deny();
  if(pilot){
   const selected=tasks.find(t=>t.body.id===p.requestId&&t.body.text===p.checkedOriginal);
   const [html,script]=await Promise.all([
    readFile(new URL('./recognition-exact-unified-archive-browser.html',import.meta.url)),
    readFile(new URL('./recognition-exact-unified-archive-browser.mjs',import.meta.url)),
   ]);
   if(!selected||!html.length||html.length>32_768||!script.length||script.length>65_536||!await verifyArtifact())throw deny();
   app.setNotFoundHandler((_request,reply)=>securedPilotReply(reply).code(404).send(held));
   app.setErrorHandler((_error,_request,reply)=>securedPilotReply(reply).code(400).send(held));
   app.get(exactUnifiedArchivePilotPath,async(request,reply)=>{
    securedPilotReply(reply);
    if(!await pilotAssetRequest(request,exactUnifiedArchivePilotPath))return reply.code(401).send(held);
    return reply.type('text/html; charset=utf-8').send(html);
   });
   app.get(pilotClient,async(request,reply)=>{
    securedPilotReply(reply);
    if(!await pilotAssetRequest(request,pilotClient))return reply.code(401).send(held);
    return reply.type('text/javascript; charset=utf-8').send(script);
   });
   app.post(pilotRun,async(request,reply)=>{
    securedPilotReply(reply);
    if(!incoming(request,pilotRun)||!closed(request.body,[]))return reply.code(404).send(held);
    const result=await runPinnedTask(request,selected);
    return reply.code(result.status).send(result.status===200?{status:'completed'}:held);
   });
   app.post(pilotState,async(request,reply)=>{
    securedPilotReply(reply);
    if(!incoming(request,pilotState)||!statePermit||!closed(request.body,[]))return reply.code(404).send(held);
    const value=await readExactUnifiedStateForEnrolledCase(statePermit,request);
    return reply.code(value.status==='current_verified'?200:409).send(value);
   });
  }else{
   app.post(statePath,async(request,reply)=>{
    reply.header('cache-control','no-store');
    if(!incoming(request,statePath)||!statePermit)return reply.code(404).send(held);
    const value=await readExactUnifiedState(statePermit,request);
    return reply.code(value.status==='current_verified'?200:409).send(value);
   });
   app.post(taskPath,async(request,reply)=>{
    reply.header('cache-control','no-store');
    const body=request.body;
    if(!incoming(request,taskPath)||!exactBudgetedScopedFixtureRequest(body))return reply.code(404).send(held);
    const task=tasks.find(t=>same(t.body,body));
    if(!task)return reply.code(404).send(held);
    const result=await runPinnedTask(request,task);
    return reply.code(result.status).send(result.body);
   });
  }
  const address=await app.listen({host:local,port}),a=app.server.address();
  if(!live()||address!==baseURL||!a||typeof a==='string'||a.address!==local||a.family!=='IPv4'||a.port!==port)throw deny();
  expiry=setTimeout(()=>{void close().catch(()=>{});},Math.max(0,e.validUntilMs-Date.now()));expiry.unref();
  return Object.freeze({address,close});
 }catch{await close().catch(()=>{});throw deny();}
}
