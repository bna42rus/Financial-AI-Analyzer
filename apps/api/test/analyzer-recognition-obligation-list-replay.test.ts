import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { Pool,PoolClient } from 'pg';
import { registryVersion } from '../../../packages/analyzer/src/registry.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { stableJSON } from '../src/finance-history.ts';
import { recognitionContract } from '../src/analyzer-recognition-dispatch.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { compileRecognitionPlannedObligationRecipe } from '../src/analyzer-recognition-obligation-list-bridge.ts';
import { readRecognitionPlannedObligationEdgesLocked } from '../src/analyzer-recognition-obligation-list-edges.ts';
import { readRecognitionPlannedObligationReplayLocked } from '../src/analyzer-recognition-obligation-list-replay.ts';
import type { PlannedObligationReplayPolicy,VerifiedRecognitionPlannedObligationReplay } from '../src/analyzer-recognition-obligation-list-replay.ts';
import { acknowledgeSyntheticPlannedObligationCommit,confirmSyntheticPlannedObligationReplay,createSyntheticPlannedObligationFixture,
 expectSyntheticPlannedObligationCommit,verifySyntheticPlannedObligationCapability } from '../src/analyzer-recognition-obligation-list-synthetic-capability.ts';
import { plannedRecognitionObligationDependencyEvidence,recognitionPlannedObligationIntent,recognitionPlannedObligationPlaceholder,
 recognitionPlannedObligationReady,recognitionPlannedObligationReceiptVersion } from '../src/analyzer-recognition-obligation-list-receipt.ts';
