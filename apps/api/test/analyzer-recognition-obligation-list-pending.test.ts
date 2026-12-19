import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { cancelInactiveRecognitionPlannedObligationLocked } from '../src/analyzer-recognition-obligation-list-pending.ts';

const id=(n:number)=>'aaaa0000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={ownerId:'synthetic-reader',chatId:id(1),chatEpoch:id(2),generation:id(3)},requestId=id(7);
const fingerprint='a'.repeat(64),global={revision:1,filter:{},touched:{}};
const expected={checkpointMac:null,checkpointHead:null,erasureRevision:'6',globalRevision:1,dataRevision:'19',accessRevision:'8',timezone:'UTC'};
const current={expected,global,anchor:'2026-12-01 05:12:34+00',start:'2026-12-01 00:00:00+00'};
function fixture(rows:unknown[]){
 const recorded: {sql:string;params:unknown[]}[]=[];
 const db={async query(sql:string,params:unknown[]){recorded.push({sql,params});return {rows};}} as unknown as PoolClient;
 return {db,recorded};
}

test('expired planned retirement is exact-chat, no model/cost/edge/display, and installs a tombstone atomically',async()=>{
 const f=fixture([{id:requestId}]);assert.deepEqual(await cancelInactiveRecognitionPlannedObligationLocked(f.db,scope,{id:requestId,fingerprint}),[requestId]);
 assert.equal(f.recorded.length,1);
 const {sql,params}=f.recorded[0]!;
 assert.deepEqual(params.slice(0,5),[scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,requestId]);
 assert.equal(params[14],fingerprint);
 for(const predicate of ["(t.user_id,t.chat_id,t.chat_epoch,t.generation)=($1,$2::uuid,$3::uuid,$4::uuid)","t.reply IS NULL",
  't.execution_until<=clock_timestamp()',"'plannedObligationView'","'cashInspectionView'","'clarificationProtocol'",
  "r.receipt=jsonb_build_object('fingerprint',r.receipt->'fingerprint','calls','[]'::jsonb)",
  'finance.analyzer_message','finance.analyzer_obligation_dependency','finance.assistant_conversation','finance.assistant_run',
  'commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage',
  'AND (c.chat_id,c.chat_epoch) IS DISTINCT FROM (t.chat_id,t.chat_epoch)',
  'INSERT INTO finance.analyzer_task_cancel', 'FROM retired ON CONFLICT DO NOTHING'])
  assert.ok(sql.includes(predicate),predicate);
 assert.doesNotMatch(sql,/UPDATE commerce\./u);
});

test('new ID preserves the same-basis slot for the live original and compares full basis, even same-revision global touches',async()=>{
 const f=fixture([]);assert.deepEqual(await cancelInactiveRecognitionPlannedObligationLocked(f.db,scope,{retain:requestId,current}),[]);
 const {sql,params}=f.recorded[0]!;
 assert.equal(params[4],null);assert.equal(params[9],requestId);
 assert.deepEqual(JSON.parse(params[10] as string),{recognitionScopeVersion:1,...expected});
 assert.equal(params[11],JSON.stringify(global));
 assert.equal(params[12],current.anchor);assert.equal(params[13],current.start);
 assert.match(sql,/\$10::uuid IS DISTINCT FROM t\.id OR\s+NOT \(t\.expected @> \$11::jsonb\)/u);
 assert.match(sql,/t\.input->'global' IS DISTINCT FROM \$12::jsonb/u);
 assert.match(sql,/t\.anchor_at IS DISTINCT FROM \$13::timestamptz OR t\.period_start IS DISTINCT FROM \$14::timestamptz/u);
 const closed=fixture([{id:requestId}]);await cancelInactiveRecognitionPlannedObligationLocked(closed.db,scope,{retain:null,current});
 assert.equal(closed.recorded[0]!.params[9],null);
});
