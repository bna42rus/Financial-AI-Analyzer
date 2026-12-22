import {describe,expect,it} from 'vitest';
import type {AnalyzerState,Answer,Message,PendingTask} from '../../../packages/analyzer/src/types';
import {applyAnalyzerTaskReply,appendAnalyzerRows,historicalAnalyzerAnswer,analyzerTaskMessageDisplay,hasRecognitionTranscriptDisplay,isCurrentDepositExplanationText,analyzerRetryableCodes,analyzerStaleCodes} from './analyzer-task-reply';
import {calculateFinancial} from '../../../packages/analyzer/src/calculators';
import {knownAssistantFailureText} from '../../../packages/analyzer/src/assistant-feedback';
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


it('does not render a previous verified answer while current transcript refresh is pending or unavailable',()=>{
 const workspace={generation:task.generation,revision:'10'};
 const message:Message={id:task.id,question:task.text,createdAt:answer.computedAt!,actionId:null,
  answer:{...answer,revision:'10',text:'Расходы: 350 ₽'}};
 const verified={...message,recognitionDisplay:{version:'cashneuro-recognition-transcript/1',kind:'current_verified',
  generation:task.generation,observedRevision:'10'}};
 expect(analyzerTaskMessageDisplay(verified,workspace,true)).toBe('normal');
 expect(analyzerTaskMessageDisplay(verified,workspace,false)).toBe('waiting_for_state');
 expect(analyzerTaskMessageDisplay(message,workspace,false)).toBe('normal'); // unrelated legacy transcript
});