import { prepareRecognitionPublication } from '../src/analyzer-recognition-publication.ts';
import { recognitionPublicationReader,snapshotProof } from '../src/analyzer-recognition-publication-reader.ts';
import { nextStoreVersion,recognitionCheckpointVersion } from '../src/analyzer-recognition-read-contract.ts';
import { recognitionDigest,recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const id=(n:number)=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const scope={ownerId:'synthetic-planned-reader',chatId:id(10),chatEpoch:id(11),generation:id(12)}, requestId=id(20),oid=id(30);
const anchor='2026-12-01 00:00:00+00', asOf='2026-12-19T13:00:00.000Z';
const global={revision:0,filter:{},touched:{}}, input={now:asOf,date:'2026-12-19',timezone:'Europe/Moscow',global};
const amounts={id:oid,revision:'2',enabled:false,entry:{label:'Аренда',kind:'mandatory',certainty:'conditional',amountRubles:'120.25',firstDate:'2026-12-01',repeat:'once'}};
const socket='/tmp/disposable-sim/socket',database='finance_security_test_1234567890abcdef';
const stamp={database,oid:'22',started:'2026-12-19 17:00:00+00'};
const key=Buffer.alloc(32,19), certificate='a'.repeat(64), binding={provider:'synthetic'};
const original='Покажи сохранённые обязательства', b=()=>recognitionWorkBudget(1000,()=>0);
const quota={available:false,limit:null,used:0,remaining:null,periodStart:null,resetAt:null,warning:null};
const expected={plannedObligationView:recognitionPlannedObligationIntent,recognitionScopeVersion:1,checkpointMac:null,checkpointHead:null,
 globalRevision:0,dataRevision:'19',erasureRevision:'6',accessRevision:'8',timezone:input.timezone} as const;
const body={id:requestId,chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation,globalRevision:0,text:original};
const request={version:nextStoreVersion,binding,body,recognition:{protocol:recognitionContract.transportVersion,publication:recognitionCheckpointVersion,
 certificate,submitted:'f'.repeat(64)}};
const edges=[{id:oid,revision:'2',role:'display'}];
function recordedBasis(row:Parameters<PlannedObligationReplayPolicy['recordedBasis']>[0]):JsonObject{
 const e=row.expected;
 return {...scope,registryVersion:recognitionContract.registryVersion,registryHash:recognitionWire.registryHash,semanticHash:recognitionWire.semanticHash,
  planHash:recognitionWire.planHash,promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,
  checkpointMac:e.checkpointMac,checkpointHead:e.checkpointHead,plannedObligationView:e.plannedObligationView,
  ...snapshotProof(row.input.global,e.globalRevision),erasureRevision:e.erasureRevision,dataRevision:e.dataRevision,accessRevision:e.accessRevision,
  globalRevision:e.globalRevision,timezone:e.timezone,asOf:row.input.now,anchorAt:row.anchorExact,periodStart:row.periodExact,certificate:row.request.recognition.certificate};
}
async function fixture(options:{recipe?:string;role?:string;history?:boolean;predecessor?:boolean}={}){
 const candidateExpected={...expected,...(options.predecessor?{checkpointMac:'c'.repeat(64),checkpointHead:id(21)}:{})} as const;
 const basis=recordedBasis({request,expected:candidateExpected,input,anchorExact:anchor,periodExact:anchor});
 const frame={requestId,sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(basis)};
 const s=issueRecognitionExtractionSource(frame,original,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());assert.equal(s.status,'issued');
 const recipe=await compileRecognitionPlannedObligationRecipe(s.source,basis,b());assert.ok(recipe);
 const answer={registryVersion,mode:'deterministic',text:recognitionPlannedObligationPlaceholder,generation:scope.generation,revision:expected.dataRevision,computedAt:asOf};
 const descriptor={version:recognitionPlannedObligationReceiptVersion,frame,recipeDigest:options.recipe??recipe.recipeDigest};
 const staged={outcomes:[{id:'request',status:recognitionPlannedObligationReady,output:descriptor}],execution:null,planDigest:null};
 const reply={id:requestId,answer,quota,result:{version:recognitionCheckpointVersion,status:'planless',planDigest:null,
  asOfRevision:expected.dataRevision,historical:options.history??false,replayed:false,understandingCalls:0}};
 const result={reply,staged};
 const ownEdges=edges.map(e=>({...e,role:options.role??e.role}));
 const dependencies=plannedRecognitionObligationDependencyEvidence(ownEdges);assert.ok(dependencies);
 const publication=prepareRecognitionPublication({...frame,requestFingerprint:createHash('sha256').update(nextStoreVersion+'\0'+stableJSON(request)).digest('hex'),scope,
   planDigest:null,resultDigest:recognitionDigest(result),dependencyDigest:recognitionDigest(dependencies)},key);
 const checkpoint={version:recognitionCheckpointVersion,head:requestId,mac:publication.mac} as const;
 return {id:requestId,anchorExact:anchor,periodExact:anchor,conversation:checkpoint,request:structuredClone(request),expected:{...candidateExpected},input:structuredClone(input),reply,
   messageRequest:structuredClone(body),messageAnswer:{...answer},question:original,receipt:{fingerprint:publication.requestFingerprint,calls:[],result,
     conversation:{checkpoint,publication}},currentGlobal:structuredClone(global),erasureRevision:expected.erasureRevision,
   accessRevision:expected.accessRevision,dataRevision:expected.dataRevision,globalRevision:'0',timezone:expected.timezone,ownEdges};
}
function dbFixture(row:Awaited<ReturnType<typeof fixture>>,opts:{actualRev?:string;generation?:string;noHead?:boolean;tombstoned?:boolean;liveLease?:boolean}={}){
 const seen:string[]=[];
 const db={async query(sql:string,params?:unknown[]){
  seen.push(sql);
  if(sql.includes('pg_postmaster_start_time()'))return {rows:[stamp]};
  if(!params?.length||params[0]!==scope.ownerId)assert.fail('wrong fixture actor');
  if(sql.startsWith('SELECT a.conversation FROM')){
   assert.match(sql,/NOT EXISTS\(SELECT 1 FROM finance\.analyzer_task_cancel/u);
   return {rows:opts.noHead||opts.tombstoned?[]:[{conversation:row.conversation}]};
  }
  if(sql.includes('FROM finance.assistant_conversation a')){
   assert.match(sql,/t\.state='completed' AND t\.execution_token IS NULL AND t\.execution_until IS NULL/u);
   assert.match(sql,/NOT EXISTS\(SELECT 1 FROM finance\.analyzer_task_cancel/u);
   return {rows:opts.liveLease?[]:[row]};
  }
  if(sql.includes('FROM finance.analyzer_obligation_dependency d'))return {rows:row.ownEdges.map(e=>({...e,generation:opts.generation??scope.generation}))};
  if(sql.includes('FOR SHARE OF o'))return {rows:[{id:oid,revision:opts.actualRev??'2'}]};
  if(sql.includes('WITH cycle AS'))return {rows:[{anchorExact:anchor,startExact:anchor}]};
  if(sql.includes('FROM finance.workspace w'))return {rows:[{generation:scope.generation,dataRevision:row.dataRevision,erasureRevision:row.erasureRevision,
   accessRevision:row.accessRevision,timezone:row.timezone,chatEpoch:scope.chatEpoch,globalGeneration:scope.generation,
   globalRevision:row.globalRevision,snapshot:row.currentGlobal,invalidated:false}]};
  if(sql.includes('FROM finance.obligation WHERE'))return {rows:[amounts]};
  if(/FROM finance\.(account|category|counterparty)/u.test(sql))return {rows:[]};
  return assert.fail('unexpected private DB query: '+sql);
 }} as unknown as PoolClient;
 return {db,seen};
}
const policy=(restoreCurrent:PlannedObligationReplayPolicy['restoreCurrent']=async()=>true):PlannedObligationReplayPolicy=>({certificateDigest:certificate,binding,recordedBasis,restoreCurrent});
const read=(db:PoolClient,p=policy())=>readRecognitionPlannedObligationReplayLocked(db,scope,requestId,key,p,b());

test('current-only positive: both original predecessor shapes authenticate and fresh recipe/book reconstructs text exactly once',async()=>{
 for(const predecessor of [false,true]){
  const row=await fixture({predecessor}),{db,seen}=dbFixture(row),retained=JSON.stringify(row.receipt);let admission=0;
  const value=await read(db,policy(async(connection,sc,active)=>{assert.equal(connection,db);assert.deepEqual(sc,scope);assert.deepEqual(active,row.conversation);admission++;return true;}));
  assert.ok(value);assert.equal(admission,2);assert.match(value.text,/Аренда.+120,25 ₽.+условный план; приостановлено/u);
  assert.equal(JSON.stringify(row.receipt),retained);assert.doesNotMatch(retained,/Аренда|120,25|12025/u);
  assert.equal(seen.filter(sql=>sql.includes('FROM finance.obligation WHERE')).length,1);
  assert.ok(seen.every(sql=>!/(?:UPDATE|INSERT|DELETE|settlement)/u.test(sql)));
 }
});
test('missing or closed recovery permission and no active head deny before raw retained data or private labels',async()=>{
 const row=await fixture(),{db,seen}=dbFixture(row);
 assert.equal(await readRecognitionPlannedObligationReplayLocked(db,scope,requestId,key,undefined,b()),null);assert.deepEqual(seen,[]);
 assert.equal(await read(db,policy(async()=>false)),null);assert.equal(seen.length,1);
 const invisible=dbFixture(row,{noHead:true});assert.equal(await read(invisible.db),null);assert.equal(invisible.seen.length,1);
 let calls=0;assert.equal(await read(db,policy(async()=>++calls===1)),null);assert.equal(calls,2);
});
test('coherent signature cannot authorize another recipe, shape, exposed-selector role or live source revision',async()=>{
 for(const opt of [{recipe:'1'.repeat(64)},{history:true},{role:'selector_witness'}]){
  const {db}=dbFixture(await fixture(opt));assert.equal(await read(db),null);
 }
 const row=await fixture();
 assert.equal(await read(dbFixture(row,{actualRev:'3'}).db),null);
 assert.equal(await read(dbFixture(row,{generation:id(33)}).db),null);
 const stale=[{dataRevision:'20'},{erasureRevision:'7'},{accessRevision:'9'},{timezone:'UTC'},
   {currentGlobal:{...global,touched:{accounts:0}}},{expected:{...row.expected,checkpointMac:'b'.repeat(64)}},
   {expected:{...row.expected,cashInspectionView:'cash_shortage_days'}}];
 for(const fields of stale)assert.equal(await read(dbFixture({...row,...fields} as unknown as typeof row).db),null);
 const changed={...row,receipt:{...row.receipt,conversation:{...row.receipt.conversation,publication:{...row.receipt.conversation.publication,mac:'b'.repeat(64)}}}};
 assert.equal(await read(dbFixture(changed).db),null);
 assert.equal(await read(dbFixture(row).db,{...policy(),certificateDigest:'b'.repeat(64)}),null);
 assert.equal(await readRecognitionPlannedObligationReplayLocked(dbFixture(row).db,{...scope,ownerId:'foreign'},'bad-id',key,policy(),b()),null);
});
test('actual-edge seam distinguishes locked empty from denied scope and checks even mixed generations',async()=>{
 const synthetic=(rows:unknown[])=>({query:async()=>({rows})}) as unknown as PoolClient;
 const empty={id:null,revision:null,role:null,generation:null};
 assert.deepEqual(await readRecognitionPlannedObligationEdgesLocked(synthetic([empty]),scope.ownerId,requestId,scope.generation),[]);
 assert.equal(await readRecognitionPlannedObligationEdgesLocked(synthetic([]),scope.ownerId,requestId,scope.generation),null);
 assert.equal(await readRecognitionPlannedObligationEdgesLocked(synthetic([{...edges[0],generation:id(54)}]),scope.ownerId,requestId,scope.generation),null);
});

test('lost COMMIT acknowledgement is promoted only by the still-current, durable, verified replay',async()=>{
 const row=await fixture(),good=dbFixture(row),pool={query:good.db.query,options:{host:socket,database}} as unknown as Pool;
 const f=await createSyntheticPlannedObligationFixture(pool,socket,database);assert.ok(f);
 const cap=f.seal(scope,requestId);assert.ok(cap);
 const token=id(90),fingerprint=row.receipt.fingerprint;
 const check=(db:PoolClient,head?:typeof row.conversation)=>verifySyntheticPlannedObligationCapability(cap,pool,db,scope,requestId,head);
 assert.equal(await check(good.db,row.conversation),false);
 assert.equal(expectSyntheticPlannedObligationCommit(cap,pool,scope,requestId,row.conversation,fingerprint,token),true);
 // Simulated lost acknowledgement: intentionally never call acknowledge.
 let captured:VerifiedRecognitionPlannedObligationReplay|undefined,verified=0;
 const attempt=(db:PoolClient)=>read(db,{...policy((conn,actor,head)=>{
  assert.deepEqual(actor,scope);return check(conn,head);
 }),async acceptVerifiedCurrent(proof){
  verified++;captured=proof;
  return confirmSyntheticPlannedObligationReplay(cap,pool,db,scope,requestId,proof);
 }});
 for(const bad of [{liveLease:true},{tombstoned:true},{noHead:true},{actualRev:'3'}])
  assert.equal(await attempt(dbFixture(row,bad).db),null);
 const changed={...row,receipt:{...row.receipt,fingerprint:'0'.repeat(64)}};
 assert.equal(await attempt(dbFixture(changed).db),null);
 assert.equal(verified,0,'no early candidate/head check may confirm');
 const visible=await attempt(good.db);assert.ok(visible);assert.equal(verified,1);assert.ok(captured);
 assert.equal(await confirmSyntheticPlannedObligationReplay(cap,pool,good.db,scope,requestId,captured),false,'proof borrowed after lock scope');
 assert.equal(acknowledgeSyntheticPlannedObligationCommit(cap,pool,scope,requestId,row.conversation,token),false,'only verified replay already confirmed it');
 assert.equal(expectSyntheticPlannedObligationCommit(cap,pool,scope,requestId,row.conversation,fingerprint,id(91)),false);
});

test('a new request uses the active row already loaded by the regular C10 reader for new-chat denial',async()=>{
 const row=await fixture();let count=0;
 const db={async query(sql:string,params:unknown[]){
  count++;assert.match(sql,/FROM finance\.analyzer_task_request/u);
  assert.deepEqual(params,[scope.ownerId,requestId]);
  return {rows:[{...row,chat_id:scope.chatId,chat_epoch:scope.chatEpoch,generation:scope.generation,state:'completed'}]};
 }} as unknown as PoolClient;
 const reader=recognitionPublicationReader(scope,key);
 await assert.rejects(reader.readPublicationHead(db,row.conversation,true),{code:'AI_CHAT_PROTOCOL_CHANGED'});
 assert.equal(count,1);
});
