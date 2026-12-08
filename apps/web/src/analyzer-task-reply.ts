import type {AnalyzerState,Answer,PendingTask,Quota} from '../../../packages/analyzer/src/types';
import type {OverviewPoint} from '../../../packages/finance-core/src/overview';

type TaskReply={id:string;answer:Answer;quota:Quota};

/** Render a committed response while the full chat state refreshes. */
export function applyAnalyzerTaskReply<T extends AnalyzerState>(state:T,task:PendingTask,reply:TaskReply):T|null{
 const chat=state.chats.find(c=>c.id===task.chatId&&c.chatEpoch===task.chatEpoch);
 if(!chat||reply?.id!==task.id||!reply.quota||!reply.answer||typeof reply.answer.text!=='string')return null;
 const createdAt=reply.answer.computedAt;
 if(typeof createdAt!=='string'||!Number.isFinite(Date.parse(createdAt))||reply.answer.generation!==task.generation||reply.answer.registryVersion!==state.registryVersion)return null;
 const messages=chat.messages.some(m=>m.id===task.id)?chat.messages:
  [...chat.messages,{id:task.id,question:task.text,answer:reply.answer,createdAt,actionId:null}];
 const updated={...chat,messages,modifiedAt:createdAt>chat.modifiedAt?createdAt:chat.modifiedAt};
 return {...state,chats:state.chats.map(c=>c===chat?updated:c),quota:reply.quota,
  pendingTasks:state.pendingTasks?.filter(p=>p.id!==task.id)};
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
