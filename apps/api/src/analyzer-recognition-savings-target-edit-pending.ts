import {createHash,createHmac} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {uuid} from '../../../packages/finance-core/src/model.ts';
import {analyzerCycle} from './analyzer.ts';
import {recognitionContract} from './analyzer-recognition-dispatch.ts';
import {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {hasExactRecognitionDepositEditScope,isRecognitionCheckpoint,isRecognitionSavingsEditVersion,nextStoreVersion,pgRevision,recognitionCheckpointVersion,recognitionDepositEditVersion,recognitionPercentageEditVersion,recognitionPercentageHistoryVersion,recognitionSavingsAdditionsEditVersion,recognitionContributionHorizonEditVersion,recognitionGoalToolSwitchVersion,recognitionSavingsEditTextLimit,recognitionSavingsTargetEditVersion}
 from './analyzer-recognition-read-contract.ts';
import type {Expected,RecognitionExactNativeEditVersion} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {stableJSON} from './finance-history.ts';
import {HttpError} from './types.ts';

type Scope=Parameters<typeof recognitionPublicationReader>[0];
type Reader=ReturnType<typeof recognitionPublicationReader>;
type SavingsReader=Pick<Reader,'recognitionBasis'|'readPublicationHead'>&Partial<Pick<Reader,'contributionOrigin'>>;
type DepositRetirement=Readonly<{reader:Reader;triggerId:string;triggerGlobalRevision:number;checkSession:(db:PoolClient)=>Promise<void>;
 originalBinding:unknown;version?:RecognitionExactNativeEditVersion}>;
type EditRetirement=
 Readonly<{marker:'savingsTargetEdit';writerOff:boolean;reader?:SavingsReader}>|
 Readonly<{marker:'depositEdit';version:RecognitionExactNativeEditVersion;request:DepositRetirement;
  acceptsText:(text:string)=>boolean}>;
// Pending expected/cycle fields were never licensed by a completed receipt.
// Deposit cleanup relies on the same installed immutable INSERT boundary.
const fixedClaimTrigger=`EXISTS(SELECT 1 FROM pg_catalog.pg_trigger tr
 WHERE tr.tgrelid='finance.analyzer_task_request'::regclass
  AND tr.tgname='fixed_claim' AND tr.tgtype=19 AND NOT tr.tgisinternal AND tr.tgenabled IN ('O','A')
  AND tr.tgfoid=pg_catalog.to_regprocedure('finance.fixed_task_claim()'))`;

const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&
 Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const isUuid=(v:unknown):v is string=>{try{return typeof v==='string'&&v.length===36&&uuid(v)===v;}catch{return false;}};
const isDigest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/u.test(v);
const noModelCertificate=recognitionDigest(null);
const lockedScope=`current_user='finance_api' AND current_setting('app.user_id',true)=$1 AND NOT EXISTS (
 SELECT 1 FROM (VALUES (hashtextextended('access-cycle:'||$1,0)),(hashtextextended('finance-workspace:'||$1,0)),
  (hashtextextended('analyzer-chat:'||$1||':'||$2::uuid::text,0))) AS wanted(k)
 WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_locks l
  WHERE l.locktype='advisory' AND l.pid=pg_backend_pid() AND l.granted AND l.mode='ExclusiveLock' AND l.objsubid=1
   AND l.classid::bigint=((wanted.k >> 32) & 4294967295::bigint) AND l.objid::bigint=(wanted.k & 4294967295::bigint))
)`;
type Row={request:unknown;expected:unknown;input:unknown;anchorExact:string;periodExact:string;
 dataRevision:string;accessRevision:string;erasureRevision:string;timezone:string|null;
 globalRevision:string|null;globalGeneration:string|null;invalidated:boolean|null;globalSnapshot:unknown;
 activeHead:unknown;activeEpoch:string|null;activeGeneration:string|null};

function exactClaim(row:Row,scope:Scope,id:string,key:Uint8Array,policy:EditRetirement){
 const {request,expected:stamps,input}=row;
 const expected:Record<string,unknown>|null=policy.marker==='depositEdit'?
  hasExactRecognitionDepositEditScope(stamps)?stamps:null:
  exact(stamps,['recognitionScopeVersion','checkpointHead','checkpointMac','dataRevision','accessRevision','erasureRevision',
   'globalRevision','timezone','savingsTargetEdit'])?stamps:null;
 if(!exact(request,['version','body','recognition','binding'])||request.version!==nextStoreVersion||
   !exact(request.body,['id','chatId','chatEpoch','generation','globalRevision','text'])||
   !same([request.body.id,request.body.chatId,request.body.chatEpoch,request.body.generation],
    [id,scope.chatId,scope.chatEpoch,scope.generation])||
   typeof request.body.text!=='string'||!request.body.text.trim()||
   policy.marker==='depositEdit'&&(!policy.acceptsText(request.body.text)||!same(request.binding,policy.request.originalBinding))||
   !exact(request.recognition,['protocol','publication','submitted','certificate'])||
   request.recognition.protocol!==recognitionContract.transportVersion||request.recognition.publication!==recognitionCheckpointVersion||
   request.recognition.certificate!==noModelCertificate||!isDigest(request.recognition.submitted)||
   !expected||expected.recognitionScopeVersion!==1||
   (policy.marker==='savingsTargetEdit'?
     !isRecognitionSavingsEditVersion(expected.savingsTargetEdit)||request.body.text.length>recognitionSavingsEditTextLimit(expected.savingsTargetEdit):
     expected.depositEdit!==policy.version||request.body.text.length>240)||
   !isUuid(expected.checkpointHead)||expected.checkpointHead===id||
   !isDigest(expected.checkpointMac)||!pgRevision(expected.dataRevision)||!pgRevision(expected.accessRevision)||!pgRevision(expected.erasureRevision)||
   !Number.isSafeInteger(expected.globalRevision)||typeof expected.globalRevision!=='number'||expected.globalRevision<0||
   request.body.globalRevision!==expected.globalRevision||typeof expected.timezone!=='string'||!expected.timezone||
   !exact(input,['now','date','timezone','global'])||typeof input.now!=='string'||!Number.isFinite(Date.parse(input.now))||
   new Date(input.now).toISOString()!==input.now||typeof input.date!=='string'||input.timezone!==expected.timezone||
   !row.anchorExact||!row.periodExact)return null;
 const submitted=createHmac('sha256',key).update('recognition-input/1\0'+stableJSON({userId:scope.ownerId,...request.body})).digest('hex');
 if(submitted!==request.recognition.submitted)return null;
 return {expected:expected as Expected,request,input:{now:input.now,global:input.global},
  certificate:request.recognition.certificate,fingerprint:createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(request)).digest('hex')};
}

