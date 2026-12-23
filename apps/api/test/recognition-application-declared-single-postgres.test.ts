/** Authenticated singleton interpreter on ordinary finance HTTP and PG18.
 * Each cohort uses a fresh synthetic tenant and the fixed local callback. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';
import {createSyntheticSharedBudgetTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionApplicationSemanticRuntime} from '../src/analyzer-recognition-application-semantic-runtime.ts';
import {installDeclaredFinanceSingleAuthority,installStatedCalculatorAuthority,installDeclaredFinancePairAuthority} from '../src/analyzer-recognition-stated-application.ts';
import {retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {declaredExamples,declaredReplies,olderScalarExamples,olderScalarReplies} from './recognition-declared-finance-examples.ts';
const port=39768,N='Посчитай 15% от 2847 рублей',cases=[...declaredExamples,...olderScalarExamples],replies={...declaredReplies,...olderScalarReplies};
function clause(text:string){return text.replace(/^(?:Рассчитай|Посчитай|Вычисли) /u,'');}
for(const cohort of [0,1,2,3,4,5])test('declared-only singleton ordinary C07/C09/C10 and cold reader: '+cohort,{timeout:160000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,generation,owner}=h;
 const seen:string[]=[],allowed=new Map<string,object[]>();let forbidden=0;
 const no=async()=>{forbidden++;throw Error('NOT_THE_AUTHORIZED_SYNTHETIC_LANE');};
 async function start(install:boolean){
  const provider=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36','test/scoped-concept/shared-ai-budget/stated-only',no);
  const rt=await createRecognitionApplicationSemanticRuntime(config,h.open(),provider,owner.id,no);
  installStatedCalculatorAuthority(config,rt,provider,owner.id,no);
  installDeclaredFinancePairAuthority(config,rt,provider,owner.id,no);
  if(install)installDeclaredFinanceSingleAuthority(config,rt,provider,owner.id,async wire=>{
   const payload=JSON.parse(JSON.parse(wire).messages[1].content);seen.push(payload.original);assert.deepEqual(payload.context,[]);
   for(const secret of ['2847',owner.id,generation,...h.records.flatMap(r=>[r.seed.fileId,r.seed.accountId,...r.txs])])assert.ok(!wire.includes(secret));
   const tasks=allowed.get(payload.original);assert.ok(tasks,'unrecognized wire');return JSON.stringify({tasks});});
  const s=await createServer(config,undefined,rt);try{await s.fastify.listen({host:'127.0.0.1',port});}catch(e){await s.close();retireRecognitionDeterministicRuntime(rt);throw e;}
  return async()=>{try{await s.close();}finally{retireRecognitionDeterministicRuntime(rt);}};
 }
 let close=await start(true);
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


  const tested:Q[]=[];
  for(const [kind,text,metric,value] of cases.slice(4*cohort,4*cohort+4)){
   const turn=cohort%2===0?clause(text)+'. Что получится?':'Какой будет итог? '+clause(text);
   const native=await fresh(text),local=await go(native);assert.equal(local.s,200,JSON.stringify(local.v));assert.equal(local.v.result.understandingCalls,0);assert.equal(local.v.result.status,'ok');assert.deepEqual(await spend(native),[]);
   const q=await fresh(turn);allowed.set(turn,[replies[kind]]);
   const hit=await go(q);assert.equal(hit.s,200,JSON.stringify({kind,data:hit.v,seen,ledger:await spend(q)}));assert.equal(hit.v.result.understandingCalls,1,kind+': '+JSON.stringify(hit.v));
   assert.equal(seen.at(-1),turn);const f=hit.v.answer.calculation;
   assert.equal(f.kind,kind);assert.equal(Array.isArray(f.metrics)?f.metrics.find((m:{metricId:string})=>m.metricId===metric)?.value:f[metric],value);
   assert.deepEqual(f,local.v.answer.calculation);assert.equal(hit.v.answer.report,undefined);
   const costs=await spend(q);assert.equal(costs.length,1);assert.equal(costs[0].units,1);tested.push(q);
  }
  const first=tested[0]!,before=await spend(first),delivered=seen.length;
  assert.ok([403,404].includes((await post('/finance/analyzer-state',{chatId:first.chatId,search:''},other.cookie)).s));
  const unknown=await fresh('Какой будет итог? погасить к дате: остаток долга: 1000 рублей; ставка кредита: 0%; срок кредита: 3 месяца');
  const held=await go(unknown);assert.notEqual(held.v.result?.status,'ok');assert.equal(held.v.result?.understandingCalls??0,0);assert.deepEqual(await spend(unknown),[]);assert.equal(seen.length,delivered);
  const localOnly=await fresh(N),n=await go(localOnly);assert.equal(n.v.result?.understandingCalls,0);assert.deepEqual(await spend(localOnly),[]);
  await close();close=await start(false);assert.notEqual((await state(first))?.recognitionDisplay.kind,'current_verified');assert.notEqual((await go(first)).s,200);
  await close();close=await start(true);const replay=await go(first);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.equal(replay.v.result.understandingCalls,0);
  assert.equal((await state(first))?.recognitionDisplay.kind,'current_verified');assert.deepEqual(await spend(first),before);assert.equal(seen.length,delivered);
 }finally{await close();assert.equal(forbidden,0);}
});
