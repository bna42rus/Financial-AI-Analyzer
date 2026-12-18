import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chmodSync,mkdtempSync,readFileSync,rmSync,statSync,symlinkSync,unlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {createIndependentObservationCapture,independentEvidenceKeys,verifyIndependentObservationCapture} from './analyzer-independent-observation.mjs';

const identity={targetSha:'a'.repeat(40),frozenManifestSha256:'b'.repeat(64)};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const invalid=/INDEPENDENT_OBSERVATION_INVALID/u;
const mismatch=/INDEPENDENT_OBSERVATION_DIGEST_OR_PATH_MISMATCH/u;
const planned=n=>({turnId:'synthetic-'+n,scenarioId:'synthetic-fixture-scenario',fixtureId:'synthetic-fixture'});
const financeHash=sha('[]');
const turn=(n,evidence,extra={})=>({...planned(n),requestId:'request-'+n,paidCalls:0,
 financialBeforeHash:financeHash,financialAfterHash:financeHash,evidence,...extra});
function temp(t){
 const location=mkdtempSync(join(tmpdir(),'cashneuro-synthetic-observations-'));
 t.after(()=>rmSync(location,{recursive:true,force:true}));
 return location;
}
function create(t){
 const outputDirectory=temp(t),config={outputDirectory,...identity};
 return {config,capture:createIndependentObservationCapture(config),
  get:path=>join(outputDirectory,path),read:path=>JSON.parse(readFileSync(join(outputDirectory,path),'utf8'))};
}
function rewrite(path,bytes){
 chmodSync(path,0o600);writeFileSync(path,bytes);chmodSync(path,0o400);
 return sha(readFileSync(path));
}

test('capture retains observed JSON bytes, mode, digest and nullable missing stages',t=>{
 const {config,capture,get,read}=create(t);
 const request={requestId:'request-1',text:'Учебный запрос №1',proof:{rows:['20000']}};
 const r=capture.record(turn(1,{request,visibleResponse:{status:200}},{financialAfterHash:null}));
 request.proof.rows[0]='changed after observation';
 const index=capture.finish(),row=read(r.path),evidence=read(row.evidence.request.path);
 assert.deepEqual(Object.keys(row.evidence),independentEvidenceKeys);
 assert.equal(evidence.proof.rows[0],'20000');
 for(const p of [r,index,row.evidence.request]) {
  assert.equal(sha(readFileSync(get(p.path))),p.sha256);
  assert.equal(statSync(get(p.path)).mode&0o777,0o400);
 }
 assert.equal(row.targetSha,identity.targetSha);
 assert.equal(row.frozenManifestSha256,identity.frozenManifestSha256);
 assert.equal(row.paidCalls,0);
 assert.equal(row.evidence.plan,null);
 const report=verifyIndependentObservationCapture({...config,indexSha256:index.sha256,expectedTurns:[planned(1),planned(2)]});
 assert.equal(report.status,'INCOMPLETE');
 assert.equal(report.admission,'BLOCKED');
 assert.deepEqual(report.missingTurns,['synthetic-2']);
 assert.deepEqual(report.unavailable,[{turnId:'synthetic-1',
  missing:[...independentEvidenceKeys.filter(k=>!['request','visibleResponse'].includes(k)),'financialAfterHash']}]);
 assert.doesNotMatch(JSON.stringify(report),/Учебный|20000/u);
 assert.throws(()=>capture.record(turn(2,{})),invalid);
 assert.throws(()=>capture.finish(),invalid);
 assert.throws(()=>createIndependentObservationCapture(config),invalid);
});

