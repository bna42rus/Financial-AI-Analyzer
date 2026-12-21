/** D59: test-only one URI, two independent existing authorities. Nothing in
 * the ordinary product boot imports this file. Preflight can deny or nominate
 * a route, never finance execution, authentication or disclosure itself. */
import {isDeepStrictEqual as same} from 'node:util';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {PoolClient} from 'pg';
import {globalSnapshot} from '../../../packages/analyzer/src/task-context.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import {CostError} from '../../../packages/analyzer/src/cost.ts';
import {analyzerCycle} from '../src/analyzer.ts';
import {analyzerAccess} from '../src/analyzer-access.ts';
import {current,makeAuth} from '../src/auth.ts';
import {envelope} from '../src/crypto.ts';
import {lockExistingFinanceWorkspace} from '../src/finance.ts';
import {nextPublicationSessionGuard,withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {nextStoreVersion,runSyntheticBudgetedScopedCompoundPublication} from '../src/analyzer-next-store.ts';
import {recognitionHasNoCommercialRows} from '../src/analyzer-recognition-commercial-guard.ts';
import {recognitionContract} from '../src/analyzer-recognition-dispatch.ts';
import {executeRecognitionHttpRequest} from '../src/analyzer-recognition-engine.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,pgRevision,recognitionCheckpointVersion,type Expected} from '../src/analyzer-recognition-read-contract.ts';
import {readSyntheticBudgetedScopedCompoundPublicationForExactSource} from '../src/analyzer-recognition-scoped-compound-cold-read.ts';
import {createRecognitionNativeScopedDurableGrant} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import {preparePublishedRecognitionQuestion} from '../src/analyzer-recognition-source-admission.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {HttpError,type Config} from '../src/types.ts';
import {yandexCatalogWithNameEvidence} from '../src/yandex-runtime.ts';
import {attestBudgetedScopedFixtureScope,exactBudgetedScopedFixtureRequest,
 type BudgetedScopedFixtureRequest,type BudgetedScopedFixtureScope} from './recognition-budgeted-scoped-compound-http-fixture.ts';
import {probeRecognitionLocalJointAdmission} from './recognition-local-joint-admission.ts';

export const budgetedUnifiedPrivatePath='/__test/cashneuro/budgeted-analyzer';
type Request=BudgetedScopedFixtureRequest;
type Script=Readonly<{reply:string}|{deliveryUnknown:true}|{replayOnly:true}>;
type Denial='AI_USER_COST_EXHAUSTED'|'AI_COST_RECONCILIATION_REQUIRED';
type Entry=Readonly<{request:Request;script?:Script;observeDispatch?:(count:number,publicWire:string)=>void|Promise<void>;
 observeDenial?:(code:Denial)=>void}>;
type Slot={request:Request;script?:Script;observeDispatch?:Entry['observeDispatch'];observeDenial?:Entry['observeDenial'];attempted:boolean};
const nilCertificate=recognitionDigest(null);
const denied=()=>new HttpError(409,'UNIFIED_FIXTURE_ROUTE_DENIED');
const invalid=()=>new TypeError('ISOLATED_UNIFIED_BUDGETED_FORBIDDEN');
const fields=['id','chatId','chatEpoch','generation','globalRevision','text'] as const;
function scriptCopy(value:unknown):Script{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==1)throw invalid();
 const [key]=Reflect.ownKeys(value);
 const d=Object.getOwnPropertyDescriptor(value,key!);
 if(!d?.enumerable||!Object.hasOwn(d,'value'))throw invalid();
 if(key==='reply'&&typeof d.value==='string'&&d.value.length>0&&Buffer.byteLength(d.value)<=16_384)
  return Object.freeze({reply:d.value});
 if(key==='deliveryUnknown'&&d.value===true)return Object.freeze({deliveryUnknown:true});
 if(key==='replayOnly'&&d.value===true)return Object.freeze({replayOnly:true});
 throw invalid();
}

/** Route inspection of an existing task is an exact negative filter only.
 * The native engine must still authenticate the original C10 result. Checking
 * this in its own transaction's authorize callback also forbids cold rerun
 * if that exact completed row vanished after the routing inspection. */
async function findTask(db:PoolClient,ownerId:string,pin:Request){
 return (await db.query('SELECT state,request FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 FOR SHARE',
  [ownerId,pin.id])).rows[0];
}
function exactNativeCompleted(row:Awaited<ReturnType<typeof findTask>>,pin:Request){
 const route=row?.request?.recognition;
 return row?.state==='completed'&&row.request.version===nextStoreVersion&&same(row.request.body,pin)&&
  route?.protocol===recognitionContract.transportVersion&&route.publication===recognitionCheckpointVersion&&
  route.certificate===nilCertificate&&!Object.hasOwn(route,'scopedRehearsal')&&
  !Object.hasOwn(route,'scopedCompoundWriter')&&!Object.hasOwn(route,'scopedMonthlyCost');
}

