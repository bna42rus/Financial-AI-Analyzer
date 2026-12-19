import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { nextPublicationSessionGuard, withNextPublicationSession } from '../src/analyzer-next-session-latch.ts';

test('ordinary optional authorization is untouched; only the trusted terminal witness can lock a session',async()=>{
 let authorizationCalls=0,sqlCalls=0;
 const authorize=async()=>{authorizationCalls++;};
 const db={async query(sql:string,parameters:unknown[]){
  sqlCalls++;
  assert.match(sql,/FROM identity\.auth_session s/);
  assert.match(sql,/s\.user_id=nullif\(current_setting\('app\.user_id',true\),''\)/);
  assert.match(sql,/FOR SHARE OF s NOWAIT/);
  assert.match(sql,/SELECT 1 /);
  assert.deepEqual(parameters,['opaque-session-id','synthetic-owner',0]);
  return {rowCount:1};
 }} as unknown as PoolClient;
 assert.equal(nextPublicationSessionGuard(authorize,'synthetic-owner'),undefined);
 const http=withNextPublicationSession(authorize,'synthetic-owner','opaque-session-id');
 await http(db);
 assert.deepEqual({authorizationCalls,sqlCalls},{authorizationCalls:1,sqlCalls:0});
 assert.throws(()=>nextPublicationSessionGuard(http,'other-owner'),{status:401,code:'AUTH_REQUIRED'});
 assert.throws(()=>withNextPublicationSession(authorize,'synthetic-owner',''),{status:401,code:'AUTH_REQUIRED'});
 await nextPublicationSessionGuard(http,'synthetic-owner')!(db);
 assert.deepEqual({authorizationCalls,sqlCalls},{authorizationCalls:1,sqlCalls:1});
});
