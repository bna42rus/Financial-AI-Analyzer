import { strict as assert } from 'node:assert';
import { randomBytes,randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';
import { applySyntheticPreArchiveErasure,signSyntheticErasureWindow } from './recognition-pre-archive-erasure-fixture.ts';
import type { SyntheticErasureMark } from './recognition-pre-archive-erasure-fixture.ts';

test('the chat-lifetime synthetic prearchive fixture cannot authorize a settlement unlink or graph invalidation',async()=>{
 const key=randomBytes(32),window={archiveSha256:'c'.repeat(64),beforeAt:'2026-03-01T10:00:00.000Z',
  throughAt:'2026-03-01T10:59:00.000Z',offset:1,through:2};
 const marks={ownerId:randomUUID(),generation:randomUUID(),chatId:randomUUID(),
  chatEpoch:randomUUID(),priorErasureRevision:'0',sequence:2,erasedAt:'2026-03-01T10:04:00.000Z'};
 let attempted=false;
 const target={connect(){attempted=true;throw Error('restore scope cannot be supplied by an incompatible journal');}} as unknown as Pool;
 for(const kind of ['settlement_unlink','obligation_revision_changed','refund_component_changed']){
  const wrongKind={...marks,kind} as SyntheticErasureMark;
  const encoded=signSyntheticErasureWindow({...window,version:'synthetic-recognition-erasure/1',marks:[wrongKind]},key);
  await assert.rejects(applySyntheticPreArchiveErasure(target,encoded,window,window.archiveSha256,key),
   /SYNTHETIC_RESTORE_ERASURE_JOURNAL_INVALID/u);
 }
 assert.equal(attempted,false);
});
