import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {applicationOwnedAccountWindowReader,readExactRecognitionCalendarWindow} from '../src/analyzer-recognition-ledger-window.ts';
import {openOperatorStatementArchive,openSyntheticStatementArchiveForHttp,operatorStatementArchiveAllowsWindow,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
test('an archive or copied application JSON alone never opens an account query',async()=>{
 const archive=openOperatorStatementArchive({sourceBank:'tbank',profileId:'synthetic-fixture',verifierId:'independent-example',
  keyId:'fixture',hash:'a'.repeat(64),authority:'trusted_declaration_reader',sourceZone:'Europe/Moscow',tzdb:process.versions.tz!},randomBytes(32));
 let queries=0;const db={query(){queries++;throw Error('UNAUTHORIZED SQL');}} as unknown as PoolClient;
 const basis={ownerId:randomUUID(),generation:randomUUID(),asOf:'2025-01-01T10:00:00Z',timezone:'Europe/Moscow'};
 try{
  for(const copied of [undefined,{},archive,{deterministicRecognition:'cashneuro-recognition-application/1',archiveProfile:'a'.repeat(64)}]){
   const read=applicationOwnedAccountWindowReader(db,basis,'1',archive,copied);
   assert.equal(await read(db,{from:'2024-01-01',through:'2024-01-31'},randomUUID()),null);
  }
  assert.equal(queries,0);
 }finally{retireOperatorStatementArchive(archive);}
});

test('an owner-limited archive denies other owners/generations before loading any financial data',async()=>{
 const owner='synthetic-source-archive-0123456789abcdef',generation=randomUUID(),accountId=randomUUID();
 const archive=openSyntheticStatementArchiveForHttp(randomBytes(32),{ownerId:owner,generation,files:[{fileId:randomUUID(),accountId}]});
 let queries=0;const db={query(){queries++;throw Error('UNAUTHORIZED SQL');}} as unknown as PoolClient;
 try{
  for(const [id,g] of [[owner,randomUUID()],['other',generation]] as const){
   assert.equal(await readExactRecognitionCalendarWindow(db,{ownerId:id,generation:g,asOf:'2025-01-01T10:00:00Z',timezone:'Europe/Moscow'},
    {from:'2024-01-01',through:'2024-01-31'},archive),null);
  }
  assert.equal(queries,0);
  assert.equal(operatorStatementArchiveAllowsWindow(archive,owner,generation,accountId),true);
  assert.equal(operatorStatementArchiveAllowsWindow(archive,owner,generation,randomUUID()),false);
 }finally{retireOperatorStatementArchive(archive);}
});

test('registry copies scoped keys and binds the exact ordered roster; individual profiles cannot share a key',async()=>{
 const {openOperatorStatementArchiveRegistry:open,operatorStatementArchiveBinding:binding,isOperatorStatementArchive:isActive,
  retireOperatorStatementArchive:retire}=await import('../src/analyzer-statement-source-archive.ts');
 const {randomBytes}=await import('node:crypto'),k1=randomBytes(32),k2=randomBytes(32);
 const a={sourceBank:'sber',profileId:'sber-r1',keyId:'sber-k1',verifierId:'independent-check',
  hash:'a'.repeat(64),authority:'trusted_declaration_reader' as const,sourceZone:'Europe/Moscow',tzdb:process.versions.tz!};
 const b={...a,sourceBank:'tbank',profileId:'tbank-r1',keyId:'tbank-k1',hash:'b'.repeat(64)};
 const entries=[{profile:a,key:k1},{profile:b,key:k2}];
 const first=open(entries),reopened=open(entries),replaced=open([{profile:a,key:k1},{profile:b,key:randomBytes(32)}]);
 try{
  const pin=binding(first);assert.match(pin!,/^[a-f0-9]{64}$/u);assert.equal(binding(reopened),pin);
  assert.notEqual(binding(replaced),pin);assert.equal(isActive({...first}),false);
  for(const bad of [[entries[1]!,entries[0]!],[entries[0]!,entries[0]!],[entries[0]!,{profile:b,key:Buffer.from(k1)}],
   [entries[0]!,{profile:b,key:Buffer.alloc(32)}]])assert.throws(()=>open(bad),/REGISTRY_INVALID/u);
  k1.fill(0);k2.fill(0);assert.equal(binding(first),pin);
  retire(first);assert.equal(isActive(first),false);assert.equal(binding(first),undefined);assert.equal(binding(reopened),pin);
 }finally{for(const h of [first,reopened,replaced])retire(h);k1.fill(0);k2.fill(0);}
});
