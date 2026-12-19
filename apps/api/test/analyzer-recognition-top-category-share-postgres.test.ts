import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import type {PoolClient} from 'pg';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {bindRecognitionTopCategoryShare} from '../src/analyzer-recognition-top-category-source.ts';
import {inspectTopCategorySharePartition,readRecognitionTopCategoryShare} from '../src/analyzer-recognition-top-category-share.ts';
import {recognitionCalendarTrust,readExactRecognitionCalendarWindow} from '../src/analyzer-recognition-ledger-window.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {acceptObservation,editFinance,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {seedAnalyzerStandardLedger} from '../src/analyzer-standard-ledger.ts';
import {withOperationsDatasetGraph} from '../src/operations.ts';
import {yandexCatalogWithNameEvidence} from '../src/yandex-runtime.ts';
import {postgresFixture} from './postgres.ts';
import {seedSyntheticPurchaseMonth} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';

const archive=new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-top-category-share.json',import.meta.url);
const zone='Europe/Moscow',now='2026-12-19T23:00:00.000Z';
const budget=()=>recognitionWorkBudget(performance.now()+10000,()=>performance.now());

test('closed top-category domain reuses the real synthetic standard ledger without certifying the frozen archive',async()=>{
 const pg=await postgresFixture(),user='top-category-standard-synthetic-'+randomUUID();
 const within=async<T>(run:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();try{
   await db.query('BEGIN');await prepareFinance(db,user);const value=await run(db);await db.query('COMMIT');return value;
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
 };
 try{
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic category actor',$2,true,now(),now())",
   [user,user+'@example.test']);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
  let calls=0;
  const runtime=createTestAssistantProvider(pg.finance,async()=>{calls++;throw Error('PROVIDER_FORBIDDEN');},
   {projectId:'test/top-category-domain',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'},[user+'@example.test']);
  const trust=syntheticRecognitionCalendar(runtime);
  await within(db=>seedAnalyzerStandardLedger(db,user));
  async function frame(text:string){
   return within(async db=>{
    const w=await financeView(db,user),a=(await db.query('SELECT epoch::text AS epoch FROM identity.security_state WHERE user_id=$1',[user])).rows[0];
    const basis={ownerId:user,generation:w.generation,dataRevision:w.revision,accessRevision:a.epoch as string,asOf:now,timezone:zone,
     registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',
     globalSnapshotDigest:'1'.repeat(64),checkpointHead:null,checkpointMac:null};
    const s=issueRecognitionCatalogSource({requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},
     text,await yandexCatalogWithNameEvidence(db,user),budget());assert.equal(s.status,'issued');return {s,source:s.source,basis};
   });
  }
  const parsed=JSON.parse(readFileSync(archive,'utf8')) as {scenarios:{id:string;turns:{text:string;checks:{path:string;value:unknown}[]}[]}[]};
  assert.equal(parsed.scenarios.length,4);
  for(const entry of parsed.scenarios){
   const t=entry.turns[0]!,expected=new Map(t.checks.map(c=>[c.path,c.value]));
   const c=await frame(t.text),scope=bindRecognitionTopCategoryShare(c.source,c.basis,budget());assert.ok(scope,entry.id);
   try{
    const proof=await within(db=>withOperationsDatasetGraph(db,user,d=>inspectTopCategorySharePartition(scope,d.operations,d.state,new Date(now),zone,budget())));
    assert.ok(proof,entry.id);
    assert.deepEqual(proof.grouped.filter,{from:expected.get('answer.query.filter.from'),through:expected.get('answer.query.filter.through')});
    if(expected.get('answer.analysis.categoryShare.percentageBps')===null){
     assert.deepEqual(proof.assessment,{kind:'undefined_ratio',reason:'nonpositive_denominator'});
     assert.equal(proof.terminals.length,0); // Nothing is published as zero.
    }else{
     assert.ok(proof.assessment.kind==='domain_ratio');const {math}=proof.assessment;
     assert.equal(math.totalMinor,expected.get('answer.analysis.categoryShare.totalMinor'));
     assert.equal(math.topMinor,expected.get('answer.analysis.categoryShare.topMinor'));
     assert.equal(math.percentageBps,expected.get('answer.analysis.categoryShare.percentageBps'));
     assert.equal(math.top.length,expected.get('answer.analysis.categoryShare.count'));
     assert.deepEqual(math.top.map(x=>x.amountMinor),(expected.get('answer.result.points') as {values:string[]}).values);
     if(entry.id.endsWith('-conversational'))assert.equal(math.uncategorizedMinor,'20000','unclassified November expenses enter only the denominator');
    }
    const denied=await readRecognitionTopCategoryShare({basis:c.basis,within,async readRecognitionExtraction(){return c.s;}},budget());
    assert.equal(denied.status,'unavailable','the frozen corpus does not assert a signed complete source window');
    assert.equal('display' in denied,false);
   }finally{retireRecognitionExtractionSource(c.source);}
  }
  const known=await within(db=>seedSyntheticPurchaseMonth(db,user,trust,'01','all'));
  const assign=await within(async db=>{
   const w=await financeView(db,user),category=w.categories.find(c=>c.name==='Продукты'&&c.parentId===null)!;assert.ok(category);
   await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,intent:{kind:'operation',id:known.transactionId,
    patch:{role:'expense',categoryId:category.id,subcategoryId:null}}});return category.id;
  });
  const q='Какая доля всех расходов приходится на четыре крупнейшие категории за январь 2024?';
  const execute=async(c:Awaited<ReturnType<typeof frame>>)=>readRecognitionTopCategoryShare({basis:c.basis,within,
   async readRecognitionExtraction(){return c.s;},async readExactLedgerCalendar(db,range,dataset,declared){
    return readExactRecognitionCalendarWindow(db,{ownerId:user,generation:c.basis.generation,timezone:zone,asOf:now},range,
     recognitionCalendarTrust(runtime),dataset,declared);
   }},budget());
  const current=await frame(q),exact=await execute(current);assert.equal(exact.status,'ready');
  if(exact.status!=='ready')throw Error('SYNTHETIC_ATTESTATION_UNAVAILABLE');
  assert.deepEqual(exact.display.groups,[{rank:1,label:'Продукты',amountMinor:'120001',sameDisplayName:false}]);
  assert.equal(exact.display.topMinor,'120001');assert.equal(exact.display.totalMinor,'120001');assert.equal(exact.display.roundedPercentageBps,'10000');assert.equal(exact.display.shareKind,'exact_full');
  assert.equal(exact.display.actualCount,1);assert.equal(exact.display.requestedCount,4);
  assert.deepEqual(exact.provenance.transactions,[known.transactionId]);assert.deepEqual(exact.provenance.attestedStatementFiles,known.files);assert.deepEqual(exact.provenance.retirementStatementFiles,known.files);
  for(const secret of [assign,known.transactionId,...known.files])assert.equal(JSON.stringify(exact.display).includes(secret),false);
  // An included direct operand without certified file membership cannot
  // borrow the independently signed account window from its neighbor.
  await within(async db=>{
   const w=await financeView(db,user),date={precision:'day' as const,date:'2024-01-23'};
   const op=await acceptObservation(db,user,importEpoch(w),randomUUID(),null,{accountId:w.accounts[0]!.id,operationDate:date,postedDate:date,
    amountMinor:'-11900',currency:'RUB',merchantText:'Синтетическое дополнение',description:'Синтетическое',bankCategory:'Неизвестная',bankRefHmac:null,
    versions:{parser:'synthetic-category-share',normalizer:'1',sanitizer:'1'}},'purchase');
   const after=await financeView(db,user);
   await editFinance(db,user,{actionId:randomUUID(),generation:after.generation,revision:after.revision,intent:{kind:'operation',id:op.transactionId,
    patch:{role:'expense',categoryId:null,subcategoryId:null}}});
  });
  assert.deepEqual(await execute(current),{status:'unavailable',reason:'source_unproved'});
  const partial=await frame(q);assert.deepEqual(await execute(partial),{status:'unavailable',reason:'coverage_unverified'});
  retireRecognitionExtractionSource(current.source);retireRecognitionExtractionSource(partial.source);
  assert.equal(calls,0);
 }finally{await pg.close();}
});
