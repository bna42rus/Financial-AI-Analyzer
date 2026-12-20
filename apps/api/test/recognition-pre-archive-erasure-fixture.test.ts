import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import type {Pool} from 'pg';
import {applySyntheticPreArchiveErasure,assertSyntheticRestoredErasureWriterACL,readSyntheticRestoredEdges,readSyntheticRestoredCacheDigests,
 signSyntheticErasureWindow} from './recognition-pre-archive-erasure-fixture.ts';
import type {SyntheticErasureMark} from './recognition-pre-archive-erasure-fixture.ts';

const fixtureKey=randomBytes(32);
const window={archiveSha256:'c'.repeat(64),beforeAt:'2026-10-01T10:00:00.000Z',
 throughAt:'2026-10-01T10:01:00.000Z',offset:70,through:72};
const first:SyntheticErasureMark={ownerId:randomUUID(),generation:randomUUID(),chatId:randomUUID(),chatEpoch:randomUUID(),
 priorErasureRevision:'0',kind:'chat_lifetime_delete',sequence:71,erasedAt:'2026-10-01T10:00:20.000Z'};
const second:SyntheticErasureMark={...first,sequence:72,chatId:randomUUID(),chatEpoch:randomUUID(),
 priorErasureRevision:'1',erasedAt:'2026-10-01T10:00:40.000Z'};
const journal={...window,version:'synthetic-recognition-erasure/1' as const,marks:[first,second]};
const signed=signSyntheticErasureWindow(journal,fixtureKey);

test('incomplete, untrusted or overbroad synthetic erasure marks cannot start a database transaction',async()=>{
 const absent={connect:async()=>assert.fail('Unverified marks must not reach the restored database')} as unknown as Pool;
 const forbidden={...second,note:'synthetic forbidden field'};
 const hole=[first,,] as unknown as SyntheticErasureMark[];hole.length=2;
 const hidden=Object.defineProperty({...second},'hidden',{value:'not accepted'});
 const cases=[
  {proof:null}, {proof:{...signed,mac:signed.mac+'\n'}}, {proof:signed,key:randomBytes(32)},
  {proof:signed,hash:'f'.repeat(64)},
  {proof:signSyntheticErasureWindow({...journal,through:71,marks:[first]},fixtureKey)},
  {proof:signSyntheticErasureWindow({...journal,marks:[first,forbidden]},fixtureKey)},
  {proof:signSyntheticErasureWindow({...journal,marks:[first,hidden]},fixtureKey)},
  {proof:signSyntheticErasureWindow({...journal,marks:hole},fixtureKey)},
  {proof:signSyntheticErasureWindow({...journal,marks:[first,{...second,chatId:second.chatId+'\n'}]},fixtureKey)},
  {proof:signSyntheticErasureWindow({...journal,marks:[first,{...second,priorErasureRevision:'9223372036854775808'}]},fixtureKey)},
  {proof:signSyntheticErasureWindow({...journal,marks:[first,{...second,erasedAt:window.beforeAt}]},fixtureKey)},
  {proof:signSyntheticErasureWindow({...journal,marks:[second,first]},fixtureKey)},
 ];
 for(const {proof,key,hash} of cases)await assert.rejects(
  applySyntheticPreArchiveErasure(absent,proof,window,hash??window.archiveSha256,key??fixtureKey),
  /SYNTHETIC_RESTORE_ERASURE_JOURNAL_INVALID/u,
 );
});

function fakeTarget(options:{open?:boolean;badSecond?:boolean;marks?:readonly SyntheticErasureMark[];badChat?:string}){
 let attemptedDelete=0,released=false;
 const events:string[]=[];
 const affected=(options.marks??[first,second]).map(mark=>mark.chatId);
 let working=[...affected];
 const target={connect:async()=>({release(){released=true;},async query(sql:string,params:unknown[]=[]){
  if(sql==='BEGIN'||sql==='COMMIT'||sql==='ROLLBACK'){
   events.push(sql);if(sql==='ROLLBACK')working=[...affected];return {rows:[],rowCount:0};
  }
  if(sql.includes('pg_roles'))return {rows:[{closed:!options.open}],rowCount:1};
  if(sql.includes('FOR UPDATE'))return {rows:[],rowCount:(options.badSecond&&params[1]===second.chatId||params[1]===options.badChat)?0:1};
  if(sql.includes('AS requests'))return {rows:[{requests:[],messages:[]}],rowCount:1};
  if(sql.startsWith('DELETE FROM finance.analyzer_chat')){
   attemptedDelete++;assert.ok(working.includes(params[1] as string));
   working=working.filter(id=>id!==params[1]);return {rows:[],rowCount:1};
  }
  if(sql.includes('analyzer_statement_dependency'))return {rows:[{any:false}],rowCount:1};
  return assert.fail('Unexpected SQL');
 }})} as unknown as Pool;
 return {target,status:()=>({attemptedDelete,released,remaining:working.length,events})};
}

