import assert from 'node:assert/strict';
import { createHmac,randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { assessStatementCoverage } from '../../../packages/finance-core/src/statement-coverage.ts';
import { readStatementCoverageWithLineage } from '../src/import-statement-coverage.ts';
import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';
import { statementCalendarReceiptVersion, statementSourceRowsDigest, verifyStatementCalendarReceipt } from '../src/analyzer-statement-calendar-proof.ts';

const zone='Europe/Moscow', profileHash='f'.repeat(64), key=new Uint8Array(32).fill(19), tzdb=process.versions.tz!;
const statement={ownerId:'tenant-synthetic',generation:randomUUID(),batchId:randomUUID(),fileId:randomUUID(),accountId:randomUUID(),
  from:'2011-03-26',through:'2011-03-28',basis:'operation' as const,declaredRows:2,sourceStateDigest:'4'.repeat(64)};
const first={ordinal:1,accountId:statement.accountId,operationDate:{precision:'day',date:'2011-03-26'},postedDate:null,
  currency:'RUB',amountMinor:'12000'};
const second={...first,ordinal:2,operationDate:{precision:'instant',instant:'2011-03-27T23:15:00.000Z',sourceOffsetMinutes:240},
  postedDate:{precision:'day',date:'2011-03-29'},amountMinor:'-12001'};
const liveRows=[first,second];
const sourceRowsDigest=statementSourceRowsDigest(liveRows,statement.accountId);
assert.ok(sourceRowsDigest);
const evidence={...statement,version:statementCalendarReceiptVersion,authority:'verified_bank_declaration' as const,
  profileId:'synthetic-explicit-header',keyId:'fixture-calendar-key',profileHash,sourceZone:zone,tzdb,sourceRowsDigest,
  windowStart:'2011-03-25T21:00:00.000Z',windowEndExclusive:'2011-03-28T20:00:00.000Z',closedAt:'2011-03-29T05:30:00.000Z'};
const profile={hash:profileHash,authority:evidence.authority,keyId:evidence.keyId,sourceZone:zone,tzdb};
const gate={statement,key,liveRows,queryBasis:'operation' as const,queryZone:zone,queryAsOf:'2011-03-30T12:00:00.000Z',
  profiles:new Map([[evidence.profileId,profile]])};
const seal=(declaration:object)=>({declaration,mac:createHmac('sha256',key)
  .update('cashneuro-statement-declared-calendar/2\0').update(canonicalFinancial(declaration)).digest('hex')});

function emptyIn(sourceZone:string,from:string,through:string,windowStart:string,windowEndExclusive:string,closedAt:string,
 queryZone=sourceZone){
  const empty={...statement,from,through,declaredRows:0};
  const cert=seal({...evidence,...empty,sourceZone,windowStart,windowEndExclusive,closedAt,
    sourceRowsDigest:statementSourceRowsDigest([],empty.accountId)});
  return verifyStatementCalendarReceipt(cert,{...gate,statement:empty,liveRows:[],queryZone,queryAsOf:closedAt,
    profiles:new Map([[evidence.profileId,{...profile,sourceZone}]])});
}

test('issuer fixture covers the same closed operation calendar and exact rows, including DST and an actually signed empty window',()=>{
  const result=verifyStatementCalendarReceipt(seal(evidence),gate);
  assert.deepEqual(result,{status:'matched',basis:'operation',sourceZone:zone,from:statement.from,through:statement.through,
    profileHash,tzdb,windowStart:evidence.windowStart,windowEndExclusive:evidence.windowEndExclusive,closedAt:evidence.closedAt});
  assert.ok(Object.isFrozen(result));
  assert.equal(verifyStatementCalendarReceipt(seal(evidence),{...gate,liveRows:[second,first]}).status,'matched',
    'SQL order is not member ordinal');
  assert.equal(emptyIn('US/Eastern','2011-03-26','2011-03-26','2011-03-26T04:00:00.000Z','2011-03-27T04:00:00.000Z',
    '2011-03-27T04:00:00.000Z','America/New_York').status,'matched','same IANA calendar, exact closure == as-of');
});

test('plain periods, empty imports, client markers and obsolete signed v1 do not prove source authority',()=>{
  const {batchId,keyId,declaredRows,sourceRowsDigest,windowStart,windowEndExclusive,closedAt,...common}=evidence;
  const legacy={...common,version:'cashneuro-statement-calendar-receipt/1'};
  const v1={declaration:legacy,mac:createHmac('sha256',key).update('cashneuro-statement-declared-calendar/1\0')
    .update(canonicalFinancial(legacy)).digest('hex')};
  for(const old of [
    undefined,null,v1,
    {version:'statement-period/1',from:statement.from,through:statement.through,basis:'operation',declaredRows:20},
    {version:'statement-period/2',from:statement.from,through:statement.through,basis:'operation',declaredRows:0},
    {profileId:'sber-card-pdf',from:statement.from,through:statement.through,column:'Дата операции (МСК)',rows:0},
    {profileId:'tbank-table',sourceOffsetMinutes:180,rowOffsets:[180,180],matchesProfileDays:true},
    {version:'statement-period/2',calendar:'Europe/Moscow',bank:'sber',declaredRows:0},
  ])assert.equal(verifyStatementCalendarReceipt(old,gate).status,'unknown');
  assert.equal(verifyStatementCalendarReceipt(seal({...evidence,authority:'client_parser_claim'}),gate).status,'unknown');
  assert.equal(verifyStatementCalendarReceipt(seal(evidence),{...gate,profiles:new Map()}).status,'unknown');
});

test('matching user and certificate cannot override the profile zone, timezone rules or operation-date axis',()=>{
  for(const invalid of ['+03:00','UTC+03:00','UTC','Europe/Paris','Europe/Istanbul','Europe/Moscow\n','unknown/not-a-zone']){
    assert.deepEqual(verifyStatementCalendarReceipt(seal({...evidence,sourceZone:invalid}),{...gate,queryZone:invalid}),
      {status:'unknown',reason:'calendar_basis_mismatch'},invalid);
  }
  assert.equal(verifyStatementCalendarReceipt(seal(evidence),{...gate,queryBasis:'posted'}).status,'unknown');
  assert.equal(verifyStatementCalendarReceipt(seal({...evidence,basis:'posted'}),{
    ...gate,statement:{...statement,basis:'posted'},queryBasis:'posted',
  }).status,'unknown');
  assert.deepEqual(verifyStatementCalendarReceipt(seal({...evidence,tzdb:'2001a'}),gate),{status:'unknown',reason:'calendar_rules_changed'});
  assert.equal(verifyStatementCalendarReceipt(seal({...evidence,from:'2011-02-29'}),gate).status,'unknown');
});

test('a shifted, late, noncanonical, skipped or repeated boundary is unavailable',()=>{
  for(const changed of [{windowEndExclusive:'2011-03-28T21:00:00.000Z'},{windowEndExclusive:'2011-03-28T19:00:00.000Z'},
    {windowStart:'2011-03-25T21:00:01.000Z'},{windowStart:'2011-03-25T21:00:00Z'},{windowStart:'2011-03-25T21:00:00.001Z'}])
    assert.deepEqual(verifyStatementCalendarReceipt(seal({...evidence,...changed}),gate),{status:'unknown',reason:'calendar_window_mismatch'});
  assert.deepEqual(verifyStatementCalendarReceipt(seal({...evidence,closedAt:'2011-03-28T19:59:59.999Z'}),gate),
    {status:'unknown',reason:'window_not_closed'});
  assert.deepEqual(verifyStatementCalendarReceipt(seal(evidence),{...gate,queryAsOf:'2011-03-29T05:29:59.999Z'}),
    {status:'unknown',reason:'window_not_closed'});
  assert.equal(emptyIn('Pacific/Apia','2011-12-30','2011-12-31','2011-12-30T10:00:00.000Z',
    '2011-12-31T10:00:00.000Z','2012-01-01T10:00:00.000Z').status,'unknown');
  for(const start of ['2020-11-01T04:00:00.000Z','2020-11-01T05:00:00.000Z'])
    assert.equal(emptyIn('America/Havana','2020-11-01','2020-11-01',start,
      '2020-11-02T05:00:00.000Z','2020-11-03T05:00:00.000Z').status,'unknown');
});

test('even an authentic closed window cannot exceed the supported coverage range',()=>{
  assert.deepEqual(emptyIn('America/New_York','1900-01-01','2001-01-01','1900-01-01T05:00:00.000Z',
    '2001-01-02T05:00:00.000Z','2001-01-03T05:00:00.000Z'),{status:'unknown',reason:'calendar_window_mismatch'});
});

test('signed header and unchanged file digest cannot authorize substituted, missing or misbound source rows',()=>{
  for(const changed of [
    {...second,amountMinor:'-12000'}, {...second,amountMinor:'12001'}, {...second,amountMinor:'-12001\n'},
    {...second,operationDate:{...second.operationDate,instant:'2011-03-27T23:15:01.000Z'}},
    {...second,postedDate:null},{...second,postedDate:{precision:'day',date:'2011-03-30'}},
    {...second,accountId:randomUUID()},{...second,currency:'USD'},{...second,ordinal:1},{...second,ordinal:3},
  ])assert.deepEqual(verifyStatementCalendarReceipt(seal(evidence),{...gate,liveRows:[first,changed]}),
    {status:'unknown',reason:'source_rows_changed'});
  for(const changed of [[],[first],[first,...liveRows],new Array(2)])
    assert.equal(verifyStatementCalendarReceipt(seal(evidence),{...gate,liveRows:changed}).status,'unknown');
  const duplicateRows=[first,{...first,ordinal:2}];
  assert.ok(statementSourceRowsDigest(duplicateRows,statement.accountId),'identical genuine operations keep their ordinals');
  assert.notEqual(statementSourceRowsDigest(duplicateRows,statement.accountId),statementSourceRowsDigest([first],statement.accountId));
  assert.notEqual(statementSourceRowsDigest([],statement.accountId),statementSourceRowsDigest([],randomUUID()));
});

test('an otherwise authentic row outside the known date axis invalidates the signed window',()=>{
  for(const operationDate of [{precision:'day',date:'2011-03-29'},
    {precision:'instant',instant:'2011-03-28T20:30:00.000Z',sourceOffsetMinutes:180},
    {precision:'instant',instant:'2011-03-27T23:15:00.000Z',sourceOffsetMinutes:null}]){
    const changed=[first,{...second,operationDate}];
    assert.deepEqual(verifyStatementCalendarReceipt(seal({...evidence,sourceRowsDigest:statementSourceRowsDigest(changed,statement.accountId)}),
      {...gate,liveRows:changed}),{status:'unknown',reason:'calendar_window_mismatch'});
  }
});

test('private current owner, generation, batch, file, account, period, count and profile/key all have to match',()=>{
  for(const changed of [{ownerId:'second'},{generation:randomUUID()},{batchId:randomUUID()},{fileId:randomUUID()},
    {accountId:randomUUID()},{declaredRows:1},{sourceStateDigest:'3'.repeat(64)},
    {through:'2011-03-29'},{from:'2011-03-27'},{basis:'posted' as const}]){
    assert.deepEqual(verifyStatementCalendarReceipt(seal(evidence),{...gate,statement:{...statement,...changed}}),
      {status:'unknown',reason:'statement_changed'});
  }
  for(const changed of [{profileId:'unrecognized-profile'},{profileHash:'9'.repeat(64)},{keyId:'other-key'},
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
