import { strict as assert } from 'node:assert';
import { after,before,test } from 'node:test';
import type { PoolClient } from 'pg';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { prepareFinance } from '../src/finance.ts';
import { obligationChange } from '../src/obligations.ts';
import { proveRecognitionPlannedObligationSource } from '../src/analyzer-recognition-obligation-list-source.ts';
import { readRecognitionPlannedObligationListLocked } from '../src/analyzer-recognition-obligation-list-reader.ts';
import { snapshotProof as recognitionGlobalSnapshotProof } from '../src/analyzer-recognition-publication-reader.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import { postgresFixture } from './postgres.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>;
const id=(n:number)=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const actor=(name:string,n:number):TaskScope=>({ownerId:name,chatId:id(n),chatEpoch:id(n+1),generation:id(n+2)});
const own=actor('cn-planned-own-test',10),other=actor('cn-planned-foreign-test',20),over=actor('cn-planned-over-test',30);
const timezone='Europe/Moscow',global={revision:0,filter:{},touched:{}},sameId=id(62);
const head='Покажи сохранённые обязательства',b=()=>recognitionWorkBudget(1000,()=>0);
const rent={label:'Аренда',kind:'mandatory',certainty:'confirmed',amountRubles:'120.25',firstDate:'2026-12-01',repeat:'once'};
const foreign={...rent,label:'Чужой договор',amountRubles:'99999.99'};
function makeRequest(scope:TaskScope,dataRevision:string,text=head,extra:JsonObject={}){
  const basis:JsonObject={...scope,dataRevision,accessRevision:'0',erasureRevision:'0',timezone,globalRevision:0,
    ...recognitionGlobalSnapshotProof(global,0),registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,...extra};
  const frame={requestId:id(80),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());assert.equal(s.status,'issued');
  const proof=proveRecognitionPlannedObligationSource(s.source,basis,b());assert.ok(proof);
  return {scope,basis,source:s.source,proof};
}
const run=(db:PoolClient,r:ReturnType<typeof makeRequest>)=>readRecognitionPlannedObligationListLocked(db,r.scope,r.proof,r.source,r.basis,b());
async function within<T>(scope:TaskScope,action:(db:PoolClient)=>Promise<T>,locks:'both'|'none'|'access'='both'){
  const db=await pg.finance.connect();
  try{
    await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[scope.ownerId]);
    if(locks==='both')await prepareFinance(db,scope.ownerId);
    if(locks==='access')await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['access-cycle:'+scope.ownerId]);
    const value=await action(db);await db.query('COMMIT');return value;
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
async function seed(scope:TaskScope){
  const user=scope.ownerId;
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic obligation reader',$2,true,now(),now())",[user,user+'@example.test']);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
  await pg.owner.query('INSERT INTO finance.workspace(user_id,generation,marketplace_catalog_initialized,bank_events_repaired,classifier_dictionary_initialized) VALUES($1,$2,true,true,true)',[user,scope.generation]);
  await pg.owner.query('INSERT INTO finance.analyzer_chat(user_id,id,epoch) VALUES($1,$2,$3)',[user,scope.chatId,scope.chatEpoch]);
  await pg.owner.query('INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,$2)',[user,timezone]);
  await pg.owner.query('INSERT INTO finance.analyzer_globals(user_id,generation,revision,snapshot) VALUES($1,$2,0,$3)',[user,scope.generation,JSON.stringify(global)]);
}
before(async()=>{pg=await postgresFixture();for(const scope of [own,other,over])await seed(scope);});
after(async()=>{await pg?.close();});
const save=(scope:TaskScope,entry:typeof rent,revision:string|null=null,enabled=true)=>within(scope,db=>obligationChange(db,scope.ownerId,
  {kind:'save',generation:scope.generation,id:sameId,revision,entry,enabled}));
const remove=(scope:TaskScope,revision:string)=>within(scope,db=>obligationChange(db,scope.ownerId,
  {kind:'delete',generation:scope.generation,id:sameId,revision}));
const effects=async()=>{
  const {rows}=await pg.owner.query(`SELECT w.revision::text,(SELECT count(*)::text FROM finance.analyzer_message WHERE user_id=w.user_id) AS messages,
  (SELECT count(*)::text FROM finance.analyzer_task_request WHERE user_id=w.user_id) AS requests,
  (SELECT count(*)::text FROM finance.assistant_run WHERE user_id=w.user_id) AS runs,
  (SELECT count(*)::text FROM commerce.analyzer_usage WHERE user_id=w.user_id) AS calls,
  (SELECT count(*)::text FROM finance.transaction WHERE user_id=w.user_id) AS operations,
  (SELECT count(*)::text FROM finance.obligation_settlement WHERE user_id=w.user_id) AS settlements
  FROM finance.workspace w WHERE user_id=$1`,[own.ownerId]);return rows[0];
};

