/** No-model 2–5 native financial branches, exact stock HTTP and one C10.
 * A model authority is installed as a tripwire, never to produce a value. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';
import {createSyntheticSharedBudgetTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionApplicationSemanticRuntime} from '../src/analyzer-recognition-application-semantic-runtime.ts';
import {installPrivateNativePairAuthority,installAlternativeFinancePairAuthority} from '../src/analyzer-recognition-stated-application.ts';
import {retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {privateNativeExamples as cases} from './recognition-private-native-segment-examples.ts';
const port=39767,cut='; отдельно: ',native=['percentage','Посчитай 15% от 2847 рублей','share','42705'] as const;
const named=[cases[0]![0],cases[0]![1].replace('Личный исходный остаток','из раздела 1'),cases[0]![2],cases[0]![3]] as const;
test('stock one Plan with two to five independent complex/local source-proved calculations and no C07 even if installed',{timeout:160000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,generation,owner}=h;
 let forbidden=0;
 const no=async()=>{forbidden++;throw Error('NOT_THE_AUTHORIZED_SYNTHETIC_LANE');};
 async function start(){
  const provider=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36','test/scoped-concept/shared-ai-budget/stated-only',no);
  const rt=await createRecognitionApplicationSemanticRuntime(config,h.open(),provider,owner.id,no);
  installPrivateNativePairAuthority(config,rt,provider,owner.id,no);installAlternativeFinancePairAuthority(config,rt,provider,owner.id,no);
  const s=await createServer(config,undefined,rt);try{await s.fastify.listen({host:'127.0.0.1',port});}catch(e){await s.close();retireRecognitionDeterministicRuntime(rt);throw e;}
  return async()=>{try{await s.close();}finally{retireRecognitionDeterministicRuntime(rt);}};
 }
 let close=await start();
 const post=async(path:string,body:object,cookie='')=>{const r=await fetch(config.baseURL+path,{method:'POST',headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
  return {s:r.status,v:await r.json(),cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};};
 try{
  const ownerSession=await post('/auth/sign-in/email',{email:owner.email,password:owner.password}),other=await post('/auth/sign-in/email',{email:h.other.email,password:h.other.password});
  assert.equal(ownerSession.s,200);assert.equal(other.s,200);const cookie=ownerSession.cookie;
  const c=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);assert.equal(c.s,200);
  async function fresh(text:string){const chatId=randomUUID(),r=await post('/finance/analyzer-chat',{id:chatId,create:true},cookie);assert.equal(r.s,200);return {id:randomUUID(),chatId,chatEpoch:r.v.chatEpoch,generation,globalRevision:c.v.revision,text};}
  type Q=Awaited<ReturnType<typeof fresh>>;const go=(q:Q)=>post('/finance/analyzer-task',q,cookie);
  const spend=async(q:Q)=>(await pg.owner.query(`SELECT i.step,i.state,c.state AS cs,c.reserved_atoms::text AS held,c.settled_atoms::text AS actual,
   (SELECT COALESCE(sum(units),0)::int FROM commerce.analyzer_usage u WHERE u.user_id=i.user_id AND u.request_id=i.request_id) AS units
   FROM commerce.analyzer_request i JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step) WHERE i.user_id=$1 AND i.request_id=$2`,[owner.id,q.id])).rows;
  const state=async(q:Q)=>{const r=await post('/finance/analyzer-state',{chatId:q.chatId,search:''},cookie);assert.equal(r.s,200,JSON.stringify(r.v));return r.v.chats.find((x:{id:string})=>x.id===q.chatId)?.messages.find((m:{id:string})=>m.id===q.id);};





  const tested:{q:Q;answer:unknown}[]=[];
  for(const rows of [[cases[0]!,cases[1]!],[native,cases[6]!],[cases[2]!,cases[3]!,cases[4]!,cases[5]!,cases[6]!],[named,cases[1]!,cases[3]!]]){
   const q=await fresh(rows.map(x=>x[1]).join(cut)),hit=await go(q);
   assert.equal(hit.s,200,JSON.stringify({body:hit.v,source:q.text}));assert.equal(hit.v.result.status,'ok');assert.equal(hit.v.result.understandingCalls,0);assert.equal(hit.v.answer.mode,'deterministic');
   const report=hit.v.answer.report.sections;assert.equal(report.length,rows.length);
   for(const [i,[kind,,metric,target]] of rows.entries()){
    assert.equal(report[i].index,i+1);assert.equal(report[i].calculation.kind,kind);assert.equal(report[i].calculation.metrics.find((m:{metricId:string})=>m.metricId===metric)?.value,target);
    assert.equal(report[i].error,undefined);assert.equal(report[i].answer,undefined);
   }
   assert.deepEqual(await spend(q),[]);const rowsDb=(await pg.owner.query(`SELECT t.state,r.receipt,
      (SELECT count(*)::int FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2) AS operations,
      (SELECT count(*)::int FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2) AS files
      FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
      WHERE t.user_id=$1 AND t.id=$2`,[owner.id,q.id])).rows;
   assert.equal(rowsDb.length,1);const signed=rowsDb[0];assert.equal(signed.state,'completed');assert.deepEqual(signed.receipt.calls,[]);assert.equal(signed.operations,0);assert.equal(signed.files,0);
   const staged=signed.receipt.result.staged;assert.equal(staged.execution.status,'ok');assert.equal(staged.execution.metrics.invocations,rows.length);
   assert.equal(staged.execution.metrics.materializations,0);assert.equal(staged.planDigest,hit.v.result.planDigest);assert.equal(staged.outcomes.length,rows.length);
   assert.deepEqual(staged.execution.outputs.map((r:{id:string})=>r.id),rows.map((_,i)=>'part-'+(i+1)));tested.push({q,answer:hit.v.answer});
  }
  for(const text of [cases[0]![1].replace('формула A − B','формула из второго раздела')+cut+cases[6]![1],
    cases[0]![1]+cut+cases[6]![1].replace('рублей','долларов')]){
   const q=await fresh(text),held=await go(q);assert.notEqual(held.v.result?.status,'ok');assert.equal(held.v.result?.understandingCalls??0,0);assert.deepEqual(await spend(q),[]);
  }
  assert.ok([403,404].includes((await post('/finance/analyzer-state',{chatId:tested[0]!.q.chatId,search:''},other.cookie)).s));
  await close();close=await start();
  for(const {q,answer} of tested){
   const replay=await go(q);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.equal(replay.v.result.understandingCalls,0);assert.deepEqual(replay.v.answer,answer);
   assert.equal((await state(q))?.recognitionDisplay.kind,'current_verified');assert.deepEqual(await spend(q),[]);
  }
 }finally{await close();assert.equal(forbidden,0);}
});
