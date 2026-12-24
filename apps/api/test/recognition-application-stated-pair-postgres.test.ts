/** Exercise only the ordinary public finance HTTP entry points and account-owned synthetic inputs. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';
import {createSyntheticSharedBudgetTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionApplicationSemanticRuntime} from '../src/analyzer-recognition-application-semantic-runtime.ts';
import {installRegisteredStatedPairAuthority,installPairedCalculatorAuthority,installStatedCalculatorAuthority} from '../src/analyzer-recognition-stated-application.ts';
import {retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
const port=39765,A='Вклад: сумма 2300 рублей; ставка 12% годовых; срок 6 месяцев; капитализация нет. Что получится?',
 B='Ежемесячный взнос на цель: цель 50000 рублей; начальная сумма 2000 рублей; ставка накоплений 0% годовых; срок накопления 6 месяцев. Какой будет итог?',
 N='Посчитай 15% от 2847 рублей', cut='; отдельно: ';
const da={action:'compute',subject:'deposit',operation:'deposit_projection',parameters:{'deposit.principal':'230000','deposit.annualRate':'12','deposit.months':'6','deposit.capitalization':false}};
const mb={action:'compute',subject:'savings',operation:'goal_contribution',parameters:{'savings.target':'5000000','savings.initialCapital':'200000','savings.annualRate':'0','savings.months':'6'}};
const reserveTerms='размер подушки: траты в месяц: 1250,50 рублей в месяц; месяцев резерва: 3 месяца; свободные средства: 1000 рублей',reserveQ=reserveTerms+'. Что получится?';
const reserveLabelledQ=reserveQ.replace('1250,50 рублей в месяц','1250,50 рублей');
const reserveRow={action:'compute',subject:'reserve',operation:'reserve',parameters:{'budget.monthlyExpenses':'125050','budget.reserveMonths':'3','budget.available':'100000'}};
for(const lane of ['success','unknown','rejected','v2'] as const)test('ordinary single-dispatch Plan/10 and registered C10 for two independent financial branches: '+lane,{timeout:160000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,generation,owner}=h;
 const seen:string[]=[],v2Seen:string[]=[];let outbound=0,glossary=0,single=0;
 async function start(pair:boolean,expanded=lane==='v2'){const provider=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36','test/scoped-concept/shared-ai-budget/stated-only',async()=>{outbound++;throw Error('OUTBOUND_FORBIDDEN');});
  const rt=await createRecognitionApplicationSemanticRuntime(config,h.open(),provider,owner.id,async()=>{glossary++;throw Error('NOT_GLOSSARY');});
  installStatedCalculatorAuthority(config,rt,provider,owner.id,async()=>{single++;throw Error('NOT_SINGLE');});
  if(pair)installPairedCalculatorAuthority(config,rt,provider,owner.id,async wire=>{
   const payload=JSON.parse(JSON.parse(wire).messages[1].content);seen.push(payload.original);assert.deepEqual(payload.context,[]);
   for(const secret of ['2847','1250,50','999,99',owner.id,generation,...h.records.flatMap(r=>[r.seed.fileId,r.seed.accountId,...r.txs])])assert.ok(!wire.includes(secret));
   if(lane==='unknown')return null;
   const tasks=payload.original===A+cut+B?[da,mb]:payload.original===B?[mb]:[];
   return JSON.stringify({tasks:lane==='rejected'?[da,da]:tasks});});
  if(expanded)installRegisteredStatedPairAuthority(config,rt,provider,owner.id,async wire=>{
   const payload=JSON.parse(JSON.parse(wire).messages[1].content);v2Seen.push(payload.original);assert.deepEqual(payload.context,[]);
   for(const secret of ['2847',owner.id,generation,...h.records.flatMap(r=>[r.seed.fileId,r.seed.accountId,...r.txs])])assert.ok(!wire.includes(secret));
   return JSON.stringify({tasks:payload.original===reserveQ+cut+A?[reserveRow,da]:payload.original===reserveQ||payload.original===reserveLabelledQ?[reserveRow]:[]});
  });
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
  if(lane==='v2'){
   const first=await fresh(reserveQ+cut+A),x=await go(first);assert.equal(x.s,200,JSON.stringify({result:x.v,seen,v2Seen,ledger:await spend(first)}));assert.equal(x.v.result.understandingCalls,1);
   const report=x.v.answer.report.sections;assert.equal(report.length,2);assert.equal(report[0].calculation.kind,'reserve');
   assert.equal(report[0].calculation.metrics.find((m:{metricId:string})=>m.metricId==='target').value,'375150');assert.equal(report[1].calculation.endingMinor,'243800');
   const mixed=await fresh(N+cut+reserveQ),y=await go(mixed);assert.equal(y.s,200,JSON.stringify({result:y.v,seen,v2Seen}));assert.deepEqual(v2Seen,[reserveQ+cut+A,reserveQ]);
   assert.deepEqual(y.v.answer.report.sections[1].calculation,report[0].calculation);assert.deepEqual(seen,[]);const rows=await spend(mixed);assert.equal(rows.length,1);assert.equal(rows[0].units,1);
   // The monthly cadence is explicit in the registered role label even
   // without a redundant suffix on the amount; require the same publication.
   const labelled=await fresh(reserveLabelledQ+cut+N),labelledResult=await go(labelled);
   assert.equal(labelledResult.s,200,JSON.stringify(labelledResult.v));assert.equal(labelledResult.v.result.understandingCalls,1);
   assert.deepEqual(labelledResult.v.answer.report.sections[0].calculation,report[0].calculation);
   assert.equal(labelledResult.v.answer.report.sections[1].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'42705');
   const labelledSpend=await spend(labelled);assert.equal(labelledSpend.length,1);assert.deepEqual([labelledSpend[0].cs,labelledSpend[0].units,labelledSpend[0].actual],['settled',1,'11840000000']);
   assert.deepEqual(v2Seen,[reserveQ+cut+A,reserveQ,reserveLabelledQ]);
   // Missing cadence in both places or a contradictory annual unit must
   // still stop before an assistant reservation, provider callback or publication.
   for(const malformed of [reserveLabelledQ.replace('траты в месяц:','траты:'),reserveQ.replace('1250,50 рублей в месяц','1250,50 рублей в год')]){
    const bad=await fresh(malformed+cut+N),no=await go(bad);
    assert.notEqual(no.v.result?.status,'ok');assert.equal(no.v.result?.understandingCalls??0,0);assert.deepEqual(await spend(bad),[]);assert.equal(v2Seen.length,3);
   }
   await close();close=await start(true,false);assert.notEqual((await state(mixed))?.recognitionDisplay.kind,'current_verified');assert.notEqual((await go(mixed)).s,200);
   await close();close=await start(true,true);const again=await go(mixed);assert.equal(again.s,200);assert.equal(again.v.result.replayed,true);assert.equal(again.v.result.understandingCalls,0);
   assert.equal((await state(mixed)).recognitionDisplay.kind,'current_verified');assert.deepEqual(again.v.answer,y.v.answer);assert.deepEqual(await spend(mixed),rows);
   const labelReplay=await go(labelled);assert.equal(labelReplay.s,200);assert.equal(labelReplay.v.result.replayed,true);assert.equal(labelReplay.v.result.understandingCalls,0);
   assert.deepEqual(labelReplay.v.answer,labelledResult.v.answer);assert.deepEqual(await spend(labelled),labelledSpend);
   assert.equal(v2Seen.length,3);assert.equal(seen.length,0);return;
  }
  const compound=await fresh(A+cut+B),x=await go(compound);
  assert.deepEqual(seen,[A+cut+B],JSON.stringify(x.v));
  const rows=await spend(compound);assert.equal(rows.length,1);assert.equal(rows[0].step,'assistant_0');
  if(lane!=='success'){
   assert.equal(x.s,409,JSON.stringify(x.v));assert.equal(rows[0].units,0);assert.equal(rows[0].cs,lane==='unknown'?'unknown':'settled');
   if(lane==='unknown')assert.equal(x.v.code,'ASSISTANT_DELIVERY_UNKNOWN');else assert.equal(rows[0].actual,'11840000000');
   await close();close=await start(true);assert.equal((await go(compound)).s,409);assert.deepEqual(await spend(compound),rows);assert.equal(seen.length,1);return;
  }
  assert.equal(x.s,200,JSON.stringify({body:x.v,rows}));assert.equal(x.v.result.understandingCalls,1);assert.equal(x.v.result.status,'ok');assert.ok(x.v.result.planDigest);
  const sections=x.v.answer.report.sections;assert.equal(sections.length,2);assert.equal(sections[0].calculation.endingMinor,'243800');
  assert.equal(sections[1].calculation.metrics.find((m:{metricId:string})=>m.metricId==='monthly_addition').value,'800000');
  assert.deepEqual([rows[0].cs,rows[0].units,rows[0].actual],['settled',1,'11840000000']);
  const mixed=await fresh(N+cut+B),y=await go(mixed);assert.equal(y.s,200,JSON.stringify(y.v));assert.deepEqual(seen,[A+cut+B,B]);assert.equal(y.v.result.understandingCalls,1);
  assert.equal(y.v.answer.report.sections[0].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'42705');
  assert.deepEqual(y.v.answer.report.sections[1].calculation,sections[1].calculation);
  const native=await fresh(N+cut+N),z=await go(native);assert.equal(z.s,200,JSON.stringify(z.v));assert.equal(z.v.result.understandingCalls,0);assert.deepEqual(await spend(native),[]);assert.equal(seen.length,2);
  const localScenarios=[
   ['Рассчитай размер подушки: траты в месяц: 1250,50 рублей в месяц; месяцев резерва: 3 месяца; свободные средства: 1000 рублей','reserve','target','375150'],
   ['Ограниченная комиссия: для одной операции по указанному тарифу; исходная сумма: 999,99 рублей; процент: 2%; постоянная часть комиссии: 10 рублей; минимальная комиссия: 2 рубля; потолок комиссии: 25 рублей; списанная комиссия: 28 рублей','fee_tariff_bounded','expected','2500'],
  ] as const;
  const also:[Q,typeof x][]=[];
  for(const [text,kind,metric,value] of localScenarios){
   const q=await fresh(text+cut+B),r=await go(q);assert.equal(r.s,200,JSON.stringify({kind,data:r.v,seen}));
   assert.equal(r.v.result.understandingCalls,1);const section=r.v.answer.report.sections[0];assert.equal(section.calculation.kind,kind);
   assert.equal(section.calculation.metrics.find((m:{metricId:string})=>m.metricId===metric)?.value,value);
   assert.deepEqual(r.v.answer.report.sections[1].calculation,sections[1].calculation);assert.equal(seen.at(-1),B);
   also.push([q,r]);
  }
  assert.ok([403,404].includes((await post('/finance/analyzer-state',{chatId:mixed.chatId,search:''},other.cookie)).s));
  await close();close=await start(false);assert.notEqual((await state(compound))?.recognitionDisplay.kind,'current_verified');assert.notEqual((await go(compound)).s,200);
  await close();close=await start(true);for(const [q,prior] of [[compound,x],[mixed,y],...also] as const){const m=await state(q);assert.equal(m?.recognitionDisplay.kind,'current_verified');assert.deepEqual(m.answer,prior.v.answer);
   const re=await go(q);assert.equal(re.s,200);assert.equal(re.v.result.replayed,true);assert.equal(re.v.result.understandingCalls,0);assert.deepEqual(re.v.answer,prior.v.answer);}
  assert.deepEqual(await spend(compound),rows);assert.equal(seen.length,4);
 }finally{await close();assert.equal(outbound,0);assert.equal(glossary,0);assert.equal(single,0);}
});