test('rejects duplicate turns/requests, model billing, mismatched routing and lossy serialization',t=>{
 const {capture}=create(t);
 capture.record(turn(1,{}));
 assert.throws(()=>capture.record(turn(1,{}, {requestId:'other'})),invalid);
 assert.throws(()=>capture.record(turn(2,{}, {requestId:'request-1'})),invalid);
 assert.throws(()=>capture.record(turn(2,{}, {paidCalls:1})),invalid);
 assert.throws(()=>capture.record(turn(2,{routing:{requestId:'request-1'}})),invalid);
 assert.throws(()=>capture.record(turn(2,{expectedResult:1})),invalid);
 for(const value of [undefined,NaN,Infinity,-0,1n,new Date(0),{numeric:undefined},[,,2]]){
  assert.throws(()=>capture.record(turn(2,{execution:{value}})),invalid);
 }
 const cycle={};cycle.node=cycle;
 assert.throws(()=>capture.record(turn(2,{execution:cycle})),invalid);
 assert.throws(()=>capture.record(turn(2,{execution:{get number(){throw Error('not a snapshot');}}})),invalid);
 capture.record(turn(2,{}));
 capture.finish();
});

test('snapshot rejects array hooks and never evaluates envelope or artifact getters',t=>{
 const {capture,read}=create(t);
 let executed=0;
 const getter=()=>{executed++;return 42;};
 class UncheckedArray extends Array {
  toJSON(){executed++;return [];}
 }
 assert.throws(()=>capture.record(turn(1,{execution:new UncheckedArray(100,200)})),invalid);
 const withAccessor=turn(1,{});
 Object.defineProperty(withAccessor,'evidence',{get:getter});
 assert.throws(()=>capture.record(withAccessor),invalid);
 const nested=Object.defineProperty({},'execution',{get:getter,enumerable:true});
 assert.throws(()=>capture.record(turn(1,nested)),invalid);
 const fields=Object.defineProperty({},'amount',{get:getter,enumerable:true});
 assert.throws(()=>capture.record(turn(1,{execution:fields})),invalid);
 const proxy=new Proxy({amount:1},{ownKeys(){executed++;return ['amount'];}});
 assert.throws(()=>capture.record(turn(1,{execution:proxy})),invalid);
 const withHook=[100,200];Object.defineProperty(withHook,'toJSON',{value:()=>{executed++;return [];}});
 assert.throws(()=>capture.record(turn(1,{execution:withHook})),invalid);
 const accepted=capture.record(turn(1,{execution:{amounts:[100,200]}}));
 assert.deepEqual(read(read(accepted.path).evidence.execution.path),{amounts:[100,200]});
 assert.equal(executed,0);
 capture.finish();
});

test('each attempt keeps its own trace ID while replay preserves the same observed HTTP idempotency ID',t=>{
 const {config,capture,read}=create(t);
 const httpRequestId='synthetic-shared-http-id';
 const request={httpRequestId};
 const first=capture.record(turn(1,{request,routing:{requestId:'request-1',path:'local',replayOf:null}}));
 const again=capture.record(turn(2,{request,routing:{requestId:'request-2',path:'replay',replayOf:'request-1'}}));
 const refsA=read(first.path),refsB=read(again.path);
 assert.notEqual(refsA.requestId,refsB.requestId);
 assert.equal(read(refsA.evidence.request.path).httpRequestId,read(refsB.evidence.request.path).httpRequestId);
 assert.equal(read(refsB.evidence.routing.path).replayOf,refsA.requestId);
 const indexSha256=capture.finish().sha256;
 assert.equal(verifyIndependentObservationCapture({...config,indexSha256,expectedTurns:[planned(1),planned(2)]}).observedTurns,2);
});

