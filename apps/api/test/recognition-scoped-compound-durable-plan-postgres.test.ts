import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID} from 'node:crypto';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {requireCurrentOwnedPublicationSession,withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {runSyntheticScopedConceptDispatch} from '../src/analyzer-next-store.ts';
import {readExactRecognitionCalendarWindow,recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {createRecognitionNativeScopedDurableGrant,readRecognitionDurableScopedConcept} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import type {RecognitionDurableScopedConceptWitness} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import {matchesRecognitionDurableScopedCompoundPresentation} from '../src/analyzer-recognition-scoped-compound-durable-presentation.ts';
import {compileRecognitionDurablyScopedCompoundPlan,compileRecognitionScopedCompoundPlan,executeRecognitionDurablyScopedCompoundPlan,
 readRecognitionDurablyScopedCompoundResult,recheckRecognitionDurablyScopedCompoundResult} from '../src/analyzer-recognition-scoped-compound-plan.ts';
import {admitRecognitionScopedPublicConcept,createRecognitionScopedPublicConceptOfflineInterpreter,
 readRecognitionScopedPublicConceptOfflineReceipt} from '../src/analyzer-recognition-scoped-public-concept.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {postgresFixture} from './postgres.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';
import {inspectDurableScopedCompoundC10Preflight} from './recognition-scoped-compound-durable-c10-preflight.ts';
import {matchesRecognitionScopedCompoundStagedProjection,prepareRecognitionScopedCompoundStagedProjection,
 readRecognitionScopedCompoundStagedProjection,recheckRecognitionScopedCompoundStagedProjection}
 from '../src/analyzer-recognition-scoped-compound-staged-projection.ts';
import {recheckRecognitionScopedCompoundNativePins} from '../src/analyzer-recognition-scoped-compound-native-pins.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';

const budget=()=>recognitionWorkBudget(performance.now()+10000,()=>performance.now());
const publicQuestion='Термин: аннуитетный платёж. О чём тут вообще речь?';
const rawSemantic=JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:publicQuestion}}]});

