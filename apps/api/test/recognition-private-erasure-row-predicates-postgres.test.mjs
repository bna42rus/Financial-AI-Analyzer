// Ordinary local finance-schema row/trigger test, NOT a restore test. No archive,
// private sockets, pre-open inspector, runtime role reopening or external journal.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {postgresFixture} from './postgres.ts';
import {readErasurePostcondition} from '../../../scripts/recognition-recovery/private-erasure-preopen.mjs';
test('row predicates distinguish actual erasure, retained internal receipts, wrong scopes and surviving siblings',async()=>{
  const pg=await postgresFixture(),db=pg.owner;
  try {
    if(!(await db.query("SELECT to_regclass('finance.analyzer_obligation_dependency') AS t")).rows[0].t)
      await db.query(await readFile(new URL('../../../packages/database/migrations/0073_analyzer_planned_obligation_dependencies.sql',import.meta.url),'utf8'));
    const ownerId=randomUUID(),generation=randomUUID(),chatId=randomUUID(),chatEpoch=randomUUID(),messageId=randomUUID();
    const otherOwner=randomUUID(),otherGen=randomUUID(),otherEpoch=randomUUID();
    const seed=async(owner,gen,epoch)=>{
      await db.query("INSERT INTO identity.auth_user(id,name,email,created_at,updated_at) VALUES($1,'Synthetic recovery checker',$2,now(),now())",[owner,owner+'@example.test']);
      await db.query('INSERT INTO finance.workspace(user_id,generation) VALUES($1,$2)',[owner,gen]);
      await db.query('INSERT INTO finance.analyzer_chat(user_id,id,epoch) VALUES($1,$2,$3)',[owner,chatId,epoch]);
      await db.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) VALUES($1,$2,$3,'Synthetic','{}','{}')",[owner,messageId,chatId]);
    };
    await seed(ownerId,generation,chatEpoch);await seed(otherOwner,otherGen,otherEpoch);
    const msg={kind:'message_deleted',ownerId,generation,chatId,chatEpoch,messageId,erasureRevision:'1'},
      chat={kind:'chat_deleted',ownerId,generation,chatId,chatEpoch},
      retired={kind:'generation_retired',ownerId,generation,currentGeneration:randomUUID()},owner={kind:'owner_deleted',ownerId};
    const check=(e,phase)=>readErasurePostcondition(db,e,phase);
    for(const e of [msg,chat,retired,owner]){assert.equal(await check(e,'before'),true);assert.equal(await check(e,'after'),false);}
    for(const e of [{...msg,ownerId:otherOwner},{...msg,generation:otherGen},{...msg,chatEpoch:otherEpoch},{...msg,messageId:randomUUID()},
      {...msg,erasureRevision:'2'},{...chat,chatEpoch:otherEpoch},{...retired,generation:randomUUID()}])assert.equal(await check(e,'before'),false);
    const sibling=randomUUID();
    await db.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) VALUES($1,$2,$3,'Unrelated','{}','{}')",[ownerId,sibling,chatId]);
    assert.equal(await check(msg,'before'),false,'a private single-message check must not request deletion of surviving siblings');
    await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[ownerId,sibling]);
    msg.erasureRevision='2';
    assert.equal(await check(msg,'before'),true);
    await db.query('INSERT INTO finance.assistant_conversation(user_id,chat_id,chat_epoch,generation,conversation) VALUES($1,$2,$3,$4,\'{}\')',[ownerId,chatId,chatEpoch,generation]);
    await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[ownerId,messageId]);
    assert.equal(await check(msg,'before'),false);
    assert.equal(await check(msg,'after'),false,'a private receipt surviving the delete is not proof of cleanup');
    await db.query('DELETE FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[ownerId,chatId]);
    assert.equal(await check(msg,'after'),true);
    for(const e of [{...msg,erasureRevision:'3'},{...msg,generation:otherGen},{...msg,chatEpoch:otherEpoch}])
      assert.equal(await check(e,'after'),false);
    assert.equal(await check({...msg,ownerId:otherOwner,generation:otherGen,chatEpoch:otherEpoch,erasureRevision:'1'},'before'),true);
    await db.query('DELETE FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',[ownerId,chatId]);
    assert.equal(await check(chat,'after'),true);assert.equal(await check(msg,'after'),false);
    await db.query('UPDATE finance.workspace SET generation=$2 WHERE user_id=$1',[ownerId,retired.currentGeneration]);
    assert.equal(await check(retired,'after'),true);assert.equal(await check(chat,'after'),false);
    await db.query('DELETE FROM identity.auth_user WHERE id=$1',[ownerId]);
    assert.equal(await check(owner,'after'),true);assert.equal(await check(retired,'after'),false);
    assert.equal(await check({...owner,ownerId:otherOwner},'after'),false);
  } finally {await pg.close();}
});
