/** A test-only observer of real signed writes/reads. It does not sign, publish,
 * admit an action, or substitute eligibility for acceptance. */
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {analyzerCycle} from '../src/analyzer.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,isRecognitionLoanExplanationView,recognitionResultExplanationOwner,recognitionLoanPairComparisonView} from '../src/analyzer-recognition-read-contract.ts';
import {inspectRecognitionSavedViewStaging,recognitionSavedViewPlaceholder,recognitionSavedViewShape} from '../src/analyzer-recognition-saved-view-receipt.ts';
import type {RecognitionSavedView} from '../src/analyzer-recognition-saved-view-receipt.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

type Body=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type Scope=Readonly<{ownerId:string;chatId:string;chatEpoch:string;generation:string}>;
type Stored=Readonly<{result:NextRecognitionPublicationReply['result'];quota:NextRecognitionPublicationReply['quota'];id:string;
 answer:NextRecognitionPublicationReply['answer']}>;
type Reader=ReturnType<typeof recognitionPublicationReader>;
type Verified=NonNullable<Awaited<ReturnType<Reader['readPublicationHead']>>>;
const safeReplyKeys=['answer','id','quota','result'];
const safeBaseAnswer=['computedAt','generation','mode','registryVersion','revision','text'];
const denied=():never=>{throw Error('SAVED_VIEW_DIAGNOSTIC_UNVERIFIED');};
const id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const sha=/^[a-f0-9]{64}$/u;
const memoryPins=['ownerId','chatId','chatEpoch','generation','registryVersion','registryHash','semanticHash','planHash','promptHash',
 'policyVersion','certificate','dataRevision','accessRevision','erasureRevision','globalSnapshotDigest','globalRevision',
 'globalScope','timezone','anchorAt','periodStart'] as const;
const present=(v:unknown)=>v!==undefined&&v!==null;
function identicalBasis(...bases:JsonObject[]){
 return memoryPins.every(key=>present(bases[0]?.[key])&&bases.every(x=>x[key]===bases[0]![key]));
}
function frame(row:Verified){
 return {requestId:row.checkpoint.head,sourceDigest:row.recordedSourceDigest,basisDigest:row.recordedBasisDigest};
}

export function compareSavedViewOverlay(stored:Stored,visible:NextRecognitionPublicationReply,parent:NextRecognitionPublicationReply,view:RecognitionSavedView){
 const {owner,presentation}=recognitionSavedViewShape(view),loan=view==='loan_payment_interest_chart',textOnly=isRecognitionLoanExplanationView(view),pair=view===recognitionLoanPairComparisonView;
 if(!stored||!visible||!parent||!same(Object.keys(visible).sort(),safeReplyKeys)||
   !same(Object.keys(stored.answer).sort(),safeBaseAnswer)||stored.answer.text!==recognitionSavedViewPlaceholder(view)||
   !same(Object.keys(visible.answer).sort(),[...safeBaseAnswer,...(pair?['report']:textOnly?[]:['calculation']),...(loan?['presentation']:[])].sort())||
   visible.id!==stored.id||visible.id===parent.id||!same(stored.result,visible.result)||!same(stored.quota,visible.quota)||
   stored.result.status!=='planless'||stored.result.planDigest!==null||stored.result.historical!==false||
   stored.result.replayed!==false||stored.result.understandingCalls!==0||
   parent.result.status!=='ok'||parent.result.planDigest===null||parent.result.historical!==false||parent.result.replayed!==false||
   parent.result.understandingCalls!==0||
   typeof visible.answer.text!=='string'||!visible.answer.text.trim()||visible.answer.text===stored.answer.text||
   ['computedAt','generation','mode','registryVersion','revision'].some(k=>!same(Reflect.get(visible.answer,k),Reflect.get(stored.answer,k)))||
   parent.answer.generation!==visible.answer.generation||parent.answer.revision!==visible.answer.revision||
   (pair?(parent.answer.report?.sections.length!==2||
    !same(parent.answer.report.sections.map(x=>x.calculation?.kind==='loan'?x.calculation.input.payment:null),['annuity','differentiated'])||
    !same(visible.answer.report,parent.answer.report)):
    parent.answer.calculation?.kind!==owner||(textOnly?visible.answer.calculation!==undefined:!same(visible.answer.calculation,parent.answer.calculation)))||
   (loan?!same(visible.answer.presentation,presentation):visible.answer.presentation!==undefined))return false;
 return true;
}

