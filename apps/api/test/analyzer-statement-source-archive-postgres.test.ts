import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {randomBytes,randomUUID,createHmac} from 'node:crypto';
import type {PoolClient} from 'pg';
import {postgresFixture} from './postgres.ts';
import {prepareFinance,financeView} from '../src/finance.ts';
import {seedAnalyzerStandardLedger} from '../src/analyzer-standard-ledger.ts';
import {seedSyntheticPurchaseMonth} from './recognition-synthetic-purchase.ts';
import {openOperatorStatementArchive,retireOperatorStatementArchive,readOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {readExactRecognitionCalendarWindow,readRecognitionCalendarSnapshots,recognitionCalendarTrust,verifiesRecognitionLedgerWindows} from '../src/analyzer-recognition-ledger-window.ts';
import {statementCalendarReceiptVersion,statementSourceRowsDigest} from '../src/analyzer-statement-calendar-proof.ts';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';

test('a pinned independent synthetic attestation must still match effective SQL rows, both accounts, calendar and current authorization',async()=>{
 const pg=await postgresFixture(),key=randomBytes(32);
 const owner='archive-first',other='archive-second',zone='Europe/Moscow',evidence='3'.repeat(64);
 const approval={sourceBank:'tbank',profileId:'synthetic-archive',hash:'4'.repeat(64),verifierId:'local-example',keyId:'isolated-example',authority:'trusted_declaration_reader' as const,sourceZone:zone,tzdb:process.versions.tz!};
 const trust=openOperatorStatementArchive(approval,key);
 const within=async<T>(user:string,fn:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();
  try{await db.query('BEGIN');await db.query("SET LOCAL statement_timeout='5s'");await prepareFinance(db,user);const out=await fn(db);await db.query('COMMIT');return out;}
  catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 };
 try{
  for(const user of [owner,other]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())",[user,user+'@example.test']);
   await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[user]);
  }
  const fixture=await within(owner,async db=>{
   await seedAnalyzerStandardLedger(db,owner);
   // Only create source rows here. No attachment to the provider fixture and no cert minted by import.
   return seedSyntheticPurchaseMonth(db,owner,{record:async()=>{},forget(){}},'01','all');
  });
  const generation=await within(owner,async db=>(await financeView(db,owner)).generation);
  const basis={ownerId:owner,generation,timezone:zone,asOf:'2024-03-01T10:00:00.000Z'},range={from:fixture.from,through:fixture.through};
  const read=(overrides:Partial<typeof basis>={})=>within(owner,db=>readExactRecognitionCalendarWindow(db,{...basis,...overrides},range,trust));
  assert.equal(recognitionCalendarTrust(),undefined);
  assert.equal(await read(),null);
  const snaps=await within(owner,db=>readRecognitionCalendarSnapshots(db,basis,fixture.files));
  // Synthetic independent source supplies the one known amount and empty second account,
  // not a digest blindly copied from the queried DB. The existing app seal is not a bank proof.
  for(const seed of fixture.seeds){
   const snapshot=snaps.get(seed.fileId)!;assert.ok(snapshot);assert.equal(snapshot.statement.accountId,seed.accountId);
   const sourceRowsDigest=statementSourceRowsDigest(seed.rows,seed.accountId);assert.ok(sourceRowsDigest);
   const d={...snapshot.statement,version:statementCalendarReceiptVersion,profileId:approval.profileId,profileHash:approval.hash,keyId:approval.keyId,
    authority:approval.authority,sourceZone:zone,tzdb:approval.tzdb,windowStart:'2023-12-31T21:00:00.000Z',
    windowEndExclusive:'2024-01-31T21:00:00.000Z',closedAt:'2024-01-31T21:00:00.000Z',sourceRowsDigest};
   const mac=createHmac('sha256',key).update('cashneuro-statement-declared-calendar/2\0').update(canonicalFinancial(d)).digest('hex');
   await pg.owner.query(`INSERT INTO finance.statement_source_attestation(user_id,generation,batch_id,file_id,account_id,archive_version,
    verifier_id,verification_digest,profile_id,profile_hash,key_id,authority,basis,from_day,through_day,declared_rows,source_state_digest,
    source_rows_digest,source_zone,tzdb,window_start,window_end_exclusive,closed_at,receipt_mac)
    VALUES($1,$2,$3,$4,$5,1,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
    [owner,generation,d.batchId,d.fileId,d.accountId,approval.verifierId,evidence,d.profileId,d.profileHash,d.keyId,d.authority,d.basis,d.from,d.through,
      d.declaredRows,d.sourceStateDigest,d.sourceRowsDigest,zone,d.tzdb,d.windowStart,d.windowEndExclusive,d.closedAt,mac]);
  }
  const noBank=openOperatorStatementArchive({...approval,sourceBank:'sber'},key);
  assert.equal(await within(owner,db=>readExactRecognitionCalendarWindow(db,basis,range,noBank)),null);
  retireOperatorStatementArchive(noBank);
  const first=await read();assert.equal(first?.assessment.status,'reconciled');assert.deepEqual(first?.manifest.fileIds,fixture.files);
  assert.ok(first);const replay=()=>within(owner,db=>verifiesRecognitionLedgerWindows(db,basis,[range],[first.manifest],trust));
  assert.equal(await replay(),true);
  assert.equal(await read({timezone:'UTC'}),null);assert.equal(await read({asOf:'2024-01-30T00:00:00.000Z'}),null);
  assert.equal(await read({generation:randomUUID()}),null);
  assert.equal(await within(other,async db=>(await readOperatorStatementArchive(trust,db,owner,generation,fixture.files)).size),0);
  assert.equal(await within(other,async db=>(await db.query('SELECT file_id FROM finance.statement_source_attestation')).rowCount),0);
  assert.equal(await within(owner,async db=>(await db.query("SELECT has_table_privilege('finance.statement_source_attestation','INSERT,UPDATE,DELETE,TRUNCATE') AS can_write")).rows[0].can_write),false);
  const wrong=openOperatorStatementArchive({...approval,verifierId:'other-reader'},key);
  assert.equal(await within(owner,db=>readExactRecognitionCalendarWindow(db,basis,range,wrong)),null);
  retireOperatorStatementArchive(wrong);
  assert.equal(await within(owner,db=>readExactRecognitionCalendarWindow(db,basis,range,{...trust})),null);
  // Reader first: real withdrawal and cascade roll back with a bounded SQL
  // status while C10 owns the current evidence. No sleep/poll or UPDATE grant.
  await within(owner,async db=>{
   assert.equal(await verifiesRecognitionLedgerWindows(db,basis,[range],[first.manifest],trust),true);
   for(const table of ['statement_source_attestation','ingestion_file']){
    const col=table==='ingestion_file'?'id':'file_id';
    const mutator=await pg.owner.connect();
    try{await mutator.query('BEGIN');await mutator.query("SET LOCAL statement_timeout='5s'");
     const result=mutator.query('DELETE FROM finance.'+table+' WHERE user_id=$1 AND '+col+'=$2',[owner,fixture.emptyFile]);
     await assert.rejects(result,e=>e instanceof Error&&'code' in e&&e.code==='55P03'&&e.message==='Source evidence is in use; retry withdrawal');
    }finally{await mutator.query('ROLLBACK');mutator.release();}
   }
  });
  assert.equal(await replay(),true);
  // Writer first: an uncommitted withdrawal prevents a fresh exact claim
  // (even if the row is still visible to MVCC). Reader stays usable.
  const writer=await pg.owner.connect();
  try{await writer.query('BEGIN');
   await writer.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[owner,fixture.emptyFile]);
   await within(owner,async db=>{
    assert.equal(await verifiesRecognitionLedgerWindows(db,basis,[range],[first.manifest],trust),false);
    assert.equal((await db.query('SELECT 1 AS usable')).rows[0].usable,1);
   });
  }finally{await writer.query('ROLLBACK');writer.release();}
  assert.equal(await replay(),true);
  await assert.rejects(pg.owner.query("UPDATE finance.statement_source_attestation SET verification_digest=repeat('a',64) WHERE user_id=$1 AND file_id=$2",[owner,fixture.emptyFile]),/Immutable source attestation/);
  const replace=async(change:Record<string,string>)=>{
   const conn=await pg.owner.connect();
   try{await conn.query('BEGIN');
    const old=(await conn.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2 RETURNING to_jsonb(statement_source_attestation) AS original',[owner,fixture.emptyFile])).rows[0]?.original;
    assert.ok(old);Object.assign(old,change);
    await conn.query('INSERT INTO finance.statement_source_attestation SELECT (jsonb_populate_record(NULL::finance.statement_source_attestation,$1::jsonb)).*',[JSON.stringify(old)]);
    await conn.query('COMMIT');
   }catch(error){await conn.query('ROLLBACK');throw error;}finally{conn.release();}
  };
  await replace({verification_digest:'a'.repeat(64)});
  assert.ok(await read(),'replacement remains eligible on the same UTC/calendar source');assert.equal(await replay(),false,'replacement proof invalidates original manifest');
  await replace({verification_digest:evidence});
  assert.equal(await replay(),true);
  const empty=snaps.get(fixture.emptyFile!)!.statement;
  const nonempty=fixture.seeds.find(s=>s.rows.length)!;
  // Both accounts belong to the same user; being a valid owned ID is insufficient.
  await replace({account_id:nonempty.accountId});assert.equal(await read(),null);
  await replace({account_id:empty.accountId});assert.equal(await replay(),true);
  // A working handle on a partially upgraded database is unavailable, not a SQL
  // error which poisons the caller's authorized transaction.
  await pg.owner.query('ALTER TABLE finance.statement_source_attestation RENAME TO private_fixture_uninstalled');
  try{assert.equal(await read(),null);}finally{await pg.owner.query('ALTER TABLE finance.private_fixture_uninstalled RENAME TO statement_source_attestation');}
  // A later effective amount change is not the independent bank source.
  const mutation=await pg.owner.query("UPDATE finance.transaction SET corrections=jsonb_set(corrections,'{amountMinor}',to_jsonb('-120000'::text)) WHERE user_id=$1 AND id=$2",[owner,fixture.transactionId]);
  assert.equal(mutation.rowCount,1);assert.equal(await read(),null);
  await pg.owner.query("UPDATE finance.transaction SET corrections=corrections-'amountMinor' WHERE user_id=$1 AND id=$2",[owner,fixture.transactionId]);
  assert.equal(await replay(),true);
  await pg.owner.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[owner,fixture.emptyFile]);
  assert.equal(await read(),null,'a missing empty-account certificate cannot prove entire scope');
  await pg.owner.query('DELETE FROM finance.ingestion_file WHERE user_id=$1 AND id=$2',[owner,nonempty.fileId]);
  assert.equal((await pg.owner.query('SELECT file_id FROM finance.statement_source_attestation WHERE user_id=$1',[owner])).rowCount,0);
  retireOperatorStatementArchive(trust);assert.equal(await read(),null);
 }finally{retireOperatorStatementArchive(trust);await pg.close();}
});
