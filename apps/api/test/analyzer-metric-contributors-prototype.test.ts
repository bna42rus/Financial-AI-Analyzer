import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import type { ObserveMetricContributors } from '../../../packages/analyzer/src/analysis.ts';
import { prepareStandardAcceptance } from '../src/analyzer-acceptance-provision.ts';
import { inspectAcceptanceSeal } from '../src/analyzer-acceptance-seal.ts';
import { calculateAnalyzerQuery } from '../src/analyzer.ts';
import { prepareFinance } from '../src/finance.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import { postgresFixture } from './postgres.ts';
import type { MetricContributorBinding } from '../src/analyzer-recognition-metric-selection.ts';
import { metricContributorDigest } from '../src/analyzer-recognition-metric-selection.ts';
import { exactSealedSelection } from './recognition-public-10a-contributors.ts';

test('same PostgreSQL computation emits actual contributors for total and calendar daily mean, not broad dependencies',async()=>{
 const pg=await postgresFixture(),actor='synthetic-contributors', source='a'.repeat(64),now=new Date('2026-12-01T10:00:00.000Z');
 try {
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic contributors','contributors@example.test',true,now(),now())",[actor]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[actor]);
  const db=await pg.finance.connect();
  try{
   await db.query('BEGIN');await prepareFinance(db,actor);
   const seal=await prepareStandardAcceptance(db,actor,source,'standard_ledger',now);
   const before=await inspectAcceptanceSeal(db,actor,source,seal);
   assert.ok(before);
   const fixture=JSON.parse(await readFile(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-variants.json',import.meta.url),'utf8'));
   const expectation=fixture.scenarios.find((x:{id:string})=>x.id==='october-expenses-short').turns[0].selection as number[];
   assert.deepEqual(expectation,[1,2,3,4,8]);
   for(const kind of ['sum','mean'] as const) {
    const query=readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:'expenses',
     filter:{from:'2026-10-01',through:'2026-10-31'},
     ...(kind==='mean'?{options:{analysisMode:'calendar_daily_mean',statistic:'mean'}}:{})});
    const observations:Parameters<ObserveMetricContributors>[0][]=[];
    const {answer,dependencyIds}=await calculateAnalyzerQuery(db,actor,query,now,{mode:'deterministic',
     periodFromQuestion:true,followUp:false,timezone:'Europe/Moscow',observeMetricContributors:value=>observations.push(value)});
    assert.equal(observations.length,1);
    const observed=observations[0]!, {operationIds,...money}=observed;
    assert.equal(answer.analysis?.count,5);
    assert.equal(answer.analysis?.value,kind==='sum'?'610000':'19677');
    assert.equal(money.sum,'610000');
    assert.equal(money.statistic,kind);
    assert.ok(dependencyIds.length>operationIds.length);
    assert.deepEqual(operationIds,expectation.map((label):string=>before.labels[label-1]!).sort());
    assert.equal(JSON.stringify(answer).includes(operationIds[0]!),false);
    assert.equal(money.metric,'expenses');
    const b={...money,metric:money.metric,requestId:randomUUID(),basisDigest:'1'.repeat(64),planDigest:'2'.repeat(64),stepId:'ledger-total',
     queryDigest:recognitionDigest(query as unknown as JsonObject)};
    const contributorDigest=metricContributorDigest(b,operationIds);assert.ok(contributorDigest);
    const verified:MetricContributorBinding&{actor:string;generation:string;revision:string;datasetSealSha256:string;contributorDigest:string;count:number}={...b,actor,generation:before.generation,revision:before.revision,
     datasetSealSha256:before.sealSha256,contributorDigest,count:operationIds.length};
    assert.equal(exactSealedSelection(verified,operationIds,seal,expectation,'standard_ledger'),'PASS');
    assert.equal(exactSealedSelection(verified,operationIds,seal,[1,2,3,4,5],'standard_ledger'),'FAIL');
    assert.equal(exactSealedSelection(verified,[...operationIds.slice(1),randomUUID()].sort(),seal,expectation,'standard_ledger'),'NOT_RUN');
    assert.equal(exactSealedSelection(verified,dependencyIds.sort(),seal,expectation,'standard_ledger'),'NOT_RUN');
    assert.equal(exactSealedSelection({...verified,basisDigest:'b'.repeat(64)},operationIds,seal,expectation,'standard_ledger'),'NOT_RUN');
    assert.equal(exactSealedSelection(verified,operationIds,{...seal,labels:[...seal.labels].reverse()},expectation,'standard_ledger'),'NOT_RUN');
    assert.equal(exactSealedSelection({...verified,actor:'foreign'},operationIds,seal,expectation,'standard_ledger'),'NOT_RUN');
    assert.equal(exactSealedSelection(verified,operationIds,seal,expectation,'credit_ledger'),'NOT_RUN');
   }
   assert.deepEqual(await inspectAcceptanceSeal(db,actor,source,seal),before);
   await db.query('ROLLBACK');
  } finally {db.release();}
 } finally {await pg.close();}
});
