import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {purchaseComparisonManifestMatches,recognitionJointPurchasePeriodAnswer} from '../src/analyzer-recognition-joint-purchases.ts';
import {requiredRecognitionLedgerWindows} from '../src/analyzer-recognition-ledger-window.ts';
import {recognitionPurchaseStatisticMetadata} from '../src/analyzer-recognition-purchase-statistics.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages,type RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,commitFinance,financeView,importEpoch,prepareFinance,previewFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {seedSyntheticMetricStatementMonth,seedSyntheticMetricStatementWindow} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

test('purchase comparison compares only like posted purchases; never publishes uncertified absence on initial, repeat or transcript',
 {skip:!process.env.SECURITY_TEST_DATABASE_URL},async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture();t.after(()=>pg.close());
 const owner='synthetic-d41-mean-'+randomUUID(),outsider='synthetic-d41-foreign-'+randomUUID(),password=token()+'!Aa';
 for(const id of [owner,outsider]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic purchase comparison',$2,true,now(),now())",[id,id+'@example.test']);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
  await withinSyntheticCreditActor(pg,id,async db=>{await prepareFinance(db,id);await financeProfile(db,id,{timezone:'Europe/Moscow',followsDevice:false});});
 }
 let outbound=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('MODEL_OUTBOUND_FORBIDDEN');},{
  projectId:'test/d41-purchase-comparison',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
 const authority=syntheticRecognitionCalendar(provider);
 const seeded=await withinSyntheticCreditActor(pg,owner,async db=>{
  for(const name of ['Учебный расчётный счёт','Учебный дополнительный счёт']){
   const w=await financeView(db,owner);await acceptAccount(db,owner,importEpoch(w),{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:name});
  }
  const purchase=(amountMinor:string)=>({amountMinor,kind:'purchase' as const,role:'expense' as const});
  const jan=await seedSyntheticMetricStatementMonth(db,owner,authority,'01','all',[{amountMinor:'840000',kind:'transfer_in',role:'neutral'}]);
  const mar=await seedSyntheticMetricStatementMonth(db,owner,authority,'03','all',[
   purchase('-180000'),purchase('-62000'),{amountMinor:'38000',kind:'refund',role:'expense'}]);
  const may=await seedSyntheticMetricStatementMonth(db,owner,authority,'05','one',[purchase('-76700')]);
  const sep=await seedSyntheticMetricStatementWindow(db,owner,authority,{from:'2024-09-01',through:'2024-09-30',day:'2024-09-15'},'all',
   [purchase('-150000'),purchase('-100000'),purchase('-50000')]);
  // One physical purchase consists of two counted expense parts and one neutral
  // part. It contributes 180.00+400.00, counts once and excludes 1,220.00.
  const w=await financeView(db,owner),actionId=randomUUID();
  await previewFinance(db,owner,{actionId,generation:w.generation,revision:w.revision,intent:{kind:'components',id:mar.transactionId,
   parts:[{type:'other',role:'expense',amountMinor:'-18000'},{type:'other',role:'expense',amountMinor:'-40000'},{type:'other',role:'neutral',amountMinor:'-122000'}]}});
  await commitFinance(db,owner,{actionId});
  return {jan,mar,may,sep,generation:w.generation};
 });
 const origin='http://127.0.0.1:3100',key=randomBytes(32);
 const stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 const cfg:Config={profile:'finance',pool:pg.finance,baseURL:origin,origin,authSecret:token(),wrappingKey:key,environment:'test',assistantProvider:provider};
 const start=async(id:string)=>{
  const server=await createServer({...cfg,analyzerNextEmails:[id+'@example.test']},
   createRecognitionHttpTestRuntime(undefined,undefined,rows=>{if(rows[0])stages.set(rows[0].requestId,rows);}));
  t.after(()=>server.close());await server.fastify.listen({host:'127.0.0.1',port:0});
  const address=server.fastify.server.address();assert.ok(address&&typeof address==='object'&&address.address==='127.0.0.1');
  return 'http://127.0.0.1:'+address.port;
 };
 const api=await start(owner),foreignApi=await start(outsider);
 const post=(path:string,body:object,cookie?:string,target=api)=>fetch(target+path,{method:'POST',redirect:'error',headers:{
  origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 const login=async(id:string,target:string)=>{
  const response=await post('/auth/sign-in/email',{email:id+'@example.test',password},undefined,target);assert.equal(response.status,200);
  const cookie=response.headers.getSetCookie().map(s=>s.split(';',1)[0]).join('; ');assert.ok(cookie);return cookie;
 };
 const mine=await login(owner,api),foreign=await login(outsider,foreignApi);
 const fresh=async(text:string)=>{
  const r=await post('/finance/analyzer-chat',{id:randomUUID(),create:true},mine);assert.equal(r.status,200);
  const {id:chatId,chatEpoch}=await r.json();return {id:randomUUID(),chatId,chatEpoch,text,generation:seeded.generation,globalRevision:0};
 };
 type Body=Awaited<ReturnType<typeof fresh>>;
 const turn=async(body:Body,target=api)=>{
  const r=await post('/finance/analyzer-task',body,mine,target),reply=await r.json();assert.equal(r.status,200,JSON.stringify(reply));
  assert.equal(reply.id,body.id);assert.equal(reply.result.understandingCalls,0);return reply;
 };
 const read=async(body:Body,target=api)=>{
  const r=await post('/finance/analyzer-state',{chatId:body.chatId},mine,target);assert.equal(r.status,200);
  return (await r.json()).chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
 };
 const stored=async(body:Body)=>(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[owner,body.id])).rows[0].receipt;
 const before=await syntheticCreditProtectedState(pg,'browser-neutral-context');
 const exact=await fresh('Сопоставь среднюю сумму покупки за март 2024 относительно сентября 2024');
 const exactReply=await turn(exact);assert.equal(exactReply.result.status,'ok');
 assert.deepEqual(exactReply.answer.query.filter,{from:'2024-03-01',through:'2024-03-31',kind:'purchase'});
 assert.deepEqual(exactReply.answer.query.options.comparisonPeriod,{from:'2024-09-01',through:'2024-09-30'});
 assert.equal(exactReply.answer.analysis.count,2);assert.equal(exactReply.answer.analysis.sum,'120000');
 assert.equal(exactReply.answer.analysis.value,'60000');assert.equal(exactReply.answer.analysis.previousValue,'100000');
 assert.deepEqual(exactReply.answer.analysis.comparison,{previousValue:'100000',difference:'-40000'});
 const receipt=await stored(exact);
 assert.equal(receipt.result.ledgerWindows.length,2);
 assert.deepEqual(receipt.result.staged.execution.outputs.map((r:{outputs:{fact:{quality:string;value:{analysis:{count:number;sum:string}};referenceEligible:unknown}}[]})=>{
  const [o]=r.outputs;return [o!.fact.quality,o!.fact.value.analysis.count,o!.fact.value.analysis.sum,o!.fact.referenceEligible];
 }),[['exact',3,'300000',false],['exact',2,'120000',false]]);
 assert.ok(isDeliveredRecognitionHttpStages(stages.get(exact.id)!));assert.deepEqual(receipt.calls,[]);
 assert.deepEqual((await turn(exact)).answer,exactReply.answer);
 assert.deepEqual((await read(exact))?.answer,exactReply.answer);
 const denied=await post('/finance/analyzer-task',exact,foreign,foreignApi);assert.notEqual(denied.status,200);assert.equal((await denied.json()).answer,undefined);

 // D42: existing C09/C10 can retain verified absence only when an
 // independently requested count is a real registered leaf of this turn.
 // No model, fabricated zero mean, or cross-chat proof borrowing.
 const zeroQuestion=await fresh('Сколько покупок было и какова средняя сумма за январь 2024?');
 const zero=await turn(zeroQuestion),zeroStored=(await stored(zeroQuestion)).result;
 assert.equal(zero.result.status,'partial');assert.equal(zero.answer.analysis,undefined);assert.equal(zero.answer.query,undefined);
 assert.equal(zero.answer.report.sections[0].answer.query.metric,'operation_count');
 assert.deepEqual(zero.answer.report.sections[0].answer.query.filter,{from:'2024-01-01',through:'2024-01-31',kind:'purchase'});
 assert.equal(zero.answer.report.sections[0].answer.analysis.unit,'count');
 assert.equal(zero.answer.report.sections[0].answer.analysis.value,'0');
 assert.equal(zero.answer.report.sections[1].answer,undefined);
 assert.match(zero.answer.report.sections[1].error.text,/Средняя сумма не определена: в сверенном периоде покупок нет/u);
 const [zeroCount,emptyMean]=zeroStored.staged.execution.outputs.map((r:{outputs:unknown[]})=>r.outputs[0]);
 assert.equal(zeroCount.fact.quality,'exact');assert.equal(zeroCount.fact.referenceEligible,false);
 assert.equal(zeroCount.fact.provenance.stepId,'joint-purchase-period-count');
 assert.deepEqual(emptyMean.fact,{quality:'unavailable',reason:'ledger_no_purchases_for_statistic'});
 assert.deepEqual(requiredRecognitionLedgerWindows(zeroStored.staged.execution),[{from:'2024-01-01',through:'2024-01-31'}]);
 assert.deepEqual(zeroStored.ledgerWindows[0].fileIds,seeded.jan.files);
 const restartedApi=await start(owner);
 assert.deepEqual((await turn(zeroQuestion,restartedApi)).answer,zero.answer);
 assert.deepEqual((await read(zeroQuestion,restartedApi))?.answer,zero.answer);
 const foreignZero=await post('/finance/analyzer-task',zeroQuestion,foreign,foreignApi);
 assert.notEqual(foreignZero.status,200);assert.equal((await foreignZero.json()).answer,undefined);

 const janBoundary='Сравни средний чек за январь 2024 и за март 2024';
 const body=await fresh(janBoundary),partial=await turn(body);
 assert.equal(partial.result.status,'partial');assert.equal(partial.answer.query,undefined);assert.equal(partial.answer.analysis,undefined);
 assert.equal(partial.answer.report.sections[0].answer,undefined);
 assert.equal(partial.answer.report.sections[1].answer.analysis.value,'60000');
 const observedComparison=(await stored(body)).result;
 const comparisonWindows=observedComparison.ledgerWindows;
 assert.deepEqual(comparisonWindows.map((m:{from:string})=>m.from),['2024-03-01']);
 assert.deepEqual(requiredRecognitionLedgerWindows(observedComparison.staged.execution),[{from:'2024-03-01',through:'2024-03-31'}]);
 assert.deepEqual(observedComparison.staged.execution.outputs[0].outputs[0].fact,emptyMean.fact,
  'the same unavailable mean value has no independent authority to certify an empty side');
 assert.ok(purchaseComparisonManifestMatches(observedComparison.staged.execution,comparisonWindows));
 assert.equal(purchaseComparisonManifestMatches(observedComparison.staged.execution,[...comparisonWindows,...zeroStored.ledgerWindows]),false,
  'a separately issued exact count window cannot be appended to this comparison');
 // The authentic count is not a monetary mean or transferable proof. This
 // is a private contract check, never passed to any writer or HTTP client.
 const wrongLeaf=structuredClone(observedComparison.staged.execution);
 wrongLeaf.outputs[0].outputs[0]=zeroCount;wrongLeaf.outputs[0].status='ok';wrongLeaf.nodeStates[0][1]='ok';
 assert.equal(recognitionJointPurchasePeriodAnswer(wrongLeaf),null);
 const fabricatedMean=structuredClone(zeroCount);
 const meanQuery={...fabricatedMean.fact.value.query,metric:'gross_expenses',options:{statistic:'mean'}};
 fabricatedMean.fact.value={query:meanQuery,analysis:{...fabricatedMean.fact.value.analysis,statistic:'mean',unit:'money',value:'0',mean:'0'}};
 fabricatedMean.fact.provenance={...fabricatedMean.fact.provenance,statistic:'mean',metric:'gross_expenses',unit:'RUB',queryDigest:recognitionDigest(meanQuery)};
 assert.equal(recognitionPurchaseStatisticMetadata(fabricatedMean),null,
  'zero count still cannot be represented as an exact money-valued mean');
 authority.forget(seeded.jan.emptyFile);
 const zeroStale=await post('/finance/analyzer-task',zeroQuestion,mine,restartedApi);
 assert.equal(zeroStale.status,409);assert.equal((await zeroStale.json()).answer,undefined);
 const hidden=await read(zeroQuestion,restartedApi);
 assert.equal(hidden?.recognitionDisplay.kind,'historical_unavailable');
 assert.doesNotMatch(hidden?.answer.text??'',/в сверенном периоде покупок нет/u);
 const nowUnknown=await turn(await fresh(zeroQuestion.text),restartedApi);
 assert.equal(nowUnknown.result.status,'unavailable');
 assert.ok(nowUnknown.answer.report.sections.every((s:{answer?:unknown;error?:unknown})=>s.error&&!s.answer));
 assert.doesNotMatch(nowUnknown.answer.text,/в сверенном периоде покупок нет|₽/u);
 const next=await turn(await fresh(janBoundary)),replayed=await turn(body);
 assert.deepEqual(replayed.answer.report.sections[0],next.answer.report.sections[0],
  'replay may not claim certified absence differently from a fresh current read after withdrawal');
 assert.doesNotMatch(partial.answer.report.sections[0].error.text,/сверенном периоде нет покупок/u);
 assert.deepEqual(replayed.answer,partial.answer);
 assert.deepEqual((await read(body))?.answer,partial.answer);

 const insufficient=await turn(await fresh('Сравни средний чек за январь 2024 и за июль 2024'));
 assert.equal(insufficient.result.status,'unavailable');
 assert.ok(insufficient.answer.report.sections.every((s:{answer?:unknown;error?:unknown})=>s.error&&!s.answer));
 assert.doesNotMatch(insufficient.answer.text,/\d|₽/u);
 const mayPartial=await turn(await fresh('Сравни средний чек за март 2024 и за май 2024'));
 assert.equal(mayPartial.result.status,'partial');assert.equal(mayPartial.answer.analysis,undefined);
 assert.match(mayPartial.answer.report.sections[1].answer.text,/Только по сохранённым покупкам/u);
 assert.equal(mayPartial.answer.report.sections[1].answer.analysis.comparison,undefined);
 const daily=await turn(await fresh('Сравни средние расходы за день за март 2024 и за сентябрь 2024'));
 // A supported calendar-day comparison is a different calculation, not a
 // reason to dispatch the purchase comparison or reuse its denominator.
 assert.notEqual(daily.answer.query?.filter?.kind,'purchase');
 assert.ok(daily.answer.report?.sections.every((s:{answer?:{query?:{filter?:{kind?:string}}}})=>s.answer?.query?.filter?.kind!=='purchase')??true);
 const wrong=await turn(await fresh('Сравни средний чек и количество покупок за март 2024 и за сентябрь 2024'));
 assert.equal(wrong.result.planDigest,null);assert.equal(wrong.answer.analysis,undefined);assert.equal(wrong.answer.report,undefined);
 authority.forget(seeded.sep.emptyFile);
 const stale=await post('/finance/analyzer-task',exact,mine);
 assert.equal(stale.status,409);assert.equal((await stale.json()).answer,undefined);
 assert.equal((await read(exact))?.recognitionDisplay.kind,'historical_unavailable');
 assert.equal(await syntheticCreditProtectedState(pg,'browser-neutral-context'),before);assert.equal(outbound,0);
});
