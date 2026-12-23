import type {AnalyzerState,Answer,Message,PendingTask,Quota} from '../../../packages/analyzer/src/types';
import type {OverviewPoint} from '../../../packages/finance-core/src/overview';

export type TaskReply={id:string;answer:Answer;quota:Quota;result?:unknown};
type LiveWorkspace=Readonly<{generation:string;revision:string}>;
const recognitionCheckpoint='cashneuro-recognition-checkpoint/1';
const transcriptVersion='cashneuro-recognition-transcript/1';
const recognitionStatuses=new Set(['ok','partial','unavailable','planless']);
const revisionPattern=/^(?:0|[1-9][0-9]*)$(?![\s\S])/u;
const revisionPrecedes=(old:string,live:string)=>old.length<live.length||old.length===live.length&&old<live;
const planDigestPattern=/^[a-f0-9]{64}$/u;
const textFields=new Set(['mode','registryVersion','generation','revision','computedAt','timezone','text']);
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
// Only locally constructed messages from an authorized task reply carry this marker.
// It is neither serialized nor put in chatCache; a new authoritative row replaces it.
const historicalReplays=new WeakMap<Message,LiveWorkspace>();

export function claimsHistoricalRecognitionReplay(result:unknown):boolean{
 // R11 legacy replies have no wire version. Leave their separate display behavior intact.
 return record(result)&&(
  result.version===recognitionCheckpoint&&result.historical!==false||
  result.version!==undefined&&result.historical===true);
}

function historicalTextAnswer(answer:Answer,basis:LiveWorkspace):boolean{
 if(!record(answer)||Reflect.ownKeys(answer).some(k=>typeof k!=='string'||!textFields.has(k))||
   answer.mode!=='deterministic'||typeof answer.text!=='string'||!answer.text.trim()||
   typeof answer.registryVersion!=='string'||!answer.registryVersion||
   typeof answer.timezone!=='string'||!answer.timezone||typeof answer.computedAt!=='string'||
   typeof answer.revision!=='string'||!revisionPattern.test(answer.revision)||!revisionPattern.test(basis.revision)||
   !revisionPrecedes(answer.revision,basis.revision)||answer.generation!==basis.generation)return false;
 try{
  return new Date(answer.computedAt).toISOString()===answer.computedAt&&
   !!new Intl.DateTimeFormat('ru-RU',{timeZone:answer.timezone});
 }catch{return false;}
}

function hasDetachableRecognitionSummary(message:Message):boolean{
 const p=(message as Message&{recognitionDisplay?:unknown}).recognitionDisplay;
 const {query,analysis}=message.answer;
 return record(p)&&p.version===transcriptVersion&&p.kind==='current_verified'&&
  p.generation===message.answer.generation&&p.observedRevision===message.answer.revision&&
  query?.name==='query_finances'&&query.grouping==='none'&&query.comparison==='none'&&
  (query.metric==='income'||query.metric==='expenses')&&analysis?.version==='cashneuro-analysis/1'&&
  analysis.statistic==='sum'&&analysis.unit==='money';
}

function historicalReplayAnswer(reply:TaskReply,basis:LiveWorkspace|undefined):Readonly<Answer>|null{
 const {result,answer}=reply;
 if(!basis||!record(result)||result.version!==recognitionCheckpoint||
   result.historical!==true||result.replayed!==true||result.status!=='ok'||result.understandingCalls!==0||
   typeof result.planDigest!=='string'||result.planDigest.length!==64||!planDigestPattern.test(result.planDigest)||
   result.asOfRevision!==answer.revision||!historicalTextAnswer(answer,basis))return null;
 // Make a text-only detached copy; result/plan data never enter the transcript or controls.
 return Object.freeze({text:answer.text,mode:answer.mode,computedAt:answer.computedAt,timezone:answer.timezone,
  registryVersion:answer.registryVersion,generation:answer.generation,revision:answer.revision});
}

export function hasRecognitionTranscriptDisplay(message:Message):boolean{
 return Object.hasOwn(message,'recognitionDisplay')||historicalReplays.has(message);
}

