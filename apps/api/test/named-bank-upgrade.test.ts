import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {postgresFixture} from './postgres.ts';
import {genericTableStorageAvailable} from '../src/import-profiles.ts';
import {prepareFinance} from '../src/finance.ts';

test('forward upgrade preserves pre-existing bank files, ownership and closed capabilities',async()=>{
 const pg=await postgresFixture({beforeNamedBanks:true});const db=await pg.owner.connect(),b=randomUUID(),f=randomUUID();
 try{
  assert.equal(await genericTableStorageAvailable(db),false);
  await db.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES('u','Synthetic','synthetic@example.test',true,now(),now())");
  await db.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES('u',true)");
  await db.query('BEGIN');await prepareFinance(db,'u');
  const ws=(await db.query("SELECT generation,key_version FROM finance.workspace WHERE user_id='u'")).rows[0];
  await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES('u',$1,$2,$3,repeat('a',64),'{}','completed')",[b,ws.generation,ws.key_version]);
  await db.query("INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked) VALUES('u',$1,$2,1,'tbank',repeat('a',64),0,false)",[f,b]);
  await db.query('COMMIT');
  const ar=async()=>JSON.stringify((await db.query('SELECT * FROM finance.ingestion_file WHERE id=$1',[f])).rows);
  const old=await ar();await db.query(await readFile(new URL('../../../packages/database/migrations/0083_named_statement_banks.sql',import.meta.url),'utf8'));
  assert.equal(await genericTableStorageAvailable(db),true);assert.equal(await ar(),old);
  const acl=(await db.query("SELECT relrowsecurity,relforcerowsecurity,has_table_privilege('control_api','finance.ingestion_file','select') AS control FROM pg_class WHERE oid='finance.ingestion_file'::regclass")).rows[0];
  assert.deepEqual(acl,{relrowsecurity:true,relforcerowsecurity:true,control:false});
  await assert.rejects(db.query("UPDATE finance.ingestion_file SET bank='not-an-issuer' WHERE id=$1",[f]));
  assert.equal(await ar(),old);
 }finally{db.release();await pg.close();}
});
