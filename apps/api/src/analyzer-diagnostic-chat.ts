/** Synthetic diagnostics only. A CLI-held operator permission is separate from the
 * financial POST permit. Removing one finished scratch conversation is never
 * used to refund calls or erase the durable operator archive. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import type {PoolClient} from 'pg';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {readDiagnostic} from './analyzer-diagnostic-authorization.ts';
import {analyzerChat} from './analyzer.ts';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u,digest=/^[a-f0-9]{64}$/u;
const record=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&!Array.isArray(o);
const deny=():never=>{throw Error('STAGING_DIAGNOSTIC_CHAT_DENIED');};
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
let snapshotSql:string|undefined;
export async function diagnosticChat(db:PoolClient,owner:string,provider:AssistantProvider,run:string,body:unknown,now=new Date(),cwd=process.cwd()){
 if(provider.environment!=='staging'||!provider.forDiagnosticRequest||!provider.acceptanceWorkspace||!uuid.test(run)||!record(body)||
    JSON.stringify(Object.keys(body).sort())!==JSON.stringify(['chat','phase','request'])||!uuid.test(String(body.chat))||!uuid.test(String(body.request))||
    !['open','retire'].includes(String(body.phase)))return deny();
 const path=await readDiagnostic(run),g=path.value;
 if(!record(g)||JSON.stringify(Object.keys(g).sort())!==JSON.stringify(['archive','capAtoms','chat','end','epoch','generation','phase','plan','receipt','request','revision','run','seal','sha','snapshot','source','spentAtoms','start','user','version'])||
   g.version!=='cashneuro-diagnostic-chat/1'||g.run!==run||g.user!==owner||g.chat!==body.chat||g.request!==body.request||
   g.phase!==body.phase||!record(provider.binding)||g.source!==provider.binding.sourceSha256||!digest.test(String(g.source))||!digest.test(String(g.plan))||
   typeof g.sha!=='string'||!/^[a-f0-9]{40}$/u.test(g.sha)||cwd!=='/srv/cashneuro/staging/backend-releases/'+g.sha+'/apps/api'||
   typeof g.start!=='string'||typeof g.end!=='string'||!Number.isFinite(Date.parse(g.start))||!Number.isFinite(Date.parse(g.end))||
   Date.parse(g.start)>now.getTime()||Date.parse(g.end)<=now.getTime()||Date.parse(g.end)-Date.parse(g.start)>300000||
   typeof g.capAtoms!=='string'||!/^\d{1,11}$/u.test(g.capAtoms)||BigInt(g.capAtoms)<=0n||BigInt(g.capAtoms)>10000000000n)return deny();
 const ws=await provider.acceptanceWorkspace(db,owner);
 if(ws?.dataSet!=='standard_ledger'||ws.workspaceTotal!==20||g.seal!==ws.sealSha256||g.generation!==ws.generation||g.revision!==ws.revision)return deny();
 if(!(await db.query("SELECT current_database()='finance_staging' AND current_user='finance_api' AS ok")).rows[0]?.ok)return deny();
 // Caller already holds the tenant workspace lock in this transaction. Ordinary request,
 // rename, pin, and user-finance paths take that same lock; the parent-row lock
 // also excludes concurrent FK child insertion until the deletion commits.
 const title='Диагностика '+run;
 const old=await db.query('SELECT id FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2 FOR UPDATE',[owner,g.chat]);
 const fresh=async()=>{if((await readDiagnostic(run)).hash!==path.hash||Date.now()>=Date.parse(String(g.end)))return deny();};
 if(body.phase==='open'){
  if(old.rowCount!==0||[g.epoch,g.archive,g.receipt,g.snapshot,g.spentAtoms].some(v=>v!==null))return deny();
  await fresh();const created=await analyzerChat(db,owner,{id:g.chat,create:true});
  await analyzerChat(db,owner,{id:g.chat,title});return created;
 }
 if(old.rowCount!==1||!uuid.test(String(g.epoch))||![g.archive,g.receipt,g.snapshot].every(v=>typeof v==='string'&&digest.test(v))||
    typeof g.spentAtoms!=='string'||!/^\d{1,11}$/u.test(g.spentAtoms)||BigInt(g.spentAtoms)>BigInt(g.capAtoms))return deny();
 snapshotSql??=await readFile(new URL('./diagnostic-chat-snapshot.sql',import.meta.url),'utf8');
 const snapshot=async()=>{const r=(await db.query(snapshotSql!,[owner,g.chat,g.epoch,g.request])).rows[0]?.evidence;if(typeof r!=='string'||Buffer.byteLength(r)>5000000)return deny();return r;};
 const raw=await snapshot(),v=JSON.parse(raw);
 if(hash(raw)!==g.snapshot||v.chat?.id!==g.chat||v.chat.epoch!==g.epoch||v.chat.pinned!==false||v.chat.erasure!=='0'||v.chat.title!==title||
  v.task?.project!=='staging/diagnostic/'+run||!digest.test(v.task?.grant??'')||v.sameFinalTransaction!==true||v.taskCount!==1||v.messageCount!==1||v.task?.id!==g.request||v.task.state!=='completed'||v.task.generation!==g.generation||
  v.message?.id!==g.request||v.message.action!==null||v.message.question!==v.task.body?.text||
  v.task.body?.chatId!==g.chat||v.task.body?.chatEpoch!==g.epoch||v.message.answer?.proposal!==undefined||
  v.receiptHash!==g.receipt||!record(v.receipt)||!record(v.receipt.result)||!Array.isArray(v.receipt.calls)||v.receipt.calls.length>1)return deny();
 const costs=v.commercial?.cost,requests=v.commercial?.dispatch;
 if(!Array.isArray(costs)||costs.length!==v.receipt.calls.length||!Array.isArray(requests)||requests.some((r:{state:string})=>['sent','unknown','received'].includes(r.state)))return deny();
 if(costs.length){
  const c=costs[0];if(c.project!=='staging/diagnostic/'+run||c.step!=='assistant_0'||c.state!=='settled'||
   c.model!=='openai/gpt-oss-120b'||c.quoted!==c.model||c.spent!==g.spentAtoms||c.reserved!==g.capAtoms||BigInt(c.spent)<=0n)return deny();
 }else if(g.spentAtoms!=='0')return deny();
 await fresh();
 const out=await analyzerChat(db,owner,{id:g.chat,delete:true});
 const after=JSON.parse(await snapshot());
 if(after.chat!==null||after.taskCount||after.messageCount||after.receipt!==null||!isDeepStrictEqual(after.commercial,v.commercial))return deny();
 return {...out,archived:g.archive};
}