export function analyzerTaskMessageDisplay(message:Message,basis:LiveWorkspace,currentReadAvailable=true):
 'normal'|'historical_replay'|'historical_unavailable'|'waiting_for_state'{
 // A statement may be withdrawn without changing the UI's workspace revision.
 // Once refresh starts, its former success cannot authorize rendering amounts.
 if(!currentReadAvailable&&hasRecognitionTranscriptDisplay(message))return 'waiting_for_state';
 const replay=historicalReplays.get(message);
 if(replay)return replay.generation===basis.generation&&replay.revision===basis.revision?'historical_replay':'waiting_for_state';
 if(!hasRecognitionTranscriptDisplay(message))return 'normal';
 const projected=(message as Message&{recognitionDisplay?:unknown}).recognitionDisplay;
 if(!record(projected)||projected.version!==transcriptVersion||
   projected.generation!==basis.generation||projected.observedRevision!==basis.revision||
   message.actionId!==null||message.outcome!=null)return 'waiting_for_state';
 if(projected.kind==='current_verified'&&record(message.answer)&&typeof message.answer.text==='string'&&
   message.answer.generation===basis.generation&&message.answer.revision===basis.revision)return 'normal';
 if(projected.kind==='historical_read_only'&&historicalTextAnswer(message.answer,basis))return 'historical_replay';
 if(projected.kind==='historical_unavailable'&&record(message.answer)&&message.answer.mode==='unavailable'&&
   typeof message.answer.text==='string'&&message.answer.text.trim()&&typeof message.answer.registryVersion==='string'&&
   Reflect.ownKeys(message.answer).every(k=>k==='mode'||k==='text'||k==='registryVersion'))return 'historical_unavailable';
 return 'waiting_for_state';
}

/** Display-only state-server marker, never inferred from prose or local
 * calculation data. Expiry disables it together with the whole projection. */
export function isCurrentDepositExplanationText(message:Message,basis:LiveWorkspace):boolean{
 const d=(message as Message&{recognitionDisplay?:unknown}).recognitionDisplay,a=message.answer;
 return record(d)&&d.presentation==='deposit_explanation_text'&&d.kind==='current_verified'&&
  analyzerTaskMessageDisplay(message,basis)==='normal'&&a.mode==='deterministic'&&a.calculation?.kind==='deposit'&&
  ![a.query,a.analysis,a.result,a.widget,a.report,a.sources,a.proposal].some(v=>v!==undefined);
}

/** Render a committed response while the full chat state refreshes. Historical
 * replay is the sole read-only exception: it does not advance quota/state and
 * the label lasts only until the live workspace or transcript is refreshed. */