describe('read-only recognition replay',()=>{
 const workspace={generation:task.generation,revision:'10'};
 const saved={...answer,text:'Расходы: 1 200,50 ₽.',revision:'9'};
 const display={...saved,timezone:'Europe/Moscow',text:'Сохранённый расчёт от 30.11.2026, 09:00:00 GMT+3 (Europe/Moscow). Данные изменились; расчёт не выполнялся заново.\n'+saved.text};
 const result={version:'cashneuro-recognition-checkpoint/1',status:'ok',planDigest:'a'.repeat(64),historical:true,replayed:true,
  asOfRevision:saved.revision,understandingCalls:0};
 const historical={...reply,answer:display,result};
 const previous:Message={id:task.id,question:task.text,createdAt:'2026-11-30T06:00:07.000Z',answer:saved,actionId:null};
 const sibling:Message={...previous,id:'older-id',question:'Моё другое сообщение',actionId:'confirmed',outcome:{status:'committed'}};
 const originalChat={...state.chats[0]!,messages:[sibling,previous],modifiedAt:previous.createdAt};
 const loadedState={...state,chats:[originalChat]};
 it('shows only detached text at the same message ID, without changing quota, controls or timestamps',()=>{
  const next=applyAnalyzerTaskReply(loadedState,task,historical,workspace);
  const updated=next?.chats[0];
  expect(updated?.messages[0]).toBe(sibling);
  const message=updated!.messages[1]!;
  expect(message).toEqual({...previous,answer:display});
  expect(message.answer).not.toBe(display);
  expect(Object.isFrozen(message.answer)).toBe(true);
  expect(analyzerTaskMessageDisplay(message,workspace)).toBe('historical_replay');
  expect(updated?.modifiedAt).toBe(originalChat.modifiedAt);
  expect(next?.quota).toBe(state.quota);
  expect(next?.pendingTasks?.map(p=>p.id)).toEqual(['another']);
  expect(originalChat.messages[1]).toBe(previous);
 });
 it('replaces only verified prior summary metadata with detached historical text, not a legacy query',()=>{
  const structured:Answer={...saved,query:{name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',
   filter:{from:'2026-10-01',through:'2026-10-31'}},analysis:{version:'cashneuro-analysis/1',statistic:'sum',unit:'money',
   value:'120050',sum:'120050',count:1,mean:'120050',median:null,minimum:'120050',maximum:'120050',notes:[]}};
  const currentVerified={...previous,answer:structured,recognitionDisplay:{version:'cashneuro-recognition-transcript/1',
   kind:'current_verified',generation:workspace.generation,observedRevision:saved.revision}};
  const withMessage=(m:Message)=>({...loadedState,chats:[{...originalChat,messages:[m]}]});
  const result=applyAnalyzerTaskReply(withMessage(currentVerified),task,historical,workspace);
  expect(result?.chats[0]?.messages[0]?.answer).toEqual(display);
  expect(applyAnalyzerTaskReply(withMessage({...previous,answer:structured}),task,historical,workspace)).toBeNull();
  expect(applyAnalyzerTaskReply(withMessage({...currentVerified,answer:{...structured,widget:{} as never}}),task,historical,workspace)).toBeNull();
 });
 it('can show an exact completed replay after a lost response but cannot retain it on fresh state or a different revision',()=>{
  const message=applyAnalyzerTaskReply(state,task,historical,workspace)!.chats[0]!.messages[0]!;
  expect(message.id).toBe(task.id);
  expect(message.createdAt).toBe(display.computedAt);
  expect(analyzerTaskMessageDisplay(message,workspace)).toBe('historical_replay');
  expect(analyzerTaskMessageDisplay(message,{...workspace,revision:'11'})).toBe('waiting_for_state');
  expect(analyzerTaskMessageDisplay(message,{...workspace,generation:'other'})).toBe('waiting_for_state');
  expect(analyzerTaskMessageDisplay(previous,workspace)).toBe('normal');
  expect(analyzerTaskMessageDisplay(structuredClone(message),workspace)).toBe('normal');
  const sameTextNewTask={...task,id:'new'};
  expect(applyAnalyzerTaskReply(state,sameTextNewTask,historical,workspace)).toBeNull();
 });
 it('renders only the fresh explicitly authorized server projection and drops it from cached chat use',()=>{
  const recognitionDisplay={version:'cashneuro-recognition-transcript/1',kind:'historical_read_only',
   generation:workspace.generation,observedRevision:workspace.revision};
  const verified={...previous,answer:display,recognitionDisplay};
  expect(analyzerTaskMessageDisplay(structuredClone(verified),workspace)).toBe('historical_replay');
  expect(hasRecognitionTranscriptDisplay(verified)).toBe(true);
  expect(hasRecognitionTranscriptDisplay(previous)).toBe(false);
  expect(analyzerTaskMessageDisplay(verified,{...workspace,revision:'11'})).toBe('waiting_for_state');
  expect(analyzerTaskMessageDisplay(verified,{...workspace,generation:'other'})).toBe('waiting_for_state');
  expect(analyzerTaskMessageDisplay({...verified,actionId:'no'},workspace)).toBe('waiting_for_state');
  expect(analyzerTaskMessageDisplay({...verified,answer:{...display,computedAt:'not a date'}},workspace)).toBe('waiting_for_state');
  const malformed={...verified,recognitionDisplay:{...recognitionDisplay,version:'unrecognized'}};
  expect(analyzerTaskMessageDisplay(malformed,workspace)).toBe('waiting_for_state');
  const denied={...verified,recognitionDisplay:{...recognitionDisplay,kind:'historical_unavailable'},
   answer:{mode:'unavailable' as const,registryVersion:state.registryVersion,text:'Сохранённый расчёт недоступен.'}};
  expect(analyzerTaskMessageDisplay(denied,workspace)).toBe('historical_unavailable');
  expect(analyzerTaskMessageDisplay({...denied,answer:display},workspace)).toBe('waiting_for_state');
  const current={...verified,recognitionDisplay:{...recognitionDisplay,kind:'current_verified'},answer:{...saved,revision:'10'}};
  expect(analyzerTaskMessageDisplay(current,workspace)).toBe('normal');
  expect(hasRecognitionTranscriptDisplay(current)).toBe(true);
  expect(analyzerTaskMessageDisplay(current,{...workspace,revision:'11'})).toBe('waiting_for_state');

 });
 it('does not infer a read-only replay from text, old finance result formats or a normal committed reply',()=>{
  for(const envelope of [
   {answer:display},
   {answer:display,result:{historical:true,replayed:true,status:'completed',asOfRevision:'9'}},
  ]){
   const applied=applyAnalyzerTaskReply(state,task,{...reply,...envelope},workspace);
   expect(analyzerTaskMessageDisplay(applied!.chats[0]!.messages[0]!,workspace)).toBe('normal');
   expect(applied?.quota).toBe(reply.quota);
  }
  expect(historicalAnalyzerAnswer(display,workspace)).toBe(false);
 });
 it('does not render a recognized normal acknowledgment across a live revision change before refetch',()=>{
  const current={...reply,answer:{...saved,revision:'10'},result:{...result,historical:false,replayed:false,asOfRevision:'10'}};
  const applied=applyAnalyzerTaskReply(state,task,current,workspace);
  const acknowledged=applied!.chats[0]!.messages[0]!;
  expect(analyzerTaskMessageDisplay(acknowledged,workspace)).toBe('normal');
  expect(hasRecognitionTranscriptDisplay(acknowledged)).toBe(true);
  expect(analyzerTaskMessageDisplay(acknowledged,{...workspace,revision:'11'})).toBe('waiting_for_state');
  expect(applyAnalyzerTaskReply(state,task,current,{...workspace,revision:'11'})).toBeNull();
  expect(applyAnalyzerTaskReply(state,task,{...current,result:{...current.result,asOfRevision:'9'}},workspace)).toBeNull();
  expect(applyAnalyzerTaskReply(state,task,current)).toBeNull();
 });
 it('rejects explicit replay without exact status, versions, basis, date, zone and zero calls',()=>{
  for(const changes of [{version:'cashneuro-recognition-checkpoint/2'},{replayed:false},{replayed:'true'},
   {historical:true,replayed:undefined},{historical:'true'},{historical:undefined},{status:'partial'},{understandingCalls:1},
   {asOfRevision:'8'},{planDigest:null},{planDigest:'a'.repeat(64)+'\n'}]){
   expect(applyAnalyzerTaskReply(state,task,{...historical,result:{...result,...changes}},workspace)).toBeNull();
  }
  for(const changes of [{timezone:'bad/zone'},{timezone:undefined},{mode:'ai'},{computedAt:'2026-11-30T09:00:00+03:00'},
   {revision:'10'},{generation:'other'},{registryVersion:'old'},{text:''},{proposal:{}},{query:{}},{sources:{}},{actionId:'x'}]){
   expect(applyAnalyzerTaskReply(state,task,{...historical,answer:{...display,...changes} as Answer},workspace)).toBeNull();
  }
  for(const basis of [undefined,{...workspace,revision:'9'},{...workspace,revision:'8'},{...workspace,revision:'10\n'},
   {...workspace,generation:'other'}]){
   expect(applyAnalyzerTaskReply(state,task,historical,basis)).toBeNull();
  }
  expect(applyAnalyzerTaskReply(state,{...task,chatEpoch:'changed'},historical,workspace)).toBeNull();
  expect(applyAnalyzerTaskReply(state,{...task,chatId:'other'},historical,workspace)).toBeNull();
 });
 it('never replaces an existing action, a different immutable message, or an actionable old response',()=>{
  const query={name:'query_finances' as const,metric:'expenses' as const,grouping:'none' as const,comparison:'none' as const,filter:{}};
  for(const existing of [{...previous,actionId:'confirmed'},{...previous,outcome:{status:'committed'}},
   {...previous,question:'Не тот текст'},{...previous,answer:{...saved,query}},{...previous,answer:{...saved,revision:'8'}},
   {...previous,answer:{...saved,computedAt:'2026-11-30T06:00:01.000Z'}}]){
   const live={...loadedState,chats:[{...originalChat,messages:[existing]}]};
   expect(applyAnalyzerTaskReply(live,task,historical,workspace)).toBeNull();
   expect(live.chats[0]?.messages[0]).toBe(existing);
  }
 });
});

