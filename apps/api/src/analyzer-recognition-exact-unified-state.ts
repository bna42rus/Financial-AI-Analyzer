/** Detached local diagnostic only: one pre-enrolled active C10 head, no stock
 * routes, executor, model transport, archive enrollment, or legacy readback. */
import {isDeepStrictEqual as same} from 'node:util';
import {Client,Pool} from 'pg';
import type {FastifyRequest} from 'fastify';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {analyzerCycle} from './analyzer.ts';
import {hasCustomerAnalyzerEntitlement} from './analyzer-access.ts';
import {isAssistantProvider,type AssistantProvider} from './analyzer-assistant-provider.ts';
import {requireCurrentOwnedPublicationSession} from './analyzer-next-session-latch.ts';
import {recognitionHasNoCommercialRows} from './analyzer-recognition-commercial-guard.ts';
import {recognitionContract} from './analyzer-recognition-dispatch.ts';
import {isUnifiedRecognitionLedgerComparisonRuntime,type RecognitionHttpTestRuntime} from './analyzer-recognition-engine.ts';
import {recognitionCalendarTrust} from './analyzer-recognition-ledger-window.ts';
import {matchesRecognitionLocalPool} from './analyzer-recognition-local-policy.ts';
import {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,isUnifiedRecognitionProtectedComparisonView,nextStoreVersion,pgRevision,recognitionCheckpointVersion,
 recognitionProtectedComparisonFreshTopic,recognitionProtectedExpenseEntityComparisonView} from './analyzer-recognition-read-contract.ts';
import {preparePublishedRecognitionQuestion} from './analyzer-recognition-source-admission.ts';
import {inspectSyntheticCandidateArtifact} from './analyzer-recognition-synthetic-candidate-policy.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {isOperatorStatementArchive,type OperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import {current,makeAuth} from './auth.ts';
import {envelope} from './crypto.ts';
import {lockExistingFinanceWorkspace} from './finance.ts';
import type {Config} from './types.ts';

export const exactUnifiedStatePermitVersion='cashneuro-exact-local-unified-state/1';
export type ExactUnifiedStatePermit=Readonly<{version:typeof exactUnifiedStatePermitVersion}>;
const held=Object.freeze({status:'unavailable' as const,text:'Сохранённый расчёт недоступен.'});
const local='127.0.0.1';
const maxLifetime=60*60*1000;
const nilCertificate=recognitionDigest(null);
const noStatementDependency=recognitionDigest([]);
const uuid=(x:unknown):x is string=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(x);
const hex=(x:unknown,n:number):x is string=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/u.test(x);
const fields=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&
 Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
function port(x:unknown):x is number{return typeof x==='number'&&Number.isInteger(x)&&x>=1024&&x<=65535;}
function loopbackOrigin(x:unknown):x is string{
 if(typeof x!=='string')return false;
 try{const u=new URL(x);return u.protocol==='http:'&&u.hostname===local&&u.origin===x&&port(Number(u.port));}catch{return false;}
}
const configKeys=['profile','environment','pool','baseURL','origin','authSecret','wrappingKey'] as const;
function closedConfig(x:unknown):x is Config{
 return fields(x,configKeys)&&x.profile==='finance'&&x.environment==='test'&&x.pool instanceof Pool&&loopbackOrigin(x.baseURL)&&
  loopbackOrigin(x.origin)&&typeof x.authSecret==='string'&&x.authSecret.length>=32&&x.authSecret.length<=256&&
  Buffer.isBuffer(x.wrappingKey)&&x.wrappingKey.byteLength===32;
}
function closedPool(pool:Pool,name:string,portNumber:number){
 const o=pool.options;
 return o.host===local&&o.port===portNumber&&o.database===name&&o.user==='finance_api'&&
  o.connectionString===undefined&&o.stream===undefined&&o.Client===undefined&&matchesRecognitionLocalPool(pool,name);
}
const scopeKeys=['ownerId','sessionId','chatId','chatEpoch','generation','requestId','checkedOriginal','dataRevision',
 'accessRevision','erasureRevision','globalRevision','statementDependencyDigest'] as const;