export function applyAnalyzerTaskReply<T extends AnalyzerState>(state:T,task:PendingTask,reply:TaskReply,basis?:LiveWorkspace):T|null{
 const chat=state.chats.find(c=>c.id===task.chatId&&c.chatEpoch===task.chatEpoch);
 if(!chat||reply?.id!==task.id||!reply.quota||!reply.answer||typeof reply.answer.text!=='string')return null;
 // A newly posted or replayed list must not remain as an optimistic overlay:
 // only the state endpoint reopens the list and its active signed sources.
 // Structured, noncommittable proposals also require a live signed state
 // reload. Never optimistically hand their intent to the legacy action UI.
 if(Object.hasOwn(reply.answer,'operationList')||Object.hasOwn(reply.answer,'recognitionStructuredPreview'))return null;
 const createdAt=reply.answer.computedAt;
 if(typeof createdAt!=='string'||!Number.isFinite(Date.parse(createdAt))||reply.answer.generation!==task.generation||reply.answer.registryVersion!==state.registryVersion)return null;
 const index=chat.messages.findIndex(m=>m.id===task.id),existing=chat.messages[index];
 const update=(messages:Message[],modifiedAt:string,quota:Quota)=>({...state,
  chats:state.chats.map(c=>c===chat?{...chat,messages,modifiedAt}:c),quota,
  pendingTasks:state.pendingTasks?.filter(p=>p.id!==task.id)});
 if(claimsHistoricalRecognitionReplay(reply.result)){
  const display=historicalReplayAnswer(reply,basis);
  if(!display||!basis)return null;
  if(existing&&(existing.actionId!==null||existing.outcome!=null||existing.question!==task.text||
   existing.answer.mode!=='deterministic'||existing.answer.computedAt!==display.computedAt||
   existing.answer.registryVersion!==display.registryVersion||existing.answer.generation!==display.generation||
   existing.answer.revision!==display.revision||existing.answer.timezone!==undefined&&existing.answer.timezone!==display.timezone||
   Reflect.ownKeys(existing.answer).some(k=>typeof k!=='string'||!textFields.has(k)&&
    !((k==='query'||k==='analysis')&&hasDetachableRecognitionSummary(existing)))))return null;
  const message:Message=Object.freeze({id:task.id,question:task.text,answer:display,createdAt:existing?.createdAt??createdAt,actionId:null});
  historicalReplays.set(message,{generation:basis.generation,revision:basis.revision});
  const messages=existing?chat.messages.map((m,i)=>i===index?message:m):[...chat.messages,message];
  return update(messages,chat.modifiedAt,state.quota);
 }
 const baseMessage:Message=existing??{id:task.id,question:task.text,answer:reply.answer,createdAt,actionId:null};
 let message:Message&{recognitionDisplay?:Record<string,string>}=baseMessage;
 if(record(reply.result)&&reply.result.version===recognitionCheckpoint){
  // A planless deposit overlay may only display after the state endpoint
  // reopens the signed view. Never mint its text-only marker here.
  if(reply.result.status==='planless'&&reply.answer.calculation?.kind==='deposit')return null;
  // The committed Recognition response is authoritative only at the data
  // revision that actually calculated it. Do not optimistically display old
  // numbers as current while the matching analyzer-state request is in flight.
  if(!basis||reply.result.historical!==false||typeof reply.result.replayed!=='boolean'||
    typeof reply.result.status!=='string'||!recognitionStatuses.has(reply.result.status)||
    reply.result.asOfRevision!==basis.revision||reply.answer.revision!==basis.revision||reply.answer.generation!==basis.generation||
    !revisionPattern.test(basis.revision)||new Date(createdAt).toISOString()!==createdAt||reply.answer.proposal!==undefined||
    baseMessage.answer.revision!==basis.revision||baseMessage.answer.generation!==basis.generation||
    baseMessage.question!==task.text||baseMessage.answer.computedAt!==createdAt||baseMessage.actionId!==null||baseMessage.outcome!=null)return null;
  message={...baseMessage,answer:reply.answer,recognitionDisplay:{version:transcriptVersion,kind:'current_verified',
    generation:basis.generation,observedRevision:basis.revision}};
 }
 const messages=existing?(message===existing?chat.messages:chat.messages.map((m,i)=>i===index?message:m)):[...chat.messages,message];
 return update(messages,createdAt>chat.modifiedAt?createdAt:chat.modifiedAt,reply.quota);
}


export function historicalAnalyzerAnswer(answer:Answer,workspace:{generation:string;revision:string}):boolean{
 return !!(answer.query||answer.report||answer.proposal)&&
  (!!answer.generation&&answer.generation!==workspace.generation||!!answer.revision&&answer.revision!==workspace.revision);
}

/** Page data belongs to a frozen visible prefix, not to the current ledger. */
export function appendAnalyzerRows(points:OverviewPoint[],total:number,offset:number,page:{points:OverviewPoint[];nextOffset:number|null;total:number}){
 if(!page||!Array.isArray(page.points)||page.total!==total||offset!==points.length||offset>=total||!page.points.length||page.points.length>50)return null;
 const keys=new Set(points.map(p=>p.key));
 for(const p of page.points){if(!p||typeof p.key!=='string'||!p.key||keys.has(p.key)||typeof p.label!=='string'||!p.filter||!p.values||!p.previous)return null;keys.add(p.key);}
 const end=offset+page.points.length;
 if(end>total||page.nextOffset!==(end===total?null:end))return null;
 return {points:[...points,...page.points],nextOffset:page.nextOffset};
}

export const analyzerRetryableCodes=new Set(['NETWORK_ERROR','AI_REQUEST_IN_PROGRESS','AI_DELIVERY_UNKNOWN','ASSISTANT_DELIVERY_UNKNOWN','AI_COST_RECONCILIATION_REQUIRED','ASSISTANT_REQUEST_IN_PROGRESS']);
export const analyzerStaleCodes=new Set(['AI_CONTEXT_CHANGED','AI_STATE_CHANGED','AI_QUOTA_PERIOD_CHANGED','AI_REQUEST_CHANGED','AI_CHAT_PROTOCOL_CHANGED','FINANCE_CHANGED','GENERATION_CHANGED']);
