import {lstatSync,readFileSync} from 'node:fs';
import {novelCases} from './analyzer-live-novel-cases.ts';

type Chat={id:string;chatEpoch:string;title:string;pinned:boolean;createdAt:string;modifiedAt:string;
 messages:{id:string;question:string;actionId:string|null;answer?:{notice?:{code?:string}}}[]};
type ChatState={chats:Chat[]};
type Post=(path:string,body:unknown)=>Promise<any>;
const chatLimit=100;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const recordPrefix='RESULT_JSON ';

export async function makeRoutingChatRoom(post:Post,state:ChatState,authorizedEmail:string,sessionEmail:unknown){
 if(typeof sessionEmail!=='string'||sessionEmail.toLowerCase()!==authorizedEmail.toLowerCase())
  throw Error('ROUTING_ACCOUNT_MISMATCH');
 const required=4;
 if(!Array.isArray(state.chats)||state.chats.length>chatLimit||
  state.chats.some(chat=>typeof chat?.id!=='string'||!uuid.test(chat.id)))
  throw Error('ROUTING_CHAT_LIST_INVALID');
 const ids=new Set(state.chats.map(chat=>chat.id));
 if(ids.size!==state.chats.length)throw Error('ROUTING_CHAT_LIST_INVALID');
 console.log('ROUTING_CHAT_SLOTS '+JSON.stringify({used:ids.size,limit:chatLimit,required}));
 if(ids.size<=chatLimit-required)return;
 if(ids.size!==chatLimit)throw Error('ROUTING_CHAT_SLOTS_REQUIRED');

 let deleted=0;
 let waitedForRateLimit=false;
 try{
  for(const id of ids){
   const body={id,delete:true};
   let reply;
   try{
    reply=await post('/finance/analyzer-chat',body);
   }catch(error){
    if(!(error instanceof Error)||error.message!=='RATE_LIMITED'||waitedForRateLimit)throw error;
    waitedForRateLimit=true;
    console.log('ROUTING_CHAT_RATE_LIMIT: waiting 60 seconds before resuming');
    await new Promise(resolve=>setTimeout(resolve,60_000));
    reply=await post('/finance/analyzer-chat',body);
   }
   if(reply.id!==id||reply.deleted!==true)throw Error('ROUTING_CHAT_NOT_REMOVED');
   deleted++;
  }
 }finally{
  console.log('ROUTING_CHAT_CLEANUP '+JSON.stringify({requested:ids.size,confirmed:deleted}));
 }
 const after=await post('/finance/analyzer-state',{});
 if(!Array.isArray(after.chats)||after.chats.length!==0)throw Error('ROUTING_CHAT_CLEANUP_NOT_EMPTY');
}

export async function resumeTestChats(post:Post,state:ChatState,requestId:string,firstChatId:string){
 const first=state.chats.find(chat=>chat.id===firstChatId);
 if(!first||!uuid.test(requestId)||!uuid.test(firstChatId))throw Error('RETEST_ANCHOR_MISSING');
 const since=Date.parse(first.createdAt),through=Date.parse(first.modifiedAt);
 if(!Number.isFinite(since)||!Number.isFinite(through)||since>through)throw Error('RETEST_CHAT_TIME_INVALID');
 const selected:Chat[]=[];
 const cases=await novelCases(async title=>{
  const matches=state.chats.filter(chat=>{
   const at=Date.parse(chat.createdAt);
   return chat.title===title&&at>=since&&at<=through;
  });
  const chat=matches[0];
  if(matches.length!==1||chat.pinned||!uuid.test(chat.id)||!uuid.test(chat.chatEpoch))throw Error('RETEST_CHAT_NOT_UNIQUE');
  selected.push(chat);
  return {chatId:chat.id,chatEpoch:chat.chatEpoch};
 },false);
 const opening=cases[0];
 if(selected[0]?.id!==firstChatId||opening?.name!=='new-deposit-topup')throw Error('RETEST_ANCHOR_SCOPE_INVALID');
 for(const original of selected){
  const reply=await post('/finance/analyzer-state',{chatId:original.id}) as ChatState;
  const chat=reply.chats.find(value=>value.id===original.id);
  if(!chat||chat.pinned||chat.title!==original.title||chat.chatEpoch!==original.chatEpoch||
    chat.modifiedAt!==original.modifiedAt)throw Error('RETEST_CHAT_CHANGED');
  if(chat.id===firstChatId){
   const failedOpening=chat.messages.every(message=>uuid.test(message.id)&&message.question===opening.text&&
    message.actionId===null&&message.answer?.notice?.code==='ASSISTANT_DELIVERY_UNKNOWN');
   if(chat.messages.at(-1)?.id!==requestId||!failedOpening)throw Error('RETEST_CHAT_HAS_OTHER_MESSAGES');
  }else if(chat.messages.length!==0)throw Error('RETEST_CHAT_HAS_OTHER_MESSAGES');
 }
 console.log('RETEST_RESUME '+JSON.stringify({chats:selected.length,cases:cases.length}));
 return cases;
}

