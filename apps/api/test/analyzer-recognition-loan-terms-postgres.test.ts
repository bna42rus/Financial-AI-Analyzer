import {strict as assert} from 'node:assert';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import test from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {loanTwoConfirmationsVersion} from '../src/analyzer-recognition-read-contract.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView,prepareFinance} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import type {PoolClient} from 'pg';
import {inspectPublic10aClarification} from './recognition-public-10a-clarification.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {postgresFixture} from './postgres.ts';

/** Ordinary disposable PostgreSQL 18, real Fastify auth/HTTP and durable
 * stores. No provider, 10A grading, staging, deployment or restore. */
for(const group of ['terms','information'] as const)test(group==='terms'
 ?'a current signed loan draft requests explicit currency, consumes its exact parent once and attests both real native schedules'
 :'a missing-field explanation preserves the same authorized loan question until actual completion',async(t)=>{
 const pg=await postgresFixture(),db=pg.owner,actor='synthetic-loan-terms',other='synthetic-loan-foreign',
  password='Synthetic loan terms password 83!',origin='https://app.example.test';
 let app:Awaited<ReturnType<typeof createServer>>|undefined,disabled:typeof app,foreignApp:typeof app,providerCalls=0;
 let beforePublish:(()=>Promise<void>)|undefined;
 const delivered=new Map<string,readonly RecognitionHttpStageObservation[]>();
 try{
  const generations=new Map<string,string>();
  for(const id of [actor,other]){
   const email=id+'@example.test';
   await db.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic actor',$2,true,now(),now())",[id,email]);
   await db.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
   await db.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",
    [id+'-login',id,await hashPassword(password)]);
   await db.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":1000}')`,[id]);
   await db.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',1000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[id]);
   const connection=await pg.finance.connect();
   try{await connection.query('BEGIN');await prepareFinance(connection,id);
    generations.set(id,(await financeView(connection,id)).generation);await connection.query('COMMIT');
   }catch(e){await connection.query('ROLLBACK');throw e;}finally{connection.release();}
  }
  const provider=createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw Error('forbidden external provider');},
   {projectId:'test/loan-terms',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'});
  const config={profile:'finance' as const,pool:pg.finance,baseURL:'https://api.example.test',origin,authSecret:token(),wrappingKey:randomBytes(32),
   environment:'test' as const,assistantProvider:provider,analyzerNextEmails:[actor+'@example.test']};
  app=await createServer(config,createRecognitionHttpTestRuntime(undefined,async()=>{
   const before=beforePublish;beforePublish=undefined;await before?.();
  },stages=>{const id=stages[0]?.requestId;if(id)delivered.set(id,stages);},{writeLoanTermsClarification:true}));
  disabled=await createServer(config,createRecognitionHttpTestRuntime());
  foreignApp=await createServer({...config,analyzerNextEmails:[other+'@example.test']},
   createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeLoanTermsClarification:true}));
  const cookies=new Map<string,string>();
  const call=(url:string,payload:Record<string,unknown>,id=actor,target=app)=>target!.fastify.inject({method:'POST',url,remoteAddress:'192.0.2.183',payload,
   headers:{origin,'content-type':'application/json',...(cookies.has(id)?{cookie:cookies.get(id)}:{})}});
  for(const id of [actor,other]){
   const login=await call('/auth/sign-in/email',{email:id+'@example.test',password},id);assert.equal(login.statusCode,200,login.body);
   cookies.set(id,login.cookies.map(c=>c.name+'='+c.value).join('; '));
   const profile=await call('/finance/assistant-profile',{timezone:'Europe/Moscow'},id);assert.equal(profile.statusCode,200,profile.body);
  }
  const open=async(id=actor)=>{
   const response=await call('/finance/analyzer-chat',{id:randomUUID(),create:true},id);assert.equal(response.statusCode,200,response.body);
   return {chatId:response.json().id as string,chatEpoch:response.json().chatEpoch as string,generation:generations.get(id)!,globalRevision:0};
  };
  const submit=(b:Record<string,unknown>,id=actor,target=app)=>call('/finance/analyzer-task',b,id,target);
  const head=async(chatId:string)=>(await db.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[actor,chatId])).rows[0]?.conversation;
  const marked=async(id:string)=>(await db.query("SELECT expected->>'loanTermsVersion' AS v FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2",[actor,id])).rows[0]?.v;
  const financeRows=async()=>{
   const sql=['account','transaction','obligation','action','budget'].map(t=>`SELECT count(*)::int FROM finance.${t} WHERE user_id=$1`).join(' UNION ALL ');
   return (await db.query(sql,[actor])).rows;
  };
  const verified=async<T>(run:(c:PoolClient)=>Promise<T>)=>{
   const c=await pg.finance.connect();
   try{await c.query('BEGIN');await prepareFinance(c,actor);return await run(c);}
   finally{try{await c.query('ROLLBACK');}finally{c.release();}}
  };
  const initialRows=await financeRows();
  if(group==='information'){
  await t.test('TCP: the four unchanged missing-rate dialogues preserve the signed question when explaining its fields',async()=>{
   const address=await app!.fastify.listen({host:'127.0.0.1',port:0});
   const foreignAddress=await foreignApp!.fastify.listen({host:'127.0.0.1',port:0});
   const tcp=(path:string,data:unknown,id=actor,base=address)=>fetch(base+path,{method:'POST',
    headers:{origin,cookie:cookies.get(id)!,'content-type':'application/json'},body:JSON.stringify(data)});
   const read=async(r:Response)=>{const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));return body as NextRecognitionPublicationReply;};
   // The originals remain byte-for-byte unchanged. Their second turn asks
   // about the open fields; the third, not the second, actually supplies 0%.
   const missingRaw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-context-and-explanations.json',import.meta.url));
   assert.equal(createHash('sha256').update(missingRaw).digest('hex'),'d98ed3df22b91db67780b5312b763f9fae9bc2a4889b75644b6ee02adbd908ab');
   const missingCases=parseAcceptanceFixture(missingRaw.toString()).scenarios.filter(x=>x.id.startsWith('loan-missing-rate-dialogue-'));
   assert.equal(missingCases.length,4);
   for(const scenario of missingCases){
    const body={...await open(),id:randomUUID(),text:scenario.turns[0]!.text};
    const m1=await beginLocalRecognitionHttpObservation(db,actor,body);
    const opening=await read(await tcp('/finance/analyzer-task',body));const pin=await head(body.chatId);
    const observed=await m1({statusCode:200,json:()=>opening});
    const prior=await verified(db=>inspectPublic10aClarification(db,config.wrappingKey,observed,null));assert.ok(prior);
    const why={...body,id:randomUUID(),text:scenario.turns[1]!.text};
    const m2=await beginLocalRecognitionHttpObservation(db,actor,why);
    const info=await read(await tcp('/finance/analyzer-task',why));
    const captured=await m2({statusCode:200,json:()=>info});
    assert.equal(info.answer.notice?.code,'ANALYZER_LOAN_TERMS_EXPLAINED');assert.equal(info.result.planDigest,null);
    assert.deepEqual([info.answer.calculation,info.answer.query,info.answer.proposal],[undefined,undefined,undefined]);
    assert.match(info.answer.text,/годовая ставка/u);assert.match(info.answer.text,/платежи и проценты/u);
    assert.equal(info.result.understandingCalls,0);assert.deepEqual(await head(body.chatId),pin);
    assert.deepEqual(await verified(db=>inspectPublic10aClarification(db,config.wrappingKey,captured,prior)),prior);
    const again=await read(await tcp('/finance/analyzer-task',why));assert.equal(again.result.replayed,true);assert.deepEqual(again.answer,info.answer);
    const getInformation=async (target=app)=>{
     const response=await call('/finance/analyzer-state',{chatId:body.chatId},actor,target);
     assert.equal(response.statusCode,200,response.body);
     return response.json().chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===why.id);
    };
    const reloaded=await getInformation();assert.equal(reloaded?.recognitionDisplay.kind,'current_verified');
    assert.deepEqual(reloaded.answer,info.answer);assert.deepEqual(await head(body.chatId),pin);
    assert.equal((await getInformation(disabled))?.recognitionDisplay.kind,'historical_unavailable');
    const outsider=await tcp('/finance/analyzer-task',why,other,foreignAddress);assert.notEqual(outsider.status,200);assert.equal((await outsider.json()).answer,undefined);
    const mixed={...body,id:randomUUID(),text:'Зачем нужна ставка? Тогда считай по 15%.'};
    assert.equal((await tcp('/finance/analyzer-task',mixed)).status,409);
    assert.deepEqual(await head(body.chatId),pin);
    assert.equal((await db.query('SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[actor,mixed.id])).rowCount,0);
    const completion={...body,id:randomUUID(),text:scenario.turns[2]!.text};
    const m3=await beginLocalRecognitionHttpObservation(db,actor,completion);
    const actual=await read(await tcp('/finance/analyzer-task',completion));assert.ok(actual.result.planDigest);
    const stages=delivered.get(completion.id);assert.ok(stages&&isDeliveredRecognitionHttpStages(stages));
    assert.deepEqual(stages.map(s=>s.stage),['verified_local_semantic','compiled_plan','coordinator_trace']);
    const [semantic,compiled,trace]=stages;
    assert.ok(semantic?.stage==='verified_local_semantic'&&semantic.mode==='loan_terms_continuation');
    assert.ok(compiled?.stage==='compiled_plan'&&trace?.stage==='coordinator_trace');
    assert.deepEqual(semantic.semantic.tasks,semantic.sourceProofs.map(s=>s.expectedTask));
    assert.deepEqual(compiled.sourceProofs,semantic.sourceProofs);
    assert.deepEqual(compiled.nodes,semantic.sourceProofs.map(s=>s.node));
    assert.deepEqual(trace.trace.stages.filter(s=>['graph_built','plan_compiled','plan_executed','committed'].includes(s.stage)).map(s=>s.stage),
     ['graph_built','plan_compiled','plan_executed','committed']);
    for(const proof of semantic.sourceProofs){
     assert.ok(proof.loanTermsOrigin?.inherited.some(o=>o.atom.role==='loan.principal'));
     assert.ok(proof.loanTermsOrigin?.inherited.some(o=>o.atom.role==='loan.months'));
     assert.ok(proof.obligations.some(o=>o.atom.role==='loan.annualRate'&&o.atom.normalized==='0'&&o.atom.unit==='percent'));
     assert.equal(proof.loanTermsOrigin?.targetDigest,prior.targetDigest);
     assert.equal(proof.loanTermsOrigin?.parentSource.sourceDigest,recognitionDigest(body.text));
     assert.equal(proof.loanTermsOrigin?.paymentPolicy,'loan_payment_enumeration/1');
     assert.ok(proof.obligations.every(o=>o.start>=0&&o.end<=completion.text.length));
    }
    const observation=await m3({statusCode:200,json:()=>actual},stages);
    assert.ok(observation.evidence.stageJournal.localRouteTrace);
    assert.deepEqual(observation.evidence.execution?.metrics,{invocations:2,materializations:0});
    assert.equal(observation.financialBeforeHash,observation.financialAfterHash);
    assert.equal(isDeliveredRecognitionHttpStages(structuredClone(stages)),false);
    const active=await head(body.chatId);assert.equal(active.head,completion.id);
    await verified(async c=>{
     const reader=recognitionPublicationReader(prior.scope,config.wrappingKey,undefined,undefined,undefined,false,true);
     const exact=await reader.readPublicationHead(c,active);assert.ok(exact);
     assert.equal(exact.recordedSourceDigest,semantic.sourceDigest);
     assert.deepEqual(exact.stored.reply,actual);
     assert.equal(await reader.loanTermsPredecessorLive(c,exact),true);
    });
    delivered.delete(completion.id);
    const replay=await read(await tcp('/finance/analyzer-task',completion));
    assert.equal(replay.result.replayed,true);assert.equal(delivered.has(completion.id),false);
    const fourth={...body,id:randomUUID(),text:scenario.turns[3]!.text};
    if(scenario===missingCases[0]){
     for(const text of ['Сравни их','Сравни эти два варианта и добавь комиссию 5000 рублей',
      'Сравни эти два варианта, но пересчитай по 15%','«Сравни эти два варианта»']){
      const unknown={...fourth,id:randomUUID(),text};assert.equal((await tcp('/finance/analyzer-task',unknown)).status,409,text);
     }
    }
    const blockedForeign=await tcp('/finance/analyzer-task',fourth,other,foreignAddress);assert.notEqual(blockedForeign.status,200);
    const comparison=await read(await tcp('/finance/analyzer-task',fourth));
    assert.equal(comparison.result.status,'planless');assert.equal(comparison.result.planDigest,null);
    assert.equal(comparison.result.understandingCalls,0);assert.equal(delivered.has(fourth.id),false);
    assert.match(comparison.answer.text,/варианты равны/u);assert.match(comparison.answer.text,/комиссии, страховка/u);
    assert.deepEqual(comparison.answer.report,actual.answer.report);assert.equal(comparison.answer.calculation,undefined);
    assert.equal(comparison.answer.proposal,undefined);assert.equal((await head(fourth.chatId)).head,fourth.id);
    const row=(await db.query("SELECT reply FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2",[actor,fourth.id])).rows[0];
    assert.equal(row.reply.answer.report,undefined);assert.equal(row.reply.answer.text,'Сравнение сохранённых графиков кредита.');
    const compareAgain=await read(await tcp('/finance/analyzer-task',fourth));
    assert.equal(compareAgain.result.replayed,true);assert.deepEqual(compareAgain.answer,comparison.answer);
    const reloadedComparison=await call('/finance/analyzer-state',{chatId:body.chatId});
    assert.equal(reloadedComparison.statusCode,200,reloadedComparison.body);
    const saved=reloadedComparison.json().chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===fourth.id);
    assert.equal(saved?.recognitionDisplay.kind,'current_verified');assert.deepEqual(saved.answer,comparison.answer);
    assert.equal(delivered.has(why.id),false);
    assert.equal((await getInformation())?.recognitionDisplay.kind,'historical_unavailable');
    const modes=actual.answer.report?.sections.map(s=>s.calculation);
    assert.equal(modes?.length,2);assert.deepEqual(modes!.map(c=>{assert.ok(c?.kind==='loan'&&c.interestMinor==='0');return c.input.payment;}),['annuity','differentiated']);
    assert.equal((await tcp('/finance/analyzer-task',why)).status,409);
    await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',
     [actor,scenario===missingCases[0]?completion.id:body.id]);
    assert.equal((await tcp('/finance/analyzer-task',completion)).status,409);
    assert.equal((await tcp('/finance/analyzer-task',fourth)).status,409);
    const unavailable=await call('/finance/analyzer-state',{chatId:body.chatId});
    assert.equal(unavailable.statusCode,200,unavailable.body);
    const hidden=unavailable.json().chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===fourth.id);
    assert.equal(hidden?.recognitionDisplay.kind,'historical_unavailable');assert.equal(hidden.answer.report,undefined);
    assert.equal(delivered.has(completion.id),false);
   }
   const revocation={...await open(),id:randomUUID(),text:missingCases[0]!.turns[0]!.text};
   const explanation={...revocation,id:randomUUID(),text:'Почему нужна ставка?'};
   await read(await tcp('/finance/analyzer-task',revocation));
   await read(await tcp('/finance/analyzer-task',explanation));
   await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,revocation.id]);
   const revoked=await call('/finance/analyzer-state',{chatId:revocation.chatId});
   assert.equal(revoked.statusCode,200,revoked.body);
   const child=revoked.json().chats.find((c:{id:string})=>c.id===revocation.chatId)?.messages.find((m:{id:string})=>m.id===explanation.id);
   assert.equal(child?.recognitionDisplay.kind,'historical_unavailable');
   assert.equal((await tcp('/finance/analyzer-task',explanation)).status,409);
  });
  }else{
  await t.test('TCP: signed clarification of unqualified loan terms and older term-only clarification both remain isolated',async()=>{
   const address=await app!.fastify.listen({host:'127.0.0.1',port:0});
   const foreignAddress=await foreignApp!.fastify.listen({host:'127.0.0.1',port:0});
   const tcp=(path:string,data:unknown,id=actor,base=address)=>fetch(base+path,{method:'POST',
    headers:{origin,cookie:cookies.get(id)!,'content-type':'application/json'},body:JSON.stringify(data)});
   const read=async(r:Response)=>{const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));return body as NextRecognitionPublicationReply;};
   const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url));
   assert.equal(createHash('sha256').update(raw).digest('hex'),'716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9');
   const original=parseAcceptanceFixture(raw.toString()).scenarios.find(s=>s.id==='loan-two-schemes-baseline');assert.ok(original?.turns[0]);
   for(const [text,confirmation,principal,months,rate,payments] of [
    [original.turns[0].text,'Сумма кредита: 1000000 рублей; ставка кредита: 20% годовых','100000000',60,'20',['annuity','differentiated']],
    ['Сопоставьте дифференцированные и аннуитетные платежи: Кредит 9500 под 12,5% на 3 месяца.',
     'Ставка кредита: 12,50% годовых; сумма кредита: 9500 рублей','950000',3,'12.5',['differentiated','annuity']],
   ] as const){
    const opening={...await open(),id:randomUUID(),text};
    const openingMeasure=await beginLocalRecognitionHttpObservation(db,actor,opening);
    const asking=await read(await tcp('/finance/analyzer-task',opening));
    const openingObservation=await openingMeasure({statusCode:200,json:()=>asking});
    assert.equal(asking.answer.notice?.code,'ANALYZER_LOAN_CURRENCY_AND_RATE_CADENCE_REQUIRED');
    assert.equal(asking.answer.calculation,undefined);assert.equal(asking.answer.report,undefined);
    assert.equal(asking.result.planDigest,null);assert.equal(await marked(opening.id),loanTwoConfirmationsVersion);
    const pin=await head(opening.chatId);assert.equal(pin.head,opening.id);
    const inspected=await verified(db=>inspectPublic10aClarification(db,config.wrappingKey,openingObservation,null));
    assert.deepEqual(inspected?.checkpoint,pin);
    const askingReplay=await read(await tcp('/finance/analyzer-task',opening));
    assert.equal(askingReplay.result.replayed,true);assert.deepEqual(askingReplay.answer,asking.answer);
    for(const unsuitable of [confirmation.split(';')[0]!,confirmation.replace('годовых','в месяц'),
     confirmation.replace(/1000000|9500/u,'120000'),confirmation.replace(/20|12,50/u,'99'),
     confirmation+'; срок кредита: 36 месяцев']){
     const child={...opening,id:randomUUID(),text:unsuitable};
     const denied=await tcp('/finance/analyzer-task',child);
     assert.equal(denied.status,409,await denied.text());assert.deepEqual(await head(opening.chatId),pin);
     assert.equal((await db.query('SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[actor,child.id])).rowCount,0);
    }
    const child={...opening,id:randomUUID(),text:confirmation};
    const outsider=await tcp('/finance/analyzer-task',child,other,foreignAddress);
    assert.ok([401,403,404,409].includes(outsider.status));assert.equal((await outsider.json()).answer,undefined);
    const measure=await beginLocalRecognitionHttpObservation(db,actor,child);
    const completed=await read(await tcp('/finance/analyzer-task',child));
    const observation=await measure({statusCode:200,json:()=>completed});
    assert.equal(observation.financialBeforeHash,observation.financialAfterHash);
    assert.deepEqual(observation.evidence.execution?.metrics,{invocations:2,materializations:0});
    assert.equal(completed.result.understandingCalls,0);assert.equal(completed.answer.calculation,undefined);
    const results=completed.answer.report?.sections.map(s=>s.calculation);assert.equal(results?.length,2);
    assert.deepEqual(results!.map(c=>{assert.ok(c?.kind==='loan'&&c.rows.at(-1)?.closingMinor==='0');
     return [c.input.payment,c.principalMinor,c.rows.length,c.input.annualRatePercent];}),
    payments.map(payment=>[payment,principal,months,rate]));
    const replay=await read(await tcp('/finance/analyzer-task',child));
    assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,completed.answer);
    const get=async()=>{
     const response=await tcp('/finance/analyzer-state',{chatId:child.chatId});
     const state=await response.json();assert.equal(response.status,200,JSON.stringify(state));
     return state.chats.find((c:{id:string})=>c.id===child.chatId)?.messages.find((m:{id:string})=>m.id===child.id);
    };
    const loaded=await get();assert.equal(loaded?.recognitionDisplay.kind,'current_verified');assert.deepEqual(loaded.answer,completed.answer);
    const duplicate=await tcp('/finance/analyzer-task',{...child,id:randomUUID()});assert.equal(duplicate.status,409,await duplicate.text());
    assert.equal((await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,opening.id])).rowCount,1);
    assert.equal((await tcp('/finance/analyzer-task',child)).status,409);
    const withdrawn=await get();assert.equal(withdrawn?.recognitionDisplay.kind,'historical_unavailable');assert.equal(withdrawn.answer.report,undefined);
   }
   const own={...await open(),id:randomUUID(),text:'Кредит на 4 года'};
   const measure=await beginLocalRecognitionHttpObservation(db,actor,own);
   const asking=await read(await tcp('/finance/analyzer-task',own));
   const captured=await measure({statusCode:200,json:()=>asking});
   const pending=await verified(c=>inspectPublic10aClarification(c,config.wrappingKey,captured,null));assert.ok(pending);
   assert.equal(asking.answer.notice?.code,'ANALYZER_LOAN_TERMS_REQUIRED');assert.equal(asking.result.planDigest,null);
   for(const text of ['Сумма кредита: 18500 рублей','Ставка кредита: 10% годовых',
    'Сумма кредита: 18500 рублей; ставка кредита: 10%', 'Сумма кредита: 18500 евро; ставка кредита: 10% годовых',
    'Сумма кредита: 18500 рублей; ставка кредита: 10% годовых; срок кредита: 36 месяцев']){
    const child={...own,id:randomUUID(),text},result=await tcp('/finance/analyzer-task',child);
    assert.equal(result.status,409,await result.text());assert.deepEqual(await head(own.chatId),pending.checkpoint);
    assert.equal((await db.query('SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,child.id])).rowCount,0);
   }
   const both={...own,id:randomUUID(),text:'Сумма кредита: 18500 рублей; ставка кредита: 10% годовых'};
   const outsider=await tcp('/finance/analyzer-task',both,other,foreignAddress);assert.ok([401,403,404,409].includes(outsider.status));
   assert.equal((await outsider.json()).answer,undefined);
   const finish=await beginLocalRecognitionHttpObservation(db,actor,both);
   const answer=await read(await tcp('/finance/analyzer-task',both));
   const evidence=await finish({statusCode:200,json:()=>answer});assert.equal(evidence.financialBeforeHash,evidence.financialAfterHash);
   assert.equal(answer.result.status,'ok');assert.equal(answer.result.understandingCalls,0);assert.ok(!answer.answer.calculation&&!answer.answer.proposal);
   const results=answer.answer.report?.sections.map(s=>s.calculation);assert.equal(results?.length,2);
   assert.deepEqual(results!.map(c=>{assert.ok(c?.kind==='loan'&&c.rows.length===48&&c.rows.at(-1)?.closingMinor==='0');
    return [c.input.payment,c.principalMinor,c.regularPaymentMinor,c.totalPaidMinor,c.interestMinor];}),
   [['annuity','1850000','46921','2252194','402194'],['differentiated','1850000','53959','2227705','377705']]);
   assert.deepEqual(evidence.evidence.execution?.metrics,{invocations:2,materializations:0});
   assert.ok(evidence.evidence.execution?.outputs.every(o=>o.outputs.every(x=>x.fact.quality==='exact'&&!x.fact.referenceEligible)));
   const replay=await read(await tcp('/finance/analyzer-task',both));assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,answer.answer);
   const get=async()=>{
    const r=await tcp('/finance/analyzer-state',{chatId:both.chatId}),state=await r.json();assert.equal(r.status,200,JSON.stringify(state));
    return state.chats.find((c:{id:string})=>c.id===both.chatId)?.messages.find((m:{id:string})=>m.id===both.id);
   };
   const loaded=await get();assert.equal(loaded?.recognitionDisplay.kind,'current_verified');assert.deepEqual(loaded.answer,answer.answer);
   const duplicate=await tcp('/finance/analyzer-task',{...both,id:randomUUID()});assert.equal(duplicate.status,409,await duplicate.text());
   assert.equal((await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,own.id])).rowCount,1);
   const stale=await tcp('/finance/analyzer-task',both);assert.equal(stale.status,409,await stale.text());
   const withdrawn=await get();assert.equal(withdrawn?.recognitionDisplay.kind,'historical_unavailable');assert.equal(withdrawn.answer.report,undefined);
   assert.equal((await db.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[actor])).rows[0].n,0);
  });
  const defaultTwo={...await open(),id:randomUUID(),text:'Рассчитай кредит на миллион под 20 процентов на пять лет'};
  const offTwo=await submit(defaultTwo,actor,disabled);
  assert.ok(offTwo.statusCode===409||offTwo.json().answer.notice?.code!=='ANALYZER_LOAN_CURRENCY_AND_RATE_CADENCE_REQUIRED',offTwo.body);
  assert.ok(!await marked(defaultTwo.id));
  const defaultAsk={...await open(),id:randomUUID(),text:'Кредит на 15 лет'};
  const off=await submit(defaultAsk,actor,disabled);assert.ok(off.statusCode===409||off.json().answer.notice?.code!=='ANALYZER_LOAN_TERMS_REQUIRED',off.body);
  assert.ok(!await marked(defaultAsk.id));
  assert.throws(()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,
   {writeLoanTermsClarification:true,writeLoanRateCadenceClarification:true}),/CONFIGURATION_DENIED/u);

  for(const scenario of [
   {question:'Кредит на 15 лет', bare:'500к, 0%', explicit:'500000 рублей, 0%',principal:'50000000',months:180},
   {question:'Кредит на 12 месяцев',bare:'Исправь срок на 24 месяца, сумма кредита 120к, ставка 0%',
    explicit:'Исправь срок на 24 месяца, сумма кредита 120000 рублей, ставка 0%',principal:'12000000',months:24},
  ]){
   const scope=await open(),opening={...scope,id:randomUUID(),text:scenario.question};
   const measure=await beginLocalRecognitionHttpObservation(db,actor,opening);
   const p=await submit(opening);assert.equal(p.statusCode,200,p.body);
   const firstCapture=await measure(p);
   const inspected=await verified(c=>inspectPublic10aClarification(c,config.wrappingKey,firstCapture,null));assert.ok(inspected);
   await assert.rejects(verified(c=>inspectPublic10aClarification(c,config.wrappingKey,
    {...firstCapture,financialAfterHash:'changed'},null)),/CLARIFICATION_UNVERIFIED/u);
   await assert.rejects(verified(c=>inspectPublic10aClarification(c,config.wrappingKey,firstCapture,inspected)),/CLARIFICATION_UNVERIFIED/u);
   assert.equal(p.json().answer.mode,'clarification');assert.equal(p.json().answer.notice.code,'ANALYZER_LOAN_TERMS_REQUIRED');
   assert.match(p.json().answer.text,/сумма кредита в рублях.*ставка/u);
   assert.equal(p.json().answer.calculation,undefined);assert.equal(p.json().result.understandingCalls,0);
   const pin=await head(scope.chatId);assert.equal(pin.head,opening.id);assert.match(pin.mac,/^[a-f0-9]{64}$/u);
   assert.equal(await marked(opening.id),'cashneuro-recognition-fixed-product-gap/1');
   const pAgain=await submit(opening);assert.equal(pAgain.statusCode,200,pAgain.body);
   assert.equal(pAgain.json().result.replayed,true);assert.deepEqual(pAgain.json().answer,p.json().answer);
   assert.equal((await submit(opening,actor,disabled)).statusCode,409);
   const needCurrency={...scope,id:randomUUID(),text:scenario.bare};
   const measureCurrency=await beginLocalRecognitionHttpObservation(db,actor,needCurrency);
   const c=await submit(needCurrency);assert.equal(c.statusCode,200,c.body);
   const currencyCapture=await measureCurrency(c);
   assert.deepEqual(await verified(db=>inspectPublic10aClarification(db,config.wrappingKey,currencyCapture,inspected)),inspected);
   for(const prior of [null,{...inspected,globalRevision:inspected.globalRevision+1},
    {...inspected,scope:{...inspected.scope,chatId:randomUUID()}},{...inspected,checkpoint:{...inspected.checkpoint,head:randomUUID()}},
    {...inspected,sourceDigest:'f'.repeat(64)}]){
    await assert.rejects(verified(db=>inspectPublic10aClarification(db,config.wrappingKey,currencyCapture,prior)),/CLARIFICATION_UNVERIFIED/u);
   }
   assert.equal(c.json().answer.notice.code,'ANALYZER_LOAN_CURRENCY_REQUIRED');assert.equal(c.json().answer.report,undefined);
   assert.match(c.json().answer.text,/валют/u);assert.deepEqual(await head(scope.chatId),pin);
   const cAgain=await submit(needCurrency);assert.equal(cAgain.statusCode,200,cAgain.body);
   assert.equal(cAgain.json().result.replayed,true);assert.deepEqual(cAgain.json().answer,c.json().answer);
   const wrong={...scope,id:randomUUID(),text:'Срок кредита 36 месяцев, 120000 рублей, 0%'};
   assert.equal((await submit(wrong)).statusCode,409);assert.deepEqual(await head(scope.chatId),pin);
   assert.equal((await db.query('SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,wrong.id])).rowCount,0);
   const complying={...scope,id:randomUUID(),text:scenario.explicit};
   const foreign=await submit(complying,other,foreignApp);assert.ok([401,403,404,409,503].includes(foreign.statusCode),foreign.body);
   const result=await submit(complying);assert.equal(result.statusCode,200,result.body);
   const exact=result.json();assert.equal(exact.result.status,'ok');assert.equal(exact.result.understandingCalls,0);
   assert.equal(exact.answer.mode,'deterministic');assert.equal(exact.answer.proposal,undefined);
   const sections=exact.answer.report.sections.map((s:{calculation:{input:{payment:string};principalMinor:string;interestMinor:string;rows:unknown[];regularPaymentMinor:string}})=>s.calculation);
   assert.deepEqual(sections.map((c:typeof sections[number])=>[c.input.payment,c.principalMinor,c.interestMinor,c.rows.length]),
    [['annuity',scenario.principal,'0',scenario.months],['differentiated',scenario.principal,'0',scenario.months]]);
   if(scenario.months===24)assert.deepEqual(sections.map((c:typeof sections[number])=>c.regularPaymentMinor),['500000','500000']);
   assert.equal((await head(scope.chatId)).head,complying.id);
   const stored=(await db.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[actor,complying.id])).rows[0].receipt;
   assert.deepEqual(stored.calls,[]);assert.deepEqual(stored.result.staged.execution.metrics,{invocations:2,materializations:0});
   assert.deepEqual(stored.result.reply.answer,exact.answer);
   assert.equal((await submit({...complying,text:scenario.explicit+'!'})).statusCode,409);
   const replay=await submit(complying);assert.equal(replay.statusCode,200,replay.body);
   assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,exact.answer);
   assert.equal((await submit(needCurrency)).statusCode,409);assert.equal((await submit({...complying,id:randomUUID()})).statusCode,409);
   const visible=await call('/finance/analyzer-state',{chatId:scope.chatId});assert.equal(visible.statusCode,200,visible.body);
   assert.ok(visible.json().chats.find((row:{id:string})=>row.id===scope.chatId).messages.some((m:{id:string;answer:{report:unknown}})=>m.id===complying.id&&!!m.answer.report));
   const offView=await call('/finance/analyzer-state',{chatId:scope.chatId},actor,disabled);assert.equal(offView.statusCode,200,offView.body);
   assert.ok(!offView.json().chats.find((row:{id:string})=>row.id===scope.chatId).messages.some((m:{id:string;answer:{report:unknown}})=>m.id===complying.id&&!!m.answer.report));
   await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,opening.id]);
   assert.equal((await submit(complying)).statusCode,409);
   const erased=await call('/finance/analyzer-state',{chatId:scope.chatId});assert.equal(erased.statusCode,200,erased.body);
   assert.ok(!erased.json().chats.find((row:{id:string})=>row.id===scope.chatId).messages.some((m:{id:string;answer:{report:unknown}})=>m.id===complying.id&&!!m.answer.report));
  }
  await t.test('deleting exact parent while holding the final test hook prevents publication and leaves no terminal receipt',async()=>{
   for(const [text,reply] of [
    ['Кредит на 12 месяцев','120000 ₽, 0%'],
    ['Кредит 120000 рублей на 12 месяцев','Почему нужна ставка?'],
    ['Рассчитай заём на 120000 под 20 процентов на 12 месяцев','Сумма кредита: 120000 ₽; ставка кредита: 20% годовых'],
   ] as const){
    const scope=await open(),opening={...scope,id:randomUUID(),text};
    const p=await submit(opening);assert.equal(p.statusCode,200,p.body);
    const terminal={...scope,id:randomUUID(),text:reply};
    let deleted=0;
    beforePublish=async()=>{deleted=(await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,opening.id])).rowCount??0;};
    const response=await submit(terminal);assert.equal(response.statusCode,409,response.body);assert.equal(deleted,1);
    assert.equal((await db.query('SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,terminal.id])).rowCount,0);
    assert.equal((await db.query("SELECT 1 FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2 AND receipt ? 'result'",[actor,terminal.id])).rowCount,0);
    assert.equal((await submit(terminal)).statusCode,409);
   }
  });
  await t.test('two answers racing the active question cannot both publish a result; an explicitly chosen method has one schedule',async()=>{
   const scope=await open(),opening={...scope,id:randomUUID(),text:'Кредит на 12 месяцев'};
   const p=await submit(opening);assert.equal(p.statusCode,200,p.body);
   let entered!:()=>void,release!:()=>void;
   const atCommit=new Promise<void>(r=>{entered=r;}),continueCommit=new Promise<void>(r=>{release=r;});
   beforePublish=async()=>{entered();await continueCommit;};
   const one={...scope,id:randomUUID(),text:'120000 ₽, тип платежей: аннуитет, 0%'};
   const two={...one,id:randomUUID(),text:'240000 ₽, тип платежей: аннуитет, 0%'};
   const held=submit(one);
   let otherResult:Awaited<ReturnType<typeof submit>>;
   try{
    await Promise.race([atCommit,held.then(r=>{throw Error('First completion did not reach C10: '+r.body);})]);
    otherResult=await submit(two);
   }finally{release();}
   const firstResult=await held,both=[firstResult,otherResult];
   assert.deepEqual(both.map(r=>r.statusCode).sort(),[200,409],both.map(r=>r.body).join(' '));
   const winning=both.find(r=>r.statusCode===200)!.json();
   assert.equal(winning.answer.report,undefined);
   assert.equal(winning.answer.calculation.input.payment,'annuity');
   assert.equal(winning.answer.calculation.rows.length,12);
   assert.equal(winning.result.understandingCalls,0);
   assert.equal((await head(scope.chatId)).head,winning.id);
   assert.equal((await db.query('SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND id=ANY($2::uuid[])',[actor,[one.id,two.id]])).rowCount,1);
  });
  }
  assert.equal(providerCalls,0);assert.deepEqual(await financeRows(),initialRows);
  for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
   assert.equal((await db.query('SELECT 1 FROM commerce.'+table+' WHERE user_id=$1',[actor])).rowCount,0);
 }finally{await foreignApp?.close();await disabled?.close();await app?.close();await pg.close();}
});
