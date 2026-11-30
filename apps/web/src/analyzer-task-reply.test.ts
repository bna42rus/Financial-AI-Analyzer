import {describe,expect,it} from 'vitest';
import type {AnalyzerState,Answer,PendingTask} from '../../../packages/analyzer/src/types';
import {applyAnalyzerTaskReply} from './analyzer-task-reply';

const task:PendingTask={id:'one',chatId:'chat',chatEpoch:'epoch',generation:'workspace',globalRevision:0,text:'Расходы за октябрь'};
const quota={available:true,limit:10,used:2,remaining:8,periodStart:null,resetAt:null,warning:null};
const answer:Answer={mode:'deterministic',text:'Готово',computedAt:'2026-11-30T06:00:00.000Z',generation:'workspace',registryVersion:'test'};
const reply={id:task.id,answer,quota};
const state:AnalyzerState={registryVersion:'test',providerAvailable:true,quota:{...quota,used:1},pendingTasks:[task,{...task,id:'another'}],chats:[
 {id:task.chatId,chatEpoch:task.chatEpoch,pinned:false,title:'Диалог',createdAt:'2026-11-01T00:00:00.000Z',modifiedAt:'2026-11-01T00:00:00.000Z',messages:[]},
]};
describe('committed analyzer reply',()=>{
 it('shows the answer and quota before the chat refresh',()=>{
  const next=applyAnalyzerTaskReply(state,task,reply);
  expect(next?.chats[0]?.messages).toEqual([{id:task.id,question:task.text,createdAt:answer.computedAt,answer,actionId:null}]);
  expect(next?.quota).toEqual(quota);
  expect(next?.pendingTasks?.map(p=>p.id)).toEqual(['another']);
  expect(state.chats[0]?.messages).toEqual([]);
 });
 it('preserves an existing confirmed action on retry and refuses a stale response',()=>{
  const current={...state,chats:[{...state.chats[0]!,messages:[{id:task.id,question:task.text,createdAt:answer.computedAt!,answer,actionId:'confirmed'}]}]};
  expect(applyAnalyzerTaskReply(current,task,reply)?.chats[0]?.messages.map(m=>m.actionId)).toEqual(['confirmed']);
  expect(applyAnalyzerTaskReply(state,{...task,chatEpoch:'changed'},reply)).toBeNull();
  expect(applyAnalyzerTaskReply(state,task,{...reply,answer:{...answer,generation:'old'}})).toBeNull();
 });
});