export async function resumeFailedTestCases(post:Post,state:ChatState,path:string){
 const info=lstatSync(path);
 if(!info.isFile()||info.size>2_000_000)throw Error('RETEST_RESULT_LOG_INVALID');
 const log=readFileSync(path,'utf8');
 if(!/^RESULT: 29\/41; tested 33, failures 4, not run 8;/mu.test(log))throw Error('RETEST_RESULT_LOG_INVALID');
 const rows=new Map<string,{requestId:string;ok:boolean}>(),ids=new Set<string>();
 for(const line of log.split('\n')){
  if(!line.startsWith(recordPrefix))continue;
  const entry=JSON.parse(line.slice(recordPrefix.length));
  if(typeof entry.case!=='string'||typeof entry.ok!=='boolean'||typeof entry.requestId!=='string'||
     !uuid.test(entry.requestId)||ids.has(entry.requestId)||rows.has(entry.case))throw Error('RETEST_RESULT_LOG_INVALID');
  rows.set(entry.case,entry);ids.add(entry.requestId);
 }
 const planned=await novelCases(async title=>({chatId:title,chatEpoch:'plan'}),false);
 const targets=planned.filter(c=>rows.get(c.name)?.ok!==true);
 const failures=targets.filter(c=>rows.has(c.name));
 if(rows.size!==33||targets.length!==12||failures.length!==4)throw Error('RETEST_TARGET_SET_INVALID');
 const chats=new Map<string,{chatId:string;chatEpoch:string}>();
 for(const target of failures){
  const title=target.chat.chatId;
  const expected=planned.filter(c=>c.chat.chatId===title&&rows.has(c.name));
  if(chats.has(title)||expected.at(-1)?.name!==target.name)throw Error('RETEST_TARGET_SET_INVALID');
  const candidates=state.chats.filter(chat=>chat.title===title&&!chat.pinned&&uuid.test(chat.id)&&uuid.test(chat.chatEpoch));
  for(const candidate of candidates){
   const reply=await post('/finance/analyzer-state',{chatId:candidate.id}) as ChatState;
   const chat=reply.chats.find(value=>value.id===candidate.id);
   if(!chat||chat.pinned||chat.title!==title||chat.chatEpoch!==candidate.chatEpoch||chat.modifiedAt!==candidate.modifiedAt||
     chat.messages.length!==expected.length)continue;
   if(!chat.messages.every((message,i)=>message.id===rows.get(expected[i]!.name)?.requestId&&
      message.question===expected[i]!.text&&message.actionId===null))continue;
   if(chats.has(title))throw Error('RETEST_CHAT_NOT_UNIQUE');
   chats.set(title,{chatId:chat.id,chatEpoch:chat.chatEpoch});
  }
  if(!chats.has(title))throw Error('RETEST_TARGET_CHAT_CHANGED');
 }
 const selected=targets.map(c=>{
  const chat=chats.get(c.chat.chatId);
  if(!chat)throw Error('RETEST_TARGET_SET_INVALID');
  return {...c,chat,route:'local' as const};
 });
 console.log('RETEST_TARGETS '+JSON.stringify({cases:selected.length,chats:chats.size,passedPreviously:rows.size-failures.length}));
 return selected;
}

function completedIds(path:string):Set<string>{
 const info=lstatSync(path);
 if(!info.isFile()||info.size>2_000_000)throw Error('TEST_CHAT_LOG_INVALID');
 const contents=readFileSync(path,'utf8');
 if(!/^RESULT: \d+\/118; tested \d+, failures \d+, not run \d+;/mu.test(contents))throw Error('TEST_CHAT_LOG_INVALID');
 const ids=new Set<string>();
 for(const line of contents.split('\n')){
  if(!line.startsWith(recordPrefix))continue;
  const entry=JSON.parse(line.slice(recordPrefix.length));
  if(typeof entry.case!=='string'||typeof entry.requestId!=='string'||!uuid.test(entry.requestId))throw Error('TEST_CHAT_LOG_INVALID');
  ids.add(entry.requestId);
 }
 if(!ids.size)throw Error('TEST_CHAT_LOG_INVALID');
 return ids;
}

/** Never use a title alone as proof. Only unpinned chats whose every message
 * was emitted by a completed account run are eligible for operator-confirmed removal. */
export async function makeTestChatRoom(post:Post,state:ChatState,completedLog?:string){
 let required=0;
 await novelCases(async()=>({chatId:String(++required),chatEpoch:'plan'}),false);
 const needed=required-Math.max(0,chatLimit-state.chats.length);
 console.log('CHAT_SLOTS '+JSON.stringify({used:state.chats.length,limit:chatLimit,required,missing:Math.max(0,needed)}));
 if(needed<=0)return;
 if(!completedLog)throw Error('TEST_CHAT_CLEANUP_CONFIRMATION_REQUIRED');
 const ids=completedIds(completedLog);
 const titles=new Set<string>();
 await novelCases(async title=>{titles.add(title);return {chatId:title,chatEpoch:'plan'};});
 const verified=(original:Chat,current:Chat|undefined)=>!!current&&current.chatEpoch===original.chatEpoch&&
  current.title===original.title&&!current.pinned&&current.modifiedAt===original.modifiedAt&&
  current.messages.length>0&&current.messages.every(message=>ids.has(message.id)&&message.actionId===null);
 const inspect=async(chat:Chat)=>{
  const reply=await post('/finance/analyzer-state',{chatId:chat.id}) as ChatState;
  return reply.chats.find(candidate=>candidate.id===chat.id);
 };
 const eligible:Chat[]=[];
 for(const chat of [...state.chats].reverse()){
  if(chat.pinned||!titles.has(chat.title)||!uuid.test(chat.id))continue;
  if(!verified(chat,await inspect(chat)))continue;
  eligible.push(chat);
  if(eligible.length===needed)break;
 }
 if(eligible.length!==needed)throw Error('INSUFFICIENT_VERIFIED_TEST_CHATS');
 for(const chat of eligible){
  if(!verified(chat,await inspect(chat)))throw Error('TEST_CHAT_CHANGED');
  const removed=await post('/finance/analyzer-chat',{id:chat.id,delete:true});
  if(removed.id!==chat.id||removed.deleted!==true)throw Error('TEST_CHAT_NOT_REMOVED');
  console.log('TEST_CHAT_REMOVED '+chat.title);
 }
}
