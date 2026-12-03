import type {AnalyzerState,Answer,PendingTask,Quota} from '../../../packages/analyzer/src/types';

type TaskReply={id:string;answer:Answer;quota:Quota};

/** Render a committed response while the full chat state refreshes. */
export function applyAnalyzerTaskReply<T extends AnalyzerState>(state:T,task:PendingTask,reply:TaskReply):T|null{
 const chat=state.chats.find(c=>c.id===task.chatId&&c.chatEpoch===task.chatEpoch);
 if(!chat||reply?.id!==task.id||!reply.quota||!reply.answer||typeof reply.answer.text!=='string')return null;
 const createdAt=reply.answer.computedAt;
 if(!createdAt||reply.answer.generation!==task.generation||reply.answer.registryVersion!==state.registryVersion)return null;
 const messages=chat.messages.some(m=>m.id===task.id)?chat.messages:
  [...chat.messages,{id:task.id,question:task.text,answer:reply.answer,createdAt,actionId:null}];
 const updated={...chat,messages,modifiedAt:createdAt>chat.modifiedAt?createdAt:chat.modifiedAt};
 return {...state,chats:state.chats.map(c=>c===chat?updated:c),quota:reply.quota,
  pendingTasks:state.pendingTasks?.filter(p=>p.id!==task.id)};
}