/** Only the authenticated original, expired unpaid target edit.
 * Retain a still-current claim while a writer is configured, irrespective of
 * the incoming request ID. Deliberate rollback can retire a clean claim;
 * timeouts and unknown/infrastructure errors never prove stale authority. */
export function retireStaleSavingsTargetEditLocked(db:PoolClient,scope:Scope,id:string,key:Uint8Array,writerOff:boolean,reader?:SavingsReader){
 return retireStaleEditLocked(db,scope,id,key,{marker:'savingsTargetEdit',writerOff,reader});
}

/** An enabled, still authenticated synthetic HTTP invocation may only retire
 * the previously discovered sole owned request. It cannot consume the old
 * authority, resume it under a new ID, or publish a result. */
export async function retireStaleRecognitionDepositEditLocked(db:PoolClient,scope:Scope,id:string,key:Uint8Array,request:DepositRetirement){
 if(!isUuid(request.triggerId)||request.triggerId===id||!Number.isSafeInteger(request.triggerGlobalRevision)||request.triggerGlobalRevision<0)
  return false;
 const version=request.version??recognitionDepositEditVersion;
 const acceptsText=version===recognitionPercentageHistoryVersion?(await import('./analyzer-recognition-percentage-history.ts')).potentialRecognitionPercentageHistory:
  version===recognitionPercentageEditVersion?(await import('./analyzer-recognition-percentage-edit.ts')).potentialRecognitionPercentageEdit:
  (await import('./analyzer-recognition-deposit-edit.ts')).potentialRecognitionDepositEdit;
 return retireStaleEditLocked(db,scope,id,key,{marker:'depositEdit',version,request,acceptsText});
}
async function retireStaleEditLocked(db:PoolClient,scope:Scope,id:string,key:Uint8Array,policy:EditRetirement){
 if(!isUuid(id)||!isUuid(scope.chatId)||!isUuid(scope.chatEpoch)||!isUuid(scope.generation))return false;
 const deposit=policy.marker==='depositEdit'?policy.request:undefined;
 const params=[scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,id];
 const allowedVersions=policy.marker==='depositEdit'?[policy.version]:
  [recognitionSavingsTargetEditVersion,recognitionSavingsAdditionsEditVersion,recognitionContributionHorizonEditVersion,recognitionGoalToolSwitchVersion];
 const row=(await db.query<Row>(`SELECT t.request,t.input,t.expected,t.anchor_at::text AS "anchorExact",t.period_start::text AS "periodExact",
  w.revision::text AS "dataRevision",s.epoch::text AS "accessRevision",c.erasure_revision::text AS "erasureRevision",p.timezone,
  g.revision::text AS "globalRevision",g.generation AS "globalGeneration",g.invalidated,g.snapshot AS "globalSnapshot",
  a.conversation AS "activeHead",a.chat_epoch AS "activeEpoch",a.generation AS "activeGeneration"
 FROM finance.analyzer_task_request t JOIN finance.workspace w ON (w.user_id,w.generation)=(t.user_id,t.generation)
 JOIN finance.analyzer_chat c ON (c.user_id,c.id,c.epoch)=(t.user_id,t.chat_id,t.chat_epoch)
 JOIN identity.security_state s ON s.user_id=t.user_id
 LEFT JOIN finance.assistant_profile p ON p.user_id=t.user_id LEFT JOIN finance.analyzer_globals g ON g.user_id=t.user_id
 LEFT JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id)=(t.user_id,t.chat_id)
 WHERE (${lockedScope}) AND (t.user_id,t.chat_id,t.chat_epoch,t.generation,t.id)=($1,$2::uuid,$3::uuid,$4::uuid,$5::uuid)
  AND t.state='pending' AND t.reply IS NULL AND (t.execution_until IS NULL OR t.execution_until<=clock_timestamp())
  AND t.expected->>$6::text=ANY($7::text[]) ${deposit?'AND '+fixedClaimTrigger:''} FOR UPDATE OF t FOR SHARE OF c`,
  [...params,policy.marker,allowedVersions])).rows[0];
 const claim=row&&exactClaim(row,scope,id,key,policy);
 if(!row||!claim||deposit&&(row.globalGeneration!==scope.generation||row.invalidated!==false||
  row.globalRevision!==String(deposit.triggerGlobalRevision)))return false;
 const {expected,input,certificate,fingerprint}=claim;
 const reader=(policy.marker==='savingsTargetEdit'?policy.reader:policy.request.reader)??recognitionPublicationReader(scope,key);
 // Decode the original complete immutable basis separately. If its shape is
 // damaged, we cannot establish eligibility, even if current data changed.
 let recorded;
 try{recorded=reader.recognitionBasis({expected,input,request:{recognition:{certificate}},
  anchorExact:row.anchorExact,periodExact:row.periodExact},true);}
 catch(error){if(error instanceof HttpError&&error.status===409)return false;throw error;}
 if(recorded.globalScope!=='unfiltered'||!isDigest(recorded.globalSnapshotDigest))return false;
 const active=row.activeHead;
 if(isRecognitionCheckpoint(active)&&active.head===id)return false;
 let stale=policy.marker==='savingsTargetEdit'&&policy.writerOff||row.dataRevision!==expected.dataRevision||row.accessRevision!==expected.accessRevision||
  row.erasureRevision!==expected.erasureRevision||row.timezone!==expected.timezone||
  row.globalGeneration!==scope.generation||row.globalRevision!==String(expected.globalRevision)||row.invalidated!==false||
  !same(row.globalSnapshot,input.global)||row.activeEpoch!==scope.chatEpoch||row.activeGeneration!==scope.generation||
  !isRecognitionCheckpoint(active)||active.head!==expected.checkpointHead||active.mac!==expected.checkpointMac;
 if(!stale){
  const cycle=await analyzerCycle(db,scope.ownerId);
  stale=!cycle||cycle.anchorExact!==row.anchorExact||cycle.startExact!==row.periodExact;
 }
 if(!stale&&isRecognitionCheckpoint(active)){
  try{
   // A valid active matching parent is recoverable: the writer's continued
   // availability is immaterial. A missing or failed signed-storage read is
   // not finance input and is never displayed or replaced with a past head.
   const prior=await reader.readPublicationHead(db,active);
   if(deposit){
    const budget=recognitionWorkBudget(performance.now()+1000,()=>performance.now());
    stale=!prior||!(expected.depositEdit===recognitionPercentageHistoryVersion?
     await deposit.reader.percentageHistoryParent(db,active,prior,recorded,budget):
     await deposit.reader.exactNativeEditParent(db,active,prior,recorded,budget));
   }else stale=!prior||!prior.currentLedgerWindowPolicy||!prior.currentPeriodComparisonPolicy||prior.hasDependencies||
    prior.callState!==undefined||Object.hasOwn(prior.expected,'savingsTargetEdit')||
    ['dataRevision','accessRevision','erasureRevision','globalRevision','globalScope','globalSnapshotDigest','timezone','anchorAt',
     'periodStart','certificate','registryVersion','registryHash','semanticHash','planHash','promptHash','policyVersion']
     .some(field=>prior.recordedBasis[field]!==recorded[field]);
   if(!stale&&!deposit&&prior&&(expected.savingsTargetEdit===recognitionContributionHorizonEditVersion||
      expected.savingsTargetEdit===recognitionGoalToolSwitchVersion)){
    // The last signed answer alone is insufficient if an original C06
    // question has been withdrawn since the interrupted calculation.
    const budget=recognitionWorkBudget(performance.now()+1000,()=>performance.now());
    stale=!reader.contributionOrigin||!await reader.contributionOrigin(db,prior,budget);
   }
  }catch(error){
   // A definite scoped integrity rejection is distinct from a timeout, SQL
   // error or unknown failure. No new deposit tombstone for the latter.
   if(error instanceof HttpError&&error.status===409&&
    (!deposit||['AI_STATE_CHANGED','AI_CHAT_PROTOCOL_CHANGED'].includes(error.code)))stale=true;
   else throw error;
  }
 }
 if(!stale)return false;
 if(deposit)await deposit.checkSession(db);
 // Recheck the terminal preconditions in the same statement. An empty
 // internal journal may remain; no money, messages, edges or holds are touched.
 const result=await db.query<{id:string}>(`WITH retired AS (
  UPDATE finance.analyzer_task_request t SET state='cancelled',execution_token=NULL,execution_until=NULL
  WHERE (${lockedScope}) AND (t.user_id,t.chat_id,t.chat_epoch,t.generation,t.id)=($1,$2::uuid,$3::uuid,$4::uuid,$5::uuid)
   AND t.state='pending' AND t.reply IS NULL AND (t.execution_until IS NULL OR t.execution_until<=clock_timestamp())
   AND t.request=$6::jsonb AND t.expected=$7::jsonb AND t.input=$8::jsonb
   AND t.anchor_at=$9::timestamptz AND t.period_start=$10::timestamptz
   ${deposit?`AND ${fixedClaimTrigger}
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_request q WHERE
     (q.user_id,q.chat_id,q.chat_epoch,q.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation)
     AND q.state='pending' AND q.id<>t.id)`:''}
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel c WHERE (c.user_id,c.request_id)=(t.user_id,t.id)
    AND (c.chat_id,c.chat_epoch) IS DISTINCT FROM (t.chat_id,t.chat_epoch))
   AND NOT EXISTS(SELECT 1 FROM finance.assistant_conversation a WHERE (a.user_id,a.chat_id)=(t.user_id,t.chat_id)
    AND a.conversation->>'head'=t.id::text)
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE (m.user_id,m.id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_obligation_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cache d WHERE (d.user_id,d.request_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM finance.assistant_run r WHERE (r.user_id,r.request_id)=(t.user_id,t.id) AND
    (r.workflow IS DISTINCT FROM $11 OR r.receipt IS DISTINCT FROM jsonb_build_object('fingerprint',$12::text,'calls','[]'::jsonb)))
   AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
   AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage r WHERE (r.user_id,r.request_id)=(t.user_id,t.id))
   RETURNING t.user_id,t.id,t.chat_id,t.chat_epoch
 ), tombstone AS (
  INSERT INTO finance.analyzer_task_cancel(user_id,request_id,chat_id,chat_epoch)
   SELECT user_id,id,chat_id,chat_epoch FROM retired ON CONFLICT DO NOTHING
 ) SELECT id FROM retired`,[...params,JSON.stringify(row.request),JSON.stringify(row.expected),JSON.stringify(row.input),
  row.anchorExact,row.periodExact,nextStoreVersion,fingerprint]);
 return result.rows.length===1&&result.rows[0]?.id===id;
}
