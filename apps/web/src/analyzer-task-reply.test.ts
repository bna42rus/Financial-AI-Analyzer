import {describe,expect,it} from 'vitest';
import type {AnalyzerState,Answer,PendingTask} from '../../../packages/analyzer/src/types';
import {applyAnalyzerTaskReply,appendAnalyzerRows,historicalAnalyzerAnswer,analyzerRetryableCodes,analyzerStaleCodes} from './analyzer-task-reply';
import type {OverviewPoint} from '../../../packages/finance-core/src/overview';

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


it('distinguishes frozen historical results from current or hypothetical answers',()=>{
 const workspace={generation:'workspace',revision:'2'},query={name:'query_finances' as const,metric:'expenses' as const,grouping:'none' as const,comparison:'none' as const,filter:{}};
 expect(historicalAnalyzerAnswer({...answer,query,revision:'1'},workspace)).toBe(true);
 expect(historicalAnalyzerAnswer({...answer,query,revision:'2'},workspace)).toBe(false);
 expect(historicalAnalyzerAnswer({...answer,query,generation:'other',revision:'2'},workspace)).toBe(true);
 expect(historicalAnalyzerAnswer({...answer,revision:'1'},workspace)).toBe(false);
 expect(applyAnalyzerTaskReply(state,task,{...reply,answer:{...answer,computedAt:'not-a-date'}})).toBeNull();
});
it('accepts only contiguous non-overlapping pages of the saved result',()=>{
 const point=(key:string):OverviewPoint=>({key,label:key,values:{expenses:'100'},previous:{},filter:{},previousFilter:null});
 const first=[point('a')],b=point('b'),c=point('c');
 expect(appendAnalyzerRows(first,3,1,{points:[b],total:3,nextOffset:2})).toEqual({points:[...first,b],nextOffset:2});
 expect(appendAnalyzerRows([...first,b],3,2,{points:[c],total:3,nextOffset:null})).toEqual({points:[...first,b,c],nextOffset:null});
 for(const page of [{points:[b],total:4,nextOffset:2},{points:[b],total:3,nextOffset:null},{points:first,total:3,nextOffset:2},{points:[b,b],total:3,nextOffset:null},{points:[],total:3,nextOffset:1}])expect(appendAnalyzerRows(first,3,1,page)).toBeNull();
 expect(first).toHaveLength(1);
 expect(analyzerRetryableCodes.has('ASSISTANT_DELIVERY_UNKNOWN')).toBe(true);
 expect(analyzerStaleCodes.has('AI_STATE_CHANGED')).toBe(true);
});