test('open runtime role or mismatch refuses cleanup; second mark mismatch rolls back the first',async()=>{
 const open=fakeTarget({open:true});
 await assert.rejects(applySyntheticPreArchiveErasure(open.target,signed,window,window.archiveSha256,fixtureKey),/SYNTHETIC_RESTORE_TARGET_NOT_CLOSED/u);
 assert.deepEqual(open.status(),{attemptedDelete:0,released:true,remaining:2,events:['BEGIN','ROLLBACK']});
 const mismatch=fakeTarget({badSecond:true});
 await assert.rejects(applySyntheticPreArchiveErasure(mismatch.target,signed,window,window.archiveSha256,fixtureKey),/SYNTHETIC_RESTORE_ERASURE_SCOPE_CHANGED/u);
 assert.deepEqual(mismatch.status(),{attemptedDelete:1,released:true,remaining:2,events:['BEGIN','ROLLBACK']});
 const valid=fakeTarget({});
 assert.deepEqual(await applySyntheticPreArchiveErasure(valid.target,signed,window,window.archiveSha256,fixtureKey),{applied:2,runtime:'closed'});
 assert.deepEqual(valid.status(),{attemptedDelete:2,released:true,remaining:0,events:['BEGIN','COMMIT']});
});

test('a late mismatch in a three-mark batch rolls back both earlier chat deletes',async()=>{
 const last={...second,sequence:73,chatId:randomUUID(),chatEpoch:randomUUID(),erasedAt:'2026-10-01T10:00:50.000Z'};
 const marks=[first,second,last],extended={...window,through:73};
 const proof=signSyntheticErasureWindow({...extended,version:'synthetic-recognition-erasure/1',marks},fixtureKey);
 const mismatch=fakeTarget({marks,badChat:last.chatId});
 await assert.rejects(applySyntheticPreArchiveErasure(mismatch.target,proof,extended,extended.archiveSha256,fixtureKey),
  /SYNTHETIC_RESTORE_ERASURE_SCOPE_CHANGED/u);
 assert.deepEqual(mismatch.status(),{attemptedDelete:2,released:true,remaining:3,events:['BEGIN','ROLLBACK']});
});

test('restored erasure-writer ACL needs a positive read-only catalog witness',async()=>{
 const catalog=(rows:{valid:boolean}[])=>({async query(sql:string){
  assert.match(sql,/FROM pg_roles r CROSS JOIN pg_proc p/u);
  assert.match(sql,/NOT EXISTS\(SELECT FROM pg_auth_members/u);
  assert.match(sql,/t\.tgfoid=p\.oid/u);
  return {rows};
 }}) as unknown as Pick<Pool,'query'>;
 await assertSyntheticRestoredErasureWriterACL(catalog([{valid:true}]));
 for(const rows of [[],[{valid:false}]])
  await assert.rejects(assertSyntheticRestoredErasureWriterACL(catalog(rows)),/SYNTHETIC_RESTORE_ERASURE_WRITER_ACL_CHANGED/u);
});

test('scoped restored edge evidence keeps exact bounded ids without caching private payloads',async()=>{
 const id=randomUUID(),file=randomUUID();
 const source={transactions:[id],statements:[file],cache:['gate']};
 const evidence=(rows:unknown[])=>({async query(sql:string,params:unknown[]){
  assert.match(sql,/^SELECT\s+ARRAY/u);
  assert.match(sql,/FROM finance\.analyzer_dependency/u);
  assert.match(sql,/FROM finance\.analyzer_statement_dependency/u);
  assert.match(sql,/FROM finance\.analyzer_task_cache/u);
  assert.doesNotMatch(sql,/payload|reply|question/u);
  assert.deepEqual(params,[first.ownerId,first.chatId]);
  return {rows};
 }}) as unknown as Pick<Pool,'query'>;
 const copied=await readSyntheticRestoredEdges(evidence([source]),first.ownerId,first.chatId);
 assert.deepEqual(copied,source);
 assert.ok(Object.isFrozen(copied)&&Object.values(copied).every(Object.isFrozen));
 source.transactions.pop();assert.deepEqual(copied.transactions,[id]);
 assert.deepEqual(await readSyntheticRestoredEdges(evidence([{transactions:[],statements:[],cache:[]}]),first.ownerId,first.chatId),
  {transactions:[],statements:[],cache:[]});
 for(const rows of [[],[{...source,statements:[file,file]}],[{...source,cache:['other']}],[{...source,transactions:Array.from({length:129},()=>randomUUID())}]])
  await assert.rejects(readSyntheticRestoredEdges(evidence(rows),first.ownerId,first.chatId),/SYNTHETIC_RESTORE_ERASURE_EDGE_EVIDENCE_INVALID/u);
});

test('private parser cache evidence keeps a bounded SQL digest but never a payload',async()=>{
 const good={step:'gate',digest:'b'.repeat(64),privateValue:'not returned from witness'};
 const port=(rows:unknown[])=>({async query(sql:string,params:unknown[]){
  assert.match(sql,/SELECT step,encode\(sha256\(convert_to\(payload::text,'UTF8'\)\),'hex'\) AS digest/u);
  assert.match(sql,/WHERE user_id=\$1 AND request_id=\$2 ORDER BY step LIMIT 3/u);
  assert.deepEqual(params,[first.ownerId,first.chatId]);return {rows};
 }}) as unknown as Pick<Pool,'query'>;
 const capture=(rows:unknown[])=>readSyntheticRestoredCacheDigests(port(rows),first.ownerId,first.chatId);
 assert.deepEqual(await capture([]),[]);
 const witnessed=await capture([good]);
 assert.deepEqual(witnessed,[{step:'gate',digest:good.digest}]);
 assert.ok(Object.isFrozen(witnessed)&&Object.isFrozen(witnessed[0]));
 for(const rows of [[good,good],[{step:'invented',digest:good.digest}],[{step:'plan',digest:'none'}],
  [good,{...good,step:'plan'},{...good,step:'plan'}]]){
  await assert.rejects(capture(rows),/SYNTHETIC_RESTORE_ERASURE_EDGE_EVIDENCE_INVALID/u);
 }
});