const tupleKeys=['version','artifact','database','scope','permitId','validUntilMs'] as const;
/** Closed operator input (not HTTP). Shape is neither ownership nor a certificate. */
export function readExactUnifiedStateEnrollment(config:unknown,input:unknown,now=Date.now()){
 if(!closedConfig(config)||!fields(input,tupleKeys)||input.version!==exactUnifiedStatePermitVersion||
  !fields(input.artifact,['revision','tree','sourceSha256'])||
  !hex(input.artifact.revision,40)||!hex(input.artifact.tree,40)||!hex(input.artifact.sourceSha256,64)||
  !fields(input.database,['name','port'])||typeof input.database.name!=='string'||input.database.name.length!==38||
  !/^finance_security_test_[a-f0-9]{16}$/u.test(input.database.name)||!port(input.database.port)||
  !closedPool(config.pool,input.database.name,input.database.port)||!fields(input.scope,scopeKeys)||
  !uuid(input.permitId)||typeof input.validUntilMs!=='number'||!Number.isSafeInteger(input.validUntilMs)||
  !Number.isSafeInteger(now)||input.validUntilMs<=now||input.validUntilMs>now+maxLifetime)return null;
 const s=input.scope;
 if(typeof s.ownerId!=='string'||s.ownerId.length!==41||!/^synthetic-source-archive-[a-f0-9]{16}$/u.test(s.ownerId)||
  typeof s.sessionId!=='string'||s.sessionId.length<16||s.sessionId.length>128||/[^a-zA-Z0-9_-]/u.test(s.sessionId)||
  !uuid(s.chatId)||!uuid(s.chatEpoch)||!uuid(s.generation)||!uuid(s.requestId)||
  typeof s.checkedOriginal!=='string'||!s.checkedOriginal.trim()||Buffer.byteLength(s.checkedOriginal)>8192||
  !pgRevision(s.dataRevision)||!pgRevision(s.accessRevision)||!pgRevision(s.erasureRevision)||
  typeof s.globalRevision!=='number'||!Number.isSafeInteger(s.globalRevision)||s.globalRevision<0||
  !hex(s.statementDependencyDigest,64)||s.statementDependencyDigest===noStatementDependency)return null;
 return Object.freeze({version:exactUnifiedStatePermitVersion,artifact:Object.freeze({revision:input.artifact.revision,tree:input.artifact.tree,sourceSha256:input.artifact.sourceSha256}),
  database:Object.freeze({name:input.database.name,port:input.database.port}),permitId:input.permitId,validUntilMs:input.validUntilMs,
  scope:Object.freeze({ownerId:s.ownerId,sessionId:s.sessionId,chatId:s.chatId,chatEpoch:s.chatEpoch,generation:s.generation,
   requestId:s.requestId,checkedOriginal:s.checkedOriginal,dataRevision:s.dataRevision,accessRevision:s.accessRevision,
   erasureRevision:s.erasureRevision,globalRevision:s.globalRevision,statementDependencyDigest:s.statementDependencyDigest})});
}
type Enrollment=NonNullable<ReturnType<typeof readExactUnifiedStateEnrollment>>;
type Issued=Readonly<{config:Config;runtime:RecognitionHttpTestRuntime;provider:AssistantProvider;archive:OperatorStatementArchive;
 enrollment:Enrollment;sourceDigest:string}>;
const issued=new WeakMap<ExactUnifiedStatePermit,Issued>();
const spent=new Map<string,number>();

/** This issues only a private diagnostic reader. It cannot authorize launching
 * an API, installing a statement source, or making any financial/model call.
 * The actual physical DB, owner and receipt are interrogated only at read. */
