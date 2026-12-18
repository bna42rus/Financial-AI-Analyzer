import assert from 'node:assert/strict';
import { createHmac,randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';
import { verifyStatementCalendarReceipt } from '../src/analyzer-statement-calendar-proof.ts';

const zone='Europe/Moscow', profileHash='f'.repeat(64), key=new Uint8Array(32).fill(19), tzdb=process.versions.tz!;
const statement={ownerId:'tenant-synthetic',generation:randomUUID(),fileId:randomUUID(),accountId:randomUUID(),
  from:'2011-03-26',through:'2011-03-28',basis:'operation' as const,sourceStateDigest:'4'.repeat(64)};
const evidence={...statement,version:'cashneuro-statement-calendar-receipt/1',authority:'verified_bank_declaration' as const,
  profileId:'synthetic-explicit-header',profileHash,sourceZone:zone,tzdb};
const gate={statement,key,queryBasis:'operation' as const,queryZone:zone,
  profiles:new Map([[evidence.profileId,{hash:profileHash,authority:evidence.authority}]])};
const seal=(declaration:object)=>({declaration,mac:createHmac('sha256',key)
  .update('cashneuro-statement-declared-calendar/1\0').update(canonicalFinancial(declaration)).digest('hex')});

test('declared calendar verifier recognizes only a band already authenticated by a trusted future issuer',()=>{
  const result=verifyStatementCalendarReceipt(seal(evidence),gate);
  assert.deepEqual(result,{status:'matched',basis:'operation',sourceZone:zone,from:statement.from,through:statement.through,profileHash,tzdb});
  assert.ok(Object.isFrozen(result));
  // Evidence lacks row time/count by design; authentication covers the
  // calendar of its entire declared interval, even if it is an empty file.
  assert.deepEqual(Object.keys(result).sort(),['basis','from','profileHash','sourceZone','status','through','tzdb']);
  assert.equal(verifyStatementCalendarReceipt(seal({...evidence,sourceZone:'US/Eastern'}),{...gate,queryZone:'America/New_York'}).status,'matched');
});

test('existing declared period, PDF row markers, one constant offset and zero rows are not calendar authority',()=>{
  for(const old of [
    undefined,null,
    {version:'statement-period/1',from:statement.from,through:statement.through,basis:'operation',declaredRows:20},
    {version:'statement-period/2',from:statement.from,through:statement.through,basis:'operation',declaredRows:0},
    {profileId:'sber-card-pdf',from:statement.from,through:statement.through,column:'Дата операции (МСК)',rows:0},
    {profileId:'tbank-table',sourceOffsetMinutes:180,rowOffsets:[180,180],matchesProfileDays:true},
    {version:'statement-period/2',calendar:'Europe/Moscow',bank:'sber',declaredRows:0},
  ])assert.equal(verifyStatementCalendarReceipt(old,gate).status,'unknown');
  assert.equal(verifyStatementCalendarReceipt(seal({...evidence,authority:'client_parser_claim'}),gate).status,'unknown');
  assert.equal(verifyStatementCalendarReceipt(seal(evidence),{...gate,profiles:new Map()}).status,'unknown');
});

test('different zones, fixed offsets, tzdb revisions and date axes cannot certify the same interval',()=>{
  for(const invalid of ['+03:00','UTC+03:00','UTC','Europe/Paris','Europe/Istanbul','Europe/Moscow\n','unknown/not-a-zone']){
    assert.deepEqual(verifyStatementCalendarReceipt(seal({...evidence,sourceZone:invalid}),gate),
      {status:'unknown',reason:'calendar_basis_mismatch'},invalid);
  }
  assert.equal(verifyStatementCalendarReceipt(seal(evidence),{...gate,queryBasis:'posted'}).status,'unknown');
  assert.deepEqual(verifyStatementCalendarReceipt(seal({...evidence,tzdb:'2001a'}),gate),
    {status:'unknown',reason:'calendar_rules_changed'});
  assert.equal(verifyStatementCalendarReceipt(seal({...evidence,from:'2011-02-29'}),gate).status,'unknown');
});

test('cannot reuse another file, account, owner, generation, period, stale metadata or changed trusted issuer',()=>{
  for(const changed of [{ownerId:'second'},{generation:randomUUID()},{fileId:randomUUID()},{accountId:randomUUID()},
    {sourceStateDigest:'3'.repeat(64)},{through:'2011-03-29'},{from:'2011-03-27'},{basis:'posted' as const}]){
    assert.deepEqual(verifyStatementCalendarReceipt(seal(evidence),{...gate,statement:{...statement,...changed}}),
      {status:'unknown',reason:'statement_changed'});
  }
  for(const changed of [{profileId:'unrecognized-profile'},{profileHash:'9'.repeat(64)},
    {authority:'trusted_declaration_reader'}]){
    assert.deepEqual(verifyStatementCalendarReceipt(seal({...evidence,...changed}),gate),
      {status:'unknown',reason:'unsupported_calendar_authority'});
  }
});

test('integrity fence rejects fake cert, wrong key and altered equality fields even when current gate agrees',()=>{
  const good=seal(evidence);
  assert.deepEqual(verifyStatementCalendarReceipt({...good,mac:'f'.repeat(64)},gate),
    {status:'unknown',reason:'unverified_calendar_receipt'});
  assert.equal(verifyStatementCalendarReceipt(good,{...gate,key:new Uint8Array(32)}).status,'unknown');
  assert.equal(verifyStatementCalendarReceipt(good,{...gate,key:new Uint8Array(16)}).status,'unknown');
  const currentStatement={...statement,through:'2011-04-04'};
  assert.deepEqual(verifyStatementCalendarReceipt({...good,declaration:{...evidence,through:currentStatement.through}},
    {...gate,statement:currentStatement}),{status:'unknown',reason:'unverified_calendar_receipt'});
  for(const raw of [{...good,extra:true},Object.create(good),{...good,mac:good.mac+'\n'},
    {...good,declaration:{...good.declaration,rawHeader:'not a safe authority field'}}]){
    assert.equal(verifyStatementCalendarReceipt(raw,gate).status,'unknown');
  }
});
