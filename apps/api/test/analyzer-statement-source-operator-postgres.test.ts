import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Pool,type PoolClient} from 'pg';
import {postgresFixture} from './postgres.ts';
import {prepareFinance,financeView} from '../src/finance.ts';
import {seedSyntheticPurchaseMonth} from './recognition-synthetic-purchase.ts';
import {seedTwoSyntheticSameBankAccounts} from './recognition-operator-statement-evidence.ts';
import {openOperatorStatementArchive,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {readExactRecognitionCalendarWindow,readRecognitionCalendarSnapshots,verifiesRecognitionLedgerWindows} from '../src/analyzer-recognition-ledger-window.ts';
import {statementCalendarReceiptVersion,statementSourceRowsDigest} from '../src/analyzer-statement-calendar-proof.ts';
import {readStatementSourceRetirements,type StatementSourceRetirement} from '../../../scripts/recognition-recovery/private-statement-source-preopen.mjs';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';

test('independent source operator one-use exact grant, physical source admission, CAS withdrawal and scoped erasure (synthetic only)',async()=>{
 const pg=await postgresFixture(),key=randomBytes(32),zone='Europe/Moscow';
 const approval={sourceBank:'tbank',profileId:'synthetic-operator-capability',hash:'4'.repeat(64),verifierId:'local-only-independent-example',keyId:'isolated-receipt-example',
  authority:'trusted_declaration_reader' as const,sourceZone:zone,tzdb:process.versions.tz!};
 const archive=openOperatorStatementArchive(approval,key),principal='source_verifier_fixture_'+randomBytes(5).toString('hex'),intruder='source_other_fixture_'+randomBytes(5).toString('hex');
 const owner='source-capability-first',other='source-capability-second';let ownMigration=false;const logins:Pool[]=[];
 const poolFor=(role:string,password:string)=>{
  const {host,port,database}=pg.finance.options;const p=new Pool({host,port,database,user:role,password,max:1});logins.push(p);return p;
 };
 const within=async<T>(user:string,fn:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();try{await db.query('BEGIN');await db.query("SET LOCAL statement_timeout='5s'");await prepareFinance(db,user);const out=await fn(db);await db.query('COMMIT');return out;}
  catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 };
 const noGrant=(e:unknown)=>e instanceof Error&&'code' in e&&e.code==='42501';
 const apply=(db:Pool|PoolClient,id:string,operation:'enroll'|'withdraw',receipt:Record<string,unknown>,bank='tbank')=>db.query(`SELECT finance.apply_statement_source_operation($1,$2,$3,jsonb_populate_record(NULL::finance.statement_source_attestation,$4::jsonb)) AS applied`,[id,operation,bank,JSON.stringify(receipt)]);
 const approve=async(operation:'enroll'|'withdraw',receipt:Record<string,unknown>,role=principal,opts:{bank?:string;expired?:boolean}={})=>{
  const bank=opts.bank??'tbank',result=await pg.owner.query(`INSERT INTO finance.statement_source_operation_grant(principal,operation,user_id,generation,batch_id,file_id,account_id,bank,from_day,through_day,expected_digest,approved_at,expires_at)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,finance.statement_source_operation_digest($2,$8,jsonb_populate_record(NULL::finance.statement_source_attestation,$11::jsonb)),
    clock_timestamp()-CASE WHEN $12 THEN interval '10 minutes' ELSE interval '0 minutes' END,
    clock_timestamp()+CASE WHEN $12 THEN interval '-5 minutes' ELSE interval '5 minutes' END) RETURNING id`,[role,operation,receipt.user_id,receipt.generation,receipt.batch_id,receipt.file_id,receipt.account_id,bank,receipt.from_day,receipt.through_day,JSON.stringify(receipt),!!opts.expired]);
  return result.rows[0]!.id as string;
 };
 const countGrant=async(id:string)=>(await pg.owner.query('SELECT 1 FROM finance.statement_source_operation_grant WHERE id=$1',[id])).rowCount;
 const abandon=async(id:string)=>{await pg.owner.query('DELETE FROM finance.statement_source_operation_grant WHERE id=$1',[id]);};
 try{
  const deployed=(await pg.owner.query("SELECT to_regclass('finance.statement_source_operation_grant') IS NOT NULL AS installed")).rows[0]!.installed;
  if(!deployed){await pg.owner.query(await readFile(new URL('../../../packages/database/migrations/0080_statement_source_operator_capability.sql',import.meta.url),'utf8'));ownMigration=true;}
  const defaultState=(await pg.owner.query(`SELECT (SELECT count(*) FROM finance.statement_source_operation_grant)::text AS grants,
   (SELECT count(*) FROM finance.statement_source_attestation)::text AS receipts,
   NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE roleid IN ('statement_source_writer'::regrole,'statement_source_verifier'::regrole)) AS none`)).rows[0];
  assert.deepEqual(defaultState,{grants:'0',receipts:'0',none:true});
  for(const role of [principal,intruder]){
   const password=randomBytes(32).toString('hex');await pg.owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION`);
   await pg.owner.query(`GRANT statement_source_verifier TO ${role}`);poolFor(role,password);
  }
  const [verifier,foreign]=logins as [Pool,Pool];
  for(const db of [verifier,foreign]){
   const r=(await db.query(`SELECT current_user AS role,has_table_privilege('finance.statement_source_attestation','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS archive,
    has_table_privilege('finance.statement_source_operation_grant','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS grants,
    has_table_privilege('finance.ingestion_file','SELECT,INSERT,UPDATE,DELETE') AS files,
    has_table_privilege('finance.transaction','SELECT') AS money,has_column_privilege('finance.source_observation','amount_minor','SELECT') AS source_money,
    has_function_privilege('finance.apply_statement_source_operation(uuid,text,text,finance.statement_source_attestation)','EXECUTE') AS apply`)).rows[0];
   assert.deepEqual(r,{role:db===verifier?principal:intruder,archive:false,grants:false,files:false,money:false,source_money:false,apply:true});
  }
  const api=(await pg.finance.query(`SELECT has_table_privilege('finance.statement_source_attestation','INSERT,UPDATE,DELETE,TRUNCATE') AS write,
    has_table_privilege('finance.statement_source_operation_grant','SELECT,INSERT,UPDATE,DELETE') AS grants,
    has_function_privilege('finance.apply_statement_source_operation(uuid,text,text,finance.statement_source_attestation)','EXECUTE') AS apply`)).rows[0];
  assert.deepEqual(api,{write:false,grants:false,apply:false});
  for(const user of [owner,other]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())",[user,user+'@example.test']);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
  }
  const seed=async(user:string)=>{
   const m=await within(user,async db=>{await seedTwoSyntheticSameBankAccounts(db,user);return seedSyntheticPurchaseMonth(db,user,{record:async()=>{},forget(){}},'01','all');});
   const generation=await within(user,async db=>(await financeView(db,user)).generation),basis={ownerId:user,generation,timezone:zone,asOf:'2024-03-01T10:00:00.000Z'};
   const snapshots=await within(user,db=>readRecognitionCalendarSnapshots(db,basis,m.files));
   const records=m.seeds.map(s=>{
    const snap=snapshots.get(s.fileId)!;assert.ok(snap);assert.equal(snap.statement.accountId,s.accountId);const sourceRowsDigest=statementSourceRowsDigest(s.rows,s.accountId);assert.ok(sourceRowsDigest);
    assert.equal(sourceRowsDigest,statementSourceRowsDigest(snap.liveRows,s.accountId));
    const windowStart=new Date(Date.parse(s.from+'T00:00:00.000Z')-3*3600_000).toISOString(),windowEndExclusive=new Date(Date.parse(s.through+'T00:00:00.000Z')+21*3600_000).toISOString();
    const d={...snap.statement,version:statementCalendarReceiptVersion,profileId:approval.profileId,profileHash:approval.hash,keyId:approval.keyId,authority:approval.authority,sourceZone:zone,tzdb:approval.tzdb,windowStart,windowEndExclusive,closedAt:windowEndExclusive,sourceRowsDigest};
    return {user_id:user,generation,batch_id:d.batchId,file_id:d.fileId,account_id:d.accountId,archive_version:1,verifier_id:approval.verifierId,verification_digest:'3'.repeat(64),profile_id:d.profileId,profile_hash:d.profileHash,key_id:d.keyId,
     authority:d.authority,basis:d.basis,from_day:d.from,through_day:d.through,declared_rows:d.declaredRows,source_state_digest:d.sourceStateDigest,source_rows_digest:d.sourceRowsDigest,source_zone:zone,tzdb:d.tzdb,
     window_start:d.windowStart,window_end_exclusive:d.windowEndExclusive,closed_at:d.closedAt,receipt_mac:createHmac('sha256',key).update('cashneuro-statement-declared-calendar/2\0').update(canonicalFinancial(d)).digest('hex')};
   });
   return {m,basis,records,range:{from:m.from,through:m.through}};
  };
  const a=await seed(owner),b=await seed(other),[nonempty,empty]=[a.records.find(r=>r.declared_rows>0)!,a.records.find(r=>r.declared_rows===0)!];
  const current=()=>within(owner,db=>readExactRecognitionCalendarWindow(db,a.basis,a.range,archive));assert.equal(await current(),null);
  const wrongAccount={...nonempty,account_id:empty.account_id};
  const invalid:ReadonlyArray<{receipt:Record<string,unknown>;bank?:string;expired?:boolean}>=[{receipt:wrongAccount},{receipt:{...nonempty,from_day:'2023-12-31'}},{receipt:nonempty,bank:'sber'},{receipt:nonempty,expired:true}];
  for(const scenario of invalid){
   const id=await approve('enroll',scenario.receipt,principal,scenario);await assert.rejects(apply(verifier,id,'enroll',scenario.receipt,scenario.bank),noGrant);
   assert.equal(await countGrant(id),1);await abandon(id);
  }
  const id=await approve('enroll',nonempty);
  await assert.rejects(approve('enroll',nonempty),e=>e instanceof Error&&'code' in e&&e.code==='23505');
  await foreign.query("SELECT set_config('app.statement_source_owner',$1,false)",[owner]);
  await assert.rejects(apply(foreign,id,'enroll',nonempty),noGrant);
  await assert.rejects(apply(pg.finance,id,'enroll',nonempty),noGrant);
  await assert.rejects(apply(pg.owner,id,'enroll',nonempty),noGrant);
  await assert.rejects(apply(verifier,id,'enroll',{...nonempty,receipt_mac:'8'.repeat(64)}),noGrant);
  assert.equal(await countGrant(id),1);
  // Approval cannot become a broad DB access pathway if the verifier login
  // later acquires additional role or sensitive column privilege.
  await pg.owner.query(`GRANT pg_read_all_data TO ${principal}`);
  try{await assert.rejects(apply(verifier,id,'enroll',nonempty),noGrant);}finally{await pg.owner.query(`REVOKE pg_read_all_data FROM ${principal}`);}
  await pg.owner.query(`GRANT SELECT(amount_minor) ON finance.source_observation TO ${principal}`);
  try{await assert.rejects(apply(verifier,id,'enroll',nonempty),noGrant);}finally{await pg.owner.query(`REVOKE SELECT(amount_minor) ON finance.source_observation FROM ${principal}`);}
  const staleTx=await verifier.connect();try{await staleTx.query('BEGIN ISOLATION LEVEL REPEATABLE READ');await assert.rejects(apply(staleTx,id,'enroll',nonempty),noGrant);}finally{await staleTx.query('ROLLBACK');staleTx.release();}
  assert.equal(await countGrant(id),1);
  // Digest canonicalization is independent of session timezone / date style.
  await verifier.query("SET TIME ZONE 'America/New_York'");await verifier.query("SET DateStyle='SQL, DMY'");
  assert.equal((await apply(verifier,id,'enroll',nonempty)).rows[0]!.applied,true);assert.equal(await countGrant(id),0);
  await assert.rejects(apply(verifier,id,'enroll',nonempty),noGrant);assert.equal(await current(),null,'a single file cannot prove complete two-account scope');
  const duplicate=await approve('enroll',nonempty);await assert.rejects(apply(verifier,duplicate,'enroll',nonempty),noGrant);assert.equal(await countGrant(duplicate),1);await abandon(duplicate);
  for(const r of [empty,...b.records])assert.equal((await apply(verifier,await approve('enroll',r),'enroll',r)).rows[0]!.applied,true);
  // Ordinary synthetic row observations only. This does not open a
  // restore cluster, exercise the private inspector, or certify an issuer.
  const retiredReceipt:StatementSourceRetirement={kind:'source_receipt_retired',ownerId:owner,generation:empty.generation,
   fileId:empty.file_id,receiptDigest:createHash('sha256').update(empty.receipt_mac,'utf8').digest('hex')};
  const retiredFile:StatementSourceRetirement={kind:'source_file_retired',ownerId:owner,generation:empty.generation,fileId:empty.file_id};
  const observeRetirement=(events:readonly StatementSourceRetirement[])=>readStatementSourceRetirements(pg.owner,events);
  assert.deepEqual(await observeRetirement([]),{grantsRetired:true,receiptsRetired:true});
  assert.deepEqual(await observeRetirement([retiredReceipt]),{grantsRetired:true,receiptsRetired:false});
  assert.deepEqual(await observeRetirement([retiredFile]),{grantsRetired:true,receiptsRetired:false});
  assert.deepEqual(await observeRetirement([{...retiredReceipt,receiptDigest:'0'.repeat(64)}]),{grantsRetired:true,receiptsRetired:true});
  assert.deepEqual(await observeRetirement([{...retiredFile,ownerId:other}]),{grantsRetired:true,receiptsRetired:true});
  const exact=await current();assert(exact);assert.deepEqual(exact.manifest.fileIds,a.m.files);
  const replay=()=>within(owner,db=>verifiesRecognitionLedgerWindows(db,a.basis,[a.range],[exact.manifest],archive));assert(await replay());
  const stale={...empty,verification_digest:'9'.repeat(64)},staleId=await approve('withdraw',stale);
  await assert.rejects(apply(verifier,staleId,'withdraw',stale),noGrant);assert.equal(await countGrant(staleId),1);await abandon(staleId);assert(await replay());
  const withdraw=await approve('withdraw',empty);
  assert.deepEqual(await observeRetirement([]),{grantsRetired:false,receiptsRetired:true});
  await within(owner,async db=>{
   assert(await verifiesRecognitionLedgerWindows(db,a.basis,[a.range],[exact.manifest],archive));
   await assert.rejects(apply(verifier,withdraw,'withdraw',empty),e=>e instanceof Error&&'code' in e&&e.code==='55P03');
  });
  assert.equal(await countGrant(withdraw),1);assert.equal((await apply(verifier,withdraw,'withdraw',empty)).rows[0]!.applied,true);
  assert(!await replay());assert.equal(await current(),null);
  assert.deepEqual(await observeRetirement([retiredReceipt,retiredFile]),{grantsRetired:true,receiptsRetired:true});
  assert.equal((await apply(verifier,await approve('enroll',empty),'enroll',empty)).rows[0]!.applied,true);
  // A restored exact old receipt would fail the retirement predicate;
  // the existing sibling/current owner scope does not disappear.
  assert.deepEqual(await observeRetirement([retiredReceipt]),{grantsRetired:true,receiptsRetired:false});
  // Scoped row erasure while the containing ingestion file remains: exact
  // independent proof and pending operation are both physically retired.
  const pending=await approve('withdraw',nonempty);await within(owner,async db=>{
   // A caller-crafted temp table cannot replace the authentic transition
   // relation of the fixed erasure trigger (even with a foreign file ID).
   await db.query('CREATE TEMP TABLE removed_statement_rows(user_id text,file_id uuid) ON COMMIT DROP');
   await db.query('INSERT INTO removed_statement_rows VALUES($1,$2)',[other,b.records[0]!.file_id]);
   await db.query('DELETE FROM finance.ingestion_row WHERE user_id=$1 AND file_id=$2',[owner,nonempty.file_id]);
  });
  assert.equal(await countGrant(pending),0);assert.equal((await pg.owner.query('SELECT 1 FROM finance.ingestion_file WHERE user_id=$1 AND id=$2',[owner,nonempty.file_id])).rowCount,1);
  assert.deepEqual((await pg.owner.query('SELECT file_id FROM finance.statement_source_attestation WHERE user_id=$1',[owner])).rows,[{file_id:empty.file_id}]);
  assert.equal(await current(),null);assert(await within(other,db=>readExactRecognitionCalendarWindow(db,b.basis,b.range,archive)));
  const cascade=await approve('withdraw',empty);await within(owner,db=>db.query('DELETE FROM finance.ingestion_file WHERE user_id=$1 AND id=$2',[owner,empty.file_id]));assert.equal(await countGrant(cascade),0);
  assert.equal((await pg.owner.query('SELECT 1 FROM finance.statement_source_attestation WHERE user_id=$1',[owner])).rowCount,0);
  assert.equal((await pg.owner.query('SELECT 1 FROM finance.statement_source_operation_grant')).rowCount,0);
 }finally{
  key.fill(0);retireOperatorStatementArchive(archive);await Promise.all(logins.map(p=>p.end()));
  await pg.owner.query(`DROP ROLE IF EXISTS ${principal}, ${intruder}`);
  try{await pg.close();}finally{if(ownMigration){const cleanup=new Pool({connectionString:process.env.SECURITY_TEST_DATABASE_URL});try{await cleanup.query('DROP ROLE IF EXISTS statement_source_writer, statement_source_verifier');}finally{await cleanup.end();}}}
 }
});
