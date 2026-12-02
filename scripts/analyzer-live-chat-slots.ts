import {lstatSync,readFileSync} from 'node:fs';
import {novelCases} from './analyzer-live-novel-cases.ts';

type Chat={id:string;chatEpoch:string;title:string;pinned:boolean;createdAt:string;modifiedAt:string;
 messages:{id:string;actionId:string|null}[]};
type ChatState={chats:Chat[]};
type Post=(path:string,body:unknown)=>Promise<any>;
const chatLimit=100;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const recordPrefix='RESULT_JSON ';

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
