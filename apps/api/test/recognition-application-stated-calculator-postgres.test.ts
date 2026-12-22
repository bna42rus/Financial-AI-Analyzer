/** Independent client of ordinary Finance routes, no live model, no TLS endpoint. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';
import {createSyntheticSharedBudgetTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionApplicationSemanticRuntime} from '../src/analyzer-recognition-application-semantic-runtime.ts';
import {installStatedCalculatorAuthority} from '../src/analyzer-recognition-stated-application.ts';
import {retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
const port=39763,terms='Ежемесячный взнос на цель: цель 50000 рублей; начальная сумма 2000 рублей; ставка накоплений 0% годовых; срок накопления 6 месяцев',asked=terms+'. Что получится?',
 term='Срок накопления: ежемесячное пополнение 3000 рублей; начальная сумма 2000 рублей; ставка накоплений 0% годовых; цель 50000 рублей',q2='Какой будет итог? '+term;
const result={action:'compute',subject:'savings',operation:'goal_contribution',parameters:{'savings.target':'5000000','savings.initialCapital':'200000','savings.annualRate':'0','savings.months':'6'}};
const result2={action:'compute',subject:'savings',operation:'goal_term',parameters:{'savings.target':'5000000','savings.initialCapital':'200000','savings.annualRate':'0','savings.monthlyAddition':'300000'}};
const deposit='Вклад: сумма 2300 рублей; ставка 12% годовых; срок 6 месяцев; капитализация нет. Что получится?',
 depositReply={action:'compute',subject:'deposit',operation:'deposit_projection',parameters:{'deposit.principal':'230000','deposit.annualRate':'12','deposit.months':'6','deposit.capitalization':false}};
for(const lane of ['success','unknown','rejected'] as const)test('ordinary stored terms, nominal C07 callback and native C10: '+lane,{timeout:160000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,generation,owner}=h;
 let calls=0,outbound=0,glossary=0,unknown=false;const seen:string[]=[];
 async function start(financial:boolean){const provider=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36','test/scoped-concept/shared-ai-budget/stated-only',async()=>{outbound++;throw Error('OUTBOUND_FORBIDDEN');});
  const rt=await createRecognitionApplicationSemanticRuntime(config,h.open(),provider,owner.id,async()=>{glossary++;throw Error('NOT_GLOSSARY');});
  if(financial)installStatedCalculatorAuthority(config,rt,provider,owner.id,async wire=>{calls++;seen.push(wire);if(unknown)return null;
   const payload=JSON.parse(JSON.parse(wire).messages[1].content);assert.deepEqual(payload.context,[]);
   for(const secret of [owner.id,generation,...h.records.flatMap(r=>[r.seed.fileId,r.seed.accountId,...r.txs])])assert.ok(!wire.includes(secret));
   assert.ok([asked,q2,deposit].includes(payload.original));
   const legitimate=payload.original===deposit?depositReply:payload.original===asked?result:result2;
   return JSON.stringify({tasks:[lane==='rejected'?{...legitimate,parameters:{...legitimate.parameters,'savings.target':'99000000'}}:legitimate]});});
  const s=await createServer(config,undefined,rt);try{await s.fastify.listen({host:'127.0.0.1',port});}catch(e){await s.close();retireRecognitionDeterministicRuntime(rt);throw e;}
  return async()=>{try{await s.close();}finally{retireRecognitionDeterministicRuntime(rt);}};
 }
 let stop=await start(false);
 const post=async(path:string,body:object,cookie='')=>{const r=await fetch(config.baseURL+path,{method:'POST',headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
  return {s:r.status,v:await r.json(),cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};};
 try{
  const self=await post('/auth/sign-in/email',{email:owner.email,password:owner.password}),foreign=await post('/auth/sign-in/email',{email:h.other.email,password:h.other.password});assert.equal(self.s,200);
  const c=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},self.cookie);assert.equal(c.s,200);const globalRevision=c.v.revision;
  async function fresh(text:string){const chatId=randomUUID(),r=await post('/finance/analyzer-chat',{id:chatId,create:true},self.cookie);assert.equal(r.s,200);return {id:randomUUID(),chatId,chatEpoch:r.v.chatEpoch,generation,globalRevision,text};}
  type Turn=Awaited<ReturnType<typeof fresh>>;const go=(q:Turn)=>post('/finance/analyzer-task',q,self.cookie);
  async function state(q:Turn){const v=await post('/finance/analyzer-state',{chatId:q.chatId,search:''},self.cookie);assert.equal(v.s,200,JSON.stringify(v.v));const m=v.v.chats.find((c:{id:string})=>q.chatId===c.id)?.messages.find((m:{id:string})=>m.id===q.id);assert.ok(m);return m;}
  async function cost(q:Turn){return (await pg.owner.query(`SELECT r.state,r.step,c.state AS cs,c.reserved_atoms::text AS held,c.settled_atoms::text AS actual,
   (SELECT COALESCE(sum(units),0)::int FROM commerce.analyzer_usage u WHERE u.user_id=r.user_id AND u.request_id=r.request_id) AS units
   FROM commerce.analyzer_request r JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step) WHERE r.user_id=$1 AND r.request_id=$2`,[owner.id,q.id])).rows;}
  const old=await fresh(asked),off=await go(old);assert.equal(off.v.result?.understandingCalls,0);assert.notEqual(off.v.result?.status,'ok');assert.equal(glossary,0);assert.deepEqual(await cost(old),[]);
  await stop();stop=await start(true);
  const simple=await fresh(terms),a=await go(simple);assert.equal(a.s,200,JSON.stringify(a.v));assert.equal(a.v.result.status,'ok');assert.equal(a.v.result.understandingCalls,0);assert.deepEqual(await cost(simple),[]);assert.equal(calls,0);
  const ambiguous=await fresh(q2.replace('0% годовых','5%')),withoutBasis=await go(ambiguous);assert.equal(withoutBasis.s,200,JSON.stringify(withoutBasis.v));
  assert.notEqual(withoutBasis.v.result.status,'ok');assert.equal(withoutBasis.v.result.understandingCalls,0);assert.equal(calls,0);assert.deepEqual(await cost(ambiguous),[]);
  const first=await fresh(asked);unknown=lane==='unknown';const x=await go(first);
  if(unknown){assert.equal(x.s,409,JSON.stringify(x.v));assert.equal(x.v.code,'ASSISTANT_DELIVERY_UNKNOWN');assert.equal(calls,1);const held=await cost(first);assert.equal(held.length,1);assert.equal(held[0].cs,'unknown');assert.equal(held[0].units,0);
   await stop();stop=await start(true);assert.equal((await go(first)).v.code,'ASSISTANT_DELIVERY_UNKNOWN');assert.deepEqual(await cost(first),held);
   const other=await fresh(q2),pending=await go(other);assert.equal(pending.s,409,JSON.stringify(pending.v));assert.deepEqual(await cost(other),[]);assert.equal(calls,1);return;}
  if(lane==='rejected'){
   assert.equal(x.s,409,JSON.stringify(x.v));assert.equal(calls,1);const spent=await cost(first);assert.equal(spent.length,1);
   assert.deepEqual([spent[0].cs,spent[0].actual,spent[0].units],['settled','11840000000',0]);
   assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner.id,first.id])).rows[0].n,0);
   await stop();stop=await start(true);assert.equal((await go(first)).s,409);assert.equal(calls,1);assert.deepEqual(await cost(first),spent);return;
  }
  assert.equal(x.s,200,JSON.stringify({v:x.v,calls,rows:await cost(first)}));assert.equal(x.v.result.status,'ok');assert.equal(x.v.result.understandingCalls,1);assert.equal(x.v.answer.calculation.kind,'savings_goal');
  assert.equal(x.v.answer.calculation.metrics.find((m:{metricId:string})=>m.metricId==='monthly_addition').value,'800000');assert.equal(calls,1);
  const rows=await cost(first);assert.equal(rows.length,1);assert.deepEqual([rows[0].state,rows[0].step,rows[0].cs,rows[0].actual,rows[0].units],['completed','assistant_0','settled','11840000000',1]);
  const second=await fresh(q2),y=await go(second);assert.equal(y.s,200,JSON.stringify(y.v));assert.equal(y.v.answer.calculation.metrics.find((m:{metricId:string})=>m.metricId==='months').value,'16');assert.equal(calls,2);
  const third=await fresh(deposit),z=await go(third);assert.equal(z.s,200,JSON.stringify(z.v));assert.equal(z.v.answer.calculation.kind,'deposit');
  assert.equal(z.v.answer.calculation.endingMinor,'243800');assert.equal(z.v.answer.calculation.interestMinor,'13800');assert.equal(calls,3);
  const denied=await post('/finance/analyzer-state',{chatId:first.chatId,search:''},foreign.cookie);assert.ok([403,404].includes(denied.s));
  await stop();stop=await start(false);assert.equal((await state(first)).recognitionDisplay.kind,'historical_unavailable');assert.notEqual((await go(first)).s,200);
  await stop();stop=await start(true);
  for(const [q,prior] of [[first,x],[second,y],[third,z]] as const){const m=await state(q);assert.equal(m.recognitionDisplay.kind,'current_verified');assert.deepEqual(m.answer,prior.v.answer);
   const replay=await go(q);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.equal(replay.v.result.understandingCalls,0);assert.deepEqual(replay.v.answer,prior.v.answer);}
  assert.deepEqual(await cost(first),rows);assert.equal(calls,3);assert.equal(seen.length,3);
 }finally{await stop();assert.equal(glossary,0);assert.equal(outbound,0);}
});
