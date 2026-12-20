import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { Pool,PoolClient } from 'pg';
import { acknowledgeSyntheticPlannedObligationCommit,activeSyntheticPlannedObligationRequest,confirmSyntheticPlannedObligationReplay,
 createSyntheticPlannedObligationFixture,expectSyntheticPlannedObligationCommit,verifySyntheticPlannedObligationCapability }
 from '../src/analyzer-recognition-obligation-list-synthetic-capability.ts';
import { recognitionCheckpointVersion } from '../src/analyzer-recognition-read-contract.ts';
import { createRecognitionHttpTestRuntime,validateRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import type { AssistantProvider } from '../src/analyzer-assistant-provider.ts';

const id=(n:number)=>'aaaa0000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={ownerId:'synthetic-reader',chatId:id(1),chatEpoch:id(2),generation:id(3)};
const head={version:recognitionCheckpointVersion,head:id(7),mac:'a'.repeat(64)} as const;
const socket='/tmp/dot-disposable/socket',database='finance_security_test_1234567890abcdef';
const start={database,oid:'12345',started:'2026-12-19 14:02:13+02'};
const fingerprint='c'.repeat(64),token=id(90);
function seam(){
 let state:typeof start|null=start,queries=0;
 const query=async(sql:string)=>{
  assert.match(sql,/current_user='finance_api'/u);assert.match(sql,/inet_server_addr\(\) IS NULL/u);
  assert.match(sql,/inet_client_addr\(\) IS NULL/u);
  assert.doesNotMatch(sql,/unix_socket_directories|listen_addresses/u);
  queries++;return {rows:state?[state]:[]};
 };
 return {pool:{query,options:{host:socket,database}} as unknown as Pool,db:{query} as unknown as PoolClient,
  queries:()=>queries,changed:(row:typeof state)=>{state=row;}};
}

test('synthetic authorization only accepts the sealed owner/chat/epoch/generation/ID and the exact database and committed head',async()=>{
 const s=seam(),fixture=await createSyntheticPlannedObligationFixture(s.pool,socket,database);assert.ok(fixture);
 for(const options of [{host:'/tmp/other'},{database:'postgres'},{connectionString:'postgres://localhost/postgres'}]){
  const other=seam();
  Object.assign(other.pool.options,options);
  assert.equal(await createSyntheticPlannedObligationFixture(other.pool,socket,database),null);
  assert.equal(other.queries(),0);
 }
 const cap=fixture.seal(scope,id(7));assert.ok(cap);assert.equal(fixture.seal(scope,id(7)),null);
 const check=(actor=scope,request=id(7))=>verifySyntheticPlannedObligationCapability(cap,s.pool,s.db,actor,request);
 assert.equal(await check(),true);
 assert.equal(await verifySyntheticPlannedObligationCapability(cap,s.pool,s.db,scope,id(7),head),false,'signed head is not sufficient before live publication');
 assert.equal(expectSyntheticPlannedObligationCommit(cap,s.pool,{...scope,chatEpoch:id(13)},id(7),head,fingerprint,token),false);
 assert.equal(acknowledgeSyntheticPlannedObligationCommit(cap,s.pool,scope,id(7),head,token),false);
 assert.equal(expectSyntheticPlannedObligationCommit(cap,s.pool,scope,id(7),head,fingerprint,token),true);
 assert.equal(acknowledgeSyntheticPlannedObligationCommit(cap,s.pool,scope,id(7),head,id(91)),false);
 assert.equal(await confirmSyntheticPlannedObligationReplay(cap,s.pool,s.db,scope,id(7),{head,requestFingerprint:fingerprint}),false);
 assert.equal(acknowledgeSyntheticPlannedObligationCommit(cap,s.pool,scope,id(7),head,token),true);
 assert.equal(acknowledgeSyntheticPlannedObligationCommit(cap,s.pool,scope,id(7),head,token),false);
 assert.equal(expectSyntheticPlannedObligationCommit(cap,s.pool,scope,id(7),head,fingerprint,id(91)),false);
 assert.equal(await verifySyntheticPlannedObligationCapability(cap,s.pool,s.db,scope,id(7),head),true);
 assert.equal(await verifySyntheticPlannedObligationCapability(cap,s.pool,s.db,scope,id(7),{...head,mac:'b'.repeat(64)}),false);
 const before=s.queries();
 for(const field of Object.keys(scope))assert.equal(await check({...scope,[field]:id(42)}),false,field);
 assert.equal(await check(scope,id(42)),false);
 assert.equal(await verifySyntheticPlannedObligationCapability(structuredClone(cap),s.pool,s.db,scope,id(7),head),false);
 assert.equal(await verifySyntheticPlannedObligationCapability(cap,seam().pool,s.db,scope,id(7),head),false);
 assert.equal(await verifySyntheticPlannedObligationCapability(undefined,s.pool,s.db,scope,id(7),head),false);
 assert.equal(s.queries(),before,'foreign/fake requests are rejected before the connection');
 Object.assign(s.pool.options,{host:'/tmp/other'});
 assert.equal(await check(),false);
 Object.assign(s.pool.options,{host:socket});
 for(const next of [{...start,oid:'299'}, {...start,started:'2026-12-19 14:03:13+02'},null]){
  s.changed(next);assert.equal(await verifySyntheticPlannedObligationCapability(cap,s.pool,s.db,scope,id(7),head),false);
 }
 s.changed(start);fixture.retire();assert.equal(await check(),false);assert.equal(fixture.seal(scope,id(8)),null);
 assert.equal(await createSyntheticPlannedObligationFixture(s.pool,socket,database),null,'fixture pool cannot be resealed');
});

test('same-basis replacement retains the original ID, not another scope, while the exact disposable fixture remains open',async()=>{
 const s=seam(),fixture=await createSyntheticPlannedObligationFixture(s.pool,socket,database);assert.ok(fixture);
 assert.equal(await activeSyntheticPlannedObligationRequest(s.pool,s.db,scope),null);
 assert.ok(fixture.seal(scope,id(7)));
 assert.equal(await activeSyntheticPlannedObligationRequest(s.pool,s.db,scope),id(7));
 assert.equal(await activeSyntheticPlannedObligationRequest(s.pool,s.db,{...scope,generation:id(55)}),null);
 assert.equal(await activeSyntheticPlannedObligationRequest(seam().pool,s.db,scope),null);
 s.changed({...start,started:'changed'});
 assert.equal(await activeSyntheticPlannedObligationRequest(s.pool,s.db,scope),null);
 s.changed(start);fixture.retire();
 assert.equal(await activeSyntheticPlannedObligationRequest(s.pool,s.db,scope),null);
});

test('synthetic planned capability does not merge the A09 savings runtime or affect a fresh-topic runtime',async()=>{
 const s=seam(),fixture=await createSyntheticPlannedObligationFixture(s.pool,socket,database);assert.ok(fixture);
 const cap=fixture.seal(scope,id(7));assert.ok(cap);
 const provider={environment:'test',policy:{projectId:'test/planned-runtime'}} as AssistantProvider;
 const testRuntime=(options:Parameters<typeof createRecognitionHttpTestRuntime>[3])=>
  validateRecognitionHttpTestRuntime(createRecognitionHttpTestRuntime(undefined,undefined,undefined,options),provider);
 assert.doesNotThrow(()=>testRuntime({savingsScheduleFixtureRequestId:id(8)}));
 assert.doesNotThrow(()=>testRuntime({allowFreshCalculatorTopic:true}));
 assert.doesNotThrow(()=>testRuntime({plannedObligationFixtureRequestId:id(7),plannedObligationFixture:cap,writePlannedObligationFixture:true}));
 for(const planned of [{plannedObligationFixtureRequestId:id(7)},{plannedObligationFixture:cap},{writePlannedObligationFixture:true as const}])
  assert.throws(()=>testRuntime({savingsScheduleFixtureRequestId:id(8),...planned}),/ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
});
