/** Ordinary commerce-schema test. No restore, private-socket check, operator
 * inspector, provider transport, replay or any hold release. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {postgresFixture} from './postgres.ts';
import {assertUserDispatchCapacity} from '../src/assistant-db-accounting.ts';
import {readUnresolvedDispatchHold} from '../../../scripts/recognition-recovery/private-dispatch-preopen.mjs';

test('a late unresolved dispatch requires the original durable slot, full reservation and both aggregates',async()=>{
  const pg=await postgresFixture(),db=pg.owner;
  try {
    const ownerId='opaque-'+randomUUID(), foreignId='opaque-'+randomUUID(), projectId='test/private-dispatch',
      dispatchedAt='2026-01-03T00:00:00.123456Z',dispatchUntil='2026-01-03T00:02:30.123456Z',
      projectPeriodStart='2026-01-01T00:00:00.000000Z',anchorAt='2025-12-01T00:00:00.987654Z',
      budgetPeriodStart='2026-01-01T00:00:00.987000Z',requestAnchorAt='2025-12-04T00:00:00.987654Z',
      requestPeriodStart='2026-01-01T00:00:00.987654Z', amount='9007199254740993', categoryCost='70';
    const original={ownerId,requestId:randomUUID(),step:'assistant_0',fingerprint:'a'.repeat(64),
      requestState:'unknown',reservationState:'unknown',reservedAtoms:amount,projectId,
      requestModel:'model://runtime',quotedModel:'bound-model',provider:'cashneuro-analyzer-next/1',
      dispatchedAt,dispatchUntil,projectPeriodStart,anchorAt,budgetPeriodStart,requestAnchorAt,requestPeriodStart};
    const classification={...original,requestId:randomUUID(),step:'classification',fingerprint:'b'.repeat(64),reservedAtoms:categoryCost,
      requestState:'sent',reservationState:'reserved',dispatchUntil:null,provider:'cashneuro-category-smoke/1'};
    const check=e=>readUnresolvedDispatchHold(db,e);
    for(const id of [ownerId,foreignId])
      await db.query("INSERT INTO identity.auth_user(id,name,email,created_at,updated_at) VALUES($1,'Synthetic dispatch',$2,now(),now())",[id,id+'@example.test']);
    await db.query(`INSERT INTO commerce.ai_project_budget(project_id,period_start,period_end,limit_atoms)
      VALUES($1,$2,'2026-02-01',1000000000)`,[projectId,projectPeriodStart]);
    await db.query(`INSERT INTO commerce.ai_user_budget(user_id,anchor_at,period_start,limit_atoms)
      VALUES($1,$2,$3,100000000000)`,[ownerId,anchorAt,budgetPeriodStart]);
    const request=e=>db.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,
      anchor_at,period_start,usage_state,dispatched_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'unknown',$10)`,
      [e.ownerId,e.requestId,e.step,e.fingerprint,e.requestState,e.provider,e.requestModel,e.requestAnchorAt,e.requestPeriodStart,e.dispatchedAt]);
    const reservation=e=>db.query(`INSERT INTO commerce.ai_cost_reservation(user_id,request_id,step,project_id,project_period_start,
      anchor_at,period_start,price,quoted_input_tokens,quoted_output_tokens,quoted_model_version,reserved_atoms,state,dispatch_until)
      VALUES($1,$2,$3,$4,$5,$6,$7,'{}',100,200,$8,$9,$10,$11)`,
      [e.ownerId,e.requestId,e.step,e.projectId,e.projectPeriodStart,e.anchorAt,e.budgetPeriodStart,e.quotedModel,e.reservedAtoms,e.reservationState,e.dispatchUntil]);
    const projectHeld=n=>db.query('UPDATE commerce.ai_project_budget SET reserved_atoms=$2 WHERE project_id=$1',[projectId,n]);
    const ownerHeld=n=>db.query('UPDATE commerce.ai_user_budget SET reserved_atoms=$2 WHERE user_id=$1',[ownerId,n]);
    assert.equal(await check(original),false,'archive before either durable metadata row cannot reconcile');
    await request(original);assert.equal(await check(original),false,'old request without its hold cannot reconcile');
    await reservation(original);
    assert.equal(await check(original),false,'an intact receipt without both budget holds is insufficient');
    await projectHeld(amount);assert.equal(await check(original),false,'the owner balance cannot be rolled back');
    await ownerHeld(amount);assert.equal(await check(original),true,'unknown is preserved without any private response or chat');
    for(const bad of [{ownerId:foreignId},{step:'assistant_1'},{fingerprint:'b'.repeat(64)}, {requestState:'sent'},
      {reservationState:'released'},{requestModel:'different'}, {quotedModel:'different'}, {provider:'other'},
      {reservedAtoms:'9007199254740992'},{dispatchUntil:null},{budgetPeriodStart:requestPeriodStart},
      {dispatchedAt:'2026-01-03T00:00:00.123455Z'},{requestPeriodStart:budgetPeriodStart}])
      assert.equal(await check({...original,...bad}),false);
    // Expired lease still holds; system-funded categorization increments the
    // same project aggregate without borrowing or increasing the owner's hold.
    await request(classification);await reservation(classification);
    assert.equal(await check(original),false);assert.equal(await check(classification),false);
    await projectHeld(String(BigInt(amount)+BigInt(categoryCost)));
    assert.equal(await check(original),true);assert.equal(await check(classification),true);
    // The existing application backstop recognizes the same durable key
    // and denies both re-sending it and proceeding behind its unknown hold.
    const tx=await db.connect();
    try {
      await tx.query('BEGIN');
      await assert.rejects(assertUserDispatchCapacity(tx,ownerId,true,original.requestId,original.step),{code:'AI_DELIVERY_UNKNOWN'});
      await assert.rejects(assertUserDispatchCapacity(tx,ownerId,true,randomUUID(),'assistant_0'),{code:'AI_COST_RECONCILIATION_REQUIRED'});
    } finally {await tx.query('ROLLBACK');tx.release();}
    const {rows:[unchanged]}=await db.query("SELECT COUNT(*) FILTER(WHERE state IN ('unknown','reserved'))::int AS held FROM commerce.ai_cost_reservation WHERE project_id=$1",[projectId]);
    assert.equal(unchanged.held,2);
  } finally {await pg.close();}
});