it('keeps an incompatible clarification answer editable instead of retrying it',()=>{
 const code='ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE';
 expect(knownAssistantFailureText(code)).toMatch(/только условие.*по образцу/u);
 expect(analyzerRetryableCodes.has(code)).toBe(false);
 expect(analyzerStaleCodes.has(code)).toBe(false);
});

it('keeps the complete untyped share draft editable, with no silent retry or stale-state cancellation',()=>{
 const code='ANALYZER_SHARE_NAME_ROLE_REQUIRED';
 expect(knownAssistantFailureText(code)).toMatch(/категория, продавец или счёт.*исходном вопросе.*целиком/u);
 expect(analyzerRetryableCodes.has(code)).toBe(false);expect(analyzerStaleCodes.has(code)).toBe(false);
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


describe('deposit explanation uses only the signed transcript view for text-only display',()=>{
 const workspace={generation:task.generation,revision:'10'};
 const calculation=calculateFinancial({kind:'deposit',principalRubles:'1000',annualRatePercent:'12',months:2,capitalization:true});
 const current={...answer,revision:workspace.revision,calculation};
 const result={version:'cashneuro-recognition-checkpoint/1',status:'planless',planDigest:null,historical:false,replayed:false,
  asOfRevision:workspace.revision,understandingCalls:0};
 const m:Message={id:task.id,question:task.text,createdAt:answer.computedAt!,answer:current,actionId:null};
 const d={version:'cashneuro-recognition-transcript/1',kind:'current_verified',generation:workspace.generation,observedRevision:workspace.revision};
 it('waits for the authorized transcript rather than minting an explanation marker from a planless task',()=>{
  expect(applyAnalyzerTaskReply(state,task,{...reply,answer:current,result},workspace)).toBeNull();
  const normal=applyAnalyzerTaskReply(state,task,{...reply,answer:current,result:{...result,status:'ok',planDigest:'a'.repeat(64)}},workspace)!;
  expect(normal.chats[0]!.messages[0]!.answer.calculation).toBe(calculation);
  expect(isCurrentDepositExplanationText(normal.chats[0]!.messages[0]!,workspace)).toBe(false);
 });
 it('only a current verified deposit display marker suppresses the native chart and details',()=>{
  const marked={...m,recognitionDisplay:{...d,presentation:'deposit_explanation_text'}};
  expect(isCurrentDepositExplanationText(marked,workspace)).toBe(true);
  const regular={...m,recognitionDisplay:d};
  expect(isCurrentDepositExplanationText(regular,workspace)).toBe(false);
  expect(isCurrentDepositExplanationText(m,workspace)).toBe(false);
  expect(isCurrentDepositExplanationText(marked,{...workspace,revision:'11'})).toBe(false);
  const historical={...marked,recognitionDisplay:{...marked.recognitionDisplay,kind:'historical_unavailable'}};
  expect(isCurrentDepositExplanationText(historical,workspace)).toBe(false);
  expect(isCurrentDepositExplanationText({...marked,actionId:'changed'},workspace)).toBe(false);
  const loan={...marked,answer:{...current,calculation:calculateFinancial({kind:'loan',principalRubles:'1000',annualRatePercent:'12',months:2,payment:'annuity'})}};
  expect(isCurrentDepositExplanationText(loan,workspace)).toBe(false);
 });
});
