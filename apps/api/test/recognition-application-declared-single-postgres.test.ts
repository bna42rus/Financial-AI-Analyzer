/** Authenticated singleton interpreter on ordinary finance HTTP and PG18.
 * Each cohort uses a fresh synthetic tenant and the fixed local callback. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';
import {createSyntheticSharedBudgetTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionApplicationSemanticRuntime} from '../src/analyzer-recognition-application-semantic-runtime.ts';
import {installSyntheticRegistryProposalAuthority,installSyntheticTypedProposalAuthority,installDeclaredFinanceSingleAuthority,installStatedCalculatorAuthority,installDeclaredFinancePairAuthority} from '../src/analyzer-recognition-stated-application.ts';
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

test('synthetic general C04: union proposal is not an executable plan or a release grant',{timeout:140000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,generation,owner}=h;
 const seen:string[]=[],allowed=new Map<string,object[]>();let forbidden=0;
 const no=async()=>{forbidden++;throw Error('NOT_THE_AUTHORIZED_SYNTHETIC_LANE');};
 async function start(install:boolean){
  const provider=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36','test/scoped-concept/shared-ai-budget/stated-only',no);
  const rt=await createRecognitionApplicationSemanticRuntime(config,h.open(),provider,owner.id,no);


  if(install)installSyntheticTypedProposalAuthority(config,rt,provider,owner.id,async wire=>{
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



  const ledger=async()=>pg.owner.query('SELECT (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id) FROM finance.transaction x WHERE x.user_id=$1) ledger,(SELECT count(*)::int FROM finance.action WHERE user_id=$1) actions',[owner.id]);
  const before=await ledger();assert.ok(before.rows[0].ledger.length);
  const ref=olderScalarExamples.find(e=>e[0]==='refinance')!,complete='Мне бы понять, что даст рефинансирование'+ref[1].slice(ref[1].indexOf(':'));
  const typed=olderScalarReplies.refinance as unknown as {parameters:Record<string,string>};
  const trial=async(text:string,tasks:object[])=>{const before=seen.length;allowed.set(text,tasks);const q=await fresh(text),v=await go(q);
   const costs=await spend(q);return {q,v,called:seen.length-before,costs};};
  const positive=await trial(complete,[typed]);assert.equal(positive.v.s,200,JSON.stringify(positive.v.v));assert.equal(positive.called,1);
  assert.equal(positive.v.v.result.status,'ok');assert.equal(positive.v.v.result.understandingCalls,1);assert.equal(positive.v.v.answer.calculation.kind,'refinance');
  assert.equal(positive.v.v.answer.calculation.metrics.find((m:{metricId:string})=>m.metricId===ref[2])?.value,ref[3]);
  assert.equal(positive.costs.length,1);assert.equal(positive.costs[0].units,1);assert.equal(forbidden,0);
  const foreign=await post('/finance/analyzer-task',positive.q,other.cookie);assert.equal(foreign.s,409);assert.equal(foreign.v.code,'AI_STATE_CHANGED');assert.equal(foreign.v.answer,undefined);assert.equal(seen.length,1);
  const fee=await trial('С операции на 10000 рублей по тарифу берут 1% плюс 50 рублей, фактически списали 150 рублей комиссии, совпадает ли комиссия с тарифом?',[typed]);
  assert.equal(fee.v.v.answer?.notice?.code,'ANALYZER_CONTRACT_PREMISE_REQUIRED');assert.equal(fee.called,0);assert.deepEqual(fee.costs,[]);
  const local=await trial(ref[1],[typed]);assert.equal(local.v.v.result.status,'ok');assert.equal(local.called,0);assert.deepEqual(local.costs,[]);
  const originals=['Рефинансирование: остаток 12000 рублей, текущая ставка 0%, оставшийся срок 12 месяцев, новая ставка 0%, новый срок 12 месяцев, разовые расходы 100 рублей.',
   'Хочу накопить 120000 рублей за 12 месяцев с учётом премий, сейчас есть 0 рублей, ставка 0%, в конце 6-го месяца получу 24000 рублей, сколько откладывать ежемесячно?'];
  for(const [text,model] of [[complete,[{...typed,parameters:{...typed.parameters,'loan.remainingBalance':'100'}}]],
   [originals[0],[typed]],[originals[1],[typed]],[complete,[{...typed,parameters:{...typed.parameters,
    'loan.remainingBalance':typed.parameters['refinance.upfrontFees'],'refinance.upfrontFees':typed.parameters['loan.remainingBalance']}}]]] as [string,object[]][]){
   const bad=await trial(text,model);assert.equal(bad.called,1,text+' '+JSON.stringify(bad.v.v));
   assert.equal(bad.v.s,422,JSON.stringify(bad.v.v));assert.equal(bad.v.v.code,'ANALYZER_PROPOSAL_NOT_VERIFIED');assert.equal(bad.v.v.answer,undefined);
   assert.equal(bad.costs.length,1);assert.equal(bad.costs[0].state,'received');assert.equal(bad.costs[0].cs,'settled');assert.equal(bad.costs[0].units,0);
   const calls:number=seen.length;const again=await go(bad.q);assert.notEqual(again.v.result?.status,'ok');assert.equal(seen.length,calls);
  }
  const dirty=await trial('Проверь по моей выписке 1000 рублей за 2 месяца',[typed]);assert.equal(dirty.called,0);assert.deepEqual(dirty.costs,[]);
  const over=await trial(complete,[typed]);assert.equal(over.v.s,409,JSON.stringify(over.v.v));assert.equal(over.v.v.code,'AI_USER_COST_EXHAUSTED');assert.equal(over.called,0);assert.deepEqual(over.costs,[]);
  assert.deepEqual((await ledger()).rows,before.rows);
  // Rebuild the union and the source proof on an independent cold server.
  const calls:number=seen.length;await close();close=await start(false);assert.notEqual((await state(positive.q))?.recognitionDisplay.kind,'current_verified');
  await close();close=await start(true);const replay=await go(positive.q);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.deepEqual(replay.v.answer,positive.v.v.answer);
  assert.equal(seen.length,calls);assert.deepEqual(await spend(positive.q),positive.costs);assert.equal(forbidden,0);
 }finally{await close();}
});

test('source-registry proposal on stock HTTP: distinct roles, units, enums and windows, frozen v1 and no live grant',{timeout:140000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,generation,owner}=h;
 const seen:string[]=[],allowed=new Map<string,object[]>();let forbidden=0;
 const no=async()=>{forbidden++;throw Error('NOT_THE_AUTHORIZED_SYNTHETIC_LANE');};
 async function start(install:boolean){
  const provider=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36','test/scoped-concept/shared-ai-budget/stated-only',no);
  const rt=await createRecognitionApplicationSemanticRuntime(config,h.open(),provider,owner.id,no);


  if(install)installSyntheticRegistryProposalAuthority(config,rt,provider,owner.id,async wire=>{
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




  const {alternativeExamples,alternativeReplies}=await import('./recognition-alternative-c07-examples.ts');
  const list=[...declaredExamples,...olderScalarExamples,...alternativeExamples],frames={...declaredReplies,...olderScalarReplies,...alternativeReplies} as unknown as Record<string,{parameters:Record<string,string>}>;
  const qs:Q[]=[];const answers:object[]=[];
  // Three unrelated existing families. Synthetic callback returns pre-existing
  // typed test frames; no oracle or financial operation rows enter the wire.
  const baseline=(await pg.owner.query('SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id) AS ledger FROM finance.transaction x WHERE user_id=$1',[owner.id])).rows;
  for(const kind of ['deposit_early_close','daily_allowance','real_return']){
   const ref=list.find(x=>x[0]===kind)!,text='Помоги понять, что даст '+clause(ref[1]);allowed.set(text,[frames[kind]!]);const q=await fresh(text),n=seen.length;
   const hit=await go(q);assert.equal(hit.s,200,JSON.stringify({kind,data:hit.v,seen:seen.slice(n),cost:await spend(q)}));
   assert.equal(seen.length-n,1);assert.equal(hit.v.result.understandingCalls,1);const calc=hit.v.answer.calculation;assert.equal(calc.kind,kind);
   assert.equal(Array.isArray(calc.metrics)?calc.metrics.find((m:{metricId:string})=>m.metricId===ref[2])?.value:calc[ref[2]],ref[3],kind);
   const rows=await spend(q);assert.equal(rows.length,1);assert.equal(rows[0].units,1);qs.push(q);answers.push(hit.v.answer);
  }
  const evil=await fresh(qs[1]!.text),tmpl=frames.daily_allowance!;allowed.set(evil.text,[{...tmpl,parameters:{...tmpl.parameters,'calendar.asOf':tmpl.parameters['calendar.through'],'calendar.through':tmpl.parameters['calendar.asOf']}}]);
  const n=seen.length,denied=await go(evil);assert.equal(denied.s,422,JSON.stringify(denied.v));assert.equal(denied.v.code,'ANALYZER_PROPOSAL_NOT_VERIFIED');assert.equal(seen.length,n+1);
  assert.equal((await spend(evil))[0]?.units,0);const dup=await go(evil);assert.notEqual(dup.s,200);assert.equal(seen.length,n+1);
  const held=await fresh('Помоги мне, есть 1000 рублей и 20 рублей, как посчитать?'),before=seen.length;await go(held);assert.equal(seen.length,before);assert.deepEqual(await spend(held),[]);
  assert.deepEqual((await pg.owner.query('SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id) AS ledger FROM finance.transaction x WHERE user_id=$1',[owner.id])).rows,baseline);
  await close();close=await start(false);assert.notEqual((await state(qs[0]!))?.recognitionDisplay.kind,'current_verified');
  await close();close=await start(true);const rep=await go(qs[0]!);assert.equal(rep.s,200,JSON.stringify(rep.v));assert.deepEqual(rep.v.answer,answers[0]);assert.equal(rep.v.result.replayed,true);assert.equal(seen.length,before);
 }finally{await close();assert.equal(forbidden,0);}
});