export async function issueExactUnifiedStatePermit(config:Config,runtime:RecognitionHttpTestRuntime,provider:AssistantProvider,raw:unknown):
 Promise<ExactUnifiedStatePermit|null>{
 const e=readExactUnifiedStateEnrollment(config,raw);
 if(!e||!isUnifiedRecognitionLedgerComparisonRuntime(runtime)||runtime.certificate!==null||
  !isAssistantProvider(provider)||provider.pool!==config.pool||provider.environment!=='test'||
  provider.policy.projectId!=='test/statement-source-archive-http'||!provider.allowed(e.scope.ownerId+'@example.test'))return null;
 const archive=recognitionCalendarTrust(provider);
 if(!isOperatorStatementArchive(archive))return null;
 const now=Date.now();
 for(const [id,expires] of spent)if(expires<=now)spent.delete(id);
 if(spent.size>=64||spent.has(e.permitId))return null;
 spent.set(e.permitId,e.validUntilMs);
 const snapshot=Object.freeze({...config,wrappingKey:Buffer.from(config.wrappingKey)});
 try{
  if(await preparePublishedRecognitionQuestion(e.scope.checkedOriginal)!==e.scope.checkedOriginal||
   !same(await inspectSyntheticCandidateArtifact(),e.artifact)||Date.now()>=e.validUntilMs||
   recognitionCalendarTrust(provider)!==archive||!isOperatorStatementArchive(archive))return null;
 }catch{return null;}
 const permit=Object.freeze({version:exactUnifiedStatePermitVersion} as const);
 issued.set(permit,Object.freeze({config:snapshot,runtime,provider,archive,enrollment:e,sourceDigest:recognitionDigest(e.scope.checkedOriginal)}));
 return permit;
}
export function retireExactUnifiedStatePermit(permit:ExactUnifiedStatePermit):void{issued.delete(permit);}
function live(permit:ExactUnifiedStatePermit,s:Issued){
 return issued.get(permit)===s&&Date.now()<s.enrollment.validUntilMs&&isUnifiedRecognitionLedgerComparisonRuntime(s.runtime)&&
  closedPool(s.config.pool,s.enrollment.database.name,s.enrollment.database.port)&&
  recognitionCalendarTrust(s.provider)===s.archive&&isOperatorStatementArchive(s.archive);
}
export function readExactUnifiedStateChatInput(body:unknown){
 return fields(body,['chatId'])&&uuid(body.chatId)?body.chatId:null;
}
// The detached endpoint returns only the native renderer's human text.
// An unexpected reference is never clipped/reprinted as a partial answer.
export function isExactUnifiedStateDisplayText(text:unknown):text is string{
 return typeof text==='string'&&!!text.trim()&&Buffer.byteLength(text)<=32_768&&
  !/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-f0-9]{64}/iu.test(text);
}

const exactEnrolledStatePath='/__test/cashneuro/exact-archive-pilot/state';
export function readExactUnifiedStateCaseInput(path:unknown,body:unknown) {
 return path===exactEnrolledStatePath&&fields(body,[]);
}
export function readExactUnifiedState(permit:ExactUnifiedStatePermit,request:FastifyRequest){
 return readExactUnifiedStateLocked(permit,request,false);
}
/** The selected synthetic case is already in the nominal permit. Unlike
 * the older detached path, a browser has no case, chat or ID parameter. */