test('durable C09 requires the actual joined scoped receipt, exact native sources and one whole-plan claim without publishing',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture();t.after(()=>pg.close());
 const ownerId='synthetic-scoped-concept-'+randomUUID(),sessionId=randomUUID();
 const chatId=randomUUID(),chatEpoch=randomUUID(),text='Покажи сумму расходов за январь 2024 года; отдельно: '+publicQuestion;
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic durable compound',$2,true,now(),now())",
  [ownerId,ownerId+'@example.test']);
 await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[ownerId]);
 await pg.owner.query("INSERT INTO identity.auth_session(id,token,user_id,expires_at,created_at,updated_at) VALUES($1,$2,$3,now()+interval '1 hour',now(),now())",
  [sessionId,randomUUID(),ownerId]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[ownerId]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[ownerId]);
 let outbound=0,dispatches=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},
  {projectId:'test/scoped-concept/d47-native-c09',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
 const fixture=syntheticRecognitionCalendar(provider);
 const known=await withinSyntheticCreditActor(pg,ownerId,async db=>{
  await prepareFinance(db,ownerId);await financeProfile(db,ownerId,{timezone:'Europe/Moscow',followsDevice:false});
  const epoch=importEpoch(await financeView(db,ownerId));
  await acceptAccount(db,ownerId,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:'Синтетический счёт A'});
  await acceptAccount(db,ownerId,epoch,{id:randomUUID(),bankId:'sber',type:'bank_account',systemName:'Синтетический счёт B'});
  await db.query('INSERT INTO finance.analyzer_chat(user_id,id,epoch) VALUES($1,$2,$3)',[ownerId,chatId,chatEpoch]);
  const purchases=await seedSyntheticMetricStatementMonth(db,ownerId,fixture,'01','all',[
   {amountMinor:'-120001',kind:'purchase',role:'expense'},{amountMinor:'-7999',kind:'purchase',role:'expense'}]);
  const workspace=await financeView(db,ownerId);
  return {purchases,generation:workspace.generation,dataRevision:workspace.revision};
 });
 const trust=recognitionCalendarTrust(provider);assert.ok(trust);
 const request={id:randomUUID(),chatId,chatEpoch,generation:known.generation,globalRevision:0,text};
 const authorize=withNextPublicationSession(db=>requireCurrentOwnedPublicationSession(db,{ownerId,sessionId}),ownerId,sessionId);
 const ticket=createRecognitionNativeScopedDurableGrant(pg.finance,provider,ownerId,request.id,{reply:rawSemantic},count=>{dispatches=count;});
 assert.ok(ticket);
 const key=randomBytes(32);
 let stopCheck:(()=>boolean)|undefined,actualReads=0,claims=0;
 let afterLeaseCheck:(()=>Promise<unknown>)|undefined;
 await runSyntheticScopedConceptDispatch(pg.finance,ownerId,request,provider,key,authorize,ticket,async ({
  witness,grant,source,basis,within,
 })=>{
  const p=readRecognitionDurableScopedConcept(witness,grant,source,basis);
  assert.ok(p&&p.scopedProof);assert.equal(p.parentFrame.requestId,request.id);
  const scope={ownerId,generation:known.generation,timezone:basis.timezone,asOf:basis.asOf};
  assert.equal(typeof scope.timezone,'string');assert.equal(typeof scope.asOf,'string');
  const current=()=>within(async()=>true);
  const context:Parameters<typeof executeRecognitionDurablyScopedCompoundPlan>[1]={
   basis,within,readExactLedgerCalendar(db,range,dataset,declared){
    actualReads++;return readExactRecognitionCalendarWindow(db,{...scope,timezone:scope.timezone as string,asOf:scope.asOf as string},range,trust,dataset,declared);
   },
  };
  assert.equal(await compileRecognitionScopedCompoundPlan(grant,p.scopedProof,source,basis,current,budget()),null,
   'durable interpretation never impersonates the detached mock slot');
  assert.equal(await compileRecognitionDurablyScopedCompoundPlan({...witness},grant,source,basis,current,budget()),null);
  assert.equal(await compileRecognitionDurablyScopedCompoundPlan(witness,grant,source,{...basis,chatEpoch:randomUUID()},current,budget()),null);
  assert.equal(await compileRecognitionDurablyScopedCompoundPlan(witness,grant,source,{...basis,ownerId:'another-owner'},current,budget()),null);
  const another=admitRecognitionScopedPublicConcept(source,basis,budget());assert.ok(another&&another!==grant);
  assert.equal(await compileRecognitionDurablyScopedCompoundPlan(witness,another,source,basis,current,budget()),null,'new quote/grant identity needs its own joined match');
  const detached=createRecognitionScopedPublicConceptOfflineInterpreter({now:()=>performance.now(),current});
  const slot=detached.open(another,source,basis);assert.ok(slot);
  const quote=await detached.quote(slot,performance.now()+8000);assert.ok(quote);
  const receipt=await detached.dispatch(quote,{reply:rawSemantic},budget());assert.ok(receipt?.proof);
  const mock=readRecognitionScopedPublicConceptOfflineReceipt(receipt.proof,another,source,basis);assert.ok(mock);
  assert.equal(await compileRecognitionDurablyScopedCompoundPlan(mock as unknown as RecognitionDurableScopedConceptWitness,
   another,source,basis,current,budget()),null,'a definite offline interpretation does not prove a native held or settled row');
  const plan=await compileRecognitionDurablyScopedCompoundPlan(witness,grant,source,basis,current,budget());
  const second=await compileRecognitionDurablyScopedCompoundPlan(witness,grant,source,basis,current,budget());assert.ok(plan&&second);
  const [result,repeated]=await Promise.all([
   executeRecognitionDurablyScopedCompoundPlan(plan,context,async candidate=>{assert.equal(candidate,plan);claims++;return current();},budget()),
   executeRecognitionDurablyScopedCompoundPlan(second,context,async()=>{claims++;return current();},budget()),
  ]);
  assert.ok(result);assert.equal(repeated,null);assert.equal(claims,1);
  const shown=readRecognitionDurablyScopedCompoundResult(result,plan,source,basis);assert.ok(shown);
  assert.equal(shown.native.totalMinor,'128000');assert.equal(shown.native.count,2);
  assert.deepEqual(shown.native.transactions,known.purchases.transactionIds.sort());
  assert.deepEqual(shown.native.statementFiles,known.purchases.files);
  assert.equal(shown.glossary.definition,findFinancialGlossaryTerm('аннуитетный платёж')?.definition);
  assert.equal(shown.manifest.settlement.bindingDigest,witness.bindingDigest);
  assert.equal(shown.manifest.settlement.settlementDigest,witness.settlementDigest);
  assert.equal(shown.manifest.settlement.quoteWireDigest,p.quoteWireDigest);
  assert.equal(shown.manifest.settlement.acceptedSemanticDigest,p.acceptedSemanticDigest);
  assert.equal(shown.manifest.outerPlanDigest,plan.outerPlanDigest);
  assert.notEqual(shown.manifest.native.planDigest,shown.manifest.glossary.planDigest);
  assert.ok(matchesRecognitionDurableScopedCompoundPresentation(shown.manifest,shown.answer,basis));
  assert.equal(readRecognitionDurablyScopedCompoundResult({...result},plan,source,basis),null);
  assert.equal(await recheckRecognitionDurablyScopedCompoundResult(result,plan,source,basis,budget()),shown);
  const live={witness,grant,source,basis,within};
  const preflight=()=>inspectDurableScopedCompoundC10Preflight(live,result,plan,budget());
  assert.deepEqual(await preflight(),{status:'lease_current_preflight_only',manifestDigest:recognitionDigest(shown.manifest),
   answerDigest:shown.manifest.canonicalAnswerDigest,acceptedScopedSemanticDigest:p.acceptedSemanticDigest,
   bindingDigest:witness.bindingDigest,settlementDigest:witness.settlementDigest,hasPublishedReply:false,coveredCustomerUnits:0});
  assert.equal(await inspectDurableScopedCompoundC10Preflight({...live,witness:{...witness}},result,plan,budget()),null);
  assert.equal(await inspectDurableScopedCompoundC10Preflight(live,{...result},plan,budget()),null);
  const staged=await prepareRecognitionScopedCompoundStagedProjection(witness,grant,source,basis,plan,result,budget());
  assert.ok(staged);
  const projected=readRecognitionScopedCompoundStagedProjection(staged,source,basis);assert.ok(projected);
  assert.deepEqual(projected.dependencies,{transactions:shown.native.transactions,statementFiles:shown.native.statementFiles});
  assert.equal(projected.presentation.text,`Расходы за 01.01.2024–31.01.2024: 1\u00a0280,00\u00a0₽.\n\n${shown.glossary.concept}: ${shown.glossary.definition}`);
  assert.equal(projected.marker.manifest,shown.manifest);
  assert.equal(staged.markerDigest,recognitionDigest(projected.marker));
  assert.equal(readRecognitionScopedCompoundStagedProjection({...staged},source,basis),null);
  assert.equal(readRecognitionScopedCompoundStagedProjection(staged,source,{...basis,ownerId:'another-owner'}),null);
  assert.equal(await prepareRecognitionScopedCompoundStagedProjection({...witness},grant,source,basis,plan,result,budget()),null);
  assert.equal(await prepareRecognitionScopedCompoundStagedProjection(witness,another,source,basis,plan,result,budget()),null);
  assert.equal(await recheckRecognitionScopedCompoundStagedProjection(staged,source,basis,budget()),projected);
  const {marker,presentation,dependencies}=JSON.parse(JSON.stringify(projected)) as typeof projected;
  assert.equal(matchesRecognitionScopedCompoundStagedProjection(marker,presentation,basis),true);
  const nativeStillCurrent=()=>within(db=>recheckRecognitionScopedCompoundNativePins(db,provider,basis,marker,presentation,dependencies,budget()));
  assert.equal(await nativeStillCurrent(),true);
  assert.equal(await within(db=>recheckRecognitionScopedCompoundNativePins(db,provider,basis,marker,presentation,
   {...dependencies,statementFiles:dependencies.statementFiles.filter(id=>id!==known.purchases.emptyFile)},budget())),false);
  afterLeaseCheck=async()=>{
   assert.equal(await recheckRecognitionScopedCompoundStagedProjection(staged,source,basis,budget()),null);
   return preflight();
  };
  fixture.forget(known.purchases.emptyFile);
  assert.equal(await nativeStillCurrent(),false,'cold dependency check requires the covered empty account too');
  assert.equal(await recheckRecognitionScopedCompoundStagedProjection(staged,source,basis,budget()),null);
  assert.equal(await recheckRecognitionDurablyScopedCompoundResult(result,plan,source,basis,budget()),null);
  assert.equal(await preflight(),null);
  await within(db=>fixture.record(db,ownerId,known.generation,known.purchases.seeds));
  assert.equal(await nativeStillCurrent(),true);
  assert.equal(await recheckRecognitionDurablyScopedCompoundResult(result,plan,source,basis,budget()),shown);
  assert.equal(await executeRecognitionDurablyScopedCompoundPlan(plan,context,async()=>true,budget()),null);
  stopCheck=()=>readRecognitionDurablyScopedCompoundResult(result,plan,source,basis)===null;
 });
 assert.equal(dispatches,1);assert.equal(outbound,0);assert.ok(actualReads>=4);
 assert.ok(stopCheck?.(),'the pending owner/session lease scope cannot be replayed as a durable combined display');
 assert.equal(await afterLeaseCheck?.(),null,'completed callback cannot supply a current C10 preflight');
 const resumed=createRecognitionNativeScopedDurableGrant(pg.finance,provider,ownerId,request.id,{replayOnly:true},()=>assert.fail('redispatched'));
 assert.ok(resumed);
 let replayRejoined=false;
 await runSyntheticScopedConceptDispatch(pg.finance,ownerId,request,provider,key,authorize,resumed,async ({
  witness,grant,source,basis,within,
 })=>{
  replayRejoined=true;
  const repeated=await compileRecognitionDurablyScopedCompoundPlan(witness,grant,source,basis,()=>within(async()=>true),budget());
  assert.ok(repeated,'existing durable receipt may be rejoined by the rehearsal but not re-executed');
  const result=await executeRecognitionDurablyScopedCompoundPlan(repeated,{basis,within,
   readExactLedgerCalendar:async()=>assert.fail('duplicate native read')},async()=>assert.fail('duplicate plan claim'),budget());
  assert.equal(result,null);
 });
 assert.ok(replayRejoined);assert.equal(dispatches,1);
 const {rows:[accounting]}=await pg.owner.query(`SELECT
  (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 AND state='received' AND usage_state='reported') AS received,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2 AND state='settled') AS settled,
  (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2) AS units,
  (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND id=$2) AS messages`,[ownerId,request.id]);
 assert.deepEqual(accounting,{received:1,settled:1,units:0,messages:0});
 assert.equal((await withinSyntheticCreditActor(pg,ownerId,db=>financeView(db,ownerId))).revision,known.dataRevision);
 console.log('DURABLE_SCOPED_PENDING_C10_PREFLIGHT_ONLY; NO_SIGNED_RESULT_MESSAGE_OR_CUSTOMER_UNIT');
});
