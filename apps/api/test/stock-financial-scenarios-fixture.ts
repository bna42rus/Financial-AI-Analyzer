/** Each financial cohort owns a fresh synthetic tenant/SQL fixture. Use ordinary
 * TCP authentication, limiter, API and reader throughout. No limit exemptions,
 * sleeps, seeded request IDs, or external provider. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createServer} from '../src/server.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {isOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const mac=/^[a-f0-9]{64}$/u;
const host='127.0.0.1';
const paths={epoch:'/finance/epoch',context:'/finance/analyzer-context',chat:'/finance/analyzer-chat',
 task:'/finance/analyzer-task',state:'/finance/analyzer-state'} as const;
const asRecord=(v:unknown):Record<string,unknown>=>{
 assert.ok(v&&typeof v==='object'&&!Array.isArray(v),'expected a JSON object');return v as Record<string,unknown>;
};
const asArray=(v:unknown):unknown[]=>{assert.ok(Array.isArray(v),'expected a JSON array');return v;};
const asString=(v:unknown):string=>{assert.equal(typeof v,'string');return String(v);};
const answer=(r:{status:number;value:Record<string,unknown>},id:string,status:'ok'|'planless',replayed=false)=>{
 assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.id,id);
 const a=asRecord(r.value.answer),z=asRecord(r.value.result);
 assert.equal(z.status,status);assert.equal(z.replayed,replayed);assert.equal(z.understandingCalls,0);assert.equal(a.mode,'deterministic');
 if(status==='ok')assert.match(asString(z.planDigest),mac);else assert.equal(z.planDigest,null);
 return a;
};


type Example=readonly [string,string,string,string,((result:Record<string,unknown>)=>void)?];
export function registerStockFinancialScenarios(label:string,rows:readonly Example[],negatives:readonly string[]=[],port:39762|39765|39766|39767|39768|39769=39762,syntheticExactRef?:true|'typed_consumers'){
test('stock financial sources: '+label,{timeout:100_000},async t=>{
 const h=await setupExactUnifiedArchiveTwoMonthFixture(t,port);
 const {pg,config,ownerCookie,foreignCookie}=h;
 assert.equal(config.baseURL,`http://${host}:${port}`);assert.equal(config.baseURL,config.origin);
 assert.equal(config.assistantProvider,undefined);assert.equal(config.taskProvider,undefined);assert.equal(config.yandexAnalyzer,undefined);
 const start=async(archiveSource= h.provider,activate:boolean|'percentage_only'=!!syntheticExactRef)=>{
  const archive=recognitionCalendarTrust(archiveSource);assert.ok(isOperatorStatementArchive(archive));
  const registry=activate?await import('../src/analyzer-recognition-exact-output-registry.ts'):null;
  const v2=syntheticExactRef==='typed_consumers'&&activate!=='percentage_only';
  const runtime=await issueRecognitionApplicationRuntime(config,archive,registry?{ownerId:h.enrollment.scope.ownerId,
   purpose:v2?registry.syntheticConsumersPurpose:registry.syntheticExactRefPurpose,manifest:v2?registry.pinnedConsumersDigest:registry.pinnedExactRefDigest}:undefined);
  try{
   const stock=await createServer(config,undefined,runtime);
   try{assert.equal(await stock.fastify.listen({host,port}),config.baseURL);}
   catch(error){await stock.close();throw error;}
   return async()=>{try{await stock.close();}finally{retireRecognitionDeterministicRuntime(runtime);}};
  }catch(error){retireRecognitionDeterministicRuntime(runtime);throw error;}
 };
 // A hard local destination, a fixed list of stock paths, no redirects and a bounded response.
 const send=async(path:typeof paths[keyof typeof paths],body:object|null,cookie=ownerCookie)=>{
  const raw=await fetch(config.baseURL+path,{method:body===null?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(12_000),
   headers:{origin:config.origin,...(cookie?{cookie}:{}),...(body===null?{}:{'content-type':'application/json'})},
   ...(body===null?{}:{body:JSON.stringify(body)})});
  assert.equal(raw.headers.get('cache-control'),'no-store');const reader=raw.body?.getReader();assert.ok(reader);
  const data:Uint8Array[]=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;
   if(n>1_048_576){await reader.cancel();assert.fail('stock response too large');}data.push(value);}}
  finally{reader.releaseLock();}
  return {status:raw.status,value:asRecord(JSON.parse(Buffer.concat(data).toString('utf8')))};
 };
 let stop:Awaited<ReturnType<typeof start>>|undefined;
 try{
  stop=await start();
  const epoch=await send(paths.epoch,null);assert.equal(epoch.status,200);const generation=asString(epoch.value.generation);assert.match(generation,uuid);
  const global=await send(paths.context,{generation});assert.equal(global.status,200);const globalRevision=global.value.revision;assert.ok(Number.isSafeInteger(globalRevision));
  const fresh=async(text:string)=>{
   const chatId=randomUUID();const r=await send(paths.chat,{id:chatId,create:true});assert.equal(r.status,200);assert.equal(r.value.id,chatId);
   const chatEpoch=asString(r.value.chatEpoch);assert.match(chatEpoch,uuid);
   return {id:randomUUID(),chatId,chatEpoch,generation,globalRevision,text};
  };
  const record=async(id:string)=>(await pg.owner.query(`SELECT q.state,q.request,q.expected,r.receipt,m.answer,c.conversation,
   ARRAY(SELECT d.file_id::text FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(q.user_id,q.id) ORDER BY 1) AS files,
   ARRAY(SELECT d.transaction_id::text FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(q.user_id,q.id) ORDER BY 1) AS operations
   FROM finance.analyzer_task_request q JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(q.user_id,q.id)
    JOIN finance.analyzer_message m ON (m.user_id,m.id)=(q.user_id,q.id)
    JOIN finance.assistant_conversation c ON (c.user_id,c.chat_id,c.chat_epoch,c.generation)=(q.user_id,q.chat_id,q.chat_epoch,q.generation)
   WHERE q.user_id=$1 AND q.id=$2`,[h.enrollment.scope.ownerId,id])).rows[0];
  const finance=async()=>(await pg.owner.query(`SELECT
   (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM finance.transaction t) AS operations,
   (SELECT jsonb_agg(to_jsonb(f) ORDER BY f.id) FROM finance.ingestion_file f) AS files,
   (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM finance.account a) AS accounts,
   (SELECT count(*)::int FROM commerce.analyzer_request) AS attempts,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation) AS holds,
   (SELECT count(*)::int FROM commerce.analyzer_usage) AS units`)).rows[0];
  const before=await finance();assert.deepEqual([before.attempts,before.holds,before.units],[0,0,0]);

  const saved:{body:Awaited<ReturnType<typeof fresh>>;answer:Record<string,unknown>}[]=[];
  async function shown(body:Awaited<ReturnType<typeof fresh>>,display:string){
   const state=await send(paths.state,{chatId:body.chatId,search:''});
   assert.equal(state.status,200,JSON.stringify(state.value));
   const chats=asArray(state.value.chats).map(asRecord),chat=chats.find(c=>c.id===body.chatId);assert.ok(chat);
   const messages=asArray(chat.messages).map(asRecord);assert.equal(messages.length,1);const message=messages[0]!;
   assert.equal(message.id,body.id);assert.equal(message.question,body.text);assert.equal(chat.chatEpoch,body.chatEpoch);
   assert.equal(asRecord(message.recognitionDisplay).kind,'current_verified');assert.equal(asRecord(message.answer).text,display);
  }
  for(const [text,kind,metric,value,checkOriginal] of rows){
   const body=await fresh(text),reply=await send(paths.task,body);
   assert.equal(reply.status,200,kind+' #'+(saved.length+1)+': '+String(reply.value.code));
   assert.equal(asRecord(reply.value.result).status,'ok',kind+' synthetic positive #'+(saved.length+1));
   const a=answer(reply,body.id,'ok'),graph=kind.startsWith('graph:');
   if(graph)assert.equal(asArray(asRecord(a.report).sections).length,2);
   const c=graph?asRecord(asRecord(asArray(asRecord(a.report).sections)[1]).calculation):asRecord(a.calculation);
   checkOriginal?.(reply.value);
   assert.equal(c.kind,graph?kind.slice(6):kind);const actual=kind==='deposit'&&['interestMinor','contributedMinor','endingMinor'].includes(metric)?c[metric]:kind==='real_return'&&metric==='realReturnPercent'?c.realReturnPercent:
    asArray(c.metrics).map(asRecord).find(m=>metric.startsWith('label:')?m.label===metric.slice(6)&&m.metricId===undefined:m.metricId===metric)?.value;assert.equal(actual,value,kind);
   const signed=await record(body.id);assert.equal(signed.state,'completed');assert.equal(signed.conversation.head,body.id);
   assert.match(signed.conversation.mac,mac);assert.deepEqual([signed.receipt.calls,signed.files,signed.operations],[[],[],[]]);
   await shown(body,asString(a.text));saved.push({body,answer:a});
  }
  for(const text of negatives){
   const body=await fresh(text),reply=await send(paths.task,body);
   if(reply.status===200){const a=asRecord(reply.value.answer),z=asRecord(reply.value.result);
    assert.ok(['unavailable','planless'].includes(asString(z.status)),text);assert.equal(a.calculation,undefined);
    assert.equal(z.understandingCalls,0);assert.doesNotMatch(asString(a.text),/\d[\d\s,.]*₽/u);
   }else assert.ok([403,409,422].includes(reply.status),text);
   const signed=await record(body.id);if(signed)assert.deepEqual([signed.receipt.calls,signed.files,signed.operations],[[],[],[]]);
  }
  assert.deepEqual(await finance(),before);
  await stop();stop=undefined;
  if(syntheticExactRef){
   stop=await start(h.provider,syntheticExactRef==='typed_consumers'?'percentage_only':false);const q=saved[0]!.body,state=await send(paths.state,{chatId:q.chatId,search:''});
   if(state.status===200){const c=asArray(state.value.chats).map(asRecord).find(x=>x.id===q.chatId);
    if(c){const m=asArray(c.messages).map(asRecord).find(x=>x.id===q.id);if(m)assert.notEqual(asRecord(m.recognitionDisplay).kind,'current_verified');}}
   const replay=await send(paths.task,q);assert.ok(replay.status!==200||asRecord(replay.value.result).status!=='ok','old ungranted reader');
   await stop();stop=undefined;
  }
  stop=await start();
  for(const {body,answer:a} of saved){await shown(body,asString(a.text));assert.deepEqual(answer(await send(paths.task,body),body.id,'ok',true),a);
   assert.ok([403,404].includes((await send(paths.state,{chatId:body.chatId,search:''},foreignCookie)).status));}
  assert.deepEqual(await finance(),before,'native results and replay must not touch ledger or provider budget');
 }finally{if(stop)await stop();}
});
}