test('locked planned-only SELECT stays tenant scoped and ephemeral through actual no-op, edit, deletion and same-id recreation',async()=>{
  await save(own,rent);await save(other,foreign);
  const firstReq=makeRequest(own,'1'),foreignReq=makeRequest(other,'1'),beforeRead=await effects();
  const queries:string[]=[];
  const first=await within(own,db=>run(new Proxy(db,{get(target,key,receiver){
    if(key!=='query')return Reflect.get(target,key,receiver);
    return (query:string,...params:unknown[])=>{queries.push(query);return Reflect.apply(target.query,target,[query,...params]);};
  }}),firstReq));
  assert.ok(first);assert.deepEqual(first.display.rows.map(r=>[r.label,r.amountMinor,r.enabled]),[[rent.label,'12025',true]]);
  assert.deepEqual(first.lineage.edges,[{id:sameId,revision:'0',role:'display'}]);
  assert.equal(queries.length,2);assert.match(queries[1]!,/FROM finance\.obligation WHERE user_id=\$1.*LIMIT 121/u);
  assert.ok(queries.every(q=>/^\s*SELECT\b/iu.test(q)&&!/finance\.(?:transaction|operation|account|obligation_settlement)|\b(?:INSERT|UPDATE|DELETE)\b/iu.test(q)));
  assert.deepEqual(await effects(),beforeRead);
  assert.equal(await within(own,db=>run(db,foreignReq)),null);
  assert.equal(await within(own,db=>run(db,makeRequest(own,'1',`${head} только «${foreign.label}»`))),null);
  const foreignList=await within(other,db=>run(db,foreignReq));assert.ok(foreignList);
  assert.deepEqual(foreignList.display.rows.map(r=>r.label),[foreign.label]);
  await save(own,rent);assert.deepEqual(await effects(),beforeRead);
  assert.deepEqual(await within(own,db=>run(db,firstReq)),first);
  await save(own,{...rent,amountRubles:'171'},'0',false);
  assert.equal(await within(own,db=>run(db,firstReq)),null);
  const changed=await within(own,db=>run(db,makeRequest(own,'2')));assert.ok(changed);
  assert.deepEqual(changed.display.rows.map(r=>[r.amountMinor,r.enabled]),[['17100',false]]);
  assert.deepEqual(changed.lineage.edges,[{id:sameId,revision:'1',role:'display'}]);
  await remove(own,'1');const deleted=await within(own,db=>run(db,makeRequest(own,'3')));assert.ok(deleted);
  assert.deepEqual(deleted.display.rows,[]);assert.deepEqual(deleted.lineage.edges,[]);
  await save(own,rent);
  const recreated=await within(own,db=>run(db,makeRequest(own,'4')));assert.ok(recreated);
  assert.deepEqual(recreated.display,first.display);assert.deepEqual(recreated.lineage.edges,first.lineage.edges);
  assert.notDeepEqual(recreated.lineage,first.lineage);assert.equal(await within(own,db=>run(db,firstReq)),null);
  assert.deepEqual(await within(other,db=>run(db,foreignReq)),foreignList);
});

test('requires both acquired fences, same initialized access/chat/global basis, and fails closed at the 121-row sentinel',async()=>{
  const candidate=makeRequest(own,'4');
  for(const locks of ['none','access'] as const)assert.equal(await within(own,db=>run(db,candidate),locks),null);
  const staleBases:JsonObject[]=[{accessRevision:'1'},{erasureRevision:'1'},{timezone:'UTC'},{globalRevision:1},{globalSnapshotDigest:'0'.repeat(64)}];
  for(const stale of staleBases){
    assert.equal(await within(own,db=>run(db,makeRequest(own,'4',head,stale))),null);
  }
  assert.equal(await within(own,db=>run(db,makeRequest({...own,chatEpoch:id(66)},'4'))),null);
  assert.equal(await within(own,db=>run(db,makeRequest({...own,generation:id(67)},'4'))),null);
  await pg.owner.query('UPDATE finance.analyzer_globals SET snapshot=$2 WHERE user_id=$1',[own.ownerId,JSON.stringify({...global,touched:{accounts:0}})]);
  // Same global revision without exact touch stamps is still a different basis.
  assert.equal(await within(own,db=>run(db,candidate)),null);
  await pg.owner.query('UPDATE finance.analyzer_globals SET snapshot=$2 WHERE user_id=$1',[own.ownerId,JSON.stringify(global)]);
  assert.ok(await within(own,db=>run(db,candidate)));
  // A malformed/oversize historical book is not silently truncated to 120.
  await pg.owner.query(`INSERT INTO finance.obligation(user_id,id,label_key,entry)
  SELECT $1,gen_random_uuid(),'fixture '||n,jsonb_set($2::jsonb,'{label}',to_jsonb('Fixture '||n)) FROM generate_series(1,121) AS n`,[over.ownerId,JSON.stringify(rent)]);
  assert.equal(await within(over,db=>run(db,makeRequest(over,'0'))),null);
});
