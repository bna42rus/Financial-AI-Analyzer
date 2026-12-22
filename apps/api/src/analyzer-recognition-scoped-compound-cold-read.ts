import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {Client,type Pool,type PoolClient} from 'pg';
import {recognitionWorkBudget,RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import {analyzerCycle} from './analyzer.ts';
import {analyzerAccess} from './analyzer-access.ts';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {nextPublicationSessionGuard} from './analyzer-next-session-latch.ts';
import {recognitionContract} from './analyzer-recognition-dispatch.ts';
import {issueRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {matchesRecognitionPublication} from './analyzer-recognition-publication.ts';
import {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,nextStoreVersion,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import {compareRecognitionDurableScopedSettlement,quoteRecognitionDurableScopedConcept,readRecognitionDurableScopedQuote,
 readRecognitionDurableScopedRows,readRecognitionNativeScopedDurableGrant,recognitionDurableScopedConceptVersion} from './analyzer-recognition-scoped-concept-durable.ts';
import type {RecognitionNativeScopedDurableGrant} from './analyzer-recognition-scoped-concept-durable.ts';
import {admitRecognitionScopedPublicConcept,proveRecognitionScopedPublicConceptQuotedReply,readRecognitionScopedPublicConceptProof}
 from './analyzer-recognition-scoped-public-concept.ts';
import {matchesRecognitionScopedCompoundStagedProjection} from './analyzer-recognition-scoped-compound-staged-projection.ts';
import {recheckRecognitionScopedCompoundNativePins} from './analyzer-recognition-scoped-compound-native-pins.ts';
import {presentPrivateScopedCompoundReply,recognitionScopedCompoundPublicationVersion,recognitionScopedCompoundWriterTestVersion,
 recognitionBudgetedScopedCompoundWriterTestVersion,
 scopedCompoundPublicationPlaceholderAnswer} from './analyzer-recognition-scoped-compound-publication-record.ts';
import type {RecognitionScopedCompoundPublishedResult} from './analyzer-recognition-scoped-compound-publication-record.ts';
import {readRecognitionStatementDependencies} from './analyzer-recognition-statement-dependencies.ts';
import {recognitionDigest,freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import {checkedAssistantReceipt} from './assistant-journal.ts';
import {assistantWorkflowVersion} from './assistant-workflow.ts';
import {lockExistingFinanceWorkspace} from './finance.ts';
import {stableJSON} from './finance-history.ts';
import {HttpError} from './types.ts';
import {yandexCatalogWithNameEvidence} from './yandex-runtime.ts';
import {isSyntheticBudgetedScopedCompoundCostGrant,syntheticSharedMonthlyAiCostVersion,type SyntheticSharedMonthlyCostGrant}
 from './analyzer-synthetic-shared-monthly-cost.ts';

import {applicationSemanticPurpose,applicationSemanticResource} from './analyzer-recognition-application-semantic-runtime.ts';
import {requireDeterministicRecognitionAccess,type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {issueApplicationScopedTurn} from './analyzer-recognition-scoped-concept-durable.ts';

type Input=Readonly<{pool:Pool;provider:AssistantProvider;key:Uint8Array;grant:RecognitionNativeScopedDurableGrant;ownerId:string;
 request:Readonly<{id:string;chatId:string;chatEpoch:string;generation:string}>;
 authorize:(db:PoolClient)=>Promise<void>}>;
type Scope=Readonly<Omit<Input['request'],'id'>&{ownerId:string}>;
type BudgetedInput=Readonly<Input&{monthlyCost:SyntheticSharedMonthlyCostGrant}>;
type ExactEnrolledSource=Readonly<{expectedSourceDigest:string;expectedGlobalRevision:number}>;
type ExactBudgetedInput=Readonly<BudgetedInput&ExactEnrolledSource>;
function exactEnrolledSourceShape(pin:ExactEnrolledSource){
 return typeof pin.expectedSourceDigest==='string'&&pin.expectedSourceDigest.length===64&&/^[a-f0-9]+$/u.test(pin.expectedSourceDigest)&&
  Number.isSafeInteger(pin.expectedGlobalRevision)&&pin.expectedGlobalRevision>=0;
}
/** Bind the fixture's exact enrolled request to an already authenticated
 * source and global revision. This equality is NOT receipt, authority,
 * scope, or access authentication. No raw original is accepted or returned. */
export function matchesSyntheticBudgetedScopedCompoundEnrolledSource(pin:ExactEnrolledSource,
 signed:{sourceDigest:string;globalRevision:number}){
 return exactEnrolledSourceShape(pin)&&pin.expectedSourceDigest===signed.sourceDigest&&pin.expectedGlobalRevision===signed.globalRevision;
}

const uuid=(x:unknown):x is string=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(x);
const record=(o:unknown,keys:readonly string[]):o is Record<string,any>=>!!o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&
 Reflect.ownKeys(o).length===keys.length&&keys.every(k=>{
  const d=Object.getOwnPropertyDescriptor(o,k);return !!d?.enumerable&&Object.hasOwn(d,'value');
 });

/** Detached private cold reader for one explicitly named disposable request.
 * No normal HTTP route, executor, execution claim, commerce write, transport
 * or fallback. A 'received' charge, saved text, live WeakMap proof, or a
 * valid storage signature is not sufficient on its own. */
async function readScopedCompoundPublicationLocked(db:PoolClient,arg:Input,monthlyCost?:SyntheticSharedMonthlyCostGrant,exactSource?:ExactEnrolledSource,application?:RecognitionDeterministicRuntime){
 const {pool,provider,key,grant,ownerId,request,authorize}=arg, {id,chatId,chatEpoch,generation}=request;
 if(![id,chatId,chatEpoch,generation].every(uuid)||!(db instanceof Client)||
    !(key instanceof Uint8Array)||key.byteLength!==32)return null;
 const isolated=readRecognitionNativeScopedDurableGrant(grant,pool,provider,ownerId,id);
 const active=application&&applicationSemanticResource(application,pool,ownerId);
 if(isolated?.application!==application||application&&(!active||active.provider!==provider||monthlyCost!==active.monthly))return null;
 if(!isolated||isolated.mode!=='replay_only'||exactSource&&(!monthlyCost||!exactEnrolledSourceShape(exactSource))||
   monthlyCost!==undefined&&!isSyntheticBudgetedScopedCompoundCostGrant(monthlyCost,provider,pool,ownerId))return null;
 const scope:Scope={ownerId,chatId,chatEpoch,generation},deadline=performance.now()+8000;
 const budget=recognitionWorkBudget(deadline,()=>performance.now());
 try{
  const finalSession=nextPublicationSessionGuard(authorize,ownerId);
  if(!finalSession)return null;
  const locale=(await db.query("SELECT current_database() AS database,current_user AS role,host(inet_server_addr()) AS server,host(inet_client_addr()) AS client,nullif(current_setting('app.user_id',true),'') AS actor")).rows[0];
  if(locale?.database!==isolated.database||locale?.role!=='finance_api'||locale?.server!=='127.0.0.1'||locale?.client!=='127.0.0.1'||locale.actor!==ownerId)return null;
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['analyzer-chat:'+ownerId+':'+chatId]);
  await authorize(db);
  if(application)await requireDeterministicRecognitionAccess(db,application,pool,ownerId);
  const workspace=await lockExistingFinanceWorkspace(db,ownerId);
  if(!workspace||workspace.generation!==generation)return null;
  const account=(await db.query<{email:string}>('SELECT email FROM identity.auth_user WHERE id=$1 AND email_verified',[ownerId])).rows[0];
  if(!account?.email||!await analyzerAccess(db,ownerId,account.email,provider))return null;
  await finalSession(db,deadline);
  const claims=(await db.query(`SELECT t.state,t.request,t.input,t.expected,t.reply,t.anchor_at::text AS "anchorExact",
   t.period_start::text AS "periodExact",t.execution_token,t.execution_until, r.workflow,r.receipt,
   m.question,m.answer,m.context,m.action_id,m.request AS message_request,c.erasure_revision::text AS erasure,
   s.epoch::text AS access,p.timezone,
   (SELECT a.conversation FROM finance.assistant_conversation a WHERE
    (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation) FOR SHARE OF a) AS active_head,
   NOT EXISTS(SELECT 1 FROM finance.assistant_conversation a WHERE a.user_id=t.user_id AND a.chat_id=t.chat_id) AS no_ordinary_context
   FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
   JOIN finance.analyzer_chat c ON (t.user_id,t.chat_id,t.chat_epoch)=(c.user_id,c.id,c.epoch)
   JOIN finance.analyzer_message m ON (t.user_id,t.id,t.chat_id)=(m.user_id,m.id,m.chat_id)
   JOIN identity.security_state s ON s.user_id=t.user_id JOIN finance.assistant_profile p ON p.user_id=t.user_id
   WHERE t.user_id=$1 AND t.id=$2 AND t.chat_id=$3 AND t.chat_epoch=$4 AND t.generation=$5
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
   FOR SHARE OF t,r,c,m`,[ownerId,id,chatId,chatEpoch,generation])).rows;
  const row=claims[0], savedScope=row?.request?.recognition, body=row?.request?.body, expected=row?.expected;
  const expectedScopeFields=['protocol','submitted','publication','certificate','scopedRehearsal','scopedCompoundWriter',
   ...(monthlyCost!==undefined?['scopedMonthlyCost']:[]),...(active?['applicationSemantic']:[])];
  const expectedWriter=active?applicationSemanticPurpose:monthlyCost===undefined?recognitionScopedCompoundWriterTestVersion:recognitionBudgetedScopedCompoundWriterTestVersion;
  if(claims.length!==1||!row||row.state!=='completed'||row.execution_token!==null||row.execution_until!==null||
     (active?(!isRecognitionCheckpoint(row.active_head)||row.active_head.head!==id||savedScope?.applicationSemantic!==active.profileDigest||
      !same(row.request?.binding,provider.binding)):!row.no_ordinary_context)||row.workflow!==nextStoreVersion||row.request?.version!==nextStoreVersion||
     !record(savedScope,expectedScopeFields)||
     savedScope.protocol!==recognitionContract.transportVersion||savedScope.publication!==recognitionCheckpointVersion||
     savedScope.scopedRehearsal!==recognitionDurableScopedConceptVersion||savedScope.scopedCompoundWriter!==expectedWriter||
     monthlyCost!==undefined&&savedScope.scopedMonthlyCost!==syntheticSharedMonthlyAiCostVersion||
     savedScope.certificate!==recognitionDigest(isolated.certificate)||
     !record(body,['id','chatId','chatEpoch','generation','globalRevision','text'])||
     body.id!==id||body.chatId!==chatId||body.chatEpoch!==chatEpoch||body.generation!==generation||
     typeof body.text!=='string'||row.question!==body.text||!same(row.message_request,body)||row.context!==null||row.action_id!==null||
     !expected||expected.recognitionScopeVersion!==1||expected.dataRevision!==workspace.revision||expected.accessRevision!==row.access||
     expected.erasureRevision!==row.erasure||expected.timezone!==row.timezone||expected.globalRevision!==body.globalRevision||
     expected.checkpointHead!==null||expected.checkpointMac!==null)return null;
  const cycle=await analyzerCycle(db,ownerId);
  if(!cycle||cycle.anchorExact!==row.anchorExact||cycle.startExact!==row.periodExact)return null;
  const reader=recognitionPublicationReader(scope,key);
  const basis=reader.recognitionBasis(row,true),basisDigest=recognitionDigest(basis),sourceDigest=recognitionDigest(body.text);
  await reader.guardGlobal(db,expected,row.input.global);
  const requestFingerprint=createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(row.request)).digest('hex');
  const stored=checkedAssistantReceipt({version:assistantWorkflowVersion,receipt:row.receipt},requestFingerprint);
  const capsule:unknown=stored.result,signed:unknown=stored.conversation;
  if(stored.route||stored.calls.length!==1||!record(capsule,['version','reply','marker','presentation'])||
     capsule.version!==recognitionScopedCompoundPublicationVersion||!record(signed,['checkpoint','publication'])||
     !isRecognitionCheckpoint(signed.checkpoint)||signed.checkpoint.head!==id||signed.checkpoint.mac!==signed.publication?.mac||active&&!same(row.active_head,signed.checkpoint))return null;
  const {marker,presentation,reply}=capsule;
  if(!matchesRecognitionScopedCompoundStagedProjection(marker,presentation,basis))return null;
  const m=marker.manifest;
  if(!same(m.frame,{requestId:id,sourceDigest,basisDigest})||m.settlement.requestFingerprint!==requestFingerprint||
     !record(reply,['id','answer','quota','result'])||reply.id!==id||!same(reply,row.reply)||!same(reply.answer,row.answer)||
     !same(reply.answer,scopedCompoundPublicationPlaceholderAnswer(generation,expected.dataRevision,row.input.now))||
     !same(reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest:m.outerPlanDigest,
      replayed:false,asOfRevision:expected.dataRevision,historical:false,understandingCalls:1}))return null;
  const deps=(await db.query<{transaction_id:string}>('SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[ownerId,id])).rows.map(d=>d.transaction_id);
  const statementFiles=[...await readRecognitionStatementDependencies(db,ownerId,id)].sort();
  if(!deps.length||!statementFiles.length||!matchesRecognitionPublication(signed.publication,{requestId:id,requestFingerprint,sourceDigest,
   scope,basisDigest,planDigest:m.outerPlanDigest,resultDigest:recognitionDigest(capsule),
   dependencyDigest:recognitionDigest({transactions:deps,statementFiles})},key))return null;

  // Existing C10 has authenticated the exact budgeted writer purpose,
  // receipt, request fingerprint and original source digest on these locked
  // rows. A new listening process may enroll only those exact same bytes.
  // Never check an incoming text hint to choose or switch a replay mode.
  if(exactSource&&!matchesSyntheticBudgetedScopedCompoundEnrolledSource(exactSource,
    {sourceDigest,globalRevision:body.globalRevision}))return null;
  await reader.checkDependencies(db,deps);

  // Recreate only the authorized original clause, digest and acceptance
  // check. No executor, model transport, token account mutation or new plan.
  const extracted=issueRecognitionCatalogSource({requestId:id,sourceDigest,basisDigest},body.text,await yandexCatalogWithNameEvidence(db,ownerId),budget);
  if(extracted.status!=='issued')return null;
  try{
   const source=extracted.source,partition=admitRecognitionScopedPublicConcept(source,basis,budget);
   if(!partition||partition.partitionDigest!==m.partitionDigest)return null;
   if(monthlyCost!==undefined){
    const writer=await import('./analyzer-recognition-explicit-expense-compound-writer-source.ts');
    if(!writer.readRecognitionExplicitExpenseCompoundWriterSource(partition,source,basis,budget))return null;
   }
   const rebuilt=await quoteRecognitionDurableScopedConcept(partition,source,basis,requestFingerprint,isolated.certificate,deadline,async()=>{await finalSession(db,deadline);return true;});
   const quoted=rebuilt&&readRecognitionDurableScopedQuote(rebuilt,source,basis);
   if(!rebuilt||!quoted||
      !same({bindingVersion:rebuilt.version,bindingDigest:rebuilt.bindingDigest,quoteWireDigest:quoted.quote.wireDigest,
       callFingerprint:rebuilt.callFingerprint,bindingScopeDigest:quoted.binding.scopeDigest},
       {bindingVersion:m.settlement.bindingVersion,bindingDigest:m.settlement.bindingDigest,quoteWireDigest:m.settlement.quoteWireDigest,
        callFingerprint:m.settlement.callFingerprint,bindingScopeDigest:m.settlement.bindingScopeDigest}))return null;
   const commercial=(await db.query(`SELECT r.step,r.state,r.model,r.provider,r.input_tokens,r.output_tokens,
    r.anchor_at::text AS anchor,r.period_start::text AS period,c.project_id,
    (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2) AS attempts,
    (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2) AS reservations,
    u.units,u.provider_version,u.anchor_at::text AS unit_anchor,u.period_start::text AS unit_period,u.provider AS unit_provider,
    u.model AS unit_model,u.input_tokens AS unit_input,u.output_tokens AS unit_output
    FROM commerce.analyzer_request r JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step)
    JOIN commerce.analyzer_usage u USING(user_id,request_id)
    WHERE r.user_id=$1 AND r.request_id=$2 FOR SHARE OF r,c`,[ownerId,id])).rows;
   const slot=commercial[0];
   if(commercial.length!==1||!slot||slot.step!=='assistant_0'||slot.state!=='completed'||slot.project_id!==provider.policy.projectId||
      slot.attempts!==1||slot.reservations!==1||slot.units!==1||slot.provider_version!==nextStoreVersion||slot.unit_provider!==slot.provider||
      slot.unit_model!==slot.model||slot.model!==isolated.certificate.model||slot.unit_input!==slot.input_tokens||slot.unit_output!==slot.output_tokens||
      slot.anchor!==row.anchorExact||slot.period!==row.periodExact||slot.unit_anchor!==row.anchorExact||slot.unit_period!==row.periodExact)return null;
   const rows=await readRecognitionDurableScopedRows(db,ownerId,id);
   const settled=rows.length===1&&compareRecognitionDurableScopedSettlement(rebuilt,source,basis,stored.calls,rows[0]!);
   if(!settled||settled.kind!=='transport_settled'||settled.settlementDigest!==m.settlement.settlementDigest)return null;
   const call=stored.calls[0];
   const accepted=typeof call?.value==='string'&&proveRecognitionScopedPublicConceptQuotedReply(partition,source,basis,quoted.quote,quoted.projection,call.value,budget);
   const exact=accepted&&readRecognitionScopedPublicConceptProof(accepted,partition,source,basis);
   if(!exact||recognitionDigest(exact.glossary.semantic)!==m.settlement.acceptedSemanticDigest||
      !await recheckRecognitionScopedCompoundNativePins(db,provider,basis,marker,presentation,{transactions:deps,statementFiles},budget,application))return null;
  }finally{retireRecognitionExtractionSource(extracted.source);}
  await finalSession(db,deadline);
  budget.tick();
  if(application&&applicationSemanticResource(application,pool,ownerId)!==active)return null;
  const trusted=capsule as unknown as RecognitionScopedCompoundPublishedResult;
  return freezeRecognitionValue({reply:presentPrivateScopedCompoundReply(trusted,true),presentation:trusted.presentation});
 }catch(error){
  if(error instanceof RecognitionWorkLimit||error instanceof HttpError||error instanceof AssistantError||error instanceof TypeError)return null;
  throw error;
 }
}

export function readSyntheticScopedCompoundPublicationLocked(db:PoolClient,arg:Input){
 return readScopedCompoundPublicationLocked(db,arg);
}
async function readScopedCompoundPublication(arg:Input,monthlyCost?:SyntheticSharedMonthlyCostGrant,exactSource?:ExactEnrolledSource){
 if(!uuid(arg.request.id)||readRecognitionNativeScopedDurableGrant(arg.grant,arg.pool,arg.provider,arg.ownerId,arg.request.id)?.mode!=='replay_only')return null;
 const db=await arg.pool.connect();let destroy=false;
 try{
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.user_id',$1,true),set_config('lock_timeout','4s',true),set_config('statement_timeout','8s',true)",[arg.ownerId]);
  const result=await readScopedCompoundPublicationLocked(db,arg,monthlyCost,exactSource);
  await db.query('COMMIT');return result;
 }catch(error){try{await db.query('ROLLBACK');}catch{destroy=true;}throw error;}
 finally{db.release(destroy);}
}
export function readSyntheticScopedCompoundPublication(arg:Input){
 return readScopedCompoundPublication(arg);
}
export async function readSyntheticBudgetedScopedCompoundPublication(arg:BudgetedInput){
 if(!isSyntheticBudgetedScopedCompoundCostGrant(arg.monthlyCost,arg.provider,arg.pool,arg.ownerId))return null;
 return readScopedCompoundPublication(arg,arg.monthlyCost);
}

/** D59 exact local endpoint only. The caller takes both pins from the
 * installed server case, never HTTP fields. The existing older routines
 * deliberately keep their signatures and are not an alternate/fallback. */
export async function readSyntheticBudgetedScopedCompoundPublicationForExactSource(arg:ExactBudgetedInput){
 const pin=Object.freeze({expectedSourceDigest:arg.expectedSourceDigest,expectedGlobalRevision:arg.expectedGlobalRevision});
 if(!exactEnrolledSourceShape(pin)||!isSyntheticBudgetedScopedCompoundCostGrant(arg.monthlyCost,arg.provider,arg.pool,arg.ownerId))return null;
 return readScopedCompoundPublication(arg,arg.monthlyCost,pin);
}

/** Reopen only the current head of the actual authenticated application. The
 * read capability is re-issued on the actual owner resource, never installed
 * using a request allowlist or supplied by the caller over HTTP. */
export async function readApplicationSemanticPublicationLocked(db:PoolClient,
 arg:Omit<Input,'provider'|'grant'>&{runtime:RecognitionDeterministicRuntime},exactSource?:ExactEnrolledSource){
 const {runtime,pool,ownerId,request}=arg,resource=applicationSemanticResource(runtime,pool,ownerId);
 const grant=resource&&issueApplicationScopedTurn(runtime,pool,ownerId,request.id,true);
 if(!resource||!grant)return null;
 return readScopedCompoundPublicationLocked(db,{...arg,provider:resource.provider,grant},resource.monthly,exactSource,runtime);
}
