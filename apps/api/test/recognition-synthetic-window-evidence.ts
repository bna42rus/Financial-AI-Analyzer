import {strict as assert} from 'node:assert';
import {createHmac,randomBytes} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {AssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {attachSyntheticRecognitionCalendar,readRecognitionCalendarSnapshots} from '../src/analyzer-recognition-ledger-window.ts';
import {statementCalendarReceiptVersion,statementSourceRowsDigest} from '../src/analyzer-statement-calendar-proof.ts';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';

type SignedSeed=Readonly<{fileId:string;accountId:string;from:string;through:string;rows:readonly unknown[]}>;
const known=new WeakMap<object,ReturnType<typeof registerSyntheticCalendar>>();
const profileId='synthetic-declared-calendar', keyId='synthetic-local-only', hash='d'.repeat(64), zone='Europe/Moscow';
const tzdb=process.versions.tz!;
const lookupCounts=new WeakMap<object,{count:number}>();
/** Test instrumentation only. No certificate, projection or source is returned. */
export function syntheticCalendarLookupCount(provider:AssistantProvider){
 const calls=lookupCounts.get(provider.pool);assert.ok(calls,'calendar fixture is not installed');return calls.count;
}
function registerSyntheticCalendar(provider:AssistantProvider){
 const certificates=new Map<string,unknown>(), key=randomBytes(32);
 const authority='trusted_declaration_reader' as const;
 const calls={count:0};lookupCounts.set(provider.pool,calls);
 attachSyntheticRecognitionCalendar(provider,{read:id=>{calls.count++;return certificates.get(id);},key,profiles:new Map([
  [profileId,{hash,authority,keyId,sourceZone:zone,tzdb}],
 ])});
 return {async record(db:PoolClient,ownerId:string,generation:string,seeds:readonly SignedSeed[]){
  const snapshots=await readRecognitionCalendarSnapshots(db,{ownerId,generation},seeds.map(s=>s.fileId));
  for(const seed of seeds){
   // Synthetic fixtures deliberately specify real expected memberships and
   // dates independently, not all files/rows found by reading database inputs.
   assert.ok(seed.from>='2020-01-01'&&seed.through<='2027-01-01'&&seed.through>=seed.from);
   const v=snapshots.get(seed.fileId);
   assert.ok(v,'fixture must match an eligible live file');
   assert.equal(v.statement.accountId,seed.accountId);
   assert.equal(v.statement.from,seed.from);assert.equal(v.statement.through,seed.through);
   assert.equal(v.statement.declaredRows,seed.rows.length);
   const sourceRowsDigest=statementSourceRowsDigest(seed.rows,seed.accountId);
   assert.ok(sourceRowsDigest);
   assert.equal(sourceRowsDigest,statementSourceRowsDigest(v.liveRows,seed.accountId));
   // Explicit UTC boundaries for this artificial Moscow +03 period only.
   // This function does not discover a bank timezone or authenticate a real issuer.
   const windowStart=new Date(Date.parse(seed.from+'T00:00:00.000Z')-3*3600_000).toISOString();
   const windowEndExclusive=new Date(Date.parse(seed.through+'T00:00:00.000Z')+21*3600_000).toISOString();
   const declaration=Object.freeze({...v.statement,version:statementCalendarReceiptVersion,profileId,profileHash:hash,keyId,
    authority,sourceZone:zone,tzdb,windowStart,windowEndExclusive,closedAt:windowEndExclusive,sourceRowsDigest});
   certificates.set(seed.fileId,Object.freeze({declaration,mac:createHmac('sha256',key)
    .update('cashneuro-statement-declared-calendar/2\0').update(canonicalFinancial(declaration)).digest('hex')}));
  }
 },forget(fileId:string){certificates.delete(fileId);}};
}
export function syntheticRecognitionCalendar(provider:AssistantProvider){
 let fixture=known.get(provider.pool);
 if(!fixture){fixture=registerSyntheticCalendar(provider);known.set(provider.pool,fixture);}
 return fixture;
}
