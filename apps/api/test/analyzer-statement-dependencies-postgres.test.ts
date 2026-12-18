import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { persistRecognitionStatementDependencies } from '../src/analyzer-recognition-statement-dependencies.ts';
import { prepareFinance, financeView } from '../src/finance.ts';
import { seedAnalyzerStandardLedger } from '../src/analyzer-standard-ledger.ts';
import { readStatementCoverageWithLineage } from '../src/import-statement-coverage.ts';
import { operationsDataset } from '../src/operations.ts';
import { assessStatementCoverage } from '../../../packages/finance-core/src/statement-coverage.ts';
import { postgresFixture } from './postgres.ts';

test('approved empty statements are private lineage; erasure invalidates only their dependent conversations', async () => {
  const pg = await postgresFixture();
  async function within<T>(owner: string, fn: (db: PoolClient) => Promise<T>) {
    const db = await pg.finance.connect();
    try {
      await db.query('BEGIN');
      await prepareFinance(db, owner);
      const result = await fn(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally { db.release(); }
  }
  async function seed(owner: string) {
    await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())", [owner, owner+'@example.test']);
    await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)", [owner]);
    const batch = randomUUID();
    const files = await within(owner, async db => {
      await seedAnalyzerStandardLedger(db, owner);
      const state = await financeView(db, owner);
      await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('a',64),'{}','completed')",
        [owner,batch,state.generation,randomUUID()]);
      const files: string[] = [];
      for (const [i, account] of state.accounts.entries()) {
        const id = randomUUID();
        await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
          statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
          VALUES($1,$2,$3,$4,'tbank',$5,0,false,'2026-09-01','2026-09-30','operation',0,true,$6)`,
          [owner,id,batch,i+1,String(i+1).repeat(64),account.id]);
        files.push(id);
      }
      return files.sort();
    });
    return {batch,files};
  }
  async function message(db: PoolClient, owner: string) {
    const chat = randomUUID(), id = randomUUID();
    await db.query("INSERT INTO finance.analyzer_chat(user_id,id,title) VALUES($1,$2,'A synthetic fixture')",[owner,chat]);
    await db.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) VALUES($1,$2,$3,'Проверка','{}','{}')",[owner,id,chat]);
    return {chat,id};
  }
  try {
    const first = await seed('first'), second = await seed('second');
    const range = {from:'2026-09-01',through:'2026-09-30'};
    await assert.rejects(within('first', async db => {
      const wrong = await message(db,'first');
      await persistRecognitionStatementDependencies(db,'first',wrong.id,[first.files[0]!, second.files[0]!]);
    }), /DEPENDENCY_UNAVAILABLE/);
    const {dependent,unrelated} = await within('first', async db => {
      const {coverage,fileIds} = await readStatementCoverageWithLineage(db,'first',await operationsDataset(db,'first'),range);
      assert.equal(assessStatementCoverage(coverage,range).status,'reconciled');
      assert.deepEqual(fileIds,first.files);
      const dependent = await message(db,'first'), unrelated = await message(db,'first');
      await persistRecognitionStatementDependencies(db,'first',dependent.id,fileIds);
      return {dependent,unrelated};
    });
    const anotherOwner = await within('second',async db => {
      const other = await message(db,'second');
      await persistRecognitionStatementDependencies(db,'second',other.id,second.files);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM finance.analyzer_statement_dependency')).rows[0].n,2);
      return other;
    });
    await within('first', async db => {
      await db.query("UPDATE finance.ingestion_batch SET status='partial' WHERE user_id='first' AND id=$1",[first.batch]);
      await db.query("UPDATE finance.ingestion_file SET position=position+5, statement_rows_reconciled=statement_rows_reconciled WHERE user_id='first' AND id=$1",[first.files[0]]);
      assert.equal((await db.query('SELECT id FROM finance.analyzer_chat WHERE id=$1',[dependent.chat])).rowCount,1);
      const {coverage,fileIds}=await readStatementCoverageWithLineage(db,'first',await operationsDataset(db,'first'),range);
      assert.equal(assessStatementCoverage(coverage,range).status,'reconciled');
      assert.deepEqual(fileIds,first.files);
      await db.query("DELETE FROM finance.ingestion_file WHERE user_id='first' AND id=$1",[first.files[0]]);
      const {coverage:afterDelete} = await readStatementCoverageWithLineage(db,'first',await operationsDataset(db,'first'),range);
      assert.equal(assessStatementCoverage(afterDelete,range).status,'partial');
    });
    const survivors = (await pg.owner.query('SELECT id FROM finance.analyzer_chat ORDER BY id')).rows.map(row=>row.id);
    assert.deepEqual(survivors,[unrelated.chat,anotherOwner.chat].sort());
    assert.ok(!survivors.includes(dependent.chat));
    assert.equal((await pg.owner.query("SELECT count(*)::int AS n FROM finance.ingestion_file WHERE user_id='second'")).rows[0].n,2);
    await within('first', async db => {
      const current = await message(db,'first');
      // Deliberately catch the guard's application error inside this transaction:
      // a partially eligible set still must not create even one dependency.
      await assert.rejects(persistRecognitionStatementDependencies(db,'first',current.id,
        [first.files[1]!, second.files[0]!]), /DEPENDENCY_UNAVAILABLE/);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[current.id])).rows[0].n,0);
      await persistRecognitionStatementDependencies(db,'first',current.id,[first.files[1]!,first.files[1]!]);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[current.id])).rows[0].n,1);
      await db.query("UPDATE finance.ingestion_file SET cancelled_at=clock_timestamp(),file_hmac=NULL WHERE user_id='first' AND id=$1",[first.files[1]]);
      assert.equal((await db.query('SELECT id FROM finance.analyzer_chat WHERE id=$1',[current.chat])).rowCount,0);
      assert.equal((await db.query('SELECT id FROM finance.analyzer_chat WHERE id=$1',[unrelated.chat])).rowCount,1);
    });
    await within('second', async db => {
      const row = randomUUID(), fileId = second.files[0]!;
      await db.query("INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,issue) VALUES('second',$1,$2,1,'issue','INVALID_DATE')",[row,fileId]);
      // Membership of the original evidence changed, so the old conversation is gone.
      assert.equal((await db.query('SELECT id FROM finance.analyzer_chat WHERE id=$1',[anotherOwner.chat])).rowCount,0);
      // A partial coverage observation can retain this file as lineage; the issue
      // reason itself is not a predicate in the coverage reader.
      const current = await message(db,'second');
      await persistRecognitionStatementDependencies(db,'second',current.id,[fileId]);
      await db.query("UPDATE finance.ingestion_row SET issue='INVALID_AMOUNT' WHERE user_id='second' AND id=$1",[row]);
      assert.equal((await db.query('SELECT id FROM finance.analyzer_chat WHERE id=$1',[current.chat])).rowCount,1);
      await db.query("UPDATE finance.ingestion_row SET status='pending',issue=NULL,payload='{}' WHERE user_id='second' AND id=$1",[row]);
      assert.equal((await db.query('SELECT id FROM finance.analyzer_chat WHERE id=$1',[current.chat])).rowCount,1);
      await db.query("DELETE FROM finance.ingestion_row WHERE user_id='second' AND id=$1",[row]);
      assert.equal((await db.query('SELECT id FROM finance.analyzer_chat WHERE id=$1',[current.chat])).rowCount,0);
    });
  } finally { await pg.close(); }
});

// No real user data: these are operator/runtime roles in a disposable cluster.
test('0070 batches advance only affected own-chat epochs; admin message-only truncate invalidates all surviving chats', async () => {
 const pg=await postgresFixture();
 try{
  const chat=[randomUUID(),randomUUID(),randomUUID()];
  for(const id of ['one','two']){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())",[id,id+'@example.test']);
   await pg.owner.query('INSERT INTO finance.workspace(user_id) VALUES($1)',[id]);
  }
  for(const [i,id] of chat.entries()){
   const owner=i===2?'two':'one';
   await pg.owner.query('INSERT INTO finance.analyzer_chat(user_id,id) VALUES($1,$2)',[owner,id]);
   await pg.owner.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) SELECT $1,gen_random_uuid(),$2,'synthetic','{}','{}' FROM generate_series(1,2)",[owner,id]);
  }
  const stamps=async()=>Promise.all(chat.map(async id=>(await pg.owner.query('SELECT erasure_revision::text AS n FROM finance.analyzer_chat WHERE id=$1',[id])).rows[0].n));
  const db=await pg.finance.connect();
  try{
   await db.query('BEGIN');await db.query("SELECT set_config('app.user_id','one',true)");
   assert.equal((await db.query('DELETE FROM finance.analyzer_message WHERE chat_id=ANY($1::uuid[])',[[chat[0],chat[2]]])).rowCount,2);
   await db.query('COMMIT');
   assert.deepEqual(await stamps(),['1','0','0']);
  }finally{db.release();}
  // Operator deletes across two owners with no app.user_id. Both distinct
  // chats advance once, despite two messages each; unaffected chat stays put.
  await pg.owner.query('DELETE FROM finance.analyzer_message WHERE chat_id=ANY($1::uuid[])',[[chat[1],chat[2]]]);
  assert.deepEqual(await stamps(),['1','1','1']);
  await pg.owner.query('DELETE FROM finance.analyzer_message WHERE false');
  assert.deepEqual(await stamps(),['1','1','1']);
  assert.equal((await pg.finance.query("SELECT has_table_privilege(current_user,'finance.analyzer_message','TRUNCATE') AS ok")).rows[0].ok,false);
  // Rare privileged administrative erasure cannot leave a usable old stamp.
  await pg.owner.query('TRUNCATE finance.analyzer_message CASCADE');
  assert.deepEqual(await stamps(),['2','2','2']);
 }finally{await pg.close();}
});
