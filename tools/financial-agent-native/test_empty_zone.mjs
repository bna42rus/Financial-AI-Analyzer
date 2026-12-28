import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {postgresFixture} from '../../apps/api/test/postgres.ts';
import {financeView,prepareFinance,acceptAccount,importEpoch} from '../../apps/api/src/finance.ts';
import {fixRegisteredEmptyZone} from './registered_empty_zone.mjs';
test('registered empty timezone: missing, already fixed, device-following, incorrect zone, nonempty and misbound owner',async()=>{
 const pg=await postgresFixture({name:'finance_staging'});const u='timezone-fixture',email=u+'@example.test',reg={userId:u,email,dataset:'empty_workspace'};
 const txn=async f=>{const c=await pg.finance.connect();try{await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');const v=await f(c);await c.query('COMMIT');return v;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}};
 const fix=(r=reg,seal=async()=>undefined)=>txn(c=>fixRegisteredEmptyZone(c,r,seal));
 try{
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'synthetic',$2,true,now(),now())",[u,email]);await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[u]);
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[u]);
  await pg.owner.query("INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at) VALUES($1,$2,'{}','Paid','{\"source\":\"override\",\"limit\":10000}','synthetic test','qa','active',$3,now())",[u+'-grant',email,u]);
  await txn(c=>prepareFinance(c,u));const before=await pg.owner.query('select generation,revision from finance.workspace where user_id=$1',[u]);
  assert.equal((await fix()).outcome,'initialized');assert.equal((await fix()).profileWrites,0);
  await pg.owner.query("update finance.assistant_profile set follows_device=true where user_id=$1",[u]);assert.equal((await fix()).outcome,'fixed_device_following');
  await pg.owner.query("update finance.assistant_profile set timezone='Etc/UTC' where user_id=$1",[u]);assert.equal((await fix()).outcome,'corrected_synthetic_timezone');
  await assert.rejects(fix({...reg,email:'different@example.test'}),/ENTITLED_FIXTURE/);await assert.rejects(fix(reg,async()=>({})),/FIXTURE_MISMATCH/);
  assert.deepEqual((await pg.owner.query('select generation,revision from finance.workspace where user_id=$1',[u])).rows,before.rows);
  await txn(async c=>{await prepareFinance(c,u);const w=await financeView(c,u);await acceptAccount(c,u,importEpoch(w),{id:randomUUID(),bankId:'tbank',systemName:'Only synthetic check',type:'bank_account'});});
  await assert.rejects(fix(),/EMPTY_FIXTURE_MISMATCH/);assert.equal((await pg.owner.query('select 1 from commerce.ai_cost_reservation where user_id=$1',[u])).rowCount,0);
 }finally{await pg.close();}
});
