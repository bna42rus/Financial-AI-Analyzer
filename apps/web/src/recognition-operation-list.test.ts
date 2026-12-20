import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,test} from 'vitest';
import type {AnalyzerState,Message,PendingTask} from '../../../packages/analyzer/src/types';
import {applyAnalyzerTaskReply} from './analyzer-task-reply';
import {RecognitionOperationList} from './RecognitionOperationList';
const workspace={generation:'synthetic-workspace',revision:'8'};
const list={version:'cashneuro-recognition-operation-list/1',metric:'expenses',from:'2026-10-01',through:'2026-10-31',rows:[
 {day:'2026-10-30',contributionMinor:'34100'}, {day:'2026-10-29',contributionMinor:'-10100'},
 {day:'2026-10-29',contributionMinor:'0'}, {day:'2026-10-29',contributionMinor:'0'}]};
const m={id:'private-trace-message',question:'Список операций',actionId:null,createdAt:'2026-12-20T14:00:00.000Z',
 answer:{mode:'deterministic' as const,text:'hidden, untrusted text 500 ₽',registryVersion:'test',computedAt:'2026-12-20T14:00:00.000Z',
  ...workspace,operationList:list},recognitionDisplay:{version:'cashneuro-recognition-transcript/1',kind:'current_verified',
  generation:workspace.generation,observedRevision:workspace.revision}};
const render=(message:Message=m,basis=workspace,verifiedReload=true)=>renderToStaticMarkup(createElement(RecognitionOperationList,{message,workspace:basis,verifiedReload}));
const withList=(operationList:unknown)=>({...m,answer:{...m.answer,operationList}});
const fallback='Полный список операций не подтверждён.';

test('current server state renders only dates and signed RUB contributions without repeat merging or controls',()=>{
 const html=render();expect(html).toContain('<caption>Операции, учтённые в расходах</caption>');
 expect(html).toContain('<th scope="col">Дата</th><th scope="col">Вклад в расходы</th>');
 expect(html).toContain('30.10.2026');expect(html).toContain('341,00 ₽');expect(html).toContain('−101,00 ₽');
 expect(html.match(/<time /gu)).toHaveLength(4);expect(html.match(/>0,00 ₽/gu)).toHaveLength(2);
 expect(html).not.toMatch(/<button|<a[ >]|data-operation|private-trace|cashneuro-recognition|500 ₽|hidden/u);
 expect(render(withList({...list,metric:'income'}))).toContain('Вклад в доходы');
});
test('all 50 whole rows or a verified empty list render; 51 never gets a prefix',()=>{
 const row={day:'2026-10-31',contributionMinor:'9223372036854775808'};
 expect(render(withList({...list,rows:Array(50).fill(row)})).match(/<time /gu)).toHaveLength(50);
 const empty=render(withList({...list,rows:[]}));expect(empty).toContain('нет операций');expect(empty).not.toContain('<table');
 const oversized=render(withList({...list,rows:Array(51).fill(row)}));expect(oversized).toContain(fallback);expect(oversized).not.toMatch(/<table|₽|нет операций/u);
});
test('no rows or prose from an unverified, superseded, historical, reloading or malformed message',()=>{
 const {recognitionDisplay:_,...legacy}=m,row=list.rows[0]!;
 for(const html of [render(legacy),render(m,{...workspace,revision:'9'}),render(m,{...workspace,generation:'other'}),render(m,workspace,false),
  render({...m,actionId:'private'}),render({...m,recognitionDisplay:{...m.recognitionDisplay,kind:'historical_read_only'}} as Message),
  render({...m,recognitionDisplay:{...m.recognitionDisplay,kind:'historical_unavailable'}} as Message),
  render({...m,answer:{...m.answer,query:{}}} as unknown as Message),render(withList({...list,version:'future'})),render(withList({...list,totalMinor:'23'})),
  render(withList({...list,rows:[...list.rows].reverse()})),...[
   {day:'2026-10-32'},{day:'2026-11-01'},{contributionMinor:'-0'},{contributionMinor:'1,50'},{contributionMinor:'1'.repeat(24)},{operationId:'private'},
  ].map(patch=>render(withList({...list,rows:[{...row,...patch},...list.rows.slice(1)]})))]){
  expect(html).toContain(fallback);expect(html).not.toMatch(/<table|₽|private|hidden|нет операций/u);
 }
});
test('task and historical replay responses cannot optimistically mount typed operation rows',()=>{
 const q={available:true,limit:10,used:1,remaining:9,periodStart:null,resetAt:null,warning:null};
 const task:PendingTask={id:m.id,chatId:'chat',chatEpoch:'epoch',generation:workspace.generation,globalRevision:0,text:m.question};
 const state:AnalyzerState={registryVersion:'test',providerAvailable:true,quota:q,chats:[{id:task.chatId,chatEpoch:task.chatEpoch,
  title:'Test',pinned:false,createdAt:m.createdAt,modifiedAt:m.createdAt,messages:[]}],pendingTasks:[task]};
 for(const [historical,replayed] of [[false,false],[false,true],[true,true]]){
  expect(applyAnalyzerTaskReply(state,task,{id:m.id,answer:m.answer,quota:q,result:{version:'cashneuro-recognition-checkpoint/1',
   status:'ok',planDigest:'a'.repeat(64),historical,replayed,asOfRevision:workspace.revision,understandingCalls:0}},workspace)).toBeNull();
 }
});
