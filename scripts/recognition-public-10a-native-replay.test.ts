import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,chmodSync,writeFileSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {calculateFinancial} from '../packages/analyzer/src/calculators.ts';
import {recognitionWire} from '../apps/api/src/analyzer-recognition-wire.ts';
import {nativeBrowserReplayRow,publicNativeReplayDigest,readPublicNativeReplay,writePublicNativeReplay} from './recognition-public-10a-native-replay.ts';

// Unit snapshots are intentionally not native runtime evidence. They test
// tamper rejection and privacy before the authenticated operator supplies it.
const id='11111111-1111-4111-8111-111111111111',chat='22222222-2222-4222-8222-222222222222',epoch='33333333-3333-4333-8333-333333333333',generation='44444444-4444-4444-8444-444444444444';
const time='2026-12-18T19:00:00.000Z',sha='a'.repeat(64),privateActor='synthetic-internal-actor-must-never-export';
const origin={indexSha256:sha,manifestSha256:sha,dataset:'empty_workspace' as const,datasetSeal:sha};
function fixture(){
 const request={httpRequestId:id,chatId:chat,chatEpoch:epoch,generation,globalRevision:1,clock:time,text:'Синтетический запрос о вкладе',actor:privateActor};
 const reply={id,answer:{mode:'deterministic',registryVersion:'test',computedAt:time,generation,revision:'2',text:'Синтетический вывод',
   calculation:calculateFinancial({kind:'deposit',principalRubles:'1200',annualRatePercent:'12',months:2,capitalization:false})},
  quota:{available:false,limit:null,used:0,remaining:null,periodStart:null,resetAt:null,warning:null},
  result:{version:'cashneuro-recognition-checkpoint/1',status:'ok',planDigest:sha,replayed:false,asOfRevision:'2',historical:false,understandingCalls:0}};
 const execution={status:'ok'},outcomes=[{id:'sample'}];
 const publication={version:'cashneuro-recognition-publication/1',requestId:id,planDigest:sha,sourceDigest:publicNativeReplayDigest(request.text),
  basisDigest:sha,resultDigest:publicNativeReplayDigest({reply,staged:{outcomes,execution,planDigest:sha}}),mac:sha};
 const journal={requestState:'completed',observedLane:'local',observedReservations:0,observedCallReceipts:0,outcomes,publication};
 return {caseId:'empty-calculators-and-routes/sample',fixtureSha256:sha,request,reply,journal,execution,visibleResponseSha256:sha,stageJournalSha256:sha};
}
function checkout(){const git=(rev:string)=>execFileSync('git',['rev-parse',rev],{encoding:'utf8'}).trim();
 const {registryHash,semanticHash,planHash,promptHash}=recognitionWire;
 return {sha:git('HEAD'),tree:git('HEAD^{tree}'),registryHash,semanticHash,planHash,promptHash};}

test('closed browser replay projection keeps the exact public response and drops actor and publication secret fields',()=>{
 const input=fixture(),row=nativeBrowserReplayRow(input);assert.ok(row);
 assert.deepEqual(row.reply,input.reply);assert.equal(row.replyDigest,publicNativeReplayDigest(input.reply));
 assert.equal(row.publicationResultDigest,input.journal.publication.resultDigest);
 const serial=JSON.stringify(row);
 for(const field of [privateActor,'"clock"','"mac"','"outcomes"','"statementFiles"','"authorization"'])assert.ok(!serial.includes(field));
 const swap=fixture();swap.reply.answer.text='A different visible answer';
 assert.throws(()=>nativeBrowserReplayRow(swap),/PUBLIC_10A_NATIVE_REPLAY_INVALID/u);
 const differentSource=fixture();differentSource.request.text+='!';
 assert.throws(()=>nativeBrowserReplayRow(differentSource),/PUBLIC_10A_NATIVE_REPLAY_INVALID/u);
 const wrongAck=fixture();wrongAck.journal.observedCallReceipts=1;
 assert.throws(()=>nativeBrowserReplayRow(wrongAck),/PUBLIC_10A_NATIVE_REPLAY_INVALID/u);
 assert.equal(nativeBrowserReplayRow({...fixture(),reply:{...input.reply,result:{...input.reply.result,historical:true}}}),null);
 assert.equal(nativeBrowserReplayRow({...fixture(),reply:{...input.reply,answer:{...input.reply.answer,sources:[]}}}),null);
 assert.equal(nativeBrowserReplayRow({...fixture(),request:{...input.request,generation:epoch}}),null);
});

test('private pin, checkout and file mode are required; overwrite/symlink/duplicate cannot masquerade as proof',()=>{
 const dir=mkdtempSync(join(tmpdir(),'cn-native-replay-test-'));
 try{
  const row=nativeBrowserReplayRow(fixture());assert.ok(row);
  assert.throws(()=>writePublicNativeReplay(dir,checkout(),origin,[row,row]),/PUBLIC_10A_NATIVE_REPLAY_INVALID/u);
  const saved=writePublicNativeReplay(dir,checkout(),origin,[row]),path=join(dir,'native-browser-replay.json');
  assert.deepEqual(readPublicNativeReplay(path,saved.fileSha256).turns,[row]);
  assert.equal(saved.presentation,'NOT_RUN');
  assert.throws(()=>writePublicNativeReplay(dir,checkout(),origin,[row]),/EEXIST/u);
  assert.throws(()=>readPublicNativeReplay(path,'b'.repeat(64)),/PUBLIC_10A_NATIVE_REPLAY_INVALID/u);
  chmodSync(path,0o444);assert.throws(()=>readPublicNativeReplay(path,saved.fileSha256),/PUBLIC_10A_NATIVE_REPLAY_INVALID/u);
  chmodSync(path,0o400);
  const link=join(dir,'alias');symlinkSync(dir,link);
  assert.throws(()=>readPublicNativeReplay(join(link,'native-browser-replay.json'),saved.fileSha256),/PUBLIC_10A_NATIVE_REPLAY_INVALID/u);
  const altered=JSON.parse(readFileSync(path,'utf8'));altered.presentation='PASS';
  const wrong=mkdtempSync(join(tmpdir(),'cn-native-replay-altered-'));
  try{
   const wrongPath=join(wrong,'native-browser-replay.json');
   writeFileSync(wrongPath,JSON.stringify(altered),{mode:0o400});
   assert.throws(()=>readPublicNativeReplay(wrongPath,saved.fileSha256),/PUBLIC_10A_NATIVE_REPLAY_INVALID/u);
  }finally{rmSync(wrong,{recursive:true,force:true});}
  const wrongWire=mkdtempSync(join(tmpdir(),'cn-native-replay-wire-'));
  try{
   const wrong=writePublicNativeReplay(wrongWire,{...checkout(),semanticHash:'b'.repeat(64)},origin,[row]);
   assert.throws(()=>readPublicNativeReplay(join(wrongWire,'native-browser-replay.json'),wrong.fileSha256),/PUBLIC_10A_NATIVE_REPLAY_INVALID/u);
  }finally{rmSync(wrongWire,{recursive:true,force:true});}
 }finally{rmSync(dir,{recursive:true,force:true});}
});
