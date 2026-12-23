/** Actual application after native/source-proof qualification, one C10,
 * commercial slot absent; old C07 profile still sees one truly admitted
 * (explicit compute not present) outcome question and remains recall scoped. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';
import {createSyntheticSharedBudgetTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionApplicationSemanticRuntime} from '../src/analyzer-recognition-application-semantic-runtime.ts';
import {installStatedCalculatorAuthority,installDeclaredFinanceSingleAuthority,installAlternativeFinanceSingleAuthority,installPrivateNativePairAuthority} from '../src/analyzer-recognition-stated-application.ts';
import {retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {explicitOutcomeExamples as cases} from './recognition-explicit-native-outcome-examples.ts';
const port=39764,oldText='Вклад: сумма 2300 рублей; ставка 12% годовых; срок 6 месяцев; капитализация нет. Что получится?',
 oldReply={action:'compute',subject:'deposit',operation:'deposit_projection',parameters:{'deposit.principal':'230000','deposit.annualRate':'12','deposit.months':'6','deposit.capitalization':false}};
for(const cohort of [0,1,2,3,4,5])test('explicit compute plus harmless outcome operator: native route and old C07 authority unchanged: '+cohort,{timeout:160000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,generation,owner}=h;
 let forbidden=0,seen=0;
 const no=async()=>{forbidden++;throw Error('NOT_THE_AUTHORIZED_SYNTHETIC_LANE');};
 async function start(installOld=true){
  const provider=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36','test/scoped-concept/shared-ai-budget/stated-only',no);
  const rt=await createRecognitionApplicationSemanticRuntime(config,h.open(),provider,owner.id,no);
  installDeclaredFinanceSingleAuthority(config,rt,provider,owner.id,no);installAlternativeFinanceSingleAuthority(config,rt,provider,owner.id,no);installPrivateNativePairAuthority(config,rt,provider,owner.id,no);
  if(installOld)installStatedCalculatorAuthority(config,rt,provider,owner.id,async wire=>{
   const payload=JSON.parse(JSON.parse(wire).messages[1].content);assert.equal(payload.original,oldText);assert.deepEqual(payload.context,[]);
   seen++;return JSON.stringify({tasks:[oldReply]});
  });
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
  for(const [kind,text] of cases.slice(6*cohort,6*cohort+6)){
   const baseline=await fresh(text),local=await go(baseline);assert.equal(local.s,200,JSON.stringify({kind,data:local.v}));assert.equal(local.v.result.status,'ok',JSON.stringify({kind,data:local.v,source:text}));assert.equal(local.v.result.understandingCalls,0);assert.deepEqual(await spend(baseline),[]);
   const q=await fresh(cohort%2===0?text+'. И какой будет результат?':'Каков итог? '+text),hit=await go(q);
   assert.equal(hit.s,200,JSON.stringify({kind,data:hit.v,source:q.text}));assert.equal(hit.v.result.status,'ok',JSON.stringify({kind,data:hit.v,source:q.text}));assert.equal(hit.v.result.understandingCalls,0);
   assert.equal(hit.v.answer.mode,'deterministic');assert.equal(hit.v.answer.calculation.kind,kind);assert.deepEqual(hit.v.answer.calculation,local.v.answer.calculation);assert.deepEqual(await spend(q),[]);assert.equal(seen,0);
   tested.push({q,answer:hit.v.answer});
  }
  const bad=await fresh(cases[0]![1].replace('0% годовых','0% в месяц')+'. Что получится?'),held=await go(bad);
  assert.notEqual(held.v.result?.status,'ok');assert.equal(held.v.result?.understandingCalls??0,0);assert.deepEqual(await spend(bad),[]);assert.equal(seen,0);
  let legacy:{q:Q;answer:unknown;cost:unknown}|undefined;
  if(cohort===5){
   const q=await fresh(oldText),hit=await go(q);assert.equal(hit.s,200,JSON.stringify(hit.v));assert.equal(hit.v.result.understandingCalls,1);assert.equal(hit.v.answer.calculation.endingMinor,'243800');
   const cost=await spend(q);assert.equal(cost.length,1);assert.equal(cost[0].actual,'11840000000');assert.equal(cost[0].held,'35200000000');assert.equal(cost[0].units,1);assert.equal(seen,1);
   legacy={q,answer:hit.v.answer,cost};
  }
  await close();close=await start(false);
  for(const {q,answer} of tested){
   const replay=await go(q);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.equal(replay.v.result.understandingCalls,0);assert.deepEqual(replay.v.answer,answer);
   assert.equal((await state(q))?.recognitionDisplay.kind,'current_verified');assert.deepEqual(await spend(q),[]);
  }
  if(legacy){
   assert.notEqual((await state(legacy.q))?.recognitionDisplay.kind,'current_verified');assert.notEqual((await go(legacy.q)).s,200);
   await close();close=await start();const replay=await go(legacy.q);assert.equal(replay.s,200);assert.equal(replay.v.result.replayed,true);assert.equal(replay.v.result.understandingCalls,0);
   assert.deepEqual(replay.v.answer,legacy.answer);assert.deepEqual(await spend(legacy.q),legacy.cost);assert.equal(seen,1);
  }
  assert.ok([403,404].includes((await post('/finance/analyzer-state',{chatId:tested[0]!.q.chatId,search:''},other.cookie)).s));
 }finally{await close();assert.equal(forbidden,0);}
});
