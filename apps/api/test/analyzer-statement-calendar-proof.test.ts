import assert from 'node:assert/strict';
import { createHmac,randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { assessStatementCoverage } from '../../../packages/finance-core/src/statement-coverage.ts';
import { readStatementCoverageWithLineage } from '../src/import-statement-coverage.ts';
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

test('one fresh schema probe selects columns, but neither an old empty file nor removed live rows gives coverage',async()=>{
 const range={from:statement.from,through:statement.through};
 const dataset={state:{accounts:[{id:statement.accountId,name:'Учебный счёт'}]},operations:[]} as unknown as Parameters<typeof readStatementCoverageWithLineage>[2];
 const legacyFile={...range,id:statement.fileId,rows_found:0,rows_reconciled:true,row_count:0,imported_count:0,
  account_count:0,account_id:null,source_account_count:0,source_account_id:null,statement_account_id:null,
  totals_status:null,opening_minor:null,closing_minor:null,credit_minor:null,debit_minor:null};
 let schema={period:false,assigned_account:true,totals:true};
 let files:ReadonlyArray<Omit<typeof legacyFile,'statement_account_id'>&{statement_account_id:string|null}>=[];
 const sent:string[]=[];
 const db={async query(text:string,values?:unknown[]){
  sent.push(text);
  if(text.includes('pg_catalog.pg_constraint')){
   assert.match(text,/conrelid=to_regclass\('finance\.ingestion_file'\)/u);
   assert.match(text,/conname IN \('ingestion_statement_period','ingestion_statement_period_v2','ingestion_statement_totals'\)/u);
   return {rows:[schema]};
  }
  assert.deepEqual(values,[statement.ownerId,range.from,range.through,'operation']);
  assert.match(text,/f\.cancelled_at IS NULL/u);
  if(!schema.assigned_account)assert.match(text,/NULL::uuid AS statement_account_id/u);
  if(!schema.totals)assert.match(text,/NULL::text AS totals_status/u);
  return {rows:files};
 }} as unknown as PoolClient;
 const read=async(status:'reconciled'|'unverified',fileIds:readonly string[],calls:number)=>{
  sent.length=0;
  const actual=await readStatementCoverageWithLineage(db,statement.ownerId,dataset,range);
  assert.equal(assessStatementCoverage(actual.coverage,range).status,status);
  assert.deepEqual(actual.fileIds,fileIds);
  assert.equal(sent.length,calls);
  assert.equal(sent.filter(sql=>sql.includes('pg_catalog.pg_constraint')).length,1);
 };
 await read('unverified',[],1); // No base constraint, even if other flags exist.
 schema={period:true,assigned_account:false,totals:false};
 files=[legacyFile];
 await read('unverified',[],2); // An older schema cannot attest an empty file's account.
 schema={period:true,assigned_account:true,totals:true};
 files=[{...legacyFile,statement_account_id:statement.accountId}];
 await read('reconciled',[statement.fileId],2); // Only actually loaded known account evidence.
 files=[];
 await read('unverified',[],2); // Never reuse the previous financial coverage or its lineage.
});