export function readExactUnifiedStateForEnrolledCase(permit:ExactUnifiedStatePermit,request: FastifyRequest) {
 return readExactUnifiedStateLocked(permit,request,true);
}
async function readExactUnifiedStateLocked(permit:ExactUnifiedStatePermit,request:FastifyRequest,enrolledCaseOnly:boolean){
 const s=issued.get(permit);
 if(!s||!live(permit,s))return held;
 const {config,archive,enrollment:e,sourceDigest}=s,p=e.scope;
 const socket=request.raw.socket;
 if(request.method!=='POST'||socket.localAddress!==local||socket.remoteAddress!==local||
  request.headers.host!==new URL(config.baseURL).host||socket.localPort!==Number(new URL(config.baseURL).port)||request.headers.origin!==config.origin||
  request.headers['content-type']?.split(';')[0]!=='application/json'||
  (enrolledCaseOnly?!readExactUnifiedStateCaseInput(request.raw.url,request.body):readExactUnifiedStateChatInput(request.body)!==p.chatId))return held;
 const deadline=performance.now()+8000;
 const budget=recognitionWorkBudget(deadline,()=>performance.now());
 try{
  const db=await config.pool.connect();let destroy=false;
  try{
   if(!(db instanceof Client)||!live(permit,s))return held;
   await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
   const scope=s;
   const result=await (async()=>{
    await db.query("SELECT set_config('app.user_id',$1,true),set_config('lock_timeout','4s',true),set_config('statement_timeout','8s',true)",[p.ownerId]);
    const physical=(await db.query<{ok:boolean}>(`SELECT current_database()=$1 AND inet_server_port()=$2
     AND current_user='finance_api' AND session_user='finance_api' AND NOT r.rolsuper AND NOT r.rolbypassrls
     AND host(inet_client_addr())='127.0.0.1' AND host(inet_server_addr())='127.0.0.1'
     AND current_setting('listen_addresses')='127.0.0.1' AND current_setting('server_version_num') ~ '^18[0-9]{4}$'
     AND NOT EXISTS(SELECT 1 FROM pg_namespace n JOIN pg_class c ON c.relnamespace=n.oid
      WHERE n.nspname IN ('identity','control','access','commerce','finance','protected_keys') AND (n.nspowner=r.oid OR c.relowner=r.oid))
     AND (SELECT count(*)=5 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity)
      FROM pg_namespace n JOIN pg_class c ON c.relnamespace=n.oid
      WHERE n.nspname='finance' AND c.relname IN ('workspace','account','transaction','source_observation','analyzer_chat')) AS ok
     FROM pg_roles r WHERE r.rolname=current_user`,[e.database.name,e.database.port])).rows[0];
    if(physical?.ok!==true||!live(permit,s))return held;
    const session=await current(makeAuth(config,db,envelope(config.wrappingKey)),request);
    if(!session?.user.emailVerified||session.user.id!==p.ownerId||session.user.email!==p.ownerId+'@example.test'||
     session.session.id!==p.sessionId)return held;
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['analyzer-chat:'+p.ownerId+':'+p.chatId]);
    const workspace=await lockExistingFinanceWorkspace(db,p.ownerId);
    if(!workspace||workspace.generation!==p.generation||workspace.revision!==p.dataRevision||
     !await hasCustomerAnalyzerEntitlement(db,p.ownerId,e.database.name))return held;
    const row=(await db.query(`SELECT a.conversation,s.epoch::text AS access,c.erasure_revision::text AS erasure,x.timezone,
      t.anchor_at::text AS "anchorExact",t.period_start::text AS "periodExact",t.request->'recognition' AS protocol
      FROM finance.analyzer_chat c JOIN identity.security_state s USING(user_id)
      JOIN finance.assistant_profile x USING(user_id)
      JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch)=(c.user_id,c.id,c.epoch)
      JOIN finance.analyzer_task_request t ON (t.user_id,t.chat_id,t.chat_epoch,t.generation)=(a.user_id,a.chat_id,a.chat_epoch,a.generation)
      WHERE c.user_id=$1 AND c.id=$2 AND c.epoch=$3 AND a.generation=$4 AND t.id=$5 AND t.state='completed'
       AND t.execution_token IS NULL AND t.execution_until IS NULL AND s.status='active' AND t.request->>'version'=$6
       AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel v WHERE (v.user_id,v.request_id)=(t.user_id,t.id))
      FOR SHARE OF c,s,x,a,t`,[p.ownerId,p.chatId,p.chatEpoch,p.generation,p.requestId,nextStoreVersion])).rows[0];
    const head=row?.conversation, protocol=row?.protocol;
    if(!row||row.access!==p.accessRevision||row.erasure!==p.erasureRevision||typeof row.timezone!=='string'||!row.timezone||
     !isRecognitionCheckpoint(head)||head.head!==p.requestId||
     !fields(protocol,['protocol','submitted','publication','certificate'])||!hex(protocol.submitted,64)||
     protocol.protocol!==recognitionContract.transportVersion||protocol.publication!==recognitionCheckpointVersion||
     protocol.certificate!==nilCertificate||!await recognitionHasNoCommercialRows(db,p.ownerId,p.requestId))return held;
    const cycle=await analyzerCycle(db,p.ownerId);
    if(!cycle||cycle.anchorExact!==row.anchorExact||cycle.startExact!==row.periodExact)return held;
    const args={ownerId:p.ownerId,chatId:p.chatId,chatEpoch:p.chatEpoch,generation:p.generation};
    const reader=recognitionPublicationReader(args,config.wrappingKey,archive,undefined,undefined,false,false,false,
     undefined,undefined,false,undefined,false,false,false,true,false,false,false,false,true);
    const v=await reader.readPublicationHead(db,head);
    if(!v||v.recordedSourceDigest!==sourceDigest||v.expected.globalRevision!==p.globalRevision||v.expected.dataRevision!==p.dataRevision||
     v.expected.accessRevision!==p.accessRevision||v.expected.erasureRevision!==p.erasureRevision||v.expected.timezone!==row.timezone||
     v.statementDependencyDigest!==p.statementDependencyDigest||!v.currentLedgerWindowPolicy||!v.currentPeriodComparisonPolicy||
     v.callState||v.stored.reply.result.understandingCalls!==0)return held;
    await reader.guardGlobal(db,v.expected,v.inputGlobal);
    const now={workspace,accessRevision:row.access,erasureRevision:row.erasure,timezone:row.timezone};
    if(isUnifiedRecognitionProtectedComparisonView(v.expected.protectedLedgerView)){
     // D55 account operands intentionally have no approved operator-archive
     // implementation. The native protected read also rejects that shape.
     if(v.expected.protectedLedgerView===recognitionProtectedExpenseEntityComparisonView){
      const o=v.stored.staged.outcomes[0]?.output;
      if(!o||typeof o!=='object'||!('entityComparison' in o)||!(o.entityComparison&&typeof o.entityComparison==='object')||
       !('role' in o.entityComparison)||o.entityComparison.role!=='category')return held;
     }
     const answer=await reader.protectedLedgerViewAnswer(db,head,v,now);
     if(answer.mode!=='deterministic')return held;
     return finish(answer.text);
    }
    // A verified, complete ordinary native head is allowed. A D57 successor
    // must independently re-open its exact current parent and fresh C04 source.
    if(v.stored.reply.result.status!=='ok'||v.stored.reply.answer.mode!=='deterministic'||v.stored.ledgerWindows?.length!==1)return held;
    if(v.expected.protectedComparisonFreshTopic===recognitionProtectedComparisonFreshTopic)
     await reader.recheckUnifiedFreshTopicReplay(db,head,v,now,p.checkedOriginal,budget);
    return finish(v.stored.reply.answer.text);

    async function finish(text:string){
     if(!isExactUnifiedStateDisplayText(text)||!live(permit,scope))return held;
     await requireCurrentOwnedPublicationSession(db,{ownerId:p.ownerId,sessionId:p.sessionId},deadline);
     return live(permit,scope)?Object.freeze({status:'current_verified' as const,text}):held;
    }
   })();
   await db.query('COMMIT');
   return live(permit,s)?result:held;
  }catch{try{await db.query('ROLLBACK');}catch{destroy=true;}return held;}
  finally{db.release(destroy);}
 }catch{return held;}
}