/**
 * The caller enters the bound owner's transaction using the existing fixture
 * and has the HTTP payload, actual newest response and recorded stage sink.
 * Both current and parent must re-open via authentic storage, not forged
 * JSON, even if the answer and all numerical assertions happen to coincide.
 */
export async function inspectAuthenticSavedView(db:PoolClient,key:Uint8Array,input:{
 scope:Scope;body:Body;priorBody:Body;parentBody:Body;visible:NextRecognitionPublicationReply;parentVisible:NextRecognitionPublicationReply;
 view:RecognitionSavedView;stagesForChild:number;
}){
 const {scope,body,priorBody,parentBody,visible,parentVisible,view}=input;
 if(!scope.ownerId.startsWith('public-cash-')&&!scope.ownerId.startsWith('synthetic-loan-chart-')&&
   !scope.ownerId.startsWith('public-10a-'))return denied();
 if(![body,priorBody,parentBody].every(p=>id.test(p.id)&&id.test(p.chatId)&&id.test(p.chatEpoch)&&id.test(p.generation)&&
   p.chatId===scope.chatId&&p.chatEpoch===scope.chatEpoch&&p.generation===scope.generation&&p.globalRevision===body.globalRevision&&
   typeof p.text==='string'&&p.text.length>0&&p.text.length<=2000)||[priorBody.id,parentBody.id].includes(body.id)||input.stagesForChild!==0)
   return denied();
 await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['analyzer-chat:'+scope.ownerId+':'+scope.chatId]);
 const {rows:[row]}=await db.query(`SELECT a.conversation,t.request->'body' AS body,m.request AS visible_request,m.context,m.action_id
   FROM finance.assistant_conversation a JOIN finance.analyzer_task_request t
   ON (t.user_id,t.chat_id,t.chat_epoch,t.generation)=(a.user_id,a.chat_id,a.chat_epoch,a.generation)
   JOIN finance.analyzer_message m ON (m.user_id,m.id,m.chat_id)=(t.user_id,t.id,t.chat_id)
   WHERE (a.user_id,a.chat_id,a.chat_epoch,a.generation,t.id)=($1,$2,$3,$4,$5) AND t.state='completed'`,
  [scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,body.id]);
 const active=row?.conversation;
 if(!isRecognitionCheckpoint(active)||active.head!==body.id||!same(row.body,body)||!same(row.visible_request,body)||
   row.context!==null||row.action_id!==null)return denied();
 const pair=view===recognitionLoanPairComparisonView;
 const reader=recognitionPublicationReader(scope,key,undefined,undefined,undefined,false,pair),child=await reader.readPublicationHead(db,active);
 if(!child||child.recordedSourceDigest!==recognitionDigest(body.text)||child.hasDependencies||
   child.callState!==undefined||child.expected.checkpointHead!==priorBody.id||
   child.expected.recognitionScopeVersion!==1||child.expected.globalRevision!==body.globalRevision||child.recordedBasis.globalScope!=='unfiltered'||
   [recognitionWire.registryHash,recognitionWire.planHash,recognitionWire.semanticHash,recognitionWire.promptHash].some(h=>!sha.test(h)))
   return denied();
 const {rows:[current]}=await db.query(`SELECT w.revision::text AS data,s.epoch::text AS access,p.timezone,
  c.erasure_revision::text AS erasure FROM finance.workspace w JOIN identity.security_state s USING(user_id)
  JOIN finance.assistant_profile p USING(user_id) JOIN finance.analyzer_chat c USING(user_id)
  WHERE (w.user_id,w.generation,c.id,c.epoch)=(\$1,\$2,\$3,\$4) AND s.status='active'`,
  [scope.ownerId,scope.generation,scope.chatId,scope.chatEpoch]);
 const cycle=await analyzerCycle(db,scope.ownerId);
 if(!current||current.data!==child.expected.dataRevision||current.access!==child.expected.accessRevision||
  current.erasure!==child.expected.erasureRevision||current.timezone!==child.expected.timezone||
  !cycle||cycle.anchorExact!==child.recordedBasis.anchorAt||cycle.startExact!==child.recordedBasis.periodStart)return denied();
 await reader.guardGlobal(db,child.expected,child.inputGlobal);
 const marked=inspectRecognitionSavedViewStaging(child.stored.staged,frame(child));
 if(marked.status!=='marked_view'||marked.receipt.view!==view||marked.receipt.parent.head!==parentBody.id)return denied();
 const {receipt}=marked,childBasis=child.recordedBasis;
 const predecessor=await reader.readPublicationHead(db,{...receipt.parent,head:priorBody.id,mac:String(child.expected.checkpointMac)});
 const native=await reader.readPublicationHead(db,receipt.parent);
 if(!native||!predecessor||!identicalBasis(childBasis,predecessor.recordedBasis,native.recordedBasis)||
  childBasis.registryHash!==recognitionWire.registryHash||childBasis.semanticHash!==recognitionWire.semanticHash||
  childBasis.promptHash!==recognitionWire.promptHash||childBasis.planHash!==recognitionWire.planHash||
  child.recordedAt<predecessor.recordedAt||predecessor.recordedAt<native.recordedAt||
  predecessor.recordedSourceDigest!==recognitionDigest(priorBody.text)||native.recordedSourceDigest!==recognitionDigest(parentBody.text)||
  !same(native.stored.reply,parentVisible)||native.hasDependencies||native.callState!==undefined||
  native.stored.staged.planDigest!==receipt.parentPlanDigest||native.stored.staged.execution?.status!=='ok'||
  native.stored.staged.execution.metrics.invocations!==(pair?2:1)||native.stored.staged.execution.metrics.materializations!==0||
  native.stored.staged.execution.outputs.length!==(pair?2:1)||!compareSavedViewOverlay(child.stored.reply,visible,parentVisible,view))return denied();
 if(pair&&(predecessor.checkpoint.head!==native.checkpoint.head||!await reader.loanTermsPredecessorLive(db,native)))return denied();
 if((pair||isRecognitionLoanExplanationView(view))&&!same(visible.answer,await reader.resultExplanationAnswer(db,active,child,
  {workspace:{revision:current.data},accessRevision:current.access,erasureRevision:current.erasure,timezone:current.timezone})))return denied();
 if(predecessor.checkpoint.head!==native.checkpoint.head){
  const explained=recognitionResultExplanationOwner(view);
  if(view!=='cash_minimum_opening'&&!explained)return denied();
  const prior=inspectRecognitionSavedViewStaging(predecessor.stored.staged,frame(predecessor));
  if(prior.status!=='marked_view'||(view==='cash_minimum_opening'?prior.receipt.view!=='cash_shortage_days':
   recognitionResultExplanationOwner(prior.receipt.view)!==explained)||!same(prior.receipt.parent,native.checkpoint)||
    prior.receipt.parentPlanDigest!==receipt.parentPlanDigest||predecessor.hasDependencies||predecessor.callState!==undefined||
    predecessor.expected.checkpointHead!==native.checkpoint.head||predecessor.expected.checkpointMac!==native.checkpoint.mac)return denied();
 }
 const {rows:[accounts]}=await db.query(`SELECT
  (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=ANY($2::uuid[])) AS requests,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=ANY($2::uuid[])) AS reservations,
  (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=ANY($2::uuid[])) AS usage`,
  [scope.ownerId,[body.id,priorBody.id,parentBody.id]]);
 if(!same(accounts,{requests:0,reservations:0,usage:0}))return denied();
 return Object.freeze({view,currentScopedChild:true,nativeParentReopened:true,predecessorReopened:true,
  sameNativeCalculation:true,childRedactedAtRest:true,noNewExecutionStages:true,noProviderRows:true,financialOracle:'NOT_RUN',
  independence:'ADDITIVE_DIAGNOSTIC_ONLY'} as const);
}