export async function installBudgetedUnifiedPrivateHttpFixture(app:FastifyInstance,config:Config,
 registration:Readonly<BudgetedScopedFixtureScope&{entries:readonly Entry[]}>){
 const {ownerId,sessionId,provider,monthlyCost,runtime,entries}=registration;
 if(!Array.isArray(entries)||!entries.length||entries.length>16)throw invalid();
 const slots=new Map<string,Slot>();
 for(const {request,script,observeDispatch,observeDenial} of entries){
  if(!exactBudgetedScopedFixtureRequest(request)||slots.has(request.id)||
     observeDispatch!==undefined&&(script===undefined||typeof observeDispatch!=='function')||
     observeDenial!==undefined&&(script===undefined||typeof observeDenial!=='function'))throw invalid();
  slots.set(request.id,{request:Object.freeze({...request}),script:script===undefined?undefined:scriptCopy(script),
   observeDispatch,observeDenial,attempted:false});
 }
 const snapshot=await attestBudgetedScopedFixtureScope(app,config,registration);
 const {pool,wrappingKey,origin}=snapshot,seal=envelope(wrappingKey);
 const admittedEmails=Object.freeze([...(config.analyzerNextEmails??[])]);
 const authenticate=async(db:PoolClient,request:FastifyRequest)=>{
  const session=await current(makeAuth(snapshot,db,seal),request);
  if(!session?.user.emailVerified||session.user.id!==ownerId||session.session.id!==sessionId||
     !admittedEmails.includes(session.user.email)||!provider.allowed(session.user.email))throw new HttpError(401,'AUTH_REQUIRED');
  return session.user.email;
 };

 app.post(budgetedUnifiedPrivatePath,{bodyLimit:8192},async(request,reply)=>{
  reply.header('cache-control','no-store').header('referrer-policy','no-referrer');
  const socket=request.raw.socket,port=socket.localPort,listener=app.server.address(),local='127.0.0.1';
  if(request.raw.url!==budgetedUnifiedPrivatePath||socket.localAddress!==local||socket.remoteAddress!==local||
     !listener||typeof listener==='string'||listener.address!==local||listener.port!==port||!port||
     request.headers.host!==local+':'+port)return reply.code(404).send({code:'NOT_FOUND'});
  if(request.headers.origin!==origin)return reply.code(403).send({code:'ORIGIN_DENIED'});
  if(request.headers['content-type']?.split(';')[0]!=='application/json')return reply.code(415).send({code:'INVALID_REQUEST'});
  const body=request.body;
  if(!exactBudgetedScopedFixtureRequest(body))return reply.code(404).send({code:'NOT_FOUND'});
  const slot=slots.get(body.id);
  if(!slot||!fields.every(k=>body[k]===slot.request[k]))return reply.code(404).send({code:'NOT_FOUND'});
  const pin=slot.request,authorize=withNextPublicationSession(async db=>{await authenticate(db,request);},ownerId,sessionId);
  const terminal=nextPublicationSessionGuard(authorize,ownerId)!;
  try{
   const decision=await (async()=>{
    const db=await pool.connect();let destroy=false;
    try{
     await db.query('BEGIN');
     await db.query("SELECT set_config('app.user_id',$1,true),set_config('lock_timeout','4s',true),set_config('statement_timeout','8s',true)",[ownerId]);
     const email=await authenticate(db,request);
     // Replay-only registrations are never eligible for a write. The
     // dedicated reader checks exact source under its actual C10 locks.
     if(slot.script&&'replayOnly' in slot.script){await db.query('COMMIT');return 'model_cold' as const;}
     await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['analyzer-chat:'+ownerId+':'+pin.chatId]);
     const old=await findTask(db,ownerId,pin);
     if(old){
      if(slot.script||!exactNativeCompleted(old,pin))throw denied();
      await db.query('COMMIT');return 'native_cold' as const;
     }
     if(slot.attempted||!await recognitionHasNoCommercialRows(db,ownerId,pin.id))throw denied();
     const workspace=await lockExistingFinanceWorkspace(db,ownerId);
     if(workspace?.generation!==pin.generation||!pgRevision(workspace?.revision)||
        !await analyzerAccess(db,ownerId,email,provider))throw denied();
     const row=(await db.query(`SELECT c.erasure_revision::text AS "erasureRevision",s.epoch::text AS "accessRevision",p.timezone,
       g.revision AS "globalRevision",g.snapshot,g.invalidated,a.conversation,clock_timestamp() AS "now"
       FROM finance.analyzer_chat c JOIN identity.security_state s USING(user_id)
       JOIN finance.assistant_profile p USING(user_id) JOIN finance.analyzer_globals g USING(user_id)
       LEFT JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(c.user_id,c.id,c.epoch,g.generation)
       WHERE c.user_id=$1 AND c.id=$2 AND c.epoch=$3 AND g.generation=$4 FOR SHARE OF c,p,g`,
      [ownerId,pin.chatId,pin.chatEpoch,pin.generation])).rows[0];
     const cycle=await analyzerCycle(db,ownerId);
     if(!row||row.invalidated!==false||Number(row.globalRevision)!==pin.globalRevision||!pgRevision(row.erasureRevision)||
        !pgRevision(row.accessRevision)||typeof row.timezone!=='string'||!row.timezone||!(row.now instanceof Date)||!cycle||
        row.conversation!==null&&!isRecognitionCheckpoint(row.conversation)||await preparePublishedRecognitionQuestion(pin.text)!==pin.text)throw denied();
     const global=globalSnapshot(row.snapshot);
     if(global.revision!==pin.globalRevision||!same(global,row.snapshot))throw denied();
     const expected:Expected={checkpointHead:row.conversation?.head??null,checkpointMac:row.conversation?.mac??null,recognitionScopeVersion:1,
      globalRevision:pin.globalRevision,dataRevision:workspace.revision,accessRevision:row.accessRevision,erasureRevision:row.erasureRevision,timezone:row.timezone};
     const reader=recognitionPublicationReader({ownerId,chatId:pin.chatId,chatEpoch:pin.chatEpoch,generation:pin.generation},wrappingKey);
     const basis=reader.recognitionBasis({expected,request:{recognition:{certificate:nilCertificate}},input:{now:row.now.toISOString(),global},
      anchorExact:cycle.anchorExact,periodExact:cycle.startExact},true);
     const budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now());
     const issued=issueRecognitionCatalogSource({requestId:pin.id,sourceDigest:recognitionDigest(pin.text),basisDigest:recognitionDigest(basis)},
      pin.text,await yandexCatalogWithNameEvidence(db,ownerId),budget);
     if(issued.status!=='issued')throw denied();
     try{
      const selected=probeRecognitionLocalJointAdmission(issued.source,basis,budget);
      if(selected.status==='deny'||selected.status==='scoped_mock_candidate'&&(!slot.script||row.conversation!==null)||
         selected.status==='deterministic_candidate'&&slot.script)throw denied();
      await terminal(db);
      await db.query('COMMIT');
      return selected.status==='deterministic_candidate'?'native_new' as const:'model_new' as const;
     }finally{retireRecognitionExtractionSource(issued.source);}
    }catch(error){try{await db.query('ROLLBACK');}catch{destroy=true;}throw error;}
    finally{db.release(destroy);}
   })();
   if(decision==='native_new'||decision==='native_cold'){
    const nativeAuthorize=decision==='native_new'?authorize:withNextPublicationSession(async db=>{
     await authenticate(db,request);
     if(!exactNativeCompleted(await findTask(db,ownerId,pin),pin))throw denied();
    },ownerId,sessionId);
    return reply.send(await executeRecognitionHttpRequest(pool,ownerId,pin,provider,wrappingKey,nativeAuthorize,runtime));
   }
   if(!slot.script)throw denied();
   const grant=createRecognitionNativeScopedDurableGrant(pool,provider,ownerId,pin.id,slot.script,slot.observeDispatch);
   if(!grant)throw denied();
   if(decision==='model_cold'){
    const {id,chatId,chatEpoch,generation}=pin;
    const saved=await readSyntheticBudgetedScopedCompoundPublicationForExactSource({pool,provider,key:wrappingKey,
     grant,ownerId,request:{id,chatId,chatEpoch,generation},authorize,monthlyCost,
     expectedSourceDigest:recognitionDigest(pin.text),expectedGlobalRevision:pin.globalRevision});
    return saved?reply.send(saved.reply):reply.code(404).send({code:'NOT_FOUND'});
   }
   if(slot.attempted)throw denied();
   slot.attempted=true; // close in process before awaiting any native claim
   return reply.send(await runSyntheticBudgetedScopedCompoundPublication(pool,ownerId,pin,provider,wrappingKey,authorize,grant,monthlyCost));
  }catch(error){
   if(error instanceof HttpError&&error.code==='AUTH_REQUIRED')return reply.code(401).send({code:'AUTH_REQUIRED'});
   if((error instanceof CostError||error instanceof AssistantError||error instanceof HttpError)&&
      (error.code==='AI_USER_COST_EXHAUSTED'||error.code==='AI_COST_RECONCILIATION_REQUIRED'))slot.observeDenial?.(error.code);
   return reply.code(409).send({code:'UNIFIED_FIXTURE_ROUTE_UNAVAILABLE'});
  }
 });
}
