import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {readExactRecognitionCalendarWindow,recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {compileRecognitionScopedCompoundPlan,executeRecognitionScopedCompoundPlan,isIssuedRecognitionScopedCompoundPlan,
 readRecognitionScopedCompoundResult,recheckRecognitionScopedCompoundResult} from '../src/analyzer-recognition-scoped-compound-plan.ts';
import {admitRecognitionCoordinatedPublicConcept,admitRecognitionScopedPublicConcept,createRecognitionScopedPublicConceptOfflineInterpreter,
 proveRecognitionScopedPublicConceptLocal,readRecognitionScopedPublicConceptOfflineReceipt} from '../src/analyzer-recognition-scoped-public-concept.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {yandexCatalogWithNameEvidence} from '../src/yandex-runtime.ts';
import {postgresFixture} from './postgres.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {readFrozenB121ExpenseConcept} from './recognition-b121-original.ts';
import {seedSyntheticMetricStatementMonth,seedSyntheticMetricStatementWindow} from './recognition-synthetic-purchase.ts';
import {matchesScopedCompoundLocalPreflight,observeScopedCompoundPublicationPreflight,
 withScopedCompoundPublicationPreflightGrant} from './recognition-scoped-compound-publication-preflight.ts';

const budget=()=>recognitionWorkBudget(performance.now()+10000,()=>performance.now());
test('detached C09 returns native PostgreSQL statement totals and public catalog text only after two actual children and a live manifest',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture();t.after(()=>pg.close());
 const ownerId='d46-scoped-compound-'+randomUUID();
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic compound owner',$2,true,now(),now())",
  [ownerId,ownerId+'@example.test']);
 await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[ownerId]);
 let outbound=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},
  {projectId:'test/d46-scoped-compound',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
 const fixture=syntheticRecognitionCalendar(provider);
 const known=await withinSyntheticCreditActor(pg,ownerId,async db=>{
  await prepareFinance(db,ownerId);
  const epoch=importEpoch(await financeView(db,ownerId));
  await acceptAccount(db,ownerId,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:'Синтетический счёт A'});
  await acceptAccount(db,ownerId,epoch,{id:randomUUID(),bankId:'sber',type:'bank_account',systemName:'Синтетический счёт B'});
  const purchases=await seedSyntheticMetricStatementMonth(db,ownerId,fixture,'01','all',[
   {amountMinor:'-120001',kind:'purchase',role:'expense'},{amountMinor:'-7999',kind:'purchase',role:'expense'}]);
  const partial=await seedSyntheticMetricStatementMonth(db,ownerId,fixture,'03','one',[
   {amountMinor:'-343434',kind:'purchase',role:'expense'}]);
  const october=await seedSyntheticMetricStatementWindow(db,ownerId,fixture,{from:'2026-10-01',through:'2026-10-31',day:'2026-10-15'},'all',[
   {amountMinor:'-180000',kind:'purchase',role:'expense'},{amountMinor:'-2323',kind:'purchase',role:'expense'}]);
  const workspace=await financeView(db,ownerId);
  return {purchases,partial,october,generation:workspace.generation,dataRevision:workspace.revision};
 });
 const {generation,dataRevision}=known;
 const timezone='Europe/Moscow',asOf='2026-12-20T14:00:00.000Z',chatId=randomUUID(),chatEpoch=randomUUID();
 const basis={ownerId,generation,dataRevision,timezone,asOf,chatId,chatEpoch,checkpointHead:null,checkpointMac:null,
  globalScope:'unfiltered',globalRevision:0,globalSnapshotDigest:recognitionDigest({filter:{}}),
  accessRevision:'0',erasureRevision:'0',certificate:recognitionDigest(null),registryVersion:recognitionWire.registry.version!,
  registryHash:recognitionWire.registryHash};
 const text='Покажи сумму расходов за январь 2024 года; отдельно: Что такое инфляция?';
 const issue=(question=text)=>withinSyntheticCreditActor(pg,ownerId,async db=>{
  const s=issueRecognitionCatalogSource({requestId:randomUUID(),basisDigest:recognitionDigest(basis),sourceDigest:recognitionDigest(question)},
   question,await yandexCatalogWithNameEvidence(db,ownerId),budget());
  assert.equal(s.status,'issued');return s.source;
 });
 const trust=recognitionCalendarTrust(provider);assert.ok(trust);
 let currentReadable=true,checks=0,actualReads=0,claims=0;
 const current=()=>withinSyntheticCreditActor(pg,ownerId,async db=>{
  const w=await financeView(db,ownerId);
  return currentReadable&&w.generation===generation&&w.revision===dataRevision;
 });
 const context:Parameters<typeof executeRecognitionScopedCompoundPlan>[1]={
  basis,
  within:run=>withinSyntheticCreditActor(pg,ownerId,async db=>{
   const w=await financeView(db,ownerId);checks++;
   assert.ok(currentReadable&&w.generation===generation&&w.revision===dataRevision);
   return run(db);
  }),
  readExactLedgerCalendar(db,range,dataset,declared){
   actualReads++;return readExactRecognitionCalendarWindow(db,{ownerId,generation,timezone,asOf},range,trust,dataset,declared);
  },
 };
 const prepare=async(q=text)=>{
  const source=await issue(q),grant=admitRecognitionScopedPublicConcept(source,basis,budget());
  assert.ok(grant);
  const c04=proveRecognitionScopedPublicConceptLocal(grant,source,basis,budget());assert.ok(c04);
  const plan=await compileRecognitionScopedCompoundPlan(grant,c04,source,basis,current,budget());
  assert.ok(plan);
  return {source,plan};
 };
 const {source,plan}=await prepare();
 const sameOwnerClaim=async(p:typeof plan)=>{
  assert.equal(p,plan);assert.ok(isIssuedRecognitionScopedCompoundPlan(p,source,basis));
  claims++;return true;
 };
 // Even racing invocations cannot claim the exact union twice; its native
 // financial read still runs under the existing complete native plan.
 const [result,duplicate]=await Promise.all([
  executeRecognitionScopedCompoundPlan(plan,context,sameOwnerClaim,budget()),
  executeRecognitionScopedCompoundPlan(plan,context,sameOwnerClaim,budget()),
 ]);
 assert.ok(result);assert.equal(duplicate,null);assert.equal(claims,1);
 const display=readRecognitionScopedCompoundResult(result,plan,source,basis);
 assert.ok(display);assert.equal(display.outerPlanDigest,plan.outerPlanDigest);
 assert.deepEqual(display.native.period,{start:'2024-01-01',end:'2024-02-01'});
 assert.equal(display.native.totalMinor,'128000');assert.equal(display.native.count,2);
 assert.deepEqual(display.native.transactions,known.purchases.transactionIds.sort());
 assert.deepEqual(display.native.statementFiles,known.purchases.files);
 assert.equal(display.glossary.definition,findFinancialGlossaryTerm('инфляция')?.definition);
 assert.equal(display.glossary.route,'local');
 assert.notEqual(display.native.receiptDigest,display.glossary.receiptDigest);
 assert.notEqual(display.native.planDigest,display.glossary.planDigest);
 assert.equal(display.glossary.planDigest,plan.glossary.planDigest);
 assert.equal(display.native.planDigest,plan.native.planDigest);
 assert.equal(readRecognitionScopedCompoundResult({...result},plan,source,basis),null);
 assert.equal(readRecognitionScopedCompoundResult(result,{...plan},source,basis),null);
 assert.equal(readRecognitionScopedCompoundResult(result,plan,source,{...basis,ownerId:'other-owner'}),null);
 assert.equal(await recheckRecognitionScopedCompoundResult(result,plan,source,basis,budget()),display);
 assert.ok(actualReads>=3&&checks>=3,'native invocation and two exact current manifest attestations are real reads');
 assert.equal(display.interpretationReceiptDigest,null);

 const scope={ownerId,chatId,chatEpoch,generation};
 const preflight=<T>(fn:Parameters<typeof withScopedCompoundPublicationPreflightGrant<T>>[2])=>
  withinSyntheticCreditActor(pg,ownerId,db=>withScopedCompoundPublicationPreflightGrant(db,scope,fn));
 const observe=()=>preflight(g=>observeScopedCompoundPublicationPreflight(g,plan,result,source,basis,budget()));
 const checked=await observe();
 assert.equal(checked.status,'preflight_only');assert.ok('marker' in checked);
 const mark=checked.marker;
 assert.equal(mark.resultDigest,display.resultDigest);assert.equal(mark.outerPlanDigest,display.outerPlanDigest);
 assert.equal(mark.partitionDigest,display.partitionDigest);assert.deepEqual(mark.frame,display.frame);
 assert.equal(mark.native.role,'certified_ledger_total');assert.equal(mark.glossary.role,'public_catalog_definition');
 assert.equal(mark.native.windowDigest,display.native.windowDigest);assert.equal(mark.native.contributorDigest,display.native.contributorDigest);
 assert.equal(mark.native.transactionsDigest,recognitionDigest([...display.native.transactions]));
 assert.equal(mark.native.statementFilesDigest,recognitionDigest([...display.native.statementFiles]));
 assert.equal(mark.glossary.definitionDigest,display.glossary.definitionDigest);
 assert.deepEqual(mark.accounting,{kind:'zero_preflight_rows',dispatches:0,reservations:0});
 assert.deepEqual(checked.view.sections,[
  {kind:'certified_ledger_total',metric:'expenses',period:{start:'2024-01-01',end:'2024-02-01'},totalMinor:'128000',count:2},
  {kind:'public_catalog_definition',concept:display.glossary.concept,definition:display.glossary.definition},
 ]);
 const markerBytes=JSON.stringify(mark);
 for(const privateField of [ownerId,chatId,chatEpoch,generation,source.evidence.text,display.glossary.definition,
  '"128000"',...display.native.transactions,...display.native.statementFiles])assert.ok(!markerBytes.includes(privateField));
 assert.equal(await preflight(g=>matchesScopedCompoundLocalPreflight(JSON.parse(markerBytes),g,plan,result,source,basis,budget())),true);
 assert.equal(await preflight(g=>matchesScopedCompoundLocalPreflight({...mark,accounting:{...mark.accounting,dispatches:1}},
  g,plan,result,source,basis,budget())),false);
 const expired=await preflight(async g=>g);
 assert.deepEqual(await observeScopedCompoundPublicationPreflight(expired,plan,result,source,basis,budget()),
  {status:'blocked',reason:'SCOPED_C10_PREFLIGHT_SCOPE_DENIED'});
 assert.deepEqual(await preflight(g=>observeScopedCompoundPublicationPreflight(g,plan,result,source,{...basis,chatEpoch:randomUUID()},budget())),
  {status:'blocked',reason:'SCOPED_C10_PREFLIGHT_SCOPE_DENIED'});

 // One synthetically interpreted public sentence, still actual native
 // PostgreSQL ledger calculation and a catalog-owned (not model) definition.
 const publicText='Термин: аннуитетный платёж. О чём тут вообще речь?';
 const mixedSource=await issue(text.replace('Что такое инфляция?',publicText));
 const grant=admitRecognitionScopedPublicConcept(mixedSource,basis,budget());assert.ok(grant);
 const held=createRecognitionScopedPublicConceptOfflineInterpreter({now:()=>performance.now(),current});
 const slot=held.open(grant,mixedSource,basis);assert.ok(slot);
 const quote=await held.quote(slot,performance.now()+8000);assert.ok(quote);
 const script={reply:JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:publicText}}]})};
 const delivered=await held.dispatch(quote,script,budget());assert.ok(delivered?.proof);
 assert.doesNotMatch(delivered.wire,/январь|2024|128000|workspace_ledger|ownerId|expense|finance\\.transaction/u);
 const interpreted=await compileRecognitionScopedCompoundPlan(grant,delivered.proof,mixedSource,basis,current,budget());assert.ok(interpreted);
 const interpretedResult=await executeRecognitionScopedCompoundPlan(interpreted,context,async()=>true,budget());assert.ok(interpretedResult);
 const confirmed=readRecognitionScopedCompoundResult(interpretedResult,interpreted,mixedSource,basis);assert.ok(confirmed);
 assert.equal(confirmed.native.totalMinor,'128000');
 assert.equal(confirmed.glossary.definition,findFinancialGlossaryTerm('аннуитетный платёж')?.definition);
 assert.equal(confirmed.glossary.route,'interpret');
 const receipt=readRecognitionScopedPublicConceptOfflineReceipt(delivered.proof,grant,mixedSource,basis);
 assert.ok(receipt&&receipt.reservations===1&&receipt.dispatches===1);assert.equal(confirmed.interpretationReceiptDigest,receipt.digest);
 assert.equal(await held.dispatch(quote,script,budget()),null);
 assert.equal(await executeRecognitionScopedCompoundPlan(interpreted,context,async()=>true,budget()),null);
 assert.equal(await recheckRecognitionScopedCompoundResult(interpretedResult,interpreted,mixedSource,basis,budget()),confirmed);
 // Successful but only in-process interpretation is not a recorded scoped
 // Finance dispatch. Still no partial output or publication marker.
 assert.deepEqual(await preflight(g=>observeScopedCompoundPublicationPreflight(g,interpreted,interpretedResult,mixedSource,basis,budget())),
  {status:'blocked',reason:'SCOPED_C10_DURABLE_DISPATCH_UNAVAILABLE'});
 retireRecognitionExtractionSource(mixedSource);

 const missing=await prepare(text.replace('январь','март'));
 assert.equal(await executeRecognitionScopedCompoundPlan(missing.plan,context,async()=>true,budget()),null,
  'a partial statement and an otherwise known glossary term cannot produce certified compound output');
 fixture.forget(known.purchases.emptyFile);
 assert.equal(await recheckRecognitionScopedCompoundResult(result,plan,source,basis,budget()),null,
  'even withdrawal of the history-only empty account receipt blocks C10');
 assert.deepEqual(await observe(),{status:'blocked',reason:'SCOPED_C10_SOURCE_STALE'});
 await withinSyntheticCreditActor(pg,ownerId,db=>fixture.record(db,ownerId,generation,known.purchases.seeds));
 assert.equal(await recheckRecognitionScopedCompoundResult(result,plan,source,basis,budget()),display);
 // Keep the entire frozen question, request it with genuine signed complete
 // October coverage, and still stop before one financial read: no scalar role.
 const original=readFrozenB121ExpenseConcept();
 const frozenSource=await issue(original.text),beforeFrozen=actualReads;
 assert.equal(admitRecognitionCoordinatedPublicConcept(frozenSource,basis,budget()),null);
 assert.equal(actualReads,beforeFrozen);
 // Independent authored control, not a rewritten original or its oracle.
 const coordinated=await issue('Покажи сумму расходов за октябрь 2026 и расскажи, что означает ликвидность.');
 const conjunction=admitRecognitionCoordinatedPublicConcept(coordinated,basis,budget());assert.ok(conjunction);
 assert.equal(admitRecognitionScopedPublicConcept(coordinated,basis,budget()),null);
 assert.equal(held.open(conjunction,coordinated,basis),null);
 const precise=proveRecognitionScopedPublicConceptLocal(conjunction,coordinated,basis,budget());assert.ok(precise);
 const coordinatedPlan=await compileRecognitionScopedCompoundPlan(conjunction,precise,coordinated,basis,current,budget());assert.ok(coordinatedPlan);
 const coordinatedResult=await executeRecognitionScopedCompoundPlan(coordinatedPlan,context,async()=>true,budget());assert.ok(coordinatedResult);
 const coordinatedView=readRecognitionScopedCompoundResult(coordinatedResult,coordinatedPlan,coordinated,basis);assert.ok(coordinatedView);
 assert.deepEqual(coordinatedView.native.period,{start:'2026-10-01',end:'2026-11-01'});
 assert.equal(coordinatedView.native.totalMinor,'182323');assert.equal(coordinatedView.native.count,2);
 assert.deepEqual(coordinatedView.native.transactions,known.october.transactionIds.sort());
 assert.deepEqual(coordinatedView.native.statementFiles,known.october.files);
 assert.equal(coordinatedView.glossary.definition,findFinancialGlossaryTerm('ликвидность')?.definition);
 assert.equal(coordinatedView.interpretationReceiptDigest,null);
 assert.equal(readRecognitionScopedCompoundResult(coordinatedResult,coordinatedPlan,coordinated,{...basis,ownerId:'another-owner'}),null);
 const verified=await preflight(g=>observeScopedCompoundPublicationPreflight(g,coordinatedPlan,coordinatedResult,coordinated,basis,budget()));
 assert.equal(verified.status,'preflight_only');
 fixture.forget(known.october.emptyFile);
 assert.equal(await recheckRecognitionScopedCompoundResult(coordinatedResult,coordinatedPlan,coordinated,basis,budget()),null);
 assert.equal(await recheckRecognitionScopedCompoundResult(result,plan,source,basis,budget()),display);
 retireRecognitionExtractionSource(frozenSource);retireRecognitionExtractionSource(coordinated);
 currentReadable=false;
 assert.equal(await recheckRecognitionScopedCompoundResult(result,plan,source,basis,budget()),null);
 const before=actualReads;
 retireRecognitionExtractionSource(source);
 assert.equal(readRecognitionScopedCompoundResult(result,plan,source,basis),null);
 assert.equal(await recheckRecognitionScopedCompoundResult(result,plan,source,basis,budget()),null);
 assert.equal(actualReads,before);
 assert.equal(outbound,0);
 assert.equal((await pg.owner.query('SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1',[ownerId])).rowCount,0);
 assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_message WHERE user_id=$1',[ownerId])).rowCount,0);
 console.log('SCOPED_C10_LOCAL_PREFLIGHT_ONLY; NO_DURABLE_CALLS; VALID_OFFLINE_INTERPRETATION_NOT_PUBLISHABLE');
});