test('rejects altered evidence, path and SHA without touching unrelated data',t=>{
 const {config,capture,get,read}=create(t);
 const r=capture.record(turn(1,{request:{text:'capture'} })),index=capture.finish(),row=read(r.path);
 const options={...config,indexSha256:index.sha256,expectedTurns:[planned(1)]};
 assert.throws(()=>verifyIndependentObservationCapture({...options,indexSha256:'0'.repeat(64)}),mismatch);
 const request=get(row.evidence.request.path),bytes=readFileSync(request);
 rewrite(request,'{"text":"other"}\n');
 assert.throws(()=>verifyIndependentObservationCapture(options),mismatch);
 rewrite(request,bytes);chmodSync(request,0o644);
 assert.throws(()=>verifyIndependentObservationCapture(options),mismatch);
 chmodSync(request,0o400);
 const innocent=join(temp(t),'output.json');
 writeFileSync(innocent,bytes,{mode:0o400});unlinkSync(request);symlinkSync(innocent,request);
 assert.throws(()=>verifyIndependentObservationCapture(options),mismatch);
 unlinkSync(request);writeFileSync(request,bytes,{mode:0o400});
 const original=readFileSync(get(r.path));
 row.evidence.request.path='../outside.json';
 const newRowSha=rewrite(get(r.path),JSON.stringify(row));
 const forged=read(index.path);forged.rows[0].sha256=newRowSha;
 const newIndexSha=rewrite(get(index.path),JSON.stringify(forged));
 assert.throws(()=>verifyIndependentObservationCapture({...options,indexSha256:newIndexSha}),mismatch);
 rewrite(get(r.path),original);
});

test('rejects an open output dir and wrong fixture, sequence, revision or freeze',t=>{
 const location=temp(t);chmodSync(location,0o755);
 assert.throws(()=>createIndependentObservationCapture({outputDirectory:location,...identity}),invalid);
 const {config,capture,get}=create(t);
 capture.record(turn(1,{}));capture.record(turn(2,{}));
 const indexSha256=capture.finish().sha256,options={...config,indexSha256,expectedTurns:[planned(1),planned(2)]};
 assert.throws(()=>verifyIndependentObservationCapture({...options,expectedTurns:[planned(2),planned(1)]}),invalid);
 assert.throws(()=>verifyIndependentObservationCapture({...options,expectedTurns:[planned(1),planned(1)]}),invalid);
 assert.throws(()=>verifyIndependentObservationCapture({...options,expectedTurns:[planned(1),{...planned(2),fixtureId:'other'}]}),invalid);
 assert.throws(()=>verifyIndependentObservationCapture({...options,targetSha:'d'.repeat(40)}),invalid);
 assert.throws(()=>verifyIndependentObservationCapture({...options,frozenManifestSha256:'e'.repeat(64)}),invalid);
 writeFileSync(get('turns/unused.json'),'{}',{mode:0o400});
 assert.throws(()=>verifyIndependentObservationCapture(options),invalid);
});

test('complete envelopes are never acceptance; CLI verifies pinned expected IDs without prompts',t=>{
 const {config,capture}=create(t);
 // Serialization/integrity test only. These values have never been graded
 // and are not an acceptance trace nor evidence about an analyzer route.
 const payloads=Object.fromEntries(independentEvidenceKeys.map(k=>[k,{testOnlyValue:k}]));
 payloads.routing={requestId:'request-1',testOnlyValue:'routing'};
 capture.record(turn(1,payloads));
 const indexSha256=capture.finish().sha256;
 const path=join(temp(t),'public-synthetic-test-identifiers.json'),bytes=JSON.stringify([planned(1)]);
 writeFileSync(path,bytes,{mode:0o600});
 const script=fileURLToPath(new URL('./analyzer-independent-observation.mjs',import.meta.url));
 const args=[script,config.outputDirectory,config.targetSha,config.frozenManifestSha256,indexSha256,path,sha(bytes)];
 const good=spawnSync(process.execPath,args,{encoding:'utf8'});
 assert.equal(good.status,0,good.stderr);
 const report=JSON.parse(good.stdout);
 assert.equal(report.status,'CAPTURED_NOT_GRADED');
 assert.equal(report.admission,'BLOCKED');
 assert.doesNotMatch(good.stdout,/testOnlyValue/u);
 const bad=spawnSync(process.execPath,[...args.slice(0,-1),'9'.repeat(64)],{encoding:'utf8'});
 assert.equal(bad.status,2,bad.stderr);
 assert.match(bad.stderr,mismatch);
});
