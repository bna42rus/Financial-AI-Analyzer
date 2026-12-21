import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {preparePlan,batchFor,checkReport} from './plan-recognition-public-10a.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const t={sha:'a'.repeat(40),tree:'b'.repeat(40)},local='LOCAL_HTTP_PG_ELIGIBLE';
const row=(i,delta={})=>({id:'group/case-'+i,dataset:'standard_ledger',capability:'ledger',source:'1'.repeat(64),turns:4,oldChecks:3,probes:0,lane:local,links:['N22'],...delta});
const plan=rows=>preparePlan({rows,sources:{},obligations:{}},t);
test('whole dialogs appear once, within exact turn and case bounds; deterministic grouping even for mixed coverage',()=>{
 const rows=Array.from({length:65},(_,i)=>row(i));
 const p=plan([...rows,row(67,{dataset:'credit_ledger'}),row(68,{lane:'LOCAL_ROUTE_NOT_DECLARED'})]);
 assert.deepEqual(p,plan([...rows,row(67,{dataset:'credit_ledger'}),row(68,{lane:'LOCAL_ROUTE_NOT_DECLARED'})]));
 assert.equal(p.coverage.allCases,67);assert.equal(p.coverage.allTurns,268);
 assert.deepEqual(p.batches.filter(b=>b.dataset==='standard_ledger'&&b.lane===local).map(b=>b.caseIds.length),[60,5]);
 assert.deepEqual(p.batches.flatMap(b=>b.caseIds).sort(),[...rows.map(r=>r.id),'group/case-67','group/case-68'].sort());
 assert.throws(()=>plan([row(1),row(1)]),/INVALID_COVERAGE/);
 const singleTurns=plan(Array.from({length:65},(_,i)=>row(i,{turns:1})));assert.deepEqual(singleTurns.batches.map(b=>b.caseIds.length),[64,1]);
});
test('digest binds target, dataset, case selection, fixture hashes and scope; unavailable lanes have no executable selector',()=>{
 const p=plan([row(1),row(2,{lane:'SPECIAL_EXECUTION_NOT_SUPPORTED'}),row(3,{kind:'cases',lane:'CANDIDATE_DRIVER_NOT_AVAILABLE'})]);
 const localId=p.batches.find(b=>b.lane===local).id;
 assert.equal(batchFor(p,hash(p),localId).dataset,'standard_ledger');
 assert.throws(()=>batchFor(p,'0'.repeat(64),localId),/HASH_MISMATCH/);
 for(const change of [q=>q.target.sha='x',q=>q.batches[0].dataset='credit_ledger',q=>q.batches[0].caseIds.push('group/extra'),q=>q.batches[0].sourceHashes[0]='x']){
  const q=structuredClone(p);change(q);assert.throws(()=>batchFor(q,hash(p),localId),/HASH_MISMATCH/);
 }
 for(const b of p.batches.filter(b=>b.lane!==local))assert.throws(()=>batchFor(p,hash(p),b.id),/NOT_OFFLINE_RUNNABLE/);
 assert.throws(()=>batchFor(p,hash(p),'B999'),/UNKNOWN_BATCH/);
});
test('foreign dataset, case, target, missing grader or fake acceptance never become an observed batch',()=>{
 const root={...t},sources={};for(const key of ['registryHash','semanticHash','planHash','promptHash']) root[key]='f'.repeat(64);
 const digest='9'.repeat(64);for(const key of ['migrationSha256','candidatesSha256','originalValidatorSha256','stage9PlanSha256','stage9SemanticSha256'])sources[key]=digest;
 const grader={migration:digest,candidates:digest,referenceValidator:digest,stage9Schemas:{plan:digest,semantic:digest}};
 const b=plan([row(1,{turns:1})]).batches[0],r={version:'cashneuro-public-10a-operator/1',admission:'BLOCKED',paidCalls:0,
 runtime:{version:'cashneuro-public-10a-runtime/1',target:root,admission:'BLOCKED',paidCalls:0,dataset:{kind:'standard_ledger'},observedTurns:1,outcomes:[{caseId:'group/case-1',turn:1}]},
 joined:{version:'cashneuro-public-10a-joined-evidence/1',...root,sources:grader,measurement:'OFFLINE_ONLY',admission:'BLOCKED',migration:{observedTurns:1,legacyChecks:{PASS:2,FAIL:1}}}};
 assert.equal(checkReport(r,b,t,sources),r);
 for(const change of [q=>q.runtime.dataset.kind='goal_history',q=>q.runtime.outcomes[0].caseId='other/one',q=>q.runtime.target.sha='x',q=>q.joined=null,q=>q.joined.measurement='LIVE',q=>q.admission='PASS',q=>q.runtime.observedTurns=0,q=>q.paidCalls=1,q=>q.runtime.outcomes[0].turn=2,q=>q.joined.sources.candidates='x',q=>q.joined.promptHash='x']){
  const q=structuredClone(r);change(q);assert.throws(()=>checkReport(q,b,t,sources),/PUBLIC_10A_/);
 }
});
import {mkdtempSync,rmSync,readFileSync,writeFileSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {storedLocalBatches} from './recognition-public-10a-local-index.mjs';
test('exact-target index resumes once, rejects mismatched receipt, extra file or lock; unopened private paths not consumed',()=>{
 const root=mkdtempSync(join(tmpdir(),'cn-10a-index-')),h='2'.repeat(64),path=join(root,'artifacts','public-10a-local',t.sha,h);
 try{
  const args={root,target:t,planSha256:h,allTurns:9,eligible:[{id:'B001',dataset:'a',turns:2},{id:'B002',dataset:'b',turns:1}],
   validate:(r,b)=>assert.deepEqual([r.id,r.target,r.plan],[b.id,t.sha,h])};
  let calls=0;
  const next=b=>{calls++;return {id:b.id,target:t.sha,plan:h,report:{runtime:{observedTurns:1},joined:{migration:{legacyChecks:{PASS:1,FAIL:0}}}}};};
  assert.equal(storedLocalBatches({...args,runNext:null}).observedPublicTurns,0);
  assert.equal(storedLocalBatches({...args,runNext(b){
   assert.throws(()=>storedLocalBatches(args),/LOCKED/);
   return next(b);
  }}).recorded,'B001');
  const first=readFileSync(join(path,'B001.json'));assert.equal(storedLocalBatches({...args,runNext:next}).recorded,'B002');
  assert.equal(storedLocalBatches({...args,runNext:next}).recorded,null);assert.equal(calls,2);
  assert.deepEqual(readFileSync(join(path,'B001.json')),first);
  assert.equal(storedLocalBatches({...args,runNext:null}).unobservedPublicTurns,7);
  const a=JSON.parse(first);a.target='foreign';writeFileSync(join(path,'B001.json'),JSON.stringify(a));assert.throws(()=>storedLocalBatches(args));writeFileSync(join(path,'B001.json'),first);
  writeFileSync(join(path,'B003.json'),first,{mode:0o600});assert.throws(()=>storedLocalBatches(args),/INVALID/);rmSync(join(path,'B003.json'));
  symlinkSync(join(path,'B001.json'),join(path,'B003.json'));assert.throws(()=>storedLocalBatches(args),/INVALID/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('a killed local operator releases the lock and keeps a final receipt with an interrupted temporary link',()=>{
 const root=mkdtempSync(join(tmpdir(),'cn-10a-killed-')),h='2'.repeat(64),path=join(root,'artifacts','public-10a-local',t.sha,h);
 try{
  const args={root,target:t,planSha256:h,allTurns:2,eligible:['B001','B002'].map(id=>({id,dataset:'standard_ledger',turns:1}))};
  const validate=(receipt,batch)=>assert.equal(receipt.id,batch.id);
  const observation=b=>({id:b.id,report:{runtime:{observedTurns:1},joined:{migration:{legacyChecks:{PASS:1,FAIL:0}}}}});
  storedLocalBatches({...args,validate,runNext:observation});
  const worker=spawnSync(process.execPath,['--input-type=module','--eval',`
   import {linkSync} from 'node:fs';
   import {join} from 'node:path';
   const {storedLocalBatches}=await import(process.argv[1]);
   const [args,path]=JSON.parse(process.argv[2]);
   storedLocalBatches({...args,validate(receipt,batch){
    if(receipt.id!==batch.id)throw Error('wrong receipt');
   },runNext(){
    linkSync(join(path,'B001.json'),join(path,'.receipt.tmp'));
    process.kill(process.pid,'SIGKILL');
   }});
  `,new URL('./recognition-public-10a-local-index.mjs',import.meta.url).href,JSON.stringify([args,path])],{encoding:'utf8',timeout:8000});
  assert.ifError(worker.error);
  assert.equal(worker.signal,'SIGKILL',worker.stderr);
  assert.equal(storedLocalBatches({...args,validate}).nextBatch,'B002');
  writeFileSync(join(path,'.receipt.tmp'),'{',{mode:0o600,flag:'wx'});
  const complete=storedLocalBatches({...args,validate,runNext:observation});
  assert.equal(complete.recorded,'B002');
  assert.deepEqual(complete.rows.map(row=>row.batch),['B001','B002']);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('local sweep persists each completed batch and resumes at the first missing observation',()=>{
 const root=mkdtempSync(join(tmpdir(),'cn-10a-sweep-'));
 try{
  const args={root,target:t,planSha256:'2'.repeat(64),allTurns:6,runAll:true,
   eligible:['B001','B003','B007'].map(id=>({id,dataset:'standard_ledger',turns:2})),
   validate:(receipt,batch)=>assert.equal(receipt.id,batch.id)};
  const observation=b=>({id:b.id,report:{runtime:{observedTurns:1},joined:{migration:{legacyChecks:{PASS:1,FAIL:0}}}}});
  const attempted=[];
  assert.throws(()=>storedLocalBatches({...args,runNext(b){
   attempted.push(b.id);
   if(b.id==='B003')throw Error('interrupted runner');
   return observation(b);
  }}),/interrupted runner/);
  const partial=storedLocalBatches({...args,runNext:null});
  assert.equal(partial.recordedBatches,1);
  assert.equal(partial.nextBatch,'B003');
  const complete=storedLocalBatches({...args,runNext(b){attempted.push(b.id);return observation(b);}});
  assert.deepEqual(attempted,['B001','B003','B003','B007']);
  assert.equal(complete.recordedBatches,3);
  assert.equal(complete.nextBatch,null);
  assert.equal(complete.observedPublicTurns,3);
  assert.equal(complete.paidCalls,0);
  assert.equal(complete.admission,'BLOCKED');
 }finally{rmSync(root,{recursive:true,force:true});}
});
